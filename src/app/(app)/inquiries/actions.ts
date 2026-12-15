"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema as s } from "@/db";
import { requireRole } from "@/lib/auth";
import type { Channel, Level } from "@/db/schema";

export async function addInquiry(formData: FormData) {
  const user = await requireRole("admin", "page_admin");
  await db.insert(s.inquiries).values({
    name: String(formData.get("name")),
    phone: String(formData.get("phone") ?? "").trim() || null,
    channel: String(formData.get("channel")) as Channel,
    interestedLevel: (String(formData.get("level") ?? "") || null) as Level | null,
    message: String(formData.get("message") ?? "").trim() || null,
    handledBy: user.id,
  });
  revalidatePath("/inquiries");
}

export async function setInquiryStatus(formData: FormData) {
  const user = await requireRole("admin", "page_admin");
  await db
    .update(s.inquiries)
    .set({ status: String(formData.get("status")) as "new", handledBy: user.id })
    .where(eq(s.inquiries.id, Number(formData.get("id"))));
  revalidatePath("/inquiries");
}
