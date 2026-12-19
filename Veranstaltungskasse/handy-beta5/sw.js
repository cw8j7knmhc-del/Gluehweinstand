const CACHE='vk-beta130-layout5-r2';const scope=new URL(self.registration.scope);const files=['index.html','core.js','sync.js','delta.js','tiles-v032.css','icon.svg','manifest.webmanifest'];function url(p){return new URL(p,scope).href;}
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(files.map(p=>new Request(url(p),{cache:'reload'})))).then(async()=>{
 const c=await caches.open(CACHE);
 for(const [name,marker] of [['index.html','V1.3.0 β5'],['core.js','showBeta5Payment'],['delta.js','inventory?proof=1'],['sync.js','cashierOutput']]){
  const r=await c.match(url(name));
  if(!r||!(await r.text()).includes(marker)){await caches.delete(CACHE);throw Error('Beta-Update unvollständig: '+name);}
 }
 await self.skipWaiting();
})));
self.addEventListener('activate',e=>e.waitUntil((async()=>{await self.clients.claim();const keys=await caches.keys();await Promise.all(keys.filter(k=>/^vk-beta130-layout5-r[0-9]+$/.test(k)&&k!==CACHE).map(k=>caches.delete(k)));})()));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;const p=u.pathname.slice(scope.pathname.length)||'index.html';if(files.indexOf(p)<0)return;e.respondWith(caches.open(CACHE).then(c=>c.match(url(p))).then(r=>r||fetch(e.request)));});
