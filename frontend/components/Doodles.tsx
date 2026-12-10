"use client";

/* Decorative accents — one shared artwork set for both styles.
   - Doodle: small 24x24 accents (coin, piggy, plant, ...)
   - ThemeScene: a 160x110 illustrated scene per theme (login, chat empty)
   Professional renders the same paths with a crisper stroke; Doodle keeps
   the sketchier weight. Everything renders in currentColor. */
import { useTheme } from "@/components/ThemeProvider";

export function Doodle({
  name, size = 16, className, variant,
}: { name: string; size?: number; className?: string; variant?: "pro" | "doodle" }) {
  const { style } = useTheme();
  const pro = (variant ?? style) === "pro";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth={pro ? 1.9 : 1.6} strokeLinecap="round"
      strokeLinejoin="round" className={className} aria-hidden="true">
      {DOODLES[name] || DOODLES.coin}
    </svg>
  );
}

const DOODLES: Record<string, React.ReactNode> = {
  coin: (
    <>
      <circle cx="12" cy="12" r="7.5" />
      <path d="M9.5 9.2h5M9.5 12h5M10.8 9.2l3.6 5.6" />
    </>
  ),
  piggy: (
    <>
      <path d="M4.5 13.5c0-3.6 3.4-6 7.7-6 4.1 0 7.3 2.2 7.3 5.3 0 2.4-1.9 4.3-4.6 4.9l-.4 2.2h-3.2l-.4-1.5c-3.9-.5-6.4-2.5-6.4-4.9z" />
      <circle cx="9.2" cy="11" r=".9" fill="currentColor" stroke="none" />
      <path d="M3 12.8c.9-.3 1.5-.2 2 .4M12.5 7.5c1-1 2.4-1.3 3.5-.8" />
      <path d="M19.5 10.8c1-.8 1.4-1.9 1-2.9-.9.3-1.6 1-1.8 1.9" />
    </>
  ),
  plant: (
    <>
      <path d="M8 13.5h8l-1 7H9l-1-7z" />
      <path d="M12 13.5V9.8" />
      <path d="M12 10.5c-2.5.2-4-1.2-4.2-3.4 2.5-.2 4 1.2 4.2 3.4z" />
      <path d="M12 9.4c.4-2.3 2-3.6 4.2-3.6.2 2.4-1.5 3.9-4.2 3.6z" />
    </>
  ),
  sparkle: (
    <>
      <path d="M12 4l1.7 4.8L18.5 10.5l-4.8 1.7L12 17l-1.7-4.8L5.5 10.5l4.8-1.7L12 4z" />
      <path d="M19 16.5l.6 1.7 1.7.6-1.7.6-.6 1.7-.6-1.7-1.7-.6 1.7-.6.6-1.7z" />
    </>
  ),
  receipt: (
    <>
      <path d="M6 3.5h12V21l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3V3.5z" />
      <path d="M9 8h6M9 11.5h6M9 15h3.5" />
    </>
  ),
  coffee: (
    <>
      <path d="M5.5 10h10.5v5.5c0 2.8-2.2 5-5.3 5s-5.2-2.2-5.2-5V10z" />
      <path d="M16 11.5h1.6a2.4 2.4 0 010 4.8H16" />
      <path d="M8.5 7c0-1 .8-1 .8-2M11.5 7c0-1 .8-1 .8-2" />
    </>
  ),
  wallet: (
    <>
      <path d="M4 7.5h14.5A1.5 1.5 0 0120 9v9a2 2 0 01-2 2H6a2 2 0 01-2-2V7.5z" />
      <path d="M4 7.5V6a2 2 0 012-2h10" />
      <path d="M15.5 13.5H20v4h-4.5a2 2 0 010-4z" />
      <circle cx="16.8" cy="15.5" r=".8" fill="currentColor" stroke="none" />
    </>
  ),
  chart: (
    <>
      <path d="M4 4v16h16" />
      <path d="M8.5 15.5v-4M12.5 15.5V9M16.5 15.5v-7" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="8" r="4.5" />
      <path d="M11.2 11.2L20 20M17 17l2.5-2.5M14.5 14.5l2-2" />
    </>
  ),
  candle: (
    <>
      <path d="M9 11h6v9.5H9z" />
      <path d="M12 11V8.5c1.6-1.4 1.8-3.2 0-4.5-1.8 1.3-1.6 3.1 0 4.5z" />
      <path d="M7 20.5h10" />
    </>
  ),
  gem: (
    <>
      <path d="M7 4.5h10l4 5.5-9 10.5L3 10l4-5.5z" />
      <path d="M3 10h18M9.5 10L12 20.5M14.5 10L12 20.5M9.5 10L7 4.5M14.5 10l2.5-5.5" />
    </>
  ),
  bell: (
    <>
      <path d="M6 16.5v-5.5a6 6 0 1112 0v5.5l1.5 2.5H4.5l1.5-2.5z" />
      <path d="M10 21.5a2 2 0 004 0" />
    </>
  ),
  map: (
    <>
      <path d="M3.5 6.5l5-2 7 2 5-2v13l-5 2-7-2-5 2v-13z" />
      <path d="M8.5 4.5v13M15.5 6.5v13" />
      <path d="M6 9.5c1.5-1 3-1 4.5 0" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 18.5c.4-3.4 2.5-5.3 5.5-5.3s5.1 1.9 5.5 5.3" />
      <circle cx="16.6" cy="9.2" r="2.3" />
      <path d="M14.9 18.5c.3-2.3 1.5-3.9 3.5-4.2 1.3-.2 2.6.3 3.4 1.3" />
    </>
  ),
  handshake: (
    <>
      <path d="M2.5 8.5 6.8 7.2 11 9.3" />
      <path d="M21.5 8.5 17.2 7.2 13 9.3" />
      <path d="M7.8 10l4.2 4.4a1.6 1.6 0 0 0 2.3-.1l1.9-2" />
      <path d="M16.2 10 12 14.2" />
      <path d="M9.6 13.6l1.7 1.7M12.6 14.8l1.4 1.4M15.4 15.4l1 1" />
    </>
  ),
};

