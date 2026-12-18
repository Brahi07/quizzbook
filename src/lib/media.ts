import { supabase } from "@/lib/supabase/client";

// URLs signées conservées et réutilisées : une URL stable permet au navigateur de garder l'image en cache.
type Signed = { url: string; exp: number };
const TTL = 6 * 3600;
const KEY = "qb:signed";
let store: Map<string, Signed> | null = null;

function load() {
  if (store) return store;
  store = new Map();
  try { const raw = localStorage.getItem(KEY); if (raw) Object.entries(JSON.parse(raw) as Record<string, Signed>).forEach(([k, v]) => store!.set(k, v)); } catch { /* ignore */ }
  return store;
}
function persist() {
  try {
    const now = Date.now();
    const o: Record<string, Signed> = {};
    load().forEach((v, k) => { if (v.exp > now) o[k] = v; });
    localStorage.setItem(KEY, JSON.stringify(o));
  } catch { /* ignore */ }
}
const fresh = (s?: Signed) => !!s && s.exp - Date.now() > 30 * 60 * 1000;

export function peekSigned(bucket: string, path: string): string | null {
  const s = load().get(`${bucket}/${path}`);
  return fresh(s) ? s!.url : null;
}

/** Signe plusieurs fichiers en une seule requête. */
export async function signMany(bucket: string, paths: string[]): Promise<Record<string, string>> {
  const m = load();
  const out: Record<string, string> = {};
  const missing: string[] = [];
  [...new Set(paths)].forEach((p) => { const s = m.get(`${bucket}/${p}`); if (fresh(s)) out[p] = s!.url; else missing.push(p); });
  if (missing.length) {
    const { data } = await supabase.storage.from(bucket).createSignedUrls(missing, TTL);
    data?.forEach((d) => { if (d.path && d.signedUrl) { out[d.path] = d.signedUrl; m.set(`${bucket}/${d.path}`, { url: d.signedUrl, exp: Date.now() + TTL * 1000 }); } });
    persist();
  }
  return out;
}

export function publicBgUrl(path: string | null | undefined): string | null {
  return path ? supabase.storage.from("quiz-backgrounds").getPublicUrl(path).data.publicUrl : null;
}

const done = new Set<string>();
export function preloadImage(url: string | null | undefined) {
  if (!url || done.has(url) || typeof window === "undefined") return;
  done.add(url);
  const i = new Image(); i.decoding = "async"; i.src = url;
}

const videos: HTMLVideoElement[] = [];
export function preloadVideo(url: string | null | undefined) {
  if (!url || done.has(url) || typeof window === "undefined") return;
  done.add(url);
  const v = document.createElement("video"); v.preload = "auto"; v.muted = true; v.src = url;
  videos.push(v);
  if (videos.length > 3) { const old = videos.shift()!; old.removeAttribute("src"); old.load(); }
}
