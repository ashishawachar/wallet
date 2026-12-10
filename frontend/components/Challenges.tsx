"use client";
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { api } from "@/lib/api";
import { inr } from "@/lib/format";
import { ChevronDown, Lock, Swords, Trophy, Zap } from "lucide-react";
import clsx from "clsx";

export interface Challenge {
  id: string; kind: string; slug: string; title: string; description: string;
  metric: string; target: number; progress: number; status: string;
  xp_reward: number; badge: string; start_date: string; end_date: string;
  days_left: number; goal_name?: string | null; completed_at?: string | null;
}

const KIND_LABEL: Record<string, string> = {
  weekly: "Weekly", seasonal: "Seasonal", quest: "Quest",
};

function progressPct(c: Challenge): number {
  if (c.status === "done") return 100;
  return Math.min(100, Math.round((c.progress / Math.max(1, c.target)) * 100));
}

function progressText(c: Challenge): string {
  if (c.metric === "no_spend_days") return `${c.progress}/${c.target} clean days`;
  if (c.metric === "log_days") return `${c.progress}/${c.target} days logged`;
  if (c.metric === "save_minor" || c.metric === "goal_add_minor")
    return `${inr(c.progress)} / ${inr(c.target)}`;
  if (c.metric === "cat_cap_minor")
    return `${inr(c.progress)} spent · cap ${inr(c.target)}`;
  if (c.metric === "under_budget") return c.progress ? "On track" : "A budget is over";
  return `${c.progress}/${c.target}`;
}

function Ring({ pct, over, size = 30 }: { pct: number; over?: boolean; size?: number }) {
  const r = (size - 5) / 2;
  const circ = 2 * Math.PI * r;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="-rotate-90 shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none"
        stroke="rgb(var(--ink) / 0.1)" strokeWidth="3" />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none"
        stroke={over ? "rgb(var(--down))" : "rgb(var(--accent))"}
        strokeWidth="3" strokeLinecap="round"
        strokeDasharray={`${(pct / 100) * circ} ${circ}`} />
    </svg>
  );
}

const OPEN_KEY = "sec:wallet:challenges";

