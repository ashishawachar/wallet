"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { api, Account, TimelineItem, Tx } from "@/lib/api";
import { inr, fdate, groupByDate } from "@/lib/format";
import { Doodle } from "@/components/Doodles";
import { QuickAdd } from "@/components/QuickAdd";
import { Section, useToast, errMsg } from "@/components/ui";
import { CategoryIcon } from "@/components/Icons";
import { ThemeSpinner } from "@/components/ThemeTransition";
import {
  ChevronLeft, ChevronRight, HandCoins, Pencil, Plus, Search, Trash2, X,
} from "lucide-react";
import clsx from "clsx";

interface Category { id: string; name: string; kind: string }

const FILTERS = [
  { key: "all", label: "All" },
  { key: "expense", label: "Expenses" },
  { key: "income", label: "Income" },
  { key: "scheduled", label: "Scheduled" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

const DAY = 86400000;
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function monthWindow(offset: number) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const end = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0);
  return {
    startISO: iso(start),
    endISO: iso(end),
    daysBack: offset === 0 ? 60 : Math.max(0, Math.round((today.getTime() - start.getTime()) / DAY)),
    daysForward: offset === 0 ? 30 : Math.max(0, Math.round((end.getTime() - today.getTime()) / DAY)),
    label: start.toLocaleDateString("en-IN", { month: "long", year: "numeric" }),
  };
}

