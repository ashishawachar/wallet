"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";

/* Thin accent bar that sweeps the top of the screen on route changes —
   quiet signal that navigation is happening, then fades out. */
export function RouteProgress() {
  const pathname = usePathname();
  const [active, setActive] = useState(false);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setActive(true);
    const t = setTimeout(() => setActive(false), 650);
    return () => clearTimeout(t);
  }, [pathname]);

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          className="pointer-events-none fixed left-0 top-0 z-[150] h-0.5 bg-accent"
          style={{ boxShadow: "0 0 8px rgb(var(--accent) / 0.55)" }}
          initial={{ width: "0%", opacity: 1 }}
          animate={{ width: "72%", opacity: 1 }}
          exit={{ width: "100%", opacity: 0 }}
          transition={{
            width: { duration: 0.6, ease: "easeOut" },
            opacity: { duration: 0.25 },
          }} />
      )}
    </AnimatePresence>
  );
}
