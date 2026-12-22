"use client";
import { sniffBlob } from "@/lib/filecheck";
import { use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Info } from "lucide-react";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";
import { cacheGet, cacheSet } from "@/lib/cache";
import { getUid } from "@/lib/session";
import { type Member, type Msg } from "@/lib/chat";
import { refreshUnread, useLive } from "@/lib/live";
import { signMany } from "@/lib/media";
import { play } from "@/lib/sounds";
import { reportContent } from "@/lib/report";
import Bubble, { type Info as CardInfo, type Ticks } from "@/components/chat/Bubble";
import Composer from "@/components/chat/Composer";
import ConvInfo from "@/components/chat/ConvInfo";
import GroupAvatar from "@/components/chat/GroupAvatar";
import SharePrompt, { type ShareTarget, readShareParam } from "@/components/chat/SharePrompt";
import BackgroundPicker from "@/components/chat/BackgroundPicker";
import Backdrop, { type ChatBg, cacheBg, cachedBg } from "@/components/chat/Backdrop";
import { confirmDialog } from "@/components/ui/Dialog";
import { Avatar, Loading } from "@/components/ui";

const PAGE = 40;
type Conv = { id: string; kind: "direct" | "group"; title: string | null; avatar_path: string | null; only_admins_add: boolean };

