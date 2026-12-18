// Cache « stale-while-revalidate » : on affiche tout de suite la dernière version connue, puis on actualise en arrière-plan.
const mem = new Map<string, unknown>();
const P = "qb:";

export function cacheGet<T>(key: string): T | undefined {
  if (mem.has(key)) return mem.get(key) as T;
  try {
    const raw = localStorage.getItem(P + key);
    if (raw) { const v = JSON.parse(raw).v as T; mem.set(key, v); return v; }
  } catch { /* stockage indisponible ou corrompu */ }
  return undefined;
}

export function cacheSet(key: string, v: unknown) {
  mem.set(key, v);
  try { localStorage.setItem(P + key, JSON.stringify({ v, t: Date.now() })); } catch { /* quota atteint : le cache mémoire suffit */ }
}

export function clearCache() {
  mem.clear();
  try { Object.keys(localStorage).filter((k) => k.startsWith(P)).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
}
