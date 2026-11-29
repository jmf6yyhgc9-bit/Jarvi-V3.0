/*
# JARVIS v0.3 – Integrationen, Aufgaben, wiederkehrende Erinnerungen, Verbindungen

1. jarvis_connections – Status und Metadaten jeder Integration (Untis, Ordio, iCloud Mail, iCloud Kalender, Push)
2. jarvis_secrets erweitert um beliebige connection_keys (service role only)
3. jarvis_tasks – vollständiges Aufgabenmanagement mit Kategorien und Priorität
4. jarvis_reminders – Erweiterung um Wiederholungsregeln
5. jarvis_timetable / jarvis_timetable_changes – Untis-Stundenplan-Cache
6. jarvis_shifts – Ordio-Schichten
7. jarvis_calendar_events – iCloud-Kalender-Cache (optional, primär CalDAV live)
8. jarvis_email_meta – Metadaten wichtiger E-Mails (kein Volltext-Speicher ohne Freigabe)
9. jarvis_sync_log – Protokoll der Synchronisierungen
10. RLS: alles an user_id gebunden
*/

-- ============================================================
-- 1. Verbindungen (Status, letzte Sync, Fehler)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.jarvis_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  service text NOT NULL CHECK (service IN (
    'untis', 'ordio', 'icloud_mail', 'icloud_calendar',
    'push', 'tasks', 'reminders'
  )),
  status text NOT NULL DEFAULT 'disconnected'
    CHECK (status IN ('disconnected', 'connecting', 'connected', 'error', 'paused')),
  display_name text NOT NULL DEFAULT '',
  last_sync_at timestamptz,
  last_error text,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,   -- nicht-geheime Einstellungen (Intervall, Schule, …)
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, service)
);

CREATE INDEX IF NOT EXISTS jarvis_connections_user_idx ON public.jarvis_connections (user_id);

ALTER TABLE public.jarvis_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jarvis_connections FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.jarvis_connections TO authenticated;

DROP POLICY IF EXISTS "Owner manages connections" ON public.jarvis_connections;
CREATE POLICY "Owner manages connections" ON public.jarvis_connections
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ============================================================
-- 2. Geheimnisse erweitern (Connection-Credentials, nur service_role)
-- ============================================================
ALTER TABLE public.jarvis_secrets DROP CONSTRAINT IF EXISTS jarvis_secrets_provider_check;
ALTER TABLE public.jarvis_secrets ADD CONSTRAINT jarvis_secrets_provider_check
  CHECK (provider IN (
    'groq', 'openai',
    'untis', 'ordio', 'icloud_mail', 'icloud_calendar',
    'web_push'
  ));

-- ============================================================
-- 3. Aufgaben
-- ============================================================
CREATE TABLE IF NOT EXISTS public.jarvis_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 500),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 4000),
  category text NOT NULL DEFAULT 'Sonstiges'
    CHECK (category IN ('Schule', 'Arbeit', 'Privat', 'Termine', 'Erledigungen', 'Sonstiges')),
  priority smallint NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 5),  -- 1 = höchste
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'done', 'cancelled')),
  due_at timestamptz,
  related_event_id text,          -- optional Verknüpfung zu Kalender/Untis
  estimated_minutes integer CHECK (estimated_minutes IS NULL OR estimated_minutes > 0),
  suggested_slot_start timestamptz,
  suggested_slot_end timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS jarvis_tasks_user_open_idx
  ON public.jarvis_tasks (user_id, status, priority, due_at)
  WHERE status IN ('open', 'in_progress');

ALTER TABLE public.jarvis_tasks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jarvis_tasks FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.jarvis_tasks TO authenticated;

DROP POLICY IF EXISTS "Owner manages tasks" ON public.jarvis_tasks;
CREATE POLICY "Owner manages tasks" ON public.jarvis_tasks
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ============================================================
-- 4. Erinnerungen: Wiederholung
-- ============================================================
ALTER TABLE public.jarvis_reminders
  ADD COLUMN IF NOT EXISTS recurrence text
    CHECK (recurrence IS NULL OR recurrence IN (
      'none', 'daily', 'weekly', 'biweekly', 'monthly', 'yearly', 'custom_weekdays', 'custom_interval'
    )),
  ADD COLUMN IF NOT EXISTS recurrence_weekdays smallint[],   -- 0=So … 6=Sa (JS)
  ADD COLUMN IF NOT EXISTS recurrence_interval integer,      -- für custom_interval (Tage)
  ADD COLUMN IF NOT EXISTS recurrence_until timestamptz,
  ADD COLUMN IF NOT EXISTS paused boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS linked_task_id uuid REFERENCES public.jarvis_tasks(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual'
    CHECK (source IN ('manual', 'untis', 'ordio', 'icloud', 'email', 'system'));

-- Bestehende Einträge: recurrence = 'none'
UPDATE public.jarvis_reminders SET recurrence = 'none' WHERE recurrence IS NULL;

-- ============================================================
-- 5. Untis Stundenplan-Cache
-- ============================================================
CREATE TABLE IF NOT EXISTS public.jarvis_timetable (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date date NOT NULL,
  lesson_index smallint NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  subject text NOT NULL DEFAULT '',
  teacher text NOT NULL DEFAULT '',
  room text NOT NULL DEFAULT '',
  class_name text NOT NULL DEFAULT '',
  is_cancelled boolean NOT NULL DEFAULT false,
  is_substitution boolean NOT NULL DEFAULT false,
  original_subject text,
  original_teacher text,
  original_room text,
  notes text NOT NULL DEFAULT '',
  raw jsonb NOT NULL DEFAULT '{}'::jsonb,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, date, lesson_index, start_time)
);

