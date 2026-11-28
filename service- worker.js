
const CACHE_NAME = "valorly-cache-v1";

const APP_FILES = [
  "/Valorly/",
  "/Valorly/index.html",
  "/Valorly/style.css",
  "/Valorly/script.js",
  "/Valorly/favicon.svg",
  "/Valorly/manifest.json",
  "/Valorly/supabase-config.js",
  "/Valorly/supabase-client.js"
];

// Install and cache the app shell.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        APP_FILES.map(async (file) => {
          try {
            await cache.add(file);
          } catch (error) {
            console.warn("Could not cache:", file, error);
          }
        })
      );

      await self.skipWaiting();
    })
  );
});

// Remove old Valorly caches.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then(async (keys) => {
      await Promise.all(
        keys
          .filter(
            (key) =>
              key.startsWith("valorly-cache-") &&
              key !== CACHE_NAME
          )
          .map((key) => caches.delete(key))
      );

      await self.clients.claim();
    })
  );
});

// Serve cached app files when available.
self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Never cache authentication or database requests.
  if (
    url.origin !== self.location.origin ||
    url.pathname.includes("/auth/") ||
    url.pathname.includes("/rest/") ||
    url.pathname.includes("/storage/")
  ) {
    return;
  }

  // Navigation: try network first, then cached app.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();

            caches.open(CACHE_NAME).then((cache) => {
              cache.put("/Valorly/index.html", copy);
            });
          }

          return response;
        })
        .catch(async () => {
          return (
            await caches.match("/Valorly/index.html")
          ) || new Response(
            "Valorly is offline. Please reconnect to the internet.",
            {
              status: 503,
              headers: { "Content-Type": "text/plain" }
            }
          );
        })
    );

    return;
  }

  // Static app files: cache first.
  if (url.pathname.startsWith("/Valorly/")) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;

        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();

            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, copy);
            });
          }

          return response;
        });
      })
    );
  }
});
