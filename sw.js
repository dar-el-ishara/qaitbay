const CACHE = 'qaitbay-v15';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png'];
const VIDEOS = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((i) => [`./videos/w5-${i}.mp4`, `./videos/w5-${i}.jpg`]);
self.addEventListener('install', (e) => {
    e.waitUntil(
        caches.open(CACHE).then(async (c) => {
            await c.addAll(ASSETS);
            // videos are cached one by one so a slow or failed file never blocks the install
            await Promise.all(VIDEOS.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
        }).then(() => self.skipWaiting())
    );
});
self.addEventListener('activate', (e) => {
    e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('qaitbay-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
async function serveMedia(req) {
    const cache = await caches.open(CACHE);
    const url = new URL(req.url);
    let hit = await cache.match(url.pathname, { ignoreSearch: true });
    if (!hit) {
        try {
            const res = await fetch(req);
            return res;
        } catch (err) {
            return new Response('', { status: 503 });
        }
    }
    const range = req.headers.get('range');
    if (!range) return hit;
    const blob = await hit.blob();
    const size = blob.size;
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    let start = m && m[1] ? parseInt(m[1], 10) : 0;
    let end = m && m[2] ? parseInt(m[2], 10) : size - 1;
    if (m && !m[1] && m[2]) { start = Math.max(0, size - parseInt(m[2], 10)); end = size - 1; }
    if (start >= size) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    end = Math.min(end, size - 1);
    return new Response(blob.slice(start, end + 1), {
        status: 206,
        statusText: 'Partial Content',
        headers: {
            'Content-Type': 'video/mp4',
            'Content-Length': String(end - start + 1),
            'Content-Range': `bytes ${start}-${end}/${size}`,
            'Accept-Ranges': 'bytes'
        }
    });
}
self.addEventListener('fetch', (e) => {
    if (e.request.method !== 'GET') return;
    if (/\/videos\/[^/]+\.mp4$/.test(new URL(e.request.url).pathname)) {
        e.respondWith(serveMedia(e.request));
        return;
    }
    e.respondWith(
        caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
            return res;
        }).catch(() => caches.match('./index.html')))
    );
});
