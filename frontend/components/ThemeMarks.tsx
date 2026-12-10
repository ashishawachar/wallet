"use client";
import { useTheme } from "@/components/ThemeProvider";

/* One mark per theme, shared by both styles — the same artwork reads
   clean under Professional and hand-drawn under Doodle. 24x24 viewBox,
   rendered in currentColor. */

const MARKS: Record<string, React.ReactNode> = {
  // Aura — coin with an orbit ring
  aura: (
    <>
      <circle cx="12" cy="12" r="4.6" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <ellipse cx="12" cy="12" rx="9.2" ry="4" transform="rotate(-22 12 12)" />
      <circle cx="18.4" cy="7.4" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),

  // Gringotts — vault door
  wizard: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <circle cx="12" cy="12" r="4.4" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <path d="M12 3.6v3M12 17.4v3M3.6 12h3M17.4 12h3
               M6.4 6.4l2.1 2.1M15.5 15.5l2.1 2.1M17.6 6.4l-2.1 2.1M8.5 15.5l-2.1 2.1" />
    </>
  ),

  // Black Pearl — ship's wheel
  pirate: (
    <>
      <circle cx="12" cy="12" r="4.8" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <path d="M12 2.8v14.4M4.8 12h14.4M6.9 6.9l10.2 10.2M17.1 6.9L6.9 17.1" />
      <path d="M10.6 2.6h2.8M10.6 21.4h2.8M2.6 10.6v2.8M21.4 10.6v2.8" />
    </>
  ),

  // Codex — quill over a sketched circle
  vinci: (
    <>
      <path d="M5.5 19.5c-.4-6.8 3.4-12.4 11.6-14 .6 6.9-3.3 12.6-11.6 14z" />
      <path d="M5.5 19.5L14 11" />
      <path d="M9.5 16.5c1.8-3.2 4-5.4 6.6-6.8" />
      <path d="M4.2 21.2c2.6-.9 4.4-.9 6.2-.2" />
    </>
  ),

  // Neon — bolt inside a circuit hex
  neon: (
    <>
      <path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9L12 3z" />
      <path d="M13.2 7.4l-4.4 6.2h3.1l-2 4.6 4.9-6.8h-3l1.4-4z"
        fill="currentColor" stroke="none" />
      <circle cx="12" cy="3" r="1" fill="currentColor" stroke="none" />
      <circle cx="19.8" cy="16.5" r="1" fill="currentColor" stroke="none" />
    </>
  ),

  // Hogwarts — wand casting sparks
  hogwarts: (
    <>
      <path d="M3.5 20.5L15 9" strokeWidth="2.6" />
      <path d="M16.2 4v3.4M14.5 5.7h3.4" />
      <path d="M20 9l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7L20 9z" />
      <path d="M10.8 4.6l.5 1.4 1.4.5-1.4.5-.5 1.4-.5-1.4-1.4-.5 1.4-.5.5-1.4z" />
    </>
  ),

  // Iron Bank — three-pointed crown over a band
  thrones: (
    <>
      <path d="M4.5 16.5L3 8l4.8 3.6L12 5l4.2 6.6L21 8l-1.5 8.5H4.5z" />
      <path d="M4.5 19.5h15" />
      <circle cx="12" cy="12.6" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),

  // 221B — magnifier with a pipe bowl
  sherlock: (
    <>
      <circle cx="10" cy="9.5" r="5.6" />
      <path d="M14 13.6l5.4 5.4" strokeWidth="2.4" />
      <path d="M8 8c.5-1.4 2-1.6 2.9-1" />
      <path d="M15.5 18.8c1.4 1.5 3.9 1.5 4.8-.6.7-1.6-.6-3-2-3" />
    </>
  ),

  // Gondor — the ring with a leaf flourish
  rings: (
    <>
      <circle cx="12" cy="13" r="7" />
      <circle cx="12" cy="13" r="3.8" />
      <path d="M17.4 4.2c1.9.6 3 2.3 2.6 4.4-2.3.2-3.8-1.2-3.8-3.2" />
      <path d="M17.8 4.6c.4 1.5 1 2.7 1.9 3.6" />
    </>
  ),

  // Mono — a ledger line: circle + strike
  mono: (
    <>
      <circle cx="12" cy="12" r="7.5" />
      <path d="M8 12h8" />
      <path d="M12 8v8" />
    </>
  ),

  // Sakura — five-petal blossom
  sakura: (
    <>
      <path d="M12 4c1.6 2.2 1.6 4.4 0 6-1.6-1.6-1.6-3.8 0-6z" />
      <path d="M19.6 9.5c-.6 2.6-2.4 4-4.6 4 .2-2.3 1.9-3.9 4.6-4z" />
      <path d="M16.7 18.9c-2.5-.9-3.8-2.7-3.6-5 2.4.4 3.8 2.3 3.6 5z" />
      <path d="M7.3 18.9c-.2-2.7 1.2-4.6 3.6-5 .2 2.3-1.1 4.1-3.6 5z" />
      <path d="M4.4 9.5c2.7.1 4.4 1.7 4.6 4-2.2 0-4-1.4-4.6-4z" />
      <circle cx="12" cy="12.5" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),

  // Orbit — planet with ring + tiny moon
  space: (
    <>
      <circle cx="12" cy="12" r="5" />
      <path d="M3.5 14.5c3-3.2 12.5-6.8 17-5.4 1.4.4 1.3 1.6-.4 3-3 2.4-11 5.8-15.3 5-1.6-.3-1.9-1.4-1.3-2.6z" />
      <circle cx="18.5" cy="6" r="1" fill="currentColor" stroke="none" />
    </>
  ),

  // Stark — arc reactor: triangle core inside the chest ring
  stark: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 7.4l4.4 7.4H7.6L12 7.4z" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <path d="M12 3.6v1.6M12 18.8v1.6M3.6 12h1.6M18.8 12h1.6" />
    </>
  ),

  // Gotham — bat with ears and scalloped wings
  gotham: (
    <>
      <path d="M4.5 13.5c-.5-3.5 1-6 4-7l1-2.4L12 7.5l2.5-3.4 1 2.4c3 1 4.5 3.5 4 7
               -1.3-1-2.8-1.2-4.3-.5-1 .5-2.1 1.2-3.2 2.2-1.1-1-2.2-1.7-3.2-2.2
               -1.5-.7-3-.5-4.3.5z" />
    </>
  ),

  // Arrakis — sandworm maw: ring split into three segments
  arrakis: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <circle cx="12" cy="12" r="2.4" />
      <path d="M12 14.4v6M10.1 10.8L4.9 7.8M13.9 10.8l5.2-3" />
      <circle cx="12" cy="12" r=".8" fill="currentColor" stroke="none" />
    </>
  ),

  // Galaxy — Death Star: dish + equator trench
  galaxy: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <circle cx="9.4" cy="9" r="2.1" />
      <path d="M3.8 13.6h16.4" />
      <path d="M3.8 15.4h16.4" strokeDasharray="2 2" />
    </>
  ),

  // Kung Fu Panda — paw print: pad + three toes
  panda: (
    <>
      <ellipse cx="12" cy="15.4" rx="4.6" ry="3.6" />
      <circle cx="6.2" cy="9.6" r="1.9" />
      <circle cx="12" cy="7.6" r="2" />
      <circle cx="17.8" cy="9.6" r="1.9" />
      <circle cx="12" cy="15.4" r=".9" fill="currentColor" stroke="none" />
    </>
  ),

  // Berk — dragon wing, scalloped trailing edge
  dragon: (
    <>
      <path d="M4 18.5C4.5 10.5 9.5 5.5 18 5c-1 2.6-1 5.2.2 7.8-1.9-1-4.2-1-6.2.4
               -.8-2.3-2.5-3.7-4.8-3.9 1.5 2.1 1.5 4.5.1 6.6-.9-.5-2-.5-3.3.5z" />
    </>
  ),
};

export function ThemeMark({
  themeId,
  size = 16,
  className,
  variant,
}: {
  themeId: string;
  size?: number;
  className?: string;
  /** force a set; defaults to the active style (pro -> solid, doodle -> line art) */
  variant?: "pro" | "doodle";
}) {
  const { style } = useTheme();
  const v = variant ?? style;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={v === "pro" ? 1.9 : 1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      data-theme-mark={themeId}
      data-variant={v}
      aria-hidden="true"
    >
      {MARKS[themeId] || MARKS.aura}
    </svg>
  );
}
