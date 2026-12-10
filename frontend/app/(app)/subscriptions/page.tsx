"use client";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import { inr, fdate } from "@/lib/format";
import {
  Repeat, Radar, Pause, Play, Plus, X, Pencil, Sparkles, ArrowDownLeft, ArrowUpRight,
} from "lucide-react";
import { Doodle } from "@/components/Doodles";
import { Section, ConfirmButton, useToast, Empty, Skeleton, errMsg } from "@/components/ui";

/* ---------- types ---------- */
type Kind = "expense" | "income";
type Frequency = "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly";

interface Rule {
  id: string; kind: Kind; amount_minor: number; currency: string;
  merchant: string; note: string; frequency: Frequency; interval: number;
  day_of_month: number | null; day_of_week: number | null;
  start_date: string; end_date: string | null;
  is_subscription: boolean; active: boolean; next_occurrence: string | null;
  category_id?: string | null; account_id?: string | null;
}
interface Category { id: string; name: string; kind: string; }
interface Account { id: string; name: string; type: string; balance_minor: number; }
interface Candidate { name: string; amount_minor: number; }

interface FormState {
  merchant: string; amount: string; kind: Kind; frequency: Frequency;
  day_of_month: string; start_date: string; end_date: string;
  category_id: string; account_id: string; is_subscription: boolean;
}

const FREQS: { value: Frequency; label: string }[] = [
  { value: "weekly", label: "Weekly" },
  { value: "biweekly", label: "Every 2 weeks" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "yearly", label: "Yearly" },
];
const FREQ_LABEL: Record<string, string> = {
  weekly: "weekly", biweekly: "every 2 weeks", monthly: "monthly",
  quarterly: "quarterly", yearly: "yearly",
};
/** how many times per year a rule fires */
const PER_YEAR: Record<string, number> = {
  weekly: 52, biweekly: 26, monthly: 12, quarterly: 4, yearly: 1,
};
const hasDayOfMonth = (f: Frequency) =>
  f === "monthly" || f === "quarterly" || f === "yearly";

const today = () => new Date().toLocaleDateString("en-CA");

const blankForm = (): FormState => ({
  merchant: "", amount: "", kind: "expense", frequency: "monthly",
  day_of_month: "", start_date: today(), end_date: "",
  category_id: "", account_id: "", is_subscription: false,
});

function yearlyMinor(r: Rule) {
  const perYear = (PER_YEAR[r.frequency] || 12) / Math.max(1, r.interval || 1);
  return r.amount_minor * perYear;
}

/* ---------- row / list ---------- */
interface RowActions {
  busyId: string | null;
  onToggle: (r: Rule) => void;
  onEdit: (r: Rule) => void;
  onRemove: (r: Rule) => void;
}

function Row({ r, i, busyId, onToggle, onEdit, onRemove }: { r: Rule; i: number } & RowActions) {
  const income = r.kind === "income";
  const busy = busyId === r.id;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      transition={{ delay: i * 0.03 }}
      className={`flex flex-wrap items-center gap-3 py-3 ${r.active ? "" : "opacity-55"}`}>
      <span className={`pop-tile grid h-10 w-10 shrink-0 place-items-center ${income ? "pop-2" : r.is_subscription ? "pop-accent" : "pop-1"}`}>
        {income ? <ArrowDownLeft size={17} /> : r.is_subscription ? <Repeat size={17} /> : <ArrowUpRight size={17} />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-[15px] font-semibold">{r.merchant || "Untitled"}</span>
          {!r.active && <span className="chip bg-accent/15 text-accent">Paused</span>}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <span className="chip border border-border capitalize text-muted">
            {FREQ_LABEL[r.frequency] || r.frequency}
            {r.interval > 1 ? ` ×${r.interval}` : ""}
          </span>
          {r.active && r.next_occurrence && <span>Next {fdate(r.next_occurrence)}</span>}
          {r.end_date && <span>· ends {fdate(r.end_date)}</span>}
        </div>
      </div>
      <span className={`tnum text-[15px] font-semibold ${income ? "text-up" : ""}`}>
        {income ? "+" : "−"}{inr(r.amount_minor)}
      </span>
      <div className="flex items-center gap-1">
        <button className="btn-ghost !px-2.5 !py-1 text-xs" disabled={busy}
          onClick={() => onToggle(r)} aria-label={r.active ? "Pause" : "Resume"}>
          {r.active ? <Pause size={13} /> : <Play size={13} />}
          {r.active ? "Pause" : "Resume"}
        </button>
        <button className="btn-ghost !px-2.5 !py-1 text-xs" disabled={busy}
          onClick={() => onEdit(r)} aria-label="Edit">
          <Pencil size={13} /> Edit
        </button>
        <ConfirmButton size="sm" busy={busy} label="" confirmLabel="Delete"
          onConfirm={() => onRemove(r)} />
      </div>
    </motion.div>
  );
}

