"use client";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Sparkles, TrendingUp, PieChart, Target, Repeat, Landmark, Settings, ChevronRight,
} from "lucide-react";
import { Doodle } from "@/components/Doodles";
import { useTheme } from "@/components/ThemeProvider";

const ITEMS = [
  { href: "/insights", label: "Insights", desc: "Where your money went this month", icon: Sparkles },
  { href: "/forecast", label: "Forecast", desc: "Your cash flow ahead", icon: TrendingUp },
  { href: "/budgets", label: "Budgets", desc: "Spending limits by category", icon: PieChart },
  { href: "/goals", label: "Goals", desc: "Save toward what matters", icon: Target },
  { href: "/subscriptions", label: "Recurring", desc: "Bills and subscriptions that repeat", icon: Repeat },
  { href: "/accounts", label: "Accounts", desc: "Banks, cards and cash", icon: Landmark },
  { href: "/settings", label: "Settings", desc: "Profile, data and AI memory", icon: Settings },
];

export default function MorePage() {
  const { theme } = useTheme();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-title flex items-center gap-2"><Doodle name="map" size={20} className="text-accent" /> More</h1>
        <p className="mt-0.5 text-sm text-muted">Everything else in {theme.appName}</p>
      </div>

      <div className="card divide-y divide-border overflow-hidden">
        {ITEMS.map(({ href, label, desc, icon: Icon }, i) => (
          <motion.div key={href}
            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.04 }}>
            <Link href={href}
              className="flex items-center gap-3 px-5 py-4 transition hover:bg-ink/[0.03] dark:hover:bg-white/5">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent">
                <Icon size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-medium">{label}</div>
                <div className="truncate text-xs text-muted">{desc}</div>
              </div>
              <ChevronRight size={16} className="shrink-0 text-muted" />
            </Link>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
