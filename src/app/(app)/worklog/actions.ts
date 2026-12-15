"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema as s } from "@/db";
import { requireRole } from "@/lib/auth";
import { SHIFT_INFO } from "@/lib/shifts";
import type { Shift } from "@/db/schema";

/** Office staff record the hours they worked. The admin approves them before salary is calculated. */
export async function addWorkLog(formData: FormData) {
  const user = await requireRole("accountant", "payment_verifier", "content_editor", "report_staff");
  const shift = (String(formData.get("shift") ?? "") || null) as Shift | null;
  const custom = Number(formData.get("hours") ?? 0);
  const hours = custom > 0 ? custom : shift ? SHIFT_INFO[shift].hours : 0;
  if (hours <= 0 || hours > 12) return;
  await db.insert(s.workLogs).values({
    staffId: user.id,
    date: String(formData.get("date")),
    shift,
    hours,
    note: String(formData.get("note") ?? "").trim() || null,
  });
  revalidatePath("/worklog");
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
  await db.update(s.workLogs).set({ status, reviewedBy: user.id }).where(eq(s.workLogs.id, Number(formData.get("id"))));
  revalidatePath("/worklog");
}
