import { createClient } from '@supabase/supabase-js'
import type { Memory, Reminder } from './types'

export type { Memory, Reminder }
export type { Task, Connection, TimetableLesson, Shift } from './types'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

// Database-Generic bewusst gelockert: neue Tabellen (tasks, connections, …) werden
// schrittweise typisiert; die Edge Functions und direkten from()-Aufrufe bleiben lauffähig.
export const supabase = createClient(supabaseUrl ?? 'http://localhost', supabaseAnonKey ?? 'missing', {
  auth: { persistSession: true, autoRefreshToken: true },
})