/* ---- per-theme scenes (160x110) ---------------------------------- */

const SCENES: Record<string, React.ReactNode> = {
  // Aura — wallet, coins and a spark
  aura: (
    <>
      <path d="M52 66h62a6 6 0 016 6v22a8 8 0 01-8 8H60a8 8 0 01-8-8V66z" />
      <path d="M52 66v-4a8 8 0 018-8h44" />
      <path d="M96 76h24v14H96a7 7 0 010-14z" />
      <circle cx="102" cy="83" r="2" fill="currentColor" stroke="none" />
      <circle cx="42" cy="50" r="10" />
      <path d="M38 47h8M38 52h8M40.5 47l4 9" />
      <path d="M122 40l2.4 6.6 6.6 2.4-6.6 2.4-2.4 6.6-2.4-6.6-6.6-2.4 6.6-2.4 2.4-6.6z" />
      <circle cx="128" cy="100" r="2.5" />
      <circle cx="30" cy="86" r="1.8" />
      <path d="M30 96c8-2 14-1 18 3" />
    </>
  ),

  // Gringotts — vault door, key, stacked coins
  wizard: (
    <>
      <circle cx="80" cy="62" r="34" />
      <circle cx="80" cy="62" r="18" />
      <circle cx="80" cy="62" r="5" fill="currentColor" stroke="none" />
      <path d="M80 28v10M80 86v10M46 62h10M104 62h10M56 38l7 7M104 38l-7 7M56 86l7-7M104 86l-7-7" />
      <circle cx="126" cy="34" r="8" />
      <path d="M132 40l16 16M143 51l5-5M138 46l4-4" />
      <path d="M40 96h24M44 90h16M48 84h8" />
    </>
  ),

  // Black Pearl — ship on waves
  pirate: (
    <>
      <path d="M48 84h64l-8 16H56l-8-16z" />
      <path d="M80 84V38" />
      <path d="M80 40c-16 2-24 10-26 22 10 4 20 2 26-4V40z" />
      <path d="M82 44c14 2 20 8 22 18-8 3-16 2-22-2V44z" />
      <path d="M80 38l14-4v8l-14-2" />
      <path d="M24 96c6-4 12-4 18 0s12 4 18 0 12-4 18 0 12 4 18 0 12-4 18 0" />
      <circle cx="126" cy="30" r="8" />
      <path d="M126 16v4M126 44v4M140 30h4M108 30h4M136 20l3 3M113 37l3 3" />
    </>
  ),

  // Codex — quill in inkpot over a sketched circle + gears
  vinci: (
    <>
      <circle cx="80" cy="62" r="38" strokeDasharray="3 5" />
      <path d="M62 88c-2-26 10-44 42-52 4 24-8 44-42 52z" />
      <path d="M62 88l32-30" />
      <path d="M76 76c6-10 12-17 20-21" />
      <path d="M56 98h48" />
      <circle cx="126" cy="86" r="10" />
      <path d="M126 72v6M126 94v6M112 86h6M134 86h6M116 76l4 4M132 92l4 4M136 76l-4 4M120 92l-4 4" />
    </>
  ),

  // Neon — arcade token, bolt, scanlines
  neon: (
    <>
      <path d="M80 20l42 24v42l-42 24-42-24V44l42-24z" />
      <path d="M84 40l-20 26h14l-8 20 22-28h-14l6-18z"
        fill="currentColor" stroke="none" />
      <path d="M30 30h16M30 38h10M118 84h14M122 92h10" />
      <circle cx="80" cy="20" r="3" />
      <circle cx="122" cy="86" r="3" />
      <circle cx="38" cy="86" r="2" fill="currentColor" stroke="none" />
    </>
  ),

  // Hogwarts — owl carrying a letter
  hogwarts: (
    <>
      <path d="M60 40c0-10 8-16 20-16s20 6 20 16c0 14-4 26-20 26S60 54 60 40z" />
      <path d="M64 32l-4-10 10 5M96 32l4-10-10 5" />
      <circle cx="72" cy="38" r="5" />
      <circle cx="88" cy="38" r="5" />
      <circle cx="72" cy="38" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="88" cy="38" r="1.6" fill="currentColor" stroke="none" />
      <path d="M77 46l3 4 3-4" />
      <path d="M58 70h44v18H58z" />
      <path d="M58 70l22 12 22-12" />
      <path d="M40 22l1.6 4.4 4.4 1.6-4.4 1.6-1.6 4.4-1.6-4.4-4.4-1.6 4.4-1.6 1.6-4.4z" />
      <path d="M118 52l1.2 3.2 3.2 1.2-3.2 1.2-1.2 3.2-1.2-3.2-3.2-1.2 3.2-1.2 1.2-3.2z" />
      <circle cx="124" cy="30" r="2" />
    </>
  ),

  // Iron Bank — sword in a stone, crown above
  thrones: (
    <>
      <path d="M80 30v44" strokeWidth="2.6" />
      <path d="M68 34h24" strokeWidth="2.6" />
      <circle cx="80" cy="26" r="4" />
      <path d="M56 74c8-8 40-8 48 0l6 18H50l6-18z" />
      <path d="M62 84c4-2 8-2 12 0M84 88c4-2 8-2 12 0" />
      <path d="M30 42c3 6 3 12 0 18M126 36c4 8 4 16 0 24" />
      <path d="M118 18l6-6M122 22l8-4" />
    </>
  ),

  // 221B — pipe smoke curling over a magnifier
  sherlock: (
    <>
      <circle cx="70" cy="66" r="26" />
      <path d="M70 40v6M70 86v6M44 66h6M90 66h6M52 48l4 4M84 80l4 4M88 48l-4 4M56 80l-4 4" />
      <path d="M88 84l20 20" strokeWidth="2.8" />
      <path d="M104 30c-8 2-8 10 0 12s8 10 0 12" />
      <path d="M118 24c-6 2-6 8 0 10" />
      <path d="M98 96c4 6 12 6 16 0" />
      <circle cx="62" cy="60" r="2" fill="currentColor" stroke="none" />
      <circle cx="78" cy="60" r="2" fill="currentColor" stroke="none" />
    </>
  ),

  // Gondor — mountain pass, the ring on a path
  rings: (
    <>
      <path d="M30 92L66 38l18 28 12-16 34 42" />
      <path d="M60 50l6-12 8 10" />
      <circle cx="80" cy="96" r="9" />
      <circle cx="80" cy="96" r="4.5" />
      <path d="M38 30c4 2 6 6 5 10-4-.5-6.5-3-6.5-6.5" />
      <path d="M38.6 30.6c.5 3 1.4 5.6 3.2 7.6" />
      <path d="M118 26l1.4 3.8 3.8 1.4-3.8 1.4-1.4 3.8-1.4-3.8-3.8-1.4 3.8-1.4 1.4-3.8z" />
    </>
  ),

  // Mono — an open ledger with a rising line
  mono: (
    <>
      <rect x="34" y="28" width="92" height="60" rx="4" />
      <path d="M80 28v60" />
      <path d="M44 74l12-10 10 6 14-18 12 8 14-16" />
      <path d="M92 44h24M92 52h18M92 60h22" />
      <path d="M44 40h24M44 48h18" />
    </>
  ),

  // Sakura — branch with blossoms, one petal falling
  sakura: (
    <>
      <path d="M20 90c22-10 42-30 62-46 14-12 30-16 52-14" />
      <path d="M60 60c-6-10-2-16 6-14" />
      <path d="M96 42c2-10 10-12 14-6" />
      <circle cx="58" cy="44" r="7" /><circle cx="58" cy="44" r="2" fill="currentColor" stroke="none" />
      <circle cx="110" cy="30" r="6" /><circle cx="110" cy="30" r="1.8" fill="currentColor" stroke="none" />
      <circle cx="82" cy="52" r="5" /><circle cx="82" cy="52" r="1.6" fill="currentColor" stroke="none" />
      <path d="M124 70c3 2 3 6 0 8-3-2-3-6 0-8z" />
      <path d="M40 24c2 1.5 2 4.5 0 6-2-1.5-2-4.5 0-6z" />
    </>
  ),

  // Orbit — rocket past a ringed planet, stars
  space: (
    <>
      <circle cx="108" cy="46" r="18" />
      <path d="M78 52c8-10 40-18 58-12 6 2 5 6-2 10-12 7-38 12-52 8-6-1.6-7-3.6-4-6z" />
      <path d="M40 88l14-30 10 4-6 32-8-2-10-4z" />
      <path d="M54 58c4-8 8-10 10-8s0 8-4 12" />
      <path d="M40 88c-6 4-10 10-10 16 6-1 12-5 16-10" />
      <circle cx="30" cy="30" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="138" cy="20" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="70" cy="22" r="1.4" fill="currentColor" stroke="none" />
      <path d="M130 84l1.2 3.2 3.2 1.2-3.2 1.2-1.2 3.2-1.2-3.2-3.2-1.2 3.2-1.2 1.2-3.2z" />
    </>
  ),

  // Stark — arc reactor chest piece + HUD brackets
  stark: (
    <>
      <circle cx="80" cy="58" r="30" />
      <circle cx="80" cy="58" r="20" strokeDasharray="4 4" />
      <path d="M80 44l12.5 20H67.5L80 44z" />
      <circle cx="80" cy="58" r="3" fill="currentColor" stroke="none" />
      <path d="M30 30v-8h8M130 30v-8h-8M30 88v8h8M130 88v8h-8" />
      <path d="M36 58h8M116 58h8M80 18v8M80 90v8" />
    </>
  ),

  // Gotham — skyline, bat-signal beam cutting the sky
  gotham: (
    <>
      <path d="M14 96V64h14v32M28 96V48h14v48M42 96V70h12v26M106 96V52h14v44M120 96V66h14v30" />
      <path d="M60 96h34v-8c0-4-2-6-5-6h-24c-3 0-5 2-5 6v8z" />
      <path d="M77 78l30-50c8-3 20 0 26 8L82 82z" strokeDasharray="1 4" />
      <circle cx="77" cy="72" r="10" />
      <path d="M72 70c.8-2.6 2.4-3.6 5-3.4s4.2 1.6 5 4.2c-1.6-.8-3.4-.4-5 1.2-1.6-1.6-3.4-2-5-2z"
        fill="currentColor" stroke="none" />
      <circle cx="130" cy="24" r="1.8" />
      <circle cx="48" cy="30" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),

  // Arrakis — dunes under twin moons, a worm ridge surfacing
  arrakis: (
    <>
      <path d="M14 88c18-16 40-20 66-12 20 6 44 4 66-8" />
      <path d="M22 96c22-10 44-12 66-6" />
      <path d="M60 74c8-6 18-7 28-3-4 4-9 6-14 6s-10-1-14-3z" />
      <circle cx="46" cy="30" r="9" />
      <circle cx="118" cy="24" r="6" />
      <path d="M96 44c10-4 20-4 30 0" strokeDasharray="2 4" />
      <circle cx="34" cy="60" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="140" cy="52" r="1.6" fill="currentColor" stroke="none" />
    </>
  ),

  // Galaxy — Death Star looming, an X-wing darting past, stars
  galaxy: (
    <>
      <circle cx="112" cy="44" r="26" />
      <circle cx="104" cy="36" r="6" />
      <path d="M86 52h52" />
      <path d="M88 58h48" strokeDasharray="2 3" />
      <path d="M30 66l18-6-6 6 6 6zM34 58l-8-6M30 76l-10 4" />
      <circle cx="34" cy="24" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="58" cy="14" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="142" cy="90" r="1.6" fill="currentColor" stroke="none" />
      <path d="M64 88l1.2 3.2 3.2 1.2-3.2 1.2-1.2 3.2-1.2-3.2-3.2-1.2 3.2-1.2 1.2-3.2z" />
    </>
  ),

  // Kung Fu Panda — bamboo stalks, a steamer basket with a dumpling
  panda: (
    <>
      <path d="M44 96V34M44 56h.01M44 76h.01" />
      <path d="M44 34c-8-4-16-4-20 2 8 4 16 4 20-2z" />
      <path d="M44 56c8-4 14-3 18 2-7 4-14 4-18-2z" />
      <path d="M58 96V52M58 70h.01" />
      <path d="M58 52c7-4 13-3 17 2-6 4-13 4-17-2z" />
      <path d="M78 78h56v10a14 14 0 01-14 14H92a14 14 0 01-14-14V78z" />
      <path d="M78 78c14-6 42-6 56 0" />
      <path d="M92 66c2-6 8-10 14-10s12 4 14 10c-4 3-9 4-14 4s-10-1-14-4z" />
      <path d="M96 62c3-2 6-3 10-3" />
    </>
  ),

  // Berk — night fury gliding over sea stacks under a moon
  dragon: (
    <>
      <circle cx="118" cy="30" r="11" />
      <path d="M118 15v4M118 41v4M103 30h4M129 30h4" />
      <path d="M30 60c14-2 24-8 30-18l26-4-12 10c4 2 8 5 10 10-8-2-16-2-20 2-4-4-12-4-20-2z" />
      <path d="M22 96V78l8-8v26zM38 96V72l7-7v31z" />
      <path d="M52 96c8-4 16-4 24 0s16 4 24 0 16-4 24 0" />
      <circle cx="48" cy="24" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="140" cy="64" r="1.6" fill="currentColor" stroke="none" />
    </>
  ),
};

export function ThemeScene({
  themeId, size = 150, className, variant,
}: { themeId: string; size?: number; className?: string; variant?: "pro" | "doodle" }) {
  const { style } = useTheme();
  const pro = (variant ?? style) === "pro";
  return (
    <svg width={size} height={size * 0.7} viewBox="0 0 160 110" fill="none"
      stroke="currentColor" strokeWidth={pro ? 2 : 2.4} strokeLinecap="round"
      strokeLinejoin="round"
      className={`animate-float ${className || ""}`} aria-hidden="true">
      {SCENES[themeId] || SCENES.aura}
    </svg>
  );
}