export default function ActivityPage() {
  const { toast } = useToast();
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<TimelineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [q, setQ] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [quickAdd, setQuickAdd] = useState(false);
  const [selected, setSelected] = useState<TimelineItem | null>(null);
  const [owed, setOwed] = useState<{ outstanding: { name: string; share_minor: number; expense: string }[]; outstanding_minor: number } | null>(null);
  const [settling, setSettling] = useState<string | null>(null);

  const win = useMemo(() => monthWindow(offset), [offset]);

  function reload() {
    setLoading(true);
    api.get<TimelineItem[]>(`/api/timeline?days_back=${win.daysBack}&days_forward=${win.daysForward}`)
      .then(setItems)
      .catch((e) => { setItems([]); toast(errMsg(e, "Couldn't load activity"), "err"); })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    let live = true;
    setLoading(true);
    api.get<TimelineItem[]>(`/api/timeline?days_back=${win.daysBack}&days_forward=${win.daysForward}`)
      .then((d) => live && setItems(d))
      .catch((e) => { if (live) { setItems([]); toast(errMsg(e, "Couldn't load activity"), "err"); } })
      .finally(() => live && setLoading(false));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [win]);

  useEffect(() => {
    Promise.all([
      api.get<Category[]>("/api/categories").then(setCategories),
      api.get<Account[]>("/api/accounts").then(setAccounts),
      loadOwed(),
    ]).catch(() => toast("Couldn't load some data", "err"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function loadOwed() {
    return api.get<typeof owed>("/api/shared-expenses").then(setOwed);
  }

  async function settle(name: string) {
    if (settling) return;
    setSettling(name);
    try {
      await api.post("/api/shared-expenses/settle", { name });
      toast(`Settled with ${name}`);
      await loadOwed();
    } catch (e) {
      toast(errMsg(e, "Couldn't mark as settled"), "err");
    } finally { setSettling(null); }
  }

  const filtered = items.filter((t) => {
    if (t.occurred_on < win.startISO || t.occurred_on > win.endISO) return false;
    if (filter === "scheduled" && t.status !== "scheduled") return false;
    if (filter === "expense" && t.kind !== "expense") return false;
    if (filter === "income" && t.kind !== "income") return false;
    const qq = q.trim().toLowerCase();
    if (qq && !`${t.merchant} ${t.category_name || ""}`.toLowerCase().includes(qq)) return false;
    return true;
  });

  const groups = groupByDate(filtered).sort((a, b) => b[0].localeCompare(a[0]));

  function onSaved(tx: Tx) {
    setItems((prev) => prev.map((i) => i.id === tx.id ? {
      ...i, kind: tx.kind, amount_minor: tx.amount_minor, merchant: tx.merchant,
      note: tx.note, occurred_on: tx.occurred_on, account_name: tx.account_name,
      category_name: tx.category_name,
    } : i));
    setSelected((s) => s && s.id === tx.id ? {
      ...s, kind: tx.kind, amount_minor: tx.amount_minor, merchant: tx.merchant,
      note: tx.note, occurred_on: tx.occurred_on, account_name: tx.account_name,
      category_name: tx.category_name,
    } : s);
  }

  function onDeleted(id: string) {
    setItems((prev) => prev.filter((i) => i.id !== id));
    setSelected(null);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-3">
        <h1 className="h-title flex items-center gap-2">
          <Doodle name="receipt" size={20} className="text-accent" /> Activity
        </h1>
        <div className="flex items-center gap-1">
          <button onClick={() => setOffset((o) => Math.max(-24, o - 1))}
            disabled={offset <= -24} aria-label="Previous month"
            className="btn-ghost !p-2"><ChevronLeft size={18} /></button>
          <span className="min-w-[110px] text-center text-sm font-medium">{win.label}</span>
          <button onClick={() => setOffset((o) => Math.min(12, o + 1))}
            disabled={offset >= 12} aria-label="Next month"
            className="btn-ghost !p-2"><ChevronRight size={18} /></button>
          <button onClick={() => setQuickAdd(true)}
            className="btn-primary ml-2 !rounded-xl !px-3 !py-2">
            <Plus size={15} /> Add transaction
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button key={f.key} onClick={() => setFilter(f.key)}
              className={clsx("chip border transition",
                filter === f.key
                  ? "border-accent bg-accent/10 text-accent"
                  : "border-border text-muted hover:text-ink")}>
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative flex-1 sm:ml-auto sm:max-w-xs">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className="input !py-2 !pl-9" placeholder="Search merchant or category"
            value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search activity" />
        </div>
      </div>

      {owed && owed.outstanding.length > 0 && (
        <Section icon={<HandCoins size={16} className="text-accent" />}
          title="Owed to you" storageKey="activity:owed"
          badge={<span className="tnum text-sm font-semibold text-up">{inr(owed.outstanding_minor)}</span>}>
          <div className="-mt-2 divide-y divide-border">
            {owed.outstanding.map((o, i) => (
              <div key={i} className="flex items-center justify-between py-2.5">
                <div>
                  <div className="text-[14px] font-medium">{o.name}</div>
                  <div className="text-xs text-muted">{o.expense}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="tnum text-[15px] font-medium text-up">
                    +{inr(o.share_minor)}
                  </span>
                  <button onClick={() => settle(o.name)} disabled={settling === o.name}
                    className="chip border border-border text-muted transition hover:border-up hover:text-up disabled:opacity-50">
                    {settling === o.name ? "Settling…" : "Mark settled"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}

      {loading ? (
        <div className="grid place-items-center py-16">
          <ThemeSpinner size={30} />
        </div>
      ) : groups.length === 0 ? (
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          className="card p-6">
          <EmptyState />
        </motion.section>
      ) : (
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          className="card px-5 py-2">
          {groups.map(([date, rows]) => (
            <div key={date} className="py-3">
              <div className="label pb-1">{fdate(date)}</div>
              <div className="divide-y divide-border">
                {rows.map((t) => <Row key={t.id} t={t} onOpen={setSelected} />)}
              </div>
            </div>
          ))}
        </motion.section>
      )}

      <AnimatePresence>
        {selected && (
          <TxModal key={selected.id} item={selected} categories={categories}
            accounts={accounts}
            onClose={() => setSelected(null)} onSaved={onSaved} onDeleted={onDeleted} />
        )}
      </AnimatePresence>

      <QuickAdd open={quickAdd}
        onClose={() => { setQuickAdd(false); reload(); }} />
    </div>
  );
}

function Row({ t, onOpen }: { t: TimelineItem; onOpen: (t: TimelineItem) => void }) {
  const sched = t.status === "scheduled";

  const body = (
    <>
      <CategoryIcon
        name={t.category_name || (t.kind === "transfer" ? "transfer" : t.kind === "income" ? "income" : undefined)}
        icon={(t as any).category_icon} color={(t as any).category_color}
        size={15} tile className={clsx(sched && "opacity-60")} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[14px] font-medium">
            {t.merchant || t.category_name || "Transaction"}
          </span>
          {sched && (
            <span className="chip shrink-0 border border-dashed border-border !px-2 !py-0 text-[10px] text-muted">
              scheduled
            </span>
          )}
        </div>
        <div className="truncate text-xs text-muted">
          {[t.category_name, t.account_name].filter(Boolean).join(" · ") || t.kind}
        </div>
      </div>
      <div className={clsx("tnum shrink-0 text-[15px] font-medium",
        sched ? "text-muted" : t.kind === "income" ? "text-up" : "text-ink")}>
        {t.kind === "income" ? "+" : "-"}{inr(t.amount_minor)}
      </div>
    </>
  );

  if (sched) return <div className="flex items-center gap-3 py-3">{body}</div>;
  return (
    <button onClick={() => onOpen(t)}
      className="flex w-full items-center gap-3 py-3 text-left transition hover:bg-ink/[0.02] dark:hover:bg-white/[0.03]">
      {body}
    </button>
  );
}

function TxModal({ item, categories, accounts, onClose, onSaved, onDeleted }: {
  item: TimelineItem;
  categories: Category[];
  accounts: Account[];
  onClose: () => void;
  onSaved: (tx: Tx) => void;
  onDeleted: (id: string) => void;
}) {
  const { toast } = useToast();
  const [confirmDel, setConfirmDel] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [catBusy, setCatBusy] = useState(false);
  const kindCats = categories.filter((c) => c.kind === item.kind);
  const catOpts = kindCats.length ? kindCats : categories;
  const [catId, setCatId] = useState(
    categories.find((c) => c.name === item.category_name)?.id || "");

  // TimelineItem carries the account name only — match it back to an id so the
  // edit form shows the current account preselected.
  const currentAccountId = accounts.find((a) => a.name === item.account_name)?.id || "";

  // edit form state (only used when `editing`)
  const [fAmount, setFAmount] = useState((item.amount_minor / 100).toString());
  const [fMerchant, setFMerchant] = useState(item.merchant || "");
  const [fDate, setFDate] = useState(item.occurred_on);
  const [fNote, setFNote] = useState(item.note || "");
  const [fAccount, setFAccount] = useState(currentAccountId);
  const [fKind, setFKind] = useState(item.kind);
  const [saveErr, setSaveErr] = useState("");

  async function pickCategory(id: string) {
    if (!id || catBusy) return;
    setCatBusy(true);
    try {
      const tx = await api.patch<Tx>(`/api/transactions/${item.id}`, { category_id: id });
      setCatId(id);
      onSaved(tx);
      toast("Category updated");
    } catch (e) {
      toast(errMsg(e, "Couldn't update category"), "err");
    } finally { setCatBusy(false); }
  }

  async function save() {
    const amt = parseFloat(fAmount);
    if (!amt || amt <= 0) { setSaveErr("Enter a valid amount"); return; }
    setBusy(true); setSaveErr("");
    try {
      onSaved(await api.patch<Tx>(`/api/transactions/${item.id}`, {
        amount: amt,
        merchant: fMerchant.trim() || null,
        note: fNote.trim() || null,
        occurred_on: fDate,
        category_id: catId || null,
        account_id: fAccount && fAccount !== currentAccountId ? fAccount : undefined,
        kind: fKind,
      }));
      setEditing(false);
      toast("Transaction updated");
    } catch (e: any) {
      setSaveErr(e.message || "Couldn't save");
    } finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true);
    try {
      await api.del(`/api/transactions/${item.id}`);
      onDeleted(item.id);
      toast("Transaction deleted");
    } catch (e) {
      toast(errMsg(e, "Couldn't delete transaction"), "err");
      setConfirmDel(false);
    } finally { setBusy(false); }
  }

  return (
    <motion.div className="fixed inset-0 z-50 grid place-items-center p-4"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-sm" onClick={onClose} />
      <motion.div role="dialog" aria-modal="true"
        initial={{ opacity: 0, y: 16, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: 0.98 }}
        transition={{ duration: 0.18 }}
        className="card relative w-full max-w-sm p-5 shadow-lift">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {editing ? (
              <div className="text-[16px] font-semibold">Edit transaction</div>
            ) : (
              <>
                <div className="truncate text-[16px] font-semibold">
                  {item.merchant || item.category_name || "Transaction"}
                </div>
                <div className={clsx("tnum mt-0.5 text-[26px] font-semibold",
                  item.kind === "income" ? "text-up" : "")}>
                  {item.kind === "income" ? "+" : "-"}{inr(item.amount_minor)}
                </div>
              </>
            )}
          </div>
          <div className="flex items-center gap-1">
            {!editing && (
              <button onClick={() => setEditing(true)} aria-label="Edit"
                className="btn-ghost !p-1.5 text-muted hover:text-accent">
                <Pencil size={15} />
              </button>
            )}
            <button onClick={onClose} aria-label="Close"
              className="btn-ghost !p-1.5 text-muted"><X size={16} /></button>
          </div>
        </div>

        {editing ? (
          <div className="mt-4 space-y-3">
            <div className="flex gap-2">
              {(["expense", "income", "transfer"] as const).map((k) => (
                <button key={k} onClick={() => setFKind(k)}
                  className={clsx("chip flex-1 justify-center !py-1.5 capitalize transition",
                    fKind === k ? "bg-accent text-white" : "bg-ink/[0.06] text-muted")}>
                  {k}
                </button>
              ))}
            </div>
            <div>
              <label className="label mb-1 block">Amount (₹)</label>
              <input className="input tnum" inputMode="decimal" value={fAmount}
                onChange={(e) => setFAmount(e.target.value)} />
            </div>
            <div>
              <label className="label mb-1 block">Merchant / description</label>
              <input className="input" value={fMerchant}
                onChange={(e) => setFMerchant(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label mb-1 block">Date</label>
                <input type="date" className="input" value={fDate}
                  onChange={(e) => setFDate(e.target.value)} />
              </div>
              <div>
                <label className="label mb-1 block">Account</label>
                <select className="input" value={fAccount}
                  onChange={(e) => setFAccount(e.target.value)}>
                  {!currentAccountId && (
                    <option value="">{item.account_name ? `Keep ${item.account_name}` : "Keep current"}</option>
                  )}
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="label mb-1 block">Category</label>
              <select className="input" value={catId}
                onChange={(e) => setCatId(e.target.value)}>
                <option value="">Uncategorised</option>
                {catOpts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label mb-1 block">Note</label>
              <input className="input" value={fNote}
                onChange={(e) => setFNote(e.target.value)} />
            </div>
            {saveErr && <p className="text-xs text-down">{saveErr}</p>}
            <div className="flex gap-2 pt-1">
              <button onClick={save} disabled={busy}
                className="btn-primary flex-1">
                {busy ? "Saving…" : "Save changes"}
              </button>
              <button onClick={() => setEditing(false)}
                className="btn-outline">Cancel</button>
            </div>
          </div>
        ) : (
          <>
            <dl className="mt-4 space-y-2.5 text-sm">
              <Detail label="Date" value={fdate(item.occurred_on)} />
              <Detail label="Account" value={item.account_name || "—"} />
              <Detail label="Type" value={item.kind} />
              {item.note ? <Detail label="Note" value={item.note} /> : null}
              {item.recurring_rule_id ? <Detail label="Repeat" value="Recurring" /> : null}
            </dl>

            <div className="mt-4">
              <label className="label mb-1 block">Category</label>
              <select className="input" value={catId} disabled={catBusy}
                onChange={(e) => pickCategory(e.target.value)}>
                <option value="">Uncategorised</option>
                {catOpts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            <div className="mt-4 flex gap-2">
              <button onClick={() => setEditing(true)}
                className="btn-outline flex-1">
                <Pencil size={14} /> Edit
              </button>
              {confirmDel ? (
                <button onClick={remove} disabled={busy}
                  className="btn-primary flex-1 !bg-down">
                  <Trash2 size={14} /> {busy ? "Deleting…" : "Confirm delete"}
                </button>
              ) : (
                <button onClick={() => setConfirmDel(true)}
                  className="btn-outline flex-1 text-down">
                  <Trash2 size={14} /> Delete
                </button>
              )}
            </div>
            {confirmDel && (
              <button onClick={() => setConfirmDel(false)}
                className="btn-ghost mt-2 w-full text-muted">Keep it</button>
            )}
          </>
        )}
      </motion.div>
    </motion.div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="truncate font-medium capitalize">{value}</dd>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="py-10 text-center">
      <Doodle name="receipt" size={44} className="mx-auto text-accent/70" />
      <p className="mt-3 font-medium">Your financial story starts here.</p>
      <p className="mt-1 text-sm text-muted">
        Tell the assistant what you spent — it handles the rest.
      </p>
      <button type="button" className="btn-primary mt-4"
        onClick={() => window.dispatchEvent(new Event("qa:open"))}>
        <Plus size={15} /> Add transaction
      </button>
    </div>
  );
}