function List({ items, emptyTitle, emptyHint, ...actions }: {
  items: Rule[]; emptyTitle: string; emptyHint: string;
} & RowActions) {
  if (items.length === 0)
    return <Empty icon={<Doodle name="bell" size={28} />} title={emptyTitle} hint={emptyHint} />;
  return (
    <div className="divide-y divide-border">
      {items.map((r, i) => <Row key={r.id} r={r} i={i} {...actions} />)}
    </div>
  );
}

/* ---------- page ---------- */
export default function RecurringPage() {
  const { toast } = useToast();
  const [rules, setRules] = useState<Rule[]>([]);
  const [cats, setCats] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // form
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Rule | null>(null);
  const [form, setForm] = useState<FormState>(blankForm());
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  async function load() {
    try {
      setRules(await api.get<Rule[]>("/api/recurring-rules"));
    } catch (e) {
      toast(errMsg(e, "Couldn't load recurring rules"), "err");
    }
  }
  useEffect(() => {
    load().finally(() => setLoaded(true));
    api.get<Category[]>("/api/categories").then(setCats)
      .catch((e) => toast(errMsg(e, "Couldn't load categories"), "err"));
    api.get<Account[]>("/api/accounts").then(setAccounts)
      .catch((e) => toast(errMsg(e, "Couldn't load accounts"), "err"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---- derived ---- */
  const subs = useMemo(() => rules.filter((r) => r.is_subscription), [rules]);
  const others = useMemo(() => rules.filter((r) => !r.is_subscription), [rules]);
  const active = useMemo(() => rules.filter((r) => r.active), [rules]);
  const yearlyCost = Math.round(active
    .filter((r) => r.kind === "expense")
    .reduce((a, r) => a + yearlyMinor(r), 0));
  const monthlyCost = Math.round(yearlyCost / 12);

  /* ---- form open helpers ---- */
  function openAdd(prefill?: Partial<FormState>) {
    setEditing(null);
    setForm({ ...blankForm(), ...prefill });
    setShowForm(true);
  }
  function openEdit(r: Rule) {
    setEditing(r);
    setForm({
      merchant: r.merchant, amount: String(r.amount_minor / 100), kind: r.kind,
      frequency: r.frequency, day_of_month: r.day_of_month ? String(r.day_of_month) : "",
      start_date: r.start_date, end_date: r.end_date || "",
      category_id: r.category_id || "", account_id: r.account_id || "",
      is_subscription: r.is_subscription,
    });
    setShowForm(true);
  }
  function closeForm() { setShowForm(false); setEditing(null); setForm(blankForm()); }

  /* ---- mutations ---- */
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const amount = parseFloat(form.amount);
    if (!form.merchant.trim()) { toast("Give it a name", "err"); return; }
    if (!amount || amount <= 0) { toast("Amount must be greater than 0", "err"); return; }
    const dom = hasDayOfMonth(form.frequency) && form.day_of_month
      ? Math.min(31, Math.max(1, parseInt(form.day_of_month, 10))) : null;
    setSaving(true);
    try {
      if (editing) {
        await api.patch(`/api/recurring-rules/${editing.id}`, {
          amount, merchant: form.merchant.trim(), kind: form.kind,
          frequency: form.frequency, interval: 1, day_of_month: dom,
          start_date: form.start_date || null, end_date: form.end_date || null,
          account_id: form.account_id || null, category_id: form.category_id || null,
          is_subscription: form.is_subscription,
        });
        toast(`Updated ${form.merchant.trim()}`);
      } else {
        await api.post("/api/recurring-rules", {
          kind: form.kind, amount, merchant: form.merchant.trim(),
          account_id: form.account_id || null, category_id: form.category_id || null,
          frequency: form.frequency, interval: 1, day_of_month: dom,
          start_date: form.start_date || null, end_date: form.end_date || null,
          is_subscription: form.is_subscription,
        });
        toast(`Added ${form.merchant.trim()}`);
        setCandidates((cs) => cs ? cs.filter((c) => c.name !== form.merchant.trim()) : cs);
      }
      closeForm();
      await load();
    } catch (e) {
      toast(errMsg(e, editing ? "Couldn't update rule" : "Couldn't create rule"), "err");
    } finally { setSaving(false); }
  }

  async function toggleActive(r: Rule) {
    setBusyId(r.id);
    try {
      await api.patch(`/api/recurring-rules/${r.id}`, { active: !r.active });
      toast(r.active ? `Paused ${r.merchant}` : `Resumed ${r.merchant}`);
      await load();
    } catch (e) {
      toast(errMsg(e, "Couldn't update rule"), "err");
    } finally { setBusyId(null); }
  }

  async function remove(r: Rule) {
    setBusyId(r.id);
    try {
      await api.del(`/api/recurring-rules/${r.id}`);
      toast(`Deleted ${r.merchant}`);
      if (editing?.id === r.id) closeForm();
      await load();
    } catch (e) {
      toast(errMsg(e, "Couldn't delete rule"), "err");
    } finally { setBusyId(null); }
  }

  async function detect() {
    setDetecting(true);
    try {
      const r = await api.post<{ candidates: Candidate[] }>("/api/subscriptions/detect");
      const known = new Set(rules.map((x) => x.merchant.toLowerCase()));
      const fresh = (r.candidates || []).filter((c) => !known.has(c.name.toLowerCase()));
      setCandidates(fresh);
      toast(fresh.length
        ? `Found ${fresh.length} candidate${fresh.length === 1 ? "" : "s"}`
        : "No new recurring charges found");
      await load();
    } catch (e) {
      toast(errMsg(e, "Couldn't detect subscriptions"), "err");
    } finally { setDetecting(false); }
  }

  /* ---- render helpers ---- */
  const expenseCats = cats.filter((c) => c.kind === form.kind || c.kind === "both");
  const catOptions = expenseCats.length ? expenseCats : cats;

  const rowProps = { busyId, onToggle: toggleActive, onEdit: openEdit, onRemove: remove };

  return (
    <div className="space-y-6">
      {/* header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h-title flex items-center gap-2">
            <Doodle name="bell" size={20} className="text-accent" /> Recurring &amp; subscriptions
          </h1>
          <p className="mt-0.5 text-sm text-muted">Bills, subscriptions and income that repeat.</p>
        </div>
        <div className="flex items-center gap-2">
          <button className="btn-outline" onClick={detect} disabled={detecting}>
            <Radar size={16} /> {detecting ? "Scanning…" : "Detect"}
          </button>
          <button className="btn-primary" onClick={() => (showForm ? closeForm() : openAdd())}>
            {showForm ? <X size={16} /> : <Plus size={16} />}
            {showForm ? "Close" : "Add recurring"}
          </button>
        </div>
      </div>

      {/* stat strip */}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
        className="grid grid-cols-3 gap-3">
        <div className="card p-4">
          <div className="label">Monthly cost</div>
          <div className="tnum stat-hero mt-1 !text-[22px] sm:!text-[26px]">{inr(monthlyCost)}</div>
        </div>
        <div className="card p-4">
          <div className="label">Yearly cost</div>
          <div className="tnum stat-hero mt-1 !text-[22px] text-muted sm:!text-[26px]">{inr(yearlyCost)}</div>
        </div>
        <div className="card p-4">
          <div className="label">Active</div>
          <div className="tnum stat-hero mt-1 !text-[22px] text-accent sm:!text-[26px]">{active.length}</div>
        </div>
      </motion.div>

      {/* add / edit form */}
      {showForm && (
        <motion.form onSubmit={save}
          initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
          className="card space-y-3 p-5">
          <div className="flex items-center justify-between">
            <div className="label">{editing ? `Edit ${editing.merchant}` : "New recurring item"}</div>
            <button type="button" className="btn-ghost !p-1.5" onClick={closeForm} aria-label="Close">
              <X size={14} />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(["expense", "income"] as Kind[]).map((k) => (
              <button key={k} type="button" onClick={() => set("kind", k)}
                className={`btn ${form.kind === k
                  ? "bg-accent text-white"
                  : "border border-border text-muted hover:bg-ink/5"}`}>
                {k === "expense" ? "Expense" : "Income"}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <input className="input" placeholder="Name / merchant — e.g. Netflix" required
              value={form.merchant} onChange={(e) => set("merchant", e.target.value)} />
            <input className="input" placeholder="Amount (₹)" type="number" min="0.01" step="any"
              inputMode="decimal" required
              value={form.amount} onChange={(e) => set("amount", e.target.value)} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <select className="input" value={form.frequency}
              onChange={(e) => set("frequency", e.target.value as Frequency)}>
              {FREQS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
            {hasDayOfMonth(form.frequency) ? (
              <input className="input" type="number" min="1" max="31" placeholder="Day of month (optional)"
                value={form.day_of_month} onChange={(e) => set("day_of_month", e.target.value)} />
            ) : (
              <div className="input flex items-center text-sm text-muted">Repeats from start date</div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="label mb-1">Start date</div>
              <input className="input" type="date" value={form.start_date}
                onChange={(e) => set("start_date", e.target.value)} />
            </div>
            <div>
              <div className="label mb-1">End date (optional)</div>
              <input className="input" type="date" value={form.end_date}
                onChange={(e) => set("end_date", e.target.value)} />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <select className="input" value={form.category_id}
              onChange={(e) => set("category_id", e.target.value)}>
              <option value="">Category (auto)</option>
              {catOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select className="input" value={form.account_id}
              onChange={(e) => set("account_id", e.target.value)}>
              <option value="">Account (default)</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-current text-accent"
              checked={form.is_subscription}
              onChange={(e) => set("is_subscription", e.target.checked)} />
            Subscription
            <span className="text-xs text-muted">— counts toward your subscription totals</span>
          </label>

          <div className="flex gap-2">
            <button className="btn-primary flex-1" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save changes" : "Add recurring"}
            </button>
            <button type="button" className="btn-outline" onClick={closeForm}>Cancel</button>
          </div>
        </motion.form>
      )}

      {/* detected candidates */}
      {candidates && (
        <Section icon={<Sparkles size={16} className="text-accent" />}
          title="Detected candidates"
          subtitle="Repeating charges found in your recent activity"
          badge={<span className="chip bg-accent/15 text-accent">{candidates.length}</span>}
          action={
            <button className="btn-ghost !p-1.5" onClick={() => setCandidates(null)} aria-label="Dismiss all">
              <X size={14} />
            </button>
          }>
          {candidates.length === 0 ? (
            <p className="text-sm text-muted">No new recurring charges found. Log a few more expenses and try again.</p>
          ) : (
            <div className="divide-y divide-border">
              {candidates.map((c) => (
                <div key={c.name} className="flex items-center gap-3 py-2.5">
                  <span className="pop-tile grid h-9 w-9 shrink-0 place-items-center pop-3">
                    <Sparkles size={15} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{c.name}</span>
                  <span className="tnum text-sm text-muted">{inr(c.amount_minor)}</span>
                  <button className="btn-outline !px-2.5 !py-1 text-xs"
                    onClick={() => openAdd({
                      merchant: c.name, amount: String(c.amount_minor / 100),
                      frequency: "monthly", is_subscription: true, kind: "expense",
                    })}>
                    <Plus size={13} /> Add as subscription
                  </button>
                  <button className="btn-ghost !p-1.5 text-muted" aria-label={`Dismiss ${c.name}`}
                    onClick={() => setCandidates((cs) => cs ? cs.filter((x) => x.name !== c.name) : cs)}>
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Section>
      )}

      {/* lists */}
      {!loaded ? (
        <div className="card p-5"><Skeleton rows={4} /></div>
      ) : rules.length === 0 ? (
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card">
          <Empty icon={<Doodle name="bell" size={30} />}
            title="Nothing recurring yet."
            hint="Add a bill or subscription, or run a detection scan — repeats show up here."
            action={
              <div className="flex gap-2">
                <button className="btn-primary" onClick={() => openAdd()}>
                  <Plus size={16} /> Add recurring
                </button>
                <button className="btn-outline" onClick={detect} disabled={detecting}>
                  <Radar size={16} /> Detect
                </button>
              </div>
            } />
        </motion.section>
      ) : (
        <>
          <Section icon={<Repeat size={16} className="text-accent" />}
            title="Subscriptions" subtitle="Streaming, software, memberships"
            badge={<span className="chip bg-accent/15 text-accent">{subs.length}</span>}
            storageKey="recurring-subs">
            <List items={subs} emptyTitle="No subscriptions" {...rowProps}
              emptyHint="Tick “Subscription” when adding a rule to see it here." />
          </Section>
          <Section icon={<Repeat size={16} className="text-muted" />}
            title="Other recurring" subtitle="Bills, rent, EMIs and repeating income"
            badge={<span className="chip border border-border text-muted">{others.length}</span>}
            storageKey="recurring-other" delay={0.05}>
            <List items={others} emptyTitle="No other recurring items" {...rowProps}
              emptyHint="Rent, salary, EMIs — anything on a schedule lives here." />
          </Section>
        </>
      )}

      <p className="text-xs text-muted">
        Pausing or deleting here only stops AI Wallet from scheduling it — cancel the real
        thing with the provider.
      </p>
    </div>
  );
}
