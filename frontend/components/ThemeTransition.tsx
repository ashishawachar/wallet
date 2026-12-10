"use client";
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useTheme } from "@/components/ThemeProvider";
import { ThemeMark } from "@/components/ThemeMarks";

type Fx = "petals" | "stars" | "sparks" | "embers" | "beam" | "ripples" | "none";

const FX: Record<string, Fx> = {
  sakura: "petals", panda: "petals",
  space: "stars", galaxy: "stars",
  hogwarts: "sparks", wizard: "sparks",
  dragon: "embers",
  gotham: "beam",
  arrakis: "ripples", pirate: "ripples",
};

/* deterministic pseudo-random so SSR/CSR agree */
const rand = (i: number, s = 1) => {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/* ================= ambient particle layers (full-screen) ================= */

function Petals() {
  return (
    <>
      {Array.from({ length: 16 }).map((_, i) => (
        <motion.span key={i}
          className="absolute h-4 w-2.5 rounded-[60%_40%_60%_40%] bg-accent/70"
          style={{ left: `${4 + rand(i) * 92}%`, top: "-6%" }}
          initial={{ y: "-4vh", opacity: 0, rotate: rand(i, 2) * 120 }}
          animate={{
            y: "112vh", opacity: [0, 1, 1, 0],
            rotate: rand(i, 2) * 120 + 380,
            x: (rand(i, 3) - 0.5) * 140,
          }}
          transition={{ duration: 1.7 + rand(i, 4) * 0.9, delay: rand(i, 5) * 0.3, ease: "easeIn" }} />
      ))}
    </>
  );
}

function Stars() {
  return (
    <>
      {Array.from({ length: 22 }).map((_, i) => (
        <motion.span key={i}
          className="absolute rounded-full bg-accent"
          style={{
            left: `${rand(i) * 100}%`, top: `${rand(i, 2) * 100}%`,
            width: i % 5 === 0 ? 4 : 2, height: i % 5 === 0 ? 4 : 2,
          }}
          animate={{ opacity: [0, 1, 0.25, 1], scale: [0.5, 1.4, 0.7, 1.1] }}
          transition={{ duration: 1 + rand(i, 3) * 0.7, delay: rand(i, 4) * 0.4 }} />
      ))}
      {/* shooting star */}
      <motion.span className="absolute h-[3px] w-24 rounded-full bg-gradient-to-r from-accent to-transparent"
        style={{ left: "62%", top: "16%", rotate: -28 }}
        initial={{ opacity: 0, x: 60 }}
        animate={{ opacity: [0, 1, 0], x: -240 }}
        transition={{ duration: 0.8, delay: 0.3, ease: "easeOut" }} />
      <motion.span className="absolute h-[2px] w-16 rounded-full bg-gradient-to-r from-accent/70 to-transparent"
        style={{ left: "30%", top: "70%", rotate: -28 }}
        initial={{ opacity: 0, x: 40 }}
        animate={{ opacity: [0, 0.8, 0], x: -160 }}
        transition={{ duration: 0.7, delay: 0.65, ease: "easeOut" }} />
    </>
  );
}

function Sparks() {
  return (
    <>
      {Array.from({ length: 14 }).map((_, i) => {
        const a = rand(i) * Math.PI * 2;
        const r = 70 + rand(i, 2) * 110;
        return (
          <motion.span key={i}
            className="absolute h-2 w-2 rounded-full bg-accent"
            style={{ left: "50%", top: "50%" }}
            animate={{
              x: Math.cos(a) * r, y: Math.sin(a) * r,
              opacity: [1, 0], scale: [1, 0.2],
            }}
            transition={{ duration: 0.95, delay: rand(i, 3) * 0.15, ease: "easeOut" }} />
        );
      })}
    </>
  );
}

function Embers() {
  return (
    <>
      {Array.from({ length: 14 }).map((_, i) => (
        <motion.span key={i}
          className="absolute h-2 w-2 rounded-full bg-accent/80"
          style={{ left: `${20 + rand(i) * 60}%`, bottom: "6%" }}
          animate={{
            y: -(80 + rand(i, 2) * 240),
            x: (rand(i, 3) - 0.5) * 70,
            opacity: [0, 1, 0],
            scale: [0.7, 1.2, 0.4],
          }}
          transition={{ duration: 1.2 + rand(i, 4) * 0.6, delay: rand(i, 5) * 0.35, ease: "easeOut" }} />
      ))}
    </>
  );
}

function Beam() {
  return (
    <div className="absolute inset-0 overflow-hidden">
      <motion.div className="absolute left-1/2 top-[-25%] h-[160%] w-[46%]"
        style={{
          background: "linear-gradient(to bottom, rgb(var(--accent) / 0.25), transparent 75%)",
          clipPath: "polygon(46% 0, 54% 0, 100% 100%, 0% 100%)",
          x: "-50%", originX: 0.5, originY: 0,
        }}
        animate={{ rotate: [-18, 18, -10] }}
        transition={{ duration: 1.3, ease: "easeInOut" }} />
    </div>
  );
}

function Ripples() {
  return (
    <>
      {[0, 1, 2].map((i) => (
        <motion.span key={i}
          className="absolute rounded-full border-2 border-accent/60"
          style={{ left: "calc(50% - 34px)", top: "calc(50% - 34px)", width: 68, height: 68 }}
          initial={{ scale: 0.3, opacity: 0 }}
          animate={{ scale: 4, opacity: [0, 0.55, 0] }}
          transition={{ duration: 1.3, delay: i * 0.22, ease: "easeOut" }} />
      ))}
    </>
  );
}

/* ================= per-theme signature scenes (320x200 svg) ================= */

/* NOTE: framer-motion computes SVG transform-origin from the element's bbox
   and overwrites style.transformOrigin — pivot with originX/originY
   (0..1 of the bbox) instead. Default is the bbox centre. */

function SceneAura() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      <circle cx="160" cy="100" r="26" />
      <circle cx="160" cy="100" r="6" fill="currentColor" stroke="none" />
      <motion.ellipse cx="160" cy="100" rx="76" ry="30"
        animate={{ rotate: [0, 120] }} transition={{ duration: 1.4, ease: "easeInOut" }} />
      <motion.circle cx="236" cy="100" r="7" fill="currentColor" stroke="none"
        animate={{ scale: [1, 1.5, 1] }} transition={{ duration: 0.8, delay: 0.4 }} />
      {[0, 1].map((i) => (
        <motion.circle key={i} cx="160" cy="100" r="46"
          initial={{ scale: 0.7, opacity: 0.5 }} animate={{ scale: 1.6, opacity: 0 }}
          transition={{ duration: 1.1, delay: i * 0.3 }} />
      ))}
    </svg>
  );
}

