"use client";
import { useEffect } from "react";
import { useTheme } from "@/components/ThemeProvider";

/* Browser-tab icon follows the theme: accent tile + the theme's line mark
   (read from any ThemeMark already rendered on the page). */
export function ThemeFavicon() {
  const { theme, dark, style } = useTheme();
  useEffect(() => {
    const t = setTimeout(() => {
      const src = document.querySelector<SVGSVGElement>(`svg[data-theme-mark="${theme.id}"]`);
      const inner = src?.innerHTML || `<circle cx="12" cy="12" r="7"/>`;
      const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "79 70 229";
      const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">` +
        `<rect width="32" height="32" rx="9" fill="rgb(${accent})"/>` +
        `<g transform="translate(4 4)" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${inner}</g>` +
        `</svg>`;
      let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
      if (!link) { link = document.createElement("link"); link.rel = "icon"; document.head.appendChild(link); }
      link.type = "image/svg+xml";
      link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      document.title = theme.appName;
    }, 50);
    return () => clearTimeout(t);
  }, [theme.id, theme.appName, dark, style]);
  return null;
}
