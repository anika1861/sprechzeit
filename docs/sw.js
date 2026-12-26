const V = 'sz-c08af06001', SHELL = ["./", "app.js", "audio/v2-d1.mp3", "audio/v2-d2.mp3", "audio/v2-d3.mp3", "audio/v2-d4.mp3", "audio/v2-d5.mp3", "fonts.css", "fonts/fira-sans-cyrillic-400-normal.woff2", "fonts/fira-sans-cyrillic-500-normal.woff2", "fonts/fira-sans-cyrillic-600-normal.woff2", "fonts/fira-sans-extra-condensed-cyrillic-500-normal.woff2", "fonts/fira-sans-extra-condensed-cyrillic-600-normal.woff2", "fonts/fira-sans-extra-condensed-cyrillic-700-normal.woff2", "fonts/fira-sans-extra-condensed-latin-500-normal.woff2", "fonts/fira-sans-extra-condensed-latin-600-normal.woff2", "fonts/fira-sans-extra-condensed-latin-700-normal.woff2", "fonts/fira-sans-latin-400-normal.woff2", "fonts/fira-sans-latin-500-normal.woff2", "fonts/fira-sans-latin-600-normal.woff2", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "manifest.webmanifest", "qrcode.js", "standalone.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('sz-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
/* аудио просят кусками: отдаём кусок из сохранённого файла */
async function part(r, req) {
  const h = req.headers.get('range'); if (!h) return r;
  const b = await r.arrayBuffer(), m = /bytes=(\d+)-(\d*)/.exec(h); if (!m) return r;
  const a = +m[1], z = m[2] ? Math.min(+m[2], b.byteLength - 1) : b.byteLength - 1;
  return new Response(b.slice(a, z + 1), {status: 206, headers: {'content-type': r.headers.get('content-type') || 'audio/mpeg', 'content-range': `bytes ${a}-${z}/${b.byteLength}`, 'content-length': z - a + 1, 'accept-ranges': 'bytes'}});
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(V), key = e.request.mode === 'navigate' ? './' : u.href.split('?')[0], hit = await c.match(key);
    if (hit) return part(hit, e.request);
    return fetch(e.request);
  })());
});