function SceneWizard() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      <circle cx="160" cy="100" r="52" />
      <motion.g
        animate={{ rotate: [0, 90] }} transition={{ duration: 1.2, ease: "easeInOut" }}>
        <circle cx="160" cy="100" r="30" />
        <path d="M160 48v16M160 136v16M108 100h16M196 100h16M124 64l11 11M185 125l11 11M196 64l-11 11M135 125l-11 11" />
      </motion.g>
      <circle cx="160" cy="100" r="8" fill="currentColor" stroke="none" />
      {[[236, 40], [88, 36], [252, 130]].map(([x, y], i) => (
        <motion.path key={i} d={`M${x} ${y}l2.4 6.4 6.4 2.4-6.4 2.4-2.4 6.4-2.4-6.4-6.4-2.4 6.4-2.4 2.4-6.4z`}
          animate={{ opacity: [0, 1, 0], scale: [0.6, 1.3, 0.6] }}
          transition={{ duration: 0.9, delay: 0.2 + i * 0.25 }} />
      ))}
    </svg>
  );
}

function ScenePirate() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      <motion.g animate={{ y: [0, -5, 0], rotate: [-2, 2, -2] }}
        transition={{ duration: 1.4, repeat: 1, ease: "easeInOut" }}
        style={{ originY: 1 }}>
        <path d="M112 128h96l-12 22h-72l-12-22z" />
        <path d="M160 128V66" />
        <path d="M160 70c-22 3-32 14-34 30 14 6 28 4 34-6V70z" />
        <path d="M163 76c18 3 26 12 28 24-10 5-22 4-28-2V76z" />
        <path d="M160 66l18-6v11l-18-3" />
      </motion.g>
      <motion.path d="M24 160c10-6 20-6 30 0s20 6 30 0 20-6 30 0 20 6 30 0 20-6 30 0 20 6 30 0 20-6 30 0 20 6 30 0"
        animate={{ x: [0, -12, 0] }} transition={{ duration: 1.4, repeat: 1, ease: "easeInOut" }} />
      <motion.circle cx="262" cy="44" r="13"
        animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 1.2 }} />
    </svg>
  );
}

