"use client";
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence, LayoutGroup, useReducedMotion } from "framer-motion";
import { api, ChatCard, ChatResp, ReceiptResp } from "@/lib/api";
import { inr, fdate } from "@/lib/format";
import { Send, Mic, MicOff, Undo2, Check, X, Sparkles, ReceiptText, TrendingUp, CalendarClock, Target, PieChart, ArrowLeftRight, Paperclip, Loader2, CircleHelp, MessageSquarePlus } from "lucide-react";
import { BarChart, Bar, AreaChart, Area, XAxis, ResponsiveContainer } from "recharts";
import { useTheme } from "@/components/ThemeProvider";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeScene, Doodle } from "@/components/Doodles";
import { InfoIcon, SplitIcon } from "@/components/Icons";
import { useToast, errMsg } from "@/components/ui";
import clsx from "clsx";

interface Msg {
  role: "user" | "assistant"; content: string; cards?: ChatCard[];
  /** action_ids of cards in this message that have been undone */
  undone?: string[];
  /** assistant replies stream in character-by-character */
  typing?: boolean;
}

/* streams a reply in like the assistant is writing it */
function TypeText({ text, onDone }: { text: string; onDone: () => void }) {
  const reduce = useReducedMotion();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (reduce || n >= text.length) { if (n < text.length) setN(text.length); onDone(); return; }
    const step = Math.max(1, Math.round(text.length / 70));
    const t = setTimeout(() => setN(Math.min(text.length, n + step)), 16);
    return () => clearTimeout(t);
  }, [n, text, reduce, onDone]);
  return (
    <>
      {text.slice(0, n)}
      {n < text.length && <span className="inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-accent" aria-hidden />}
    </>
  );
}

/* things the assistant understands — icon, label, tappable example */
const GUIDE: { icon: string; label: string; try_: string }[] = [
  { icon: "coin", label: "Log expenses & income",
    try_: "Spent ₹850 on dinner at Barbeque Nation" },
  { icon: "handshake", label: "Split bills & track IOUs",
    try_: "Dinner in 2 people, bill was 350 — put it on Ankita's name" },
  { icon: "wallet", label: "Credit cards",
    try_: "Pay ₹5,000 off my card from HDFC Savings" },
  { icon: "bell", label: "Recurring & reminders",
    try_: "Netflix is ₹649 every month" },
  { icon: "chart", label: "Spending insights",
    try_: "How much did I spend on food last month?" },
  { icon: "gem", label: "Goals & budgets",
    try_: "I want to save ₹5 lakh by June" },
  { icon: "sparkle", label: "Forecast & afford",
    try_: "Can I afford a ₹1 lakh laptop next month?" },
  { icon: "receipt", label: "Receipts — attach a photo",
    try_: "" },
];

const SUGGESTIONS = [
  "Spent ₹850 on dinner at Barbeque Nation",
  "Netflix is ₹649 every month",
  "How much did I spend on food last month?",
  "Can I afford a ₹1 lakh laptop next month?",
  "I want to save ₹5 lakh by June",
  "What bills are coming up?",
];

