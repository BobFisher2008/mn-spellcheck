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

// Safari plays sound only if asked-for parts of a file come back as parts (206)
async function range(request, hit) {
  const want = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (!want) return hit;
  const all = await hit.arrayBuffer(), from = Number(want[1]), to = want[2] ? Math.min(Number(want[2]), all.byteLength - 1) : all.byteLength - 1;
  return new Response(all.slice(from, to + 1), { status: 206, headers: { "content-type": hit.headers.get("content-type") ?? "audio/mpeg", "content-range": `bytes ${from}-${to}/${all.byteLength}`, "content-length": String(to - from + 1) } });
}

// Offline first: the cached copy, else the network; a page opened offline gets the game
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => (hit && range(e.request, hit)) ?? fetch(e.request).catch(() =>
    e.request.mode === "navigate" ? caches.match("./index.html") : Response.error())));
});
