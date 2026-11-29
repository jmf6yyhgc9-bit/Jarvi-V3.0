import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import {
  askJarvis, createMemory, createReminder, deleteAiKey, deleteMemory, deleteReminder,
  getAiSettings, JarvisError, loadMemory, loadReminders, runDiagnostics, saveAiSettings, updateMemory, updateReminder,
  loadTasks, listConnections,
  type AiSettings, type ConversationMessage, type Diagnostics, type MemoryInput,
} from './lib/jarvisApi'
import type { Task, Connection } from './lib/types'
import { Login } from './Login'
import { requestReminderPermission, scheduleReminderNotifications } from './lib/notifications'
import { supabase, supabaseConfigured, type Memory, type Reminder } from './lib/supabase'
import { cancelSpeech, createListener, speakGerman, speechInputAvailable, speechOutputAvailable, type Listener } from './lib/voice'
import './App.css'

type ThemeMode = 'automatic' | 'light' | 'dark'
type ActiveState = 'idle' | 'listening' | 'thinking' | 'speaking'
type IconName =
  | 'settings'
  | 'mic'
  | 'keyboard'
  | 'chevron'
  | 'close'
  | 'check'
  | 'spark'
  | 'sliders'
  | 'cpu'
  | 'link'
  | 'bell'
  | 'stethoscope'
  | 'code'
  | 'lock'
  | 'globe'
  | 'moon'
  | 'sun'
  | 'monitor'
  | 'wifi'
  | 'calendar'
  | 'mail'
  | 'music'
  | 'map'
  | 'train'
  | 'cloud'
  | 'search'
  | 'message'
  | 'back'

type Particle = {
  x: number
  y: number
  z: number
  size: number
  opacity: number
  phase: number
}

const settingSections: { id: string; label: string; description: string; icon: IconName }[] = [
  { id: 'general', label: 'Allgemein', description: 'Verhalten und Start', icon: 'sliders' },
  { id: 'appearance', label: 'Erscheinungsbild', description: 'Thema und Oberfläche', icon: 'spark' },
  { id: 'voice', label: 'Stimme und Sprache', description: 'Spracheingabe und Ausgabe', icon: 'mic' },
  { id: 'models', label: 'KI-Modelle', description: 'Anbieter und Modelle', icon: 'cpu' },
  { id: 'connections', label: 'Verbindungen', description: 'Dienste und Integrationen', icon: 'link' },
  { id: 'reminders', label: 'Erinnerungen und Automatisierungen', description: 'Planung und Hinweise', icon: 'bell' },
  { id: 'memory', label: 'Gedächtnis', description: 'Ausdrücklich gemerkte Infos', icon: 'spark' },
  { id: 'diagnostics', label: 'Systemdiagnose', description: 'Gesundheit und Protokoll', icon: 'stethoscope' },
  { id: 'development', label: 'JARVIS-Entwicklung', description: 'Vorschläge und Versionen', icon: 'code' },
  { id: 'privacy', label: 'Datenschutz und Berechtigungen', description: 'Zugriff und Sicherheit', icon: 'lock' },
]

const connectionDefs = [
  { service: 'untis', name: 'Untis (Stundenplan)', icon: 'calendar' as IconName },
  { service: 'ordio', name: 'Ordio (Schichten)', icon: 'mail' as IconName },
  { service: 'icloud_mail', name: 'iCloud Mail', icon: 'mail' as IconName },
  { service: 'icloud_calendar', name: 'iCloud Kalender', icon: 'calendar' as IconName },
  { service: 'push', name: 'Push-Benachrichtigungen', icon: 'bell' as IconName },
  { service: 'tasks', name: 'Aufgabenverwaltung', icon: 'spark' as IconName },
  { service: 'reminders', name: 'Erinnerungen', icon: 'bell' as IconName },
]

type Prefs = { speak: boolean; greet: boolean }
const prefsKey = 'jarvis.prefs'

function loadPrefs(): Prefs {
  try {
    const raw = window.localStorage.getItem(prefsKey)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Prefs>
      return { speak: parsed.speak !== false, greet: parsed.greet !== false }
    }
  } catch {
    // Speicher nicht verfügbar: Standardwerte gelten.
  }
  return { speak: true, greet: true }
}

type Pending = { kind: 'add'; memory: MemoryInput } | { kind: 'remove'; id: string; content: string }

