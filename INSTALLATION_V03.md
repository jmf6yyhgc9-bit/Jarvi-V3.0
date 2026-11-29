# JARVIS v0.3 – Installations- und Einrichtungsanleitung

## Was neu ist

- Datenmodell für Untis, Ordio-Schichten, iCloud-Kalender/-Mail-Metadaten, Aufgaben, erweiterte Erinnerungen (Wiederholungen), Verbindungen und Sync-Log
- Edge Function `jarvis-integrations` mit:
  - **Untis**: echte WebUntis-JSON-API (Login, Stundenplan, Vertretungen/Ausfälle)
  - **iCloud Kalender**: CalDAV-Verbindungstest + sichere Credential-Speicherung
  - **iCloud Mail**: Credential-Speicherung (IMAP-Vollabruf dokumentiert als Limitation)
  - **Tagesplan**: Aggregation aus Schule, Arbeit, Aufgaben, Erinnerungen
- Frontend: Verbindungsstatus in den Einstellungen, Aufgaben-API, erweiterte Erinnerungsfelder
- Service Worker bleibt für PWA-Shell; Web-Push-Grundlage vorbereitet

## Voraussetzungen

1. Bestehendes Supabase-Projekt (wie in v0.2)
2. Node.js 20+ (nur für lokalen Build)
3. Für Untis: Schulname, WebUntis-Server (z. B. `mese.webuntis.com`), Benutzername, Passwort
4. Für iCloud: Apple-ID + **App-spezifisches Passwort** (appleid.apple.com → Anmeldung und Sicherheit)

## 1. Datenbank-Migration

Im Supabase SQL Editor nacheinander ausführen:

1. `supabase/migrations/20261128175623_create_jarvis_phase_two_data.sql` (falls noch nicht)
2. `supabase/migrations/20261129180000_secure_jarvis_auth.sql` (falls noch nicht)
3. **Neu:** `supabase/migrations/20261129210000_jarvis_v03_integrations.sql`

## 2. Edge Functions deployen

Im Supabase Dashboard → Edge Functions für jede Funktion den Inhalt der jeweiligen `index.ts` einfügen und deployen (Verify JWT = an):

| Name | Datei |
|------|--------|
| `jarvis-chat` | `supabase/functions/jarvis-chat/index.ts` |
| `jarvis-diagnostics` | `supabase/functions/jarvis-diagnostics/index.ts` |
| `jarvis-settings` | `supabase/functions/jarvis-settings/index.ts` |
| **`jarvis-integrations`** | `supabase/functions/jarvis-integrations/index.ts` |

## 3. Frontend

```bash
cd jarvis
cp .env.example .env   # VITE_SUPABASE_URL und VITE_SUPABASE_ANON_KEY setzen
npm install
npm run build
```

Build-Ausgabe (`dist/`) auf Netlify, Vercel, Cloudflare Pages o. Ä. hosten.

## 4. Verbindungen einrichten

### Untis

1. Server-Hostname deiner Schule ermitteln (oft in der WebUntis-URL sichtbar).
2. Über die Edge Function `connect_untis` (oder später UI-Formular) Schule, Server, Benutzer, Passwort übergeben.
3. Credentials landen **nur** in `jarvis_secrets` (service role).
4. `sync_untis` lädt den Stundenplan und schreibt Änderungen in `jarvis_timetable` / `jarvis_timetable_changes`.

**Hinweis:** Die WebUntis-JSON-API ist eine Community-/inoffizielle Schnittstelle. Nutzungsbedingungen der Schule beachten. Kein offizieller Support durch Untis.

### iCloud Kalender (CalDAV)

1. Unter appleid.apple.com ein **App-spezifisches Passwort** erzeugen.
2. `connect_icloud_calendar` mit Apple-ID + App-Passwort aufrufen.
3. Die Funktion testet CalDAV (`caldav.icloud.com`) und speichert die Credentials serverseitig.

Vollständiges Lesen/Schreiben von Events kann schrittweise über CalDAV PROPFIND/REPORT ergänzt werden; die Verbindung und sichere Speicherung sind in v0.3 vorhanden.

