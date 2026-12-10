"use client";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import { inr, fdate } from "@/lib/format";
import { Plus, X, Pencil, CalendarDays, PiggyBank, Trophy, Flag } from "lucide-react";
import { Doodle } from "@/components/Doodles";
import { Section, ConfirmButton, useToast, Empty, Skeleton, errMsg } from "@/components/ui";

interface Goal {
  id: string; name: string; target_minor: number; current_minor: number;
  currency: string; deadline: string | null; status: string;
  required_monthly_minor: number | null; on_track: boolean | null; note: string;
}
interface FormState { name: string; target: string; deadline: string; note: string; }
const blankForm = (): FormState => ({ name: "", target: "", deadline: "", note: "" });

const isDone = (g: Goal) =>
  g.status === "completed" || (g.target_minor > 0 && g.current_minor >= g.target_minor);

function daysLeft(iso: string) {
  const d = new Date(iso + "T00:00:00");
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / 86400000);
}

function Ring({ pct }: { pct: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const p = Math.min(100, Math.max(0, pct));
  const done = p >= 100;
  return (
    <div className="relative grid h-16 w-16 shrink-0 place-items-center">
      <svg viewBox="0 0 64 64" className="absolute h-16 w-16 -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="stroke-ink/10" />
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6"
          strokeLinecap="round" strokeDasharray={c}
          strokeDashoffset={c * (1 - p / 100)}
          className={`transition-all duration-700 ${done ? "stroke-up" : "stroke-accent"}`} />
      </svg>
      <span className="tnum text-[12px] font-semibold">{Math.round(p)}%</span>
    </div>
  );
}

/* ---------- goal card ---------- */
function GoalCard({ g, i, busy, onContribute, onEdit, onRemove }: {
  g: Goal; i: number; busy: boolean;
  onContribute: (g: Goal, amount: number) => Promise<boolean>;
  onEdit: (g: Goal) => void;
  onRemove: (g: Goal) => void;
}) {
  const [amt, setAmt] = useState("");
  const [adding, setAdding] = useState(false);
  const pct = g.target_minor > 0 ? (g.current_minor / g.target_minor) * 100 : 0;
  const done = isDone(g);
  const toGo = Math.max(0, g.target_minor - g.current_minor);
  const dl = g.deadline ? daysLeft(g.deadline) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = parseFloat(amt);
    if (!v || v <= 0) return;
    setAdding(true);
    const ok = await onContribute(g, v);
    setAdding(false);
    if (ok) setAmt("");
  }

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
      transition={{ delay: i * 0.05 }}
      className="rounded-2xl border border-border p-4">
      <div className="flex items-start gap-4">
        <Ring pct={pct} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h2 className="truncate text-[15px] font-semibold">{g.name}</h2>
            <div className="flex shrink-0 items-center gap-1">
              {done && <span className="chip bg-up/10 text-up"><Trophy size={11} /> Done</span>}
              <button className="btn-ghost !px-2 !py-1 text-xs" disabled={busy}
                onClick={() => onEdit(g)} aria-label={`Edit ${g.name}`}>
                <Pencil size={13} />
              </button>
              <ConfirmButton size="sm" busy={busy} label="" confirmLabel="Delete"
                onConfirm={() => onRemove(g)} />
            </div>
          </div>
          <div className="mt-1 text-sm text-muted">
            <span className="tnum font-medium text-ink">{inr(g.current_minor)}</span>
            {" of "}
            <span className="tnum">{inr(g.target_minor)}</span>
            {!done && <span className="tnum"> · {inr(toGo)} to go</span>}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {g.deadline && (
              <span className={`chip border border-border ${dl != null && dl < 0 && !done ? "text-down" : "text-muted"}`}>
                <CalendarDays size={12} /> {fdate(g.deadline)}
                {dl != null && !done && (
                  <span className="opacity-80">
                    {dl > 0 ? ` · ${dl}d left` : dl === 0 ? " · due today" : ` · ${-dl}d overdue`}
                  </span>
                )}
              </span>
            )}
            {!done && g.required_monthly_minor != null && g.required_monthly_minor > 0 && (
              <span className={`chip ${g.on_track === false ? "bg-down/10 text-down" : "bg-accent/15 text-accent"}`}>
                {inr(g.required_monthly_minor)}/mo
              </span>
            )}
          </div>
          {g.note && <p className="mt-2 truncate text-xs text-muted">{g.note}</p>}
        </div>
      </div>

      {!done && (
        <form onSubmit={submit} className="mt-4 flex items-center gap-2">
          <input className="input flex-1 !py-2 text-sm" type="number" min="0.01" step="any"
            inputMode="decimal" placeholder="Add amount (₹)" value={amt}
            onChange={(e) => setAmt(e.target.value)} disabled={busy || adding} />
          <button className="btn-outline !py-2 text-[13px]"
            disabled={busy || adding || !amt || parseFloat(amt) <= 0}>
            <PiggyBank size={14} /> {adding ? "Adding…" : "Add"}
          </button>
        </form>
      )}
    </motion.div>
  );
}

