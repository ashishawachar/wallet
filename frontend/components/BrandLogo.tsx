"use client";
import { useTheme } from "@/components/ThemeProvider";
import { ThemeMark } from "@/components/ThemeMarks";

export function BrandLogo({ size = "md", orb = false }: {
  size?: "sm" | "md" | "lg"; orb?: boolean;
}) {
  const { theme } = useTheme();
  const dim = size === "lg" ? "h-11 w-11" : size === "sm" ? "h-7 w-7" : "h-9 w-9";
  const ic = size === "lg" ? 26 : size === "sm" ? 17 : 22;
  const tile = (
    <div className={`grid h-full w-full place-items-center border-2 border-ink/70 bg-accent text-white dark:border-ink/50 ${orb ? "rounded-full" : "rounded-xl"}`}>
      <ThemeMark themeId={theme.id} size={ic} />
    </div>
  );
  if (orb) {
    return <div className={`orb-ring shrink-0 ${dim}`}>{tile}</div>;
  }
  return <div className={`grid shrink-0 place-items-center ${dim}`}>{tile}</div>;
}

export function BrandMark({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const { theme } = useTheme();
  return (
    <div className="flex items-center gap-2.5">
      <BrandLogo size={size} />
      <div className="leading-tight">
        <div className="font-display text-gradient text-[19px] font-semibold leading-none tracking-tight">
          {theme.appName}
        </div>
        {size !== "sm" && (
          <div className="text-[11px] text-muted">{theme.tagline}</div>
        )}
      </div>
    </div>
  );
}
