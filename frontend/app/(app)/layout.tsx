"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Wallet, Activity, Sparkles, TrendingUp, Target, PieChart,
  Repeat, Landmark, MessageCircle, Settings, Moon, Sun,
  HandCoins, Plus, LogOut, Flame,
} from "lucide-react";
import { api, getToken, setToken } from "@/lib/api";
import { inr } from "@/lib/format";
import { ThemeProvider, useTheme } from "@/components/ThemeProvider";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeMark } from "@/components/ThemeMarks";
import { QuickAdd } from "@/components/QuickAdd";
import { ToastProvider } from "@/components/ui";
import { NotificationBell } from "@/components/NotificationBell";
import { ThemeFavicon } from "@/components/ThemeFavicon";
import { ThemeTransition } from "@/components/ThemeTransition";
import { RouteProgress } from "@/components/RouteProgress";
import { PwaRegister } from "@/components/PwaRegister";
import { setActiveCurrency } from "@/lib/format";
import clsx from "clsx";

const NAV = [
  { href: "/wallet", label: "Wallet", icon: Wallet },
  { href: "/activity", label: "Activity", icon: Activity },
  { href: "/chat", label: "Assistant", icon: MessageCircle },
  { href: "/people", label: "People", icon: HandCoins },
  { href: "/insights", label: "Insights", icon: Sparkles },
  { href: "/forecast", label: "Forecast", icon: TrendingUp },
  { href: "/budgets", label: "Budgets", icon: PieChart },
  { href: "/goals", label: "Goals", icon: Target },
  { href: "/subscriptions", label: "Recurring", icon: Repeat },
  { href: "/accounts", label: "Accounts", icon: Landmark },
];
const MOBILE_NAV = [
  NAV[0], NAV[1], NAV[2], NAV[3],
  { href: "/more", label: "More", icon: Settings },
];

/* page title for the header, from the route */
const TITLES: Record<string, string> = Object.fromEntries(NAV.map((n) => [n.href, n.label]));
TITLES["/settings"] = "Settings"; TITLES["/more"] = "More";

