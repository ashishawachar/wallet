"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence, useReducedMotion, animate } from "framer-motion";
import { api, Account, MonthlySummary, Momentum, TimelineItem, CopilotSnapshot } from "@/lib/api";
import { inr, fdate } from "@/lib/format";
import { ArrowUpRight, ArrowDownRight, MessageCircle, ChevronRight, ChevronDown, CreditCard, Landmark, Banknote, Flame, Award, Lock, Settings2, ArrowUp, ArrowDown, MoveHorizontal, EyeOff, Eye, ShieldCheck, Sparkles, CalendarClock, AlertTriangle, TrendingUp } from "lucide-react";
import { loadLayout, saveLayout, resetLayout, DEFAULT_ORDER, SECTION_RULES, type DashLayout, type SectionId } from "@/lib/dashLayout";
import { useTheme } from "@/components/ThemeProvider";
import { ThemeMark } from "@/components/ThemeMarks";
import { Doodle } from "@/components/Doodles";
import { ChallengesCard } from "@/components/Challenges";
import { InsightsFeed } from "@/components/InsightsFeed";
import { SplitIcon } from "@/components/Icons";
import { useToast } from "@/components/ui";
import { AreaChart, Area, ResponsiveContainer } from "recharts";
import clsx from "clsx";

const ACCT_ICON: Record<string, any> = {
  credit_card: CreditCard, cash: Banknote,
};
const ACCT_GRADIENT = [
  "from-indigo-500 to-violet-600", "from-teal-500 to-emerald-600",
  "from-rose-500 to-pink-600", "from-amber-500 to-orange-600",
  "from-sky-500 to-blue-600", "from-fuchsia-500 to-purple-600",
];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function useCountUp(target: number | null | undefined) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (target == null) return;
    const ctrl = animate(0, target, {
      duration: 0.9, ease: [0.22, 1, 0.36, 1],
      onUpdate: (x) => setV(Math.round(x)),
    });
    return () => ctrl.stop();
  }, [target]);
  return v;
}

interface Owed {
  outstanding_minor: number;
  you_owe_minor: number;
  outstanding: { name: string; share_minor: number }[];
}

const QUICK_ACTIONS: { label: string; doodle?: string; icon?: "split"; href?: string; qa?: boolean; pop: string }[] = [
  { label: "Add expense", doodle: "coin", qa: true, pop: "pop-1" },
  { label: "Ask the AI", doodle: "sparkle", href: "/chat", pop: "pop-4" },
  { label: "Split a bill", icon: "split", href: "/people", pop: "pop-2" },
  { label: "Scan receipt", doodle: "receipt", href: "/chat", pop: "pop-3" },
];

