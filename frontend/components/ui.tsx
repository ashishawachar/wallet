"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, Trash2, X, CheckCircle2, AlertCircle } from "lucide-react";
import clsx from "clsx";

/* ---------- Section: collapsible card with header toggle ---------- */
export function Section({
  icon, title, subtitle, badge, action, delay = 0, defaultOpen = true,
  storageKey, className, children,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: string;
  badge?: React.ReactNode;
  action?: React.ReactNode;       // right-side control (not part of the toggle)
  delay?: number;
  defaultOpen?: boolean;
  storageKey?: string;            // remember open/closed
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => {
    if (!storageKey) return;
    const v = localStorage.getItem(`sec:${storageKey}`);
    if (v != null) setOpen(v === "1");
  }, [storageKey]);
  const toggle = () => setOpen((v) => {
    if (storageKey) localStorage.setItem(`sec:${storageKey}`, v ? "0" : "1");
    return !v;
  });
  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      transition={{ delay }} className={clsx("card p-5", className)}>
      <div className="flex items-center gap-2">
        <button onClick={toggle} aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2 text-left">
          {icon}
          <span className="min-w-0">
            <span className="h-section block truncate">{title}</span>
            {subtitle && <span className="mt-0.5 block text-xs text-muted">{subtitle}</span>}
          </span>
          {badge && <span className="ml-1 shrink-0">{badge}</span>}
          <ChevronDown size={15}
            className={clsx("ml-auto shrink-0 text-muted transition-transform", open && "rotate-180")} />
        </button>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22 }}
            className="overflow-hidden">
            <div className="pt-4">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}

/* ---------- ConfirmButton: two-tap destructive action ---------- */
export function ConfirmButton({
  onConfirm, label = "Delete", confirmLabel = "Confirm delete", busy, size = "sm", className, icon = true,
}: {
  onConfirm: () => void | Promise<void>;
  label?: string; confirmLabel?: string; busy?: boolean;
  size?: "sm" | "md"; className?: string; icon?: boolean;
}) {
  const [arm, setArm] = useState(false);
  useEffect(() => {
    if (!arm) return;
    const t = setTimeout(() => setArm(false), 3500);
    return () => clearTimeout(t);
  }, [arm]);
  const base = size === "sm" ? "!px-2.5 !py-1 text-xs" : "";
  if (!arm)
    return (
      <button type="button" onClick={() => setArm(true)} disabled={busy}
        className={clsx("btn-ghost text-muted hover:text-down", base, className)} aria-label={label}>
        {icon && <Trash2 size={size === "sm" ? 13 : 15} />}{label}
      </button>
    );
  return (
    <span className={clsx("inline-flex items-center gap-1", className)}>
      <button type="button" onClick={() => { setArm(false); onConfirm(); }} disabled={busy}
        className={clsx("btn-danger", base)}>
        {confirmLabel}
      </button>
      <button type="button" onClick={() => setArm(false)} className={clsx("btn-ghost", base)} aria-label="Cancel">
        <X size={13} />
      </button>
    </span>
  );
}

/* ---------- Toasts ---------- */
type Toast = { id: number; kind: "ok" | "err"; text: string };
const ToastCtx = createContext<{ toast: (text: string, kind?: Toast["kind"]) => void }>({ toast: () => {} });
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const toast = useCallback((text: string, kind: Toast["kind"] = "ok") => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs, { id, kind, text }]);
    setTimeout(() => setItems((xs) => xs.filter((t) => t.id !== id)), kind === "err" ? 5000 : 2800);
  }, []);
  return (
    <ToastCtx.Provider value={{ toast }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6">
        <AnimatePresence>
          {items.map((t) => (
            <motion.div key={t.id} initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className={clsx("card pointer-events-auto flex items-center gap-2 !px-4 !py-2.5 text-sm shadow-lift",
                t.kind === "err" ? "text-down" : "")}>
              {t.kind === "err" ? <AlertCircle size={16} /> : <CheckCircle2 size={16} className="text-up" />}
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Empty / Skeleton ---------- */
export function Empty({ icon, title, hint, action }: {
  icon?: React.ReactNode; title: string; hint?: string; action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center py-8 text-center">
      {icon && <div className="mb-3 text-muted">{icon}</div>}
      <p className="font-medium">{title}</p>
      {hint && <p className="mt-1 max-w-xs text-sm text-muted">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skel h-10 w-full" style={{ opacity: 1 - i * 0.18 }} />
      ))}
    </div>
  );
}

/* error text from api */
export const errMsg = (e: unknown, fallback = "Something went wrong") =>
  (e as any)?.message || fallback;
