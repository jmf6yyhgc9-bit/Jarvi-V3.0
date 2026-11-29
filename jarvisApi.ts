import { supabase, type Memory, type Reminder } from './supabase'

export type ConversationMessage = { role: 'user' | 'assistant'; content: string }
export type ReminderInput = { title: string; remindAt: string; notes: string }
export type MemoryInput = { content: string; label: string }
export type JarvisResponse = {
  reply: string
  action: 'none' | 'create_reminder' | 'memory_add' | 'memory_remove' | 'memory_query'
  reminder: ReminderInput | null
  memory: MemoryInput | null
  model: string
}
export type Diagnostics = {
  aiConfigured: boolean
  aiReachable: boolean
  databaseReachable: boolean
  provider: string
  details: { ai: string; database: string }
}
export type ProviderStatus = { id: string; label: string; defaultModel: string; hasKey: boolean }
export type AiSettings = { provider: string; model: string; envFallback: boolean; providers: ProviderStatus[] }

const genericError = 'Die Anfrage konnte gerade nicht verarbeitet werden.'

export class JarvisError extends Error {
  code: string
  constructor(message: string, code: string) {
    super(message)
    this.code = code
  }
}

// Liest Fehlercode und Text aus der Antwort der Edge Function, damit Fehler wie "Schlüssel ungültig" sichtbar werden.
async function invoke<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    let message = 'Keine Verbindung zum JARVIS-Server.'
    let code = 'network'
    const context = (error as { context?: unknown }).context
    if (context instanceof Response) {
      code = 'server'
      message = genericError
      try {
        const payload = await context.json() as { error?: unknown; code?: unknown }
        if (typeof payload.error === 'string') message = payload.error
        if (typeof payload.code === 'string') code = payload.code
      } catch {
        // Antwort ohne lesbaren Inhalt: allgemeine Meldung bleibt.
      }
    }
    throw new JarvisError(message, code)
  }
  return data as T
}

function assertJarvisResponse(value: unknown): JarvisResponse {
  if (!value || typeof value !== 'object') throw new JarvisError(genericError, 'bad_response')
  const result = value as Partial<JarvisResponse>
  if (typeof result.reply !== 'string' || typeof result.action !== 'string') throw new JarvisError(genericError, 'bad_response')
  return {
    reply: result.reply,
    action: result.action as JarvisResponse['action'],
    reminder: result.reminder ?? null,
    memory: result.memory ?? null,
    model: typeof result.model === 'string' ? result.model : 'KI',
  }
}

export async function askJarvis(message: string, history: ConversationMessage[], memory: Memory[]): Promise<JarvisResponse> {
  const data = await invoke<unknown>('jarvis-chat', {
    message,
    history: history.slice(-12),
    memoryContext: memory.slice(0, 20).map((item) => ({ content: item.content, label: item.label })),
  })
  return assertJarvisResponse(data)
}

export async function getAiSettings(): Promise<AiSettings> {
  return invoke<AiSettings>('jarvis-settings', { action: 'status' })
}

export async function saveAiSettings(provider: string, model: string, apiKey: string): Promise<void> {
  await invoke<unknown>('jarvis-settings', { action: 'save', provider, model, apiKey })
}

export async function deleteAiKey(provider: string): Promise<void> {
  await invoke<unknown>('jarvis-settings', { action: 'delete_key', provider })
}

export async function loadReminders(): Promise<Reminder[]> {
  const { data, error } = await supabase.from('jarvis_reminders').select('*').order('remind_at', { ascending: true })
  if (error) throw new Error(genericError)
  return data ?? []
}

export async function createReminder(input: ReminderInput): Promise<Reminder> {
  const { data, error } = await supabase.from('jarvis_reminders').insert({ title: input.title.trim(), remind_at: input.remindAt, notes: input.notes.trim(), status: 'pending' }).select().maybeSingle()
  if (error || !data) throw new Error(genericError)
  return data
}

export async function updateReminder(id: string, input: Partial<Pick<Reminder, 'title' | 'remind_at' | 'notes' | 'status'>>): Promise<Reminder> {
  const { data, error } = await supabase.from('jarvis_reminders').update({ ...input, updated_at: new Date().toISOString() }).eq('id', id).select().maybeSingle()
  if (error || !data) throw new Error(genericError)
  return data
}

export async function deleteReminder(id: string): Promise<void> {
  const { error } = await supabase.from('jarvis_reminders').delete().eq('id', id)
  if (error) throw new Error(genericError)
}

export async function loadMemory(): Promise<Memory[]> {
  const { data, error } = await supabase.from('jarvis_memory').select('*').order('created_at', { ascending: false })
  if (error) throw new Error(genericError)
  return data ?? []
}

export async function createMemory(input: MemoryInput): Promise<Memory> {
  const { data, error } = await supabase.from('jarvis_memory').insert({ content: input.content.trim(), label: input.label.trim() || 'Allgemein' }).select().maybeSingle()
  if (error || !data) throw new Error(genericError)
  return data
}

export async function updateMemory(id: string, content: string): Promise<Memory> {
  const { data, error } = await supabase.from('jarvis_memory').update({ content: content.trim(), updated_at: new Date().toISOString() }).eq('id', id).select().maybeSingle()
  if (error || !data) throw new Error(genericError)
  return data
}

export async function deleteMemory(id: string): Promise<void> {
  const { error } = await supabase.from('jarvis_memory').delete().eq('id', id)
  if (error) throw new Error(genericError)
}

