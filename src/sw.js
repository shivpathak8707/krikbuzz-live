const assets = __ASSETS__
const shell = 'krikbuzz-shell-' + __VERSION__
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(shell)
      await cache.addAll(assets)
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith('krikbuzz-shell-') && name !== shell)
          await caches.delete(name)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (
    event.request.method !== 'GET' ||
    url.origin !== location.origin ||
    !assets.includes(url.pathname)
  )
    return
  event.respondWith(
    caches
      .open(shell)
      .then(
        async (cache) =>
          (await cache.match(url.pathname)) || fetch(event.request),
      ),
  )
})
let pending = Promise.resolve()
self.addEventListener('push', (event) => {
  const data = event.data?.json()
  if (!Number.isSafeInteger(data?.seq) || data.seq <= 0) return
  pending = pending
    .catch(() => {})
    .then(async () => {
      const cache = await caches.open('krikbuzz-wickets')
      const key = '/wicket/' + data.seq
      if (await cache.match(key)) return
      await self.registration.showNotification(
        'Wicket! ' + data.team + ' ' + data.score,
        {
          body: data.batter + ' is out · Simulated demo',
          icon: '/icon-192.png',
          tag: 'demo-wicket-' + data.seq,
          renotify: false,
        },
      )
      await cache.put(key, new Response('sent'))
      const keys = await cache.keys()
      for (const old of keys.slice(0, -128)) await cache.delete(old)
    })
  event.waitUntil(pending)
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      })
      const tab = tabs.find((t) => new URL(t.url).origin === location.origin)
      return tab ? tab.focus() : self.clients.openWindow('/')
    })(),
  )
})
