"use client";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip,
} from "recharts";
import { api } from "@/lib/api";
import { inr, fdate } from "@/lib/format";
import {
  CheckCircle2, XCircle, Info, Wallet,
} from "lucide-react";
import { Doodle } from "@/components/Doodles";
import { Section, useToast, errMsg } from "@/components/ui";
import clsx from "clsx";

/** Local-time YYYY-MM-DD (toISOString would shift to UTC). */
const localISO = (d: Date = new Date()) => d.toLocaleDateString("en-CA");

interface Forecast {
  horizon_days: number; from: string; to: string;
  expected_spend_minor: number; range_minor: [number, number];
  scheduled_expense_minor: number; predicted_discretionary_minor: number;
  expected_income_minor: number; scheduled_income_minor?: number;
  drivers: { label: string; amount_minor: number }[];
  confidence: string; scheduled_items: any[]; method: string;
}
interface FlowEvent {
  date: string; label: string; kind: string; status: string;
  amount_minor: number; balance_minor: number;
}
interface CashFlow {
  today_balance_minor: number; debt_minor?: number;
  events: FlowEvent[];
  projected_end_minor: number; projected_month_end_minor: number;
}
interface AffordResult {
  amount_minor: number; target_date: string;
  current_balance_minor: number; projected_balance_before_minor: number;
  projected_balance_after_minor: number; scheduled_outflows_minor: number;
  predicted_spend_minor: number; buffer_minor: number;
  covers_purchase: boolean; assumptions: string[];
  goals?: { goal: string; required_monthly_minor: number; note: string }[];
}

const CONF: Record<string, string> = {
  high: "bg-up/10 text-up",
  medium: "bg-accent/10 text-accent",
  low: "bg-ink/5 text-muted",
};
const HORIZONS = [30, 60, 90];

