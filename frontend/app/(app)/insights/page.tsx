"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip,
} from "recharts";
import { api, MonthlySummary } from "@/lib/api";
import { inr, fdate } from "@/lib/format";
import {
  ChevronLeft, ChevronRight, Sparkles, TrendingUp, TrendingDown,
  CalendarClock, PieChart, PiggyBank, AlertTriangle, ReceiptText,
} from "lucide-react";
import { Doodle } from "@/components/Doodles";
import { Section, useToast, errMsg } from "@/components/ui";
import clsx from "clsx";

interface WeeklySummary {
  week_start: string; spent_minor: number; prev_week_minor: number;
  avg_week_minor: number; vs_avg_minor: number;
  daily: { date: string; total_minor: number }[];
  categories: { category: string; total_minor: number; count: number; color: string }[];
}
interface Insight { kind: string; title: string; data: Record<string, any> }
type Anomaly = { id: string; merchant: string; amount_minor: number;
  occurred_on: string; median_minor?: number };

const INSIGHT_ICON: Record<string, any> = {
  category_change: TrendingUp, new_category: Sparkles,
  upcoming: CalendarClock, savings_rate: PiggyBank, budget: PieChart,
};

function insightDetail(d: Record<string, any>): string | null {
  if (!d) return null;
  if (d.current_minor != null && d.prev_minor != null)
    return `${inr(d.current_minor)} vs ${inr(d.prev_minor)} last month`;
  if (d.total_minor != null)
    return d.count ? `${inr(d.total_minor)} across ${d.count} payments`
                   : inr(d.total_minor);
  if (d.minor != null) return `${inr(d.minor)} so far`;
  return null;
}