function SceneVinci() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      <motion.circle cx="160" cy="100" r="52" strokeDasharray="330"
        initial={{ strokeDashoffset: 330 }} animate={{ strokeDashoffset: 0 }}
        transition={{ duration: 1.1, ease: "easeInOut" }} />
      <motion.circle cx="160" cy="100" r="40" strokeDasharray="4 8"
        initial={{ opacity: 0 }} animate={{ opacity: 0.6 }} transition={{ delay: 0.8 }} />
      <motion.path d="M128 152c-2-30 12-50 46-60 4 30-10 50-46 60zM128 152l34-34"
        initial={{ opacity: 0, rotate: -14 }} animate={{ opacity: 1, rotate: 0 }}
        transition={{ delay: 0.5, duration: 0.6 }}
        style={{ originX: 0, originY: 1 }} />
      <motion.g
        animate={{ rotate: 120 }} transition={{ duration: 1.4, ease: "linear" }}>
        <circle cx="246" cy="150" r="14" />
        <path d="M246 130v7M246 163v7M226 150h7M259 150h7" />
      </motion.g>
    </svg>
  );
}

function SceneNeon() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      <motion.path d="M160 34l64 36v72l-64 36-64-36V70l64-36z"
        animate={{ opacity: [0.3, 1, 0.4, 1, 0.6, 1] }}
        transition={{ duration: 1.1, times: [0, 0.2, 0.4, 0.6, 0.8, 1] }} />
      <motion.path d="M168 66l-36 50h24l-16 38 40-54h-24l12-34z" fill="currentColor" stroke="none"
        animate={{ opacity: [0, 1, 0.3, 1], scale: [0.8, 1.15, 0.95, 1] }}
        transition={{ duration: 0.9, delay: 0.15 }} />
      <motion.rect x="40" y="30" width="240" height="3" fill="currentColor" stroke="none" opacity="0.5"
        animate={{ y: [0, 140] }} transition={{ duration: 1.1, ease: "linear" }} />
    </svg>
  );
}

function SceneHogwarts() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      {/* wand */}
      <motion.path d="M86 150L168 68" strokeWidth="5"
        animate={{ rotate: [-6, 8, 0] }} transition={{ duration: 0.9 }}
        style={{ originX: 0, originY: 1 }} />
      {/* spell sparks at wand tip */}
      {Array.from({ length: 7 }).map((_, i) => {
        const a = -0.9 - i * 0.35;
        return (
          <motion.circle key={i} cx="172" cy="64" r="3" fill="currentColor" stroke="none"
            animate={{ x: [0, Math.cos(a) * (46 + i * 9)], y: [0, Math.sin(a) * (46 + i * 9)], opacity: [1, 0] }}
            transition={{ duration: 0.8, delay: 0.2 + i * 0.06 }} />
        );
      })}
      {/* letter */}
      <motion.g initial={{ x: 90, y: 60, opacity: 0, rotate: 10 }}
        animate={{ x: 0, y: 0, opacity: 1, rotate: 0 }}
        transition={{ delay: 0.35, type: "spring", stiffness: 120, damping: 12 }}>
        <rect x="196" y="96" width="56" height="38" rx="4" />
        <path d="M196 96l28 20 28-20" />
      </motion.g>
      <motion.path d="M236 56l2.4 6.4 6.4 2.4-6.4 2.4-2.4 6.4-2.4-6.4-6.4-2.4 6.4-2.4 2.4-6.4z"
        animate={{ opacity: [0, 1, 0] }} transition={{ duration: 0.9, delay: 0.6 }} />
    </svg>
  );
}

