// Service worker : accélère l'application sans jamais servir de données périmées.
//  - fichiers de l'application (/_next/static, icônes) : cache d'abord (ils sont versionnés par leur nom) ;
//  - images des quiz et des statuts : cache d'abord, plafonné pour ne pas saturer le téléphone ;
//  - pages et données (API, connexion) : toujours le réseau.
const STATIC = "qb-static-v2";
const IMAGES = "qb-images-v2";
const MAX_IMAGES = 200;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== STATIC && k !== IMAGES) await caches.delete(k);
  await self.clients.claim();
})()));

async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length > MAX_IMAGES) await Promise.all(keys.slice(0, keys.length - MAX_IMAGES).map((k) => cache.delete(k)));
}

self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);

  if (r.mode === "navigate") {
    e.respondWith(fetch(r).catch(() => new Response(
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><p style="font:16px system-ui;padding:24px">Pas de connexion. Réessaie quand tu es en ligne.</p>',
      { headers: { "Content-Type": "text/html; charset=utf-8" } })));
    return;
  }

  if (u.origin === self.location.origin && (u.pathname.startsWith("/_next/static/") || u.pathname.startsWith("/icons/"))) {
    e.respondWith(caches.open(STATIC).then(async (c) => {
      const hit = await c.match(r);
      if (hit) return hit;
      const res = await fetch(r);
      if (res.ok) c.put(r, res.clone());
      return res;
    }));
    return;
  }

  if (r.destination === "image" && /\.supabase\.co$/.test(u.hostname) && u.pathname.includes("/storage/v1/object/")) {
    e.respondWith(caches.open(IMAGES).then(async (c) => {
      const hit = await c.match(r);
      if (hit) return hit;
      const res = await fetch(r);
      if (res.ok || res.type === "opaque") { c.put(r, res.clone()).then(() => trim(c)); }
      return res;
    }));
  }
});
