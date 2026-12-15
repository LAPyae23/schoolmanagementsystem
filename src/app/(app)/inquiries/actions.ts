"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema as s } from "@/db";
import { requireRole } from "@/lib/auth";
import { oneOf } from "@/lib/format";

export async function addInquiry(formData: FormData) {
  const user = await requireRole("admin", "page_admin");
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  await db.insert(s.inquiries).values({
    name,
    phone: String(formData.get("phone") ?? "").trim() || null,
    channel: oneOf(formData.get("channel"), ["facebook", "viber", "tiktok", "telegram", "other"] as const) ?? "other",
    interestedLevel: oneOf(formData.get("level"), ["N5", "N4", "N3", "N2", "N1"] as const),
    message: String(formData.get("message") ?? "").trim() || null,
    handledBy: user.id,
  });
  revalidatePath("/inquiries");
}

export async function setInquiryStatus(formData: FormData) {
  const user = await requireRole("admin", "page_admin");
  const status = oneOf(formData.get("status"), ["new", "contacted", "registered", "lost"] as const);
  if (!status) return;
  await db
    .update(s.inquiries)
    .set({ status, handledBy: user.id })
    .where(eq(s.inquiries.id, Number(formData.get("id"))));
  revalidatePath("/inquiries");
}
