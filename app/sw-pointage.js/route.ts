// The service worker is served from here (not a static /public file) so a
// build id can be baked into it. Each deploy gets a different id, which makes
// the script bytes differ, which is what the browser compares to decide an
// update is available — so every deploy reliably surfaces the "Recharger"
// banner on the pointeurs' installed PWAs, even when the SW logic is unchanged.
//
// The id is the deploy's git SHA on Vercel; a stable fallback locally (so dev
// doesn't nag about updates on every server restart).
const BUILD_ID =
  process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";

const SERVICE_WORKER = `/// Service Worker for the Pointage module — caches app shell for offline use.
/// Built from app/sw-pointage.js/route.ts — do not edit a /public copy.
const BUILD_ID = ${JSON.stringify(BUILD_ID)};
const CACHE_NAME = "pointage-" + BUILD_ID;
const SHELL_URLS = [
  "/pointage",
  "/pointage/historique",
  "/pointage/profil",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_URLS))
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
  const url = new URL(event.request.url);

  // Only handle same-origin GET requests
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;

  // Static assets: cache-first
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(event.request).then((cached) =>
        cached || fetch(event.request).then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          return response;
        })
      )
    );
    return;
  }

  // Navigation (pages): network-first, fall back to cache. When the exact
  // page isn't cached (e.g. the PWA cold-starts offline on "/", whose online
  // redirect to /pointage can't run without a network), fall back to the
  // cached pointeur shell so the field app still opens offline.
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          return response;
        })
        .catch(() => caches.match(event.request).then((cached) => cached || caches.match("/pointage")))
    );
    return;
  }
});
`;

export function GET() {
  return new Response(SERVICE_WORKER, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      // Never let the SW script itself be cached, so each update check sees
      // the current build and can detect a new version.
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Service-Worker-Allowed": "/",
    },
  });
}
