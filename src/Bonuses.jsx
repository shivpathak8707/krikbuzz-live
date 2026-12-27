import React, { useEffect, useState, useRef } from 'react'
import { Bell, BellRing, Mic, Square, Volume2, Download } from 'lucide-react'
import { api } from './live'

let installEvent
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .register('/sw.js')
    .catch(() => console.warn('Offline shell unavailable'))
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    installEvent = e
    window.dispatchEvent(new Event('install-ready'))
  })
}

function matchesPushKey(sub, publicKey) {
  const key = sub.options?.applicationServerKey
  if (!key) return false
  return (
    btoa(String.fromCharCode(...new Uint8Array(key)))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '') === publicKey
  )
}

export function DeviceControls({ requireUser }) {
  const [install, setInstall] = useState(!!installEvent),
    [subscription, setSub] = useState(null),
    [busy, setBusy] = useState(false),
    [message, show] = useState('')
  const capable =
    import.meta.env.PROD &&
    'PushManager' in window &&
    'serviceWorker' in navigator &&
    'Notification' in window
  const signedIn = !!sessionStorage.token
  useEffect(() => {
    const ready = () => setInstall(true)
    window.addEventListener('install-ready', ready)
    return () => window.removeEventListener('install-ready', ready)
  }, [])
  useEffect(() => {
    if (!capable) return
    let cancelled = false
    async function sync() {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      if (cancelled || !sub) return
      // Browser permission survives server-side expiry and VAPID key changes.
      if (Notification.permission !== 'granted') return
      if (!signedIn) {
        setSub(sub)
        return
      }
      const { publicKey } = await api('/push/key')
      if (cancelled) return
      if (!publicKey || !matchesPushKey(sub, publicKey)) {
        setSub(null)
        show('Wicket alerts need to be enabled again.')
        return
      }
      setBusy(true)
      await api('/push', { ...sub.toJSON(), enabled: true })
      if (!cancelled) {
        setSub(sub)
        show('')
      }
    }
    function refresh() {
      sync()
        .catch(() => {
          if (!cancelled)
            show(
              'Could not sync wicket alerts. Check your connection and try again.',
            )
        })
        .finally(() => {
          if (!cancelled) setBusy(false)
        })
    }
    refresh()
    window.addEventListener('online', refresh)
    return () => {
      cancelled = true
      window.removeEventListener('online', refresh)
    }
  }, [capable, signedIn])
  async function toggle() {
    if (!subscription && !requireUser()) return
    setBusy(true)
    show('')
    try {
      if (subscription) {
        const { endpoint } = subscription
        await subscription.unsubscribe()
        setSub(null)
        if (sessionStorage.token)
          await api('/push', { endpoint, enabled: false })
        return
      }
      if ((await Notification.requestPermission()) !== 'granted')
        throw Error(
          'Allow notifications in browser settings to receive alerts.',
        )
      const { publicKey } = await api('/push/key')
      if (!publicKey) throw Error('Wicket alerts need server configuration.')
      const reg = await navigator.serviceWorker.getRegistration()
      if (!reg?.active) throw Error('Reload once the app finishes installing.')
      const existing = await reg.pushManager.getSubscription()
      if (existing && !matchesPushKey(existing, publicKey))
        await existing.unsubscribe()
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: publicKey,
      })
      try {
        await api('/push', { ...sub.toJSON(), enabled: true })
        setSub(sub)
      } catch (e) {
        if (!existing || existing.endpoint !== sub.endpoint)
          await sub.unsubscribe()
        throw e
      }
    } catch (e) {
      show(
        e.name === 'Error'
          ? e.message
          : 'Check browser notification settings and try again.',
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="devices">
      {install && (
        <button
          onClick={async () => {
            await installEvent.prompt()
            installEvent = null
            setInstall(false)
          }}
        >
          <Download />
          Install
        </button>
      )}
      <button
        disabled={busy}
        aria-pressed={!!subscription}
        onClick={
          capable
            ? toggle
            : () =>
                show(
                  'Use the HTTPS or localhost production app in a supported browser. On iOS add it to your Home Screen.',
                )
        }
      >
        {subscription ? <BellRing /> : <Bell />}
        {subscription ? 'Turn off wicket alerts' : 'Wicket alerts'}
      </button>
      {message && <small role="alert">{message}</small>}
    </div>
  )
}
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
export function Voice({ submit, type, fail, requireUser, busy }) {
  const recognition = useRef(null),
    [listening, set] = useState(false)
  useEffect(
    () => () => {
      if (recognition.current) {
        recognition.current.onresult = null
        recognition.current.abort()
      }
    },
    [],
  )
  if (!Recognition) return null
  function start() {
    if (listening) {
      recognition.current.stop()
      return
    }
    if (!requireUser()) return
    try {
      fail('')
      const rec = new Recognition()
      recognition.current = rec
      rec.lang = 'en-IN'
      rec.interimResults = false
      rec.continuous = false
      rec.onresult = (e) => {
        const text = e.results[0][0].transcript.trim()
        if (text) {
          type(text)
          submit(text)
        }
      }
      rec.onerror = () =>
        fail(
          'Could not hear your question. Check microphone access or type it below.',
        )
      rec.onend = () => set(false)
      rec.start()
      set(true)
    } catch {
      set(false)
      fail('Microphone unavailable. Type your question instead.')
    }
  }
  return (
    <button
      type="button"
      className="voice"
      disabled={busy}
      aria-pressed={listening}
      aria-label={listening ? 'Stop listening' : 'Ask by voice'}
      title={listening ? 'Listening…' : 'Ask by voice'}
      onClick={start}
    >
      {listening ? <Square /> : <Mic />}
    </button>
  )
}
export function Playback({ answer }) {
  const [playing, set] = useState(false)
  useEffect(
    () => () => {
      window.speechSynthesis?.cancel()
    },
    [],
  )
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return null
  function play() {
    speechSynthesis.cancel()
    if (playing) {
      set(false)
      return
    }
    const speech = new SpeechSynthesisUtterance(answer)
    speech.lang = 'en-IN'
    speech.onend = speech.onerror = () => set(false)
    set(true)
    speechSynthesis.speak(speech)
  }
  return (
    <button className="link flex items-center gap-1" onClick={play}>
      <Volume2 />
      {playing ? 'Stop' : 'Listen'}
    </button>
  )
}