function SceneThrones() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      {/* sword */}
      <motion.path d="M160 44v96M140 58h40" strokeWidth="4"
        initial={{ y: -90, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 200, damping: 16 }} />
      <circle cx="160" cy="38" r="6" />
      {/* crown */}
      <motion.path d="M108 150l-4-26 15 11 10-18 10 18 15-11-4 26h-56z"
        initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.4 }} style={{ originY: 1 }} />
      <motion.path d="M108 162h46" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.55 }} />
      {/* throne block */}
      <path d="M100 166h60" strokeDasharray="2 6" />
    </svg>
  );
}

function SceneSherlock() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      {/* ledger lines being scanned */}
      <path d="M60 70h90M60 90h110M60 110h80M60 130h96" opacity="0.35" />
      {/* magnifier sweeping */}
      <motion.g animate={{ x: [0, 70, 10, 46] }} transition={{ duration: 1.3, ease: "easeInOut" }}>
        <circle cx="110" cy="96" r="34" />
        <path d="M134 120l26 26" strokeWidth="5" />
      </motion.g>
      {/* smoke curls */}
      <motion.path d="M232 120c-8 3-8 11 0 13s8 11 0 13"
        animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1.4 }} />
      <motion.path d="M248 108c-6 3-6 9 0 11"
        animate={{ opacity: [0.3, 0.9, 0.3] }} transition={{ duration: 1.4, delay: 0.3 }} />
      {/* found clue */}
      <motion.circle cx="110" cy="96" r="5" fill="currentColor" stroke="none"
        animate={{ scale: [0, 1.4, 1], opacity: [0, 1, 1] }}
        transition={{ delay: 0.9, duration: 0.4 }} />
    </svg>
  );
}

function SceneRings() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      {/* mountains */}
      <path d="M40 158l44-52 20 28 14-18 42 42" opacity="0.5" />
      {/* the ring, dropping + spinning */}
      <motion.g initial={{ y: -80, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 160, damping: 14 }}>
        <motion.circle cx="160" cy="140" r="20"
          animate={{ scaleX: [1, 0.2, 1] }}
          transition={{ duration: 1, delay: 0.3, ease: "easeInOut" }} />
        <circle cx="160" cy="140" r="9" />
      </motion.g>
      {/* leaf */}
      <motion.path d="M222 60c10 3 16 12 14 24-12 1-20-6-20-17z"
        initial={{ opacity: 0, rotate: -20 }} animate={{ opacity: 1, rotate: 0 }}
        transition={{ delay: 0.7 }} style={{ originX: 0.3, originY: 1 }} />
    </svg>
  );
}

function SceneMono() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      <motion.circle cx="160" cy="100" r="52" strokeDasharray="330"
        initial={{ strokeDashoffset: 330 }} animate={{ strokeDashoffset: 0 }}
        transition={{ duration: 0.9, ease: "easeInOut" }} />
      <motion.path d="M126 100h68M160 66v68" strokeDasharray="140"
        initial={{ strokeDashoffset: 140 }} animate={{ strokeDashoffset: 0 }}
        transition={{ duration: 0.6, delay: 0.5, ease: "easeOut" }} />
      <motion.path d="M60 176h200" strokeDasharray="200"
        initial={{ strokeDashoffset: 200 }} animate={{ strokeDashoffset: 0 }}
        transition={{ duration: 0.7, delay: 0.3 }} />
    </svg>
  );
}

