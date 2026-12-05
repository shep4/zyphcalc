// zyphcalc service worker — makes the app open offline and keeps it fresh.
// Rules: the page itself is network-first (so new deploys show up when online, cached copy when
// offline); hashed build assets are cache-first; /api/* is never cached or intercepted.
const SHELL = "zc-shell-v1";
const ASSETS = "zc-assets-v1";

const ASSET_RE = /\/_next\/static\/[A-Za-z0-9_\-./%~[\]@]+\.(?:js|css|woff2?)/g;
const STATIC_FILES = ["/icon.svg", "/icon-192.png", "/icon-512.png", "/apple-touch-icon.png", "/manifest.webmanifest", "/art/bowl.webp", "/art/berries.webp", "/art/dumbbell.webp", "/art/target.webp"];

async function cacheShell(response) {
  const html = await response.clone().text();
  const urls = [...new Set(html.match(ASSET_RE) || [])];
  const shell = await caches.open(SHELL);
  await shell.put("/", response.clone());
  const assets = await caches.open(ASSETS);
  const have = new Set((await assets.keys()).map((r) => new URL(r.url).pathname));
  const missing = urls.concat(STATIC_FILES).filter((u) => !have.has(u));
  const results = await Promise.allSettled(missing.map((u) => assets.add(u)));
  // once the new build is fully cached, drop files from older builds
  if (urls.length && results.every((r) => r.status === "fulfilled")) {
    const keep = new Set(urls.concat(STATIC_FILES));
    for (const req of await assets.keys()) {
      const path = new URL(req.url).pathname;
      if (path.startsWith("/_next/static/") && !keep.has(path) && !/\/chunks\//.test(path)) await assets.delete(req);
    }
  }
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    fetch("/", { cache: "reload" })
      .then((res) => (res.ok ? cacheShell(res) : undefined))
      .catch(() => undefined),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith("zc-") && k !== SHELL && k !== ASSETS) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

async function pageNetworkFirst(request) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(request, { signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) cacheShell(res.clone()).catch(() => undefined);
    return res;
  } catch (e) {
    const cached = await (await caches.open(SHELL)).match("/");
    if (cached) return cached;
    throw e;
  }
}

async function assetCacheFirst(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request, { ignoreSearch: false });
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone()).catch(() => undefined);
  return res;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // data always goes straight to the network
  if (req.mode === "navigate") {
    event.respondWith(pageNetworkFirst(req));
    return;
  }
  // build assets, icons and pictures: cached the first time they are used, then served from the device
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/art/") || STATIC_FILES.includes(url.pathname)) {
    event.respondWith(assetCacheFirst(req));
  }
});
