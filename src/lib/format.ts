export const mmk = (n: number) => `${Math.round(n).toLocaleString("en-US")} Ks`;
export const pct = (n: number) => `${Math.round(n * 100)}%`;
export const fmtDate = (d: Date | string | null | undefined) =>
  d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "-";
export const fmtDateTime = (d: Date | string | null | undefined) =>
  d ? new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "-";
export const today = () => new Date().toISOString().slice(0, 10);
export const thisMonth = () => new Date().toISOString().slice(0, 7);
export function monthRange(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1));
  const end = new Date(Date.UTC(y, m, 1));
  return { start, end, startStr: start.toISOString().slice(0, 10), endStr: end.toISOString().slice(0, 10) };
}

/** A "YYYY-MM" from the URL or a form, or this month when it is missing or not a real month. */
export function safeMonth(v: unknown) {
  return typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : thisMonth();
}
/** Returns v when it is one of the allowed values, otherwise null. */
export function oneOf<T extends string>(v: unknown, allowed: readonly T[]): T | null {
  return typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : null;
}
/** The date `days` from today as "YYYY-MM-DD". */
export const daysFromToday = (days: number) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
/** A risk probability as text. A model is never 100% sure, so very high scores show as "99%+". */
export const riskPct = (p: number) => (p >= 0.995 ? "99%+" : `${Math.round(p * 100)}%`);
