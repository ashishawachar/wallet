"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { api, getToken, setToken, Account } from "@/lib/api";
import { inr, CURRENCIES, setActiveCurrency } from "@/lib/format";
import { useTheme, FONT_PACKS, PRO_PACKS } from "@/components/ThemeProvider";
import { ensureFontVar, PPACK_FONT, PACK_FONT } from "@/lib/themeFonts";
import { THEMES, STYLES } from "@/lib/themes";
import { ThemeMark } from "@/components/ThemeMarks";
import { Section, ConfirmButton, useToast, errMsg } from "@/components/ui";
import { CategoryManager } from "@/components/CategoryManager";
import {
  User, Moon, Sun, Brain, Bell, History, Database, LogOut,
  Download, Upload, Plus, CheckCheck, Palette, Briefcase, Pencil, Tag, X,
  Sparkles,
} from "lucide-react";

interface Category { id: string; name: string; kind: string; }
interface Rule { id: string; rule_type: string; match_text: string; payload: Record<string, any>; }
interface Notif { id: string; kind: string; title: string; body: string; read: boolean; created_at: string; }
interface AIAction { id: string; intent: string; tool: string; status: string; created_at: string; }
interface ImportResult { imported: number; skipped: number; duplicates: { date: string; amount: number; merchant: string }[]; }

function ftime(iso: string) {
  const d = new Date((iso || "").replace(" ", "T"));
  if (isNaN(d.getTime())) return (iso || "").slice(0, 10);
  return d.toLocaleString("en-IN", {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  });
}

// mini preview palettes — hex approximations of each theme's tokens
const THEME_PREVIEW: Record<string,
  { bg: string; card: string; accent: string; ink: string; border: string }> = {
  aura:   { bg: "#f7f7fa", card: "#ffffff", accent: "#4f46e5", ink: "#111118", border: "#e4e4ec" },
  wizard: { bg: "#f4eee0", card: "#fcf9f1", accent: "#9a7220", ink: "#2b2114", border: "#d6c7a8" },
  pirate: { bg: "#e3eaec", card: "#f6fafa", accent: "#0f766e", ink: "#102a30", border: "#becfd1" },
  vinci:  { bg: "#f2eadc", card: "#faf5eb", accent: "#8d4a2a", ink: "#3a2f1e", border: "#c9bba0" },
  neon:   { bg: "#050814", card: "#11162e", accent: "#22d3ee", ink: "#e8ecff", border: "#2e3864" },
  hogwarts:{ bg: "#f5eee2", card: "#fdf9f0", accent: "#7a1f22", ink: "#2a1c18", border: "#d8c7a8" },
  thrones:{ bg: "#eceff3", card: "#fbfcfe", accent: "#3d5a80", ink: "#18202c", border: "#c7cfd8" },
  sherlock:{ bg: "#edeae4", card: "#f9f7f2", accent: "#5d4a36", ink: "#26221c", border: "#cdc6b8" },
  rings:  { bg: "#eef2e6", card: "#fafcf5", accent: "#4a6b3a", ink: "#25321f", border: "#cbd6ba" },
  mono:   { bg: "#f7f7f5", card: "#ffffff", accent: "#111111", ink: "#111111", border: "#e1e1de" },
  sakura: { bg: "#fdf4f6", card: "#ffffff", accent: "#db5480", ink: "#3a2630", border: "#f0d6de" },
  space:  { bg: "#ecf0fa", card: "#ffffff", accent: "#5c54dc", ink: "#161a34", border: "#d0d8f0" },
  stark:  { bg: "#17161e", card: "#1f1e28", accent: "#e8aa3c", ink: "#eeeaf2", border: "#363242" },
  gotham: { bg: "#0f1014", card: "#181a20", accent: "#f4c43e", ink: "#eaecf2", border: "#30343e" },
  arrakis:{ bg: "#261d11", card: "#2f2415", accent: "#ec8e3e", ink: "#f0e2c8", border: "#4c3a24" },
  galaxy: { bg: "#0b0d14", card: "#13161f", accent: "#facc2a", ink: "#ecf0fc", border: "#2e3448" },
  panda:  { bg: "#f6f0e2", card: "#fffcf4", accent: "#147a4a", ink: "#2c2216", border: "#d6c8aa" },
  dragon: { bg: "#0c151a", card: "#152129", accent: "#48c88a", ink: "#e2f0f0", border: "#283e46" },
};

