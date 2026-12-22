import Link from "next/link";
import PublicPage from "@/components/PublicPage";
import { DOCS } from "@/lib/legal";

export default function LegalIndex() {
  return (
    <PublicPage title="Documents juridiques">
      <div className="flex flex-col gap-2">
        {DOCS.map((d) => <Link key={d.slug} className="card font-semibold" href={`/legal/${d.slug}`}>{d.title}</Link>)}
        <Link className="card font-semibold" href="/suppression-compte">Supprimer mon compte ou mes données</Link>
      </div>
    </PublicPage>
  );
}
