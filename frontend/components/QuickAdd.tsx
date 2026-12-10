"use client";
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { api, Account } from "@/lib/api";
import {
  ArrowDownRight, ArrowLeftRight, ArrowUpRight, Check, Handshake, Repeat, X,
} from "lucide-react";
import { Doodle } from "@/components/Doodles";
import { useToast, errMsg } from "@/components/ui";
import { CategoryPickerChips, Category } from "@/components/CategoryManager";
import clsx from "clsx";

const KINDS = [
  { key: "expense", label: "Expense", icon: ArrowDownRight },
  { key: "income", label: "Income", icon: ArrowUpRight },
  { key: "transfer", label: "Transfer", icon: ArrowLeftRight },
  { key: "recurring", label: "Recurring", icon: Repeat },
  { key: "iou", label: "IOU", icon: Handshake },
] as const;
type Kind = (typeof KINDS)[number]["key"];
type TxKind = "expense" | "income" | "transfer";

const FREQUENCIES = [
  { key: "weekly", label: "Weekly" },
  { key: "biweekly", label: "Every 2 weeks" },
  { key: "monthly", label: "Monthly" },
  { key: "quarterly", label: "Quarterly" },
  { key: "yearly", label: "Yearly" },
] as const;
type Frequency = (typeof FREQUENCIES)[number]["key"];
const HAS_DAY_OF_MONTH: Frequency[] = ["monthly", "quarterly", "yearly"];

type Direction = "owed_to_me" | "i_owe";
type ReminderKey = "none" | "weekly" | "monthly";

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const TITLES: Record<Kind, string> = {
  expense: "Quick add", income: "Quick add", transfer: "Quick add",
  recurring: "Recurring payment", iou: "Add an IOU",
};
const SAVE_LABELS: Record<Kind, string> = {
  expense: "Save transaction", income: "Save transaction", transfer: "Save transfer",
  recurring: "Save recurring", iou: "Add to ledger",
};

