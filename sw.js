// Guarda o aplicativo no aparelho para abrir sem internet.
// Ao mudar qualquer arquivo do app, aumente o número da versão.
const VERSAO = 'campo-bp-13';
const ARQS = ['./', 'index.html', 'app.css', 'cidades.js', 'financas.js', 'auditoria.js', 'mapa.js', 'inicio.js', 'pessoas.js', 'app.js', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png', 'logo-fiepi.png', 'capa.webp'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('campo-bp-') && k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSAO).then(async c => (await c.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' && await c.match('index.html')) || fetch(e.request)));
});