export function ChallengesCard() {
  const [items, setItems] = useState<Challenge[]>([]);
  const [open, setOpen] = useState(false);
  const [celebrating, setCelebrating] = useState<string[]>([]);
  const seenDone = useRef<Set<string> | null>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    setOpen(localStorage.getItem(OPEN_KEY) === "1");
  }, []);

  const toggle = () => setOpen((v) => {
    localStorage.setItem(OPEN_KEY, v ? "0" : "1");
    return !v;
  });

  useEffect(() => {
    const load = () => api.get<{ challenges: Challenge[] }>("/api/challenges")
      .then((r) => {
        setItems(r.challenges);
        const done = new Set(
          r.challenges.filter((c) => c.status === "done").map((c) => c.id));
        if (seenDone.current === null) {
          seenDone.current = done;          // first load — don't celebrate old wins
        } else {
          const fresh = [...done].filter((id) => !seenDone.current!.has(id));
          if (fresh.length) setCelebrating(fresh);
          seenDone.current = done;
        }
      })
      .catch(() => {});
    load();
    window.addEventListener("wallet:refresh", load);
    return () => window.removeEventListener("wallet:refresh", load);
  }, []);

  const active = items.filter((c) => c.status === "active");
  const finished = items.filter((c) => c.status !== "active");
  if (!items.length) return null;

  const xpUp = active.reduce((s, c) => s + c.xp_reward, 0);
  const soonest = active.length ? Math.min(...active.map((c) => c.days_left)) : null;

  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.05 }}
      className="h-full">
      {/* quest ribbon — HUD strip, no card chrome */}
      <div className="h-full rounded-2xl border border-border/70 bg-surface/60 px-4 py-3 backdrop-blur-sm">
        <button onClick={toggle} aria-expanded={open}
          className="flex w-full items-center gap-2 text-left">
          <Swords size={14} className="text-accent" />
          <span className="text-[13px] font-semibold">Challenges</span>
          <span className="text-[11px] text-muted">
            {active.length} active{xpUp ? ` · +${xpUp} XP on the table` : ""}
            {soonest != null ? ` · next ends ${soonest === 0 ? "today" : `in ${soonest}d`}` : ""}
          </span>
          <ChevronDown size={14}
            className={clsx("ml-auto shrink-0 text-muted transition-transform", open && "rotate-180")} />
        </button>

        {/* horizontal quest tiles — always visible */}
        <div className="scrollbar-none mt-3 flex gap-2 overflow-x-auto pb-0.5">
          {active.map((c) => {
            const pct = progressPct(c);
            const over = c.metric === "cat_cap_minor" && c.progress > c.target;
            return (
              <button key={c.id} onClick={toggle} title={c.description}
                className="flex w-[168px] shrink-0 items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2.5 text-left transition hover:border-accent/40">
                <Ring pct={pct} over={over} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] font-semibold leading-tight">{c.title}</div>
                  <div className={clsx("mt-0.5 truncate text-[10px]", over ? "text-down" : "text-muted")}>
                    {progressText(c)}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1 text-[10px] font-medium text-accent">
                    <Zap size={9} />{c.xp_reward} XP
                    <span className="text-muted">· {c.days_left === 0 ? "today" : `${c.days_left}d`}</span>
                  </div>
                </div>
              </button>
            );
          })}
          {finished.slice(0, 3).map((c) => (
            <div key={c.id}
              className="flex w-[168px] shrink-0 items-center gap-2.5 rounded-xl border border-dashed border-border px-3 py-2.5 opacity-60">
              {c.status === "done"
                ? <Trophy size={15} className="shrink-0 text-accent" />
                : <Lock size={13} className="shrink-0 text-muted" />}
              <div className="min-w-0">
                <div className="truncate text-[12px] font-medium">{c.title}</div>
                <div className="text-[10px] text-muted">
                  {c.status === "done" ? `+${c.xp_reward} XP` : "missed"}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* expanded detail list */}
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.25 }}
              className="overflow-hidden">
              <div className="mt-3 grid max-h-[300px] gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((c) => {
                  const pct = progressPct(c);
                  const over = c.metric === "cat_cap_minor" && c.progress > c.target;
                  const done = c.status === "done";
                  return (
                    <div key={c.id}
                      className={clsx("rounded-xl border p-3",
                        done ? "border-dashed border-border opacity-70" : "border-border bg-card")}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[12px] font-semibold">{c.title}</span>
                            <span className={clsx("chip shrink-0 !px-1.5 !py-0 text-[9px]",
                              c.kind === "quest" ? "bg-accent/15 text-accent" :
                              c.kind === "seasonal" ? "bg-up/10 text-up" : "bg-ink/[0.06] text-muted")}>
                              {KIND_LABEL[c.kind] || c.kind}
                            </span>
                          </div>
                          <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted">
                            {c.description}
                          </div>
                        </div>
                        {done
                          ? <Trophy size={14} className="shrink-0 text-accent" />
                          : <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-accent/10 px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                              <Zap size={9} />+{c.xp_reward}
                            </span>}
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/[0.06] dark:bg-white/10">
                        <div className={clsx("h-full rounded-full", over ? "bg-down" : "bg-accent")}
                          style={{ width: `${pct}%` }} />
                      </div>
                      <div className="mt-1 flex justify-between text-[10px] text-muted">
                        <span>{progressText(c)}</span>
                        <span>{c.days_left === 0 ? "ends today" : `${c.days_left}d left`}{c.badge ? ` · “${c.badge}”` : ""}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* completion celebration */}
        <AnimatePresence>
          {celebrating.map((id) => {
            const c = items.find((x) => x.id === id);
            if (!c) return null;
            return (
              <motion.div key={id}
                initial={{ opacity: 0, scale: 0.8, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
                className="relative mt-3 flex items-center gap-3 overflow-hidden rounded-xl bg-accent/10 p-3">
                <motion.div
                  animate={reduce ? {} : { rotate: [0, -10, 10, -6, 0], scale: [1, 1.2, 1] }}
                  transition={{ duration: 0.7 }}
                  className="grid h-9 w-9 place-items-center rounded-full bg-accent text-white">
                  <Trophy size={16} />
                </motion.div>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold">{c.title} — complete!</div>
                  <div className="text-[11px] text-muted">
                    +{c.xp_reward} XP{c.badge ? ` · “${c.badge}” badge` : ""}
                  </div>
                </div>
                {!reduce && [0, 1, 2, 3, 4].map((i) => (
                  <motion.span key={i}
                    className="pointer-events-none absolute h-1.5 w-1.5 rounded-full bg-accent"
                    initial={{ opacity: 1, x: 0, y: 0 }}
                    animate={{ opacity: 0, x: (i - 2) * 18, y: -22 - (i % 2) * 10 }}
                    transition={{ duration: 0.9, delay: i * 0.05 }} />
                ))}
                <button onClick={() => setCelebrating((v) => v.filter((x) => x !== id))}
                  className="btn-ghost !px-2 !py-1 text-xs text-accent">Nice</button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </motion.section>
  );
}
