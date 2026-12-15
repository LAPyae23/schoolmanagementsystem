"use server";

import { and, eq, ne } from "drizzle-orm";
import { redirect } from "next/navigation";
import { oneOf, today } from "@/lib/format";
import { revalidatePath } from "next/cache";
import { db, schema as s } from "@/db";
import { requireRole } from "@/lib/auth";
import { SHIFT_INFO } from "@/lib/shifts";

/** Office staff record the hours they worked. The admin approves them before salary is calculated. */
export async function addWorkLog(formData: FormData) {
  const user = await requireRole("accountant", "payment_verifier", "content_editor", "report_staff");
  const fail = (msg: string) => redirect(`/worklog?error=${encodeURIComponent(msg)}`);
  const shift = oneOf(formData.get("shift"), ["morning", "afternoon", "evening"] as const);
  const custom = Number(formData.get("hours") ?? 0);
  const hours = custom > 0 ? custom : shift ? SHIFT_INFO[shift].hours : 0;
  const date = String(formData.get("date") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail("Choose a date.");
  if (date > today()) return fail("You cannot record hours for a day that has not come yet.");
  if (hours <= 0) return fail("Choose a shift or type the hours.");
  if (hours > 12) return fail("One day can be at most 12 hours.");

  // no double entries: same day + same shift, or more than 12 hours in one day
  const sameDay = await db
    .select()
    .from(s.workLogs)
    .where(and(eq(s.workLogs.staffId, user.id), eq(s.workLogs.date, date), ne(s.workLogs.status, "rejected")));
  if (shift && sameDay.some((w) => w.shift === shift)) return fail("You already recorded this shift for that day.");
  if (sameDay.reduce((a, w) => a + w.hours, 0) + hours > 12) return fail("That day would be more than 12 hours.");

  await db.insert(s.workLogs).values({
    staffId: user.id,
    date,
    shift,
    hours,
    note: String(formData.get("note") ?? "").trim() || null,
  });
  revalidatePath("/worklog");
  redirect("/worklog?saved=1");
}

export async function deleteWorkLog(formData: FormData) {
  const user = await requireRole("accountant", "payment_verifier", "content_editor", "report_staff");
  // only your own log, and only while it is still pending
  await db
    .delete(s.workLogs)
    .where(and(eq(s.workLogs.id, Number(formData.get("id"))), eq(s.workLogs.staffId, user.id), eq(s.workLogs.status, "pending")));
  revalidatePath("/worklog");
}

export async function reviewWorkLog(formData: FormData) {
  const user = await requireRole("admin");
  const status = formData.get("decision") === "approved" ? "approved" : "rejected";
  // only pending hours can be decided, so a decision cannot be changed after salaries are made
  await db
    .update(s.workLogs)
    .set({ status, reviewedBy: user.id })
    .where(and(eq(s.workLogs.id, Number(formData.get("id"))), eq(s.workLogs.status, "pending")));
  revalidatePath("/worklog");
}
