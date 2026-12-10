"use client";
import { createContext, useContext, useEffect, useLayoutEffect, useState } from "react";
import { flushSync } from "react-dom";
import { THEMES, ThemeDef, themeById, StyleId, STYLES } from "@/lib/themes";
import { THEME_KEYS } from "@/lib/themeBoot";
import { ensureThemeFonts } from "@/lib/themeFonts";

export const FONT_PACKS = [
  { id: "sketch", label: "Sketch", desc: "Hand-drawn & rounded" },
  { id: "rounded", label: "Rounded", desc: "Bubble cartoon" },
  { id: "notebook", label: "Notebook", desc: "Neat handwriting" },
  { id: "marker", label: "Marker", desc: "Chunky felt-tip" },
  { id: "chalk", label: "Chalk", desc: "Blackboard scrawl" },
] as const;
export type FontPack = (typeof FONT_PACKS)[number]["id"];

export const PRO_PACKS = [
  { id: "theme", label: "Theme's pick", desc: "The world's own pairing" },
  { id: "modern", label: "Modern", desc: "Public Sans — clean neutral" },
  { id: "humanist", label: "Humanist", desc: "Source Sans — warm readable" },
  { id: "technical", label: "Technical", desc: "IBM Plex — engineered" },
  { id: "rounded", label: "Rounded", desc: "Nunito Sans — soft friendly" },
  { id: "editorial", label: "Editorial", desc: "Source Serif — print feel" },
] as const;
export type ProFont = (typeof PRO_PACKS)[number]["id"];

interface ThemeCtx {
  theme: ThemeDef;
  dark: boolean;
  toggle: () => void;
  setTheme: (id: string) => void;
  style: StyleId;
  setStyle: (id: StyleId) => void;
  fontPack: FontPack;
  setFontPack: (id: FontPack) => void;
  proFont: ProFont;
  setProFont: (id: ProFont) => void;
  /** false until saved prefs are read on the client — before that `theme`
   *  is the default and must not be rendered as if it were the user's. */
  hydrated: boolean;
}

const Ctx = createContext<ThemeCtx>({
  theme: THEMES[0], dark: false, toggle: () => {}, setTheme: () => {},
  style: "pro", setStyle: () => {},
  fontPack: "sketch", setFontPack: () => {},
  proFont: "theme", setProFont: () => {},
  hydrated: false,
});
export const useTheme = () => useContext(Ctx);

const KEYS = THEME_KEYS;   // boot script in lib/themeBoot must match readPrefs/applyPrefs

interface Prefs { themeId: string; dark: boolean; style: StyleId;
                 fontPack: FontPack; proFont: ProFont }

const DEFAULT_PREFS: Prefs = { themeId: "aura", dark: false, style: "pro",
                               fontPack: "sketch", proFont: "theme" };

function readPrefs(): Prefs {
  const rawTheme = localStorage.getItem(KEYS.theme);
  const themeId = THEMES.some((t) => t.id === rawTheme) ? rawTheme! : "aura";
  const savedMode = localStorage.getItem(KEYS.mode);
  const dark = savedMode ? savedMode === "dark"
    : window.matchMedia("(prefers-color-scheme: dark)").matches;
  const rawStyle = localStorage.getItem(KEYS.style);
  const style = (STYLES.some((s) => s.id === rawStyle) ? rawStyle : "pro") as StyleId;
  const rawFont = localStorage.getItem(KEYS.font);
  const fontPack = (FONT_PACKS.some((f) => f.id === rawFont) ? rawFont : "sketch") as FontPack;
  const rawPFont = localStorage.getItem(KEYS.profont);
  const proFont = (PRO_PACKS.some((f) => f.id === rawPFont) ? rawPFont : "theme") as ProFont;
  return { themeId, dark, style, fontPack, proFont };
}

function applyPrefs(p: Prefs) {
  const el = document.documentElement;
  el.classList.remove(...THEMES.map((t) => `theme-${t.id}`));
  el.classList.add(`theme-${p.themeId}`);
  el.classList.toggle("dark", p.dark);
  el.classList.remove(...STYLES.map((s) => `style-${s.id}`));
  el.classList.add(`style-${p.style}`);
  el.classList.remove(...FONT_PACKS.map((f) => `font-${f.id}`));
  el.classList.add(`font-${p.fontPack}`);
  el.classList.remove(...PRO_PACKS.filter((f) => f.id !== "theme")
    .map((f) => `pfont-${f.id}`));
  if (p.proFont !== "theme") el.classList.add(`pfont-${p.proFont}`);
  ensureThemeFonts(p.themeId, p.style, p.fontPack, p.proFont);
}

function savePrefs(p: Prefs) {
  localStorage.setItem(KEYS.theme, p.themeId);
  localStorage.setItem(KEYS.mode, p.dark ? "dark" : "light");
  localStorage.setItem(KEYS.style, p.style);
  localStorage.setItem(KEYS.font, p.fontPack);
  localStorage.setItem(KEYS.profont, p.proFont);
}

// layout effects run before paint — used so the saved theme is in place on
// the very first client frame (useEffect would paint the default first)
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

type VTDoc = Document & { startViewTransition?: (cb: () => void) => unknown };

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [hydrated, setHydrated] = useState(false);

  useIsoLayoutEffect(() => {
    setPrefs(readPrefs());
    setHydrated(true);
  }, []);

  useIsoLayoutEffect(() => {
    if (!hydrated) return;       // boot script already set the classes
    applyPrefs(prefs);
    savePrefs(prefs);
  }, [prefs, hydrated]);

  /** Mode / style / font swaps crossfade via the View Transitions API
   *  (Chromium, Safari 18+); world changes skip it — ThemeTransition's
   *  overlay covers those. Falls back to an instant swap. */
  const update = (patch: Partial<Prefs>, crossfade = true) => {
    const doc = document as VTDoc;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (crossfade && !reduce && doc.startViewTransition) {
      doc.startViewTransition(() => {
        flushSync(() => setPrefs((prev) => ({ ...prev, ...patch })));
      });
    } else {
      setPrefs((prev) => ({ ...prev, ...patch }));
    }
  };

  return (
    <Ctx.Provider value={{
      theme: themeById(prefs.themeId),
      dark: prefs.dark,
      toggle: () => update({ dark: !prefs.dark }),
      setTheme: (id) => { if (id !== prefs.themeId) update({ themeId: id }, false); },
      style: prefs.style,
      setStyle: (id) => { if (id !== prefs.style) update({ style: id }); },
      fontPack: prefs.fontPack,
      setFontPack: (id) => { if (id !== prefs.fontPack) update({ fontPack: id }); },
      proFont: prefs.proFont,
      setProFont: (id) => { if (id !== prefs.proFont) update({ proFont: id }); },
      hydrated,
    }}>
      {children}
    </Ctx.Provider>
  );
}
