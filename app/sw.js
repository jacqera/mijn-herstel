const CACHE = 'mijn-herstel-v14';
const files = ['./','./index.html','./style.css','./app.js','./content.js','./check.js','./backup.js','./work.js','./data.js','./config.js','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(files.map(file=>new Request(file,{cache:'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('mijn-herstel-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith(fetch(request,{cache:'no-cache'}).catch(async () => (await caches.match(request)) || (request.mode === 'navigate' ? caches.match('./index.html') : Response.error())));
});
self.addEventListener('push', event => event.waitUntil(self.registration.showNotification('Herinnering', {
  body:'Tijd voor een kort moment.', icon:'./icon-192.png', tag:'mijn-herstel', data:{url:new URL('./#vandaag',self.registration.scope).href}
})));
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(clients => {
    const client = clients.find(item => item.url.startsWith(self.registration.scope));
    return client ? client.navigate(event.notification.data.url).then(item => item?.focus()) : self.clients.openWindow(event.notification.data.url);
  }));
});
