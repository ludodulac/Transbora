// Do not cache user pages, fragments, itinerary feeds, or credentials.
// The only cached payload is a generic fallback for organizer navigations.
const CACHE='transbora-shell-v1';
const offline=new URL('offline.html',self.registration.scope).href;
const scope=new URL(self.registration.scope);
const navigable=new Set(['index.html','organisation.html','events.html','mes-evenements.html','recherche.html']);
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.add(offline)));
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys())if(key!==CACHE&&key.startsWith('transbora-shell-'))await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  if(event.request.mode!=='navigate'||event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
  const route=url.pathname.slice(scope.pathname.length)||'index.html';
  if(!navigable.has(route))return;
  event.respondWith(fetch(event.request).catch(async()=>{
    return (await caches.match(offline,{cacheName:CACHE})) || Response.error();
  }));
});