export default function WalletPage() {
  const { theme, style } = useTheme();
  const { toast } = useToast();
  const [user, setUser] = useState<any>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [sum, setSum] = useState<MonthlySummary | null>(null);
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [mom, setMom] = useState<Momentum | null>(null);
  const [owed, setOwed] = useState<Owed | null>(null);
  const [co, setCo] = useState<CopilotSnapshot | null>(null);
  const router = useRouter();
  const [panel, setPanel] = useState<"badges" | "streak" | "xp" | null>(null);
  const [freezeBusy, setFreezeBusy] = useState(false);
  async function buyFreeze() {
    if (freezeBusy) return;
    setFreezeBusy(true);
    try {
      await api.post("/api/stats/freeze", {});
      setMom(await api.get<Momentum>("/api/stats/momentum"));
      toast("Streak freeze added — one missed day is covered", "ok");
    } catch (e: any) {
      toast(e?.message || "Not enough XP for a freeze", "err");
    } finally { setFreezeBusy(false); }
  }
  const cashCount = useCountUp(sum?.cash_minor);
  const reduce = useReducedMotion();

  useEffect(() => {
    Promise.allSettled([
      api.get<any>("/api/auth/me").then(setUser),
      api.get<Account[]>("/api/accounts").then(setAccounts),
      api.get<MonthlySummary>("/api/dashboard/monthly").then(setSum),
      api.get<TimelineItem[]>("/api/timeline?days_back=10&days_forward=15").then(setTimeline),
      api.get<Momentum>("/api/stats/momentum").then(setMom),
      api.get<Owed>("/api/shared-expenses").then(setOwed),
      api.get<CopilotSnapshot>("/api/copilot").then(setCo),
    ]).then((rs) => {
      if (rs.some((r) => r.status === "rejected")) toast("Couldn't load some data", "err");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const first = (user?.full_name || "there").split(" ")[0];
  const upcoming = timeline.filter((t) => t.status === "scheduled").slice(0, 3);
  const recent = timeline.filter((t) => t.status === "actual").slice(0, 5);
  const topOwer = owed?.outstanding?.[0];

  const [editing, setEditing] = useState(false);
  const [layout, setLayout] = useState<DashLayout>({ order: [...DEFAULT_ORDER], hidden: [], wide: [] });
  useEffect(() => { setLayout(loadLayout()); }, []);
  const update = (fn: (l: DashLayout) => DashLayout) =>
    setLayout((l) => { const n = fn(l); saveLayout(n); return n; });
  const move = (id: SectionId, dir: -1 | 1) => update((l) => {
    const order = [...l.order];
    const i = order.indexOf(id), j = i + dir;
    if (j < 0 || j >= order.length) return l;
    [order[i], order[j]] = [order[j], order[i]];
    return { ...l, order };
  });
  const toggleHide = (id: SectionId) => update((l) => ({
    ...l, hidden: l.hidden.includes(id)
      ? l.hidden.filter((x) => x !== id) : [...l.hidden, id] }));
  const toggleWide = (id: SectionId) => update((l) => ({
    ...l, wide: l.wide.includes(id)
      ? l.wide.filter((x) => x !== id) : [...l.wide, id] }));
  const resetAll = () => update(() => {
    resetLayout();
    return { order: [...DEFAULT_ORDER], hidden: [], wide: [] };
  });

  const SPAN: Record<SectionId, string> = {
    hero: "sm:col-span-2 lg:row-span-2 lg:self-stretch",
    copilot: "sm:col-span-2 lg:col-span-4",
    momentum: "sm:col-span-2", owed: "", youowe: "",
    challenges: "sm:col-span-2 lg:col-span-4",
    quick: "sm:col-span-2", cards: "sm:col-span-2",
    month: "sm:col-span-2", upcoming: "sm:col-span-2",
    recent: "sm:col-span-2 lg:col-span-4",
  };
  const w = (id: SectionId) => clsx("relative",
    layout.wide.includes(id)
      ? ((id === "owed" || id === "youowe") ? "sm:col-span-2" : "sm:col-span-2 lg:col-span-4")
      : SPAN[id]);
  const o = (id: SectionId) => layout.order.indexOf(id);

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between px-1">
        <div>
          <p className="text-muted text-[15px]">{greeting()},</p>
          <h1 className="font-display text-[34px] font-semibold tracking-tight">{first}</h1>
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={() => setEditing((v) => !v)} aria-label="Customize dashboard"
            aria-pressed={editing}
            className={clsx("btn-ghost !p-2.5", editing ? "text-accent" : "text-muted")}>
            <Settings2 size={17} />
          </button>
          <Link href="/chat" className="btn-primary rounded-full !px-4">
            <MessageCircle size={16} /> Ask
          </Link>
        </div>
      </div>

      {/* customize toolbar */}
      <AnimatePresence initial={false}>
        {editing && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="card mb-4 flex items-center gap-2 border-accent/40 px-4 py-2.5 text-[13px]">
              <Settings2 size={15} className="shrink-0 text-accent" />
              <span className="font-medium">Customizing</span>
              <span className="hidden text-muted sm:inline">— move, hide or widen sections</span>
              <button onClick={resetAll} className="btn-ghost ml-auto !px-2.5 !py-1 text-xs text-muted">
                Reset to standard
              </button>
              <button onClick={() => setEditing(false)}
                className="btn-primary !rounded-full !px-3.5 !py-1.5 text-xs">Done</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* bento grid — standard stretch: every row's cards share a height.
          The only expandable in-row card (momentum) stretches the hero,
          which is built to fill. Cards below get h-full so content fills.
          grid-flow-dense lets later sections backfill the space beside
          the 2x2 hero instead of leaving a hole when neighbours are
          hidden or reordered. */}
      <div className="grid grid-flow-dense grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">

        {/* balance hero — 2x2 */}
        <div className={w("hero")} style={{ order: o("hero") }}>
        <EditBar id="hero" editing={editing} move={move} toggleWide={toggleWide} toggleHide={toggleHide} />
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          className="card relative h-full overflow-hidden p-6">
          <div className="gradient-orb pointer-events-none absolute inset-0" />
          <div className="relative flex h-full flex-col">
            <div className="label">Total balance</div>
            <div className="tnum font-display hero-amount mt-1 text-[48px] font-semibold tracking-tight sm:text-[60px]">
              <motion.span key={sum ? "val" : "empty"} className="inline-block"
                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease: "easeOut" }}>
                {sum ? inr(cashCount) : "—"}
              </motion.span>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
              {sum && sum.debt_minor > 0 && (
                <span className="text-muted">Credit due <span className="tnum font-medium text-down">{inr(sum.debt_minor)}</span></span>
              )}
              {sum && (
                <span className="text-muted">Net worth <span className="tnum font-medium text-ink">{inr(sum.net_worth_minor)}</span></span>
              )}
            </div>
            {/* mini daily-spend sparkline — fills the hero's middle space */}
            {sum && sum.daily.length > 1 && (
              <div className="pointer-events-none -mx-2 my-auto h-16 min-h-[56px] sm:h-20">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={sum.daily} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="heroSpend" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="rgb(var(--accent))" stopOpacity={0.25} />
                        <stop offset="100%" stopColor="rgb(var(--accent))" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <Area type="monotone" dataKey="total_minor" stroke="rgb(var(--accent))"
                      strokeWidth={2} fill="url(#heroSpend)" isAnimationActive={!reduce} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
            <div className="mt-auto flex items-end justify-between pt-4">
              <div className="text-[12px] text-muted">
                {sum ? `${sum.month_name} · ${accounts.length} accounts` : ""}
              </div>
              <ThemeMark themeId={theme.id} size={64}
                className={style === "doodle" ? "rotate-12 text-accent/40" : "text-accent/20"} />
            </div>
          </div>
          <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-accent/10 blur-2xl" />
          <div className="doodle-only pointer-events-none absolute bottom-20 right-24 rotate-[-8deg] text-ink/10 dark:text-white/10">
            <Doodle name="coin" size={30} />
          </div>
        </motion.section>
        </div>

        {/* momentum — streak + level + badges */}
        {mom && !layout.hidden.includes("momentum") && (
        <div className={w("momentum")} style={{ order: o("momentum") }}>
        <EditBar id="momentum" editing={editing} move={move} toggleWide={toggleWide} toggleHide={toggleHide} />
          <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.04 }} className="card flex h-full flex-col p-5">
            <div className="flex w-full items-center gap-4">
              {mom.streak_days > 0 && (
                <button onClick={() => setPanel((p) => p === "streak" ? null : "streak")}
                  aria-expanded={panel === "streak"} aria-label="Streak details"
                  title="Tap for streak details"
                  className="flex items-center gap-2 rounded-xl px-1.5 py-1 -ml-1.5 transition hover:bg-ink/[0.04] dark:hover:bg-white/5">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-accent/10 text-accent">
                    <Flame size={18} />
                  </div>
                  <div className="leading-tight text-left">
                    <div className="tnum stat-hero">{mom.streak_days}</div>
                    <div className="text-[11px] text-muted">day streak</div>
                  </div>
                  <ChevronDown size={13}
                    className={clsx("text-muted transition-transform",
                      panel === "streak" && "rotate-180")} />
                </button>
              )}
              <button onClick={() => setPanel((p) => p === "badges" ? null : "badges")}
                aria-expanded={panel === "badges"}
                className="flex min-w-0 flex-1 items-center gap-4 rounded-xl px-1.5 py-1 text-left transition hover:bg-ink/[0.04] dark:hover:bg-white/5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[14px] font-medium">Level {mom.level}</span>
                    <span className="tnum text-[11px] text-muted">
                      {mom.xp_progress}/{mom.xp_needed} XP
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink/[0.06] dark:bg-white/10">
                    <motion.div className="h-full rounded-full bg-accent"
                      initial={{ width: reduce ? undefined : 0 }}
                      animate={{ width: `${xpPct(mom)}%` }}
                      transition={{ duration: reduce ? 0 : 0.6, ease: "easeOut" }} />
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 text-muted">
                  <Award size={15} />
                  <span className="tnum text-[13px] font-medium">
                    {mom.unlocked_count}/{mom.badges.length}
                  </span>
                  <ChevronDown size={14}
                    className={clsx("transition-transform",
                      panel === "badges" && "rotate-180")} />
                </div>
              </button>
            </div>
            {/* XP economy — spendable balance + streak freeze (tap for why) */}
            <div className="mt-2.5 flex items-center justify-between gap-2 text-[12px]">
              <button onClick={() => setPanel((p) => p === "xp" ? null : "xp")}
                aria-expanded={panel === "xp"} aria-label="Why you earned XP"
                title="XP comes from healthy money habits — tap for the breakdown"
                className="flex min-w-0 items-center gap-1.5 rounded-lg -ml-1 px-1 py-0.5 text-muted transition hover:bg-ink/[0.04] dark:hover:bg-white/5">
                <ShieldCheck size={14}
                  className={clsx("shrink-0", (mom.streak_freezes ?? 0) > 0 && "text-accent")} />
                <span className="truncate">
                  {(mom.streak_freezes ?? 0) > 0
                    ? `${mom.streak_freezes} freeze${mom.streak_freezes > 1 ? "s" : ""}${mom.freezes_used ? ` · ${mom.freezes_used} shielding today` : " ready"}`
                    : "No streak freeze"}
                  {" · "}<span className="tnum">{mom.spendable_xp}</span> XP to spend
                </span>
                <ChevronDown size={12}
                  className={clsx("shrink-0 transition-transform",
                    panel === "xp" && "rotate-180")} />
              </button>
              <button onClick={buyFreeze}
                disabled={freezeBusy || (mom.spendable_xp ?? 0) < (mom.freeze_cost ?? 500)}
                title="A freeze patches one missed day so your streak survives"
                className="chip shrink-0 border border-border text-muted transition hover:border-accent hover:text-accent disabled:opacity-40">
                {freezeBusy ? "…" : `Freeze · ${mom.freeze_cost ?? 500} XP`}
              </button>
            </div>
            <AnimatePresence initial={false}>
              {panel === "streak" && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: reduce ? 0 : 0.25 }}
                  className="overflow-hidden">
                  <div className="mt-3 border-t border-border pt-3">
                    {/* 14-day activity strip */}
                    <div className="flex items-end gap-1" role="list"
                      aria-label="Last 14 days of activity">
                      {mom.recent_days?.map((d) => (
                        <div key={d.date} role="listitem"
                          title={`${fdate(d.date)}${d.on ? " — logged" : d.frozen ? " — freeze covered" : " — missed"}`}
                          className={clsx("h-6 w-6 rounded-md border",
                            d.on ? "border-accent bg-accent"
                            : d.frozen ? "border-dashed border-sky-400 bg-sky-400/20"
                            : "border-border bg-ink/[0.03] dark:bg-white/5")} />
                      ))}
                    </div>
                    <div className="mt-2 flex items-center gap-3 text-[10px] text-muted">
                      <span className="flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-[4px] border border-accent bg-accent" /> logged
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-[4px] border border-dashed border-sky-400 bg-sky-400/20" /> frozen
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-[4px] border border-border bg-ink/[0.03] dark:bg-white/5" /> missed
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted">
                      <span>Best <span className="tnum font-semibold text-ink">{mom.streak_best}</span> days</span>
                      <span>This week <span className="tnum font-semibold text-ink">{mom.week_active}/7</span></span>
                      {(mom.budget_streak_months ?? 0) >= 2 && (
                        <span className="flex items-center gap-1 text-accent">
                          <Flame size={12} />
                          Budget streak <span className="tnum font-semibold">{mom.budget_streak_months}</span> months
                        </span>
                      )}
                      {(mom.streak_freezes ?? 0) > 0 && (
                        <span className="flex items-center gap-1 text-sky-500">
                          <ShieldCheck size={12} />
                          {mom.freezes_used > 0
                            ? `${mom.freezes_used} freeze${mom.freezes_used > 1 ? "s" : ""} shielding this streak`
                            : `${mom.streak_freezes} freeze${mom.streak_freezes > 1 ? "s" : ""} ready`}
                        </span>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
              {panel === "badges" && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: reduce ? 0 : 0.25 }}
                  className="overflow-hidden">
                  <div className="mt-3 grid gap-1.5 border-t border-border pt-3 sm:grid-cols-2">
                    {mom.badges.map((b) => (
                      <div key={b.id}
                        className={clsx(
                          "flex items-center gap-2.5 rounded-xl border border-border px-3 py-2",
                          !b.unlocked && "opacity-45")}>
                        {b.unlocked
                          ? <Award size={15} className="shrink-0 text-accent" />
                          : <Lock size={15} className="shrink-0 text-muted" />}
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-medium">{b.title}</div>
                          <div className="truncate text-[11px] text-muted">{b.desc}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
              {panel === "xp" && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: reduce ? 0 : 0.25 }}
                  className="overflow-hidden">
                  <div className="mt-3 border-t border-border pt-3">
                    <div className="mb-2 text-[11px] text-muted">
                      XP comes from healthy money habits — budgets kept, savings
                      milestones, bills paid on time.
                    </div>
                    {(mom.recent_xp ?? []).length === 0 && (
                      <div className="text-[12px] text-muted">
                        Nothing yet — keep a budget under its cap this month.
                      </div>
                    )}
                    <div className="grid gap-1">
                      {(mom.recent_xp ?? []).map((e, i) => (
                        <div key={`${e.kind}-${e.at}-${i}`}
                          className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-[12px] odd:bg-ink/[0.03] dark:odd:bg-white/5">
                          <span className="min-w-0 truncate">{e.reason}</span>
                          <span className="flex shrink-0 items-baseline gap-2 text-muted">
                            <span className="tnum font-semibold text-accent">+{e.xp}</span>
                            <span className="text-[10px]">{e.at.slice(5)}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.section>
        </div>
        )}

        {/* copilot — proactive intelligence strip */}
        {!layout.hidden.includes("copilot") && co &&
          (co.today.length > 0 || co.recommendations.length > 0) && (
        <div className={w("copilot")} style={{ order: o("copilot") }}>
        <EditBar id="copilot" editing={editing} move={move} toggleWide={toggleWide} toggleHide={toggleHide} />
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }} className="card h-full p-5">
          <div className="label flex items-center gap-1.5">
            <Sparkles size={14} className="text-accent" /> {theme.persona || "Copilot"}
            <span className="ml-auto text-[11px] font-normal text-muted">
              {co.today.length > 0 ? "Today" : "This month"}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
            {co.today.map((t, i) => (
              <span key={i} className="flex items-center gap-1.5 text-[13px]">
                {t.kind === "unusual"
                  ? <AlertTriangle size={13} className="text-amber-500" />
                  : t.kind === "bill"
                  ? <CalendarClock size={13} className="text-accent" />
                  : <TrendingUp size={13} className="text-muted" />}
                {t.text}
              </span>
            ))}
            <span className="text-[12px] text-muted">
              Spent {inr(co.month.spent_minor)} · saved {inr(co.month.saved_minor)}
              {co.month.budget_util_pct != null && ` · budgets ${co.month.budget_util_pct}%`}
              {` · month-end ~${inr(co.month.projected_end_minor)}`}
            </span>
          </div>
          {co.recommendations.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
              {co.recommendations.slice(0, 2).map((r) => (
                <button key={r.id} title={r.detail}
                  onClick={() => router.push(`/chat?ask=${encodeURIComponent(r.action.prompt)}`)}
                  className="btn-outline !rounded-full !px-3 !py-1.5 text-[12px]">
                  {r.action.label}
                </button>
              ))}
            </div>
          )}
        </motion.section>
        </div>
        )}

        {/* owed tiles */}
        {!layout.hidden.includes("owed") && (
        <div className={w("owed")} style={{ order: o("owed") }}>
        <EditBar id="owed" editing={editing} move={move} toggleWide={toggleWide} toggleHide={toggleHide} />
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.06 }} className="card lift h-full p-5">
          <Link href="/people" className="block">
            <div className="label flex items-center gap-1.5">
              <Doodle name="handshake" size={14} className="text-accent" /> Owed to you
            </div>
            <div className="tnum mt-1 stat-hero text-up">
              {inr(owed?.outstanding_minor ?? 0)}
            </div>
            <div className="mt-1 truncate text-[12px] text-muted">
              {topOwer ? `${topOwer.name} owes ${inr(topOwer.share_minor)}` : "All squared away"}
            </div>
          </Link>
        </motion.section>
        </div>
        )}
        {!layout.hidden.includes("youowe") && (
        <div className={w("youowe")} style={{ order: o("youowe") }}>
        <EditBar id="youowe" editing={editing} move={move} toggleWide={toggleWide} toggleHide={toggleHide} />
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }} className="card lift h-full p-5">
          <Link href="/people" className="block">
            <div className="label flex items-center gap-1.5">
              <Doodle name="key" size={14} className="text-muted" /> You owe
            </div>
            <div className="tnum mt-1 stat-hero text-down">
              {inr(owed?.you_owe_minor ?? 0)}
            </div>
            <div className="mt-1 truncate text-[12px] text-muted">
              {(owed?.you_owe_minor ?? 0) > 0 ? "Tap to settle up" : "Nothing outstanding"}
            </div>
          </Link>
        </motion.section>
        </div>
        )}

        {/* challenges — quest ribbon strip */}
        {!layout.hidden.includes("challenges") && (
        <div className={w("challenges")} style={{ order: o("challenges") }}>
        <EditBar id="challenges" editing={editing} move={move} toggleWide={toggleWide} toggleHide={toggleHide} />
        <ChallengesCard />
        </div>
        )}

        {/* quick actions */}
        {!layout.hidden.includes("quick") && (
        <div className={w("quick")} style={{ order: o("quick") }}>
        <EditBar id="quick" editing={editing} move={move} toggleWide={toggleWide} toggleHide={toggleHide} />
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }} className="card flex h-full flex-col p-5">
          <div className="label mb-3">Quick actions</div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {QUICK_ACTIONS.map((q) => {
              const inner = (
                <>
                  <span className={`pop-tile grid h-11 w-11 place-items-center ${q.pop} transition group-hover:-rotate-6 group-hover:scale-110`}>
                    {q.icon === "split"
                      ? <SplitIcon size={21} />
                      : <Doodle name={q.doodle || "coin"} size={21} />}
                  </span>
                  <span className="mt-1.5 text-[12px] font-semibold">{q.label}</span>
                </>
              );
              const cls = "group flex flex-col items-center py-3.5 transition hover:-translate-y-0.5";
              return q.href ? (
                <Link key={q.label} href={q.href} className={cls}>{inner}</Link>
              ) : (
                <button key={q.label} className={cls}
                  onClick={() => window.dispatchEvent(new Event("qa:open"))}>
                  {inner}
                </button>
              );
            })}
          </div>
        </motion.section>
        </div>
        )}

        {/* account stack */}
        {!layout.hidden.includes("cards") && (
        <div className={w("cards")} style={{ order: o("cards") }}>
        <EditBar id="cards" editing={editing} move={move} toggleWide={toggleWide} toggleHide={toggleHide} />
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12 }}>
          <div className="label mb-2 px-1">Your cards</div>
          <CardStack accounts={accounts} />
        </motion.section>
        </div>
        )}

        {/* month snapshot */}
        {sum && !layout.hidden.includes("month") && (
        <div className={w("month")} style={{ order: o("month") }}>
        <EditBar id="month" editing={editing} move={move} toggleWide={toggleWide} toggleHide={toggleHide} />
          <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.14 }} className="card h-full p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="h-section">{sum.month_name}</h2>
              <Link href="/insights" className="text-sm text-accent">Details</Link>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Stat label="Income" value={inr(sum.income_minor)} tone="up" />
              <Stat label="Spent" value={inr(sum.spent_minor)} tone="down"
                delta={sum.spent_change_pct != null ? `${sum.spent_change_pct > 0 ? "+" : ""}${sum.spent_change_pct}%` : undefined} />
              <Stat label="Saved" value={inr(sum.saved_minor)} />
              <Stat label="Savings rate"
                value={sum.savings_rate != null ? `${sum.savings_rate}%` : "—"} />
            </div>
            {sum.upcoming_total_minor > 0 && (
              <div className="mt-4 rounded-xl bg-ink/[0.03] p-3 text-sm text-muted dark:bg-white/5">
                Scheduled this month:{" "}
                <span className="tnum font-medium text-ink">{inr(sum.upcoming_total_minor)}</span>
                {sum.upcoming_income_minor > 0 && (
                  <> · incoming <span className="tnum font-medium text-up">{inr(sum.upcoming_income_minor)}</span></>
                )}
              </div>
            )}
          </motion.section>
        </div>
        )}

        {/* coming up */}
        {upcoming.length > 0 && !layout.hidden.includes("upcoming") && (
        <div className={w("upcoming")} style={{ order: o("upcoming") }}>
        <EditBar id="upcoming" editing={editing} move={move} toggleWide={toggleWide} toggleHide={toggleHide} />
          <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.16 }} className="card h-full p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="h-section">Coming up</h2>
              <Link href="/forecast" className="text-sm text-accent">Cash flow</Link>
            </div>
            <div className="divide-y divide-border">
              {upcoming.map((t) => (
                <div key={t.id} className="flex items-center justify-between py-2.5">
                  <div className="flex items-center gap-3">
                    <div className="grid h-9 w-9 place-items-center rounded-xl border border-dashed border-border text-muted">
                      <ChevronRight size={14} />
                    </div>
                    <div>
                      <div className="text-[14px] font-medium">{t.merchant || "Scheduled payment"}</div>
                      <div className="text-xs text-muted">{fdate(t.occurred_on)} · scheduled</div>
                    </div>
                  </div>
                  <div className={`tnum text-[15px] font-medium ${t.kind === "income" ? "text-up" : ""}`}>
                    {t.kind === "income" ? "+" : "-"}{inr(t.amount_minor)}
                  </div>
                </div>
              ))}
            </div>
          </motion.section>
        </div>
        )}

        {/* recent */}
        {!layout.hidden.includes("recent") && (
        <div className={w("recent")} style={{ order: o("recent") }}>
        <EditBar id="recent" editing={editing} move={move} toggleWide={toggleWide} toggleHide={toggleHide} />
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.18 }} className="card h-full p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="h-section">Recent</h2>
            <Link href="/activity" className="text-sm text-accent">All activity</Link>
          </div>
          {recent.length === 0 ? (
            <EmptyState />
          ) : (
            <div className="divide-y divide-border lg:grid lg:grid-cols-2 lg:gap-x-8 lg:divide-y-0">
              {recent.map((t) => (
                <div key={t.id} className="flex items-center justify-between py-2.5 lg:border-b lg:border-border">
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-medium">{t.merchant || t.category_name || "Transaction"}</div>
                    <div className="text-xs text-muted">
                      {fdate(t.occurred_on)}{t.category_name ? ` · ${t.category_name}` : ""}{t.account_name ? ` · ${t.account_name}` : ""}
                    </div>
                  </div>
                  <div className={`tnum flex items-center gap-1 text-[15px] font-medium ${t.kind === "income" ? "text-up" : "text-ink"}`}>
                    {t.kind === "income" ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} className="text-muted" />}
                    {t.kind === "income" ? "+" : "-"}{inr(t.amount_minor)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </motion.section>
        </div>
        )}

        {/* hidden-section tray — restore buttons while customizing */}
        {editing && layout.hidden.map((id) => (
          <button key={id} onClick={() => toggleHide(id)}
            className="card flex items-center justify-center gap-2 border-dashed p-4 text-[13px] text-muted transition hover:border-accent hover:text-accent">
            <Eye size={15} /> Show {SECTION_RULES[id].label}
          </button>
        ))}

        {/* smart insights feed — full width footer */}
        <InsightsFeed />
      </div>
    </div>
  );
}

/** overlay controls shown on each section while customizing */
function EditBar({ id, editing, move, toggleWide, toggleHide }: {
  id: SectionId; editing: boolean;
  move: (id: SectionId, d: -1 | 1) => void;
  toggleWide: (id: SectionId) => void;
  toggleHide: (id: SectionId) => void;
}) {
  if (!editing) return null;
  const rules = SECTION_RULES[id];
  const btn = "grid h-6 w-6 place-items-center rounded-full text-muted transition hover:bg-ink/[0.06] hover:text-ink disabled:opacity-30";
  return (
    <div className="absolute -top-2.5 right-3 z-30 flex items-center gap-0.5 rounded-full border border-border bg-card px-1.5 py-1 shadow-md">
      <button className={btn} onClick={() => move(id, -1)}
        aria-label={`Move ${rules.label} earlier`}><ArrowUp size={12} /></button>
      <button className={btn} onClick={() => move(id, 1)}
        aria-label={`Move ${rules.label} later`}><ArrowDown size={12} /></button>
      {rules.widen && (
        <button className={btn} onClick={() => toggleWide(id)}
          aria-label={`Toggle ${rules.label} width`}><MoveHorizontal size={12} /></button>
      )}
      {rules.hideable && (
        <button className={btn} onClick={() => toggleHide(id)}
          aria-label={`Hide ${rules.label}`}><EyeOff size={12} /></button>
      )}
    </div>
  );
}

function xpPct(m: Momentum): number {
  if (!m.xp_needed || m.xp_needed <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((m.xp_progress / m.xp_needed) * 100)));
}