function Shell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { dark, toggle, theme } = useTheme();
  const [user, setUser] = useState<any>(null);
  const [ready, setReady] = useState(false);
  const [quickAdd, setQuickAdd] = useState(false);
  const [railOpen, setRailOpen] = useState(false);
  const [mom, setMom] = useState<any>(null);
  const [mon, setMon] = useState<any>(null);

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    api.get<any>("/api/auth/me")
      .then((u) => {
        setUser(u);
        setActiveCurrency(u.base_currency || "INR");
        if (!u.onboarding_done && pathname !== "/onboarding") router.replace("/onboarding");
        setReady(true);
      })
      .catch(() => { router.replace("/login"); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  useEffect(() => {
    const open = () => setQuickAdd(true);
    window.addEventListener("qa:open", open);
    return () => window.removeEventListener("qa:open", open);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const load = () => {
      api.get<any>("/api/stats/momentum").then(setMom).catch(() => {});
      api.get<any>("/api/dashboard/monthly").then(setMon).catch(() => {});
    };
    load();
    window.addEventListener("wallet:refresh", load);
    return () => window.removeEventListener("wallet:refresh", load);
  }, [ready]);

  const first = (user?.full_name || "there").split(" ")[0];
  const h = new Date().getHours();
  const greet = h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const today = new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });

  return (
    <div className="min-h-dvh md:flex">
      <ThemeFavicon />
      {/* themed splash: covers boot and each world-switch, fades out on ready */}
      <ThemeTransition loading={!ready} />
      {/* slim progress bar on client-side navigations */}
      <RouteProgress />
      <PwaRegister />

      {/* ---------- desktop icon rail: expands on hover ---------- */}
      <aside
        onMouseEnter={() => setRailOpen(true)} onMouseLeave={() => setRailOpen(false)}
        className={clsx(
          "rail sticky top-0 z-40 hidden h-dvh shrink-0 flex-col overflow-hidden border-r border-border bg-surface md:flex",
          "transition-[width] duration-200 ease-out", railOpen ? "w-56" : "w-[68px]")}
        aria-label="Main">
        <Link href="/wallet" className="flex h-16 items-center gap-3 px-[14px]">
          <BrandLogo size="md" />
          <span className={clsx("font-display whitespace-nowrap text-[17px] font-semibold leading-none transition-opacity",
            railOpen ? "opacity-100" : "opacity-0")}>
            {theme.appName}
          </span>
        </Link>

        <button onClick={() => setQuickAdd(true)}
          className="btn-primary mx-3 mb-3 !justify-start !px-[11px] !py-2.5 !rounded-xl">
          <Plus size={18} className="shrink-0" />
          <span className={clsx("whitespace-nowrap transition-opacity", railOpen ? "opacity-100" : "opacity-0")}>Add</span>
        </button>

        <nav className="flex-1 space-y-0.5 px-3">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link key={href} href={href} title={railOpen ? undefined : label}
                aria-current={active ? "page" : undefined}
                className={clsx("rail-item flex h-10 items-center gap-3 rounded-xl px-[11px] text-[14px] transition",
                  active ? "rail-item-active text-accent font-semibold" : "text-muted hover:text-ink")}>
                <Icon size={19} strokeWidth={active ? 2.2 : 1.8} className="shrink-0" />
                <span className={clsx("whitespace-nowrap transition-opacity", railOpen ? "opacity-100" : "opacity-0")}>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="space-y-0.5 border-t border-border px-3 py-3">
          <button onClick={toggle} className="rail-item flex h-10 w-full items-center gap-3 rounded-xl px-[11px] text-[14px] text-muted hover:text-ink">
            {dark ? <Sun size={19} className="shrink-0" /> : <Moon size={19} className="shrink-0" />}
            <span className={clsx("whitespace-nowrap transition-opacity", railOpen ? "opacity-100" : "opacity-0")}>
              {dark ? "Light mode" : "Dark mode"}
            </span>
          </button>
          <Link href="/settings" className={clsx("rail-item flex h-10 items-center gap-3 rounded-xl px-[11px] text-[14px]",
            pathname === "/settings" ? "rail-item-active text-accent font-semibold" : "text-muted hover:text-ink")}>
            <Settings size={19} className="shrink-0" />
            <span className={clsx("whitespace-nowrap transition-opacity", railOpen ? "opacity-100" : "opacity-0")}>Settings</span>
          </Link>
          <button onClick={() => { setToken(null); router.push("/login"); }}
            className="rail-item flex h-10 w-full items-center gap-3 rounded-xl px-[11px] text-[14px] text-muted hover:text-down">
            <LogOut size={19} className="shrink-0" />
            <span className={clsx("whitespace-nowrap transition-opacity", railOpen ? "opacity-100" : "opacity-0")}>Sign out</span>
          </button>
        </div>
      </aside>

      {/* ---------- main column ---------- */}
      <div className="min-w-0 flex-1">
        <header className="glass sticky top-0 z-30">
          {/* soft theme colour haze — accent behind the brand, second hue at the right */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
            <div className="absolute -left-6 top-0 h-full w-[340px] bg-gradient-to-r from-accent/[0.10] via-accent/[0.04] to-transparent" />
            <div className="absolute right-0 top-0 h-full w-[380px] bg-gradient-to-l from-up/[0.08] via-up/[0.03] to-transparent" />
          </div>
          <div className="relative mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 md:px-6">
            {/* brand lockup — theme tile + world name + accent underline */}
            <Link href="/wallet" className="group flex shrink-0 items-center gap-2.5" aria-label={theme.appName}>
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-accent text-white shadow-[0_2px_10px_rgb(var(--accent)/0.35)] transition group-hover:-translate-y-0.5">
                <ThemeMark themeId={theme.id} size={17} variant="doodle" />
              </span>
              <span className="hidden flex-col sm:flex">
                <span className="font-display text-[15px] font-semibold leading-none tracking-tight text-ink">
                  {theme.appName}
                </span>
                <span className="mt-1 h-[2px] w-4/5 rounded-full bg-gradient-to-r from-accent to-transparent opacity-60 transition-all duration-300 group-hover:w-full group-hover:opacity-100" />
              </span>
              <span className="ml-1 hidden max-w-[340px] truncate text-[13px] text-muted xl:block">
                {pathname === "/wallet" ? `${greet}, ${first} · ${today}` : TITLES[pathname] || ""}
              </span>
            </Link>
            {/* faint world glyph watermarking the bar */}
            <ThemeMark themeId={theme.id} size={46} variant="doodle"
              className="pointer-events-none absolute right-[42%] top-1/2 hidden -translate-y-1/2 text-accent/[0.07] lg:block" aria-hidden />
            <div className="ml-auto flex items-center gap-1.5">
              {mon && (
                <span className="hidden items-center gap-1.5 rounded-full border border-accent/25 bg-accent/[0.05] px-3 py-1 text-[12px] text-muted lg:flex"
                  title={`${mon.month_name}: ${inr(mon.spent_minor)} spent · net worth ${inr(mon.net_worth_minor)}`}>
                  {mon.month_name.slice(0, 3)} <span className="tnum font-semibold text-ink">{inr(mon.spent_minor)}</span> spent
                </span>
              )}
              {mom && (
                <Link href="/wallet" title={`Level ${mom.level} · ${mom.streak_days}-day streak · ${mom.xp_progress}/${mom.xp_needed} XP`}
                  className="hidden items-center gap-1.5 rounded-full border border-accent/25 bg-accent/[0.05] px-3 py-1 text-[12px] text-muted transition hover:text-ink md:flex">
                  <Flame size={13} className="text-accent" />
                  {mom.streak_days > 0 && (
                    <><span className="tnum font-semibold text-accent">{mom.streak_days}d</span>
                    <span className="text-border">·</span></>
                  )}
                  Lv <span className="tnum font-semibold text-accent">{mom.level}</span>
                </Link>
              )}
              <Link href="/chat" title="Ask the AI assistant"
                className="ask-ai flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                <Sparkles size={13} />
                <span className="hidden sm:inline">Ask AI</span>
              </Link>
              <button onClick={() => setQuickAdd(true)} className="btn-primary hidden !rounded-full !px-4 !py-2 sm:inline-flex md:hidden">
                <Plus size={15} /> Add
              </button>
              <NotificationBell />
              <button onClick={toggle} aria-label="Toggle dark mode" className="btn-ghost !p-2 text-muted">
                {dark ? <Sun size={16} /> : <Moon size={16} />}
              </button>
              <Link href="/settings" aria-label="Settings"
                className="avatar ml-1 grid h-8 w-8 place-items-center rounded-full bg-accent/15 text-[13px] font-bold text-accent transition hover:-translate-y-0.5">
                {first[0]?.toUpperCase()}
              </Link>
            </div>
          </div>
          {/* theme horizon line */}
          <div className="h-px w-full bg-border" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-accent/50 via-up/25 to-transparent" />
        </header>

        <main className="pb-24 md:pb-10">
          <div className="mx-auto w-full max-w-3xl px-4 py-5 md:max-w-6xl md:px-6">
            <motion.div key={pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: "easeOut" }}>
              {ready ? children : null}
            </motion.div>
          </div>
        </main>
      </div>

      <QuickAdd open={quickAdd} onClose={() => setQuickAdd(false)} />
      <button onClick={() => setQuickAdd(true)} aria-label="Add"
        className="fab fixed bottom-20 right-4 z-40 grid h-14 w-14 place-items-center rounded-full bg-accent text-white transition active:scale-95 md:hidden">
        <Plus size={24} />
      </button>

      {/* mobile bottom nav */}
      <nav className="glass fixed inset-x-0 bottom-0 z-40 flex items-stretch justify-around border-t border-border pb-[env(safe-area-inset-bottom)] md:hidden"
        aria-label="Main">
        {MOBILE_NAV.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href}
            aria-current={pathname === href ? "page" : undefined}
            className={clsx("flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[10px]",
              pathname === href ? "text-accent" : "text-muted")}>
            <Icon size={20} strokeWidth={pathname === href ? 2.2 : 1.8} />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <Shell>{children}</Shell>
      </ToastProvider>
    </ThemeProvider>
  );
}
