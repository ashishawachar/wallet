"use client";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import { inr } from "@/lib/format";
import { Plus, X, Pencil, CalendarRange } from "lucide-react";
import { Doodle } from "@/components/Doodles";
import { Section, ConfirmButton, useToast, Empty, Skeleton, errMsg } from "@/components/ui";

interface Budget {
  id: string; name: string; category_id: string | null; category_name: string | null;
  period: string; amount_minor: number; used_minor: number; remaining_minor: number;
  pct_used: number;
}
interface Category {
  id: string; name: string; kind: string; icon: string; color: string;
}
type Period = "monthly" | "weekly";

/** under 80% → accent, 80–100% → accent + warning label, >100% → down */
function tone(pct: number): { bar: string; text: string; warn: string | null } {
  if (pct > 100) return { bar: "bg-down", text: "text-down", warn: "Over budget" };
  if (pct >= 80) return { bar: "bg-accent", text: "text-accent", warn: "Almost there" };
  return { bar: "bg-accent", text: "text-muted", warn: null };
}

const PERIOD_TITLE: Record<string, string> = { monthly: "This month", weekly: "This week" };

interface FormState { name: string; category_id: string; amount: string; period: Period; }
const blankForm = (category_id = ""): FormState =>
  ({ name: "", category_id, amount: "", period: "monthly" });

