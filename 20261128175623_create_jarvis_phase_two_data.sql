/*
# Create JARVIS Phase 2 personal data tables

1. New Tables
- `jarvis_reminders`
  - `id`: stable reminder identifier.
  - `title`: the user-facing reminder text.
  - `remind_at`: the requested date and time with timezone.
  - `notes`: optional clarification or source context.
  - `status`: pending, completed, or cancelled lifecycle state.
  - `created_at` and `updated_at`: audit timestamps.
- `jarvis_memory`
  - `id`: stable memory identifier.
  - `content`: information the user explicitly asked JARVIS to remember.
  - `label`: a small user-facing category.
  - `created_at` and `updated_at`: audit timestamps.

2. Data integrity
- Reminder titles and memory content cannot be empty.
- Reminder status is restricted to the supported lifecycle values.
- Reminder times are stored as timestamptz so device timezone offsets are preserved.
- Indexes support upcoming reminder queries and recent memory queries.

3. Security
- Row Level Security is enabled on both tables.
- This project has no sign-in screen, so the app uses the single-tenant anon-key access pattern required for this phase.
- Four separate CRUD policies are created for each table.
- The policies intentionally scope the phase-one single installation to the app data surface; full account-level privacy requires a future sign-in flow.
- Data API grants are limited to the CRUD verbs used by the app.

4. Important notes
- Complete conversations are not stored in either table.
- The tables hold only explicit reminders and explicit long-term memories.
- The migration is idempotent and safe to apply to an empty database.
*/

CREATE TABLE IF NOT EXISTS public.jarvis_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 500),
  remind_at timestamptz NOT NULL,
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.jarvis_memory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content text NOT NULL CHECK (char_length(btrim(content)) BETWEEN 1 AND 2000),
  label text NOT NULL DEFAULT 'Allgemein' CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS jarvis_reminders_upcoming_idx
  ON public.jarvis_reminders (remind_at)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS jarvis_memory_recent_idx
  ON public.jarvis_memory (created_at DESC);

ALTER TABLE public.jarvis_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jarvis_memory ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.jarvis_reminders TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.jarvis_memory TO anon, authenticated;

DROP POLICY IF EXISTS "JARVIS can read reminders" ON public.jarvis_reminders;
CREATE POLICY "JARVIS can read reminders"
ON public.jarvis_reminders FOR SELECT
TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS "JARVIS can create reminders" ON public.jarvis_reminders;
CREATE POLICY "JARVIS can create reminders"
ON public.jarvis_reminders FOR INSERT
TO anon, authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "JARVIS can update reminders" ON public.jarvis_reminders;
CREATE POLICY "JARVIS can update reminders"
ON public.jarvis_reminders FOR UPDATE
TO anon, authenticated
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "JARVIS can delete reminders" ON public.jarvis_reminders;
CREATE POLICY "JARVIS can delete reminders"
ON public.jarvis_reminders FOR DELETE
TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS "JARVIS can read memory" ON public.jarvis_memory;
CREATE POLICY "JARVIS can read memory"
ON public.jarvis_memory FOR SELECT
TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS "JARVIS can create memory" ON public.jarvis_memory;
CREATE POLICY "JARVIS can create memory"
ON public.jarvis_memory FOR INSERT
TO anon, authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "JARVIS can update memory" ON public.jarvis_memory;
CREATE POLICY "JARVIS can update memory"
ON public.jarvis_memory FOR UPDATE
TO anon, authenticated
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "JARVIS can delete memory" ON public.jarvis_memory;
CREATE POLICY "JARVIS can delete memory"
ON public.jarvis_memory FOR DELETE
TO anon, authenticated
USING (true);
