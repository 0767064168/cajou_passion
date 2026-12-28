/**
 * CAJOU PASSION — Service Worker PWA léger (v20)
 * Stratégie : réseau prioritaire avec repli cache pour les ressources statiques.
 * Ne met JAMAIS en cache les requêtes Supabase ni les endpoints /api/.
 */
const CACHE_NAME = "cajou-passion-v24";
const CORE_ASSETS = [
  "/",
  "/index.html",
  "/404.html",
  "/manifest.json",
  "/assets/images/logo-cajou-passion.jpg",
  "/assets/images/logo-maison-du-cajou.jpg",
  "/assets/images/logo-wave.png",
  "/assets/images/logo-orange-money.svg",
  "/assets/images/logo-mtn-momo.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Ne met jamais en cache Supabase, API Wave ou origines externes dynamiques
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.includes("admin.html")
  ) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === "basic") {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match("/404.html")))
  );
});
