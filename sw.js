/* Keeps the form working with no signal.
 * The app files are stored on the phone at first visit. Each later visit
 * opens from the phone straight away and quietly fetches any newer version
 * in the background (used from the next opening).
 * Change CACHE when you publish new app files.
 */
var CACHE = 'rd-form-v3';
var FILES = ['./', 'index.html', 'config.js', 'util.js', 'forms.js', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // uploads to Google go straight to the network

  e.respondWith(caches.open(CACHE).then(function (cache) {
    return cache.match(req, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      }).catch(function () { return hit; });
      if (hit) return hit;
      // page opened with no copy stored yet: fall back to the stored start page
      return net.then(function (r) { return r || cache.match('index.html'); });
    });
  }));
});
