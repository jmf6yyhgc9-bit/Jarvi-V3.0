// Spracheingabe (Web Speech API) und Sprachausgabe (speechSynthesis) für JARVIS.

type RecognitionItem = { transcript: string }
type RecognitionResult = { 0: RecognitionItem; isFinal: boolean }
type RecognitionEvent = { results: ArrayLike<RecognitionResult> }
type RecognitionErrorEvent = { error: string }
type RecognitionInstance = {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: RecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type RecognitionConstructor = new () => RecognitionInstance
type SpeechWindow = Window & {
  SpeechRecognition?: RecognitionConstructor
  webkitSpeechRecognition?: RecognitionConstructor
}

function recognitionConstructor(): RecognitionConstructor | undefined {
  const speechWindow = window as SpeechWindow
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
}

export function speechInputAvailable(): boolean {
  return recognitionConstructor() !== undefined
}

export type ListenerHandlers = {
  onResult: (text: string) => void
  onEnd: (gotResult: boolean) => void
  onError: (kind: 'denied' | 'other') => void
}
export type Listener = { start: () => void; stop: () => void }

// Ein Zuhör-Durchgang pro start(). Das Ende ohne Ergebnis wird über onEnd(false) gemeldet,
// damit die Oberfläche den nächsten Durchgang anstoßen kann (Dauerzuhören ohne Ton).
export function createListener(handlers: ListenerHandlers): Listener | null {
  const Constructor = recognitionConstructor()
  if (!Constructor) return null
  let current: RecognitionInstance | null = null

  const stop = () => {
    const recognition = current
    current = null
    if (!recognition) return
    recognition.onresult = null
    recognition.onerror = null
    recognition.onend = null
    try { recognition.abort() } catch { /* bereits beendet */ }
  }

  const start = () => {
    stop()
    const recognition = new Constructor()
    let gotResult = false
    let failed = false
    recognition.lang = 'de-DE'
    recognition.interimResults = false
    recognition.continuous = false
    recognition.onresult = (event) => {
      const text = event.results[0]?.[0]?.transcript?.trim() ?? ''
      if (!text || gotResult) return
      gotResult = true
      handlers.onResult(text)
    }
    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        failed = true
        handlers.onError('denied')
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        failed = true
        handlers.onError('other')
      }
    }
    recognition.onend = () => {
      if (current !== recognition) return
      current = null
      if (!failed) handlers.onEnd(gotResult)
    }
    current = recognition
    recognition.start()
  }

  return { start, stop }
}

function pickGermanVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices().filter((voice) => voice.lang.toLowerCase().startsWith('de'))
  return voices.find((voice) => /premium|enhanced|erweitert/i.test(voice.name))
    ?? voices.find((voice) => voice.lang === 'de-DE')
    ?? voices[0]
}

// Lange Antworten werden satzweise gesprochen. iOS bricht sonst längere Äußerungen mitten im Satz ab.
function splitIntoChunks(text: string): string[] {
  const sentences = text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?…])\s+/)
  const chunks: string[] = []
  for (const sentence of sentences) {
    const last = chunks[chunks.length - 1]
    if (last !== undefined && last.length + sentence.length < 160) chunks[chunks.length - 1] = `${last} ${sentence}`
    else chunks.push(sentence)
  }
  return chunks.filter((chunk) => chunk.length > 0)
}

let speechToken = 0

export function speechOutputAvailable(): boolean {
  return 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'
}

export function cancelSpeech(): void {
  speechToken += 1
  if ('speechSynthesis' in window) window.speechSynthesis.cancel()
}

// Spricht den Text vollständig. onEnd wird genau einmal aufgerufen, außer cancelSpeech() bricht ab.
export function speakGerman(text: string, onStart: () => void, onEnd: () => void): boolean {
  if (!speechOutputAvailable()) return false
  const chunks = splitIntoChunks(text)
  if (chunks.length === 0) return false
  cancelSpeech()
  const token = speechToken
  const voice = pickGermanVoice()
  let index = 0

  const next = () => {
    if (token !== speechToken) return
    if (index >= chunks.length) {
      onEnd()
      return
    }
    const utterance = new SpeechSynthesisUtterance(chunks[index])
    utterance.lang = 'de-DE'
    if (voice) utterance.voice = voice
    utterance.rate = 0.96
    utterance.pitch = 0.96
    utterance.volume = 1
    if (index === 0) utterance.onstart = () => { if (token === speechToken) onStart() }
    utterance.onend = () => { index += 1; next() }
    utterance.onerror = () => { if (token === speechToken) onEnd() }
    window.speechSynthesis.speak(utterance)
  }
  next()
  return true
}