function SceneSakura() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      {/* branch */}
      <motion.path d="M40 160c40-16 74-46 108-72 22-17 48-24 84-20"
        strokeDasharray="300" initial={{ strokeDashoffset: 300 }}
        animate={{ strokeDashoffset: 0 }} transition={{ duration: 0.9, ease: "easeOut" }} />
      {/* blossom blooming */}
      <motion.g initial={{ scale: 0 }} animate={{ scale: 1 }}
        transition={{ delay: 0.55, type: "spring", stiffness: 200, damping: 12 }}>
        <path d="M200 58c7 9 7 19 0 26-7-7-7-17 0-26z" />
        <path d="M219 69c-3 11-10 17-20 17 1-10 8-16 20-17z" />
        <path d="M215 97c-11-4-16-11-15-21 10 2 16 9 15 21z" />
        <path d="M185 97c-1-12 4-19 15-21 1 10-4 17-15 21z" />
        <path d="M181 69c12 1 19 7 20 17-10 0-17-6-20-17z" />
        <circle cx="200" cy="82" r="4" fill="currentColor" stroke="none" />
      </motion.g>
      {/* drifting petal */}
      <motion.path d="M248 120c3 2 3 7 0 9-3-2-3-7 0-9z"
        animate={{ y: [0, 30], x: [0, 14], rotate: [0, 60], opacity: [1, 0] }}
        transition={{ duration: 1.2, delay: 0.7, ease: "easeIn" }} />
    </svg>
  );
}

function SceneSpace() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      {/* planet */}
      <circle cx="238" cy="58" r="24" />
      <path d="M194 66c10-12 64-20 84-8" />
      {/* rocket flying up */}
      <motion.g initial={{ x: -30, y: 60, opacity: 0 }}
        animate={{ x: 0, y: 0, opacity: 1 }}
        transition={{ duration: 0.7, ease: "easeOut" }}>
        <path d="M84 132l24-46 16 6-10 44-12-4-18-0z" />
        <path d="M84 132c-9 6-15 15-15 26 9-3 17-9 21-18" />
        <circle cx="104" cy="100" r="4" />
      </motion.g>
      {/* flame flicker */}
      <motion.path d="M76 158c4 8 12 8 16 2"
        animate={{ scaleY: [1, 1.5, 1], opacity: [0.6, 1, 0.6] }}
        transition={{ duration: 0.5, repeat: 2 }}
        style={{ originY: 0 }} />
      {[[50, 30], [130, 24], [280, 130], [36, 90]].map(([x, y], i) => (
        <motion.circle key={i} cx={x} cy={y} r="2.4" fill="currentColor" stroke="none"
          animate={{ opacity: [0, 1, 0.3, 1] }} transition={{ duration: 0.8, delay: i * 0.15 }} />
      ))}
    </svg>
  );
}

function SceneStark() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      {/* reactor rings powering up */}
      {[62, 48, 34].map((r, i) => (
        <motion.circle key={r} cx="160" cy="100" r={r}
          initial={{ opacity: 0.1 }} animate={{ opacity: [0.1, 1, 0.4, 1] }}
          transition={{ delay: i * 0.18, duration: 0.7 }} />
      ))}
      <path d="M160 38v12M160 150v12M98 100h12M210 100h12" opacity="0.6" />
      {/* triangle core ignites */}
      <motion.path d="M160 78l24 40H136l24-40z"
        initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.55, type: "spring", stiffness: 240, damping: 14 }} />
      <motion.circle cx="160" cy="100" r="7" fill="currentColor" stroke="none"
        animate={{ scale: [1, 1.6, 1], opacity: [0.7, 1, 0.7] }}
        transition={{ duration: 0.6, delay: 0.75 }} />
    </svg>
  );
}

function SceneGotham() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      {/* skyline */}
      <path d="M30 176v-40h16v40M46 176v-56h16v56M62 176v-30h14v30
               M244 176v-46h16v46M260 176v-34h16v34" opacity="0.45" />
      {/* spotlight base */}
      <motion.path d="M146 176h28v-10c0-5-3-8-7-8h-14c-4 0-7 3-7 8v10z"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} />
      {/* beam to the sky */}
      <motion.path d="M160 158L236 54l30 16-88 96z" fill="currentColor" stroke="none" opacity="0.16"
        animate={{ opacity: [0, 0.2, 0.14] }} transition={{ duration: 0.8, delay: 0.3 }} />
      {/* bat in the beam */}
      <motion.g initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }}
        transition={{ delay: 0.6, type: "spring", stiffness: 200, damping: 13 }}>
        <circle cx="237" cy="82" r="26" />
        <path d="M224 84c1.4-4.4 4.2-6 8-5.6l1.4-3.4 3.6 3 3.6-3 1.4 3.4c3.8-.4 6.6 1.2 8 5.6
                 -2.6-1.4-5.4-1.4-7.8-.2-1.6.8-3.2 1.9-4.6 3.4-1.4-1.5-3-2.6-4.6-3.4
                 -2.4-1.2-5.2-1.2-7.8.2z" fill="currentColor" stroke="none" />
      </motion.g>
    </svg>
  );
}

