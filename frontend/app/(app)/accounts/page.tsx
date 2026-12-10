"use client";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { api, Account, CreditCardInfo, CreditCardsResp } from "@/lib/api";
import { inr } from "@/lib/format";
import {
  Archive, Banknote, CreditCard, HandCoins, Landmark, PiggyBank,
  Check, Pencil, Plus, TrendingUp, Wallet, X,
} from "lucide-react";
import { Doodle } from "@/components/Doodles";
import { Section, ConfirmButton, useToast, errMsg } from "@/components/ui";
import clsx from "clsx";

interface NetWorth {
  cash_minor: number;
  debt_minor: number;
  net_worth_minor: number;
  assets: { name: string; balance_minor: number }[];
  liabilities: { name: string; balance_minor: number }[];
}

const TYPES = ["savings", "checking", "cash", "credit_card", "loan", "investment", "other"];
const TYPE_ICON: Record<string, any> = {
  savings: PiggyBank, checking: Landmark, cash: Banknote,
  credit_card: CreditCard, loan: HandCoins, investment: TrendingUp, other: Wallet,
};

const PRESET_COLORS = [
  "#4f46e5", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444",
  "#ec4899", "#8b5cf6", "#14b8a6", "#f97316", "#64748b",
];
const DEFAULT_COLOR = PRESET_COLORS[0];

interface EditForm {
  name: string; institution: string; color: string; balance: string;
  creditLimit: string; statementDay: string; dueDay: string;
}

/** Sign of the adjustment tx the backend will record for a balance change. */
function adjustmentKind(type: string, deltaMinor: number): "income" | "expense" {
  const isDebt = type === "credit_card" || type === "loan";
  const up = deltaMinor > 0;
  return (up !== isDebt) ? "income" : "expense";
}

function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const current = value || DEFAULT_COLOR;
  const isCustom = !PRESET_COLORS.includes(current.toLowerCase());
  return (
    <div className="flex flex-wrap items-center gap-2">
      {PRESET_COLORS.map((c) => {
        const selected = current.toLowerCase() === c;
        return (
          <button key={c} type="button" onClick={() => onChange(c)}
            aria-label={`Colour ${c}`} aria-pressed={selected}
            className={clsx(
              "grid h-6 w-6 place-items-center rounded-full ring-offset-2 ring-offset-card transition",
              selected ? "ring-2 ring-accent" : "hover:scale-110",
            )}
            style={{ background: c }}>
            {selected && <Check size={13} strokeWidth={3} className="text-white" />}
          </button>
        );
      })}
      <label
        className={clsx(
          "relative grid h-6 w-6 cursor-pointer place-items-center overflow-hidden rounded-full border border-border ring-offset-2 ring-offset-card",
          isCustom && "ring-2 ring-accent",
        )}
        style={{ background: isCustom ? current : "conic-gradient(#ef4444,#f59e0b,#10b981,#0ea5e9,#8b5cf6,#ef4444)" }}
        title="Custom colour">
        {isCustom && <Check size={13} strokeWidth={3} className="text-white" />}
        <input type="color" value={current} aria-label="Custom colour"
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
      </label>
    </div>
  );
}

