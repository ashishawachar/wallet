"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Pencil, Plus, Search, X } from "lucide-react";
import clsx from "clsx";
import { api } from "@/lib/api";
import { ConfirmButton, Empty, Skeleton, useToast, errMsg } from "@/components/ui";
import { CategoryIcon, CATEGORY_ICONS, CATEGORY_ICON_NAMES } from "@/components/Icons";

export interface Category {
  id: string;
  name: string;
  kind: "expense" | "income" | "both" | string;
  icon?: string | null;
  color?: string | null;
  is_system?: boolean;
}

type CatKind = "expense" | "income" | "both";
const KINDS: { key: CatKind; label: string }[] = [
  { key: "expense", label: "Expense" },
  { key: "income", label: "Income" },
  { key: "both", label: "Both" },
];

const COLOR_PRESETS = [
  "#ef4444", "#f97316", "#f59e0b", "#84cc16", "#10b981",
  "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899", "#64748b",
];

export const notifyCategoriesChanged = () =>
  window.dispatchEvent(new Event("categories:changed"));

/* ---------- Icon picker: searchable grid of CATEGORY_ICON_NAMES ---------- */
export function IconPicker({ value, onChange, color, compact }: {
  value: string; onChange: (icon: string) => void; color?: string | null; compact?: boolean;
}) {
  const [q, setQ] = useState("");
  const names = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return qq ? CATEGORY_ICON_NAMES.filter((n) => n.includes(qq)) : CATEGORY_ICON_NAMES;
  }, [q]);
  return (
    <div>
      <div className="relative">
        <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
        <input className="input !py-1.5 !pl-8 text-[13px]" value={q}
          onChange={(e) => setQ(e.target.value)} placeholder="Search icons" aria-label="Search icons" />
      </div>
      <div className={clsx("mt-2 flex flex-wrap gap-1.5 overflow-y-auto pr-1",
        compact ? "max-h-[124px]" : "max-h-[172px]")}>
        {names.map((n) => {
          const Icon = CATEGORY_ICONS[n];
          const active = value === n;
          return (
            <button key={n} type="button" title={n} aria-label={n} aria-pressed={active}
              onClick={() => onChange(n)}
              className={clsx("grid h-9 w-9 place-items-center rounded-lg border transition",
                active
                  ? "border-accent bg-accent/10 text-accent"
                  : "border-border text-muted hover:border-ink/30 hover:text-ink")}
              style={active && color ? { color, borderColor: color, background: `${color}22` } : undefined}>
              <Icon size={16} />
            </button>
          );
        })}
        {names.length === 0 && (
          <p className="py-2 text-xs text-muted">No icons match “{q}”.</p>
        )}
      </div>
    </div>
  );
}

/* ---------- Color swatches ---------- */
function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {COLOR_PRESETS.map((c) => (
        <button key={c} type="button" aria-label={c} aria-pressed={value === c}
          onClick={() => onChange(c)}
          className={clsx("grid h-7 w-7 place-items-center rounded-full border-2 transition",
            value === c ? "border-ink" : "border-transparent hover:scale-110")}
          style={{ background: c }}>
          {value === c && <Check size={13} className="text-white" />}
        </button>
      ))}
      <label className="relative grid h-7 w-7 cursor-pointer place-items-center overflow-hidden rounded-full border border-dashed border-border text-muted"
        title="Custom colour">
        <Plus size={13} />
        <input type="color" value={value || "#4f46e5"} aria-label="Custom colour"
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
      </label>
      {value && (
        <button type="button" onClick={() => onChange("")}
          className="btn-ghost !px-2 !py-1 text-xs text-muted">Clear</button>
      )}
    </div>
  );
}

