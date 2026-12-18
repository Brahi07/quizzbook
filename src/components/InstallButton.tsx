"use client";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { confirmDialog } from "@/components/ui/Dialog";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
declare global { interface Window { __qbInstall?: InstallEvent | null } }
const DONE = "qb-installed";
const read = () => { try { return localStorage.getItem(DONE) === "1"; } catch { return false; } };
const write = (v: boolean) => { try { if (v) localStorage.setItem(DONE, "1"); else localStorage.removeItem(DONE); } catch { /* stockage indisponible */ } };

/** Bouton « Installer » : disparaît dans l'application installée et après l'installation. */
export default function InstallButton({ className = "" }: { className?: string }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    if (standalone) return;
    const mobile = /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /macintosh/i.test(navigator.userAgent));
    const refresh = () => {
      // Le navigateur ne repropose l'installation que si l'application n'est plus installée.
      if (window.__qbInstall) { write(false); setShow(true); } else setShow(mobile && !read());
    };
    const installed = () => { window.__qbInstall = null; write(true); setShow(false); };
    refresh();
    addEventListener("qb-install", refresh);
    addEventListener("appinstalled", installed);
    return () => { removeEventListener("qb-install", refresh); removeEventListener("appinstalled", installed); };
  }, []);

  async function install() {
    const ev = window.__qbInstall;
    if (ev) {
      await ev.prompt();
      const { outcome } = await ev.userChoice;
      window.__qbInstall = null;
      if (outcome === "accepted") { write(true); setShow(false); }
      return;
    }
    const ios = /iphone|ipad|ipod|macintosh/i.test(navigator.userAgent);
    const done = await confirmDialog({
      title: "Installer QuizzBook",
      message: ios
        ? "Dans Safari, touche le bouton Partager, puis « Sur l'écran d'accueil », puis « Ajouter »."
        : "Ouvre le menu du navigateur (⋮), puis touche « Installer l'application » ou « Ajouter à l'écran d'accueil ». Depuis WhatsApp ou Facebook, ouvre d'abord la page dans Chrome.",
      ok: "C'est installé", cancel: "Plus tard",
    });
    if (done) { write(true); setShow(false); }
  }

  if (!show) return null;
  return <button type="button" onClick={install} className={`btn btn-brand !min-h-9 !px-3 !py-1.5 !text-sm ${className}`}><Download size={16} />Installer</button>;
}