function SceneArrakis() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      {/* twin moons */}
      <motion.circle cx="96" cy="44" r="14" initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} />
      <motion.circle cx="240" cy="34" r="9" initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} />
      {/* dunes rising */}
      <motion.path d="M20 158c30-26 70-32 112-20 34 10 74 8 108-10 18-10 40-12 60-8"
        initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.8 }} />
      <motion.path d="M36 176c34-16 70-18 106-10" opacity="0.5"
        initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 0.5 }} transition={{ duration: 0.8, delay: 0.15 }} />
      {/* worm maw surfacing */}
      <motion.g initial={{ scale: 0 }} animate={{ scale: 1 }}
        transition={{ delay: 0.5, type: "spring", stiffness: 160, damping: 14 }}>
        <motion.g animate={{ rotate: 90 }} transition={{ duration: 2.4, ease: "linear" }}>
          <circle cx="160" cy="132" r="26" />
          <circle cx="160" cy="132" r="7" />
          <path d="M160 139v19M152.4 128.5l-16-10M167.6 128.5l16-10" />
        </motion.g>
      </motion.g>
      {/* heat shimmer */}
      <motion.path d="M60 84c8-4 16-4 24 0M200 74c8-4 16-4 24 0" opacity="0.4" strokeDasharray="3 5"
        animate={{ x: [0, 6, 0] }} transition={{ duration: 1.2, repeat: 1 }} />
    </svg>
  );
}

function SceneGalaxy() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      {/* Death Star */}
      <motion.g initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 140, damping: 15 }}>
        <circle cx="216" cy="78" r="42" />
        <circle cx="200" cy="66" r="10" />
        <path d="M174 90h84" />
        <path d="M178 98h76" strokeDasharray="3 4" />
      </motion.g>
      {/* x-wing darting */}
      <motion.path d="M56 118l30-10-10 10 10 10zM64 108l-14-10M58 130l-16 7"
        initial={{ x: -60, opacity: 0 }} animate={{ x: 0, opacity: 1 }}
        transition={{ delay: 0.45, duration: 0.5, ease: "easeOut" }} />
      {/* crawl line */}
      <motion.path d="M70 168h180" strokeDasharray="180"
        initial={{ strokeDashoffset: 180 }} animate={{ strokeDashoffset: 0 }}
        transition={{ delay: 0.7, duration: 0.6 }} />
    </svg>
  );
}

function ScenePanda() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      {/* bamboo */}
      <motion.path d="M52 176V84M52 120h.01M52 148h.01"
        initial={{ scaleY: 0 }} animate={{ scaleY: 1 }}
        transition={{ duration: 0.6 }} style={{ originY: 1 }} />
      <motion.path d="M52 84c-12-6-24-6-30 3 12 6 24 6 30-3z" opacity="0.7"
        initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.5 }}
        style={{ originX: 1, originY: 0.5 }} />
      <motion.path d="M84 176V108M84 136h.01"
        initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.6, delay: 0.15 }}
        style={{ originY: 1 }} />
      {/* paw stamp */}
      <motion.g initial={{ scale: 0, rotate: -24, y: -30 }}
        animate={{ scale: 1, rotate: 0, y: 0 }}
        transition={{ delay: 0.45, type: "spring", stiffness: 260, damping: 13 }}>
        <ellipse cx="190" cy="132" rx="26" ry="20" />
        <circle cx="156" cy="98" r="10" />
        <circle cx="190" cy="88" r="11" />
        <circle cx="224" cy="98" r="10" />
        <circle cx="190" cy="132" r="6" fill="currentColor" stroke="none" />
      </motion.g>
      {/* impact ring */}
      <motion.circle cx="190" cy="122" r="40"
        initial={{ scale: 0.4, opacity: 0.6 }} animate={{ scale: 1.4, opacity: 0 }}
        transition={{ delay: 0.6, duration: 0.6 }} />
    </svg>
  );
}