export function QuickAdd({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const [kind, setKind] = useState<Kind>("expense");
  const [amount, setAmount] = useState("");
  const [merchant, setMerchant] = useState("");
  const [catId, setCatId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [dateMode, setDateMode] = useState<"today" | "yesterday" | "pick">("today");
  const [picked, setPicked] = useState(iso(new Date()));
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [savedText, setSavedText] = useState("Saved");
  const [err, setErr] = useState("");
  const amountRef = useRef<HTMLInputElement>(null);

  // recurring
  const [recKind, setRecKind] = useState<"expense" | "income">("expense");
  const [frequency, setFrequency] = useState<Frequency>("monthly");
  const [dayOfMonth, setDayOfMonth] = useState(String(new Date().getDate()));
  const [startDate, setStartDate] = useState(iso(new Date()));
  const [isSubscription, setIsSubscription] = useState(true);

  // iou
  const [iouName, setIouName] = useState("");
  const [direction, setDirection] = useState<Direction>("owed_to_me");
  const [iouNote, setIouNote] = useState("");
  const [reminder, setReminder] = useState<ReminderKey>("none");
  const [moneyMoved, setMoneyMoved] = useState(false);

  useEffect(() => {
    if (!open) return;
    setKind("expense"); setAmount(""); setMerchant(""); setCatId("");
    setDateMode("today"); setPicked(iso(new Date()));
    setErr(""); setSaved(false); setSavedText("Saved");
    setRecKind("expense"); setFrequency("monthly");
    setDayOfMonth(String(new Date().getDate())); setStartDate(iso(new Date()));
    setIsSubscription(true);
    setIouName(""); setDirection("owed_to_me"); setIouNote("");
    setReminder("none"); setMoneyMoved(false);
    api.get<Category[]>("/api/categories").then(setCategories)
      .catch((e) => toast(errMsg(e, "Couldn't load categories"), "err"));
    api.get<Account[]>("/api/accounts").then((accs) => {
      setAccounts(accs);
      setAccountId((id) => id || accs.find((a) => a.is_primary)?.id || accs[0]?.id || "");
      setToAccountId((id) => id || accs.find((a) => !a.is_primary)?.id || accs[1]?.id || "");
    }).catch((e) => toast(errMsg(e, "Couldn't load accounts"), "err"));
    setTimeout(() => amountRef.current?.focus(), 120);
  }, [open, toast]);

  // categories edited elsewhere (Settings, picker mini-form) -> reload
  useEffect(() => {
    if (!open) return;
    const onChanged = () =>
      api.get<Category[]>("/api/categories").then(setCategories).catch(() => {});
    window.addEventListener("categories:changed", onChanged);
    return () => window.removeEventListener("categories:changed", onChanged);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const isTx = kind === "expense" || kind === "income" || kind === "transfer";
  const catKind = kind === "recurring" ? recKind : kind;
  const kindCats = categories.filter((c) => c.kind === catKind || c.kind === "both");
  const occurred_on =
    dateMode === "today" ? iso(new Date())
    : dateMode === "yesterday" ? iso(new Date(Date.now() - 86400000))
    : picked;

  function finish(text: string) {
    setSavedText(text);
    setSaved(true);
    window.dispatchEvent(new Event("wallet:refresh"));
    setTimeout(onClose, 700);
  }

  async function saveTransaction(amt: number) {
    if (!accountId) { setErr("Pick an account"); return; }
    if (kind === "transfer" && (!toAccountId || toAccountId === accountId)) {
      setErr("Pick a different destination account"); return;
    }
    setBusy(true); setErr("");
    try {
      await api.post("/api/transactions", {
        account_id: accountId,
        kind: kind as TxKind,
        amount: amt,
        merchant: merchant.trim(),
        occurred_on,
        category_id: kind === "transfer" ? null : catId || null,
        to_account_id: kind === "transfer" ? toAccountId : null,
      });
      finish("Saved");
    } catch (e) {
      setErr(errMsg(e, "Couldn't save"));
    } finally { setBusy(false); }
  }

  async function saveRecurring(amt: number) {
    const name = merchant.trim();
    if (!name) { setErr("Enter a name for this payment"); return; }
    const needsDay = HAS_DAY_OF_MONTH.includes(frequency);
    const dom = parseInt(dayOfMonth, 10);
    if (needsDay && (!dom || dom < 1 || dom > 31)) { setErr("Day of month must be 1–31"); return; }
    if (!startDate) { setErr("Pick a start date"); return; }
    setBusy(true); setErr("");
    try {
      await api.post("/api/recurring-rules", {
        kind: recKind,
        amount: amt,
        merchant: name,
        frequency,
        day_of_month: needsDay ? dom : undefined,
        start_date: startDate,
        category_id: catId || undefined,
        account_id: accountId || undefined,
        is_subscription: isSubscription,
      });
      toast("Recurring payment added");
      finish("Recurring payment added");
    } catch (e) {
      setErr(errMsg(e, "Couldn't save"));
    } finally { setBusy(false); }
  }

  async function saveIou(amt: number) {
    const name = iouName.trim();
    if (!name) { setErr("Who is this with?"); return; }
    if (moneyMoved && !accountId) { setErr("Pick an account"); return; }
    setBusy(true); setErr("");
    try {
      await api.post("/api/people/entry", {
        name,
        amount: amt,
        direction,
        note: iouNote.trim() || undefined,
        occurred_on,
        reminder_frequency: reminder === "none" ? undefined : reminder,
        money_moved: moneyMoved,
        account_id: moneyMoved ? accountId : undefined,
      });
      toast(`Added to ${name}'s ledger`);
      finish(`Added to ${name}'s ledger`);
    } catch (e) {
      setErr(errMsg(e, "Couldn't save"));
    } finally { setBusy(false); }
  }

  async function save() {
    if (busy) return;
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) { setErr("Enter an amount"); return; }
    if (kind === "recurring") return saveRecurring(amt);
    if (kind === "iou") return saveIou(amt);
    return saveTransaction(amt);
  }

  const onEnter = (e: React.KeyboardEvent) => { if (e.key === "Enter") save(); };

  const accountSelect = (
    <select className="input" value={accountId}
      onChange={(e) => setAccountId(e.target.value)} aria-label="Account">
      {accounts.map((a) => (
        <option key={a.id} value={a.id}>{a.name}</option>))}
    </select>
  );

  const categoryChips = (kind === "expense" || kind === "income" || kind === "recurring") && (
    <CategoryPickerChips categories={kindCats} value={catId} onChange={setCatId}
      kind={catKind as "expense" | "income"}
      onCreate={(c) => setCategories((cs) => cs.some((x) => x.id === c.id) ? cs : [...cs, c])} />
  );

  const datePicker = (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {([["today", "Today"], ["yesterday", "Yesterday"], ["pick", "Pick date"]] as const)
        .map(([key, label]) => (
          <button key={key} type="button" onClick={() => setDateMode(key)}
            className={clsx("chip border transition",
              dateMode === key
                ? "border-accent bg-accent/10 text-accent"
                : "border-border text-muted hover:text-ink")}>
            {label}
          </button>
        ))}
      {dateMode === "pick" && (
        <input type="date" className="input !w-auto !py-1.5 text-sm"
          value={picked} max={iso(new Date())}
          onChange={(e) => setPicked(e.target.value)}
          aria-label="Date" />
      )}
    </div>
  );

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-ink/40 backdrop-blur-sm" onClick={onClose} />
          <motion.div role="dialog" aria-modal="true" aria-label={TITLES[kind]}
            initial={{ opacity: 0, y: 48 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 32 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="card relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-b-none rounded-t-3xl p-5 shadow-lift md:rounded-3xl">
            {saved ? (
              <motion.div initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="grid place-items-center py-12">
                <div className="grid h-14 w-14 place-items-center rounded-full bg-up/15 text-up">
                  <Check size={26} />
                </div>
                <p className="mt-3 text-center text-sm font-medium">{savedText}</p>
              </motion.div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <h2 className="h-section flex items-center gap-2">
                    <Doodle name={kind === "iou" ? "handshake" : kind === "recurring" ? "bell" : "coin"}
                      size={17} className="text-accent" />
                    {TITLES[kind]}
                  </h2>
                  <button onClick={onClose} aria-label="Close"
                    className="btn-ghost !p-1.5 text-muted"><X size={16} /></button>
                </div>

                {/* kind toggle — scrolls horizontally on small screens */}
                <div className="-mx-5 mt-3 overflow-x-auto px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <div className="flex min-w-max rounded-xl border border-border bg-surface p-1 sm:min-w-0"
                    role="tablist" aria-label="What to add">
                    {KINDS.map(({ key, label, icon: Icon }) => (
                      <button key={key} type="button" role="tab" aria-selected={kind === key}
                        onClick={() => { setKind(key); setCatId(""); setErr(""); }}
                        className={clsx(
                          "flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium transition sm:px-2",
                          kind === key ? "bg-accent text-white" : "text-muted hover:text-ink")}>
                        <Icon size={14} /> {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* amount */}
                <div className="flex items-center justify-center gap-1 py-4">
                  <span className="text-2xl font-medium text-muted">₹</span>
                  <input ref={amountRef} type="number" inputMode="decimal"
                    min="0" step="0.01" value={amount} autoFocus
                    onChange={(e) => setAmount(e.target.value)}
                    onKeyDown={onEnter}
                    placeholder="0" aria-label="Amount"
                    className="tnum w-full max-w-[220px] bg-transparent text-center text-[40px] font-semibold tracking-tight outline-none [appearance:textfield] placeholder:text-muted/40 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
                </div>

                {/* ---------- expense / income / transfer ---------- */}
                {isTx && (
                  <>
                    <input className="input" value={merchant}
                      onChange={(e) => setMerchant(e.target.value)}
                      onKeyDown={onEnter}
                      placeholder={kind === "transfer" ? "Note (optional)" : "Merchant or description"} />

                    {categoryChips}

                    <div className={clsx("mt-3 grid gap-2.5",
                      kind === "transfer" ? "grid-cols-2" : "grid-cols-1")}>
                      <div>
                        {kind === "transfer" && <label className="label mb-1 block">From</label>}
                        {accountSelect}
                      </div>
                      {kind === "transfer" && (
                        <div>
                          <label className="label mb-1 block">To</label>
                          <select className="input" value={toAccountId}
                            onChange={(e) => setToAccountId(e.target.value)}
                            aria-label="Destination account">
                            {accounts.map((a) => (
                              <option key={a.id} value={a.id}>{a.name}</option>))}
                          </select>
                        </div>
                      )}
                    </div>

                    {datePicker}
                  </>
                )}

                {/* ---------- recurring ---------- */}
                {kind === "recurring" && (
                  <>
                    <input className="input" value={merchant}
                      onChange={(e) => setMerchant(e.target.value)}
                      onKeyDown={onEnter} required
                      placeholder="Name — e.g. Netflix, Rent, Salary" aria-label="Merchant or name" />

                    <div className="mt-3 flex rounded-xl border border-border bg-surface p-1" role="radiogroup" aria-label="Kind">
                      {([["expense", "Expense"], ["income", "Income"]] as const).map(([key, label]) => (
                        <button key={key} type="button" role="radio" aria-checked={recKind === key}
                          onClick={() => { setRecKind(key); setCatId(""); }}
                          className={clsx(
                            "flex-1 rounded-lg px-2 py-1.5 text-[13px] font-medium transition",
                            recKind === key ? "bg-accent text-white" : "text-muted hover:text-ink")}>
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className={clsx("mt-3 grid gap-2.5",
                      HAS_DAY_OF_MONTH.includes(frequency) ? "grid-cols-[1fr_96px]" : "grid-cols-1")}>
                      <div>
                        <label className="label mb-1 block">Repeats</label>
                        <select className="input" value={frequency}
                          onChange={(e) => setFrequency(e.target.value as Frequency)}>
                          {FREQUENCIES.map((f) => (
                            <option key={f.key} value={f.key}>{f.label}</option>))}
                        </select>
                      </div>
                      {HAS_DAY_OF_MONTH.includes(frequency) && (
                        <div>
                          <label className="label mb-1 block">Day</label>
                          <input className="input tnum" type="number" inputMode="numeric"
                            min={1} max={31} value={dayOfMonth}
                            onChange={(e) => setDayOfMonth(e.target.value)}
                            aria-label="Day of month" />
                        </div>
                      )}
                    </div>

                    <div className="mt-3">
                      <label className="label mb-1 block">Starts</label>
                      <input type="date" className="input" value={startDate}
                        onChange={(e) => setStartDate(e.target.value)} aria-label="Start date" />
                    </div>

                    {categoryChips}

                    <div className="mt-3">
                      <label className="label mb-1 block">Account</label>
                      {accountSelect}
                    </div>

                    <label className="mt-3 flex items-center gap-2 text-[13px] text-muted">
                      <input type="checkbox" checked={isSubscription}
                        onChange={(e) => setIsSubscription(e.target.checked)}
                        className="h-4 w-4 rounded border-border accent-[rgb(var(--accent))]" />
                      Track as subscription
                    </label>
                  </>
                )}

                {/* ---------- IOU ---------- */}
                {kind === "iou" && (
                  <>
                    <input className="input" value={iouName}
                      onChange={(e) => setIouName(e.target.value)}
                      onKeyDown={onEnter} required
                      placeholder="Who? — e.g. Rahul" aria-label="Name" />

                    <div className="mt-3 flex rounded-xl border border-border bg-surface p-1" role="radiogroup" aria-label="Direction">
                      {([["owed_to_me", "They owe me"], ["i_owe", "I owe them"]] as const).map(([key, label]) => (
                        <button key={key} type="button" role="radio" aria-checked={direction === key}
                          onClick={() => setDirection(key)}
                          className={clsx(
                            "flex-1 rounded-lg px-2 py-1.5 text-[13px] font-medium transition",
                            direction === key ? "bg-accent text-white" : "text-muted hover:text-ink")}>
                          {label}
                        </button>
                      ))}
                    </div>

                    <input className="input mt-3" value={iouNote}
                      onChange={(e) => setIouNote(e.target.value)}
                      onKeyDown={onEnter}
                      placeholder="Note (optional) — e.g. Dinner at Toit" aria-label="Note" />

                    <div className="mt-3">
                      <label className="label mb-1 block">Reminder</label>
                      <select className="input" value={reminder}
                        onChange={(e) => setReminder(e.target.value as ReminderKey)}>
                        <option value="none">No reminder</option>
                        <option value="weekly">Remind weekly</option>
                        <option value="monthly">Remind monthly</option>
                      </select>
                    </div>

                    <label className="mt-3 flex items-center gap-2 text-[13px] text-muted">
                      <input type="checkbox" checked={moneyMoved}
                        onChange={(e) => setMoneyMoved(e.target.checked)}
                        className="h-4 w-4 rounded border-border accent-[rgb(var(--accent))]" />
                      Money actually moved (record a transaction)
                    </label>
                    <AnimatePresence initial={false}>
                      {moneyMoved && (
                        <motion.div initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                          className="overflow-hidden">
                          <div className="mt-2">
                            <label className="label mb-1 block">
                              {direction === "owed_to_me" ? "Paid from" : "Received into"}
                            </label>
                            {accountSelect}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {datePicker}
                  </>
                )}

                {err && <p className="mt-3 text-sm text-down">{err}</p>}

                <button onClick={save} disabled={busy}
                  className="btn-primary mt-4 w-full">
                  {busy ? "Saving…" : SAVE_LABELS[kind]}
                </button>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
