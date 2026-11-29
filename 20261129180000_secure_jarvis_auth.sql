/*
# JARVIS absichern: Anmeldung, Nutzerbindung, serverseitige Schlüssel

1. Änderungen
- `jarvis_reminders` und `jarvis_memory` erhalten `user_id` (Standard: angemeldeter Nutzer).
- Die offenen Anon-Richtlinien werden entfernt; Zugriff nur noch für den angemeldeten Besitzer der Zeile.
- Neue Tabelle `jarvis_settings` (Anbieter und Modell je Nutzer).
- Neue Tabelle `jarvis_secrets` (API-Schlüssel). RLS ist aktiv und es gibt bewusst KEINE Richtlinie und keine Rechte für
  anon/authenticated: nur die Edge Functions (service role) können sie lesen oder schreiben.

2. Hinweis zu Altdaten
- Zeilen, die vor dieser Migration ohne user_id angelegt wurden, sind danach unsichtbar. Zuordnen nach dem ersten Login:
  update public.jarvis_memory set user_id = '<deine-user-id>' where user_id is null;
  update public.jarvis_reminders set user_id = '<deine-user-id>' where user_id is null;
*/

ALTER TABLE public.jarvis_reminders ADD COLUMN IF NOT EXISTS user_id uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.jarvis_memory ADD COLUMN IF NOT EXISTS user_id uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS jarvis_reminders_user_idx ON public.jarvis_reminders (user_id);
CREATE INDEX IF NOT EXISTS jarvis_memory_user_idx ON public.jarvis_memory (user_id);

REVOKE ALL ON public.jarvis_reminders FROM anon;
REVOKE ALL ON public.jarvis_memory FROM anon;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT policyname, tablename FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('jarvis_reminders', 'jarvis_memory') LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END $$;

CREATE POLICY "Owner reads reminders" ON public.jarvis_reminders FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Owner creates reminders" ON public.jarvis_reminders FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Owner updates reminders" ON public.jarvis_reminders FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Owner deletes reminders" ON public.jarvis_reminders FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE POLICY "Owner reads memory" ON public.jarvis_memory FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Owner creates memory" ON public.jarvis_memory FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Owner updates memory" ON public.jarvis_memory FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Owner deletes memory" ON public.jarvis_memory FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.jarvis_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'groq' CHECK (provider IN ('groq', 'openai')),
  model text NOT NULL DEFAULT '' CHECK (char_length(model) <= 120),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.jarvis_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jarvis_settings FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.jarvis_secrets (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('groq', 'openai')),
  api_key text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider)
);
ALTER TABLE public.jarvis_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jarvis_secrets FROM anon, authenticated;
