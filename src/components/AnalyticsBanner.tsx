"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { getAnalytics, setAnalytics } from "@/lib/track";

/** Consentement à la mesure d'audience : rien n'est mesuré tant que la personne n'a pas accepté. */
export default function AnalyticsBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => setShow(getAnalytics() === null), []);
  if (!show) return null;
  const choose = (v: boolean) => { setAnalytics(v); setShow(false); };
  return (
    <div role="region" aria-label="Mesure d'audience" className="fixed inset-x-2 bottom-[72px] z-40 mx-auto max-w-md rounded-2xl p-3 text-sm" style={{ background: "var(--bg)", color: "var(--ink)", border: "1px solid var(--line)", boxShadow: "0 4px 16px rgba(0,0,0,.18)" }}>
      <p>Autoriser la mesure d&apos;audience (visites et installations) ? Aucune publicité. <Link className="underline" href="/legal/cookies">En savoir plus</Link></p>
      <div className="mt-2 grid grid-cols-2 gap-2"><button className="btn btn-ghost !min-h-9" onClick={() => choose(false)}>Refuser</button><button className="btn btn-ghost !min-h-9" onClick={() => choose(true)}>Accepter</button></div>
    </div>
  );
}