export default function ChatPage() {
  const { theme } = useTheme();
  const { toast } = useToast();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [listening, setListening] = useState(false);
  const [convId, setConvId] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [guideOpen, setGuideOpen] = useState(false);
  const [persona, setPersona] = useState<{ name?: string; emoji?: string }>({});
  const [hello, setHello] = useState<string | null>(null);
  const [hintChip, setHintChip] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const recRef = useRef<any>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, busy]);

  useEffect(() => {
    api.get<Record<string, any>>("/api/ai/preferences")
      .then((p) => setPersona(p?.persona || {})).catch(() => {});
  }, []);

  // proactive opener: greet with the sharpest current insight
  useEffect(() => {
    Promise.allSettled([
      api.get<any>("/api/auth/me"),
      api.get<{ insights: { kind: string; title: string; data: Record<string, any> }[] }>("/api/insights"),
    ]).then(([u, ins]) => {
      const first = (u.status === "fulfilled" ? u.value?.full_name : "")?.split(" ")[0];
      const top = ins.status === "fulfilled" ? ins.value?.insights?.[0] : null;
      const d = top?.data || {};
      const detail =
        d.current_minor != null && d.prev_minor != null ? ` — ${inr(d.current_minor)} vs ${inr(d.prev_minor)} last month`
        : d.total_minor != null ? ` — ${inr(d.total_minor)}${d.count ? ` across ${d.count} payments` : ""}`
        : d.minor != null ? ` — ${inr(d.minor)} so far` : "";
      const h = new Date().getHours();
      const greet = h < 12 ? "Morning" : h < 17 ? "Afternoon" : "Evening";
      setHello(`${greet}${first ? `, ${first}` : ""}! ${top ? `${top.title}${detail}. ` : ""}Ask me anything about your money.`);
      if (d.category) setHintChip(`How much did I spend on ${String(d.category).toLowerCase()}?`);
    });
  }, []);

  // deep link: /chat?ask=<prompt> — fired once by copilot suggestions
  const askFired = useRef(false);
  useEffect(() => {
    if (askFired.current) return;
    askFired.current = true;
    const q = new URLSearchParams(window.location.search).get("ask");
    if (q) {
      window.history.replaceState({}, "", "/chat");
      send(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const personaName = persona.name?.trim() || theme.persona;

  async function send(text?: string) {
    const msg = (text ?? input).trim();
    if (!msg || busy) return;
    setInput("");
    setSuggestions([]);
    setMsgs((m) => [...m, { role: "user", content: msg }]);
    setBusy(true);
    try {
      const r = await api.post<ChatResp>("/api/ai/chat",
        { message: msg, conversation_id: convId });
      setConvId(r.conversation_id);
      setMsgs((m) => [...m, { role: "assistant", content: r.reply, cards: r.cards, typing: true }]);
      // always leave the user something to tap next
      const fresh = (r.suggestions ?? []).filter(Boolean);
      setSuggestions(fresh.length ? fresh
        : SUGGESTIONS.filter((s) => s !== msg).sort(() => Math.random() - 0.5).slice(0, 3));
    } catch (e: any) {
      setMsgs((m) => [...m, { role: "assistant", content: e.message || "Something went wrong.", typing: true }]);
    } finally { setBusy(false); }
  }

  async function attachReceipt(file: File) {
    if (uploading || busy) return;
    setSuggestions([]);
    setMsgs((m) => [...m, { role: "user", content: `Receipt attached: ${file.name}` }]);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await api.post<ReceiptResp>("/api/receipts", fd);
      const p = r.parsed;
      const bits: string[] = [];
      if (p?.merchant) bits.push(p.merchant);
      if (p?.amount_minor != null) bits.push(inr(p.amount_minor));
      if (p?.occurred_on) bits.push(fdate(p.occurred_on));
      if (p?.category_name) bits.push(p.category_name);
      let reply = bits.length
        ? `I read the receipt: ${bits.join(" · ")}.`
        : "I couldn't extract the details from that receipt.";
      if (r.draft_transaction_id)
        reply += " I've created a draft transaction — just say \"confirm\" to save it.";
      if (r.status === "needs_review")
        reply += " It's stored and flagged for review.";
      setMsgs((m) => [...m, { role: "assistant", content: reply, typing: true }]);
    } catch (e: any) {
      setMsgs((m) => [...m, { role: "assistant", content: e.message || "Couldn't read that receipt.", typing: true }]);
    } finally { setUploading(false); }
  }

  async function undo(card: ChatCard, idx: number) {
    try {
      await api.post(`/api/ai/actions/${card.action_id}/undo`);
      setMsgs((m) => m.map((x, i) => i === idx
        ? { ...x, undone: [...(x.undone ?? []), card.action_id] }
        : x));
      toast("Undone");
    } catch (e) {
      toast(errMsg(e, "Couldn't undo that"), "err");
    }
  }

  async function confirm(card: ChatCard, _idx: number, approve: boolean) {
    try {
      const r = await api.post<{ reply: string; cards: ChatCard[] }>(
        "/api/ai/actions/confirm", { action_id: card.action_id, approve });
      setMsgs((m) => [...m, { role: "assistant", content: r.reply, cards: r.cards, typing: true }]);
    } catch (e) {
      toast(errMsg(e, approve ? "Couldn't confirm that" : "Couldn't cancel that"), "err");
    }
  }

  function newChat() {
    if (busy || uploading) return;
    recRef.current?.stop?.();
    setListening(false);
    setMsgs([]);
    setConvId(null);
    setSuggestions([]);
    setInput("");
  }

  function toggleVoice() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    if (listening) { recRef.current?.stop(); setListening(false); return; }
    const rec = new SR();
    rec.lang = "en-IN"; rec.interimResults = false;
    rec.onresult = (e: any) => {
      const t: string | undefined = e?.results?.[0]?.[0]?.transcript;
      if (!t) return;
      setInput((v) => (v ? v + " " : "") + t);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  }

  const hasVoice = typeof window !== "undefined" &&
    ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

  const showSuggestions = !busy && suggestions.length > 0 &&
    msgs.length > 0 && msgs[msgs.length - 1].role === "assistant";

  const started = msgs.length > 0;

  return (
    <LayoutGroup>
    <div className="mx-auto flex h-[calc(100dvh-200px)] max-w-2xl flex-col md:h-[calc(100dvh-136px)]">
      <div className="mb-3 flex items-center gap-2.5">
        {persona.emoji
          ? <span className="grid h-10 w-10 place-items-center rounded-full bg-accent/10 text-xl">{persona.emoji}</span>
          : <BrandLogo size="md" orb />}
        <div>
          <h1 className="font-semibold tracking-tight">{personaName}</h1>
          <p className="text-xs text-muted">Understands how you talk about money</p>
        </div>
        {/* the persona scene lives here once the conversation starts */}
        {started && (
          <motion.div layoutId="persona-scene" transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className="ml-2 hidden text-accent/70 sm:block" aria-hidden>
            <ThemeScene themeId={theme.id} size={54} className="!animate-none" />
          </motion.div>
        )}
        <div className="ml-auto flex items-center gap-1">
          {msgs.length > 0 && (
            <button onClick={newChat} disabled={busy || uploading}
              aria-label="Start a new chat"
              className="btn-ghost !px-2.5 !py-2 text-xs text-muted hover:text-accent">
              <MessageSquarePlus size={16} /> <span className="hidden sm:inline">New chat</span>
            </button>
          )}
          <button onClick={() => setGuideOpen((v) => !v)}
            aria-expanded={guideOpen} aria-label="What can the assistant do?"
            className={clsx("btn-ghost !p-2 hover:text-accent", guideOpen ? "text-accent" : "text-muted")}>
            <InfoIcon size={18} />
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {guideOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="mb-3 overflow-hidden">
            <div className="card grid gap-1 p-3 sm:grid-cols-2">
              {GUIDE.map((g, gi) => (
                <button key={g.label}
                  onClick={() => g.try_ && send(g.try_)}
                  disabled={!g.try_}
                  className={clsx(
                    "flex items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition",
                    g.try_ ? "hover:bg-ink/[0.04] dark:hover:bg-white/5" : "cursor-default opacity-80")}>
                  <span className={`pop-tile grid h-9 w-9 shrink-0 place-items-center pop-${(gi % 4) + 1}`}>
                    {g.icon === "handshake" ? <SplitIcon size={18} /> : <Doodle name={g.icon} size={18} />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium">{g.label}</span>
                    {g.try_ ? (
                      <span className="block truncate text-[12px] text-muted">“{g.try_}”</span>
                    ) : (
                      <span className="block text-[12px] text-muted">tap the paperclip below</span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex-1 space-y-4 overflow-y-auto rounded-2xl p-1" role="log" aria-live="polite">
        {!started && (
          <div className="pt-6">
            <motion.div layoutId="persona-scene" transition={{ type: "spring", stiffness: 260, damping: 26 }}
              className="mb-4 flex justify-center text-accent/70">
              <ThemeScene themeId={theme.id} size={170} />
            </motion.div>
            <div className="bubble-ai max-w-md">
              <p className="font-medium">
                {personaName === "Assistant" ? "Welcome to your Wallet."
                  : `${personaName}, at your service.`}
              </p>
              <p className="mt-1 text-sm text-muted">
                {hello ?? "You can talk to me naturally. Try:"}
              </p>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {(hintChip ? [hintChip, ...SUGGESTIONS] : SUGGESTIONS).map((s) => (
                <button key={s} onClick={() => send(s)}
                  className="rounded-full border-2 border-ink/50 bg-card px-3.5 py-1.5 text-[13px] font-medium text-muted transition hover:border-accent hover:text-accent">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        <AnimatePresence initial={false}>
          {msgs.map((m, i) => (
            <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
              className={clsx("flex", m.role === "user" ? "justify-end" : "justify-start")}>
              <div className={clsx("max-w-[85%] space-y-2", m.role === "user" ? "items-end" : "")}>
                <div className={m.role === "user" ? "bubble-user" : "bubble-ai"}>
                  <p className="whitespace-pre-wrap text-[15px] leading-relaxed">
                    {m.typing ? (
                      <TypeText text={m.content} onDone={() =>
                        setMsgs((arr) => arr.map((x, j) => j === i ? { ...x, typing: false } : x))} />
                    ) : m.content}
                  </p>
                </div>
                {m.cards?.map((c, ci) => (
                  <ActionCard key={`${c.action_id}-${c.kind}-${ci}`} card={c}
                    undone={m.undone?.includes(c.action_id)}
                    onUndo={() => undo(c, i)}
                    onConfirm={(ok) => confirm(c, i, ok)}
                    onSuggest={(p) => send(p)}
                    persona={personaName} personaEmoji={persona.emoji} />
                ))}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
        {showSuggestions && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
            className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button key={s} onClick={() => send(s)}
                className="rounded-full border-2 border-ink/50 bg-card px-3 py-1.5 text-[12px] font-medium text-muted transition hover:border-accent hover:text-accent">
                {s}
              </button>
            ))}
          </motion.div>
        )}
        {busy && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
            className="bubble-ai flex w-fit items-center gap-2.5 !py-2.5"
            aria-label="Assistant is thinking">
            <span className="flex gap-1">
              {[0, 1, 2].map((i) => (
                <motion.span key={i} className="h-1.5 w-1.5 rounded-full bg-accent"
                  animate={{ opacity: [0.25, 1, 0.25], scale: [0.85, 1.1, 0.85] }}
                  transition={{ repeat: Infinity, duration: 1.1, delay: i * 0.18 }} />
              ))}
            </span>
            <span className="text-xs text-muted">{personaName} is thinking…</span>
          </motion.div>
        )}
        <div ref={endRef} />
      </div>

      <div className="mt-3 flex items-center gap-2">
        <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) attachReceipt(f);
            e.target.value = "";
          }} />
        <button onClick={() => fileRef.current?.click()} disabled={uploading || busy}
          className="btn-outline h-11 w-11 shrink-0 rounded-full !p-0"
          aria-label="Attach a receipt">
          {uploading ? <Loader2 size={16} className="animate-spin" /> : <Paperclip size={16} />}
        </button>
        <div className="relative flex-1">
          <input
            className="input !pr-10 rounded-full !py-3"
            placeholder='Try "spent ₹850 on dinner"…'
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()}
            aria-label="Message the assistant"
          />
          {hasVoice && (
            <button onClick={toggleVoice}
              aria-label={listening ? "Stop listening" : "Voice input"}
              className={clsx("absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 transition",
                listening ? "bg-down/15 text-down" : "text-muted hover:text-ink")}>
              {listening ? <MicOff size={18} /> : <Mic size={18} />}
            </button>
          )}
        </div>
        <button onClick={() => send()} disabled={!input.trim() || busy}
          className="btn-primary h-11 w-11 shrink-0 rounded-full !p-0" aria-label="Send">
          <Send size={17} />
        </button>
      </div>
    </div>
    </LayoutGroup>
  );
}

const CARD_ICON: Record<string, any> = {
  transaction: ReceiptText, recurring_rule: CalendarClock, budget: PieChart,
  goal: Target, shared_expense: ArrowLeftRight, query: TrendingUp,
  chart: TrendingUp,
};

function txSpark(txs: any[] | undefined): { date: string; total: number }[] | null {
  if (!Array.isArray(txs) || txs.length === 0) return null;
  const byDay = new Map<string, number>();
  for (const t of txs) {
    if (!t || t.occurred_on == null || t.amount_minor == null) continue;
    byDay.set(t.occurred_on, (byDay.get(t.occurred_on) || 0) + Math.abs(t.amount_minor));
  }
  if (byDay.size === 0) return null;
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, total]) => ({ date, total }));
}

function TrendCard({ card }: { card: ChatCard }) {
  const d = card.data || {};
  const series: { date: string; total_minor: number }[] = d.series || [];
  const pts = series.map((p) => ({ d: p.date.slice(5), v: p.total_minor / 100 }));
  return (
    <div className="card w-80 max-w-full p-4">
      <div className="flex items-center gap-2">
        <div className="grid h-7 w-7 place-items-center rounded-lg bg-accent/10 text-accent">
          <TrendingUp size={14} />
        </div>
        <div className="text-[13px] font-medium">{d.label || "Trend"}</div>
        <div className="tnum ml-auto text-[13px] font-semibold">{inr(d.total_minor ?? 0)}</div>
      </div>
      <div className="mt-3 h-[120px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={pts} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgb(var(--accent))" stopOpacity={0.35} />
                <stop offset="100%" stopColor="rgb(var(--accent))" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <XAxis dataKey="d" tick={{ fontSize: 9 }} tickLine={false}
              axisLine={false} interval="preserveStartEnd" minTickGap={28} />
            <Area type="monotone" dataKey="v" stroke="rgb(var(--accent))"
              strokeWidth={2} fill="url(#trendFill)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 text-[11px] text-muted">
        {d.count} transactions · per {d.bucket || "day"}
      </div>
    </div>
  );
}

function InsightCard({ card, onSuggest, persona, personaEmoji }:
  { card: ChatCard; onSuggest: (prompt: string) => void;
    persona?: string; personaEmoji?: string }) {
  const [gone, setGone] = useState(false);
  if (gone) return null;
  const d = card.data || {};
  const rec = d.recommendation;
  const sev = d.severity || "info";
  return (
    <div className={clsx("card w-72 max-w-full border-l-4 p-4",
      sev === "high" ? "border-l-amber-500" : sev === "medium" ? "border-l-accent" : "border-l-border")}>
      <div className="mb-1 flex items-center gap-2 text-[12px] font-medium text-muted">
        {personaEmoji
          ? <span className="text-[13px] leading-none">{personaEmoji}</span>
          : <Sparkles size={13} className="text-accent" />}
        {persona || "Copilot"}
      </div>
      <ul className="space-y-1">
        {(d.facts || card.lines || []).map((f: string, i: number) => (
          <li key={i} className="text-[13px] leading-snug">{f}</li>
        ))}
      </ul>
      {rec && (
        <div className="mt-3 border-t border-border pt-2.5">
          <p className="mb-2 text-[12px] text-muted">{rec.detail}</p>
          <div className="flex gap-2">
            <button onClick={() => onSuggest(rec.prompt)}
              className="btn-primary flex-1 !py-1.5 text-xs">
              {rec.label || "Do it"}
            </button>
            <button onClick={() => setGone(true)}
              className="btn-outline flex-1 !py-1.5 text-xs">
              Not now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ActionCard({ card, undone, onUndo, onConfirm, onSuggest,
                     persona, personaEmoji }:
  { card: ChatCard; undone?: boolean; onUndo: () => void;
    onConfirm: (ok: boolean) => void; onSuggest: (prompt: string) => void;
    persona?: string; personaEmoji?: string }) {
  const Icon = CARD_ICON[card.kind] || Sparkles;
  const spark = card.kind === "query" ? txSpark(card.data?.transactions) : null;
  if (card.kind === "chart" && !card.needs_confirm) {
    return <TrendCard card={card} />;
  }
  if (card.kind === "insight") {
    return <InsightCard card={card} onSuggest={onSuggest}
                        persona={persona} personaEmoji={personaEmoji} />;
  }
  if (card.needs_confirm) {
    const batch = card.confirm_tool === "create_transactions_batch";
    return (
      <div className={clsx("card p-4", batch ? "w-80 max-w-full" : "w-64")}>
        <div className="mb-1 flex items-center gap-2 text-sm font-medium">
          <CalendarClock size={15} className="text-accent" /> {batch ? "Preview" : "Needs confirmation"}
        </div>
        <p className="text-[13px] font-medium">{card.title}</p>
        {batch ? (
          <ul className="mt-2 divide-y divide-border">
            {card.lines.map((l, i) => {
              const [amt, ...rest] = l.split("  ");
              return (
                <li key={i} className="flex items-center justify-between gap-3 py-1.5 text-[13px]">
                  <span className="min-w-0 truncate">{rest.join(" ")}</span>
                  <span className={clsx("tnum shrink-0 font-semibold", amt.startsWith("+") ? "text-up" : "")}>{amt}</span>
                </li>
              );
            })}
          </ul>
        ) : card.lines.map((l, i) => <p key={i} className="text-[13px] text-muted">{l}</p>)}
        <div className="mt-3 flex gap-2">
          <button onClick={() => onConfirm(true)} className="btn-primary flex-1 !py-1.5 text-xs">
            <Check size={14} /> Confirm
          </button>
          <button onClick={() => onConfirm(false)} className="btn-outline flex-1 !py-1.5 text-xs">
            <X size={14} /> Cancel
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className={clsx("card w-64 p-4 transition", undone && "opacity-50")}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="grid h-7 w-7 place-items-center rounded-lg bg-accent/10 text-accent">
            <Icon size={14} />
          </div>
          <div className="text-[13px] font-medium leading-tight">{card.title}</div>
        </div>
      </div>
      {card.lines.length > 0 && (
        <div className="mt-2 space-y-0.5">
          {card.lines.slice(0, 6).map((l, i) => (
            <p key={i} className="text-[12px] text-muted">{l}</p>
          ))}
        </div>
      )}
      {spark && (
        <div className="mt-2 h-[60px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={spark} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
              <Bar dataKey="total" fill="rgb(var(--accent))" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      {card.data?.total_minor != null && (
        <div className="tnum mt-2 text-lg font-semibold">{inr(card.data.total_minor)}</div>
      )}
      <div className="mt-2 flex gap-2">
        {card.can_undo && !undone && (
          <button onClick={onUndo} className="btn-ghost !px-2 !py-1 text-xs text-muted">
            <Undo2 size={13} /> Undo
          </button>
        )}
        {undone && <span className="text-xs text-muted">Undone</span>}
      </div>
    </div>
  );
}
