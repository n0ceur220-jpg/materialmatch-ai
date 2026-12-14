// Service worker: lets MaterialMatch AI be installed as an app and open without internet.
// Served from /sw.js (main.py) so it covers the whole site.
//
// - The page, scripts, styles, texts, climate data, icons and Bricky's animations
//   are saved on the device when the app is installed / first opened.
// - Every time, the newest version is fetched from the server first; the saved copy
//   is only used when there is no connection. So updates show up at once.
// - AI requests (/api/...) are never saved: they need the internet. Offline, the
//   calculator, the material categories, the climate numbers and your projects still work.

const CACHE = "mm-app-v3";   // change the number to throw away old saved files
const APP_FILES = [
  "/",
  "/static/style.css",
  "/static/i18n.js", "/static/materials.js", "/static/material-photos.js", "/static/firebase-config.js", "/static/app.js", "/static/calc.js",
  "/static/weather.js", "/static/climate.js", "/static/prices.js", "/static/photo.js", "/static/projects.js",
  "/static/cat.js", "/static/library.js", "/static/account.js", "/static/pwa.js",
  "/static/climate.json", "/static/kz-map.json", "/manifest.webmanifest",
  "/static/icons/favicon.svg", "/static/icons/bricky.svg", "/static/icons/icon-192.png", "/static/icons/apple-touch-icon.png",
  "/static/anim/cat-dance.json", "/static/anim/cat-sleep.json", "/static/anim/cat-loader.json",
  "/static/vendor/lottie_light.min.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // one file failing (e.g. a flaky connection) must not stop the rest from being saved
      .then((cache) => Promise.all(APP_FILES.map((url) => cache.add(url).catch(() => null))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("mm-app-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // Only this site's own files; the AI, photos from Wikimedia and fonts go straight to the network.
  if (req.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;

  const isPage = req.mode === "navigate";
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(req);
      // keep the saved copy up to date (the main page is saved as "/", whatever the query)
      if (fresh.ok && (isPage ? url.pathname === "/" : true)) cache.put(isPage ? "/" : req, fresh.clone());
      return fresh;
    } catch (err) {
      // no connection: use the saved copy (any page falls back to the app itself)
      const saved = await cache.match(isPage ? "/" : req, { ignoreSearch: isPage });
      if (saved) return saved;
      throw err;
    }
  })());
});
