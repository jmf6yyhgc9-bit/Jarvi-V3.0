export type ReminderStatus = 'pending' | 'completed' | 'cancelled'
export type Recurrence =
  | 'none'
  | 'daily'
  | 'weekly'
  | 'biweekly'
  | 'monthly'
  | 'yearly'
  | 'custom_weekdays'
  | 'custom_interval'

export type Reminder = {
  id: string
  title: string
  remind_at: string
  notes: string
  status: ReminderStatus
  recurrence: Recurrence | null
  recurrence_weekdays: number[] | null
  recurrence_interval: number | null
  recurrence_until: string | null
  paused: boolean
  linked_task_id: string | null
  source: string
  created_at: string
  updated_at: string
}

export type Memory = {
  id: string
  content: string
  label: string
  created_at: string
  updated_at: string
}

export type TaskCategory = 'Schule' | 'Arbeit' | 'Privat' | 'Termine' | 'Erledigungen' | 'Sonstiges'
export type TaskStatus = 'open' | 'in_progress' | 'done' | 'cancelled'

export type Task = {
  id: string
  title: string
  notes: string
  category: TaskCategory
  priority: number
  status: TaskStatus
  due_at: string | null
  related_event_id: string | null
  estimated_minutes: number | null
  suggested_slot_start: string | null
  suggested_slot_end: string | null
  completed_at: string | null
  created_at: string
  updated_at: string
}

export type ConnectionService =
  | 'untis'
  | 'ordio'
  | 'icloud_mail'
  | 'icloud_calendar'
  | 'push'
  | 'tasks'
  | 'reminders'

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error' | 'paused'

export type Connection = {
  id: string
  service: ConnectionService
  status: ConnectionStatus
  display_name: string
  last_sync_at: string | null
  last_error: string | null
  config: Record<string, unknown>
  permissions: Record<string, unknown>
  updated_at: string
}

export type TimetableLesson = {
  id: string
  date: string
  lesson_index: number
  start_time: string
  end_time: string
  subject: string
  teacher: string
  room: string
  class_name: string
  is_cancelled: boolean
  is_substitution: boolean
  notes: string
}

export type Shift = {
  id: string
  start_at: string
  end_at: string
  break_minutes: number
  location: string
  notes: string
  status: 'scheduled' | 'changed' | 'cancelled' | 'completed'
  calendar_event_uid: string | null
}

export type DayPlan = {
  date: string
  summary: string
  school: TimetableLesson[]
  shifts: Shift[]
  events: unknown[]
  tasks: Task[]
  reminders: Reminder[]
}
