// Web Push for FoodLoop, imported into the generated service worker (vite.config.js).
// Shows the alert even when no FoodLoop tab is open; a tap opens the listing.
self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = { title: 'FoodLoop', body: event.data?.text() } }
  event.waitUntil(self.registration.showNotification(data.title || 'FoodLoop', {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag, // a newer alert about the same listing replaces the old one
    data: { url: data.url || '/' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const open = tabs.find((t) => t.url.startsWith(self.location.origin))
    if (open) { await open.focus(); return open.navigate(url) }
    return self.clients.openWindow(url)
  })())
})