export default function ForecastPage() {
  const { toast } = useToast();
  const [days, setDays] = useState(30);
  const [fc, setFc] = useState<Forecast | null>(null);
  const [cf, setCf] = useState<CashFlow | null>(null);
  const [amount, setAmount] = useState("");
  const [target, setTarget] = useState("");
  const [aff, setAff] = useState<AffordResult | null>(null);
  const [affBusy, setAffBusy] = useState(false);
  const [affErr, setAffErr] = useState("");

  useEffect(() => {
    let live = true;
    setFc(null);
    setCf(null);
    Promise.allSettled([
      api.get<Forecast>(`/api/forecast?days=${days}`).then((r) => live && setFc(r)),
      api.get<CashFlow>(`/api/cash-flow?days=${days}`).then((r) => live && setCf(r)),
    ]).then((rs) => {
      if (live && rs.some((r) => r.status === "rejected"))
        toast("Couldn't load some data", "err");
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days]);

  const balData = useMemo(() => {
    if (!cf) return [];
    const today = localISO();
    const pts = [{ date: today, balance: cf.today_balance_minor, label: "Today" }];
    for (const e of cf.events)
      pts.push({ date: e.date, balance: e.balance_minor, label: e.label });
    return pts;
  }, [cf]);

  const maxDriver = useMemo(
    () => Math.max(1, ...(fc?.drivers.map((d) => Math.abs(d.amount_minor)) || [1])),
    [fc]);

  async function checkAfford(e: React.FormEvent) {
    e.preventDefault();
    const amt = parseFloat(amount.replace(/,/g, ""));
    if (!amt || amt <= 0 || affBusy) return;
    setAffBusy(true); setAffErr("");
    try {
      const body: Record<string, any> = { amount: amt };
      if (target) body.target_date = target;
      setAff(await api.post<AffordResult>("/api/affordability", body));
    } catch (err) {
      const m = errMsg(err, "Couldn't run the scenario.");
      setAffErr(m);
      toast(m, "err");
      setAff(null);
    } finally { setAffBusy(false); }
  }

  const tomorrow = localISO(new Date(Date.now() + 86400000));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="h-title flex items-center gap-2"><Doodle name="sparkle" size={20} className="text-accent" /> Forecast</h1>
          <p className="mt-0.5 text-sm text-muted">What the next few weeks likely look like</p>
        </div>
        <div className="flex gap-1.5">
          {HORIZONS.map((d) => (
            <button key={d} onClick={() => setDays(d)}
              className={clsx("chip border transition",
                days === d ? "border-accent bg-accent/10 text-accent"
                           : "border-border text-muted hover:text-ink")}>
              {d}d
            </button>
          ))}
        </div>
      </div>

      {/* hero */}
      {!fc ? (
        <div className="card h-40 animate-pulse" />
      ) : (
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          className="card relative overflow-hidden p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="label">Expected spend · next {fc.horizon_days} days</div>
            <span className={clsx("chip capitalize", CONF[fc.confidence] || CONF.low)}>
              {fc.confidence} confidence
            </span>
          </div>
          <div className="tnum mt-1 text-[36px] font-semibold tracking-tight">
            {inr(fc.expected_spend_minor)}
          </div>
          <div className="text-sm text-muted">
            Likely between <span className="tnum font-medium text-ink">{inr(fc.range_minor[0])}</span>
            {" "}and <span className="tnum font-medium text-ink">{inr(fc.range_minor[1])}</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <span className="text-muted">
              Expected income <span className="tnum font-medium text-up">{inr(fc.expected_income_minor)}</span>
            </span>
            <span className="text-muted">{fdate(fc.from)} → {fdate(fc.to)}</span>
          </div>
          <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-accent/10 blur-2xl" />
        </motion.section>
      )}

      {/* drivers — skeleton keeps layout stable while it loads */}
      {!fc ? (
        <div className="card h-32 animate-pulse" />
      ) : fc.drivers.length > 0 && (
        <Section title="What's driving it" subtitle={fc.method}
          storageKey="forecast:drivers" delay={0.05}>
          <div className="space-y-3">
            {fc.drivers.map((d, i) => {
              const pct = Math.round((Math.abs(d.amount_minor) / maxDriver) * 100);
              return (
                <div key={i}>
                  <div className="flex items-center justify-between gap-3 text-[14px]">
                    <span className="truncate">{d.label}</span>
                    <span className={clsx("tnum font-medium",
                      d.amount_minor < 0 && "text-up")}>
                      {d.amount_minor < 0 ? "−" : ""}{inr(Math.abs(d.amount_minor))}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink/[0.05] dark:bg-white/[0.07]">
                    <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.6, delay: i * 0.05 }}
                      className={clsx("h-full rounded-full",
                        d.amount_minor < 0 ? "bg-up/60" : "bg-accent/70")} />
                  </div>
                </div>
              );
            })}
          </div>
        </Section>
      )}

      {/* cash-flow timeline */}
      <Section title="Cash flow" subtitle={`Next ${days} days`}
        storageKey="forecast:cashflow" delay={0.1}
        action={
          <div className="flex gap-1.5 text-[11px]">
            <span className="chip border border-border text-muted">scheduled</span>
            <span className="chip border border-dashed border-border italic text-muted">predicted</span>
          </div>
        }>
        {!cf ? (
          <div className="h-40 animate-pulse rounded-xl bg-ink/[0.04] dark:bg-white/5" />
        ) : (
          <>
            {balData.length > 1 && (
              <div className="h-40">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={balData} margin={{ top: 6, right: 4, left: 4, bottom: 0 }}>
                    <XAxis dataKey="date" axisLine={false} tickLine={false} tickMargin={6}
                      tickFormatter={(d: string) => d.slice(8, 10)}
                      tick={{ fontSize: 11, fill: "rgb(var(--muted))" }} />
                    <YAxis hide domain={["auto", "auto"]} />
                    <Tooltip content={<BalanceTip />}
                      cursor={{ stroke: "rgb(var(--border))" }} />
                    <Line type="monotone" dataKey="balance" stroke="rgb(var(--accent))"
                      strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="ml-1 mt-5 border-l border-border">
              {/* today */}
              <TimelineRow dot="bg-ink" title="Today" sub="Current balance"
                amount={inr(cf.today_balance_minor)} strong />
              {cf.events.map((e, i) => {
                const predicted = e.status === "predicted";
                const income = e.kind === "income";
                return (
                  <TimelineRow key={i}
                    dot={predicted
                      ? "border-2 border-dashed border-muted bg-card"
                      : income ? "bg-up" : "bg-accent"}
                    title={e.label}
                    italic={predicted}
                    sub={`${fdate(e.date)} · ${e.status}`}
                    amount={`${income ? "+" : "-"}${inr(e.amount_minor)}`}
                    amountClass={income ? "text-up" : predicted ? "text-muted" : ""}
                    balance={inr(e.balance_minor)} />
                );
              })}
              {/* projected end */}
              <TimelineRow dot="bg-card border-2 border-accent" title="Projected balance"
                sub={cf.events.length ? fdate(cf.events[cf.events.length - 1].date) : ""}
                amount={inr(cf.projected_end_minor)} strong
                amountClass={cf.projected_end_minor < 0 ? "text-down" : "text-accent"} />
            </div>

            <div className="mt-4 rounded-xl bg-ink/[0.03] p-3 text-sm text-muted dark:bg-white/5">
              Projected at month end:{" "}
              <span className={clsx("tnum font-medium",
                cf.projected_month_end_minor < 0 ? "text-down" : "text-ink")}>
                {inr(cf.projected_month_end_minor)}
              </span>
            </div>
          </>
        )}
      </Section>

      {/* can i afford it */}
      <Section icon={<Wallet size={16} className="text-accent" />}
        title="Can I afford it?"
        subtitle="Run a scenario against your projected balance — a calculation, not financial advice."
        storageKey="forecast:afford" delay={0.15}>
        <form onSubmit={checkAfford} className="flex flex-col gap-2.5 sm:flex-row">
          <input className="input" inputMode="decimal" placeholder="Amount (₹)"
            value={amount} onChange={(e) => setAmount(e.target.value)}
            aria-label="Purchase amount in rupees" />
          <input className="input sm:max-w-[170px]" type="date" value={target} min={tomorrow}
            onChange={(e) => setTarget(e.target.value)} aria-label="Target date (optional)" />
          <button type="submit" className="btn-primary shrink-0"
            disabled={affBusy || !parseFloat(amount.replace(/,/g, ""))}>
            {affBusy ? "Checking…" : "Check"}
          </button>
        </form>
        {affErr && <p className="mt-3 text-sm text-down">{affErr}</p>}

        {aff && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
            className="mt-4 space-y-4">
            <div className={clsx("flex items-center gap-2.5 rounded-xl p-3.5 text-sm font-medium",
              aff.covers_purchase ? "bg-up/10 text-up" : "bg-down/10 text-down")}>
              {aff.covers_purchase ? <CheckCircle2 size={17} /> : <XCircle size={17} />}
              {aff.covers_purchase
                ? `Covered — your projected balance stays positive with ${inr(aff.buffer_minor)} to spare.`
                : `Shortfall — you'd be about ${inr(-aff.buffer_minor)} short by ${fdate(aff.target_date)}.`}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <MiniStat label="Today" value={inr(aff.current_balance_minor)} />
              <MiniStat label={`Before · ${fdate(aff.target_date)}`}
                value={inr(aff.projected_balance_before_minor)} />
              <MiniStat label="After purchase"
                value={inr(aff.projected_balance_after_minor)}
                tone={aff.projected_balance_after_minor < 0 ? "down" : undefined} />
            </div>

            {aff.goals && aff.goals.length > 0 && (
              <div className="space-y-1">
                {aff.goals.map((g, i) => (
                  <p key={i} className="text-xs text-muted">
                    Goal “{g.goal}” {g.note}
                  </p>
                ))}
              </div>
            )}

            <div className="space-y-1.5 border-t border-border pt-3">
              {aff.assumptions.map((a, i) => (
                <p key={i} className="flex items-start gap-2 text-xs text-muted">
                  <Info size={12} className="mt-0.5 shrink-0" /> {a}
                </p>
              ))}
            </div>
          </motion.div>
        )}
      </Section>
    </div>
  );
}

