# JARVIS – persönlicher KI-Assistent (v0.3.0)

Mobile-first Web-App (React + Vite + TypeScript) mit Supabase-Backend und Groq/OpenAI.
Ausgelegt für iPhone (Safari / installierte PWA), nutzbar auf iPad und Desktop.

## Design-Garantie

- Apple-Liquid-Glass-Oberfläche bleibt erhalten
- Originale Partikelkugel mit **520 Punkten** unverändert
- Bestehende Sprachbedienung und Gedächtnis-Logik bleiben funktionsfähig

## Was in v0.3 technisch umgesetzt ist

| Bereich | Stand |
|--------|--------|
| Design, Partikelkugel, Hell/Dunkel | erhalten |
| Anmeldung, RLS, serverseitige KI-Schlüssel | erhalten |
| Gedächtnis + einmalige Erinnerungen | erhalten |
| **Aufgabenverwaltung** | Tabellen, API, CRUD, Kategorien, Priorität |
| **Wiederkehrende Erinnerungen** | DB-Felder (daily/weekly/biweekly/monthly/yearly/custom) |
| **Untis** | Echte WebUntis-JSON-API in `jarvis-integrations` (Login, Stundenplan, Ausfälle/Vertretungen) |
| **iCloud Kalender** | CalDAV-Verbindungstest + sichere Credential-Speicherung |
| **iCloud Mail / Ordio** | Credential-Speicherung; IMAP-Vollabruf dokumentiert (Limitation Edge Functions) |
| **Tagesplanung** | Aggregation Schule + Arbeit + Aufgaben + Erinnerungen |
| **Verbindungen** | Status, letzte Sync, Fehler in `jarvis_connections` |
| **Sync-Log** | Protokollierung |
| Push im Hintergrund | Architektur + iOS-PWA-Hinweise; serverseitiger Cron empfohlen |

## Noch manuell / schrittweise

- Ordio: zuverlässiger IMAP-Parser (Edge Functions haben kein natives IMAP)
- Vollständiges CalDAV-Schreiben von Events
- VAPID + Web-Push-Endpoint für echte Hintergrund-Benachrichtigungen auf dem iPhone
- Erweiterte Settings-Formulare für Untis/iCloud (Status-Anzeige ist vorhanden)

Details und Schritt-für-Schritt: **[docs/INSTALLATION_V03.md](docs/INSTALLATION_V03.md)**

## Installation (Kurz)

1. Migrationen im SQL Editor ausführen (inkl. `20261129210000_jarvis_v03_integrations.sql`)
2. Edge Functions deployen: `jarvis-chat`, `jarvis-diagnostics`, `jarvis-settings`, **`jarvis-integrations`**
3. Frontend bauen mit `VITE_SUPABASE_URL` und `VITE_SUPABASE_ANON_KEY`
4. Untis / iCloud-Zugangsdaten über die Integrations-Function hinterlegen

## Wichtige technische Hinweise (iOS)

- Spracherkennung: in der installierten PWA auf manchen iOS-Versionen eingeschränkt → ggf. in Safari-Tab nutzen
- Web Push: nur für **installierte** PWAs ab iOS 16.4; Hintergrundzustellung erfordert serverseitige Push-Nachrichten, nicht nur `setTimeout` in der App
- JARVIS behauptet keine Verbindungen, die nicht wirklich eingerichtet sind

## Lizenz / Nutzung

Persönliches Projekt. WebUntis-API: Community-Nutzung, Schulregeln beachten.
