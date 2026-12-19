/** N'accepte qu'un chemin interne (évite les redirections ouvertes : //evil.com, /\\evil.com, https://…). */
export function safeNext(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\") || /[\u0000-\u001f]/.test(raw)) return "/";
  return raw;
}
