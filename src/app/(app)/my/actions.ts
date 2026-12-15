"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema as s } from "@/db";
import { requireRole } from "@/lib/auth";

export async function submitHomework(formData: FormData) {
  const user = await requireRole("student");
  const assignmentId = Number(formData.get("assignmentId"));
  const answer = String(formData.get("answer") ?? "").trim();
  const link = String(formData.get("link") ?? "").trim() || null;

  const [a] = await db.select().from(s.assignments).where(eq(s.assignments.id, assignmentId));
  if (!a) throw new Error("Homework not found");
  // student must be enrolled in the class
  const [en] = await db
    .select()
    .from(s.enrollments)
    .where(and(eq(s.enrollments.classId, a.classId), eq(s.enrollments.studentId, user.id)));
  if (!en) throw new Error("Not enrolled");

  // once the teacher has graded it, the answer is final (resubmitting would erase the grade)
  const [old] = await db
    .select()
    .from(s.submissions)
    .where(and(eq(s.submissions.assignmentId, assignmentId), eq(s.submissions.studentId, user.id)));
  if (old && old.score != null) return;
  if (!answer) return;

  const now = new Date();
  await db
    .insert(s.submissions)
    .values({ assignmentId, studentId: user.id, answer, link, submittedAt: now, isLate: now > a.deadline })
    .onConflictDoUpdate({
      target: [s.submissions.assignmentId, s.submissions.studentId],
      set: { answer, link, submittedAt: now, isLate: now > a.deadline, score: null, feedback: null },
    });
  revalidatePath("/my");
}
