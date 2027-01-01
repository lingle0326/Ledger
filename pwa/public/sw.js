const cacheName='ledger-ui-1.0.0-wordmark'
const shell=['/','/manifest.webmanifest','/icon-180.png','/icon-192.png','/icon-512.png','/wordmark.png','/style.css','/app.js','/core.js','/sync.js','/transfer.js','/i18n.js','/version.json']
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(shell.map(url=>new Request(url,{cache:'reload'}))))))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith('ledger-ui-')&&k!==cacheName)await caches.delete(k)
  await self.clients.claim()
})()))
self.addEventListener('message',e=>{if(e.data==='activate')e.waitUntil(self.skipWaiting())})
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url)
  if(e.request.method!=='GET'||u.origin!==location.origin||!shell.includes(u.pathname))return
  e.respondWith(caches.open(cacheName).then(async c=>(await c.match(u.pathname))||fetch(e.request)))
})

