"use client";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import { inr } from "@/lib/format";
import { CalendarClock, Lightbulb, PieChart, RefreshCw, TrendingDown,
         TrendingUp, TriangleAlert, Zap } from "lucide-react";
import clsx from "clsx";

interface Insight {
  kind: string; title: string;
  data: Record<string, any>;
}

const KIND_META: Record<string, { icon: any; tone: string }> = {
  category_change: { icon: PieChart, tone: "text-accent bg-accent/10" },
  new_category:    { icon: Zap, tone: "text-accent bg-accent/10" },
  upcoming:        { icon: CalendarClock, tone: "text-amber-600 bg-amber-500/10" },
  renewals:        { icon: RefreshCw, tone: "text-amber-600 bg-amber-500/10" },
  pace:            { icon: TrendingUp, tone: "text-accent bg-accent/10" },
  savings_rate:    { icon: TrendingUp, tone: "text-up bg-up/10" },
  budget:          { icon: TriangleAlert, tone: "text-down bg-down/10" },
  anomaly:         { icon: TriangleAlert, tone: "text-down bg-down/10" },
};

function detail(i: Insight): string {
  const d = i.data || {};
  switch (i.kind) {
    case "category_change":
      return `${inr(d.prev_minor)} → ${inr(d.current_minor)}`;
    case "new_category":
      return inr(d.minor);
    case "upcoming":
      return `${d.count} payment${d.count === 1 ? "" : "s"} · ${inr(d.total_minor)}`;
    case "renewals":
      return `${(d.names || []).join(", ")} · ${inr(d.total_minor)}`;
    case "pace":
      return `about ${inr(d.daily_minor)}/day`;
    case "savings_rate":
      return `of income stays saved`;
    case "budget":
      return `${Math.round(d.pct)}% used`;
    case "anomaly":
      return inr(d.amount_minor);
    default:
      return "";
  }
}

export function InsightsFeed() {
  const [items, setItems] = useState<Insight[]>([]);

  useEffect(() => {
    const load = () => api.get<{ insights: Insight[] }>("/api/insights")
      .then((r) => setItems(r.insights)).catch(() => {});
    load();
    window.addEventListener("wallet:refresh", load);
    return () => window.removeEventListener("wallet:refresh", load);
  }, []);

  if (!items.length) return null;

  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.09 }} className="card p-5 sm:col-span-2 lg:col-span-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="h-section flex items-center gap-2">
          <Lightbulb size={16} className="text-accent" /> For you
        </h2>
        <span className="text-[11px] text-muted">updated weekly</span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {items.slice(0, 6).map((i, idx) => {
          const meta = KIND_META[i.kind] || KIND_META.category_change;
          const slower = i.kind === "pace" && (i.data?.pct ?? 0) < 0;
          const Icon = slower ? TrendingDown : meta.icon;
          const tone = slower ? "text-up bg-up/10" : meta.tone;
          return (
            <div key={idx}
              className="flex items-start gap-3 rounded-xl border border-border p-3">
              <span className={clsx("grid h-8 w-8 shrink-0 place-items-center rounded-lg", tone)}>
                <Icon size={15} />
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-medium leading-snug">{i.title}</div>
                {detail(i) && (
                  <div className="mt-0.5 truncate text-[11px] text-muted">{detail(i)}</div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </motion.section>
  );
}