CREATE INDEX IF NOT EXISTS jarvis_timetable_user_date_idx
  ON public.jarvis_timetable (user_id, date);

ALTER TABLE public.jarvis_timetable ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jarvis_timetable FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.jarvis_timetable TO authenticated;

DROP POLICY IF EXISTS "Owner manages timetable" ON public.jarvis_timetable;
CREATE POLICY "Owner manages timetable" ON public.jarvis_timetable
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.jarvis_timetable_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  change_date date NOT NULL,
  change_type text NOT NULL CHECK (change_type IN (
    'cancelled', 'room_change', 'teacher_change', 'subject_change', 'time_change', 'new_lesson', 'other'
  )),
  description text NOT NULL,
  lesson_ref uuid REFERENCES public.jarvis_timetable(id) ON DELETE SET NULL,
  notified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS jarvis_timetable_changes_user_idx
  ON public.jarvis_timetable_changes (user_id, change_date DESC);

ALTER TABLE public.jarvis_timetable_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jarvis_timetable_changes FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.jarvis_timetable_changes TO authenticated;

DROP POLICY IF EXISTS "Owner manages timetable_changes" ON public.jarvis_timetable_changes;
CREATE POLICY "Owner manages timetable_changes" ON public.jarvis_timetable_changes
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ============================================================
-- 6. Ordio / Arbeitszeiten
-- ============================================================
CREATE TABLE IF NOT EXISTS public.jarvis_shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  external_id text,                          -- Hash aus E-Mail o.ä. zur Deduplizierung
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  break_minutes integer NOT NULL DEFAULT 0,
  location text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'changed', 'cancelled', 'completed')),
  calendar_event_uid text,                   -- iCloud-Event-UID nach Übertragung
  source_email_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, external_id)
);

CREATE INDEX IF NOT EXISTS jarvis_shifts_user_upcoming_idx
  ON public.jarvis_shifts (user_id, start_at)
  WHERE status IN ('scheduled', 'changed');

ALTER TABLE public.jarvis_shifts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jarvis_shifts FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.jarvis_shifts TO authenticated;

DROP POLICY IF EXISTS "Owner manages shifts" ON public.jarvis_shifts;
CREATE POLICY "Owner manages shifts" ON public.jarvis_shifts
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ============================================================
-- 7. Kalender-Events-Cache (optional)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.jarvis_calendar_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  uid text NOT NULL,                          -- iCal UID
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT '',
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  all_day boolean NOT NULL DEFAULT false,
  source text NOT NULL DEFAULT 'icloud'
    CHECK (source IN ('icloud', 'ordio', 'manual', 'untis')),
  raw jsonb NOT NULL DEFAULT '{}'::jsonb,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, uid)
);

CREATE INDEX IF NOT EXISTS jarvis_calendar_events_user_range_idx
  ON public.jarvis_calendar_events (user_id, start_at, end_at);

ALTER TABLE public.jarvis_calendar_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jarvis_calendar_events FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.jarvis_calendar_events TO authenticated;

DROP POLICY IF EXISTS "Owner manages calendar_events" ON public.jarvis_calendar_events;
CREATE POLICY "Owner manages calendar_events" ON public.jarvis_calendar_events
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ============================================================
-- 8. E-Mail-Metadaten (keine vollständigen Bodies ohne explizite Speicherung)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.jarvis_email_meta (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message_id text NOT NULL,
  from_addr text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT '',
  received_at timestamptz NOT NULL,
  is_important boolean NOT NULL DEFAULT false,
  is_read boolean NOT NULL DEFAULT false,
  category text NOT NULL DEFAULT 'other'
    CHECK (category IN ('ordio', 'school', 'personal', 'system', 'other')),
  summary text NOT NULL DEFAULT '',
  has_shift_info boolean NOT NULL DEFAULT false,
  has_date_info boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, message_id)
);

CREATE INDEX IF NOT EXISTS jarvis_email_meta_user_recent_idx
  ON public.jarvis_email_meta (user_id, received_at DESC);

ALTER TABLE public.jarvis_email_meta ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jarvis_email_meta FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.jarvis_email_meta TO authenticated;

DROP POLICY IF EXISTS "Owner manages email_meta" ON public.jarvis_email_meta;
CREATE POLICY "Owner manages email_meta" ON public.jarvis_email_meta
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ============================================================
-- 9. Sync-Log
-- ============================================================
CREATE TABLE IF NOT EXISTS public.jarvis_sync_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  service text NOT NULL,
  action text NOT NULL,
  success boolean NOT NULL,
  message text NOT NULL DEFAULT '',
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS jarvis_sync_log_user_idx
  ON public.jarvis_sync_log (user_id, created_at DESC);

ALTER TABLE public.jarvis_sync_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jarvis_sync_log FROM anon;
GRANT SELECT, INSERT ON public.jarvis_sync_log TO authenticated;

DROP POLICY IF EXISTS "Owner reads own sync log" ON public.jarvis_sync_log;
CREATE POLICY "Owner reads own sync log" ON public.jarvis_sync_log
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Owner inserts own sync log" ON public.jarvis_sync_log;
CREATE POLICY "Owner inserts own sync log" ON public.jarvis_sync_log
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- Service-Role darf alles loggen (Edge Functions)
GRANT ALL ON public.jarvis_sync_log TO service_role;
GRANT ALL ON public.jarvis_connections TO service_role;
GRANT ALL ON public.jarvis_tasks TO service_role;
GRANT ALL ON public.jarvis_timetable TO service_role;
GRANT ALL ON public.jarvis_timetable_changes TO service_role;
GRANT ALL ON public.jarvis_shifts TO service_role;
GRANT ALL ON public.jarvis_calendar_events TO service_role;
GRANT ALL ON public.jarvis_email_meta TO service_role;
