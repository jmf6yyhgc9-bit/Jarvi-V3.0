import type { Reminder } from './supabase'

export function scheduleReminderNotifications(reminders: Reminder[]): () => void {
  if (!('Notification' in window) || Notification.permission !== 'granted') return () => undefined
  const timers = reminders.filter((reminder) => reminder.status === 'pending').map((reminder) => {
    const delay = new Date(reminder.remind_at).getTime() - Date.now()
    if (delay <= 0 || delay > 2_147_483_647) return 0
    return window.setTimeout(() => {
      new Notification('JARVIS-Erinnerung', { body: reminder.title, tag: reminder.id })
    }, delay)
  }).filter((timer) => timer > 0)
  return () => timers.forEach((timer) => window.clearTimeout(timer))
}

export async function requestReminderPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!('Notification' in window)) return 'unsupported'
  if (Notification.permission === 'default') return Notification.requestPermission()
  return Notification.permission
}