### iCloud Mail / Ordio

1. Gleiches App-spezifisches Passwort.
2. `connect_icloud_mail` speichert die Zugangsdaten sicher.
3. **Limitation:** Reine Supabase Edge Functions haben kein natives IMAP. Für zuverlässigen Hintergrund-Abruf von Ordio-Mails wird empfohlen:
   - einen kleinen Worker (z. B. Deno Deploy / Cloudflare Worker mit IMAP-Bibliothek), oder
   - einen geplanten Job, der über eine IMAP-Bridge läuft.
4. Sobald Mails geparst werden, landen Schicht-Infos in `jarvis_shifts` und können in den Kalender übernommen werden.

### Push-Benachrichtigungen (iOS PWA)

- Ab iOS 16.4 unterstützen **installierte** PWAs Web Push.
- Die App muss zum Home-Bildschirm hinzugefügt sein.
- `Notification.requestPermission()` + Service Worker + Push-Subscription sind nötig.
- **Wichtige Einschränkung:** Wenn die PWA nicht installiert ist oder iOS die Session beendet, laufen keine Hintergrund-Timer der Web-App. Serverseitige Scheduled Functions (Supabase Cron → Edge Function → Web Push) sind der zuverlässige Weg.
- Die bestehende `notifications.ts` deckt nur **vordergund**-Erinnerungen ab, solange die App offen ist. Für echte Hintergrund-Zustellung muss ein VAPID-Schlüsselpaar und ein Push-Endpoint hinterlegt werden (siehe `jarvis_secrets` Provider `web_push`).

## 5. Benötigte Schlüssel / Zugangsdaten

| Zweck | Was | Wo |
|-------|-----|-----|
| Supabase | URL + Anon Key | Frontend-Env |
| KI | Groq oder OpenAI Key | App → Einstellungen → KI-Modelle |
| Untis | Schule, Server, User, Passwort | Edge Function / später Settings-UI |
| iCloud | Apple-ID + App-spezifisches Passwort | Edge Function (serverseitig) |
| Web Push (optional) | VAPID Public/Private | Supabase Secrets + Frontend |

## 6. Zeitzone

Alle Server-Logik und Beispiele nutzen **Europe/Berlin**. Client-seitig wird die lokale Gerätezeit für Anzeige verwendet; Speicherung erfolgt als `timestamptz`.

## 7. Sicherheit

- API-Schlüssel und Passwörter **nie** im Frontend oder öffentlichen Repo.
- `jarvis_secrets` hat **keine** RLS-Policies für `authenticated` – nur service role (Edge Functions).
- E-Mails werden **nicht** ohne ausdrückliche Freigabe versendet (kein Send-Pfad in v0.3).

## 8. Was du manuell noch tun musst

1. Migration `…_jarvis_v03_integrations.sql` ausführen.
2. Edge Function `jarvis-integrations` deployen.
3. Untis- und iCloud-Zugangsdaten hinterlegen (über Function-Aufruf oder erweiterte Settings-UI).
4. Für Hintergrund-Push: VAPID einrichten und Cron-Job für fällige Erinnerungen planen.
5. Für Ordio: IMAP-Bridge oder periodischen Mail-Parser anbinden, der `jarvis_shifts` füllt.

## 9. Test-Checkliste

- [ ] Login funktioniert
- [ ] Partikelkugel und Sprachbedienung unverändert
- [ ] Migration ohne Fehler
- [ ] `jarvis-integrations` antwortet auf `list_connections`
- [ ] Untis-Login + Stundenplan-Sync (mit echten Schul-Zugangsdaten)
- [ ] iCloud-CalDAV-Verbindungstest
- [ ] Aufgaben anlegen / erledigen / löschen
- [ ] Erinnerung mit `recurrence = weekly` speichern
- [ ] Tagesplan (`day_plan`) liefert Zusammenfassung
- [ ] Build: `npm run build` erfolgreich
- [ ] iPhone: PWA installieren, Benachrichtigungsberechtigung prüfen
