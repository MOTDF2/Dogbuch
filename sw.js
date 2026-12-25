/* index.html/manifest/Navigationen network-first mit no-store, Icons cache-first.
   Bei JEDER Auslieferung CACHE_NAME hochzählen. */
const PREFIX = 'dogbuch-v', NET_WAIT = 4000;
const CACHE_NAME = 'dogbuch-v1';
const CORE = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

/* Fehler NICHT abfangen: Fehlt eine Datei, scheitert die Installation und die alte Version samt Cache bleibt aktiv. */
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE_NAME)
    .then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
/* Nur eigene alte Caches löschen: Alle Apps unter <benutzer>.github.io teilen sich denselben Cache-Speicher. */
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE_NAME).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
/* Navigationen per URL holen; Safari verweigert umgeleitete Antworten: neu verpacken. */
function freshFetch(url) {
  return fetch(url, { cache: 'no-store', credentials: 'same-origin' }).then(res =>
    res.redirected ? res.blob().then(b => new Response(b, { status: res.status, statusText: res.statusText, headers: res.headers })) : res);
}
const fromCache = req => caches.open(CACHE_NAME).then(c => c.match(req));
const toCache = (req, res) => { const cp = res.clone(); return caches.open(CACHE_NAME).then(c => c.put(req, cp)).catch(() => {}); };

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (/\.png$/i.test(url.pathname)) {
    e.respondWith(fromCache(req).then(hit => hit || fetch(req).then(res => { if (res.ok) e.waitUntil(toCache(req, res)); return res; })));
    return;
  }
  const saved = () => fromCache(req).then(hit => hit || (req.mode === 'navigate' ? fromCache('./index.html') : undefined));
  const net = freshFetch(url.href).then(res => { if (res.ok) e.waitUntil(toCache(req, res)); return res; });
  e.waitUntil(net.catch(() => {}));   // späte Antwort trotzdem speichern, gilt ab dem nächsten Start
  const slow = new Promise(r => setTimeout(r, NET_WAIT)).then(saved).then(hit => hit || net);
  /* Offline, zu langsam oder Serverfehler (z. B. 503): gespeicherte Fassung */
  e.respondWith(Promise.race([net, slow])
    .then(res => res.ok ? res : saved().then(hit => hit || res))
    .catch(() => saved().then(hit => hit || Response.error())));
});
