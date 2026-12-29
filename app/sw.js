// Keeps Vaani working without internet: the page, the sign models once they have
// been downloaded, and the voices for the ready phrases.
// Raise the number when saved files or voices must be fetched again.

const VERSION = 1;
const PAGE = `vaani-page-${VERSION}`;
const MODELS = `vaani-models-${VERSION}`;
const VOICES = `vaani-voices-${VERSION}`;
const PATIENCE_MS = 4000; // on a slow connection, use the saved page after this long
const SMALL_PARTS = ["/classifier/vendor/ishara/isl_meta.json", "/classifier/vendor/ishara/isl.js"];
const FILES = [
  "/", "/app/style.css", "/app/icon.svg", "/app/main.js", "/app/api.js", "/app/audio.js", "/app/photo.js",
  "/app/particles.js", "/app/story.js", "/app/about.js", "/app/text.js", "/app/download.js", "/app/manifest.webmanifest",
  "/capture/features.js", "/capture/segmenter.js", "/capture/tracker.js", "/capture/draw.js", "/capture/hands.js", "/capture/detector.js",
  "/classifier/classifier.js", "/classifier/gestures.js", "/classifier/words.js", "/classifier/reader.js",
  "/data/store.js", "/data/phrases.json", "/data/words.json", "/data/fixed.json", "/data/word_voices.json", "/data/ui.json", "/api/config",
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const page = await caches.open(PAGE);
    // One missing file must not stop the rest from being saved.
    await Promise.allSettled(FILES.map((file) => page.add(new Request(file, { cache: "no-cache" }))));
    const models = await caches.open(MODELS);
    await Promise.allSettled(SMALL_PARTS.map((file) => models.add(file)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keep = [PAGE, MODELS, VOICES];
    await Promise.all((await caches.keys()).filter((name) => !keep.includes(name)).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function savedFirst(request, store) {
  const cache = await caches.open(store);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok || response.type === "opaque") await cache.put(request, response.clone()).catch(() => {});
  return response;
}

async function newestFirst(request) {
  const cache = await caches.open(PAGE);
  const saved = await cache.match(request);
  const newest = fetch(request).then(async (response) => {
    if (response.ok) await cache.put(request, response.clone()).catch(() => {});
    return response;
  });
  if (!saved) return newest;
  const waited = new Promise((resolve) => setTimeout(() => resolve(saved), PATIENCE_MS));
  return Promise.race([newest.catch(() => saved), waited]);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || request.headers.has("range")) return;
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    return event.respondWith(savedFirst(request, MODELS));
  }
  if (url.origin !== location.origin || url.pathname.startsWith("/media/")) return;
  if (/^\/(capture|classifier)\/vendor\//.test(url.pathname)) return event.respondWith(savedFirst(request, MODELS));
  if (/^\/api\/speak\/[^/]+\/phrase\//.test(url.pathname)) return event.respondWith(savedFirst(request, VOICES));
  if (url.pathname.startsWith("/api/") && url.pathname !== "/api/config") return;
  event.respondWith(newestFirst(request));
});
