// Service worker: guarda o app e o detector no aparelho para abrir rápido
// e funcionar sem internet depois do primeiro uso.
const VERSION = 'thaigirl-v4';
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'src/style.css',
  'src/app.js',
  'src/strikes.js',
  'src/content.js',
  'src/training.js',
  'src/progress.js',
  'src/audio.js',
  'src/recorder.js',
  'src/program.js',
  'icons/icon.svg',
  'icons/icon-192.png',
];
// Arquivos externos (MediaPipe e modelo de pose) também ficam em cache após o primeiro uso.
const RUNTIME_HOSTS = ['cdn.jsdelivr.net', 'storage.googleapis.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Externos com versão fixa: cache primeiro.
  if (RUNTIME_HOSTS.includes(url.hostname)) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(VERSION).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Arquivos do app: rede primeiro (pega atualizações), cache se estiver sem internet.
  if (url.origin === self.location.origin) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('index.html'))),
    );
  }
});
