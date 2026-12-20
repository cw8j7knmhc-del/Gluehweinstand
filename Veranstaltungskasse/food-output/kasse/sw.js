/* Separate scope. Never deletes or replaces the normal Kassa cache. */
const CACHE='food-output-kassa-isolated-v1';
const ASSETS=['index.html','mobile.html','legacy.html','legacy-safari.html','core.js','core-safari.js','manifest.webmanifest','../boot.js','../common.js','../cashier.js','../../tiles-v032.css','../../icon.svg','../../apple-touch-icon.png'];
const scope=new URL(self.registration.scope);
const files=ASSETS.map(p=>new URL(p,scope).href);
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);for(const p of files)await c.add(new Request(p,{cache:'reload'}));})()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('message',e=>{if(e.data&&e.data.type==='ACTIVATE_UPDATE')e.waitUntil(self.skipWaiting());});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==scope.origin)return;const p=u.pathname===scope.pathname?new URL('index.html',scope).href:u.origin+u.pathname;if(files.indexOf(p)<0)return;e.respondWith((async()=>{const c=await caches.open(CACHE);return (await c.match(p))||fetch(e.request);})());});