/* ---------- Inline create / edit form ---------- */
function CategoryForm({ initial, lockKind, onDone, onCancel }: {
  initial?: Partial<Category>;
  lockKind?: boolean;
  onDone: (cat: Category) => void;
  onCancel: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState(initial?.name || "");
  const [kind, setKind] = useState<CatKind>((initial?.kind as CatKind) || "expense");
  const [icon, setIcon] = useState(initial?.icon || "");
  const [color, setColor] = useState(initial?.color || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const isEdit = !!initial?.id;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) { setErr("Give it a name"); return; }
    setBusy(true); setErr("");
    try {
      const body = { name: n, kind, icon: icon || null, color: color || null };
      const cat = isEdit
        ? await api.patch<Category>(`/api/categories/${initial!.id}`, body)
        : await api.post<Category>("/api/categories", body);
      toast(isEdit ? "Category updated" : `Added “${n}”`);
      notifyCategoriesChanged();
      onDone(cat);
    } catch (e) {
      setErr(errMsg(e, "Couldn't save category"));
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-border bg-ink/[0.02] p-3 dark:bg-white/[0.03]">
      <div className="flex items-center gap-3">
        <CategoryIcon name={name} icon={icon} color={color} size={18} tile />
        <input className="input" value={name} autoFocus required
          onChange={(e) => setName(e.target.value)} placeholder="Category name" aria-label="Category name" />
      </div>

      {!lockKind && (
        <div className="flex rounded-xl border border-border bg-surface p-1" role="radiogroup" aria-label="Kind">
          {KINDS.map((k) => (
            <button key={k.key} type="button" role="radio" aria-checked={kind === k.key}
              onClick={() => setKind(k.key)}
              className={clsx("flex-1 rounded-lg px-2 py-1.5 text-[13px] font-medium transition",
                kind === k.key ? "bg-accent text-white" : "text-muted hover:text-ink")}>
              {k.label}
            </button>
          ))}
        </div>
      )}

      <div>
        <div className="label mb-1.5">Icon</div>
        <IconPicker value={icon} onChange={setIcon} color={color} />
      </div>

      <div>
        <div className="label mb-1.5">Colour</div>
        <ColorPicker value={color} onChange={setColor} />
      </div>

      {err && <p className="text-xs text-down">{err}</p>}

      <div className="flex gap-2">
        <button type="submit" className="btn-primary flex-1" disabled={busy}>
          {busy ? "Saving…" : isEdit ? "Save changes" : "Add category"}
        </button>
        <button type="button" className="btn-outline" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

/* ---------- Manager: grouped list + inline forms ---------- */
export function CategoryManager() {
  const { toast } = useToast();
  const [cats, setCats] = useState<Category[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(() =>
    api.get<Category[]>("/api/categories").then(setCats)
      .catch((e) => { setCats([]); toast(errMsg(e, "Couldn't load categories"), "err"); }),
  [toast]);

  useEffect(() => { load(); }, [load]);

  async function remove(c: Category) {
    try {
      await api.del(`/api/categories/${c.id}`);
      toast(`Deleted “${c.name}” — its transactions moved to Other`);
      notifyCategoriesChanged();
      await load();
    } catch (e) {
      toast(errMsg(e, "Couldn't delete category"), "err");
    }
  }

  if (cats === null) return <Skeleton rows={4} />;

  const groups = KINDS.map((k) => ({ ...k, items: cats.filter((c) => c.kind === k.key) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="space-y-4">
      {cats.length === 0 && !creating && (
        <Empty title="No categories yet" hint="Create one to start sorting your spending." />
      )}

      {groups.map((g) => (
        <div key={g.key}>
          <div className="label mb-1">{g.label}</div>
          <div className="divide-y divide-border rounded-xl border border-border">
            {g.items.map((c) => (
              <div key={c.id} className="px-3 py-2">
                {editing === c.id ? (
                  <CategoryForm initial={c}
                    onDone={() => { setEditing(null); load(); }}
                    onCancel={() => setEditing(null)} />
                ) : (
                  <div className="flex items-center gap-3">
                    <CategoryIcon name={c.name} icon={c.icon} color={c.color} size={16} tile />
                    <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{c.name}</span>
                    <span className="chip hidden border border-border text-muted sm:inline-flex">{c.kind}</span>
                    <button type="button" aria-label={`Edit ${c.name}`}
                      onClick={() => { setCreating(false); setEditing(c.id); }}
                      className="btn-ghost !p-1.5 text-muted hover:text-accent">
                      <Pencil size={14} />
                    </button>
                    {c.name !== "Other" && (
                      <ConfirmButton label="" confirmLabel="Delete" onConfirm={() => remove(c)} />
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}

      {creating ? (
        <CategoryForm onDone={() => { setCreating(false); load(); }}
          onCancel={() => setCreating(false)} />
      ) : (
        <button type="button" className="btn-outline w-full text-muted"
          onClick={() => { setEditing(null); setCreating(true); }}>
          <Plus size={15} /> New category
        </button>
      )}
    </div>
  );
}

/* ---------- Picker chips: for QuickAdd & friends ---------- */
export function CategoryPickerChips({ categories, value, onChange, kind, onCreate }: {
  categories: Category[];
  value: string;
  onChange: (id: string) => void;
  kind: "expense" | "income";
  onCreate?: (cat: Category) => void;
}) {
  const { toast } = useToast();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { setAdding(false); setName(""); setIcon(""); }, [kind]);

  async function create() {
    const n = name.trim();
    if (!n || busy) return;
    setBusy(true);
    try {
      const cat = await api.post<Category>("/api/categories", { name: n, kind, icon: icon || null });
      toast(`Added “${n}”`);
      notifyCategoriesChanged();
      onCreate?.(cat);
      onChange(cat.id);
      setAdding(false); setName(""); setIcon("");
    } catch (e) {
      toast(errMsg(e, "Couldn't create category"), "err");
    } finally { setBusy(false); }
  }

  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        {categories.map((c) => {
          const active = value === c.id;
          return (
            <button key={c.id} type="button" aria-pressed={active}
              onClick={() => onChange(active ? "" : c.id)}
              className={clsx("chip inline-flex items-center gap-1.5 border transition",
                active
                  ? "border-accent bg-accent/10 text-accent"
                  : "border-border text-muted hover:text-ink")}
              style={active && c.color ? { color: c.color, borderColor: c.color, background: `${c.color}1a` } : undefined}>
              <CategoryIcon name={c.name} icon={c.icon} color={active ? undefined : c.color} size={13} />
              {c.name}
            </button>
          );
        })}
        <button type="button" onClick={() => setAdding((v) => !v)} aria-expanded={adding}
          className={clsx("chip inline-flex items-center gap-1 border border-dashed transition",
            adding ? "border-accent text-accent" : "border-border text-muted hover:text-ink")}>
          {adding ? <X size={12} /> : <Plus size={12} />} New
        </button>
      </div>

      {adding && (
        <div className="mt-2 space-y-2 rounded-xl border border-border bg-ink/[0.02] p-2.5 dark:bg-white/[0.03]">
          <div className="flex items-center gap-2">
            <CategoryIcon name={name} icon={icon} size={14} tile />
            <input className="input !py-1.5 text-[13px]" value={name} autoFocus
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); create(); } }}
              placeholder={`New ${kind} category`} aria-label="New category name" />
            <button type="button" className="btn-primary !px-3 !py-1.5 text-[13px]"
              disabled={busy || !name.trim()} onClick={create}>
              {busy ? "…" : "Add"}
            </button>
          </div>
          <IconPicker value={icon} onChange={setIcon} compact />
        </div>
      )}
    </div>
  );
}
