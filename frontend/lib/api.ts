"use client";

const TOKEN_KEY = "wallet_token";

export function getToken() {
  return typeof window !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null;
}
export function setToken(t: string | null) {
  if (t) localStorage.setItem(TOKEN_KEY, t);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...(opts.headers as Record<string, string>),
  };
  if (!(opts.body instanceof FormData)) headers["Content-Type"] = "application/json";
  const tok = getToken();
  if (tok) headers["Authorization"] = `Bearer ${tok}`;
  const res = await fetch(path, { ...opts, headers });
  if (res.status === 401) {
    setToken(null);
    if (typeof window !== "undefined" && !location.pathname.startsWith("/login"))
      location.href = "/login";
    throw new ApiError(401, "Not authenticated");
  }
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const j = await res.json();
      msg = typeof j.detail === "string" ? j.detail : msg;
    } catch {}
    throw new ApiError(res.status, msg);
  }
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("text/csv")) return (await res.text()) as unknown as T;
  if (res.status === 204 || !ct.includes("json")) return undefined as unknown as T;
  return res.json();
}

export const api = {
  get: <T>(p: string) => request<T>(p),
  post: <T>(p: string, body?: unknown) =>
    request<T>(p, { method: "POST", body: body instanceof FormData ? body : JSON.stringify(body ?? {}) }),
  patch: <T>(p: string, body: unknown) =>
    request<T>(p, { method: "PATCH", body: JSON.stringify(body) }),
  put: <T>(p: string, body: unknown) =>
    request<T>(p, { method: "PUT", body: JSON.stringify(body) }),
  del: <T>(p: string) => request<T>(p, { method: "DELETE" }),
};

// ---- types ----
export interface Account {
  id: string; name: string; type: string; currency: string;
  balance_minor: number; institution: string; color: string;
  is_primary: boolean; include_in_totals: boolean;
  credit_limit_minor?: number | null; statement_day?: number | null; due_day?: number | null;
}
export interface Tx {
  id: string; kind: string; amount_minor: number; currency: string;
  merchant: string; note: string; occurred_on: string; status: string;
  source: string; account_id: string; account_name: string;
  category_id: string | null; category_name: string | null;
}
export interface TimelineItem {
  category_icon?: string | null; category_color?: string | null;
  id: string; status: "actual" | "scheduled"; kind: string;
  amount_minor: number; currency: string; merchant: string; note: string;
  occurred_on: string; account_name: string; category_name: string | null;
  recurring_rule_id: string | null; occurrence_date: string | null;
}
export interface ChatCard {
  action_id: string; kind: string; title: string; lines: string[];
  data: Record<string, any>; can_undo: boolean; needs_confirm: boolean;
  confirm_tool: string; confirm_args: Record<string, any>;
}
export interface ChatResp {
  conversation_id: string; message_id: string; reply: string;
  cards: ChatCard[]; intent: string; clarification_needed: boolean;
  suggestions?: string[];
}
export interface ReceiptResp {
  id: string; status: string;
  parsed: {
    amount_minor: number | null; merchant: string | null;
    occurred_on: string | null; category_name: string | null;
    confidence: number | null;
  } | null;
  draft_transaction_id: string | null;
}
export interface CreditCardInfo {
  id: string; name: string; institution: string;
  owed_minor: number; limit_minor: number; utilization_pct: number;
  minimum_due_minor: number; due_date: string | null;
  days_until_due: number | null; statement_date: string | null;
  status: "ok" | "watch" | "high" | "over_limit" | string;
}
export interface CreditCardsResp {
  cards: CreditCardInfo[]; total_owed_minor: number; overall_utilization: number;
}
export interface Momentum {
  streak_days: number; streak_best: number; week_active: number;
  recent_days: { date: string; on: boolean; frozen: boolean }[];
  tx_count: number; xp: number; level: number;
  xp_progress: number; xp_needed: number;
  xp_spent: number; spendable_xp: number;
  streak_freezes: number; freezes_used: number; freeze_cost: number;
  budget_streak_months: number;
  recent_xp: { kind: string; xp: number; reason: string; at: string }[];
  badges: { id: string; title: string; desc: string; unlocked: boolean }[];
  unlocked_count: number;
}
export interface CopilotSnapshot {
  today: { kind: string; text: string }[];
  month: {
    spent_minor: number; income_minor: number; saved_minor: number;
    budget_util_pct: number | null; projected_end_minor: number;
  };
  recommendations: {
    id: string; title: string; detail: string;
    action: { label: string; prompt: string };
  }[];
}
export interface MonthlySummary {
  year: number; month: number; month_name: string;
  income_minor: number; spent_minor: number; saved_minor: number;
  savings_rate: number | null; prev_spent_minor: number;
  spent_change_pct: number | null;
  categories: { category: string; total_minor: number; count: number; color: string }[];
  daily: { date: string; total_minor: number }[];
  largest: { id: string; merchant: string; amount_minor: number; occurred_on: string }[];
  upcoming: TimelineItem[]; upcoming_total_minor: number;
  upcoming_income_minor: number;
  anomalies: { id: string; merchant: string; amount_minor: number; occurred_on: string }[];
  cash_minor: number; debt_minor: number; net_worth_minor: number;
}
