"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Check } from "lucide-react";
import { api } from "@/lib/api";
import { STYLES, THEMES, StyleId } from "@/lib/themes";
import { ThemeProvider, useTheme } from "@/components/ThemeProvider";
import { ThemeMark } from "@/components/ThemeMarks";
import { Doodle } from "@/components/Doodles";
import clsx from "clsx";

export default function Onboarding() {
  return (
    <ThemeProvider>
      <OnboardingInner />
    </ThemeProvider>
  );
}

const STYLE_DOODLE: Record<StyleId, string> = { pro: "chart", doodle: "sparkle" };

function OnboardingInner() {
  const { theme, setTheme, style, setStyle } = useTheme();
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [balance, setBalance] = useState("");
  const [accountName, setAccountName] = useState("");
  const [income, setIncome] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const router = useRouter();

  async function finish(skipAll = false) {
    if (busy) return;
    setBusy(true); setErr("");
    try {
      if (!skipAll) {
        await api.post("/api/auth/onboarding", {
          full_name: name || undefined,
          starting_balance: balance ? parseFloat(balance) : undefined,
          account_name: accountName || undefined,
          monthly_income: income ? parseFloat(income) : undefined,
          pay_day: 1,
        });
      } else {
        await api.post("/api/auth/onboarding", {});
      }
      router.push("/wallet");
    } catch (e: any) {
      setErr(e?.message || "Couldn't finish setup. Please try again.");
    } finally { setBusy(false); }
  }

  const steps = [
    <div key="style" className="space-y-4">
      <div>
        <h1 className="h-title">Pick your style</h1>
        <p className="mt-1 text-sm text-muted">You can change this any time in Settings.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {STYLES.map((s) => {
          const active = style === s.id;
          return (
            <button key={s.id} type="button" onClick={() => setStyle(s.id)}
              aria-pressed={active}
              className={clsx(
                "card relative flex flex-col items-center gap-2 p-4 text-center transition",
                active ? "border-accent ring-2 ring-accent/40" : "hover:border-accent/50")}>
              {active && (
                <span className="absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full bg-accent text-white">
                  <Check size={12} />
                </span>
              )}
              <span className={clsx("pop-tile grid h-14 w-14 place-items-center",
                s.id === "pro" ? "pop-4" : "pop-1")}>
                <Doodle name={STYLE_DOODLE[s.id]} size={28} variant={s.id} />
              </span>
              <span className="text-[15px] font-semibold">{s.label}</span>
              <span className="text-xs text-muted">{s.desc}</span>
            </button>
          );
        })}
      </div>
      <button className="btn-primary w-full" onClick={() => setStep(1)}>Continue</button>
    </div>,
    <div key="world" className="space-y-4">
      <div>
        <h1 className="h-title">Pick a world</h1>
        <p className="mt-1 text-sm text-muted">
          Colours, persona and voice — currently <span className="font-medium text-ink">{theme.name}</span>.
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {THEMES.map((t) => {
          const active = theme.id === t.id;
          return (
            <button key={t.id} type="button" onClick={() => setTheme(t.id)}
              aria-pressed={active} title={t.blurb}
              className={clsx(
                "flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-center transition",
                active ? "border-accent bg-accent/10 text-accent" : "border-border text-muted hover:text-ink")}>
              <ThemeMark themeId={t.id} size={26} />
              <span className="truncate text-[12px] font-medium leading-tight">{t.name}</span>
            </button>
          );
        })}
      </div>
      <button className="btn-primary w-full" onClick={() => setStep(2)}>Continue</button>
      <button className="btn-ghost w-full text-muted" onClick={() => setStep(0)}>Back</button>
    </div>,
    <div key="name" className="space-y-4">
      <h1 className="h-title">What should I call you?</h1>
      <input className="input" placeholder="Your name" value={name}
        onChange={(e) => setName(e.target.value)} autoFocus />
      <button className="btn-primary w-full" onClick={() => setStep(3)}
        disabled={!name.trim()}>Continue</button>
    </div>,
    <div key="account" className="space-y-4">
      <h1 className="h-title">Add your main account</h1>
      <input className="input" placeholder="Account name (e.g. HDFC Savings)"
        value={accountName} onChange={(e) => setAccountName(e.target.value)} />
      <input className="input" placeholder="Current balance (₹)" type="number"
        value={balance} onChange={(e) => setBalance(e.target.value)} />
      <button className="btn-primary w-full" onClick={() => setStep(4)}>Continue</button>
      <button className="btn-ghost w-full text-muted" onClick={() => setStep(4)}>Skip</button>
    </div>,
    <div key="income" className="space-y-4">
      <h1 className="h-title">Monthly income? <span className="text-muted text-base font-normal">(optional)</span></h1>
      <input className="input" placeholder="e.g. 185000" type="number"
        value={income} onChange={(e) => setIncome(e.target.value)} />
      {err && <p className="text-sm text-down">{err}</p>}
      <button className="btn-primary w-full" disabled={busy}
        onClick={() => finish()}>{busy ? "Setting up…" : "Open my wallet"}</button>
      <button className="btn-ghost w-full text-muted" disabled={busy}
        onClick={() => finish()}>Skip</button>
    </div>,
  ];

  return (
    <div className="min-h-dvh grid place-items-center p-6">
      <motion.div key={step} initial={{ opacity: 0, x: 16 }}
        animate={{ opacity: 1, x: 0 }} className="w-full max-w-sm">
        <div className="mb-6 flex gap-1.5">
          {steps.map((_, i) => (
            <div key={i} className={`h-1 flex-1 rounded-full transition-colors ${i <= step ? "bg-accent" : "bg-border"}`} />
          ))}
        </div>
        <div className="card p-6">{steps[step]}</div>
        {err && step !== steps.length - 1 && (
          <p className="mt-3 text-center text-sm text-down">{err}</p>
        )}
        <button className="btn-ghost mt-4 w-full text-muted text-sm" disabled={busy}
          onClick={() => finish(true)}>Skip setup entirely</button>
      </motion.div>
    </div>
  );
}
