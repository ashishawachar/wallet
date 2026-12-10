/* Shared by the server root layout (inline <head> script) and ThemeProvider.
   Kept free of "use client" so the server can import the string itself. */

import { FONT_CSS, PACK_FONT, THEME_HEAD, THEME_BODY,
         PRO_HEAD, PRO_BODY, PPACK_FONT } from "./themeFonts";

export const THEME_KEYS = {
  theme: "wallet_theme_id", mode: "wallet_theme", style: "wallet_style",
  font: "wallet_font", profont: "wallet_profont",
} as const;

/* Runs before first paint: applies saved theme classes AND starts loading
   the fonts that world needs, so nothing flashes unstyled. Must mirror
   readPrefs/applyPrefs + neededFontVars. */
export const THEME_BOOT_SCRIPT = `(function(){try{var s=localStorage,e=document.documentElement,m=s.getItem("${THEME_KEYS.mode}");var d=m?m==="dark":matchMedia("(prefers-color-scheme: dark)").matches;var t=s.getItem("${THEME_KEYS.theme}")||"aura",st=s.getItem("${THEME_KEYS.style}")||"pro",f=s.getItem("${THEME_KEYS.font}")||"sketch",pf=s.getItem("${THEME_KEYS.profont}")||"theme";e.classList.add("theme-"+t,"style-"+st,"font-"+f);if(pf!=="theme")e.classList.add("pfont-"+pf);if(d)e.classList.add("dark");var FC=${JSON.stringify(FONT_CSS)},PF=${JSON.stringify(PACK_FONT)},TH=${JSON.stringify(THEME_HEAD)},TB=${JSON.stringify(THEME_BODY)},PH=${JSON.stringify(PRO_HEAD)},PB=${JSON.stringify(PRO_BODY)},PP=${JSON.stringify(PPACK_FONT)};var need={};if(TB[t])need[TB[t]]=1;if(st==="doodle"){need[PF[f]||"--f-shantell"]=1;need[TH[t]||"--f-chewy"]=1}else{need[(pf!=="theme"&&PP[pf])?PP[pf]:(PB[t]||"--p-public")]=1;need[PH[t]||"--p-fraunces"]=1}for(var v in need){var l=document.createElement("link");l.rel="stylesheet";l.href="https://fonts.googleapis.com/css2?display=swap&family="+FC[v];l.setAttribute("data-font-var",v);document.head.appendChild(l)}}catch(_){}})();`;
