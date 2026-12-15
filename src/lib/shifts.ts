import type { Shift } from "@/db/schema";

/** Shift times from the team sheet: မနက် 8-12, နေ့လယ် 12-5, ည 5-9. */
export const SHIFT_INFO: Record<Shift, { label: string; mm: string; hours: number }> = {
  morning: { label: "Morning 8-12", mm: "မနက် ၈-၁၂", hours: 4 },
  afternoon: { label: "Afternoon 12-5", mm: "နေ့လယ် ၁၂-၅", hours: 5 },
  evening: { label: "Evening 5-9", mm: "ည ၅-၉", hours: 4 },
};
