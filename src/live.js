import { useEffect, useState } from 'react'
export async function api(path, body) {
  const res = await fetch(
    '/api/' + (path.startsWith('/') ? 'matches/demo' : '') + path,
    {
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + sessionStorage.token,
      },
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
    },
  )
  const data = await res.json()
  if (!res.ok) {
    if (res.status === 401) window.dispatchEvent(new Event('expired'))
    throw Error(data.error)
  }
  return data
}
const key = 'krikbuzz-demo-score'
function cached() {
  try {
    const data = JSON.parse(localStorage.getItem(key))
    return Array.isArray(data) &&
      data.length &&
      data.every(
        (b) => b.state?.cards?.length === 2 && Number.isSafeInteger(b.seq),
      )
      ? data
      : []
  } catch {
    return []
  }
}
export function useLive() {
  const [balls, set] = useState(cached),
    [status, statusTo] = useState('Connecting'),
    [messages, chat] = useState([]),
    [revision, refresh] = useState(0)
  useEffect(() => {
    if (balls.length)
      try {
        localStorage.setItem(key, JSON.stringify(balls.slice(-32)))
      } catch {}
  }, [balls])
  useEffect(() => {
    let since = navigator.onLine ? 0 : balls.at(-1)?.seq || 0,
      ws,
      dead = false,
      timer,
      delay = 600
    function retry() {
      if (dead) return
      clearTimeout(timer)
      if (!navigator.onLine) {
        statusTo('Offline')
        return
      }
      statusTo('Reconnecting')
      timer = setTimeout(start, delay)
      delay = Math.min(delay * 2, 8000)
    }
    async function start() {
      if (dead || !navigator.onLine) return retry()
      try {
        if (!since) {
          const [m] = await api('matches')
          const history = await api('/balls?since=' + Math.max(0, m.seq - 240))
          if (dead) return
          set(history.balls)
          since = history.balls.at(-1)?.seq || 0
        }
        if (dead || !navigator.onLine) return retry()
        ws = new WebSocket(
          (location.protocol === 'https:' ? 'wss://' : 'ws://') +
            location.host +
            '/ws?matchId=demo&since=' +
            since,
        )
        ws.onclose = (event) => {
          if (event.code === 1008) since = 0
          retry()
        }
        ws.onopen = () => {
          statusTo('Connected')
          delay = 600
          refresh((n) => n + 1)
          api('/chat')
            .then(({ messages }) =>
              chat((old) =>
                [
                  ...new Map(
                    [...messages, ...old].map((m) => [m._id, m]),
                  ).values(),
                ]
                  .sort((a, b) => a._id.localeCompare(b._id))
                  .slice(-50),
              ),
            )
            .catch(() => ws?.close())
          api('/balls?since=' + Math.max(0, since - 10))
            .then(({ balls }) =>
              set((old) =>
                old.map(
                  (b) => balls.find((x) => x.seq === b.seq && x.line) || b,
                ),
              ),
            )
            .catch(() => {})
        }
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data)
          if (m.type === 'ball' && m.seq > since) {
            if (m.seq !== since + 1) {
              // Cursor predates retained history. Request a fresh scorecard.
              since = 0
              ws.onmessage = null
              return ws.close()
            }
            since = m.seq
            set((old) => [...old.slice(-239), m])
          }
          if (m.type === 'commentary')
            set((old) => old.map((b) => (b.seq === m.seq ? { ...b, ...m } : b)))
          if (m.type === 'chat')
            chat((old) => [
              ...old.filter((x) => x._id !== m.message._id).slice(-49),
              m.message,
            ])
          if (m.type === 'leaderboard') refresh((n) => n + 1)
        }
      } catch {
        retry()
      }
    }
    function offline() {
      clearTimeout(timer)
      statusTo('Offline')
      if (ws) {
        ws.onclose = null
        ws.close()
        ws = null
      }
    }
    function online() {
      clearTimeout(timer)
      if (!ws || ws.readyState > 1) start()
    }
    window.addEventListener('offline', offline)
    window.addEventListener('online', online)
    start()
    return () => {
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', online)
      dead = true
      clearTimeout(timer)
      ws?.close()
    }
  }, [])
  return { balls, status, messages, revision }
}
