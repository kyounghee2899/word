/* 브레인 루틴 오프라인 지원
 * 인터넷이 되면 항상 최신 파일을 먼저 받고(그리고 저장해 두고), 인터넷이 없을 때만 저장본을 씁니다.
 * 그래서 새 버전을 올리면 다음에 열 때 바로 바뀝니다. 파일을 고치면 VERSION과 app.js의 APP_VERSION을 함께 올려 주세요. */
const VERSION = 'br-v12';
const SHELL = ['./', 'index.html', 'app.js', 'games.js', 'ui.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-64.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
function timeout(ms) { return new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)); }
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameApp = url.origin === location.origin && url.pathname.startsWith(new URL('./', location).pathname);
  const font = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname) || (url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('/pretendard'));
  if (!sameApp && !font) return;
  if (font) {   // 글꼴은 잘 안 바뀌므로 저장본 먼저
    e.respondWith(caches.open(VERSION).then(async c => (await c.match(req)) || fetch(req).then(res => { if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone()); return res; })));
    return;
  }
  // 앱 파일: 최신 파일 먼저(6초 안에 안 오면 저장본), 받은 파일은 저장해 둠
  e.respondWith(caches.open(VERSION).then(async c => {
    try {
      const res = await Promise.race([fetch(req, { cache: 'no-cache' }), timeout(6000)]);
      if (res && res.ok) c.put(req, res.clone());
      return res;
    } catch (err) {
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') return (await c.match('index.html')) || (await c.match('./')) || Response.error();
      return Response.error();
    }
  }));
});
