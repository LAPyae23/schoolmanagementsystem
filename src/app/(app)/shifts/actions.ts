"use server";

import { and, gte, lt } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema as s } from "@/db";
import { requireRole } from "@/lib/auth";
import { planShifts } from "@/lib/assign";

/** Builds the next 7 days of page shifts with the greedy fair-rotation algorithm. */
export async function autoSchedule(formData: FormData) {
  await requireRole("admin");
  const start = new Date(String(formData.get("start")));
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  const plan = await planShifts(start, 7);
  await db
    .delete(s.pageShifts)
    .where(and(gte(s.pageShifts.date, start.toISOString().slice(0, 10)), lt(s.pageShifts.date, end.toISOString().slice(0, 10))));
  const rows = plan.filter((p) => p.staffId != null).map((p) => ({ date: p.date, shift: p.shift, staffId: p.staffId! }));
  if (rows.length) await db.insert(s.pageShifts).values(rows);
  revalidatePath("/shifts");
}