const FONT_VAR: Record<string, string> = {
  sketch: "shantell", rounded: "fredoka", notebook: "patrick", marker: "kalam", chalk: "gloria",
};
const PRO_FONT_VAR: Record<string, string> = {
  theme: "inter", modern: "public", humanist: "sourcesans",
  technical: "ibmplex", rounded: "nunito", editorial: "sourceserif",
};

function rulePayloadText(r: Rule, cats: Category[], accounts: Account[]) {
  const p = r.payload || {};
  if (p.category_id) {
    return `→ ${cats.find((c) => c.id === p.category_id)?.name || "category"}`;
  }
  if (p.account_id) {
    return `→ ${accounts.find((a) => a.id === p.account_id)?.name || "account"}`;
  }
  const keys = Object.keys(p);
  return keys.length ? `→ ${keys.map((k) => p[k]).join(", ")}` : "";
}

export default function SettingsPage() {
  const router = useRouter();
  const { theme, dark, toggle, setTheme, fontPack, setFontPack, style, setStyle,
          proFont, setProFont } = useTheme();
  const { toast } = useToast();
  const [user, setUser] = useState<any>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [actions, setActions] = useState<AIAction[]>([]);
  const [importRes, setImportRes] = useState<ImportResult | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [personaName, setPersonaName] = useState("");
  const [personaEmoji, setPersonaEmoji] = useState("");
  const [personaSaved, setPersonaSaved] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // rule form
  const [matchText, setMatchText] = useState("");
  const [ruleType, setRuleType] = useState("category_map");
  const [payloadId, setPayloadId] = useState("");

  const loadRules = () =>
    api.get<Rule[]>("/api/ai/rules").then(setRules).catch(() => {});
  const loadNotifs = () =>
    api.get<Notif[]>("/api/notifications").then(setNotifs).catch(() => {});

  // load every pack face so picker previews render in their real font
  useEffect(() => {
    for (const v of Object.values(style === "pro" ? PPACK_FONT : PACK_FONT))
      ensureFontVar(v);
  }, [style]);

  useEffect(() => {
    api.get<any>("/api/auth/me").then(setUser).catch(() => {});
    api.get<Category[]>("/api/categories").then(setCats).catch(() => {});
    api.get<Account[]>("/api/accounts").then(setAccounts).catch(() => {});
    api.get<AIAction[]>("/api/ai/actions").then(setActions).catch(() => {});
    api.get<Record<string, any>>("/api/ai/preferences").then((p) => {
      setPersonaName(p?.persona?.name || "");
      setPersonaEmoji(p?.persona?.emoji || "");
    }).catch(() => {});
    loadRules();
    loadNotifs();
  }, []);

  useEffect(() => {
    if (ruleType === "category_map") setPayloadId(cats[0]?.id || "");
    else setPayloadId(accounts[0]?.id || "");
  }, [ruleType, cats, accounts]);

  async function addRule(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const payload = ruleType === "category_map"
      ? { category_id: payloadId } : { account_id: payloadId };
    try {
      await api.post("/api/ai/rules", {
        rule_type: ruleType, match_text: matchText.trim(), payload });
      setMatchText("");
      await loadRules();
    } catch (e: any) { setErr(e.message || "Couldn't save rule"); }
    finally { setBusy(false); }
  }

  async function delRule(r: Rule) {
    setErr("");
    try { await api.del(`/api/ai/rules/${r.id}`); await loadRules(); }
    catch (e: any) { setErr(e.message || "Couldn't delete rule"); }
  }

  async function savePersona() {
    try {
      await api.put("/api/ai/preferences/persona",
        { name: personaName.trim(), emoji: personaEmoji });
      setPersonaSaved(true);
      setTimeout(() => setPersonaSaved(false), 2000);
      toast("Assistant updated");
    } catch (e) {
      toast(errMsg(e, "Couldn't save"), "err");
    }
  }

  async function markRead(n: Notif) {
    if (n.read) return;
    setNotifs((ns) => ns.map((x) => x.id === n.id ? { ...x, read: true } : x));
    try { await api.post(`/api/notifications/${n.id}/read`); } catch {}
  }

  async function exportFile(format: "csv" | "json") {
    setErr("");
    try {
      const res = await fetch(`/api/export?format=${format}`, {
        headers: { Authorization: `Bearer ${getToken() || ""}` },
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `wallet-export.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e: any) { setErr(e.message || "Export failed"); }
  }

  async function importFile(file: File) {
    setErr(""); setImportRes(null);
    const fd = new FormData();
    fd.append("file", file);
    try {
      const r = await api.post<ImportResult>("/api/import", fd);
      setImportRes(r);
    } catch (e: any) { setErr(e.message || "Import failed"); }
  }

  const unread = notifs.filter((n) => !n.read).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-title">Settings</h1>
        <p className="mt-0.5 text-sm text-muted">Your account, your data, your AI.</p>
      </div>

      {err && <p className="text-sm text-down">{err}</p>}

      {/* profile */}
      <Section icon={<User size={16} className="text-muted" />} title="Profile">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-full bg-accent/15 font-semibold text-accent">
            {(user?.full_name || "Y")[0].toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="truncate text-[15px] font-medium">
              {user?.full_name || "—"}
            </div>
            <div className="truncate text-sm text-muted">{user?.email || ""}</div>
          </div>
          <div className="ml-auto shrink-0">
            <div className="label mb-1">Currency</div>
            <select
              className="input !w-auto !py-1.5 text-[13px] font-medium"
              value={user?.base_currency || "INR"}
              onChange={async (e) => {
                const code = e.target.value;
                try {
                  const u = await api.patch<any>("/api/auth/me", { base_currency: code });
                  setUser(u);
                  setActiveCurrency(u.base_currency);
                  window.dispatchEvent(new Event("wallet:refresh"));
                  toast(`Currency set to ${code}`);
                } catch (ex) {
                  toast(errMsg(ex));
                }
              }}
              aria-label="Base currency">
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>{c.code} — {c.name} ({c.symbol})</option>
              ))}
              {user?.base_currency && !CURRENCIES.some((c) => c.code === user.base_currency) && (
                <option value={user.base_currency}>{user.base_currency}</option>
              )}
            </select>
            <div className="mt-1 text-[10px] text-muted">display only — amounts aren't converted</div>
          </div>
        </div>
      </Section>

      {/* assistant persona */}
      <Section delay={0.03} icon={<Sparkles size={16} className="text-muted" />}
        title="Assistant" subtitle="Name and skin for your AI companion — overrides the world's persona.">
        <div className="grid grid-cols-[1fr_auto] items-end gap-3">
          <div>
            <div className="label mb-1.5">Name</div>
            <input className="input" placeholder={theme.persona}
              value={personaName} maxLength={24}
              onChange={(e) => setPersonaName(e.target.value)} />
          </div>
          <button onClick={savePersona} className="btn-primary !py-2.5">
            {personaSaved ? <CheckCheck size={15} /> : <Plus size={15} />}
            {personaSaved ? "Saved" : "Save"}
          </button>
        </div>
        <div className="label mb-1.5 mt-4">Skin</div>
        <div className="flex flex-wrap gap-2">
          {["", "🤖", "🦉", "🐱", "🧞", "👾", "🦊", "🐸", "🧙"].map((e) => (
            <button key={e || "none"} onClick={() => setPersonaEmoji(e)}
              aria-pressed={personaEmoji === e}
              className={`grid h-10 w-10 place-items-center rounded-xl border text-lg transition ${
                personaEmoji === e
                  ? "border-accent bg-accent/10 ring-2 ring-accent/20"
                  : "border-border hover:bg-ink/5"}`}>
              {e || <span className="text-[10px] text-muted">theme</span>}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-muted">
          Shows in the chat header and greeting. Leave the name blank to use {theme.persona}.
        </p>
      </Section>

      {/* look & feel */}
      <Section delay={0.05} icon={<Palette size={16} className="text-muted" />}
        title="Look & feel" subtitle="Style is how the app is drawn; World is its colours and character.">
        <div className="label mb-2">Style</div>
        <div className="grid grid-cols-2 gap-2">
          {STYLES.map((s) => {
            const active = style === s.id;
            const Icon = s.id === "pro" ? Briefcase : Pencil;
            return (
              <button key={s.id} onClick={() => setStyle(s.id)} aria-pressed={active}
                className={`card flex items-start gap-3 !p-3.5 text-left transition ${active
                  ? "ring-2 ring-accent/40 !border-accent" : "hover:bg-ink/[0.03]"}`}>
                <span className={`pop-tile grid h-10 w-10 shrink-0 place-items-center ${active ? "pop-accent" : "bg-ink/[0.05] text-muted"}`}>
                  <Icon size={18} />
                </span>
                <span className="min-w-0">
                  <span className="block text-[14px] font-semibold">{s.label}</span>
                  <span className="block text-[12px] leading-snug text-muted">{s.desc}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="label mb-2 mt-5">World</div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {THEMES.map((t) => {
            const p = THEME_PREVIEW[t.id] || THEME_PREVIEW.aura;
            const active = theme.id === t.id;
            return (
              <button key={t.id} onClick={() => setTheme(t.id)}
                aria-pressed={active}
                className={`rounded-xl border p-2.5 text-left transition ${active
                  ? "border-accent ring-2 ring-accent/20"
                  : "border-border hover:bg-ink/5"}`}>
                <div className="flex h-14 items-stretch gap-1 rounded-lg p-1.5"
                  style={{ background: p.bg }}>
                  <div className="flex flex-1 flex-col gap-1 rounded-md p-1.5"
                    style={{ background: p.card, border: `1px solid ${p.border}` }}>
                    <div className="h-1.5 w-2/3 rounded-full" style={{ background: p.accent }} />
                    <div className="h-1 w-1/2 rounded-full" style={{ background: p.ink, opacity: 0.5 }} />
                  </div>
                  <div className="grid w-5 place-items-center rounded-md"
                    style={{ background: p.accent, color: "#fff" }}>
                    <ThemeMark themeId={t.id} size={11} />
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium">{t.name}</span>
                  <span className={`h-3.5 w-3.5 shrink-0 rounded-full border transition ${active
                    ? "border-accent bg-accent"
                    : "border-border"}`} />
                </div>
                <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted">
                  {t.blurb}
                </div>
              </button>
            );
          })}
        </div>
        <div className="label mb-2 mt-5">Mode</div>
        <div className="grid grid-cols-2 gap-2">
          {([["light", Sun, "Light"], ["dark", Moon, "Dark"]] as const).map(
            ([mode, Icon, label]) => {
              const active = dark === (mode === "dark");
              return (
                <button key={mode} onClick={() => { if (!active) toggle(); }}
                  className={active ? "btn-primary" : "btn-outline text-muted"}>
                  <Icon size={15} /> {label}
                </button>
              );
            })}
        </div>

        {style === "pro" && (
          <div className="mt-5">
            <div className="label mb-2">Typeface</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
              {PRO_PACKS.map((f) => {
                const active = proFont === f.id;
                return (
                  <button key={f.id} onClick={() => setProFont(f.id)}
                    aria-pressed={active}
                    className={`card !p-3 text-left transition ${active
                      ? "ring-2 ring-accent/40 !border-accent" : "hover:bg-ink/[0.03]"}`}
                    style={{ fontFamily: f.id === "theme"
                      ? "var(--font-sans)"
                      : `var(--p-${PRO_FONT_VAR[f.id]})` }}>
                    <div className="text-[22px] leading-none">Aa ₹123</div>
                    <div className="mt-1.5 text-[13px] font-semibold">{f.label}</div>
                    <div className="text-[11px] text-muted">{f.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {style === "doodle" && (
          <div className="mt-5">
            <div className="label mb-2">Handwriting</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {FONT_PACKS.map((f) => {
                const active = fontPack === f.id;
                return (
                  <button key={f.id} onClick={() => setFontPack(f.id)}
                    aria-pressed={active}
                    className={`card !p-3 text-left transition ${active
                      ? "ring-2 ring-accent/40 !border-accent" : "hover:bg-ink/[0.03]"}`}
                    style={{ fontFamily: `var(--f-${FONT_VAR[f.id]})` }}>
                    <div className="text-[22px] leading-none">Aa ₹123</div>
                    <div className="mt-1.5 text-[13px] font-semibold">{f.label}</div>
                    <div className="text-[11px] text-muted">{f.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Section>

      {/* AI memory */}
      <Section delay={0.1} icon={<Brain size={16} className="text-muted" />}
        title="AI memory">
        <p className="mb-3 text-xs text-muted">
          Rules the assistant remembers — e.g. “swiggy” always maps to Dining.
        </p>
        {rules.length > 0 && (
          <div className="mb-4 divide-y divide-border rounded-xl border border-border">
            {rules.map((r) => (
              <div key={r.id} className="flex items-center gap-2 px-3 py-2.5">
                <span className="chip bg-accent/10 text-accent">{r.rule_type}</span>
                <span className="min-w-0 flex-1 truncate text-[13px]">
                  <span className="font-medium">“{r.match_text}”</span>{" "}
                  <span className="text-muted">{rulePayloadText(r, cats, accounts)}</span>
                </span>
                <ConfirmButton label="" confirmLabel="Delete" onConfirm={() => delRule(r)} />
              </div>
            ))}
          </div>
        )}
        <form onSubmit={addRule} className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <input className="input" placeholder="Match text — e.g. swiggy"
              value={matchText} onChange={(e) => setMatchText(e.target.value)}
              required />
            <select className="input" value={ruleType}
              onChange={(e) => setRuleType(e.target.value)}>
              <option value="category_map">Category rule</option>
              <option value="account_map">Account rule</option>
            </select>
          </div>
          <div className="grid grid-cols-[1fr_auto] gap-2.5">
            <select className="input" value={payloadId}
              onChange={(e) => setPayloadId(e.target.value)} required>
              {ruleType === "category_map"
                ? cats.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>))
                : accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>))}
            </select>
            <button className="btn-primary" disabled={busy || !payloadId}>
              <Plus size={15} /> Add
            </button>
          </div>
        </form>
      </Section>

      {/* categories */}
      <Section delay={0.12} icon={<Tag size={16} className="text-muted" />}
        title="Categories" subtitle="Rename, recolour and pick icons for how your money is sorted."
        storageKey="settings:categories" defaultOpen={false}>
        <CategoryManager />
      </Section>

      {/* notifications */}
      <Section delay={0.15} icon={<Bell size={16} className="text-muted" />}
        title="Notifications"
        badge={unread > 0
          ? <span className="chip bg-accent/10 text-accent">{unread} new</span>
          : null}>
        <div>
        {notifs.length === 0 ? (
          <p className="text-sm text-muted">All quiet — nothing to report.</p>
        ) : (
          <div className="divide-y divide-border">
            {notifs.slice(0, 10).map((n) => (
              <div key={n.id} className="group flex w-full items-start gap-3 py-2.5">
                <button onClick={() => markRead(n)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? "bg-border" : "bg-accent"}`} />
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-[14px] ${n.read ? "text-muted" : "font-medium"}`}>
                      {n.title}
                    </span>
                    {n.body && (
                      <span className="block truncate text-xs text-muted">{n.body}</span>
                    )}
                    <span className="block text-[11px] text-muted">{ftime(n.created_at)}</span>
                  </span>
                </button>
                {!n.read && <CheckCheck size={14} className="mt-1 shrink-0 text-muted" />}
                <button onClick={async () => {
                    setNotifs((ns) => ns.filter((x) => x.id !== n.id));
                    try { await api.del(`/api/notifications/${n.id}`); } catch { loadNotifs(); }
                  }} aria-label="Dismiss"
                  className={`mt-0.5 shrink-0 text-muted transition hover:text-down ${n.read ? "opacity-60" : "opacity-0 group-hover:opacity-100"}`}>
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
        </div>
      </Section>

      {/* AI audit */}
      <Section delay={0.2} icon={<History size={16} className="text-muted" />}
        title="What did the AI do?" defaultOpen={false}
        badge={<span className="chip bg-ink/[0.06] text-muted">{actions.length}</span>}>
        <div>
          {actions.length === 0 ? (
            <p className="text-sm text-muted">
              Nothing yet — actions the assistant takes will be logged here.
            </p>
          ) : (
            <div className="divide-y divide-border border-t border-border">
              {actions.slice(0, 15).map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-medium">
                      {a.tool || a.intent}
                    </div>
                    <div className="text-xs text-muted">
                      {a.intent} · {ftime(a.created_at)}
                    </div>
                  </div>
                  <span className={`chip shrink-0 ${a.status === "done" || a.status === "confirmed"
                    ? "bg-up/10 text-up"
                    : a.status === "failed" || a.status === "undone"
                      ? "bg-down/10 text-down"
                      : "bg-ink/[0.06] text-muted"}`}>
                    {a.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </Section>

      {/* data */}
      <Section delay={0.25} icon={<Database size={16} className="text-muted" />}
        title="Your data">
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-outline" onClick={() => exportFile("csv")}>
            <Download size={15} /> Export CSV
          </button>
          <button className="btn-outline" onClick={() => exportFile("json")}>
            <Download size={15} /> Export JSON
          </button>
        </div>
        <input ref={fileRef} type="file" accept=".csv" className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) importFile(f);
            e.target.value = "";
          }} />
        <button className="btn-ghost mt-2 w-full text-muted"
          onClick={() => fileRef.current?.click()}>
          <Upload size={15} /> Import a CSV of transactions
        </button>
        {importRes && (
          <div className="mt-3 rounded-xl bg-ink/[0.03] p-3 text-sm dark:bg-white/5">
            <span className="tnum font-medium text-up">{importRes.imported}</span> imported ·{" "}
            <span className="tnum font-medium">{importRes.skipped}</span> skipped ·{" "}
            <span className="tnum font-medium text-down">{importRes.duplicates.length}</span> duplicates
            {importRes.duplicates.length > 0 && (
              <div className="mt-1 text-xs text-muted">
                {importRes.duplicates.slice(0, 3).map((d, i) => (
                  <div key={i} className="truncate">
                    {d.date} · {d.merchant || "—"} · {inr(Math.round(d.amount * 100))}
                  </div>
                ))}
                {importRes.duplicates.length > 3 && (
                  <div>+{importRes.duplicates.length - 3} more</div>
                )}
              </div>
            )}
          </div>
        )}
      </Section>

      {/* sign out */}
      <button
        onClick={() => { setToken(null); router.push("/login"); }}
        className="btn-outline w-full text-down">
        <LogOut size={16} /> Sign out
      </button>
    </div>
  );
}

