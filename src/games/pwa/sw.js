// Offline copy of the game for the web app ("add to home screen"). build/build.mjs fills in
// VERSION (a hash of the built files) and FILES, so every new build replaces the phone's copy on
// its next visit with internet; nothing to bump by hand. Not used by the Android app (file://).
const VERSION = "__VERSION__";
const FILES = __FILES__;
const CACHE = "zov-biche-" + VERSION;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("zov-biche-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Offline first: the cached copy, else the network; a page opened offline gets the game
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit ?? fetch(e.request).catch(() =>
    e.request.mode === "navigate" ? caches.match("./index.html") : Response.error())));
});
