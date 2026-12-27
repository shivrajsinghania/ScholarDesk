const CACHE_NAME = "digital-tech-pwa-v48";
const CORE_ASSETS = [
  "/",
  "/index.html",
  "/styles.css",
  "/mobile.css",
  "/app.js",
  "/manifest.json",
  "/fonts/BAHAMASN.woff",
  "/fonts/BAHAMASB.woff",
  "/fonts/BAHAMAHN.woff",
  "/fonts/BAHAMALN.woff",
  "/assets/digital-tech-logo.jpg",
  "/assets/banner/iso-9001-certified-badge.png",
  "/assets/banner/hardware-cluster.png",
  "/assets/banner/brands/consistent.png",
  "/assets/banner/brands/dell.png",
  "/assets/banner/brands/frontech.png",
  "/assets/banner/brands/hp.png",
  "/assets/banner/brands/logitech.png",
  "/assets/banner/brands/nvidia.png",
  "/assets/banner/brands/prodot.png",
  "/assets/banner/brands/ryzen.png",
  "/assets/banner/brands/zebronics.png",
  "/assets/ads/ad-landing-lab.jpg",
  "/assets/ads/ad-dash-tech.jpg",
  "/assets/ads/ad-dash-cert.jpg",
  "/assets/ads/ad-pamphlet-hero.jpg",
  "/assets/icon-192.png",
  "/assets/icon-512.png",
  "/assets/apple-touch-icon.png",
  "/css/base.css",
  "/css/components.css",
  "/css/portal.css",
  "/css/exam.css",
  "/css/cards-certs.css",
  "/css/print.css",
  "/css/cert-template-spine.css",
  "/css/cert-template-boarding.css",
  "/css/cert-template-diploma.css",
  "/css/cert-template-growth.css",
  "/css/cert-template-blacktie.css",
  "/css/cert-template-mithila.css",
  "/js/auth-portal.js",
  "/js/dashboard.js",
  "/js/students.js",
  "/js/questions.js",
  "/js/exam-runner.js",
  "/js/results.js",
  "/js/cert-print.js",
  "/js/settings.js",
  "/js/banner-card.js",
  "/js/branding.js",
  "/js/cert-templates.js",
  "/js/cert-template-mithila.js",
  "/js/cert-new-templates.js",
  "/js/cert-template-spine.js",
  "/js/cert-template-boarding.js",
  "/js/cert-template-diploma.js",
  "/js/cert-template-growth.js",
  "/js/cert-template-blacktie.js",
  "/js/i18n.js",
  "/js/illustrations.js",
  "/js/export-studio.js",
  "/js/math-format.js",
  "/js/mobile-gestures.js",
  "/js/custom-select.js",
  "/js/app-updater.js",
  "/js/signature.js",
  "/js/contracts.js",
  "/js/utils.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch((err) => console.warn("SW precache error:", err))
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
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname.includes("dev-panel")) return;

  // SPA navigation routes (/admin, /student, /institute, /): Network-First so fresh index.html always matches latest JS/CSS, offline fallback to cache
  if (req.mode === "navigate") {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        fetch(req)
          .then((res) => {
            if (res && res.status === 200) cache.put("/index.html", res.clone()).catch(() => {});
            return res;
          })
          .catch(() => cache.match("/index.html").then((cached) => cached || new Response("Offline", { status: 503, statusText: "Service Unavailable" })))
      )
    );
    return;
  }

  // Network-First for code & styles (.js, .css): prevents stale mismatched bundles from breaking login/JS.
  if (url.pathname.endsWith(".js") || url.pathname.endsWith(".css")) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        fetch(req)
          .then((res) => {
            if (res && res.status === 200) cache.put(req, res.clone()).catch(() => {});
            return res;
          })
          .catch(() =>
            cache.match(req, { ignoreSearch: true }).then((cached) =>
              cached || new Response("Offline", { status: 503, statusText: "Service Unavailable" })
            )
          )
      )
    );
    return;
  }

  // Stale-While-Revalidate for images, fonts & static media: instant <5ms load & offline support
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(req, { ignoreSearch: true }).then((cached) => {
        const net = fetch(req)
          .then((res) => {
            if (res && res.status === 200) {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => null);
        return cached || net.then((res) => res || new Response("Offline", { status: 503, statusText: "Service Unavailable" }));
      })
    )
  );
});
