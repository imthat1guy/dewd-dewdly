/*
 * Dewd Dewdly for Meta Ray-Ban Display - opens without a connection after the first visit.
 *
 * The app itself (page, styles, scripts) is fetched fresh whenever the glasses are online and
 * falls back to the saved copy when they are not, so an update shows up the next time the app
 * opens. The artwork never changes under the same name, so it is kept after its first download.
 */
'use strict';

var VERSION = 'v1';
var SHELL = 'dewdly-shell-' + VERSION;
var ART = 'dewdly-art-' + VERSION;
var NETWORK_WAIT_MS = 3000;

var SHELL_FILES = [
  './',
  'index.html',
  'app.css',
  'catalog.js',
  'engine.js',
  'stage.js',
  'link.js',
  'pc.js',
  'app.js',
  'icon.svg',
  'fonts/nunito.woff2'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(SHELL).then(function (cache) { return cache.addAll(SHELL_FILES); }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      // Only this app's own older caches are removed; anything else on the origin is left alone.
      return Promise.all(names.filter(function (name) {
        return name.indexOf('dewdly-') === 0 && name !== SHELL && name !== ART;
      }).map(function (name) { return caches.delete(name); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function isGood(response) { return !!response && response.status === 200 && response.type === 'basic'; }

/** Artwork: the saved copy if there is one, else the network (and keep it). */
function artwork(request) {
  return caches.open(ART).then(function (cache) {
    return cache.match(request).then(function (saved) {
      if (saved) return saved;
      return fetch(request).then(function (response) {
        if (isGood(response)) cache.put(request, response.clone()).catch(function () { /* storage is full */ });
        return response;
      });
    });
  });
}

/** The app itself: the network, unless it is slow or gone; then the saved copy. */
function shell(request) {
  return caches.open(SHELL).then(function (cache) {
    var fromNetwork = fetch(request).then(function (response) {
      if (isGood(response)) cache.put(request, response.clone()).catch(function () { /* storage is full */ });
      return response;
    });
    var saved = cache.match(request, { ignoreSearch: request.mode === 'navigate' }).then(function (found) {
      return found || (request.mode === 'navigate' ? cache.match('index.html') : undefined);
    });
    var waited = new Promise(function (resolve) { setTimeout(resolve, NETWORK_WAIT_MS); });
    // Whichever comes first: a good answer from the network, or the wait running out.
    return Promise.race([
      fromNetwork.then(function (response) { return isGood(response) ? response : null; }, function () { return null; }),
      waited.then(function () { return null; })
    ]).then(function (fresh) {
      if (fresh) return fresh;
      return saved.then(function (found) { return found || fromNetwork; });
    });
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  var scope = new URL(self.registration.scope).pathname;
  if (url.pathname.indexOf(scope) !== 0) return;
  var path = url.pathname.slice(scope.length);
  if (path.indexOf('.well-known/') === 0) return;        // the glasses read the manifest themselves
  event.respondWith(path.indexOf('art/') === 0 ? artwork(request) : shell(request));
});