function TimelineRow({ dot, title, sub, amount, balance, strong, italic, amountClass }: {
  dot: string; title: string; sub?: string; amount: string; balance?: string;
  strong?: boolean; italic?: boolean; amountClass?: string;
}) {
  return (
    <div className="relative flex items-center justify-between gap-3 py-2.5 pl-5">
      <span className={clsx("absolute -left-[5px] top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full", dot)} />
      <div className="min-w-0">
        <div className={clsx("truncate text-[14px]",
          strong ? "font-semibold" : "font-medium", italic && "italic text-muted")}>
          {title}
        </div>
        {sub && <div className="text-xs text-muted">{sub}</div>}
      </div>
      <div className="text-right">
        <div className={clsx("tnum text-[15px]",
          strong ? "font-semibold" : "font-medium", amountClass)}>
          {amount}
        </div>
        {balance && <div className="tnum text-[11px] text-muted">→ {balance}</div>}
      </div>
    </div>
  );
}

function MiniStat({ label, value, tone }:
  { label: string; value: string; tone?: "down" }) {
  return (
    <div className="rounded-xl bg-ink/[0.03] p-3 dark:bg-white/5">
      <div className="truncate text-[11px] font-medium uppercase tracking-wider text-muted">
        {label}
      </div>
      <div className={clsx("tnum mt-0.5 text-[15px] font-semibold",
        tone === "down" && "text-down")}>
        {value}
      </div>
    </div>
  );
}

function BalanceTip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="card px-3 py-2 text-xs shadow-lift">
      <div className="text-muted">{p.date ? fdate(p.date) : ""}{p.label ? ` · ${p.label}` : ""}</div>
      <div className="tnum mt-0.5 font-medium">{inr(payload[0].value)}</div>
    </div>
  );
}
