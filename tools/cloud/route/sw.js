// The test is over: removes the test app this phone kept, then itself
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (l) { return Promise.all(l.map(function (k) { return caches.delete(k); })); }).then(function () { return self.registration.unregister(); }).then(function () { return self.clients.matchAll({ type: 'window' }); }).then(function (l) { l.forEach(function (c) { c.navigate(c.url); }); })); });
