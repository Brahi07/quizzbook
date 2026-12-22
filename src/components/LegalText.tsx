/** Rendu minimal : « ## titre », « - puce », paragraphes. Aucun HTML n'est interprété. */
export default function LegalText({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-1.5 break-words text-[15px] leading-relaxed">
      {text.split("\n").map((l, i) =>
        !l.trim() ? null
          : l.startsWith("## ") ? <h2 key={i} className="mt-3 text-base font-bold">{l.slice(3)}</h2>
          : l.startsWith("- ") ? <p key={i} className="pl-4 -indent-3">• {l.slice(2)}</p>
          : <p key={i}>{l}</p>,
      )}
    </div>
  );
}
