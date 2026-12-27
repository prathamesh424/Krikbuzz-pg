const cacheName = 'krikbuzz-4'
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName)
      const page = await fetch('/', { cache: 'no-store' })
      const html = await page.clone().text()
      const files = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1])
      await cache.addAll([
        ...files,
        '/rivals.webp',
        '/seam.webp',
        '/manifest.webmanifest',
        '/mark.svg',
        '/icon-192.png',
        '/icon-512.png',
      ])
      for (const css of files.filter((f) => f.endsWith('.css'))) {
        const text = await (await cache.match(css)).text()
        const fonts = [...text.matchAll(/url\(["']?(\/assets\/[^)"']+)/g)].map((m) => m[1])
        await cache.addAll([...new Set(fonts)])
      }
      await cache.put('/', page)
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    Promise.all([
      caches.delete('krikbuzz-1'),
      caches.delete('krikbuzz-2'),
      caches.delete('krikbuzz-3'),
      self.clients.claim(),
    ]),
  ),
)
self.addEventListener('fetch', (event) => {
  const req = event.request,
    url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/'))
    return
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName)
      try {
        const response = await fetch(req)
        if (response.ok) await cache.put(req.mode === 'navigate' ? '/' : req, response.clone())
        return response
      } catch {
        return (await cache.match(req.mode === 'navigate' ? '/' : req)) || Response.error()
      }
    })(),
  )
})
self.addEventListener('push', (e) => {
  let data
  try {
    data = e.data?.json()
  } catch {
    data = { title: 'Krikbuzz Live', body: e.data?.text() || 'A wicket just fell.' }
  }
  const title = data?.title || 'Krikbuzz Live'
  const body = data?.body || 'A wicket just fell.'
  e.waitUntil(
    self.registration.showNotification(title, { body, icon: '/icon-192.png', tag: 'wicket' }),
  )
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(clients.openWindow('/'))
})
