"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { api, Account } from "@/lib/api";
import { inr, fdate } from "@/lib/format";
import { Bell, Check, Plus, Users, X } from "lucide-react";
import { Doodle } from "@/components/Doodles";
import { SplitIcon } from "@/components/Icons";
import {
  Section, ConfirmButton, useToast, Empty, Skeleton, errMsg,
} from "@/components/ui";
import clsx from "clsx";

/* ---------- types ---------- */
type Direction = "owed_to_me" | "i_owe";
type Reminder = "weekly" | "monthly";

interface Entry {
  id: string; title: string; share_minor: number; direction: Direction;
  occurred_on: string; settled: boolean; settled_at: string | null;
  reminder: Reminder | null; has_transaction: boolean;
}
interface Person {
  name: string; owed_to_me_minor: number; i_owe_minor: number; net_minor: number;
  open_count: number; reminder: Reminder | null; entries: Entry[];
}
interface PeopleResp {
  people: Person[]; owed_to_you_minor: number; you_owe_minor: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const REMINDERS = [
  { key: "none", label: "No reminder" },
  { key: "weekly", label: "Remind weekly" },
  { key: "monthly", label: "Remind monthly" },
] as const;
type ReminderKey = (typeof REMINDERS)[number]["key"];

const AVATAR_POPS = ["pop-1", "pop-2", "pop-3", "pop-4"];
const avatarPop = (name: string) => {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_POPS[h % AVATAR_POPS.length];
};

/* ---------- small shared bits ---------- */
function DirectionToggle({ value, onChange }: { value: Direction; onChange: (d: Direction) => void }) {
  return (
    <div className="flex rounded-xl border border-border bg-surface p-1" role="radiogroup" aria-label="Direction">
      {([["owed_to_me", "They owe me"], ["i_owe", "I owe them"]] as const).map(([key, label]) => (
        <button type="button" key={key} role="radio" aria-checked={value === key}
          onClick={() => onChange(key)}
          className={clsx(
            "flex-1 rounded-lg px-2 py-1.5 text-[13px] font-medium transition",
            value === key ? "bg-accent text-white" : "text-muted hover:text-ink")}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Checkbox({ checked, onChange, children }: {
  checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode;
}) {
  return (
    <label className="flex items-center gap-2 text-[13px] text-muted">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded border-border accent-[rgb(var(--accent))]" />
      {children}
    </label>
  );
}

/* ---------- Add IOU form ---------- */
function AddEntryForm({ names, accounts, onDone, onCancel }: {
  names: string[]; accounts: Account[]; onDone: () => void; onCancel: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [direction, setDirection] = useState<Direction>("owed_to_me");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(todayIso());
  const [reminder, setReminder] = useState<ReminderKey>("none");
  const [moved, setMoved] = useState(false);
  const [accountId, setAccountId] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!accountId && accounts.length)
      setAccountId(accounts.find((a) => a.is_primary)?.id || accounts[0].id);
  }, [accounts, accountId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = name.trim();
    const amt = parseFloat(amount);
    if (!n) { toast("Enter a name", "err"); return; }
    if (!amt || amt <= 0) { toast("Enter an amount", "err"); return; }
    if (moved && !accountId) { toast("Pick an account", "err"); return; }
    if (busy) return;
    setBusy(true);
    try {
      await api.post("/api/people/entry", {
        name: n,
        amount: amt,
        direction,
        note: note.trim() || undefined,
        occurred_on: date || undefined,
        reminder_frequency: reminder === "none" ? undefined : reminder,
        money_moved: moved,
        account_id: moved ? accountId : undefined,
      });
      toast("Added");
      onDone();
    } catch (e) { toast(errMsg(e, "Couldn't add"), "err"); }
    finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-2.5 sm:grid-cols-2">
        <div>
          <label className="label mb-1 block" htmlFor="iou-name">Name</label>
          <input id="iou-name" className="input" list="people-names" placeholder="e.g. Rahul"
            value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
          <datalist id="people-names">
            {names.map((n) => <option key={n} value={n} />)}
          </datalist>
        </div>
        <div>
          <label className="label mb-1 block" htmlFor="iou-amount">Amount</label>
          <input id="iou-amount" className="input tnum" type="number" inputMode="decimal"
            min="0" step="0.01" placeholder="₹ 0"
            value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </div>
      </div>
      <DirectionToggle value={direction} onChange={setDirection} />
      <div className="grid gap-2.5 sm:grid-cols-2">
        <div>
          <label className="label mb-1 block" htmlFor="iou-note">Note</label>
          <input id="iou-note" className="input" placeholder="Optional — e.g. Dinner at Toit"
            value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div>
          <label className="label mb-1 block" htmlFor="iou-date">Date</label>
          <input id="iou-date" className="input" type="date" value={date} max={todayIso()}
            onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      <div>
        <label className="label mb-1 block" htmlFor="iou-reminder">Reminder</label>
        <select id="iou-reminder" className="input" value={reminder}
          onChange={(e) => setReminder(e.target.value as ReminderKey)}>
          {REMINDERS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
        </select>
      </div>
      <Checkbox checked={moved} onChange={setMoved}>
        Money actually moved (record a transaction)
      </Checkbox>
      <AnimatePresence initial={false}>
        {moved && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <label className="label mb-1 block" htmlFor="iou-account">
              {direction === "owed_to_me" ? "Paid from" : "Received into"}
            </label>
            <select id="iou-account" className="input" value={accountId}
              onChange={(e) => setAccountId(e.target.value)}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
        <button className="btn-primary" disabled={busy || !name.trim() || !amount}>
          <Plus size={15} /> {busy ? "Adding…" : "Add IOU"}
        </button>
      </div>
    </form>
  );
}

/* ---------- Split-a-bill form ---------- */
function SplitBillForm({ accounts, onDone }: { accounts: Account[]; onDone: () => void }) {
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [total, setTotal] = useState("");
  const [names, setNames] = useState("");
  const [includeSelf, setIncludeSelf] = useState(true);
  const [record, setRecord] = useState(false);
  const [accountId, setAccountId] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!accountId && accounts.length)
      setAccountId(accounts.find((a) => a.is_primary)?.id || accounts[0].id);
  }, [accounts, accountId]);

  const people = names.split(",").map((s) => s.trim()).filter(Boolean);
  const totalNum = parseFloat(total);
  const shareCount = people.length + (includeSelf ? 1 : 0);
  const perHead = totalNum > 0 && shareCount > 0 ? totalNum / shareCount : 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) { toast("Give the bill a title", "err"); return; }
    if (!totalNum || totalNum <= 0) { toast("Enter the total", "err"); return; }
    if (people.length === 0) { toast("Add at least one name", "err"); return; }
    if (busy) return;
    setBusy(true);
    try {
      await api.post("/api/shared-expenses", {
        title: title.trim(),
        total: totalNum,
        participants: people.map((name) => ({ name })),
        include_self: includeSelf,
        create_transaction: record,
        account_id: record ? accountId || undefined : undefined,
      });
      toast(`Split ${inr(Math.round(totalNum * 100))} across ${shareCount}`);
      setTitle(""); setTotal(""); setNames("");
      onDone();
    } catch (e) { toast(errMsg(e, "Couldn't split bill"), "err"); }
    finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-2.5 sm:grid-cols-[1fr_140px]">
        <input className="input" placeholder="What was it? — e.g. Goa trip dinner"
          value={title} onChange={(e) => setTitle(e.target.value)} required aria-label="Title" />
        <input className="input tnum" type="number" inputMode="decimal" min="0" step="0.01"
          placeholder="Total ₹" value={total} onChange={(e) => setTotal(e.target.value)}
          required aria-label="Total" />
      </div>
      <input className="input" placeholder="Names, comma-separated — Rahul, Priya, Aman"
        value={names} onChange={(e) => setNames(e.target.value)} required aria-label="Participants" />
      {people.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {includeSelf && <span className="chip bg-accent/10 text-accent">You</span>}
          {people.map((p) => <span key={p} className="chip border border-border text-muted">{p}</span>)}
          {perHead > 0 && (
            <span className="ml-auto text-xs text-muted">
              ≈ <span className="tnum font-medium text-ink">{inr(Math.round(perHead * 100))}</span> each
            </span>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Checkbox checked={includeSelf} onChange={setIncludeSelf}>Include me in the split</Checkbox>
        <Checkbox checked={record} onChange={setRecord}>I paid — record the transaction</Checkbox>
      </div>
      <AnimatePresence initial={false}>
        {record && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <select className="input" value={accountId} aria-label="Account"
              onChange={(e) => setAccountId(e.target.value)}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="flex justify-end">
        <button className="btn-primary" disabled={busy || !title.trim() || !total || people.length === 0}>
          <SplitIcon size={15} /> {busy ? "Splitting…" : "Split bill"}
        </button>
      </div>
    </form>
  );
}

/* ---------- Per-person card ---------- */
function PersonCard({ person, index, onChanged }: {
  person: Person; index: number; onChanged: () => void;
}) {
  const { toast } = useToast();
  const net = person.net_minor;
  const absNet = Math.abs(net);
  const [payAmount, setPayAmount] = useState((absNet / 100).toFixed(2).replace(/\.00$/, ""));
  const [settling, setSettling] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  useEffect(() => {
    setPayAmount((absNet / 100).toFixed(2).replace(/\.00$/, ""));
  }, [absNet]);

  const payNum = parseFloat(payAmount) || 0;
  const payMinor = Math.round(payNum * 100);
  const isFull = payMinor >= absNet && absNet > 0;

  async function settle(amountMajor?: number) {
    if (settling) return;
    setSettling(true);
    try {
      await api.post("/api/people/settle", {
        name: person.name,
        amount: amountMajor,
      });
      if (amountMajor == null || Math.round(amountMajor * 100) >= absNet)
        toast(`Settled up with ${person.name}`);
      else
        toast(`Recorded ${inr(Math.round(amountMajor * 100))} ${net > 0 ? "from" : "to"} ${person.name}`);
      onChanged();
    } catch (e) { toast(errMsg(e, "Couldn't settle"), "err"); }
    finally { setSettling(false); }
  }

  async function remove(id: string) {
    setDeleting(id);
    try {
      await api.del(`/api/shared-expenses/${id}`);
      toast("Entry removed");
      onChanged();
    } catch (e) { toast(errMsg(e, "Couldn't delete"), "err"); }
    finally { setDeleting(null); }
  }

  const status =
    net > 0 ? { text: `owes you ${inr(net)}`, cls: "text-up" }
    : net < 0 ? { text: `you owe ${inr(absNet)}`, cls: "text-down" }
    : { text: "settled up", cls: "text-muted" };

  return (
    <Section
      delay={Math.min(index, 6) * 0.04}
      defaultOpen={false}
      storageKey={`person:${person.name}`}
      icon={
        <span className={clsx("pop-tile grid h-9 w-9 shrink-0 place-items-center rounded-full text-[15px] font-semibold uppercase",
          net === 0 ? "bg-ink/[0.05] text-muted" : avatarPop(person.name))}>
          {person.name.trim().charAt(0) || "?"}
        </span>
      }
      title={person.name}
      subtitle={status.text}
      badge={
        <span className="flex items-center gap-1.5">
          {person.reminder && (
            <span className="chip hidden border border-border text-muted sm:inline-flex">
              <Bell size={11} /> {person.reminder}
            </span>
          )}
          {person.open_count > 0 && (
            <span className="chip bg-ink/[0.06] text-muted">{person.open_count} open</span>
          )}
        </span>
      }
      action={
        net !== 0 ? (
          <button type="button" onClick={() => settle()} disabled={settling}
            className="btn-outline !px-3 !py-1.5 text-xs">
            <Check size={13} /> {settling ? "…" : "Settle"}
          </button>
        ) : undefined
      }
    >
      {/* net line for mobile (subtitle is truncated in header) */}
      <div className={clsx("tnum mb-3 text-[22px] font-semibold", status.cls)}>
        {net > 0 ? "+" : net < 0 ? "−" : ""}{inr(absNet)}
        <span className="ml-2 text-xs font-normal text-muted">
          {net > 0 ? "they owe you" : net < 0 ? "you owe them" : "all square"}
        </span>
      </div>

      {/* history */}
      {person.entries.length === 0 ? (
        <p className="py-3 text-sm text-muted">No history yet.</p>
      ) : (
        <ul className="divide-y divide-dashed divide-border">
          {person.entries.map((en) => {
            const positive = en.direction === "owed_to_me";
            return (
              <li key={en.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className={clsx("truncate text-[14px] font-medium", en.settled && "text-muted")}>
                    {en.title || (positive ? `${person.name} owes you` : `You owe ${person.name}`)}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                    <span>{fdate(en.occurred_on)}</span>
                    {en.settled && (
                      <span className="chip !py-0 bg-up/10 text-up">
                        settled{en.settled_at ? ` · ${fdate(en.settled_at.slice(0, 10))}` : ""}
                      </span>
                    )}
                    {en.has_transaction && (
                      <span className="chip !py-0 border border-border">txn</span>
                    )}
                    {en.reminder && (
                      <span className="chip !py-0 border border-border"><Bell size={10} /> {en.reminder}</span>
                    )}
                  </div>
                </div>
                <span className={clsx("tnum shrink-0 text-[15px] font-medium",
                  en.settled ? "text-muted line-through" : positive ? "text-up" : "text-down")}>
                  {positive ? "+" : "−"}{inr(en.share_minor)}
                </span>
                <ConfirmButton label="" confirmLabel="Delete" size="sm"
                  busy={deleting === en.id} onConfirm={() => remove(en.id)} />
              </li>
            );
          })}
        </ul>
      )}

      {/* record payment */}
      {net !== 0 && (
        <div className="mt-4 rounded-xl border border-dashed border-border bg-surface p-3">
          <div className="label mb-2">Record payment</div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">₹</span>
              <input className="input tnum !pl-7" type="number" inputMode="decimal" min="0" step="0.01"
                value={payAmount} onChange={(e) => setPayAmount(e.target.value)}
                aria-label="Payment amount"
                onKeyDown={(e) => { if (e.key === "Enter" && payNum > 0) settle(isFull ? undefined : payNum); }} />
            </div>
            <button type="button" className="btn-primary sm:shrink-0"
              disabled={settling || payNum <= 0}
              onClick={() => settle(isFull ? undefined : payNum)}>
              <Check size={14} />
              {settling ? "Saving…" : isFull ? `Settle ${inr(absNet)}` : "Settle amount"}
            </button>
          </div>
          <p className="mt-1.5 text-xs text-muted">
            {isFull
              ? `Clears everything open with ${person.name}.`
              : payNum > 0
                ? `Leaves ${inr(Math.max(absNet - payMinor, 0))} outstanding.`
                : "Enter how much changed hands."}
          </p>
        </div>
      )}
    </Section>
  );
}

/* ---------- Page ---------- */
export default function PeoplePage() {
  const { toast } = useToast();
  const [data, setData] = useState<PeopleResp | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [showAdd, setShowAdd] = useState(false);

  const load = useCallback(() => {
    api.get<PeopleResp>("/api/people")
      .then(setData)
      .catch((e) => toast(errMsg(e, "Couldn't load people"), "err"))
      .finally(() => setLoaded(true));
  }, [toast]);

  useEffect(() => {
    load();
    api.get<Account[]>("/api/accounts").then(setAccounts)
      .catch((e) => toast(errMsg(e, "Couldn't load accounts"), "err"));
  }, [load, toast]);

  useEffect(() => {
    const h = () => load();
    window.addEventListener("wallet:refresh", h);
    return () => window.removeEventListener("wallet:refresh", h);
  }, [load]);

  const people = data?.people || [];
  const names = useMemo(() => people.map((p) => p.name), [people]);
  const empty = loaded && people.length === 0;

  function onAdded() {
    setShowAdd(false);
    load();
    window.dispatchEvent(new Event("wallet:refresh"));
  }

  return (
    <div className="space-y-5">
      {/* header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="h-title flex items-center gap-2">
            <Doodle name="people" size={20} className="text-accent" /> People
          </h1>
          <p className="mt-0.5 text-sm text-muted">Who owes whom — one ledger per person.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setShowAdd((v) => !v)}
          aria-expanded={showAdd}>
          {showAdd ? <X size={15} /> : <Plus size={15} />} {showAdd ? "Close" : "Add IOU"}
        </button>
      </div>

      {/* hero totals */}
      <div className="grid grid-cols-2 gap-3">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card p-4">
          <div className="label">Owed to you</div>
          <div className="tnum stat-hero mt-1 text-[24px] font-semibold text-up">
            {inr(data?.owed_to_you_minor ?? 0)}
          </div>
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }} className="card p-4">
          <div className="label">You owe</div>
          <div className="tnum stat-hero mt-1 text-[24px] font-semibold text-down">
            {inr(data?.you_owe_minor ?? 0)}
          </div>
        </motion.div>
      </div>

      {/* add form */}
      <AnimatePresence initial={false}>
        {showAdd && (
          <motion.section key="add" initial={{ opacity: 0, y: -6, height: 0 }}
            animate={{ opacity: 1, y: 0, height: "auto" }} exit={{ opacity: 0, y: -6, height: 0 }}
            transition={{ duration: 0.2 }} className="overflow-hidden">
            <div className="card border-accent/40 p-5">
              <h2 className="h-section mb-3 flex items-center gap-2">
                <Doodle name="coin" size={16} className="text-accent" /> Add an IOU
              </h2>
              <AddEntryForm names={names} accounts={accounts}
                onDone={onAdded} onCancel={() => setShowAdd(false)} />
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* list */}
      {!loaded ? (
        <div className="card p-5"><Skeleton rows={4} /></div>
      ) : empty ? (
        <div className="card p-5">
          <Empty
            icon={<Doodle name="people" size={44} className="text-accent/70" />}
            title="No IOUs yet"
            hint="Say 'Rahul owes me 500' to the assistant or add one here"
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <button type="button" className="btn-primary" onClick={() => setShowAdd(true)}>
                  <Plus size={15} /> Add an IOU
                </button>
                <Link href="/chat" className="btn-outline">Open chat</Link>
              </div>
            }
          />
        </div>
      ) : (
        <div className="space-y-3">
          <div className="label flex items-center gap-1.5 px-1">
            <Users size={12} /> {people.length} {people.length === 1 ? "person" : "people"}
          </div>
          {people.map((p, i) => (
            <PersonCard key={p.name} person={p} index={i} onChanged={load} />
          ))}
        </div>
      )}

      {/* split a bill */}
      <Section
        icon={<SplitIcon size={17} className="text-accent" />}
        title="Split a bill"
        subtitle="Divide a total between friends — each gets an IOU"
        defaultOpen={false}
        storageKey="people:split"
        delay={0.1}
      >
        <SplitBillForm accounts={accounts} onDone={() => { load(); window.dispatchEvent(new Event("wallet:refresh")); }} />
      </Section>
    </div>
  );
}