function SceneDragon() {
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" className="h-full w-full text-accent">
      {/* moon */}
      <circle cx="256" cy="44" r="16" />
      <path d="M256 22v6M256 60v6M234 44h6M272 44h6" opacity="0.6" />
      {/* Toothless gliding across, wings flapping */}
      <motion.g initial={{ x: -140 }} animate={{ x: 0 }}
        transition={{ duration: 1.15, ease: [0.25, 0.6, 0.3, 1] }}>
        <motion.g animate={{ y: [0, -6, 0, -3, 0] }}
          transition={{ duration: 1.1, ease: "easeInOut" }}>
          {/* left wing — flaps around shoulder */}
          <motion.path d="M118 96c-8-26 2-44 34-52-2 10-2 18 2 26-10-4-20-2-28 4-2-8-8-10-16-8 4 8 6 18 8 30z"
            animate={{ rotate: [0, -14, 4, -8, 0] }}
            transition={{ duration: 0.9, repeat: 1 }}
            style={{ originX: 0.4, originY: 1 }} />
          {/* right wing */}
          <motion.path d="M150 100c22-18 48-18 66-6-8 2-14 6-18 12-4-6-10-8-18-8 2 6 2 10-2 14-8-6-18-8-28-12z"
            animate={{ rotate: [0, 12, -4, 8, 0] }}
            transition={{ duration: 0.9, repeat: 1 }}
            style={{ originX: 0, originY: 0.5 }} />
          {/* body + head + tail */}
          <path d="M110 100c14-8 34-10 52-4 8 2 14 2 22 0l-4 8c-16 6-34 8-50 4l-14 8-6-6 10-6c-6-1-9-2-10-4z" />
          <path d="M110 100c-10 0-18 2-24 8 8-1 14 0 20 4" />
          {/* tail fins */}
          <path d="M88 110l-14-6 4 10-4 8 14-4" />
          <circle cx="176" cy="98" r="2" fill="currentColor" stroke="none" />
        </motion.g>
      </motion.g>
      {/* sea stacks */}
      <path d="M26 190v-22l10-10v32zM44 190v-30l9-9v39z" opacity="0.4" />
      <motion.path d="M60 186c12-6 24-6 36 0s24 6 36 0 24-6 36 0 24 6 36 0 24-6 36 0" opacity="0.5"
        animate={{ x: [0, -10, 0] }} transition={{ duration: 1.6, ease: "easeInOut" }} />
    </svg>
  );
}

/** Small themed loading mark — pulses the active world's emblem. */
export function ThemeSpinner({ size = 26 }: { size?: number }) {
  const { theme } = useTheme();
  return (
    <motion.span
      className="inline-grid place-items-center rounded-2xl bg-accent/15 text-accent"
      style={{ width: size + 14, height: size + 14 }}
      animate={{ scale: [1, 1.08, 1], opacity: [0.75, 1, 0.75] }}
      transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }}
      role="status" aria-label="Loading">
      <ThemeMark themeId={theme.id} size={size} variant="doodle" />
    </motion.span>
  );
}

const SCENES: Record<string, () => React.ReactNode> = {
  aura: SceneAura, wizard: SceneWizard, pirate: ScenePirate, vinci: SceneVinci,
  neon: SceneNeon, hogwarts: SceneHogwarts, thrones: SceneThrones,
  sherlock: SceneSherlock, rings: SceneRings, mono: SceneMono,
  sakura: SceneSakura, space: SceneSpace, stark: SceneStark,
  gotham: SceneGotham, arrakis: SceneArrakis, galaxy: SceneGalaxy,
  panda: ScenePanda, dragon: SceneDragon,
};