/* ---------- page ---------- */
export default function GoalsPage() {
  const { toast } = useToast();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [form, setForm] = useState<FormState>(blankForm());
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  async function load() {
    try { setGoals(await api.get<Goal[]>("/api/goals")); }
    catch (e) { toast(errMsg(e, "Couldn't load goals"), "err"); }
  }
  useEffect(() => {
    load().finally(() => setLoaded(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openCreate() { setEditing(null); setForm(blankForm()); setShowForm(true); }
  function openEdit(g: Goal) {
    setEditing(g);
    setForm({
      name: g.name, target: String(g.target_minor / 100),
      deadline: g.deadline || "", note: g.note || "",
    });
    setShowForm(true);
  }
  function closeForm() { setShowForm(false); setEditing(null); setForm(blankForm()); }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const target = parseFloat(form.target);
    if (!form.name.trim()) { toast("Give your goal a name", "err"); return; }
    if (!target || target <= 0) { toast("Target must be greater than 0", "err"); return; }
    setBusy(true);
    try {
      const body = {
        name: form.name.trim(), target,
        deadline: form.deadline || null, note: form.note.trim(),
      };
      if (editing) {
        await api.patch(`/api/goals/${editing.id}`, body);
        toast(`Updated ${body.name}`);
      } else {
        await api.post("/api/goals", body);
        toast(`Created ${body.name}`);
      }
      closeForm();
      await load();
    } catch (e) {
      toast(errMsg(e, editing ? "Couldn't update goal" : "Couldn't create goal"), "err");
    } finally { setBusy(false); }
  }

  async function contribute(g: Goal, amount: number): Promise<boolean> {
    if (!amount || amount <= 0) { toast("Amount must be greater than 0", "err"); return false; }
    setBusyId(g.id);
    try {
      await api.post(`/api/goals/${g.id}/contribute`, { amount });
      toast(`Added ${inr(Math.round(amount * 100))} to ${g.name}`);
      await load();
      return true;
    } catch (e) {
      toast(errMsg(e, "Couldn't add contribution"), "err");
      return false;
    } finally { setBusyId(null); }
  }

  async function remove(g: Goal) {
    setBusyId(g.id);
    try {
      await api.del(`/api/goals/${g.id}`);
      toast(`Deleted ${g.name}`);
      if (editing?.id === g.id) closeForm();
      await load();
    } catch (e) {
      toast(errMsg(e, "Couldn't delete goal"), "err");
    } finally { setBusyId(null); }
  }

  const inProgress = goals.filter((g) => !isDone(g));
  const completed = goals.filter(isDone);
  const savedTotal = goals.reduce((a, g) => a + g.current_minor, 0);

  const cardProps = (g: Goal, i: number) => ({
    g, i, busy: busyId === g.id, onContribute: contribute, onEdit: openEdit, onRemove: remove,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h-title flex items-center gap-2">
            <Doodle name="gem" size={20} className="text-accent" /> Goals
          </h1>
          <p className="mt-0.5 text-sm text-muted">Save toward what matters.</p>
        </div>
        <button className="btn-primary" onClick={() => (showForm ? closeForm() : openCreate())}>
          {showForm ? <X size={16} /> : <Plus size={16} />}
          {showForm ? "Close" : "New goal"}
        </button>
      </div>

      {showForm && (
        <motion.form onSubmit={save}
          initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
          className="card space-y-3 p-5">
          <div className="flex items-center justify-between">
            <div className="label">{editing ? `Edit ${editing.name}` : "New goal"}</div>
            <button type="button" className="btn-ghost !p-1.5" onClick={closeForm} aria-label="Close">
              <X size={14} />
            </button>
          </div>
          <input className="input" placeholder="Goal name — e.g. Japan trip"
            value={form.name} onChange={(e) => set("name", e.target.value)} required />
          <div className="grid grid-cols-2 gap-3">
            <input className="input" placeholder="Target amount (₹)" type="number"
              min="1" step="any" inputMode="decimal" required
              value={form.target} onChange={(e) => set("target", e.target.value)} />
            <input className="input" type="date" value={form.deadline}
              onChange={(e) => set("deadline", e.target.value)} />
          </div>
          <input className="input" placeholder="Note (optional)"
            value={form.note} onChange={(e) => set("note", e.target.value)} />
          <div className="flex gap-2">
            <button className="btn-primary flex-1" disabled={busy}>
              {busy ? "Saving…" : editing ? "Save changes" : "Create goal"}
            </button>
            <button type="button" className="btn-outline" onClick={closeForm}>Cancel</button>
          </div>
        </motion.form>
      )}

      {!loaded ? (
        <div className="card p-5"><Skeleton rows={3} /></div>
      ) : goals.length === 0 ? (
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card">
          <Empty icon={<Doodle name="piggy" size={30} />}
            title="Give your money a destination."
            hint="A goal turns saving from a habit into a plan."
            action={
              <button className="btn-primary" onClick={openCreate}>
                <Plus size={16} /> Add goal
              </button>
            } />
        </motion.section>
      ) : (
        <>
          <Section icon={<Flag size={16} className="text-accent" />}
            title="In progress" subtitle={`${inr(savedTotal)} saved across all goals`}
            badge={<span className="chip bg-accent/15 text-accent">{inProgress.length}</span>}
            storageKey="goals-active">
            {inProgress.length === 0 ? (
              <Empty icon={<Doodle name="sparkle" size={28} />}
                title="Everything's done!"
                hint="Every goal is fully funded. Start a new one?"
                action={<button className="btn-outline" onClick={openCreate}><Plus size={14} /> New goal</button>} />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {inProgress.map((g, i) => <GoalCard key={g.id} {...cardProps(g, i)} />)}
              </div>
            )}
          </Section>

          {completed.length > 0 && (
            <Section icon={<Trophy size={16} className="text-up" />}
              title="Completed" subtitle="Goals you've fully funded"
              badge={<span className="chip bg-up/10 text-up">{completed.length}</span>}
              storageKey="goals-done" defaultOpen={false} delay={0.05}>
              <div className="grid gap-3 sm:grid-cols-2">
                {completed.map((g, i) => <GoalCard key={g.id} {...cardProps(g, i)} />)}
              </div>
            </Section>
          )}
        </>
      )}
    </div>
  );
}
