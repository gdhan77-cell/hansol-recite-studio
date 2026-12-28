/* 캐시를 두지 않는 서비스 워커: 화면 이동 요청이 실패할 때만 오프라인 안내를 보여 준다. */
const OFFLINE_HTML = `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>인터넷 연결 안내</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F6F1E6;color:#241F1B;font:20px/1.7 sans-serif;text-align:center}
main{padding:24px}a{display:inline-block;margin-top:16px;padding:14px 28px;border-radius:14px;background:#2F6F62;color:#fff;text-decoration:none}</style></head>
<body><main><h1>인터넷에 연결되지 않았어요</h1><p>와이파이나 데이터를 켠 뒤<br>다시 열어 주세요.<br>저장해 둔 작품은 그대로 있습니다.</p><a href="./">다시 열기</a></main></body></html>`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => new Response(OFFLINE_HTML, {
    status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' },
  })));
});
