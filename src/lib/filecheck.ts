/**
 * Vérifie le CONTENU réel d'un fichier (signature « magic bytes »), pas seulement le type MIME déclaré.
 * Défense en profondeur côté navigateur : le contrôle serveur (bucket : types MIME + taille) reste en place.
 */
export type MediaClass = "image" | "video" | "audio";

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.slice(from, to));
const starts = (b: Uint8Array, sig: number[]) => sig.every((v, i) => b[i] === v);

/** Renvoie le type MIME déduit du contenu, ou null si la signature n'est pas reconnue. */
export function sniffBytes(b: Uint8Array, expect: MediaClass): string | null {
  if (b.length < 12) return null;
  if (expect === "image") {
    if (starts(b, [0xff, 0xd8, 0xff])) return "image/jpeg";
    if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
    if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "image/webp";
    if (ascii(b, 0, 6) === "GIF87a" || ascii(b, 0, 6) === "GIF89a") return "image/gif";
    return null;
  }
  const ftyp = ascii(b, 4, 8) === "ftyp";
  if (expect === "video") {
    if (ftyp) return ascii(b, 8, 10) === "qt" ? "video/quicktime" : "video/mp4";
    if (starts(b, [0x1a, 0x45, 0xdf, 0xa3])) return "video/webm";
    return null;
  }
  // audio
  if (ftyp) return "audio/mp4";
  if (starts(b, [0x1a, 0x45, 0xdf, 0xa3])) return "audio/webm";
  if (ascii(b, 0, 4) === "OggS") return "audio/ogg";
  if (ascii(b, 0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0)) return (b[1] & 0xf6) === 0xf0 ? "audio/aac" : "audio/mpeg";
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WAVE") return "audio/wav";
  return null;
}

export async function sniffBlob(blob: Blob, expect: MediaClass): Promise<string | null> {
  const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  return sniffBytes(head, expect);
}