/* Apple-Wallet-style stacked cards: collapsed shows the front card with the
   tops of the rest peeking below; tap to fan out, tap a card to bring it
   forward. */
const CARD_H = 148;
const PEEK = 52;

function CardStack({ accounts }: { accounts: Account[] }) {
  const [order, setOrder] = useState<string[]>([]);
  const [expanded, setExpanded] = useState(false);
  const reduce = useReducedMotion();

  useEffect(() => {
    setOrder((prev) => {
      const ids = accounts.map((a) => a.id);
      const kept = prev.filter((id) => ids.includes(id));
      const added = ids.filter((id) => !kept.includes(id));
      return [...kept, ...added];
    });
  }, [accounts]);

  const ordered = order
    .map((id) => accounts.find((a) => a.id === id))
    .filter(Boolean) as Account[];
  const n = ordered.length;
  if (n === 0) return null;
  if (n === 1) {
    return <WalletCard a={ordered[0]} i={0} />;
  }

  const height = expanded ? n * (CARD_H + 12) - 12 : CARD_H + (n - 1) * PEEK;

  return (
    <div className="relative transition-[height] duration-300"
      style={{ height }}>
      {ordered.map((a, i) => {
        const y = expanded ? i * (CARD_H + 12) : i * PEEK;
        return (
          <motion.div key={a.id}
            initial={false}
            animate={{ y, scale: expanded ? 1 : 1 - i * 0.02 }}
            transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 320, damping: 30 }}
            style={{ zIndex: n - i, transformOrigin: "top center" }}
            className="absolute inset-x-0">
            <button
              onClick={() => {
                if (!expanded) { setExpanded(true); return; }
                setOrder((prev) => [a.id, ...prev.filter((id) => id !== a.id)]);
                setExpanded(false);
              }}
              aria-label={expanded ? `Bring ${a.name} to front` : "Show all accounts"}
              className="block w-full text-left">
              <WalletCard a={a} i={accounts.indexOf(a)} dim={!expanded && i > 0} />
            </button>
          </motion.div>
        );
      })}
      {!expanded && (
        <div className="pointer-events-none absolute -bottom-6 left-1/2 -translate-x-1/2 text-[11px] text-muted">
          tap to fan out
        </div>
      )}
    </div>
  );
}

