"use client";
/* One-line icon vocabulary for the whole app.
   - CATEGORY_ICONS: name -> lucide icon, used by categories (backend stores the name)
   - App-level custom marks: SplitIcon, InfoIcon (hand-tuned, stroke-consistent) */
import {
  Home, Utensils, ShoppingCart, Car, Plane, ShoppingBag, Film, Repeat, Heart,
  Dumbbell, BookOpen, Zap, Shield, Landmark, Users, Sparkles, Receipt, Scale,
  TrendingUp, MoreHorizontal, Banknote, ArrowLeftRight, Coffee, Gift, Baby,
  PawPrint, Gamepad2, Music, Smartphone, Wifi, Fuel, Bus, Train, Bike, Pill,
  Stethoscope, GraduationCap, Briefcase, PiggyBank, Wallet, CreditCard, Coins,
  Shirt, Scissors, Wrench, Hammer, Leaf, Sun, Umbrella, Camera, Tv, Headphones,
  Cake, Wine, Pizza, Sandwich, Ticket, Palette, Globe, Building2, Tag, Star,
  LucideIcon,
} from "lucide-react";
import clsx from "clsx";

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  home: Home, utensils: Utensils, cart: ShoppingCart, car: Car, plane: Plane,
  bag: ShoppingBag, film: Film, repeat: Repeat, heart: Heart, dumbbell: Dumbbell,
  book: BookOpen, bolt: Zap, shield: Shield, landmark: Landmark, users: Users,
  sparkles: Sparkles, receipt: Receipt, scale: Scale, "trending-up": TrendingUp,
  dots: MoreHorizontal, income: Banknote, swap: ArrowLeftRight,
  coffee: Coffee, gift: Gift, baby: Baby, pet: PawPrint, game: Gamepad2,
  music: Music, phone: Smartphone, wifi: Wifi, fuel: Fuel, bus: Bus, train: Train,
  bike: Bike, pill: Pill, doctor: Stethoscope, school: GraduationCap,
  work: Briefcase, piggy: PiggyBank, wallet: Wallet, card: CreditCard, coins: Coins,
  shirt: Shirt, salon: Scissors, repair: Wrench, tools: Hammer, garden: Leaf,
  sun: Sun, umbrella: Umbrella, camera: Camera, tv: Tv, headphones: Headphones,
  cake: Cake, wine: Wine, pizza: Pizza, snack: Sandwich, ticket: Ticket,
  art: Palette, globe: Globe, office: Building2, tag: Tag, star: Star,
};
export const CATEGORY_ICON_NAMES = Object.keys(CATEGORY_ICONS);

/* guess an icon from a category name when none is stored */
export function iconForCategory(name?: string | null, stored?: string | null): LucideIcon {
  if (stored && CATEGORY_ICONS[stored]) return CATEGORY_ICONS[stored];
  const n = (name || "").toLowerCase();
  const table: [RegExp, string][] = [
    [/food|dining|restaurant|dinner|lunch/, "utensils"], [/grocer/, "cart"],
    [/transport|taxi|cab|uber|ola/, "car"], [/travel|flight|trip/, "plane"],
    [/shop/, "bag"], [/entertain|movie/, "film"], [/subscri/, "repeat"],
    [/health|medical/, "heart"], [/fitness|gym/, "dumbbell"], [/educat|course/, "book"],
    [/utilit|electric|power/, "bolt"], [/insur/, "shield"], [/tax/, "landmark"],
    [/family|friend/, "users"], [/personal|care|salon/, "sparkles"], [/bill/, "receipt"],
    [/debt|loan|emi|adjust/, "scale"], [/invest|stock|mutual/, "trending-up"],
    [/income|salary|pay/, "income"], [/transfer/, "swap"], [/coffee|cafe|tea/, "coffee"],
    [/gift/, "gift"], [/pet/, "pet"], [/game|gaming/, "game"], [/music|spotify/, "music"],
    [/phone|mobile|recharge/, "phone"], [/internet|wifi|broadband/, "wifi"],
    [/fuel|petrol|diesel|gas/, "fuel"], [/rent|house|home/, "home"],
  ];
  for (const [re, key] of table) if (re.test(n)) return CATEGORY_ICONS[key];
  return Tag;
}

export function CategoryIcon({ name, icon, color, size = 16, className, tile }: {
  name?: string | null; icon?: string | null; color?: string | null;
  size?: number; className?: string; tile?: boolean;
}) {
  const Icon = iconForCategory(name, icon);
  if (!tile) return <Icon size={size} className={className} style={color ? { color } : undefined} />;
  return (
    <span className={clsx("pop-tile grid shrink-0 place-items-center", className)}
      style={{
        width: size * 2.25, height: size * 2.25,
        background: color ? `${color}22` : "rgb(var(--accent) / 0.12)",
        color: color || "rgb(var(--accent))",
      }}>
      <Icon size={size} />
    </span>
  );
}

/* ---- custom one-line marks ---- */
const svgProps = (size: number, className?: string) => ({
  width: size, height: size, viewBox: "0 0 24 24", fill: "none",
  stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const, className, "aria-hidden": true,
});

/* Split bill: a receipt torn in two with the halves offset */
export function SplitIcon({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg {...svgProps(size, className)}>
      <path d="M5 3h9l0 8.5-1.5 1 1.5 1V21H5z" />
      <path d="M16 3h3v6" />
      <path d="M19 12v9h-3" />
      <path d="M8 8h3M8 12h2M8 16h3" />
      <path d="M14 6l3 2.5-3 2.5" />
    </svg>
  );
}

/* Info: a speech bubble with a soft 'i' - matches the assistant voice */
export function InfoIcon({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg {...svgProps(size, className)}>
      <path d="M12 3.5c-4.7 0-8.5 3.2-8.5 7.2 0 2.2 1.2 4.2 3 5.5L6 20.5l4-1.8c.6.1 1.3.2 2 .2 4.7 0 8.5-3.2 8.5-7.2S16.7 3.5 12 3.5z" />
      <path d="M12 10.5v4" />
      <circle cx="12" cy="7.8" r=".6" fill="currentColor" stroke="none" />
    </svg>
  );
}
