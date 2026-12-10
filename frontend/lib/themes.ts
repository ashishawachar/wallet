import {
  Wallet, Crown, Compass, Feather, Zap, Wand2, Shield,
  Search, Mountain, Circle, Flower2, Rocket, LucideIcon,
  Hexagon, Moon, Sunrise, Star, PawPrint, Flame,
} from "lucide-react";

export interface ThemeDef {
  id: string;
  name: string;
  appName: string;
  tagline: string;
  persona: string;          // assistant's name in this world
  icon: LucideIcon;
  blurb: string;
}

export const THEMES: ThemeDef[] = [
  {
    id: "aura", name: "Aura", appName: "AI Wallet",
    tagline: "Talk to your money", persona: "Assistant",
    icon: Wallet, blurb: "Clean, calm, modern.",
  },
  {
    id: "wizard", name: "Gringotts", appName: "Gringotts",
    tagline: "Fortunes favour the careful", persona: "Teller",
    icon: Crown, blurb: "Vault-green and candlelight gold, serif ledgers.",
  },
  {
    id: "pirate", name: "Black Pearl", appName: "Black Pearl",
    tagline: "Chart yer treasure", persona: "Quartermaster",
    icon: Compass, blurb: "Night sea, brass fittings, salt air.",
  },
  {
    id: "vinci", name: "Codex", appName: "Codex Aurum",
    tagline: "Money, studied like art", persona: "Apprentice",
    icon: Feather, blurb: "Sepia ink on parchment, sketchbook edges.",
  },
  {
    id: "neon", name: "Neon", appName: "NEXUS",
    tagline: "Your balance, upgraded", persona: "Nexus",
    icon: Zap, blurb: "Arcade-dark with electric cyan.",
  },
  {
    id: "hogwarts", name: "Hogwarts", appName: "Hogwarts",
    tagline: "Manage your galleons", persona: "Professor",
    icon: Wand2, blurb: "Gryffindor scarlet on aged parchment.",
  },
  {
    id: "thrones", name: "Iron Bank", appName: "Iron Bank",
    tagline: "The Iron Bank will have its due", persona: "Keyholder",
    icon: Shield, blurb: "Valyrian steel and cold resolve.",
  },
  {
    id: "sherlock", name: "221B", appName: "221B Baker St",
    tagline: "Elementary accounting", persona: "Watson",
    icon: Search, blurb: "Fog, tweed and gaslight deduction.",
  },
  {
    id: "rings", name: "Gondor", appName: "The Shire",
    tagline: "One book to track them all", persona: "Gandalf",
    icon: Mountain, blurb: "Forest green and ring-gold.",
  },
  {
    id: "mono", name: "Mono", appName: "Mono",
    tagline: "Just the numbers", persona: "Ledger",
    icon: Circle, blurb: "Black, white, editorial.",
  },
  {
    id: "sakura", name: "Sakura", appName: "Hanami",
    tagline: "Let your savings bloom", persona: "Hana",
    icon: Flower2, blurb: "Blossom pink and matcha green.",
  },
  {
    id: "space", name: "Orbit", appName: "Orbit",
    tagline: "Mission control for money", persona: "Houston",
    icon: Rocket, blurb: "Deep navy, nebula violet, starlight.",
  },
  {
    id: "stark", name: "Stark", appName: "Stark Industries",
    tagline: "Sir, your accounts are ready", persona: "Jarvis",
    icon: Hexagon, blurb: "Iron red and arc-reactor gold.",
  },
  {
    id: "gotham", name: "Gotham", appName: "Wayne Enterprises",
    tagline: "The city's accounts, kept", persona: "Alfred",
    icon: Moon, blurb: "Charcoal nights, bat-signal gold.",
  },
  {
    id: "arrakis", name: "Arrakis", appName: "Sietch Tabr",
    tagline: "The spice must flow", persona: "Mentat",
    icon: Sunrise, blurb: "Desert sand and spice orange.",
  },
  {
    id: "galaxy", name: "Galaxy", appName: "The Galaxy",
    tagline: "Credits across the stars", persona: "Droid",
    icon: Star, blurb: "Starfield black and saber glow.",
  },
  {
    id: "panda", name: "Kung Fu Panda", appName: "Jade Scroll",
    tagline: "Inner peace, outer balance", persona: "Shifu",
    icon: PawPrint, blurb: "Jade palace green on rice paper.",
  },
  {
    id: "dragon", name: "Berk", appName: "Berk",
    tagline: "Train your treasure", persona: "Toothless",
    icon: Flame, blurb: "Night-fury teal and dragon-eye green.",
  },
];

export const STYLES = [
  { id: "pro", label: "Professional", desc: "Clean, precise, soft depth. Made for focus." },
  { id: "doodle", label: "Doodle", desc: "Hand-drawn, playful, handwritten. Made for fun." },
] as const;
export type StyleId = (typeof STYLES)[number]["id"];

export const themeById = (id: string) =>
  THEMES.find((t) => t.id === id) || THEMES[0];
