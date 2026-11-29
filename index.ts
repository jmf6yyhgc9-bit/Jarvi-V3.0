// --- Gemeinsamer Block: in allen JARVIS-Funktionen identisch (jede Funktion ist absichtlich eine einzelne Datei,
// damit sie sich auch ohne Kommandozeile im Supabase-Dashboard einfügen lässt) ---
import { createClient } from 'npm:@supabase/supabase-js@2'

// Austauschbare KI-Anbieter. Alle hier eingetragenen Anbieter sprechen das OpenAI-kompatible Chat-Format.
// Einen weiteren Anbieter ergänzt man durch einen neuen Eintrag (und die ID in der Datenbank-Prüfung der Migration).
type ProviderId = 'groq' | 'openai'

type ProviderConfig = {
  label: string
  chatUrl: string
  modelsUrl: string
  defaultModel: string
}

const providers: Record<ProviderId, ProviderConfig> = {
  groq: {
    label: 'Groq',
    chatUrl: 'https://api.groq.com/openai/v1/chat/completions',
    modelsUrl: 'https://api.groq.com/openai/v1/models',
    defaultModel: 'llama-3.3-70b-versatile',
  },
  openai: {
    label: 'OpenAI',
    chatUrl: 'https://api.openai.com/v1/chat/completions',
    modelsUrl: 'https://api.openai.com/v1/models',
    defaultModel: 'gpt-4o-mini',
  },
}

function isProviderId(value: unknown): value is ProviderId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(providers, value)
}


const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function errorResponse(message: string, code: string, status: number) {
  return jsonResponse({ error: message, code }, status)
}

function adminClient() {
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('Supabase-Konfiguration fehlt')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

// Prüft das Anmelde-Token der Anfrage und liefert die Nutzer-ID. Die Funktion läuft zusätzlich mit verify_jwt = true.
async function requireUser(request: Request): Promise<string | null> {
  const header = request.headers.get('Authorization') ?? ''
  const token = header.replace(/^Bearer\s+/i, '').trim()
  if (!token) return null
  const { data, error } = await adminClient().auth.getUser(token)
  if (error || !data.user) return null
  return data.user.id
}

type ResolvedAi = { provider: ProviderId; apiKey: string; model: string; source: 'user' | 'env' }

// Ermittelt Anbieter, Schlüssel und Modell. Der Schlüssel liegt nur serverseitig (Tabelle jarvis_secrets
// ohne Client-Zugriff). Ersatzweise wird das Projekt-Geheimnis GROQ_API_KEY verwendet.
async function resolveAi(userId: string): Promise<ResolvedAi | null> {
  const admin = adminClient()
  const { data: settings } = await admin.from('jarvis_settings').select('provider, model').eq('user_id', userId).maybeSingle()
  const provider: ProviderId = isProviderId(settings?.provider) ? settings.provider : 'groq'
  const model = typeof settings?.model === 'string' && settings.model.trim() ? settings.model.trim() : providers[provider].defaultModel
  const { data: secret } = await admin.from('jarvis_secrets').select('api_key').eq('user_id', userId).eq('provider', provider).maybeSingle()
  if (secret?.api_key) return { provider, apiKey: secret.api_key as string, model, source: 'user' }
  const envKey = provider === 'groq' ? Deno.env.get('GROQ_API_KEY') : undefined
  if (envKey) return { provider, apiKey: envKey, model, source: 'env' }
  return null
}
// --- Ende des gemeinsamen Blocks ---


// Prüft einen Schlüssel gegen die Modell-Liste des Anbieters, ohne etwas zu verbrauchen.
async function validateKey(providerId: keyof typeof providers, apiKey: string): Promise<'ok' | 'invalid' | 'unreachable'> {
  try {
    const response = await fetch(providers[providerId].modelsUrl, { headers: { Authorization: `Bearer ${apiKey}` } })
    if (response.ok) return 'ok'
    if (response.status === 401 || response.status === 403) return 'invalid'
    return 'unreachable'
  } catch {
    return 'unreachable'
  }
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders })
  try {
    if (request.method !== 'POST') return errorResponse('Methode nicht unterstützt.', 'method', 405)
    const userId = await requireUser(request)
    if (!userId) return errorResponse('Bitte melde dich an.', 'unauthorized', 401)
    const admin = adminClient()
    const body = await request.json() as { action?: unknown; provider?: unknown; model?: unknown; apiKey?: unknown }

    if (body.action === 'status') {
      const { data: settings } = await admin.from('jarvis_settings').select('provider, model').eq('user_id', userId).maybeSingle()
      const { data: secrets } = await admin.from('jarvis_secrets').select('provider').eq('user_id', userId)
      const stored = new Set((secrets ?? []).map((row) => row.provider as string))
      return jsonResponse({
        provider: isProviderId(settings?.provider) ? settings.provider : 'groq',
        model: typeof settings?.model === 'string' ? settings.model : '',
        envFallback: Boolean(Deno.env.get('GROQ_API_KEY')),
        providers: Object.entries(providers).map(([id, config]) => ({ id, label: config.label, defaultModel: config.defaultModel, hasKey: stored.has(id) })),
      })
    }

    if (body.action === 'save') {
      if (!isProviderId(body.provider)) return errorResponse('Unbekannter Anbieter.', 'bad_request', 400)
      const providerId = body.provider
      const model = typeof body.model === 'string' ? body.model.trim().slice(0, 120) : ''
      if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
        const apiKey = body.apiKey.trim()
        if (apiKey.length < 20 || apiKey.length > 300 || /\s/.test(apiKey)) return errorResponse('Der API-Schlüssel hat kein gültiges Format.', 'invalid_key', 422)
        const check = await validateKey(providerId, apiKey)
        if (check === 'invalid') return errorResponse('Der Anbieter hat den API-Schlüssel abgelehnt.', 'invalid_key', 422)
        if (check === 'unreachable') return errorResponse('Der Anbieter ist gerade nicht erreichbar. Der Schlüssel wurde nicht gespeichert.', 'upstream_unreachable', 502)
        const { error } = await admin.from('jarvis_secrets').upsert({ user_id: userId, provider: providerId, api_key: apiKey, updated_at: new Date().toISOString() })
        if (error) return errorResponse('Der Schlüssel konnte nicht gespeichert werden.', 'storage', 500)
      }
      const { error } = await admin.from('jarvis_settings').upsert({ user_id: userId, provider: providerId, model, updated_at: new Date().toISOString() })
      if (error) return errorResponse('Die Einstellungen konnten nicht gespeichert werden.', 'storage', 500)
      return jsonResponse({ ok: true })
    }

    if (body.action === 'delete_key') {
      if (!isProviderId(body.provider)) return errorResponse('Unbekannter Anbieter.', 'bad_request', 400)
      const { error } = await admin.from('jarvis_secrets').delete().eq('user_id', userId).eq('provider', body.provider)
      if (error) return errorResponse('Der Schlüssel konnte nicht gelöscht werden.', 'storage', 500)
      return jsonResponse({ ok: true })
    }

    return errorResponse('Unbekannte Aktion.', 'bad_request', 400)
  } catch {
    return errorResponse('Die Einstellungen konnten nicht verarbeitet werden.', 'internal', 500)
  }
})