function parseYesNo(text: string): 'yes' | 'no' | null {
  const value = text.trim().toLocaleLowerCase('de-DE')
  if (/^(ja|jawohl|gerne|klar|okay|ok|bitte|mach das|speicher)/.test(value)) return 'yes'
  if (/^(nein|nee|nö|lieber nicht|abbrechen|vergiss es|nicht)/.test(value)) return 'no'
  return null
}

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }

  switch (name) {
    case 'settings': return <svg {...common}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-1.7 1.7-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V20h-2.4v-.2a1.7 1.7 0 0 0-1.03-1.56 1.7 1.7 0 0 0-1.88.34l-.06.06-1.7-1.7.06-.06A1.7 1.7 0 0 0 8.46 15a1.7 1.7 0 0 0-1.56-1.03h-.2v-2.4h.2A1.7 1.7 0 0 0 8.46 10a1.7 1.7 0 0 0-.34-1.88l-.06-.06 1.7-1.7.06.06A1.7 1.7 0 0 0 11.7 6.1 1.7 1.7 0 0 0 12.73 4.5v-.2h2.4v.2A1.7 1.7 0 0 0 16.16 6.1a1.7 1.7 0 0 0 1.88.34l.06-.06 1.7 1.7-.06.06A1.7 1.7 0 0 0 19.4 10c.23.62.84 1.03 1.5 1.03h.2v2.4h-.2A1.7 1.7 0 0 0 19.4 15Z" /></svg>
    case 'mic': return <svg {...common}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7" /></svg>
    case 'keyboard': return <svg {...common}><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M6 14h8M16 14h2" /></svg>
    case 'chevron': return <svg {...common}><path d="m9 18 6-6-6-6" /></svg>
    case 'close': return <svg {...common}><path d="m6 6 12 12M18 6 6 18" /></svg>
    case 'check': return <svg {...common}><path d="m5 12 4 4L19 6" /></svg>
    case 'spark': return <svg {...common}><path d="m12 3-1.2 5.8L5 10l5.8 1.2L12 17l1.2-5.8L19 10l-5.8-1.2L12 3ZM19 16l-.5 2.5L16 19l2.5.5L19 22l.5-2.5L22 19l-2.5-.5L19 16Z" /></svg>
    case 'sliders': return <svg {...common}><path d="M4 6h16M4 12h16M4 18h16" /><circle cx="8" cy="6" r="2" fill="currentColor" stroke="none" /><circle cx="16" cy="12" r="2" fill="currentColor" stroke="none" /><circle cx="10" cy="18" r="2" fill="currentColor" stroke="none" /></svg>
    case 'cpu': return <svg {...common}><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9 9h6v6H9zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" /></svg>
    case 'link': return <svg {...common}><path d="M10 13.5 14 10M7.5 16.5l-1 1a3.5 3.5 0 0 1-5-5l3-3a3.5 3.5 0 0 1 5 0M16.5 7.5l1-1a3.5 3.5 0 0 1 5 5l-3 3a3.5 3.5 0 0 1-5 0" /></svg>
    case 'bell': return <svg {...common}><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
    case 'stethoscope': return <svg {...common}><path d="M6 3v5a4 4 0 0 0 8 0V3M4 3h4M12 3h4M17 14a4 4 0 1 0 4 4v-1" /><circle cx="17" cy="14" r="1" /></svg>
    case 'code': return <svg {...common}><path d="m8 9-3 3 3 3M16 9l3 3-3 3M14 5l-4 14" /></svg>
    case 'lock': return <svg {...common}><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
    case 'globe': return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg>
    case 'moon': return <svg {...common}><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5 8.5 8.5 0 1 0 20.5 14.5Z" /></svg>
    case 'sun': return <svg {...common}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42" /></svg>
    case 'monitor': return <svg {...common}><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></svg>
    case 'wifi': return <svg {...common}><path d="M4 9a12 12 0 0 1 16 0M7 12a7.5 7.5 0 0 1 10 0M10 15a3.2 3.2 0 0 1 4 0M12 19h.01" /></svg>
    case 'calendar': return <svg {...common}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></svg>
    case 'mail': return <svg {...common}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></svg>
    case 'music': return <svg {...common}><path d="M9 18V5l10-2v13M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3ZM19 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3Z" /></svg>
    case 'map': return <svg {...common}><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z" /><path d="M9 3v15M15 6v15" /></svg>
    case 'train': return <svg {...common}><rect x="5" y="3" width="14" height="15" rx="3" /><path d="M8 18 6 21M16 18l2 3M8 8h.01M16 8h.01M8 13h8" /></svg>
    case 'cloud': return <svg {...common}><path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19 11a3.5 3.5 0 1 1 0 7H7Z" /></svg>
    case 'search': return <svg {...common}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 5 5" /></svg>
    case 'message': return <svg {...common}><path d="M20 11.5a7.5 7.5 0 0 1-8 7.5 8.5 8.5 0 0 1-4-.9L4 20l1.3-3.2A7.3 7.3 0 0 1 4 11.5 7.5 7.5 0 0 1 12 4a7.5 7.5 0 0 1 8 7.5Z" /></svg>
    case 'back': return <svg {...common}><path d="m15 18-6-6 6-6" /></svg>
  }
}

function ParticleSphere({ state, isDark }: { state: ActiveState; isDark: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const particles = useMemo<Particle[]>(() => {
    const total = 520
    return Array.from({ length: total }, (_, index) => {
      const y = 1 - (index / (total - 1)) * 2
      const radius = Math.sqrt(1 - y * y)
      const theta = Math.PI * (3 - Math.sqrt(5)) * index
      return {
        x: Math.cos(theta) * radius,
        y,
        z: Math.sin(theta) * radius,
        size: 0.65 + Math.random() * 1.7,
        opacity: 0.38 + Math.random() * 0.6,
        phase: Math.random() * Math.PI * 2,
      }
    })
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return
    let frame = 0
    let rotation = 0
    let width = 0
    let height = 0
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const color = isDark ? [255, 49, 72] : [48, 128, 255]
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      const bounds = canvas.getBoundingClientRect()
      width = bounds.width
      height = bounds.height
      canvas.width = width * ratio
      canvas.height = height * ratio
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    const draw = (time: number) => {
      context.clearRect(0, 0, width, height)
      const centerX = width / 2
      const centerY = height / 2
      const radius = Math.min(width, height) * 0.37
      const pulseAmount = state === 'listening' ? 0.055 : state === 'thinking' ? 0.025 : state === 'speaking' ? 0.045 : 0.012
      const wave = state === 'speaking' ? Math.sin(time / 140) * 0.55 + Math.sin(time / 330) * 0.45 : Math.sin(time / (state === 'listening' ? 280 : 680))
      const pulse = 1 + wave * pulseAmount
      const rotationSpeed = reducedMotion ? 0.00004 : state === 'thinking' ? 0.0009 : 0.00045
      rotation += rotationSpeed * 16
      const projected = particles.map((particle) => {
        const wobble = Math.sin(time / 900 + particle.phase) * (state === 'idle' ? 0.008 : 0.014)
        const x = particle.x * Math.cos(rotation) - particle.z * Math.sin(rotation)
        const z = particle.x * Math.sin(rotation) + particle.z * Math.cos(rotation)
        const y = particle.y + wobble
        const depth = (z + 1) / 2
        return {
          x: centerX + x * radius * pulse,
          y: centerY + y * radius * pulse,
          z,
          depth,
          size: particle.size * (0.7 + depth * 0.8),
          opacity: particle.opacity * (0.22 + depth * 0.78),
        }
      })

      context.save()
      context.globalCompositeOperation = 'lighter'
      context.lineWidth = 0.55
      for (let index = 0; index < projected.length; index += 3) {
        const current = projected[index]
        const next = projected[(index + 13) % projected.length]
        const distance = Math.hypot(current.x - next.x, current.y - next.y)
        if (distance < radius * 0.44) {
          context.strokeStyle = `rgba(${color.join(',')}, ${0.08 + current.depth * 0.16})`
          context.beginPath()
          context.moveTo(current.x, current.y)
          context.lineTo(next.x, next.y)
          context.stroke()
        }
      }
      projected.forEach((particle, index) => {
        const glow = index % 19 === 0 ? 4.5 : 0
        context.fillStyle = `rgba(${color.join(',')}, ${particle.opacity})`
        context.shadowBlur = glow
        context.shadowColor = `rgb(${color.join(',')})`
        context.beginPath()
        context.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2)
        context.fill()
      })
      context.restore()
      frame = window.requestAnimationFrame(draw)
    }
    resize()
    window.addEventListener('resize', resize)
    frame = window.requestAnimationFrame(draw)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
    }
  }, [isDark, particles, state])

  return <div className={`sphere sphere-${state}`}><div className="sphere-halo" /><canvas ref={canvasRef} aria-label="Animierte JARVIS Partikelkugel" /></div>
}

