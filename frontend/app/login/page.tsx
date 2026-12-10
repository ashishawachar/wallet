"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { api, setToken } from "@/lib/api";
import { ThemeProvider, useTheme } from "@/components/ThemeProvider";
import { BrandMark } from "@/components/BrandLogo";
import { ThemeScene } from "@/components/Doodles";

export default function LoginPage() {
  return (
    <ThemeProvider>
      <LoginInner />
    </ThemeProvider>
  );
}

function LoginInner() {
  const { theme } = useTheme();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const r = await api.post<{ access_token: string; user: any }>(
        mode === "login" ? "/api/auth/login" : "/api/auth/register",
        mode === "login" ? { email, password } : { email, password, full_name: name });
      setToken(r.access_token);
      router.push(r.user.onboarding_done ? "/wallet" : "/onboarding");
    } catch (e: any) {
      setErr(e.message || "Something went wrong");
    } finally { setBusy(false); }
  }

  async function demo() {
    setBusy(true); setErr("");
    try {
      const r = await api.post<{ access_token: string }>("/api/auth/login",
        { email: "demo@aiwallet.app", password: "demo1234" });
      setToken(r.access_token);
      router.push("/wallet");
    } catch {
      setErr("Demo account unavailable — start the backend with seeding enabled.");
    } finally { setBusy(false); }
  }

  return (
    <div className="relative min-h-dvh grid place-items-center overflow-hidden p-6">
      <div className="gradient-orb pointer-events-none absolute inset-0 opacity-80" />
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
        className="relative w-full max-w-sm">
        <div className="mb-8">
          <BrandMark size="lg" />
        </div>
        <motion.div initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.1 }}
          className="mb-6 flex justify-center text-accent">
          <ThemeScene themeId={theme.id} size={200} />
        </motion.div>

        <form onSubmit={submit} className="card p-6 space-y-4">
          {mode === "register" && (
            <input className="input" placeholder="Your name" value={name} required
              onChange={(e) => setName(e.target.value)} autoComplete="name" />
          )}
          <input className="input" placeholder="Email" type="email" required
            value={email} onChange={(e) => setEmail(e.target.value)}
            autoComplete="email" />
          <input className="input" placeholder="Password" type="password" required
            minLength={mode === "register" ? 8 : undefined} value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "login" ? "current-password" : "new-password"} />
          {err && <p className="text-sm text-down">{err}</p>}
          <button className="btn-primary w-full" disabled={busy}>
            {mode === "login" ? "Sign in" : "Create account"}
          </button>
          <button type="button" onClick={() => setMode(mode === "login" ? "register" : "login")}
            className="btn-ghost w-full text-muted">
            {mode === "login" ? "New here? Create an account" : "Have an account? Sign in"}
          </button>
        </form>

        <button onClick={demo} disabled={busy}
          className="btn-outline mt-4 w-full">
          Explore the demo
        </button>
      </motion.div>
    </div>
  );
}
