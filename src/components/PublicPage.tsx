import Link from "next/link";
/** Cadre des pages publiques (accessibles sans compte). */
export default function PublicPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-xl px-4 py-6">
      <nav className="mb-4 flex justify-between text-sm font-semibold underline"><Link href="/">QuizzBook</Link><Link href="/legal">Documents</Link></nav>
      <h1 className="mb-3 text-2xl font-extrabold">{title}</h1>
      {children}
    </main>
  );
}
