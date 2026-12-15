"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema as s } from "@/db";
import { hasRole, requireRole } from "@/lib/auth";

export async function recordPayment(formData: FormData) {
  const user = await requireRole("admin", "accountant", "payment_verifier");
  const classId = Number(formData.get("classId") ?? 0) || null;
  const amount = Number(formData.get("amount"));
  const studentId = Number(formData.get("studentId"));
  if (!Number.isFinite(amount) || amount <= 0 || !studentId) return; // amount must be a positive number
  await db.insert(s.payments).values({
    studentId,
    classId,
    amount,
    method: String(formData.get("method") ?? "KPay"),
    reference: String(formData.get("reference") ?? "").trim() || null,
    paidAt: String(formData.get("paidAt")),
    recordedBy: user.id,
  });
  revalidatePath("/payments");
}

/** Separation of duties: the person who recorded a payment cannot verify it (admin excepted). */
export async function reviewPayment(formData: FormData) {
  const user = await requireRole("admin", "payment_verifier");
  const id = Number(formData.get("paymentId"));
  const decision = formData.get("decision") === "verified" ? "verified" : "rejected";
  const [p] = await db.select().from(s.payments).where(eq(s.payments.id, id));
  if (!p) return;
  if (p.recordedBy === user.id && !hasRole(user, "admin")) throw new Error("You recorded this payment, another person must verify it.");
  await db.update(s.payments).set({ status: decision, verifiedBy: user.id, verifiedAt: new Date() }).where(eq(s.payments.id, id));
  revalidatePath("/payments");
}