export async function runDiagnostics(): Promise<Diagnostics> {
  const data = await invoke<Partial<Diagnostics>>('jarvis-diagnostics', {})
  if (!data || typeof data.aiConfigured !== 'boolean' || typeof data.aiReachable !== 'boolean' || typeof data.databaseReachable !== 'boolean') throw new JarvisError(genericError, 'bad_response')
  return {
    aiConfigured: data.aiConfigured,
    aiReachable: data.aiReachable,
    databaseReachable: data.databaseReachable,
    provider: data.provider ?? '',
    details: data.details ?? { ai: 'Keine Diagnose verfügbar', database: 'Keine Diagnose verfügbar' },
  }
}

// ---------- v0.3: Aufgaben ----------
import type { Task, Connection, DayPlan, TimetableLesson, Shift, Recurrence } from './types'

export type TaskInput = {
  title: string
  notes?: string
  category?: Task['category']
  priority?: number
  due_at?: string | null
  estimated_minutes?: number | null
}

export async function loadTasks(): Promise<Task[]> {
  const { data, error } = await supabase
    .from('jarvis_tasks')
    .select('*')
    .order('priority', { ascending: true })
    .order('due_at', { ascending: true })
  if (error) throw new Error(genericError)
  return (data ?? []) as Task[]
}

export async function createTask(input: TaskInput): Promise<Task> {
  const { data, error } = await supabase
    .from('jarvis_tasks')
    .insert({
      title: input.title.trim(),
      notes: (input.notes ?? '').trim(),
      category: input.category ?? 'Sonstiges',
      priority: input.priority ?? 3,
      due_at: input.due_at ?? null,
      estimated_minutes: input.estimated_minutes ?? null,
      status: 'open',
    })
    .select()
    .maybeSingle()
  if (error || !data) throw new Error(genericError)
  return data as Task
}

export async function updateTask(id: string, input: Partial<TaskInput> & { status?: Task['status'] }): Promise<Task> {
  const patch: Record<string, unknown> = { ...input, updated_at: new Date().toISOString() }
  if (input.status === 'done') patch.completed_at = new Date().toISOString()
  if (input.status && input.status !== 'done') patch.completed_at = null
  const { data, error } = await supabase.from('jarvis_tasks').update(patch).eq('id', id).select().maybeSingle()
  if (error || !data) throw new Error(genericError)
  return data as Task
}

export async function deleteTask(id: string): Promise<void> {
  const { error } = await supabase.from('jarvis_tasks').delete().eq('id', id)
  if (error) throw new Error(genericError)
}

// ---------- v0.3: Erweiterte Erinnerungen ----------
export type ReminderCreateInput = {
  title: string
  remindAt: string
  notes?: string
  recurrence?: Recurrence
  recurrence_weekdays?: number[] | null
  recurrence_interval?: number | null
  recurrence_until?: string | null
}

export async function createReminderFull(input: ReminderCreateInput): Promise<Reminder> {
  const { data, error } = await supabase
    .from('jarvis_reminders')
    .insert({
      title: input.title.trim(),
      remind_at: input.remindAt,
      notes: (input.notes ?? '').trim(),
      status: 'pending',
      recurrence: input.recurrence ?? 'none',
      recurrence_weekdays: input.recurrence_weekdays ?? null,
      recurrence_interval: input.recurrence_interval ?? null,
      recurrence_until: input.recurrence_until ?? null,
      paused: false,
      source: 'manual',
    })
    .select()
    .maybeSingle()
  if (error || !data) throw new Error(genericError)
  return data as Reminder
}

// ---------- v0.3: Integrationen ----------
export async function listConnections(): Promise<Connection[]> {
  const data = await invoke<{ connections: Connection[] }>('jarvis-integrations', { action: 'list_connections' })
  return data.connections ?? []
}

export async function connectUntis(params: {
  school: string
  server: string
  username: string
  password: string
}): Promise<{ ok: boolean; lessons?: number; changes?: number }> {
  return invoke('jarvis-integrations', { action: 'connect_untis', ...params })
}

export async function syncUntis(): Promise<{ ok: boolean; lessons?: number; changes?: number }> {
  return invoke('jarvis-integrations', { action: 'sync_untis' })
}

export async function connectIcloudCalendar(params: { appleId: string; appPassword: string }): Promise<{ ok: boolean; message?: string }> {
  return invoke('jarvis-integrations', { action: 'connect_icloud_calendar', ...params })
}

export async function connectIcloudMail(params: { appleId: string; appPassword: string }): Promise<{ ok: boolean; message?: string; limitation?: string }> {
  return invoke('jarvis-integrations', { action: 'connect_icloud_mail', ...params })
}

export async function disconnectService(service: string): Promise<void> {
  await invoke('jarvis-integrations', { action: 'disconnect', service })
}

export async function fetchDayPlan(date?: string): Promise<DayPlan> {
  return invoke<DayPlan>('jarvis-integrations', { action: 'day_plan', date })
}

export async function fetchTimetable(days = 7): Promise<TimetableLesson[]> {
  const data = await invoke<{ lessons: TimetableLesson[] }>('jarvis-integrations', { action: 'get_timetable', days })
  return data.lessons ?? []
}

export async function fetchShifts(): Promise<Shift[]> {
  const data = await invoke<{ shifts: Shift[] }>('jarvis-integrations', { action: 'get_shifts' })
  return data.shifts ?? []
}

