"use client";
import { useEffect, useState } from "react";
import { cacheGet, cacheSet } from "@/lib/cache";
import { peekSigned, signMany } from "@/lib/media";

export type ChatBg = { id: string; name?: string; path: string; thumb_path: string };

/** Arrière-plan décoratif d'une conversation : miniature floue tout de suite, image complète ensuite, voile pour garder les bulles lisibles. */
export default function Backdrop({ bg }: { bg: ChatBg }) {
  const [thumb, setThumb] = useState<string | null>(() => peekSigned("chat-backgrounds", bg.thumb_path));
  const [full, setFull] = useState<string | null>(() => peekSigned("chat-backgrounds", bg.path));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    signMany("chat-backgrounds", [bg.thumb_path]).then((u) => { if (alive && u[bg.thumb_path]) setThumb(u[bg.thumb_path]); });
    // L'image complète ne se charge qu'après la miniature : l'ouverture de la conversation n'attend jamais l'image.
    const t = setTimeout(() => signMany("chat-backgrounds", [bg.path]).then((u) => { if (alive && u[bg.path]) setFull(u[bg.path]); }), 150);
    return () => { alive = false; clearTimeout(t); };
  }, [bg.path, bg.thumb_path]);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {thumb && /* eslint-disable-next-line @next/next/no-img-element */ <img src={thumb} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover blur-md" decoding="async" />}
      {full && /* eslint-disable-next-line @next/next/no-img-element */ <img src={full} alt="" onLoad={() => setReady(true)} className="absolute inset-0 h-full w-full object-cover transition-opacity duration-300" style={{ opacity: ready ? 1 : 0 }} decoding="async" />}
      <div className="chat-veil absolute inset-0" />
    </div>
  );
}

const key = (uid: string, conv: string) => `cbg:${uid}:${conv}`;
export const cachedBg = (uid: string, conv: string) => cacheGet<ChatBg | null>(key(uid, conv));
export const cacheBg = (uid: string, conv: string, bg: ChatBg | null) => cacheSet(key(uid, conv), bg);
