"use server";

import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema as s } from "@/db";
import { requireRole } from "@/lib/auth";
import { numIn, oneOf } from "@/lib/format";
import type { Level, Role, Shift } from "@/db/schema";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const STAFF_ROLES: Role[] = ["admin", "teacher", "page_admin", "content_editor", "payment_verifier", "accountant", "report_staff"];

export type FormResult = { ok?: string; error?: string } | undefined;

async function newUser(name: string, email: string, password: string, phone: string | null) {
  const [exists] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.email, email));
  if (exists) throw new Error("This email is already used.");
  if (password.length < 8) throw new Error("Password must be at least 8 characters.");
  const [u] = await db
    .insert(s.users)
    .values({ name, email, phone, passwordHash: await bcrypt.hash(password, 10) })
    .returning();
  return u;
}

export async function createStudent(_prev: FormResult, formData: FormData): Promise<FormResult> {
  await requireRole("admin");
  try {
    const u = await newUser(str(formData, "name"), str(formData, "email").toLowerCase(), str(formData, "password"), str(formData, "phone") || null);
    await db.insert(s.userRoles).values({ userId: u.id, role: "student" });
    await db.insert(s.studentProfiles).values({ userId: u.id, level: (str(formData, "level") || "N5") as Level, guardianPhone: str(formData, "guardianPhone") || null });
    const classId = Number(formData.get("classId") ?? 0);
    if (classId) await db.insert(s.enrollments).values({ studentId: u.id, classId });
    revalidatePath("/students");
    return { ok: `Student account created for ${u.name}.` };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** Each staff member has exactly one role. */
function oneRole(formData: FormData): Role | null {
  const r = str(formData, "role") as Role;
  return STAFF_ROLES.includes(r) ? r : null;
}

export async function createStaff(_prev: FormResult, formData: FormData): Promise<FormResult> {
  await requireRole("admin");
  const role = oneRole(formData);
  if (!role) return { error: "Choose a role." };
  try {
    const u = await newUser(str(formData, "name"), str(formData, "email").toLowerCase(), str(formData, "password"), str(formData, "phone") || null);
    await db.insert(s.userRoles).values({ userId: u.id, role });
    await saveProfile(u.id, formData);
    revalidatePath("/staff");
    return { ok: `Staff account created for ${u.name}.` };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** Matches the team skills sheet: levels, capacity, page channels, free shifts. */
async function saveProfile(userId: number, formData: FormData) {
  const profile = {
    teachableLevels: formData.getAll("levels").map(String).join(","),
    maxStudents: Math.round(numIn(formData.get("maxStudents"), 0, 1000) ?? 0),
    canPlanLecture: formData.get("canPlanLecture") === "on",
    canPlanExam: formData.get("canPlanExam") === "on",
    pageChannels: formData.getAll("channels").map(String).join(","),
    hourlyRate: Math.round(numIn(formData.get("hourlyRate"), 0, 10_000_000) ?? 0), // never negative
    monthlyBase: Math.round(numIn(formData.get("monthlyBase"), 0, 1_000_000_000) ?? 0),
  };
  await db.insert(s.staffProfiles).values({ userId, ...profile }).onConflictDoUpdate({ target: s.staffProfiles.userId, set: profile });
  await db.delete(s.staffAvailability).where(eq(s.staffAvailability.userId, userId));
  const shifts = formData.getAll("shifts").map((v) => oneOf(v, ["morning", "afternoon", "evening"] as const)).filter((v) => v != null); // "morning" -> every day
  const days = formData.getAll("days").map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  const rows = (days.length ? days : [0, 1, 2, 3, 4, 5, 6]).flatMap((d) => shifts.map((sh) => ({ userId, dayOfWeek: d, shift: sh as Shift })));
  if (rows.length) await db.insert(s.staffAvailability).values(rows);
}

export async function updateStaff(formData: FormData) {
  await requireRole("admin");
  const userId = Number(formData.get("userId"));
  const role = oneRole(formData);
  if (!role) return;
  await db.delete(s.userRoles).where(eq(s.userRoles.userId, userId));
  await db.insert(s.userRoles).values({ userId, role });
  await db.update(s.users).set({ active: formData.get("active") === "on" }).where(eq(s.users.id, userId));
  await saveProfile(userId, formData);
  revalidatePath("/staff");
}

export async function resetPassword(formData: FormData) {
  await requireRole("admin");
  const pw = str(formData, "password");
  if (pw.length < 8) return;
  await db.update(s.users).set({ passwordHash: await bcrypt.hash(pw, 10) }).where(eq(s.users.id, Number(formData.get("userId"))));
  revalidatePath("/staff");
  revalidatePath("/students");
}