export default function Conversation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { online } = useLive();
  const [me, setMe] = useState<string | null>(null);
  const [conv, setConv] = useState<Conv | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [voiceUrls, setVoiceUrls] = useState<Record<string, string>>({});
  const [cards, setCards] = useState<CardInfo>({ quizzes: {}, challenges: {} });
  const [infoOpen, setInfoOpen] = useState(false);
  const [bg, setBg] = useState<ChatBg | null>(null);
  const [pickBg, setPickBg] = useState(false);
  const [share, setShare] = useState<ShareTarget | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const prevHeight = useRef<number | null>(null);
  const subscribedBefore = useRef(false);
  const pendingVoice = useRef<Map<string, { blob: Blob; mime: string; ms: number }>>(new Map());

  const meRef = useRef<string | null>(null); meRef.current = me;

  const markRead = useCallback(() => {
    supabase.rpc("mark_read", { p_conv: id }).then(() => refreshUnread());
  }, [id]);

  const loadMembers = useCallback(async () => {
    const { data } = await supabase.from("conversation_members").select("user_id,role,last_read_at,last_delivered_at,profiles:user_id(username,avatar_url)").eq("conversation_id", id).returns<Member[]>();
    if (data) setMembers(data);
  }, [id]);

  const fetchLatest = useCallback(async () => {
    const { data, error } = await supabase.from("messages").select("*").eq("conversation_id", id).order("created_at", { ascending: false }).limit(PAGE).returns<Msg[]>();
    if (error) { setError(error.message); return; }
    const rows = (data ?? []).reverse();
    setMsgs((prev) => {
      const pend = prev.filter((m) => m.pending || m.failed);
      const older = prev.filter((m) => !m.pending && !m.failed && rows.length && m.created_at < rows[0].created_at);
      return [...older, ...rows, ...pend.filter((p) => !rows.some((r) => r.id === p.id))];
    });
    setHasMore((data ?? []).length === PAGE);
  }, [id]);

  // Chargement initial : cache d'abord (ouverture instantanée), réseau ensuite.
  useEffect(() => {
    let alive = true;
    (async () => {
      const uid = await getUid(); if (!alive) return; setMe(uid);
      const cached = uid ? cacheGet<Msg[]>(`msgs:${uid}:${id}`) : undefined;
      if (cached?.length) { setMsgs(cached); setLoaded(true); }
      const { data: c } = await supabase.from("conversations").select("id,kind,title,avatar_path,only_admins_add").eq("id", id).maybeSingle<Conv>();
      if (!alive) return;
      if (!c) { setMissing(true); setLoaded(true); return; }
      setConv(c);
      await Promise.all([loadMembers(), fetchLatest()]);
      if (!alive) return;
      setLoaded(true); markRead();
    })();
    return () => { alive = false; };
  }, [id, loadMembers, fetchLatest, markRead]);

  useEffect(() => { if (me && loaded && msgs.length) cacheSet(`msgs:${me}:${id}`, msgs.filter((m) => !m.pending && !m.failed).slice(-PAGE)); }, [msgs, me, id, loaded]);

  // Arrière-plan choisi pour cette conversation (cache d'abord : aucune attente à l'ouverture).
  useEffect(() => {
    if (!me) return;
    const c = cachedBg(me, id); if (c !== undefined) setBg(c);
    supabase.from("conversation_prefs").select("chat_backgrounds(id,name,path,thumb_path)").eq("conversation_id", id).maybeSingle<{ chat_backgrounds: ChatBg | null }>()
      .then(({ data }) => { const b = data?.chat_backgrounds ?? null; setBg(b); cacheBg(me, id, b); });
  }, [me, id]);

  // Retour de la création d'un quiz / d'un défi lancée depuis cette conversation : proposition de partage.
  useEffect(() => { const t = readShareParam(location.search); if (t) setShare(t); }, [id]);

  // Temps réel : nouveaux messages, suppressions, accusés de lecture, changements de membres.
  useEffect(() => {
    const ch = supabase.channel(`conv-${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${id}` }, (p) => {
        const m = p.new as Msg;
        setMsgs((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
        if (m.sender_id !== meRef.current && document.visibilityState === "visible") markRead();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter: `conversation_id=eq.${id}` }, (p) => {
        const m = p.new as Msg; setMsgs((prev) => prev.map((x) => (x.id === m.id ? { ...x, ...m } : x)));
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversation_members", filter: `conversation_id=eq.${id}` }, (p) => {
        const n = p.new as Member; setMembers((prev) => prev.map((x) => (x.user_id === n.user_id ? { ...x, role: n.role, last_read_at: n.last_read_at, last_delivered_at: n.last_delivered_at } : x)));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "conversation_members", filter: `conversation_id=eq.${id}` }, (p) => { if (p.eventType !== "UPDATE") loadMembers(); })
      .subscribe((status) => {
        // Après une coupure de connexion, on rattrape les messages manqués.
        if (status === "SUBSCRIBED") { if (subscribedBefore.current) fetchLatest(); subscribedBefore.current = true; }
      });
    const vis = () => { if (document.visibilityState === "visible") markRead(); };
    document.addEventListener("visibilitychange", vis);
    return () => { document.removeEventListener("visibilitychange", vis); supabase.removeChannel(ch); };
  }, [id, markRead, loadMembers, fetchLatest]);

  // Vocaux : signature groupée. Cartes quiz / défi : infos chargées en une requête chacune.
  useEffect(() => {
    const paths = msgs.filter((m) => m.kind === "voice" && m.media_path && !m.deleted_at).map((m) => m.media_path!);
    const miss = paths.filter((p) => !voiceUrls[p]);
    if (miss.length) signMany("voice", miss).then((u) => setVoiceUrls((v) => ({ ...v, ...u })));
    const qs = [...new Set(msgs.filter((m) => m.quiz_id && !cards.quizzes[m.quiz_id]).map((m) => m.quiz_id!))];
    const cs = [...new Set(msgs.filter((m) => m.challenge_id && !cards.challenges[m.challenge_id]).map((m) => m.challenge_id!))];
    if (qs.length) supabase.from("quizzes").select("id,title,question_count,category,difficulty,theme,profiles:creator_id(username)").in("id", qs).then(({ data }) => data && setCards((c) => ({ ...c, quizzes: { ...c.quizzes, ...Object.fromEntries(data.map((q) => [q.id, q])) } })));
    if (cs.length) supabase.from("challenges").select("id,title,visibility,starts_at,ends_at,participant_count,profiles:creator_id(username),quizzes:quiz_id(theme,question_count)").in("id", cs).then(({ data }) => data && setCards((c) => ({ ...c, challenges: { ...c.challenges, ...Object.fromEntries(data.map((q) => [q.id, q])) } })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgs]);

  // Défilement : reste en bas pour les nouveaux messages, conserve la position quand on charge l'historique.
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    if (prevHeight.current !== null) { el.scrollTop = el.scrollHeight - prevHeight.current; prevHeight.current = null; }
    else if (stick.current) el.scrollTop = el.scrollHeight;
  }, [msgs, loaded]);

  async function loadOlder() {
    const first = msgs.find((m) => !m.pending); if (!first || !box.current) return;
    prevHeight.current = box.current.scrollHeight;
    const { data } = await supabase.from("messages").select("*").eq("conversation_id", id).lt("created_at", first.created_at).order("created_at", { ascending: false }).limit(PAGE).returns<Msg[]>();
    const rows = (data ?? []).reverse();
    setHasMore((data ?? []).length === PAGE);
    if (!rows.length) { prevHeight.current = null; return; }
    setMsgs((prev) => [...rows, ...prev.filter((p) => !rows.some((r) => r.id === p.id))]);
  }

  const replace = (tmp: string, mid: string) => setMsgs((prev) => (prev.some((x) => x.id === mid) ? prev.filter((x) => x.id !== tmp) : prev.map((x) => (x.id === tmp ? { ...x, id: mid, pending: false, failed: false } : x))));
  const fail = (tmp: string, msg: string) => { setError(msg); setMsgs((prev) => prev.map((x) => (x.id === tmp ? { ...x, pending: false, failed: true } : x))); };

  async function sendText(text: string, tmpId?: string) {
    if (!me) return;
    const tmp = tmpId ?? `tmp-${crypto.randomUUID()}`;
    stick.current = true; setError("");
    if (!tmpId) play("message_out");
    if (!tmpId) setMsgs((p) => [...p, { id: tmp, conversation_id: id, sender_id: me, kind: "text", body: text, media_path: null, duration_ms: null, quiz_id: null, challenge_id: null, created_at: new Date().toISOString(), deleted_at: null, pending: true }]);
    else setMsgs((p) => p.map((x) => (x.id === tmp ? { ...x, pending: true, failed: false } : x)));
    const { data, error } = await supabase.rpc("send_message", { p_conv: id, p_kind: "text", p_body: text, p_media_path: null, p_duration_ms: null, p_quiz: null, p_challenge: null });
    if (error) return fail(tmp, error.message);
    replace(tmp, data as string);
  }

  async function sendVoice(blob: Blob, mime: string, ms: number, tmpId?: string) {
    if (!me) return;
    const tmp = tmpId ?? `tmp-${crypto.randomUUID()}`;
    pendingVoice.current.set(tmp, { blob, mime, ms });
    stick.current = true; setError("");
    if (!tmpId) play("message_out");
    if (!tmpId) setMsgs((p) => [...p, { id: tmp, conversation_id: id, sender_id: me, kind: "voice", body: null, media_path: null, duration_ms: ms, quiz_id: null, challenge_id: null, created_at: new Date().toISOString(), deleted_at: null, pending: true }]);
    else setMsgs((p) => p.map((x) => (x.id === tmp ? { ...x, pending: true, failed: false } : x)));
    const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
    const path = `${id}/${crypto.randomUUID()}.${ext}`;
    const real = await sniffBlob(blob, "audio");
    if (!real) return fail(tmp, "Enregistrement audio invalide.");
    const up = await supabase.storage.from("voice").upload(path, blob, { contentType: real, upsert: false });
    if (up.error) return fail(tmp, `Envoi du vocal impossible : ${up.error.message}`);
    const { data, error } = await supabase.rpc("send_message", { p_conv: id, p_kind: "voice", p_body: null, p_media_path: path, p_duration_ms: ms, p_quiz: null, p_challenge: null });
    if (error) { await supabase.storage.from("voice").remove([path]); return fail(tmp, error.message); }
    pendingVoice.current.delete(tmp);
    replace(tmp, data as string);
  }

  function retry(m: Msg) {
    if (m.kind === "text" && m.body) sendText(m.body, m.id);
    else { const v = pendingVoice.current.get(m.id); if (v) sendVoice(v.blob, v.mime, v.ms, m.id); }
  }

  async function removeMsg(m: Msg) {
    setSelected(null);
    if (!(await confirmDialog({ title: "Supprimer ce message ?", message: "Il sera supprimé pour tout le monde.", ok: "Supprimer", danger: true }))) return;
    const file = m.kind === "voice" && m.sender_id === me ? m.media_path : null;
    const { error } = await supabase.rpc("delete_message", { p_message: m.id });
    if (error) return setError(error.message);
    // Le message est effacé : on supprime aussi le fichier vocal (réservé à son auteur par la politique de stockage).
    if (file) await supabase.storage.from("voice").remove([file]);
  }

  const others = useMemo(() => members.filter((m) => m.user_id !== me), [members, me]);
  const names = useMemo(() => Object.fromEntries(members.map((m) => [m.user_id, m.profiles?.username ?? "?"])), [members]);
  const ticks = (m: Msg): Ticks => {
    if (m.pending) return "pending";
    if (!others.length) return "sent";
    const t = new Date(m.created_at).getTime();
    if (others.every((o) => new Date(o.last_read_at).getTime() >= t)) return "read";
    if (others.every((o) => new Date(o.last_delivered_at).getTime() >= t)) return "delivered";
    return "sent";
  };

  if (missing) return <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center"><p>Conversation introuvable.</p><Link href="/messages" className="btn btn-brand">Retour aux messages</Link></div>;
  if (!loaded || !conv || !me) return <><header className="flex h-14 shrink-0 items-center px-3" style={{ borderBottom: "1px solid var(--line)" }}><Link href="/messages" className="icon-btn"><ArrowLeft size={22} /></Link></header><Loading /></>;

  const other = conv.kind === "direct" ? others[0] : null;
  const title = conv.kind === "group" ? conv.title ?? "Groupe" : other?.profiles?.username ?? "Discussion";
  const isOnline = !!other && online.has(other.user_id);
  const day = (iso: string) => new Date(iso).toDateString();
  const dayLabel = (iso: string) => { const d = new Date(iso), n = new Date(); const y = new Date(); y.setDate(n.getDate() - 1); return d.toDateString() === n.toDateString() ? "Aujourd'hui" : d.toDateString() === y.toDateString() ? "Hier" : d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }); };

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 px-2" style={{ borderBottom: "1px solid var(--line)" }}>
        <button className="icon-btn" onClick={() => router.push("/messages")} aria-label="Retour"><ArrowLeft size={22} /></button>
        <button className="flex min-w-0 flex-1 items-center gap-2.5 text-left" onClick={() => setInfoOpen(true)}>
          {conv.kind === "group"
            ? <GroupAvatar path={conv.avatar_path} size={40} />
            : <Avatar name={title} url={other?.profiles?.avatar_url} size={40} />}
          <span className="min-w-0">
            <b className="block truncate leading-tight">{title}</b>
            <span className="block truncate text-xs" style={{ color: isOnline ? "var(--ok)" : "var(--mute)" }}>{conv.kind === "group" ? `${members.length} membres` : isOnline ? "En ligne" : "Hors ligne"}</span>
          </span>
        </button>
        <button className="icon-btn" onClick={() => setInfoOpen(true)} aria-label="Infos"><Info size={21} /></button>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col">
      {bg && <Backdrop bg={bg} />}
      <div ref={box} className="relative min-h-0 flex-1 overflow-y-auto px-3 py-2" onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120; }}
        onClick={() => setSelected(null)}>
        {hasMore && <button className="btn btn-ghost mx-auto mb-3 !min-h-9 text-sm" onClick={loadOlder}>Messages précédents</button>}
        {!msgs.length && <p className="py-10 text-center text-sm" style={{ color: "var(--mute)" }}>Aucun message. Écris le premier !</p>}
        <div className="flex flex-col gap-1.5">
          {msgs.map((m, i) => {
            const prev = msgs[i - 1];
            return (
              <div key={m.id}>
                {(!prev || day(prev.created_at) !== day(m.created_at)) && <p className="my-2 text-center text-xs font-semibold capitalize" style={{ color: "var(--mute)" }}>{dayLabel(m.created_at)}</p>}
                <Bubble m={m} mine={m.sender_id === me} name={names[m.sender_id] ?? "?"} showName={conv.kind === "group" && (!prev || prev.sender_id !== m.sender_id)}
                  ticks={ticks(m)} voiceUrl={m.media_path ? voiceUrls[m.media_path] ?? null : null} info={cards}
                  onSelect={() => setSelected(selected === m.id ? null : m.id)} onRetry={() => retry(m)} />
                {selected === m.id && m.sender_id === me && !m.pending && <div className="mt-1 flex justify-end"><button className="text-xs font-semibold underline" style={{ color: "var(--bad)" }} onClick={() => removeMsg(m)}>Supprimer</button></div>}
                {selected === m.id && m.sender_id !== me && <div className="mt-1 flex"><button className="text-xs font-semibold underline" style={{ color: "var(--bad)" }} onClick={() => { setSelected(null); reportContent("message", m.id); }}>Signaler ce message</button></div>}
              </div>
            );
          })}
        </div>
      </div>
      </div>
      {error && <p className="shrink-0 px-4 py-1 text-xs font-semibold" style={{ color: "var(--bad)" }}>{error}</p>}
      <Composer onText={(t) => sendText(t)} onVoice={(b, mime, ms) => sendVoice(b, mime, ms)}
        onCreate={(k) => router.push(k === "quiz" ? `/create?from=${id}` : `/defis/new?from=${id}`)} />
      {infoOpen && <ConvInfo convId={id} kind={conv.kind} title={conv.title} avatarPath={conv.avatar_path} onlyAdminsAdd={conv.only_admins_add} members={members} me={me} onClose={() => setInfoOpen(false)}
        onChanged={() => { loadMembers(); supabase.from("conversations").select("id,kind,title,avatar_path,only_admins_add").eq("id", id).maybeSingle<Conv>().then(({ data }) => data && setConv(data)); }}
        onLeft={() => router.replace("/messages")} onBackground={() => { setInfoOpen(false); setPickBg(true); }} />}
      {pickBg && <BackgroundPicker convId={id} uid={me} current={bg} onClose={() => setPickBg(false)} onChange={(b) => { setBg(b); cacheBg(me, id, b); }} />}
      {share && <SharePrompt convId={id} target={share} onClose={() => { setShare(null); router.replace(`/messages/${id}`); }} />}
    </>
  );
}
