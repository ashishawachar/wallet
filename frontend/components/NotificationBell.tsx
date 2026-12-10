"use client";
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Bell, CheckCheck, X, Trash2 } from "lucide-react";
import Link from "next/link";
import { api } from "@/lib/api";
import { useToast, errMsg } from "@/components/ui";
import clsx from "clsx";

interface Notif { id: string; kind: string; title: string; body: string; read: boolean; created_at: string; }

function ago(iso: string) {
  const d = new Date((iso || "").replace(" ", "T")).getTime();
  if (isNaN(d)) return "";
  const m = Math.round((Date.now() - d) / 60000);
  if (m < 1) return "now"; if (m < 60) return `${m}m`;
  const h = Math.round(m / 60); if (h < 24) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

export function NotificationBell() {
  const [items, setItems] = useState<Notif[]>([]);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  const load = () => api.get<Notif[]>("/api/notifications").then(setItems).catch(() => {});
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    const onRefresh = () => load();
    window.addEventListener("wallet:refresh", onRefresh);
    return () => { clearInterval(t); window.removeEventListener("wallet:refresh", onRefresh); };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc); document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const unread = items.filter((n) => !n.read).length;

  async function markRead(n: Notif) {
    if (n.read) return;
    setItems((xs) => xs.map((x) => x.id === n.id ? { ...x, read: true } : x));
    try { await api.post(`/api/notifications/${n.id}/read`); } catch (e) { toast(errMsg(e), "err"); }
  }
  async function markAll() {
    const un = items.filter((n) => !n.read);
    setItems((xs) => xs.map((x) => ({ ...x, read: true })));
    try { await Promise.all(un.map((n) => api.post(`/api/notifications/${n.id}/read`))); }
    catch (e) { toast(errMsg(e), "err"); }
  }
  async function dismiss(n: Notif) {
    setItems((xs) => xs.filter((x) => x.id !== n.id));
    try { await api.del(`/api/notifications/${n.id}`); }
    catch (e) { toast(errMsg(e), "err"); load(); }
  }
  async function clearRead() {
    const read = items.filter((n) => n.read);
    setItems((xs) => xs.filter((x) => !x.read));
    try { await api.del("/api/notifications"); }
    catch (e) { toast(errMsg(e), "err"); setItems((xs) => [...xs, ...read]); }
  }

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((v) => !v)} aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        aria-expanded={open} className="btn-ghost relative !p-2 text-muted">
        <Bell size={17} />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-down px-1 text-[10px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }} transition={{ duration: 0.16 }}
            className="card absolute right-0 top-11 z-50 w-[340px] max-w-[calc(100vw-2rem)] !p-0 shadow-lift">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <span className="h-section">Notifications</span>
              <span className="flex items-center gap-1">
                {unread > 0 && (
                  <button onClick={markAll} className="btn-ghost !px-2 !py-1 text-xs">
                    <CheckCheck size={13} /> Mark all read
                  </button>
                )}
                {items.some((n) => n.read) && (
                  <button onClick={clearRead} className="btn-ghost !px-2 !py-1 text-xs text-muted hover:text-down">
                    <Trash2 size={13} /> Clear read
                  </button>
                )}
              </span>
            </div>
            <div className="max-h-[60vh] overflow-y-auto">
              {items.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-muted">All quiet — nothing to report.</p>
              ) : items.slice(0, 20).map((n) => (
                <div key={n.id}
                  className={clsx("group flex w-full items-start gap-3 px-4 py-3 transition hover:bg-ink/[0.03]",
                    "border-b border-border last:border-b-0")}>
                  <button onClick={() => markRead(n)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
                    <span className={clsx("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.read ? "bg-border" : "bg-accent")} />
                    <span className="min-w-0 flex-1">
                      <span className={clsx("block truncate text-[13px]", n.read ? "text-muted" : "font-semibold")}>{n.title}</span>
                      {n.body && <span className="block truncate text-xs text-muted">{n.body}</span>}
                    </span>
                    <span className="shrink-0 text-[11px] text-muted">{ago(n.created_at)}</span>
                  </button>
                  <button onClick={() => dismiss(n)} aria-label="Dismiss notification"
                    className={clsx("btn-ghost !p-1 text-muted hover:text-down transition",
                      n.read ? "opacity-60" : "opacity-0 group-hover:opacity-100")}>
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
            <Link href="/settings" onClick={() => setOpen(false)}
              className="block border-t border-border px-4 py-2 text-center text-xs text-accent hover:bg-ink/[0.03]">
              View all in Settings
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