/* ================= overlay ================= */

const BURST_MS = 1600;
const MIN_SPLASH_MS = 900;   // boot splash never just blinks

export function ThemeTransition({ loading = false }: { loading?: boolean }) {
  const { theme, hydrated } = useTheme();
  const reduce = useReducedMotion();

  // "" until saved prefs are read — the default→saved switch at boot is not
  // a user theme change, so it must not trigger a burst.
  const key = hydrated ? theme.id : "";
  const [lastKey, setLastKey] = useState(key);
  const [burst, setBurst] = useState(0);          // >0 = playing; bumps restart it

  // Render-phase derived update: the burst mounts in the SAME commit as the
  // theme class swap, so the opaque overlay covers it — no flash.
  if (key !== lastKey) {
    setLastKey(key);
    if (lastKey && !reduce) setBurst((n) => n + 1);
  }

  useEffect(() => {
    if (!burst) return;
    const t = setTimeout(() => setBurst(0), BURST_MS);
    return () => clearTimeout(t);
  }, [burst]);

  // keep the boot splash up for a minimum time after it appears
  const splashFrom = useRef<number | null>(null);
  const [holding, setHolding] = useState(loading);
  useEffect(() => {
    if (loading) {
      splashFrom.current ??= Date.now();
      setHolding(true);
      return;
    }
    const left = MIN_SPLASH_MS - (Date.now() - (splashFrom.current ?? 0));
    const t = setTimeout(() => setHolding(false), Math.max(0, left));
    return () => clearTimeout(t);
  }, [loading]);

  const booting = loading || holding;
  const show = booting || burst > 0;

  const skip = () => { if (!booting) setBurst(0); };
  useEffect(() => {
    if (!burst) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setBurst(0); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [burst]);

  const Scene = SCENES[theme.id] || SceneAura;
  const fx: Fx = FX[theme.id] || "none";

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="fixed inset-0 z-[200] grid place-items-center bg-bg"
          // opaque from the first frame (incl. SSR HTML) — fading IN would
          // expose the page underneath mid-swap
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.4, ease: "easeOut" } }}
          onClick={skip}
          role="status" aria-live="polite"
          aria-label={booting ? "Loading" : `Entered ${theme.name}`}>

          {/* before prefs are read we don't know the world yet: plain cover */}
          {hydrated && (
          <motion.div key={`${theme.id}:${burst}`}
            className="absolute inset-0 grid place-items-center"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            transition={{ duration: 0.2 }}>
          {/* ambient particles */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
            {fx === "petals" && <Petals />}
            {fx === "stars" && <Stars />}
            {fx === "sparks" && <Sparks />}
            {fx === "embers" && <Embers />}
            {fx === "beam" && <Beam />}
            {fx === "ripples" && <Ripples />}
          </div>

          <div className="relative flex flex-col items-center">
            {/* big animated scene */}
            <motion.div
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.35 }}
              className="h-[190px] w-[300px] sm:h-[230px] sm:w-[360px]">
              <Scene />
            </motion.div>

            {/* mark chip */}
            <motion.div
              initial={{ scale: 0.4, opacity: 0, rotate: -14 }}
              animate={{ scale: 1, opacity: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 260, damping: 18, delay: 0.1 }}
              className="-mt-2 grid h-16 w-16 place-items-center rounded-3xl bg-accent text-white shadow-lg">
              <ThemeMark themeId={theme.id} size={34} variant="doodle" />
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25 }}
              className="mt-3 text-center">
              <div className="font-display text-xl font-semibold text-ink">{theme.appName}</div>
              <div className="mt-0.5 text-sm text-muted">{theme.tagline}</div>
            </motion.div>

            {booting && (
              <motion.div
                className="mt-4 h-1 w-28 overflow-hidden rounded-full bg-ink/10"
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}>
                <motion.div className="h-full w-1/2 rounded-full bg-accent"
                  animate={{ x: ["-100%", "240%"] }}
                  transition={{ duration: 1, repeat: Infinity, ease: "easeInOut" }} />
              </motion.div>
            )}
          </div>
          </motion.div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
