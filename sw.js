/* Taner Terminal servis çalışanı: uygulama kabuğunu önbelleğe alır, veri ve radyo akışlarına dokunmaz.
   Site o an açılmazsa (404, sunucu hatası, yarım yüklenmiş dosya, internet yok ya da çok yavaş)
   telefondaki son sağlam sürüm açılır; böylece "404 / File not found" ekranı görünmez. */
const V = 'taner-terminal-v36';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'badge-96.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // Eski önbellekteki sağlam sayfayı yenisine taşı, sonra eskileri sil
  e.waitUntil((async () => {
    const yeni = await caches.open(V), ks = await caches.keys();
    if (!(await yeni.match('index.html'))) for (const k of ks) { if (k === V) continue; const r = await (await caches.open(k)).match('index.html'); if (r) { await yeni.put('index.html', r); break; } }
    await Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
const kabuk = () => caches.open(V).then(c => c.match('index.html'));
// Gelen sayfa gerçekten bu uygulama mı ve tam mı?
const saglam = t => /<title>Taner Terminal/.test(t) && /<\/html>\s*$/i.test(t);
function sayfa(e, url) {
  const ag = fetch(url, { cache: 'no-cache', credentials: 'same-origin' }).then(async r => {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const t = await r.clone().text();
    if (!saglam(t)) throw new Error('eksik sayfa');
    await (await caches.open(V)).put('index.html', r.clone());
    return r;
  });
  e.waitUntil(ag.catch(() => {}));
  return (async () => {
    // 5 sn içinde sağlam yanıt gelmezse telefondaki sürümü aç; ağ sonradan gelirse bir sonraki açılışta güncel olur
    const ilk = await Promise.race([ag.catch(() => null), new Promise(r => setTimeout(r, 5000, null))]);
    if (ilk) return ilk;
    const k = await kabuk();
    if (k) return k;
    try { return await ag; } catch (x) { return fetch(url); } // hiç kayıt yoksa (ilk kurulum) olduğu gibi göster
  })();
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // API'ler ve radyo doğrudan ağa gider
  if (e.request.mode === 'navigate' || u.pathname.endsWith('/') || u.pathname.endsWith('/index.html')) { e.respondWith(sayfa(e, e.request.url)); return; }
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if ('focus' in c) return c.focus();
    return clients.openWindow('./');
  }));
});
