const CACHE_NAME = "majahz-enterprise-v32";

const FILES_TO_CACHE = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icon.svg",
  "./majahz-enterprise-logo.svg",
  "./database.js",
  "./products.js",
  "./receipt-printer.js",
  "./sales.js",
  "./chicks.js",
  "./purchases.js",
  "./expenses.js",
  "./debts.js",
  "./dashboard.js",
  "./cashbook.js",
  "./layaway.js",
  "./backup.js",
  "./history.js",
  "./daily-reports.js",
  "./notifications.js"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(FILES_TO_CACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(clients => {
    for (const client of clients) { if ("focus" in client) return client.focus(); }
    if (self.clients.openWindow) return self.clients.openWindow("./");
  }));
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;

      return fetch(event.request).catch(() => {
        if (event.request.mode === "navigate") {
          return caches.match("./index.html");
        }
      });
    })
  );
});