export default function InsightsPage() {
  const { toast } = useToast();
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() + 1 });
  const [view, setView] = useState<"month" | "week">("month");
  const [sum, setSum] = useState<MonthlySummary | null>(null);
  const [weekly, setWeekly] = useState<WeeklySummary | null>(null);
  const [insights, setInsights] = useState<Insight[]>([]);
  const [insLoaded, setInsLoaded] = useState(false);

  const isCurrent = ym.y === now.getFullYear() && ym.m === now.getMonth() + 1;
  const monthLabel = `${new Date(ym.y, ym.m - 1).toLocaleString("en-IN", { month: "long" })} ${ym.y}`;

  function shift(d: number) {
    setYm((p) => {
      let m = p.m + d, y = p.y;
      if (m < 1) { m = 12; y--; }
      if (m > 12) { m = 1; y++; }
      return { y, m };
    });
  }

  useEffect(() => {
    let live = true;
    setSum(null);
    api.get<MonthlySummary>(`/api/dashboard/monthly?year=${ym.y}&month=${ym.m}`)
      .then((s) => live && setSum(s))
      .catch((e) => live && toast(errMsg(e, "Couldn't load this month"), "err"));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ym]);

  useEffect(() => {
    Promise.allSettled([
      api.get<WeeklySummary>("/api/dashboard/weekly").then(setWeekly),
      api.get<{ insights: Insight[] }>("/api/insights")
        .then((r) => setInsights(r.insights || [])),
    ]).then((rs) => {
      setInsLoaded(true);
      if (rs.some((r) => r.status === "rejected")) toast("Couldn't load some data", "err");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const daily = useMemo(
    () => (sum?.daily || []).map((d) => ({ ...d, day: Number(d.date.slice(8, 10)) })),
    [sum]);
  const weekDaily = useMemo(
    () => (weekly?.daily || []).map((d) => ({
      ...d, day: new Date(d.date + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short" }),
    })), [weekly]);
  const catTotal = sum?.categories.reduce((a, c) => a + c.total_minor, 0) || 0;
  const anomalies = (sum?.anomalies || []) as Anomaly[];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="h-title flex items-center gap-2"><Doodle name="plant" size={20} className="text-accent" /> Insights</h1>
        <div className="flex rounded-xl border border-border p-0.5">
          {(["month", "week"] as const).map((v) => (
            <button key={v} onClick={() => setView(v)}
              className={clsx("rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition",
                view === v ? "bg-ink/[0.07] text-ink dark:bg-white/10"
                           : "text-muted hover:text-ink")}>
              {v === "month" ? "Month" : "This week"}
            </button>
          ))}
        </div>
      </div>

      {/* ai insights — skeleton keeps layout stable while it loads */}
      {!insLoaded ? (
        <div className="card p-5">
          <div className="skel h-4 w-24" />
          <div className="mt-3 flex gap-3">
            <div className="skel h-24 flex-1" />
            <div className="skel h-24 flex-1" />
            <div className="skel hidden h-24 flex-1 lg:block" />
          </div>
        </div>
      ) : insights.length > 0 && (
        <Section icon={<Sparkles size={15} className="text-accent" />}
          title="For you" storageKey="insights:foryou"
          badge={<span className="chip bg-accent/10 text-accent">{insights.length}</span>}>
          <div className="-mx-2 flex snap-x snap-mandatory gap-3 overflow-x-auto px-2 pb-1 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 lg:grid-cols-3">
            {insights.slice(0, 6).map((ins, i) => (
              <InsightCard key={i} insight={ins} index={i} />
            ))}
          </div>
        </Section>
      )}

      {view === "week" ? (
        <WeekView weekly={weekly} daily={weekDaily} />
      ) : (
        <>
          {/* month nav */}
          <div className="flex items-center justify-between">
            <button onClick={() => shift(-1)} aria-label="Previous month"
              className="btn-ghost !p-2"><ChevronLeft size={18} /></button>
            <div className="text-[15px] font-medium">{monthLabel}</div>
            <button onClick={() => shift(1)} disabled={isCurrent} aria-label="Next month"
              className="btn-ghost !p-2"><ChevronRight size={18} /></button>
          </div>

          {!sum ? (
            <div className="space-y-4">
              <div className="card h-24 animate-pulse" />
              <div className="card h-52 animate-pulse" />
              <div className="card h-40 animate-pulse" />
            </div>
          ) : (
            <>
              {/* stat row */}
              <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                className="card p-6">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <Stat label="Income" value={inr(sum.income_minor)} tone="up" />
                  <Stat label="Spent" value={inr(sum.spent_minor)} />
                  <Stat label="Saved" value={inr(sum.saved_minor)}
                    tone={sum.saved_minor < 0 ? "down" : undefined} />
                  <Stat label="Savings rate"
                    value={sum.savings_rate != null ? `${sum.savings_rate}%` : "—"} />
                </div>
                {sum.spent_change_pct != null && (
                  <div className="mt-4">
                    <span className={clsx("chip",
                      sum.spent_change_pct > 0 ? "bg-down/10 text-down" : "bg-up/10 text-up")}>
                      {sum.spent_change_pct > 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                      You spent {Math.abs(sum.spent_change_pct)}%&nbsp;
                      {sum.spent_change_pct > 0 ? "more" : "less"} than last month
                    </span>
                  </div>
                )}
              </motion.section>

              {/* spending over the month */}
              <Section icon={<TrendingUp size={16} className="text-accent" />}
                title="Daily spending" subtitle="Which days did the money go out?"
                storageKey="insights:daily" delay={0.05}>
                {daily.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted">No spending recorded this month.</p>
                ) : (
                  <div className="h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={daily} margin={{ top: 6, right: 4, left: 4, bottom: 0 }}>
                        <defs>
                          <linearGradient id="spendFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="rgb(var(--accent))" stopOpacity={0.28} />
                            <stop offset="100%" stopColor="rgb(var(--accent))" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <XAxis dataKey="day" axisLine={false} tickLine={false} tickMargin={6}
                          tick={{ fontSize: 11, fill: "rgb(var(--muted))" }} />
                        <YAxis hide domain={[0, "dataMax"]} />
                        <Tooltip content={<SpendTip />}
                          cursor={{ stroke: "rgb(var(--border))" }} />
                        <Area type="monotone" dataKey="total_minor"
                          stroke="rgb(var(--accent))" strokeWidth={2}
                          fill="url(#spendFill)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Section>

              {/* where it went */}
              <Section icon={<PieChart size={16} className="text-accent" />}
                title="Where it went" subtitle="Share of this month's spending"
                storageKey="insights:categories" delay={0.1}>
                {sum.categories.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted">Nothing categorized yet.</p>
                ) : (
                  <div className="space-y-3.5">
                    {sum.categories.map((c, i) => {
                      const pct = catTotal ? Math.round((c.total_minor / catTotal) * 100) : 0;
                      return (
                        <div key={c.category}>
                          <div className="flex items-center justify-between gap-3 text-[14px]">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ background: c.color }} />
                              <span className="truncate font-medium">{c.category}</span>
                              <span className="text-xs text-muted">{c.count}×</span>
                            </div>
                            <div className="flex items-baseline gap-2">
                              <span className="text-xs text-muted">{pct}%</span>
                              <span className="tnum font-medium">{inr(c.total_minor)}</span>
                            </div>
                          </div>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink/[0.05] dark:bg-white/[0.07]">
                            <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }}
                              transition={{ duration: 0.6, delay: i * 0.04 }}
                              className="h-full rounded-full" style={{ background: c.color }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Section>

              {/* anomalies */}
              {anomalies.length > 0 && (
                <Section icon={<AlertTriangle size={15} className="text-down" />}
                  title="Unusual spends" subtitle="Much higher than what you usually pay"
                  storageKey="insights:anomalies" delay={0.15}
                  badge={<span className="chip bg-down/10 text-down">{anomalies.length}</span>}
                  className="border-down/25 bg-down/[0.04]">
                  <div className="-mt-2 divide-y divide-down/15">
                    {anomalies.map((a) => (
                      <Link key={a.id} href="/activity"
                        className="flex items-center justify-between gap-3 py-2.5 transition hover:opacity-80">
                        <div className="min-w-0">
                          <div className="truncate text-[14px] font-medium">
                            {a.merchant || "Transaction"}
                          </div>
                          <div className="text-xs text-muted">
                            {fdate(a.occurred_on)}
                            {a.median_minor ? ` · typical ~${inr(a.median_minor)}` : " · much higher than usual"}
                          </div>
                        </div>
                        <div className="tnum text-[15px] font-medium text-down">
                          {inr(a.amount_minor)}
                        </div>
                      </Link>
                    ))}
                  </div>
                </Section>
              )}

              {/* largest */}
              {sum.largest.length > 0 && (
                <Section icon={<ReceiptText size={16} className="text-accent" />}
                  title="Largest transactions" storageKey="insights:largest" delay={0.2}
                  action={<Link href="/activity" className="text-sm text-accent">All activity</Link>}>
                  <div className="-mt-2 divide-y divide-border">
                    {sum.largest.map((t) => (
                      <Link key={t.id} href="/activity"
                        className="flex items-center justify-between gap-3 py-2.5 transition hover:bg-ink/[0.02] dark:hover:bg-white/[0.03]">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink/[0.04] text-muted dark:bg-white/5">
                            <ReceiptText size={15} />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-[14px] font-medium">
                              {t.merchant || "Transaction"}
                            </div>
                            <div className="text-xs text-muted">{fdate(t.occurred_on)}</div>
                          </div>
                        </div>
                        <div className="tnum text-[15px] font-medium">{inr(t.amount_minor)}</div>
                      </Link>
                    ))}
                  </div>
                </Section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function WeekView({ weekly, daily }:
  { weekly: WeeklySummary | null;
    daily: { date: string; total_minor: number; day: string }[] }) {
  if (!weekly)
    return <div className="card h-40 animate-pulse" />;
  return (
    <Section title="This week" subtitle={`since ${fdate(weekly.week_start)}`}
      storageKey="insights:week" className="!p-6">
      <div className="tnum -mt-2 text-[32px] font-semibold tracking-tight">
        {inr(weekly.spent_minor)}
      </div>
      <div className="mt-1 text-sm text-muted">
        Weekly average <span className="tnum font-medium text-ink">{inr(weekly.avg_week_minor)}</span>
        {" · "}last week <span className="tnum font-medium text-ink">{inr(weekly.prev_week_minor)}</span>
      </div>
      <div className="mt-3">
        {weekly.vs_avg_minor > 0 ? (
          <span className="chip bg-up/10 text-up">
            <TrendingDown size={13} />
            You&rsquo;re spending {inr(weekly.vs_avg_minor)} less than your weekly average
          </span>
        ) : weekly.vs_avg_minor < 0 ? (
          <span className="chip bg-down/10 text-down">
            <TrendingUp size={13} />
            You&rsquo;re spending {inr(-weekly.vs_avg_minor)} more than your weekly average
          </span>
        ) : (
          <span className="chip bg-ink/5 text-muted">Right on your weekly average</span>
        )}
      </div>
      {daily.length > 0 && (
        <div className="mt-4 h-32">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={daily} margin={{ top: 6, right: 4, left: 4, bottom: 0 }}>
              <defs>
                <linearGradient id="weekFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgb(var(--accent))" stopOpacity={0.25} />
                  <stop offset="100%" stopColor="rgb(var(--accent))" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <XAxis dataKey="day" axisLine={false} tickLine={false} tickMargin={6}
                tick={{ fontSize: 11, fill: "rgb(var(--muted))" }} />
              <YAxis hide domain={[0, "dataMax"]} />
              <Tooltip content={<SpendTip />} cursor={{ stroke: "rgb(var(--border))" }} />
              <Area type="monotone" dataKey="total_minor" stroke="rgb(var(--accent))"
                strokeWidth={2} fill="url(#weekFill)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </Section>
  );
}

function InsightCard({ insight, index }: { insight: Insight; index: number }) {
  const Icon = INSIGHT_ICON[insight.kind] || Sparkles;
  const detail = insightDetail(insight.data);
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05 }}
      className="card min-w-[240px] snap-start p-4 md:min-w-0">
      <div className="flex items-start gap-2.5">
        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent">
          <Icon size={15} />
        </div>
        <div className="min-w-0">
          <p className="text-[13.5px] font-medium leading-snug">{insight.title}</p>
          {detail && <p className="tnum mt-1 text-xs text-muted">{detail}</p>}
        </div>
      </div>
    </motion.div>
  );
}

function Stat({ label, value, tone }:
  { label: string; value: string; tone?: "up" | "down" }) {
  return (
    <div>
      <div className="label">{label}</div>
      <div className={clsx("tnum mt-0.5 text-[18px] font-semibold",
        tone === "up" && "text-up", tone === "down" && "text-down")}>
        {value}
      </div>
    </div>
  );
}

function SpendTip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="card px-3 py-2 text-xs shadow-lift">
      <div className="text-muted">{p.date ? fdate(p.date) : ""}</div>
      <div className="tnum mt-0.5 font-medium">{inr(payload[0].value)}</div>
    </div>
  );
}
