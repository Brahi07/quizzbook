"use client";
import Link from "next/link";

/** Acceptation obligatoire (jamais pré-cochée), distincte des consentements facultatifs. */
export default function ConsentCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const a = (href: string, t: string) => <Link className="underline" href={href} target="_blank">{t}</Link>;
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#08C9D2]" checked={checked} onChange={(e) => onChange(e.target.checked)} required />
      <span>J&apos;ai 18 ans ou plus et j&apos;accepte les {a("/legal/conditions", "conditions d'utilisation")}. J&apos;ai lu la {a("/legal/confidentialite", "politique de confidentialité")}.</span>
    </label>
  );
}
