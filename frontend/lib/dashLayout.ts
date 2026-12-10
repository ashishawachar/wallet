/* Customizable wallet dashboard layout — order, hidden sections and
   width overrides persisted per device. */

export type SectionId =
  | "hero" | "copilot" | "momentum" | "owed" | "youowe" | "challenges"
  | "quick" | "cards" | "month" | "upcoming" | "recent";

export interface DashLayout {
  order: SectionId[];
  hidden: SectionId[];
  wide: SectionId[];          // sections widened from their default span
}

export const DEFAULT_ORDER: SectionId[] = [
  "hero", "copilot", "momentum", "owed", "youowe", "challenges",
  "quick", "cards", "month", "upcoming", "recent",
];

/** which customizations each section supports */
export const SECTION_RULES: Record<SectionId, {
  label: string; hideable: boolean; widen: boolean;
}> = {
  hero:       { label: "Balance",      hideable: false, widen: false },
  copilot:    { label: "Copilot",      hideable: true,  widen: false },
  momentum:   { label: "Streak & level", hideable: true, widen: true },
  owed:       { label: "Owed to you",  hideable: true,  widen: true },
  youowe:     { label: "You owe",      hideable: true,  widen: true },
  challenges: { label: "Challenges",   hideable: true,  widen: false },
  quick:      { label: "Quick actions", hideable: true, widen: true },
  cards:      { label: "Your cards",   hideable: true,  widen: true },
  month:      { label: "This month",   hideable: true,  widen: true },
  upcoming:   { label: "Coming up",    hideable: true,  widen: true },
  recent:     { label: "Recent",       hideable: true,  widen: false },
};

const KEY = "wallet_dash_layout";

export function loadLayout(): DashLayout {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { order: [...DEFAULT_ORDER], hidden: [], wide: [] };
    const p = JSON.parse(raw);
    const known = new Set(DEFAULT_ORDER);
    const order = (p.order || []).filter((id: string) => known.has(id as SectionId));
    for (const id of DEFAULT_ORDER) if (!order.includes(id)) order.push(id);
    return {
      order,
      hidden: (p.hidden || []).filter((id: string) => known.has(id as SectionId)),
      wide: (p.wide || []).filter((id: string) => known.has(id as SectionId)),
    };
  } catch {
    return { order: [...DEFAULT_ORDER], hidden: [], wide: [] };
  }
}

export function saveLayout(l: DashLayout) {
  try { localStorage.setItem(KEY, JSON.stringify(l)); } catch {}
}

export function resetLayout() {
  try { localStorage.removeItem(KEY); } catch {}
}
