// Retire the public preview's offline music cache.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await caches.delete('suixing-song-v802');
    await self.registration.unregister();
  })());
});
