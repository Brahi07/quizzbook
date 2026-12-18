// Service worker minimal : rend l'application installable. Aucune mise en cache, les données restent toujours à jour.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><p style="font:16px system-ui;padding:24px">Pas de connexion. Réessaie quand tu es en ligne.</p>',
    { headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
