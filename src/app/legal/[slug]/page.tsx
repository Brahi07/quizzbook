"use client";
import { use, useEffect, useState } from "react";
import LegalText from "@/components/LegalText";
import PublicPage from "@/components/PublicPage";
import { DOCS, V1, V1_DATE, fill, type Slug } from "@/lib/legal";
import { supabase } from "@/lib/supabase/client";

export default function LegalDoc({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const doc = DOCS.find((d) => d.slug === slug);
  const [s, setS] = useState<Record<string, string> | null>(null);
  const [latest, setLatest] = useState<{ version: number; body: string; published_at: string } | null>(null);
  useEffect(() => {
    supabase.from("legal_settings").select("*").maybeSingle().then(({ data }) => setS(data));
    supabase.from("legal_documents").select("version,body,published_at").eq("slug", slug).order("version", { ascending: false }).limit(1).maybeSingle().then(({ data }) => setLatest(data));
  }, [slug]);
  if (!doc) return <PublicPage title="Document introuvable">{null}</PublicPage>;
  return (
    <PublicPage title={doc.title}>
      <p className="text-xs" style={{ color: "var(--mute)" }}>Version {latest?.version ?? 1} · {latest ? new Date(latest.published_at).toLocaleDateString("fr-FR") : V1_DATE}</p>
      <LegalText text={fill(latest?.body ?? V1[doc.slug as Slug], s)} />
    </PublicPage>
  );
}