function ThemeChoice({ mode, current, icon, label, onClick }: { mode: ThemeMode; current: ThemeMode; icon: IconName; label: string; onClick: () => void }) {
  return <button type="button" className={`theme-choice ${current === mode ? 'selected' : ''}`} onClick={onClick}><Icon name={icon} size={18} /><span>{label}</span>{current === mode && <Icon name="check" size={16} />}</button>
}

function formatReminderDate(value: string): string {
  return new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function toDateTimeLocal(value: string): string {
  const date = new Date(value)
  const pad = (number: number) => String(number).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function ReminderItem({ reminder, onUpdate, onDelete }: { reminder: Reminder; onUpdate: (id: string, input: Partial<Pick<Reminder, 'title' | 'remind_at' | 'status'>>) => void; onDelete: (id: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(reminder.title)
  const [when, setWhen] = useState(toDateTimeLocal(reminder.remind_at))
  const save = () => {
    if (!title.trim() || !when) return
    onUpdate(reminder.id, { title: title.trim(), remind_at: new Date(when).toISOString() })
    setEditing(false)
  }
  return <div className={`reminder-item ${reminder.status !== 'pending' ? 'completed' : ''}`}>
    {editing ? <div className="reminder-edit"><input value={title} onChange={(event) => setTitle(event.target.value)} aria-label="Erinnerungstitel" /><input type="datetime-local" value={when} onChange={(event) => setWhen(event.target.value)} aria-label="Erinnerungszeitpunkt" /><div className="reminder-actions"><button type="button" onClick={save}>Speichern</button><button type="button" onClick={() => setEditing(false)}>Abbrechen</button></div></div> : <><div className="reminder-copy"><strong>{reminder.title}</strong><small>{formatReminderDate(reminder.remind_at)}{reminder.status !== 'pending' ? ' · Erledigt' : ''}</small></div><div className="reminder-actions"><button type="button" onClick={() => onUpdate(reminder.id, { status: reminder.status === 'pending' ? 'completed' : 'pending' })}>{reminder.status === 'pending' ? 'Erledigt' : 'Öffnen'}</button><button type="button" onClick={() => setEditing(true)}>Ändern</button><button type="button" onClick={() => onDelete(reminder.id)}>Löschen</button></div></>}
  </div>
}

function MemoryItem({ item, onUpdate, onDelete }: { item: Memory; onUpdate: (id: string, content: string) => void; onDelete: (id: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [content, setContent] = useState(item.content)
  const save = () => {
    if (!content.trim()) return
    onUpdate(item.id, content.trim())
    setEditing(false)
  }
  return <div className="memory-row">
    {editing
      ? <div className="reminder-edit"><input value={content} onChange={(event) => setContent(event.target.value)} aria-label="Gespeicherte Information" /><div className="reminder-actions"><button type="button" onClick={save}>Speichern</button><button type="button" onClick={() => { setContent(item.content); setEditing(false) }}>Abbrechen</button></div></div>
      : <><div><strong>{item.content}</strong><small>{item.label} · {formatReminderDate(item.created_at)}</small></div><div className="reminder-actions"><button type="button" onClick={() => setEditing(true)}>Ändern</button><button type="button" onClick={() => onDelete(item.id)}>Löschen</button></div></>}
  </div>
}

function AiSettingsCard() {
  const [settings, setSettings] = useState<AiSettings | null>(null)
  const [provider, setProvider] = useState('groq')
  const [model, setModel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const refresh = () => getAiSettings().then((loaded) => {
    setSettings(loaded)
    setProvider(loaded.provider)
    setModel(loaded.model)
  })

  useEffect(() => {
    void refresh().catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Die Einstellungen konnten nicht geladen werden.'))
  }, [])

  const current = settings?.providers.find((item) => item.id === provider)
  const status = !settings ? 'Wird geladen ...' : current?.hasKey ? 'Schlüssel gespeichert (nur auf dem Server)' : settings.envFallback && provider === 'groq' ? 'Es wird der Server-Schlüssel des Projekts verwendet' : 'Kein Schlüssel hinterlegt'

  const save = () => {
    if (busy) return
    setBusy(true)
    setMessage('')
    void saveAiSettings(provider, model, apiKey)
      .then(() => { setApiKey(''); setMessage(apiKey.trim() ? 'Schlüssel geprüft und gespeichert.' : 'Einstellungen gespeichert.'); return refresh() })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Das Speichern ist fehlgeschlagen.'))
      .finally(() => setBusy(false))
  }

  const removeKey = () => {
    if (busy) return
    setBusy(true)
    setMessage('')
    void deleteAiKey(provider)
      .then(() => { setMessage('Schlüssel gelöscht.'); return refresh() })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Das Löschen ist fehlgeschlagen.'))
      .finally(() => setBusy(false))
  }

  return <section className="settings-card">
    <div className="card-heading"><span>KI-Anbieter</span><small>Der Schlüssel wird nur auf dem Server gespeichert und nie wieder angezeigt.</small></div>
    <div className="theme-choices">
      {(settings?.providers ?? []).map((item) => <button type="button" key={item.id} className={`theme-choice ${provider === item.id ? 'selected' : ''}`} onClick={() => { setProvider(item.id); setModel('') }}><span>{item.label}</span>{provider === item.id && <Icon name="check" size={16} />}</button>)}
    </div>
    <div className="ai-form">
      <label><small>Modell</small><input value={model} onChange={(event) => setModel(event.target.value)} placeholder={current?.defaultModel ?? ''} autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-label="Modellname" /></label>
      <label><small>API-Schlüssel</small><input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={current?.hasKey ? 'Neuer Schlüssel (optional)' : 'Schlüssel einfügen'} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-label="API-Schlüssel" /></label>
      <small className="ai-status">{status}</small>
      {message && <small className="ai-message" role="status">{message}</small>}
      <button type="button" className="diagnostic-action full" onClick={save} disabled={busy || !settings}>{busy ? 'Einen Moment ...' : 'Speichern'}</button>
      {current?.hasKey && <button type="button" className="diagnostic-action full" onClick={removeKey} disabled={busy}>Schlüssel löschen</button>}
    </div>
  </section>
}

type SettingsPanelProps = {
  themeMode: ThemeMode
  setThemeMode: (mode: ThemeMode) => void
  onClose: () => void
  reminders: Reminder[]
  memory: Memory[]
  onUpdateReminder: (id: string, input: Partial<Pick<Reminder, 'title' | 'remind_at' | 'status'>>) => void
  onDeleteReminder: (id: string) => void
  onUpdateMemory: (id: string, content: string) => void
  onDeleteMemory: (id: string) => void
  onRequestNotifications: () => void
  notificationPermission: NotificationPermission | 'unsupported' | 'unknown'
  diagnostics: Diagnostics | null
  onRunDiagnostics: () => void
  microphoneStatus: PermissionState | 'unknown' | 'unavailable'
  speechOutput: boolean
  speechInput: boolean
  prefs: Prefs
  onPrefsChange: (prefs: Prefs) => void
  onSignOut: () => void
}

function SettingsPanel(props: SettingsPanelProps) {
  const { themeMode, setThemeMode, onClose, reminders, memory, onUpdateReminder, onDeleteReminder, onUpdateMemory, onDeleteMemory, onRequestNotifications, notificationPermission, diagnostics, onRunDiagnostics, microphoneStatus, speechOutput, speechInput, prefs, onPrefsChange, onSignOut } = props
  const [activeSection, setActiveSection] = useState('general')
  const active = settingSections.find((section) => section.id === activeSection) ?? settingSections[0]
  const micDetail = microphoneStatus === 'granted' ? 'Erlaubt' : microphoneStatus === 'denied' ? 'Blockiert (in den Safari-Einstellungen ändern)' : 'Wird bei der ersten Nutzung angefragt'
  const aiHealthy = diagnostics ? diagnostics.aiReachable && diagnostics.databaseReachable : false

  return <div className="settings-layer" role="dialog" aria-modal="true" aria-label="JARVIS Einstellungen">
    <aside className="settings-sidebar">
      <div className="settings-sidebar-top"><div><span className="eyebrow">JARVIS</span><h2>Einstellungen</h2></div><button className="icon-button close-mobile" type="button" onClick={onClose} aria-label="Einstellungen schließen"><Icon name="close" /></button></div>
      <nav aria-label="Einstellungsbereiche">
        {settingSections.map((section) => <button type="button" key={section.id} className={`settings-nav-row ${activeSection === section.id ? 'active' : ''}`} onClick={() => setActiveSection(section.id)}><span className="nav-icon"><Icon name={section.icon} size={18} /></span><span><strong>{section.label}</strong><small>{section.description}</small></span><Icon name="chevron" size={17} /></button>)}
      </nav>
      <div className="settings-sidebar-footer"><span className={`status-dot ${diagnostics && !aiHealthy ? 'warning' : ''}`} />{diagnostics ? (aiHealthy ? 'System bereit' : 'Aufmerksamkeit erforderlich') : 'Nicht geprüft'} <span>v0.2.0</span></div>
    </aside>
    <main className="settings-content">
      <header className="settings-header"><button className="back-button" type="button" onClick={onClose}><Icon name="back" size={20} />Startseite</button><button className="icon-button close-desktop" type="button" onClick={onClose} aria-label="Einstellungen schließen"><Icon name="close" /></button></header>
      <div className="settings-title"><span className="section-icon"><Icon name={active.icon} size={20} /></span><div><span className="eyebrow">KONFIGURATION</span><h1>{active.label}</h1><p>{active.description}</p></div></div>
      {activeSection === 'general' && <section className="settings-card"><SettingRow icon="globe" label="Sprache" detail="Deutsch" /><SettingRow icon="spark" label="Begrüßung beim ersten Antippen" detail="Hallo Master. JARVIS ist bereit." toggleOn={prefs.greet} onToggle={() => onPrefsChange({ ...prefs, greet: !prefs.greet })} /><button type="button" className="diagnostic-action full" onClick={onSignOut}>Abmelden</button></section>}
      {activeSection === 'appearance' && <section className="settings-card"><div className="card-heading"><span>Darstellung</span><small>Wähle, wie JARVIS aussehen soll.</small></div><div className="theme-choices"><ThemeChoice mode="automatic" current={themeMode} icon="monitor" label="Automatisch" onClick={() => setThemeMode('automatic')} /><ThemeChoice mode="light" current={themeMode} icon="sun" label="Hell" onClick={() => setThemeMode('light')} /><ThemeChoice mode="dark" current={themeMode} icon="moon" label="Dunkel" onClick={() => setThemeMode('dark')} /></div><SettingRow icon="spark" label="Bewegung reduzieren" detail="Folgt der Systemeinstellung des Geräts" /></section>}
      {activeSection === 'voice' && <section className="settings-card"><SettingRow icon="mic" label="Spracheingabe" detail={speechInput ? 'Deutsch (Deutschland), vom Browser bereitgestellt' : 'Dieser Browser unterstützt sie nicht'} /><SettingRow icon="message" label="Sprachausgabe" detail={speechOutput ? 'Systemstimme, Antworten werden vorgelesen' : 'Dieser Browser unterstützt sie nicht'} toggleOn={speechOutput && prefs.speak} onToggle={speechOutput ? () => onPrefsChange({ ...prefs, speak: !prefs.speak }) : undefined} disabled={!speechOutput} /><SettingRow icon="wifi" label="Mikrofonzugriff" detail={micDetail} /></section>}
      {activeSection === 'models' && <AiSettingsCard />}
      {activeSection === 'connections' && (
        <section className="settings-card">
          <div className="card-heading">
            <span>Deine Dienste</span>
            <small>Echte Verbindungen mit Status, letzter Sync und Fehlermeldungen. Zugangsdaten werden nur serverseitig gespeichert.</small>
          </div>
          {connectionDefs.map((def) => {
            const list = (typeof window !== 'undefined' ? (window as unknown as { __jarvisConnections?: Connection[] }).__jarvisConnections : undefined) ?? []
            const conn = list.find((c: Connection) => c.service === def.service)
            const status = conn?.status ?? 'disconnected'
            const statusLabel =
              status === 'connected' ? 'Verbunden' :
              status === 'error' ? 'Fehler' :
              status === 'connecting' ? 'Verbindet…' :
              status === 'paused' ? 'Pausiert' : 'Nicht verbunden'
            const statusClass = status === 'connected' ? 'ok' : status === 'error' ? 'error' : 'warning'
            const detail = conn?.last_error
              ? conn.last_error
              : conn?.last_sync_at
                ? `Zuletzt: ${new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(conn.last_sync_at))}`
                : status === 'connected' ? 'Aktiv' : 'Noch nicht eingerichtet'
            return (
              <div className="provider-row" key={def.service}>
                <span className="connection-icon"><Icon name={def.icon} size={18} /></span>
                <div className="provider-info">
                  <strong>{def.name}</strong>
                  <small>{detail}</small>
                </div>
                <span className={`status-label ${statusClass}`}>{statusLabel}</span>
              </div>
            )
          })}
          <p className="ai-status" style={{ marginTop: 12 }}>
            Untis, iCloud und Ordio werden über die Edge Function <code>jarvis-integrations</code> angebunden.
            Die Verbindungsformulare und der Tagesplan sind in v0.3 aktiv – Zugangsdaten trägst du in den jeweiligen Bereichen ein (siehe Installationsanleitung).
          </p>
        </section>
      )}
      {activeSection === 'reminders' && <section className="settings-card"><div className="card-heading"><span>Deine Erinnerungen</span><small>JARVIS speichert nur ausdrücklich angelegte Erinnerungen.</small><button type="button" className="diagnostic-action" onClick={onRequestNotifications}>{notificationPermission === 'granted' ? 'Benachrichtigungen erlaubt' : notificationPermission === 'unsupported' ? 'Benachrichtigungen nicht verfügbar' : 'Benachrichtigungen erlauben'}</button></div>{reminders.length === 0 ? <div className="empty-state">Noch keine Erinnerungen angelegt.</div> : reminders.map((reminder) => <ReminderItem key={reminder.id} reminder={reminder} onUpdate={onUpdateReminder} onDelete={onDeleteReminder} />)}</section>}
      {activeSection === 'memory' && <section className="settings-card"><div className="card-heading"><span>Ausdrücklich gemerkt</span><small>JARVIS speichert nur nach deiner Zustimmung. Du kannst alles ändern und löschen.</small></div>{memory.length === 0 ? <div className="empty-state">Noch nichts gemerkt.</div> : memory.map((item) => <MemoryItem key={item.id} item={item} onUpdate={onUpdateMemory} onDelete={onDeleteMemory} />)}</section>}
      {activeSection === 'diagnostics' && <section className="settings-card"><div className={`diagnostic-banner ${aiHealthy ? 'healthy' : ''}`}><span className="diagnostic-check"><Icon name="check" size={18} /></span><div><strong>{diagnostics ? (aiHealthy ? 'System bereit' : 'Aufmerksamkeit erforderlich') : 'Noch nicht geprüft'}</strong><small>{diagnostics ? 'Die letzte Prüfung ist abgeschlossen.' : 'Prüfe die Verbindungen von JARVIS.'}</small></div></div><SettingRow icon="cpu" label="KI-Anbieter" detail={diagnostics ? diagnostics.details.ai : 'Noch nicht geprüft'} /><SettingRow icon="wifi" label="Datenbank" detail={diagnostics ? diagnostics.details.database : 'Noch nicht geprüft'} /><SettingRow icon="message" label="Sprachausgabe" detail={speechOutput ? 'Verfügbar' : 'Nicht verfügbar'} /><SettingRow icon="mic" label="Spracheingabe" detail={speechInput ? 'Verfügbar' : 'Nicht verfügbar'} /><SettingRow icon="mic" label="Mikrofon" detail={micDetail} /><button type="button" className="diagnostic-action full" onClick={onRunDiagnostics}>Diagnose ausführen</button></section>}
      {activeSection === 'development' && <section className="settings-card"><div className="development-note"><Icon name="code" size={24} /><strong>JARVIS-Entwicklung</strong><p>Hier werden später geprüfte Änderungsvorschläge, Tests und Versionen sichtbar. Eigenständige Änderungen sind nicht aktiviert.</p></div></section>}
      {activeSection === 'privacy' && <section className="settings-card"><SettingRow icon="mic" label="Mikrofon" detail="Nur nach deiner Zustimmung im Browser" /><SettingRow icon="lock" label="API-Schlüssel" detail="Nur auf dem Server, nie im Frontend" /><SettingRow icon="spark" label="Gedächtnis" detail="Speichern nur nach deiner Bestätigung" /><SettingRow icon="message" label="Gesprächsdaten" detail="Werden nicht dauerhaft gespeichert" /></section>}
    </main>
  </div>
}

function SettingRow({ icon, label, detail, toggleOn = false, disabled = false, onToggle }: { icon: IconName; label: string; detail: string; toggleOn?: boolean; disabled?: boolean; onToggle?: () => void }) {
  return <div className={`setting-row ${disabled ? 'disabled' : ''}`}><span className="row-icon"><Icon name={icon} size={18} /></span><span className="setting-copy"><strong>{label}</strong><small>{detail}</small></span>{onToggle ? <button type="button" role="switch" aria-checked={toggleOn} aria-label={label} className={`toggle ${toggleOn ? 'on' : ''}`} onClick={onToggle} disabled={disabled}><span /></button> : <span className="row-end" />}</div>
}

function JarvisHome({ onSignOut }: { onSignOut: () => void }) {
  const [themeMode, setThemeMode] = useState<ThemeMode>('automatic')
  const [systemDark, setSystemDark] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [textOpen, setTextOpen] = useState(false)
  const [text, setText] = useState('')
  const [state, setState] = useState<ActiveState>('idle')
  const [sessionOn, setSessionOn] = useState(false)
  const [notice, setNotice] = useState('')
  const [sending, setSending] = useState(false)
  const [conversation, setConversation] = useState<ConversationMessage[]>([])
  const [reminders, setReminders] = useState<Reminder[]>([])
  const [memory, setMemory] = useState<Memory[]>([])
  const [, setConnections] = useState<Connection[]>([])
  const [, setTasks] = useState<Task[]>([])
  const [pendingView, setPendingView] = useState<Pending | null>(null)
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs)
  const [diagnostics, setDiagnostics] = useState<Diagnostics | null>(null)
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported' | 'unknown'>('unknown')
  const [microphoneStatus, setMicrophoneStatus] = useState<PermissionState | 'unknown' | 'unavailable'>('unknown')
  const sessionRef = useRef(false)
  const silentRef = useRef(0)
  const busyRef = useRef(false)
  const greetedRef = useRef(false)
  const pendingRef = useRef<Pending | null>(null)
  const listenerRef = useRef<Listener | null>(null)
  const utteranceRef = useRef<(spoken: string) => void>(() => undefined)
  const endedRef = useRef<(gotResult: boolean) => void>(() => undefined)
  const errorRef = useRef<(kind: 'denied' | 'other') => void>(() => undefined)
  const isDark = themeMode === 'dark' || (themeMode === 'automatic' && systemDark)
  const activeTheme = isDark ? 'dark' : 'light'
  const hasSpeechOutput = speechOutputAvailable()
  const hasSpeechInput = speechInputAvailable()

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => setSystemDark(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = activeTheme
    const themeColor = document.querySelector('meta[name="theme-color"]')
    themeColor?.setAttribute('content', isDark ? '#07090d' : '#f5f8fc')
  }, [activeTheme, isDark])

  useEffect(() => {
    void Promise.all([loadReminders(), loadMemory(), listConnections().catch(() => [] as Connection[]), loadTasks().catch(() => [] as Task[])]).then(([loadedReminders, loadedMemory, loadedConnections, loadedTasks]) => {
      setReminders(loadedReminders)
      setConnections(loadedConnections)
      setTasks(loadedTasks)
      // Für die Settings-Anzeige (ohne Props-Explosion in dieser Version)
      ;(window as unknown as { __jarvisConnections?: Connection[] }).__jarvisConnections = loadedConnections
      setMemory(loadedMemory)
    }).catch(() => setNotice('Die persönlichen Daten konnten nicht geladen werden.'))
  }, [])

  useEffect(() => {
    if (!('Notification' in window)) {
      setNotificationPermission('unsupported')
      return
    }
    setNotificationPermission(Notification.permission)
  }, [])

  useEffect(() => {
    if (!('permissions' in navigator)) {
      setMicrophoneStatus('unavailable')
      return
    }
    let status: PermissionStatus | undefined
    void navigator.permissions.query({ name: 'microphone' as PermissionName }).then((permission) => {
      status = permission
      setMicrophoneStatus(permission.state)
      permission.onchange = () => setMicrophoneStatus(permission.state)
    }).catch(() => setMicrophoneStatus('unknown'))
    return () => {
      if (status) status.onchange = null
    }
  }, [])

  useEffect(() => scheduleReminderNotifications(reminders), [reminders, notificationPermission])

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(''), 4200)
    return () => window.clearTimeout(timeout)
  }, [notice])

  const changePrefs = (next: Prefs) => {
    setPrefs(next)
    try { window.localStorage.setItem(prefsKey, JSON.stringify(next)) } catch { /* Speicher nicht verfügbar */ }
  }

  // --- Sprachsitzung -------------------------------------------------------------------------------------------

  const endSession = (message?: string) => {
    sessionRef.current = false
    setSessionOn(false)
    listenerRef.current?.stop()
    cancelSpeech()
    setState('idle')
    if (message) setNotice(message)
  }

  const startListening = () => {
    if (!sessionRef.current) return
    if (!listenerRef.current) {
      listenerRef.current = createListener({
        onResult: (spoken) => utteranceRef.current(spoken),
        onEnd: (gotResult) => endedRef.current(gotResult),
        onError: (kind) => errorRef.current(kind),
      })
    }
    const listener = listenerRef.current
    if (!listener) {
      endSession('Spracheingabe wird von diesem Browser nicht unterstützt. Nutze das Tastatursymbol.')
      return
    }
    setState('listening')
    try {
      listener.start()
    } catch {
      endSession('Die Spracheingabe konnte nicht gestartet werden.')
    }
  }

  const afterSpeech = () => {
    setState('idle')
    if (sessionRef.current) window.setTimeout(startListening, 400)
  }

  // Spricht vollständig, ohne Abbruch durch Mikrofon oder Tippen. Danach hört JARVIS wieder zu, falls die Sitzung läuft.
  const say = (message: string, showText: boolean) => {
    const speaking = prefs.speak && hasSpeechOutput
    if (showText || !speaking) setNotice(message)
    if (!speaking) {
      afterSpeech()
      return
    }
    listenerRef.current?.stop()
    setState('speaking')
    const started = speakGerman(message, () => setState('speaking'), afterSpeech)
    if (!started) afterSpeech()
  }

  const sendToJarvis = async (message: string, showText: boolean) => {
    if (busyRef.current) return
    busyRef.current = true
    setSending(true)
    setState('thinking')
    try {
      const currentMemory = await loadMemory().catch(() => memory)
      const response = await askJarvis(message, conversation, currentMemory)
      setConversation((current) => [...current, { role: 'user' as const, content: message }, { role: 'assistant' as const, content: response.reply }].slice(-12))
      let answer = response.reply
      if (response.action === 'create_reminder' && response.reminder) {
        const reminderDate = new Date(response.reminder.remindAt)
        if (!Number.isFinite(reminderDate.getTime()) || reminderDate.getTime() <= Date.now()) {
          answer = 'Master, ich konnte die Erinnerung nicht anlegen, der Zeitpunkt war nicht eindeutig.'
        } else {
          try {
            const created = await createReminder(response.reminder)
            setReminders((current) => [...current, created].sort((a, b) => new Date(a.remind_at).getTime() - new Date(b.remind_at).getTime()))
          } catch {
            answer = 'Master, ich konnte antworten, aber die Erinnerung ist gerade nicht gespeichert worden.'
          }
        }
      }
      if (response.action === 'memory_add' && response.memory) {
        const pending: Pending = { kind: 'add', memory: response.memory }
        pendingRef.current = pending
        setPendingView(pending)
        answer = `Soll ich mir merken: ${response.memory.content}? Sag Ja oder Nein.`
      }
      if (response.action === 'memory_remove' && response.memory) {
        const wanted = response.memory.content.trim().toLocaleLowerCase('de-DE')
        const target = currentMemory.find((item) => item.content.trim().toLocaleLowerCase('de-DE') === wanted)
        if (target) {
          const pending: Pending = { kind: 'remove', id: target.id, content: target.content }
          pendingRef.current = pending
          setPendingView(pending)
          answer = `Soll ich wirklich vergessen: ${target.content}? Sag Ja oder Nein.`
        } else {
          answer = 'Dazu habe ich nichts Gespeichertes gefunden, Master.'
        }
      }
      say(answer, showText)
    } catch (error) {
      say(error instanceof JarvisError ? error.message : 'JARVIS ist gerade nicht erreichbar. Bitte prüfe die Systemdiagnose.', true)
    } finally {
      busyRef.current = false
      setSending(false)
    }
  }

  const confirmPending = async () => {
    const pending = pendingRef.current
    if (!pending) return
    pendingRef.current = null
    setPendingView(null)
    try {
      if (pending.kind === 'add') {
        const created = await createMemory(pending.memory)
        setMemory((current) => [created, ...current])
        say('Gespeichert, Master.', false)
      } else {
        await deleteMemory(pending.id)
        setMemory((current) => current.filter((item) => item.id !== pending.id))
        say('Erledigt. Ich habe es vergessen.', false)
      }
    } catch {
      say('Das hat leider nicht geklappt, Master.', true)
    }
  }

  const discardPending = () => {
    pendingRef.current = null
    setPendingView(null)
    say('Verstanden, es bleibt unverändert.', false)
  }

  const handleUtterance = (spoken: string, showText: boolean) => {
    silentRef.current = 0
    listenerRef.current?.stop()
    if (pendingRef.current) {
      const answer = parseYesNo(spoken)
      if (answer === 'yes') { void confirmPending(); return }
      if (answer === 'no') { discardPending(); return }
      pendingRef.current = null
      setPendingView(null)
    }
    void sendToJarvis(spoken, showText)
  }

  useEffect(() => {
    utteranceRef.current = (spoken) => handleUtterance(spoken, false)
    endedRef.current = (gotResult) => {
      if (!sessionRef.current || gotResult || busyRef.current) return
      silentRef.current += 1
      if (silentRef.current >= 4) {
        endSession('Ich höre nicht mehr zu, Master. Tippe auf die Kugel, wenn du mich brauchst.')
        return
      }
      window.setTimeout(startListening, 250)
    }
    errorRef.current = (kind) => {
      if (kind === 'denied') setMicrophoneStatus('denied')
      endSession(kind === 'denied' ? 'Der Mikrofonzugriff wurde nicht erlaubt. Bitte erlaube ihn in den Safari-Einstellungen.' : 'Die Spracherkennung ist ausgefallen. Bitte tippe erneut auf die Kugel.')
    }
  })

  useEffect(() => {
    const stopOnHide = () => { if (document.hidden && sessionRef.current) endSession() }
    document.addEventListener('visibilitychange', stopOnHide)
    return () => {
      document.removeEventListener('visibilitychange', stopOnHide)
      listenerRef.current?.stop()
      cancelSpeech()
    }
  }, [])

  const handleSphereTap = () => {
    // Während JARVIS denkt oder spricht, wird er nicht unterbrochen.
    if (state === 'speaking' || state === 'thinking') return
    if (sessionRef.current) {
      endSession()
      return
    }
    if (!hasSpeechInput) {
      setNotice('Spracheingabe wird von diesem Browser nicht unterstützt. Nutze das Tastatursymbol.')
      return
    }
    sessionRef.current = true
    setSessionOn(true)
    silentRef.current = 0
    if (!greetedRef.current && prefs.greet) {
      greetedRef.current = true
      say('Hallo Master. JARVIS ist bereit.', false)
    } else {
      greetedRef.current = true
      startListening()
    }
  }

  // --- Einstellungen -------------------------------------------------------------------------------------------

  const handleRunDiagnostics = () => {
    void runDiagnostics().then(setDiagnostics).catch((error: unknown) => setNotice(error instanceof Error ? error.message : 'Die Systemdiagnose ist momentan nicht erreichbar.'))
  }

  const handleRequestNotifications = () => {
    void requestReminderPermission().then((permission) => setNotificationPermission(permission))
  }

  const handleUpdateReminder = (id: string, input: Partial<Pick<Reminder, 'title' | 'remind_at' | 'status'>>) => {
    void updateReminder(id, input).then((updated) => {
      setReminders((current) => current.map((item) => item.id === id ? updated : item))
    }).catch(() => setNotice('Die Erinnerung konnte nicht geändert werden.'))
  }

  const handleDeleteReminder = (id: string) => {
    void deleteReminder(id).then(() => setReminders((current) => current.filter((item) => item.id !== id))).catch(() => setNotice('Die Erinnerung konnte nicht gelöscht werden.'))
  }

  const handleUpdateMemory = (id: string, content: string) => {
    void updateMemory(id, content).then((updated) => setMemory((current) => current.map((item) => item.id === id ? updated : item))).catch(() => setNotice('Die Information konnte nicht geändert werden.'))
  }

  const handleDeleteMemory = (id: string) => {
    void deleteMemory(id).then(() => setMemory((current) => current.filter((item) => item.id !== id))).catch(() => setNotice('Die Information konnte nicht gelöscht werden.'))
  }

  const submitText = () => {
    const value = text.trim()
    if (!value || sending) return
    setText('')
    setTextOpen(false)
    handleUtterance(value, true)
  }

  const handleTextKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') submitText()
  }

  const stateLabel = state === 'listening' ? 'ICH HÖRE ZU ...' : state === 'thinking' ? 'ICH DENKE NACH ...' : state === 'speaking' ? 'JARVIS ANTWORTET ...' : sessionOn ? '' : 'TIPPE AUF DIE KUGEL'

  return <div className={`jarvis-app theme-${activeTheme}`}>
    <div className="ambient ambient-top" /><div className="ambient ambient-bottom" />
    <header className="home-header"><div className="brand"><span className="brand-word">JARVIS</span><span className="brand-line" /><span className="brand-subtitle">PERSONAL AI ASSISTANT</span></div><button type="button" className="settings-button" onClick={() => setSettingsOpen(true)} aria-label="Einstellungen öffnen"><Icon name="settings" size={23} /></button></header>
    <main className="home-main"><div className="greeting"><span className="eyebrow">PERSÖNLICHER ASSISTENT</span><h1>Hallo Master<span className="greeting-dot">.</span></h1><span className="greeting-line" /></div><button type="button" className="sphere-tap" onClick={handleSphereTap} aria-label={sessionOn ? 'Sprachsitzung beenden' : 'JARVIS aktivieren'}><ParticleSphere state={state} isDark={isDark} /></button><span className={`voice-label standalone ${state}`} aria-live="polite">{stateLabel}</span></main>
    <footer className="home-footer"><span className="footer-status"><span className="status-dot" />{state === 'idle' ? 'System bereit' : 'Interaktion aktiv'}</span><button type="button" className="keyboard-button icon-only" onClick={() => setTextOpen(true)} aria-label="Textmodus öffnen"><Icon name="keyboard" size={20} /></button></footer>
    {notice && <div className="notice" role="status"><Icon name="check" size={17} />{notice}</div>}
    {pendingView && <div className="text-sheet confirm-sheet" role="alertdialog" aria-label="Bestätigung"><div className="sheet-handle" /><div className="sheet-heading"><div><span className="eyebrow">{pendingView.kind === 'add' ? 'MERKEN?' : 'VERGESSEN?'}</span><h2>{pendingView.kind === 'add' ? pendingView.memory.content : pendingView.content}</h2></div></div><div className="confirm-actions"><button type="button" className="diagnostic-action" onClick={() => { void confirmPending() }}>{pendingView.kind === 'add' ? 'Merken' : 'Vergessen'}</button><button type="button" className="diagnostic-action" onClick={discardPending}>Abbrechen</button></div></div>}
    {textOpen && <div className="text-sheet"><div className="sheet-handle" /><div className="sheet-heading"><div><span className="eyebrow">ALTERNATIVE EINGABE</span><h2>Was kann ich für dich tun?</h2></div><button type="button" className="icon-button" onClick={() => setTextOpen(false)} aria-label="Textmodus schließen"><Icon name="close" /></button></div><div className="text-field"><Icon name="message" size={19} /><input autoFocus value={text} onChange={(event) => setText(event.target.value)} onKeyDown={handleTextKeyDown} placeholder="Schreibe JARVIS ..." aria-label="Nachricht an JARVIS" /><button type="button" onClick={submitText} disabled={sending} aria-label="Nachricht senden"><Icon name="spark" size={19} /></button></div></div>}
    {settingsOpen && <SettingsPanel themeMode={themeMode} setThemeMode={setThemeMode} onClose={() => setSettingsOpen(false)} reminders={reminders} memory={memory} onUpdateReminder={handleUpdateReminder} onDeleteReminder={handleDeleteReminder} onUpdateMemory={handleUpdateMemory} onDeleteMemory={handleDeleteMemory} onRequestNotifications={handleRequestNotifications} notificationPermission={notificationPermission} diagnostics={diagnostics} onRunDiagnostics={handleRunDiagnostics} microphoneStatus={microphoneStatus} speechOutput={hasSpeechOutput} speechInput={hasSpeechInput} prefs={prefs} onPrefsChange={changePrefs} onSignOut={onSignOut} />}
  </div>
}

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!supabaseConfigured) {
      setReady(true)
      return
    }
    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    }).catch(() => setReady(true))
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!ready) return <div className="boot" />
  if (!session) return <Login />
  return <JarvisHome key={session.user.id} onSignOut={() => { void supabase.auth.signOut() }} />
}

export default App
