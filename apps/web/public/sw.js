/*
 * Todoke service worker: the app opens without a connection (the register works offline).
 *
 * - The app's own files (/assets/* are content-hashed, so cache-first is safe) and the page
 *   (network first, the cached copy when offline) are kept.
 * - Web fonts are kept too (stale-while-revalidate).
 * - The API (another origin) is never touched: money and passes always come from the network.
 *
 * Bump CACHE when this file's rules change; old caches are deleted on activate.
 */
const CACHE = "todoke-v1";
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(["/", "/manifest.webmanifest", "/icon.svg", "/icon-192.png"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function put(request, response) {
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
  return response;
}

async function networkFirst(request) {
  try {
    return await put(request, await fetch(request));
  } catch {
    return (await caches.match(request)) ?? (await caches.match("/")) ?? Response.error();
  }
}

async function cacheFirst(request) {
  const hit = await caches.match(request);
  return hit ?? put(request, await fetch(request));
}

async function staleWhileRevalidate(request) {
  const hit = await caches.match(request);
  const fresh = fetch(request)
    .then((response) => put(request, response))
    .catch(() => hit);
  return hit ?? fresh;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }
  if (url.origin !== self.location.origin) return; // the API and everything else: untouched

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
  } else if (url.pathname.startsWith("/assets/")) {
    event.respondWith(cacheFirst(request));
  } else {
    event.respondWith(staleWhileRevalidate(request));
  }
});
