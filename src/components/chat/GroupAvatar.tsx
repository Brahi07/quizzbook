import { Users } from "lucide-react";
import { groupPhotoUrl } from "@/lib/groups";

/** Photo d'un groupe, ou l'icône par défaut. */
export default function GroupAvatar({ path, size = 40 }: { path?: string | null; size?: number }) {
  const url = groupPhotoUrl(path);
  // eslint-disable-next-line @next/next/no-img-element
  if (url) return <img src={url} alt="" width={size} height={size} loading="lazy" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  return <span aria-hidden className="grid shrink-0 place-items-center rounded-full" style={{ width: size, height: size, background: "var(--brand-soft)", color: "var(--brand-ink)" }}><Users size={size * 0.5} /></span>;
}