export default function BudgetsPage() {
  const { toast } = useToast();
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [cats, setCats] = useState<Category[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const [form, setForm] = useState<FormState>(blankForm());
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  async function load() {
    try { setBudgets(await api.get<Budget[]>("/api/budgets")); }
    catch (e) { toast(errMsg(e, "Couldn't load budgets"), "err"); }
  }
  useEffect(() => {
    load().finally(() => setLoaded(true));
    api.get<Category[]>("/api/categories")
      .then((cs) => {
        setCats(cs);
        const first = cs.find((c) => c.kind === "expense") || cs[0];
        if (first) setForm((f) => (f.category_id ? f : { ...f, category_id: first.id }));
      })
      .catch((e) => toast(errMsg(e, "Couldn't load categories"), "err"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const expenseCats = cats.filter((c) => c.kind === "expense");
  const options = expenseCats.length ? expenseCats : cats;
  const defaultCat = () => (options[0]?.id ?? "");

  function openCreate() {
    setEditing(null);
    setForm(blankForm(defaultCat()));
    setShowForm(true);
  }
  function openEdit(b: Budget) {
    setEditing(b);
    setForm({
      name: b.name || "",
      category_id: b.category_id || cats.find((c) => c.name === b.category_name)?.id || defaultCat(),
      amount: String(b.amount_minor / 100),
      period: (b.period === "weekly" ? "weekly" : "monthly"),
    });
    setShowForm(true);
  }
  function closeForm() { setShowForm(false); setEditing(null); setForm(blankForm(defaultCat())); }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const amount = parseFloat(form.amount);
    if (!amount || amount <= 0) { toast("Amount must be greater than 0", "err"); return; }
    setBusy(true);
    const label = form.name.trim() || options.find((c) => c.id === form.category_id)?.name || "budget";
    try {
      if (editing) {
        await api.patch(`/api/budgets/${editing.id}`, {
          name: form.name.trim(), category_id: form.category_id || null,
          period: form.period, amount,
        });
        toast(`Updated ${label}`);
      } else {
        await api.post("/api/budgets", {
          name: form.name.trim(), category_id: form.category_id || null,
          period: form.period, amount,
        });
        toast(`Created ${label}`);
      }
      closeForm();
      await load();
    } catch (e) {
      toast(errMsg(e, editing ? "Couldn't update budget" : "Couldn't create budget"), "err");
    } finally { setBusy(false); }
  }

  async function remove(b: Budget) {
    const label = b.name || b.category_name || "budget";
    setBusyId(b.id);
    try {
      await api.del(`/api/budgets/${b.id}`);
      toast(`Deleted ${label}`);
      if (editing?.id === b.id) closeForm();
      await load();
    } catch (e) {
      toast(errMsg(e, "Couldn't delete budget"), "err");
    } finally { setBusyId(null); }
  }

  const periods = (["monthly", "weekly"] as Period[])
    .map((p) => ({ p, items: budgets.filter((b) => b.period === p) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h-title flex items-center gap-2">
            <Doodle name="chart" size={20} className="text-accent" /> Budgets
          </h1>
          <p className="mt-0.5 text-sm text-muted">Spending limits that keep you honest.</p>
        </div>
        <button className="btn-primary" onClick={() => (showForm ? closeForm() : openCreate())}>
          {showForm ? <X size={16} /> : <Plus size={16} />}
          {showForm ? "Close" : "New budget"}
        </button>
      </div>

      {showForm && (
        <motion.form onSubmit={save}
          initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
          className="card space-y-3 p-5">
          <div className="flex items-center justify-between">
            <div className="label">
              {editing ? `Edit ${editing.name || editing.category_name || "budget"}` : "New budget"}
            </div>
            <button type="button" className="btn-ghost !p-1.5" onClick={closeForm} aria-label="Close">
              <X size={14} />
            </button>
          </div>
          <input className="input" placeholder="Name (optional) — e.g. Eating out"
            value={form.name} onChange={(e) => set("name", e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <select className="input" value={form.category_id}
              onChange={(e) => set("category_id", e.target.value)}>
              {options.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <input className="input" placeholder="Amount (₹)" type="number"
              min="1" step="any" inputMode="decimal" required
              value={form.amount} onChange={(e) => set("amount", e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(["monthly", "weekly"] as Period[]).map((p) => (
              <button key={p} type="button" onClick={() => set("period", p)}
                className={`btn ${form.period === p
                  ? "bg-accent text-white"
                  : "border border-border text-muted hover:bg-ink/5"}`}>
                {p === "monthly" ? "Monthly" : "Weekly"}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button className="btn-primary flex-1" disabled={busy}>
              {busy ? "Saving…" : editing ? "Save changes" : "Create budget"}
            </button>
            <button type="button" className="btn-outline" onClick={closeForm}>Cancel</button>
          </div>
        </motion.form>
      )}

      {!loaded ? (
        <div className="card p-5"><Skeleton rows={3} /></div>
      ) : budgets.length === 0 ? (
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card">
          <Empty icon={<Doodle name="chart" size={30} />}
            title="No budgets yet."
            hint="Set a limit for a category and we'll track it as you spend."
            action={
              <button className="btn-primary" onClick={openCreate}>
                <Plus size={16} /> Add budget
              </button>
            } />
        </motion.section>
      ) : (
        periods.map((g, gi) => (
          <Section key={g.p}
            icon={<CalendarRange size={16} className="text-accent" />}
            title={PERIOD_TITLE[g.p] || g.p}
            subtitle={`${g.items.length} ${g.p} budget${g.items.length === 1 ? "" : "s"}`}
            badge={
              <span className="chip border border-border text-muted tnum">
                {inr(g.items.reduce((a, b) => a + b.used_minor, 0))} / {inr(g.items.reduce((a, b) => a + b.amount_minor, 0))}
              </span>
            }
            storageKey={`budgets-${g.p}`} delay={gi * 0.05}>
            <div className="grid gap-3 sm:grid-cols-2">
              {g.items.map((b, i) => {
                const pct = Math.min(100, Math.max(0, b.pct_used));
                const t = tone(b.pct_used);
                const rowBusy = busyId === b.id;
                return (
                  <motion.div key={b.id}
                    initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.05 }}
                    className="rounded-2xl border border-border p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="truncate text-[15px] font-semibold">
                          {b.name || b.category_name || "Budget"}
                        </h2>
                        {b.name && b.category_name && (
                          <div className="text-xs text-muted">{b.category_name}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        {t.warn && (
                          <span className={`chip ${t.text} ${b.pct_used > 100 ? "bg-down/10" : "bg-accent/15"}`}>
                            {t.warn}
                          </span>
                        )}
                        <button className="btn-ghost !px-2 !py-1 text-xs" disabled={rowBusy}
                          onClick={() => openEdit(b)} aria-label="Edit budget">
                          <Pencil size={13} />
                        </button>
                        <ConfirmButton size="sm" busy={rowBusy} label="" confirmLabel="Delete"
                          onConfirm={() => remove(b)} />
                      </div>
                    </div>

                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink/[0.07] dark:bg-white/10">
                      <motion.div
                        initial={{ width: 0 }} animate={{ width: `${pct}%` }}
                        transition={{ duration: 0.6, ease: "easeOut", delay: i * 0.05 }}
                        className={`h-full rounded-full ${t.bar}`} />
                    </div>

                    <div className="mt-3 flex items-end justify-between text-sm">
                      <span className="text-muted">
                        <span className="tnum font-medium text-ink">{inr(b.used_minor)}</span>
                        {" of "}
                        <span className="tnum">{inr(b.amount_minor)}</span>
                      </span>
                      <span className={`tnum text-[13px] font-medium ${t.text}`}>
                        {b.pct_used > 100
                          ? `${inr(b.used_minor - b.amount_minor)} over`
                          : `${inr(b.remaining_minor)} left`}
                        <span className="ml-1 text-xs opacity-70">· {Math.round(b.pct_used)}%</span>
                      </span>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </Section>
        ))
      )}
    </div>
  );
}
