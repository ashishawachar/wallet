/* On-demand Google Fonts for themes — instead of bundling 14 families
   via next/font, each world loads only the 1-3 families it actually uses.
   `--f-*`/`--t-*` vars in globals.css are plain family-name strings; the
   fonts arrive via <link> tags injected here / in the boot script. */

const G = "https://fonts.googleapis.com/css2?display=swap&family=";

/** css var name → Google Fonts css2 family param */
export const FONT_CSS: Record<string, string> = {
  "--f-shantell":   "Shantell+Sans:wght@400;500;600;700",
  "--f-fredoka":    "Fredoka:wght@400;500;600;700",
  "--f-patrick":    "Patrick+Hand:wght@400",
  "--f-kalam":      "Kalam:wght@400;700",
  "--f-gloria":     "Gloria+Hallelujah",
  "--f-chewy":      "Chewy",
  "--f-caveat":     "Caveat:wght@500;600;700",
  "--t-pirata":     "Pirata+One",
  "--t-press":      "Press+Start+2P",
  "--t-cinzel-dec": "Cinzel+Decorative:wght@400;700",
  "--t-cinzel":     "Cinzel:wght@400;700",
  "--t-elite":      "Special+Elite",
  "--t-uncial":     "Uncial+Antiqua",
  /* professional-style faces (loaded per theme, like doodle) */
  "--p-fraunces":   "Fraunces:wght@400;600;700",
  "--p-public":     "Public+Sans:wght@400;500;600;700",
  "--p-cormorant":  "Cormorant+Garamond:wght@500;600;700",
  "--p-sourcesans": "Source+Sans+3:wght@400;500;600;700",
  "--p-sourceserif":"Source+Serif+4:opsz,wght@8..60,400;8..60,600",
  "--p-spectral":   "Spectral:wght@400;500;600;700",
  "--p-worksans":   "Work+Sans:wght@400;500;600;700",
  "--p-lato":       "Lato:wght@400;700",
  "--p-grotesk":    "Space+Grotesk:wght@400;500;600;700",
  "--p-dmsans":     "DM+Sans:wght@400;500;700",
  "--p-playfair":   "Playfair+Display:wght@500;600;700",
  "--p-ibmplex":    "IBM+Plex+Sans:wght@400;500;600;700",
  "--p-newsreader": "Newsreader:opsz,wght@6..72,400;6..72,600",
  "--p-sora":       "Sora:wght@400;500;600;700",
  "--p-manrope":    "Manrope:wght@400;500;600;700",
  "--p-archivo":    "Archivo:wght@500;600;700",
  "--p-nunito":     "Nunito+Sans:wght@400;600;700",
  "--p-lexend":     "Lexend:wght@400;500;600;700",
  "--p-marcellus":  "Marcellus",
};

/** doodle body-font pack → css var */
export const PACK_FONT: Record<string, string> = {
  sketch: "--f-shantell", rounded: "--f-fredoka", notebook: "--f-patrick",
  marker: "--f-kalam", chalk: "--f-gloria",
};

/** theme → display/head font var (mirrors --font-head rules in globals) */
export const THEME_HEAD: Record<string, string> = {
  aura: "--f-chewy", wizard: "--f-caveat", pirate: "--t-pirata",
  vinci: "--f-caveat", neon: "--t-press", hogwarts: "--t-cinzel-dec",
  thrones: "--t-cinzel", sherlock: "--t-elite", rings: "--t-uncial",
  mono: "--f-chewy", sakura: "--f-caveat", space: "--t-press",
  stark: "--t-cinzel", gotham: "--t-elite", arrakis: "--t-cinzel-dec",
  galaxy: "--t-press", panda: "--f-caveat", dragon: "--t-uncial",
};

/** themes that pin a handwritten body font regardless of pack */
export const THEME_BODY: Record<string, string> = {
  pirate: "--f-shantell", neon: "--f-shantell", sherlock: "--f-shantell",
};

/** professional style: per-theme display font (mirrors .style-pro.theme-* ) */
export const PRO_HEAD: Record<string, string> = {
  aura: "--p-fraunces", wizard: "--p-cormorant", pirate: "--p-spectral",
  vinci: "--p-cormorant", neon: "--p-grotesk", hogwarts: "--p-playfair",
  thrones: "--p-playfair", sherlock: "--p-newsreader", rings: "--p-spectral",
  mono: "--p-sora", sakura: "--p-fraunces", space: "--p-grotesk",
  stark: "--p-archivo", gotham: "--p-marcellus", arrakis: "--p-fraunces",
  galaxy: "--p-sora", panda: "--p-lexend", dragon: "--p-marcellus",
};

/** pro body-font packs — user-selectable, mirrors doodle's handwriting packs */
export const PPACK_FONT: Record<string, string> = {
  modern: "--p-public", humanist: "--p-sourcesans",
  technical: "--p-ibmplex", rounded: "--p-nunito",
  editorial: "--p-sourceserif",
};

/** professional style: per-theme body font */
export const PRO_BODY: Record<string, string> = {
  aura: "--p-public", wizard: "--p-sourcesans", pirate: "--p-worksans",
  vinci: "--p-lato", neon: "--p-dmsans", hogwarts: "--p-sourceserif",
  thrones: "--p-ibmplex", sherlock: "--p-sourceserif", rings: "--p-public",
  mono: "--p-manrope", sakura: "--p-nunito", space: "--p-manrope",
  stark: "--p-ibmplex", gotham: "--p-worksans", arrakis: "--p-lato",
  galaxy: "--p-dmsans", panda: "--p-nunito", dragon: "--p-sourceserif",
};

/** vars the current prefs need loaded */
export function neededFontVars(themeId: string, style: string, pack: string,
                               proFont = "theme"): string[] {
  const vars = new Set<string>();
  if (THEME_BODY[themeId]) vars.add(THEME_BODY[themeId]);
  if (style === "doodle") {
    vars.add(PACK_FONT[pack] ?? "--f-shantell");
    vars.add(THEME_HEAD[themeId] ?? "--f-chewy");
  } else {
    // pro: same two-font budget — display face per theme, body from the
    // user's pro pack ("theme" = the theme's curated body font)
    vars.add(proFont !== "theme" && PPACK_FONT[proFont]
      ? PPACK_FONT[proFont]
      : (PRO_BODY[themeId] ?? "--p-public"));
    vars.add(PRO_HEAD[themeId] ?? "--p-fraunces");
  }
  return [...vars];
}

/** Load a single font var's webfont (idempotent). */
export function ensureFontVar(v: string): void {
  if (!FONT_CSS[v] ||
      document.querySelector(`link[data-font-var="${v}"]`)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = G + FONT_CSS[v];
  link.dataset.fontVar = v;
  document.head.appendChild(link);
}

/** Inject Google Fonts <link>s for the given prefs; returns vars it loaded. */
export function ensureThemeFonts(themeId: string, style: string, pack: string,
                                 proFont = "theme"): void {
  for (const v of neededFontVars(themeId, style, pack, proFont)) ensureFontVar(v);
}
