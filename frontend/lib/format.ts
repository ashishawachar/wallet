/* ---- currency handling ---- */

export const CURRENCIES: { code: string; name: string; symbol: string }[] = [
  { code: "INR", name: "Indian Rupee", symbol: "₹" },
  { code: "USD", name: "US Dollar", symbol: "$" },
  { code: "EUR", name: "Euro", symbol: "€" },
  { code: "GBP", name: "British Pound", symbol: "£" },
  { code: "JPY", name: "Japanese Yen", symbol: "¥" },
  { code: "AED", name: "UAE Dirham", symbol: "د.إ" },
  { code: "AUD", name: "Australian Dollar", symbol: "A$" },
  { code: "CAD", name: "Canadian Dollar", symbol: "C$" },
  { code: "SGD", name: "Singapore Dollar", symbol: "S$" },
  { code: "CHF", name: "Swiss Franc", symbol: "CHF" },
  { code: "CNY", name: "Chinese Yuan", symbol: "¥" },
  { code: "SAR", name: "Saudi Riyal", symbol: "﷼" },
  { code: "BDT", name: "Bangladeshi Taka", symbol: "৳" },
  { code: "HKD", name: "Hong Kong Dollar", symbol: "HK$" },
  { code: "MYR", name: "Malaysian Ringgit", symbol: "RM" },
  { code: "THB", name: "Thai Baht", symbol: "฿" },
  { code: "KRW", name: "South Korean Won", symbol: "₩" },
  { code: "ZAR", name: "South African Rand", symbol: "R" },
];

let _currency = "INR";

export function setActiveCurrency(code: string) {
  _currency = (code || "INR").toUpperCase().slice(0, 3);
}
export function activeCurrency() { return _currency; }

const _nf = new Map<string, Intl.NumberFormat>();
function nf(currency: string) {
  let f = _nf.get(currency);
  if (!f) {
    f = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
      style: "currency", currency,
      minimumFractionDigits: 0, maximumFractionDigits: 2,
    });
    _nf.set(currency, f);
  }
  return f;
}

export function moneyFmt(minor: number, currency?: string): string {
  const cur = (currency || _currency).toUpperCase();
  const major = minor / 100;
  try { return nf(cur).format(major); }
  catch {
    const sym = CURRENCIES.find((c) => c.code === cur)?.symbol || cur + " ";
    return sym + Math.abs(major).toLocaleString("en-US", { maximumFractionDigits: 2 });
  }
}

/** Formats minor units in the user's active base currency.
 *  (kept the name `inr` — call sites are everywhere) */
export function inr(minor: number): string {
  const neg = minor < 0;
  const s = moneyFmt(Math.abs(minor));
  return (neg ? "-" : "") + s;
}

export function compactINR(minor: number): string {
  const m = Math.abs(minor);
  const sym = CURRENCIES.find((c) => c.code === _currency)?.symbol || "";
  if (_currency === "INR") {
    if (m >= 1e7 * 100) return `₹${(m / 1e7 / 100).toFixed(1)}Cr`;
    if (m >= 1e5 * 100) return `₹${(m / 1e5 / 100).toFixed(1)}L`;
    if (m >= 1e3 * 100) return `₹${(m / 1e3 / 100).toFixed(1)}k`;
  } else if (m >= 1e6 * 100) return `${sym}${(m / 1e6 / 100).toFixed(1)}M`;
  else if (m >= 1e3 * 100) return `${sym}${(m / 1e3 / 100).toFixed(1)}k`;
  return inr(minor);
}

export function fdate(iso: string): string {
  const d = new Date(iso + "T00:00:00");
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((d.getTime() - today.getTime()) / 86400000);
  if (diff === 0) return "Today";
  if (diff === -1) return "Yesterday";
  if (diff === 1) return "Tomorrow";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short",
    year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

export function groupByDate<T extends { occurred_on: string }>(items: T[]) {
  const map = new Map<string, T[]>();
  for (const i of items) {
    const arr = map.get(i.occurred_on) || [];
    arr.push(i);
    map.set(i.occurred_on, arr);
  }
  return [...map.entries()];
}