/** hex → slightly darkened hex for the card gradient's second stop */
function darken(hex: string, amt = 0.72) {
  const n = parseInt(hex.replace("#", ""), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * amt)));
  const c = (f((n >> 16) & 255) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255);
  return `#${c.toString(16).padStart(6, "0")}`;
}
/** relative luminance — light card colours need dark text */
function isLight(hex: string) {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62;
}

function WalletCard({ a, i, dim }: { a: Account; i: number; dim?: boolean }) {
  const Icon = ACCT_ICON[a.type] || Landmark;
  const light = a.color ? isLight(a.color) : false;
  return (
    <div
      style={a.color ? {
        backgroundImage: `linear-gradient(135deg, ${a.color}, ${darken(a.color)})`,
      } : undefined}
      className={clsx(
      "card h-[148px] w-full bg-gradient-to-br p-5 transition",
      a.color ? (light ? "text-ink" : "text-white") : "text-white",
      !a.color && ACCT_GRADIENT[i % ACCT_GRADIENT.length],
      dim && "brightness-[0.93]")}>
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium opacity-90">{a.name}</span>
        <Icon size={18} className="opacity-80" />
      </div>
      <div className="tnum mt-6 text-[22px] font-semibold">
        {inr(a.balance_minor)}
      </div>
      <div className="mt-1 text-[12px] opacity-75">
        {a.type === "credit_card" ? "due" : a.institution || a.type.replace("_", " ")}
      </div>
    </div>
  );
}

function Stat({ label, value, tone, delta }: { label: string; value: string; tone?: "up" | "down"; delta?: string }) {
  return (
    <div>
      <div className="label">{label}</div>
      <div className={clsx("tnum mt-0.5 stat-hero",
        tone === "up" && "text-up", tone === "down" && "text-down")}>
        {value}
      </div>
      {delta && <div className="text-xs text-muted">vs last month {delta}</div>}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="py-8 text-center">
      <p className="font-medium">Your financial story starts here.</p>
      <p className="mt-1 text-sm text-muted">Tell the assistant what you spent — it handles the rest.</p>
      <button type="button" className="btn-primary mt-4"
        onClick={() => window.dispatchEvent(new Event("qa:open"))}>
        Add transaction
      </button>
    </div>
  );
}
