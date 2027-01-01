const V='life-v10',F='https://www.gstatic.com/firebasejs/11.6.1/firebase-';
const LOCAL=['./','index.html','app.js','vault.js','ledger.js','backup.js','growth.js','bingo.js','keypad.js','splash.jpg','firebase-config.js','manifest.webmanifest','icon-192.png','icon-512.png'];
const CDN=['app','auth','firestore'].map(n=>F+n+'.js');
const CHART='https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js';
const TW='https://cdn.tailwindcss.com/3.4.17';
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(async c=>{
  await c.addAll([...LOCAL,...CDN,CHART]);
  await c.put(TW,await fetch(TW,{mode:'no-cors'}));
}).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('life-')&&x!==V).map(x=>caches.delete(x)))).then(()=>clients.claim())));
self.addEventListener('fetch',e=>{
  const u=e.request.url;
  if(e.request.method!=='GET')return;
  if(u===CHART||CDN.includes(u)||u.startsWith(TW))e.respondWith(caches.match(u).then(r=>r||fetch(e.request)));
  else if(u.startsWith(self.registration.scope))e.respondWith(fetch(e.request).then(r=>{
    if(r.ok){const copy=r.clone();caches.open(V).then(c=>c.put(e.request,copy))}
    return r;
  }).catch(()=>caches.match(e.request,{ignoreSearch:true})));
});