export default function AccountsPage() {
  const { toast } = useToast();
  const [nw, setNw] = useState<NetWorth | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [cards, setCards] = useState<CreditCardInfo[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState("");
  const [type, setType] = useState("savings");
  const [balance, setBalance] = useState("");
  const [institution, setInstitution] = useState("");
  const [color, setColor] = useState(DEFAULT_COLOR);
  const [creditLimit, setCreditLimit] = useState("");
  const [statementDay, setStatementDay] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [busy, setBusy] = useState(false);

  const [payId, setPayId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payFrom, setPayFrom] = useState("");
  const [payBusy, setPayBusy] = useState(false);

  const [editId, setEditId] = useState<string | null>(null);
  const [edit, setEdit] = useState<EditForm>({
    name: "", institution: "", color: DEFAULT_COLOR, balance: "",
    creditLimit: "", statementDay: "", dueDay: "",
  });
  const [editBusy, setEditBusy] = useState(false);
  const [rowBusy, setRowBusy] = useState<string | null>(null);

  async function load() {
    const [n, a, c] = await Promise.all([
      api.get<NetWorth>("/api/net-worth").catch(() => null),
      api.get<Account[]>("/api/accounts").catch(() => null),
      api.get<CreditCardsResp>("/api/credit-cards").catch(() => null),
    ]);
    if (n) setNw(n);
    if (a) setAccounts(a);
    if (c) setCards(c.cards);
    if (!n || !a || !c) toast("Couldn't load some data", "err");
  }

  useEffect(() => {
    load().finally(() => setLoaded(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cardFor = (a: Account): CreditCardInfo | undefined =>
    a.type !== "credit_card"
      ? undefined
      : cards.find((c) => c.id === a.id) ?? cards.find((c) => c.name === a.name);

  const nonCard = accounts.filter((a) => a.type !== "credit_card");
  const bankish = accounts.filter((a) => a.type !== "credit_card");
  const creditCards = accounts.filter((a) => a.type === "credit_card");

  async function refreshCards() {
    try {
      const c = await api.get<CreditCardsResp>("/api/credit-cards");
      setCards(c.cards);
    } catch (e) {
      toast(errMsg(e, "Couldn't refresh credit cards"), "err");
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const body: Record<string, any> = {
        name: name.trim(), type,
        balance: parseFloat(balance) || 0,
        institution: institution.trim(),
        color,
      };
      if (type === "credit_card") {
        if (creditLimit) body.credit_limit = parseFloat(creditLimit);
        if (statementDay) body.statement_day = parseInt(statementDay, 10);
        if (dueDay) body.due_day = parseInt(dueDay, 10);
      }
      const a = await api.post<Account>("/api/accounts", body);
      setAccounts((prev) => [...prev, a]);
      if (type === "credit_card") refreshCards();
      setShowForm(false);
      setName(""); setType("savings"); setBalance(""); setInstitution("");
      setColor(DEFAULT_COLOR); setCreditLimit(""); setStatementDay(""); setDueDay("");
      toast(`Added ${a.name}`);
    } catch (err) {
      toast(errMsg(err, "Couldn't add account"), "err");
    } finally { setBusy(false); }
  }

  function startEdit(a: Account) {
    const cc = cardFor(a);
    setPayId(null);
    setEditId(a.id);
    setEdit({
      name: a.name,
      institution: a.institution || "",
      color: a.color || DEFAULT_COLOR,
      balance: (a.balance_minor / 100).toFixed(2),
      creditLimit: cc && cc.limit_minor > 0 ? (cc.limit_minor / 100).toFixed(2) : "",
      statementDay: (a as any).statement_day != null ? String((a as any).statement_day) : "",
      dueDay: (a as any).due_day != null ? String((a as any).due_day) : "",
    });
  }

  /** Difference (minor units) between the edited balance and the stored one; 0 if unchanged/invalid. */
  function editBalanceDelta(a: Account): number {
    if (edit.balance.trim() === "") return 0;
    const v = parseFloat(edit.balance);
    if (!Number.isFinite(v)) return 0;
    return Math.round(v * 100) - a.balance_minor;
  }

  async function saveEdit(e: React.FormEvent, a: Account) {
    e.preventDefault();
    if (!edit.name.trim() || editBusy) return;
    setEditBusy(true);
    try {
      const body: Record<string, any> = {
        name: edit.name.trim(),
        institution: edit.institution.trim(),
        color: edit.color || DEFAULT_COLOR,
      };
      if (a.type === "credit_card") {
        body.credit_limit = edit.creditLimit ? parseFloat(edit.creditLimit) : null;
        body.statement_day = edit.statementDay ? parseInt(edit.statementDay, 10) : null;
        body.due_day = edit.dueDay ? parseInt(edit.dueDay, 10) : null;
      }
      const delta = editBalanceDelta(a);
      if (delta !== 0) body.balance = parseFloat(edit.balance);
      const updated = await api.patch<Account>(`/api/accounts/${a.id}`, body);
      setAccounts((prev) => prev.map((x) => x.id === a.id ? { ...x, ...updated } : x));
      if (a.type === "credit_card") refreshCards();
      setEditId(null);
      if (delta !== 0) {
        toast(`Balance updated · adjustment of ${inr(Math.abs(delta))} recorded`);
        // net worth changed too
        api.get<NetWorth>("/api/net-worth").then(setNw).catch(() => {});
      } else {
        toast("Account updated");
      }
    } catch (err) {
      toast(errMsg(err, "Couldn't update account"), "err");
    } finally { setEditBusy(false); }
  }

  async function archive(a: Account) {
    setRowBusy(a.id);
    try {
      await api.patch(`/api/accounts/${a.id}`, { archived: true });
      setAccounts((prev) => prev.filter((x) => x.id !== a.id));
      toast(`Archived ${a.name}`);
    } catch (err) {
      toast(errMsg(err, "Couldn't archive account"), "err");
    } finally { setRowBusy(null); }
  }

  async function remove(a: Account) {
    setRowBusy(a.id);
    try {
      await api.del(`/api/accounts/${a.id}`);
      setAccounts((prev) => prev.filter((x) => x.id !== a.id));
      toast(`Deleted ${a.name}`);
    } catch (err) {
      toast(errMsg(err, "Couldn't delete account"), "err");
    } finally { setRowBusy(null); }
  }

  async function payBill(e: React.FormEvent, cc: CreditCardInfo) {
    e.preventDefault();
    const amount = parseFloat(payAmount);
    if (payBusy || !payFrom || !(amount > 0)) return;
    setPayBusy(true);
    try {
      await api.post("/api/credit-cards/pay", {
        card_id: cc.id, amount, from_account_id: payFrom,
      });
      setPayId(null);
      toast(`Paid ${inr(Math.round(amount * 100))} towards ${cc.name}`);
      await load();
    } catch (err) {
      toast(errMsg(err, "Couldn't record the payment"), "err");
    } finally { setPayBusy(false); }
  }

  function renderAccount(a: Account, i: number) {
    const Icon = TYPE_ICON[a.type] || Landmark;
    const isDebt = a.type === "credit_card" || a.type === "loan";
    const cc = cardFor(a);
    const isEditing = editId === a.id;
    const accent = (isEditing ? edit.color : a.color) || "";
    const delta = isEditing ? editBalanceDelta(a) : 0;
    return (
      <motion.div key={a.id}
        initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
        transition={{ delay: i * 0.04 }}
        className="card relative overflow-hidden p-4 pl-5">
        <div className={clsx("absolute bottom-3 left-2 top-3 w-1 rounded-full", !accent && "bg-accent")}
          style={accent ? { background: accent } : undefined} aria-hidden />
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className={clsx("grid h-10 w-10 shrink-0 place-items-center rounded-xl",
              !accent && "bg-accent/10 text-accent")}
              style={accent ? { background: accent + "22", color: accent } : undefined}>
              <Icon size={17} />
            </div>
            <div className="min-w-0">
              <div className="truncate text-[15px] font-medium">{a.name}</div>
              <div className="mt-1 flex items-center gap-2">
                <span className="chip bg-ink/[0.05] text-muted dark:bg-white/10">
                  {a.type.replace("_", " ")}
                </span>
                {a.institution && (
                  <span className="truncate text-xs text-muted">{a.institution}</span>
                )}
              </div>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className={clsx("tnum text-[17px] font-semibold", isDebt && "text-down")}>
              {inr(a.balance_minor)}
            </div>
            {a.type === "credit_card" && (
              <div className="text-[11px] text-muted">due</div>
            )}
          </div>
        </div>

        {cc && !isEditing && (
          <div className="mt-3 flex items-center gap-3">
            <UtilRing pct={cc.utilization_pct} status={cc.status} />
            <div className="min-w-0 flex-1">
              <div className="tnum text-[12px] text-muted">
                {inr(cc.owed_minor)} of {inr(cc.limit_minor)} limit
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                {cc.days_until_due != null && (
                  <span className={clsx("chip",
                    cc.days_until_due <= 3
                      ? "bg-down/10 text-down"
                      : "bg-ink/[0.05] text-muted dark:bg-white/10")}>
                    due in {cc.days_until_due}d
                  </span>
                )}
                {cc.minimum_due_minor > 0 && (
                  <span className="tnum text-[11px] text-muted">
                    min due {inr(cc.minimum_due_minor)}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {isEditing ? (
          <form onSubmit={(e) => saveEdit(e, a)}
            className="mt-3 space-y-2.5 border-t border-border pt-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label mb-1 block">Name</label>
                <input className="input !px-3 !py-1.5 text-sm" required value={edit.name}
                  onChange={(e) => setEdit((f) => ({ ...f, name: e.target.value }))} />
              </div>
              <div>
                <label className="label mb-1 block">Institution</label>
                <input className="input !px-3 !py-1.5 text-sm" value={edit.institution}
                  onChange={(e) => setEdit((f) => ({ ...f, institution: e.target.value }))}
                  placeholder="Optional" />
              </div>
            </div>
            <div>
              <label className="label mb-1 block">Current balance</label>
              <input className="input tnum !px-3 !py-1.5 text-sm" type="number" step="0.01"
                value={edit.balance}
                onChange={(e) => setEdit((f) => ({ ...f, balance: e.target.value }))}
                placeholder={(a.balance_minor / 100).toFixed(2)} />
              <p className={clsx("mt-1 text-[11px]", delta !== 0 ? "text-muted" : "text-muted/70")}>
                {delta !== 0 ? (
                  <>
                    Will record a{" "}
                    <span className={clsx("tnum font-medium",
                      adjustmentKind(a.type, delta) === "income" ? "text-up" : "text-down")}>
                      {inr(Math.abs(delta))} {adjustmentKind(a.type, delta)}
                    </span>{" "}
                    as &lsquo;Balance adjustment&rsquo; so history stays in sync
                  </>
                ) : (
                  "Changing this records a 'Balance adjustment' transaction for the difference"
                )}
              </p>
            </div>
            <div>
              <label className="label mb-1 block">Colour</label>
              <ColorPicker value={edit.color}
                onChange={(c) => setEdit((f) => ({ ...f, color: c }))} />
            </div>
            {a.type === "credit_card" && (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="label mb-1 block">Limit</label>
                  <input className="input tnum !px-3 !py-1.5 text-sm" type="number" step="0.01" min="0"
                    value={edit.creditLimit}
                    onChange={(e) => setEdit((f) => ({ ...f, creditLimit: e.target.value }))}
                    placeholder="0.00" />
                </div>
                <div>
                  <label className="label mb-1 block">Statement</label>
                  <input className="input tnum !px-3 !py-1.5 text-sm" type="number" min="1" max="31"
                    value={edit.statementDay}
                    onChange={(e) => setEdit((f) => ({ ...f, statementDay: e.target.value }))}
                    placeholder="day" />
                </div>
                <div>
                  <label className="label mb-1 block">Due</label>
                  <input className="input tnum !px-3 !py-1.5 text-sm" type="number" min="1" max="31"
                    value={edit.dueDay}
                    onChange={(e) => setEdit((f) => ({ ...f, dueDay: e.target.value }))}
                    placeholder="day" />
                </div>
              </div>
            )}
            <div className="flex justify-end gap-1">
              <button type="button" onClick={() => setEditId(null)}
                className="btn-ghost !px-3 !py-1.5 text-xs text-muted">Cancel</button>
              <button className="btn-primary !px-3 !py-1.5 text-xs"
                disabled={editBusy || !edit.name.trim()}>
                {editBusy ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        ) : payId === a.id && cc ? (
          <form onSubmit={(e) => payBill(e, cc)}
            className="mt-3 flex items-end gap-2 border-t border-border pt-2.5">
            <div className="w-28 shrink-0">
              <label className="label mb-1 block">Amount</label>
              <input className="input tnum !px-3 !py-1.5 text-sm" type="number"
                step="0.01" min="0" required value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)} placeholder="0.00" />
            </div>
            <div className="min-w-0 flex-1">
              <label className="label mb-1 block">From</label>
              <select className="input !px-3 !py-1.5 text-sm" required
                value={payFrom} onChange={(e) => setPayFrom(e.target.value)}>
                {nonCard.length === 0 && <option value="">No source account</option>}
                {nonCard.map((x) => (
                  <option key={x.id} value={x.id}>{x.name}</option>
                ))}
              </select>
            </div>
            <button className="btn-primary shrink-0 !px-3 !py-1.5 text-xs"
              disabled={payBusy || !payFrom}>
              {payBusy ? "Paying…" : "Pay"}
            </button>
            <button type="button" onClick={() => setPayId(null)}
              className="btn-ghost shrink-0 !px-2 !py-1.5 text-xs text-muted"
              aria-label="Cancel payment">
              <X size={13} />
            </button>
          </form>
        ) : (
          <div className="mt-3 flex flex-wrap justify-end gap-1 border-t border-border pt-2.5">
            {cc && (
              <button onClick={() => {
                setEditId(null);
                setPayId(a.id);
                setPayAmount(cc.minimum_due_minor > 0
                  ? (cc.minimum_due_minor / 100).toFixed(2) : "");
                setPayFrom(nonCard[0]?.id || "");
              }}
                className="btn-ghost !px-3 !py-1.5 text-xs font-medium text-accent">
                <Banknote size={13} /> Pay bill
              </button>
            )}
            <button onClick={() => startEdit(a)} aria-label={`Edit ${a.name}`}
              className="btn-ghost !px-3 !py-1.5 text-xs text-muted hover:text-accent">
              <Pencil size={13} /> Edit
            </button>
            <button onClick={() => archive(a)} disabled={rowBusy === a.id}
              className="btn-ghost !px-3 !py-1.5 text-xs text-muted">
              <Archive size={13} /> Archive
            </button>
            <ConfirmButton onConfirm={() => remove(a)} busy={rowBusy === a.id}
              label="Delete" confirmLabel="Confirm delete" size="sm" />
          </div>
        )}
      </motion.div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-3">
        <h1 className="h-title flex items-center gap-2"><Doodle name="wallet" size={20} className="text-accent" /> Accounts</h1>
        <button onClick={() => setShowForm((v) => !v)} className="btn-primary">
          {showForm ? <X size={15} /> : <Plus size={15} />}
          {showForm ? "Close" : "Add account"}
        </button>
      </div>

      <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
        className="card relative overflow-hidden p-6">
        <div className="grid grid-cols-3 gap-3">
          <div>
            <div className="label">Net worth</div>
            {nw ? (
              <div className="tnum mt-1 truncate text-[19px] font-semibold sm:text-[24px]">
                {inr(nw.net_worth_minor)}
              </div>
            ) : loaded ? (
              <div className="tnum mt-1 text-[19px] font-semibold text-muted sm:text-[24px]">—</div>
            ) : (
              <div className="skel mt-2 h-7 w-28" />
            )}
          </div>
          <div>
            <div className="label">Cash</div>
            {nw ? (
              <div className="tnum mt-1 truncate text-[19px] font-semibold text-up sm:text-[24px]">
                {inr(nw.cash_minor)}
              </div>
            ) : loaded ? (
              <div className="tnum mt-1 text-[19px] font-semibold text-muted sm:text-[24px]">—</div>
            ) : (
              <div className="skel mt-2 h-7 w-24" />
            )}
          </div>
          <div>
            <div className="label">Debt</div>
            {nw ? (
              <div className="tnum mt-1 truncate text-[19px] font-semibold text-down sm:text-[24px]">
                {inr(nw.debt_minor)}
              </div>
            ) : loaded ? (
              <div className="tnum mt-1 text-[19px] font-semibold text-muted sm:text-[24px]">—</div>
            ) : (
              <div className="skel mt-2 h-7 w-24" />
            )}
          </div>
        </div>
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-accent/10 blur-2xl" />
        <div className="doodle-only pointer-events-none absolute bottom-3 right-4 text-ink/10 dark:text-white/10">
          <Doodle name="wallet" size={34} />
        </div>
      </motion.section>

      {showForm && (
        <motion.form initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          onSubmit={create} className="card space-y-3 p-5">
          <h2 className="h-section">New account</h2>
          <div>
            <label className="label mb-1 block">Name</label>
            <input className="input" value={name} required
              onChange={(e) => setName(e.target.value)} placeholder="HDFC Savings" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label mb-1 block">Type</label>
              <select className="input capitalize" value={type}
                onChange={(e) => setType(e.target.value)}>
                {TYPES.map((t) => (
                  <option key={t} value={t}>{t.replace("_", " ")}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label mb-1 block">Opening balance</label>
              <input className="input tnum" type="number" step="0.01"
                value={balance} onChange={(e) => setBalance(e.target.value)}
                placeholder="0.00" />
            </div>
          </div>
          {type === "credit_card" && (
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="label mb-1 block">Credit limit</label>
                <input className="input tnum" type="number" step="0.01" min="0"
                  value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)}
                  placeholder="0.00" />
              </div>
              <div>
                <label className="label mb-1 block">Statement day</label>
                <input className="input tnum" type="number" min="1" max="31"
                  value={statementDay} onChange={(e) => setStatementDay(e.target.value)}
                  placeholder="1" />
              </div>
              <div>
                <label className="label mb-1 block">Due day</label>
                <input className="input tnum" type="number" min="1" max="31"
                  value={dueDay} onChange={(e) => setDueDay(e.target.value)}
                  placeholder="20" />
              </div>
            </div>
          )}
          <div>
            <label className="label mb-1 block">Institution</label>
            <input className="input" value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              placeholder="Bank or issuer (optional)" />
          </div>
          <div>
            <label className="label mb-1 block">Colour</label>
            <ColorPicker value={color} onChange={setColor} />
          </div>
          <button className="btn-primary w-full" disabled={!name.trim() || busy}>
            {busy ? "Adding…" : "Add account"}
          </button>
        </motion.form>
      )}

      {!loaded ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => <div key={i} className="skel h-28 w-full" />)}
        </div>
      ) : accounts.length === 0 && !showForm ? (
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          className="card p-6">
          <div className="py-8 text-center">
            <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-2xl bg-accent/10 text-accent">
              <Landmark size={20} />
            </div>
            <p className="font-medium">No accounts yet.</p>
            <p className="mt-1 text-sm text-muted">
              Add a bank account, card, or wallet to start tracking.
            </p>
            <button onClick={() => setShowForm(true)} className="btn-primary mt-4">
              <Plus size={15} /> Add your first account
            </button>
          </div>
        </motion.section>
      ) : (
        <>
          {bankish.length > 0 && (
            <Section icon={<Landmark size={16} className="text-accent" />}
              title="Bank & cash"
              badge={<span className="chip bg-ink/[0.05] text-muted dark:bg-white/10">{bankish.length}</span>}
              storageKey="accounts:bank" className="!p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                {bankish.map((a, i) => renderAccount(a, i))}
              </div>
            </Section>
          )}
          {creditCards.length > 0 && (
            <Section icon={<CreditCard size={16} className="text-accent" />}
              title="Credit cards"
              badge={<span className="chip bg-ink/[0.05] text-muted dark:bg-white/10">{creditCards.length}</span>}
              storageKey="accounts:cards" delay={0.05} className="!p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                {creditCards.map((a, i) => renderAccount(a, i))}
              </div>
            </Section>
          )}
        </>
      )}
    </div>
  );
}

function UtilRing({ pct, status }: { pct: number; status: string }) {
  const r = 15;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  const color =
    status === "ok" ? "rgb(var(--up))"
    : status === "watch" ? "rgb(var(--accent))"
    : "rgb(var(--down))";
  return (
    <div className="relative h-10 w-10 shrink-0">
      <svg width="40" height="40" viewBox="0 0 40 40" className="-rotate-90">
        <circle cx="20" cy="20" r={r} fill="none"
          stroke="rgb(var(--border))" strokeWidth="4" />
        <circle cx="20" cy="20" r={r} fill="none"
          stroke={color} strokeWidth="4" strokeLinecap="round"
          strokeDasharray={`${(clamped / 100) * c} ${c}`} />
      </svg>
      <div className="tnum absolute inset-0 grid place-items-center text-[10px] font-semibold">
        {Math.round(pct)}%
      </div>
    </div>
  );
}
