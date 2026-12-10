"use client";
import { ThemeSpinner } from "@/components/ThemeTransition";

export default function Loading() {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <ThemeSpinner size={34} />
    </div>
  );
}
