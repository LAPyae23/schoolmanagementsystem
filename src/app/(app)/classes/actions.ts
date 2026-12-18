"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema as s } from "@/db";
import { hasRole, requireRole, type CurrentUser } from "@/lib/auth";
import { clip, isoDate, numIn, oneOf, webLink } from "@/lib/format";
import type { Level } from "@/db/schema";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => Number(f.get(k) ?? 0);

/** Admin can manage every class; a teacher only their own. */
async function assertClassAccess(user: CurrentUser, classId: number) {
  if (hasRole(user, "admin")) return;
  const [c] = await db.select({ teacherId: s.classes.teacherId }).from(s.classes).where(eq(s.classes.id, classId));
  if (!c || c.teacherId !== user.id) throw new Error("Not allowed for this class");
}

export async function createCourse(formData: FormData) {
  await requireRole("admin");
  const name = clip(formData.get("name"), 100);
  const level = oneOf(formData.get("level"), ["N5", "N4", "N3", "N2", "N1"] as const);
  const fee = numIn(formData.get("fee"), 0, 100_000_000);
  const weeks = String(formData.get("weeks") ?? "").trim() === "" ? 12 : numIn(formData.get("weeks"), 1, 104);
  if (!name || !level || fee == null || weeks == null) return;
  await db.insert(s.courses).values({ name, level: level as Level, fee: Math.round(fee), durationWeeks: Math.round(weeks) });
  revalidatePath("/classes");
}

export async function createClass(formData: FormData) {
  await requireRole("admin");
  const teacherId = num(formData, "teacherId");
  const name = clip(formData.get("name"), 100);
  const startDate = isoDate(formData.get("startDate"));
  const [course] = await db.select({ id: s.courses.id }).from(s.courses).where(eq(s.courses.id, num(formData, "courseId") || 0));
  const [teacher] = teacherId
    ? await db.select({ id: s.userRoles.userId }).from(s.userRoles).where(and(eq(s.userRoles.userId, teacherId), eq(s.userRoles.role, "teacher")))
    : [];
  if (!name || !startDate || !course || (teacherId && !teacher)) return;
  const [c] = await db
    .insert(s.classes)
    .values({
      courseId: course.id,
      teacherId: teacher?.id ?? null,
      name,
      schedule: clip(formData.get("schedule"), 200),
      meetLink: webLink(formData.get("meetLink")),
      startDate,
    })
    .returning();
  redirect(`/classes/${c.id}`);
}

export async function enrollStudent(formData: FormData) {
  const user = await requireRole("admin", "teacher");
  const classId = num(formData, "classId");
  await assertClassAccess(user, classId);
  const studentId = num(formData, "studentId");
  if (!studentId) return;
  await db.insert(s.enrollments).values({ classId, studentId }).onConflictDoNothing();
  revalidatePath(`/classes/${classId}`);
}

export async function setEnrollmentStatus(formData: FormData) {
  const user = await requireRole("admin", "teacher");
  const classId = num(formData, "classId");
  await assertClassAccess(user, classId);
  await db
    .update(s.enrollments)
    .set({ status: oneOf(str(formData, "status"), ["active", "completed", "dropped"] as const) ?? "active" })
    .where(and(eq(s.enrollments.classId, classId), eq(s.enrollments.studentId, num(formData, "studentId"))));
  revalidatePath(`/classes/${classId}`);
}

/** Roll call: create (or reuse) the session for the date and save every student's status. */
export async function saveAttendance(formData: FormData) {
  const user = await requireRole("admin", "teacher");
  const classId = num(formData, "classId");
  await assertClassAccess(user, classId);
  const date = isoDate(formData.get("date"));
  const topic = clip(formData.get("topic"), 200);
  const hours = numIn(formData.get("hours"), 0.5, 12);
  const back = (msg: string) => redirect(`/classes/${classId}?tab=attendance&error=${encodeURIComponent(msg)}`);
  if (!date) return back("Choose a date for the roll call.");
  if (date > new Date().toISOString().slice(0, 10)) return back("You cannot take roll call for a day that has not come yet.");
  if (hours == null) return back("Hours must be between 0.5 and 12.");

  let [sess] = await db.select().from(s.sessions).where(and(eq(s.sessions.classId, classId), eq(s.sessions.date, date)));
  if (!sess) {
    [sess] = await db.insert(s.sessions).values({ classId, date, topic, hours }).returning();
  } else {
    await db.update(s.sessions).set({ topic: topic || sess.topic, hours }).where(eq(s.sessions.id, sess.id));
  }

  // only students enrolled in this class, only real statuses
  const enrolled = new Set(
    (await db.select({ id: s.enrollments.studentId }).from(s.enrollments).where(eq(s.enrollments.classId, classId))).map((e) => e.id),
  );
  const rows: { sessionId: number; studentId: number; status: "present" | "absent" | "late" | "leave" }[] = [];
  for (const [k, v] of formData.entries()) {
    const status = oneOf(v, ["present", "absent", "late", "leave"] as const);
    const studentId = Number(k.slice(3));
    if (k.startsWith("st_") && status && enrolled.has(studentId)) rows.push({ sessionId: sess.id, studentId, status });
  }
  for (const r of rows) {
    await db
      .insert(s.attendance)
      .values(r)
      .onConflictDoUpdate({ target: [s.attendance.sessionId, s.attendance.studentId], set: { status: r.status } });
  }
  revalidatePath(`/classes/${classId}`);
  redirect(`/classes/${classId}?tab=attendance&saved=${date}`);
}

export async function createAssignment(formData: FormData) {
  const user = await requireRole("admin", "teacher");
  const classId = num(formData, "classId");
  await assertClassAccess(user, classId);
  const title = clip(formData.get("title"), 200);
  const deadline = new Date(str(formData, "deadline"));
  const maxScore = String(formData.get("maxScore") ?? "").trim() === "" ? 100 : numIn(formData.get("maxScore"), 1, 1000);
  if (!title || isNaN(deadline.getTime()) || maxScore == null) return;
  await db.insert(s.assignments).values({
    classId,
    title,
    description: clip(formData.get("description"), 5000),
    deadline,
    maxScore: Math.round(maxScore),
  });
  revalidatePath(`/classes/${classId}`);
}

export async function gradeSubmission(formData: FormData) {
  const user = await requireRole("admin", "teacher");
  const classId = num(formData, "classId");
  await assertClassAccess(user, classId);
  // The submission must belong to homework of this class, or a teacher could grade another class.
  const [row] = await db
    .select({ id: s.submissions.id, maxScore: s.assignments.maxScore })
    .from(s.submissions)
    .innerJoin(s.assignments, eq(s.assignments.id, s.submissions.assignmentId))
    .where(and(eq(s.submissions.id, num(formData, "submissionId")), eq(s.assignments.classId, classId)));
  if (!row) throw new Error("Not allowed for this class");
  const score = num(formData, "score");
  if (!Number.isFinite(score) || score < 0 || score > row.maxScore) return;
  await db
    .update(s.submissions)
    .set({ score, feedback: str(formData, "feedback") || null })
    .where(eq(s.submissions.id, row.id));
  revalidatePath(`/classes/${classId}`);
}

export async function createLesson(formData: FormData) {
  const user = await requireRole("admin", "teacher");
  const classId = num(formData, "classId");
  await assertClassAccess(user, classId);
  const title = clip(formData.get("title"), 200);
  if (!title) return;
  await db.insert(s.lessons).values({ classId, title, content: clip(formData.get("content"), 10000), link: webLink(formData.get("link")) });
  revalidatePath(`/classes/${classId}`);
}

export async function createTest(formData: FormData) {
  const user = await requireRole("admin", "teacher");
  const classId = num(formData, "classId");
  await assertClassAccess(user, classId);
  const enrolled = new Set(
    (await db.select({ id: s.enrollments.studentId }).from(s.enrollments).where(eq(s.enrollments.classId, classId))).map((e) => e.id),
  );
  const title = clip(formData.get("title"), 200);
  const date = isoDate(formData.get("date"));
  const maxScore = String(formData.get("maxScore") ?? "").trim() === "" ? 100 : numIn(formData.get("maxScore"), 1, 1000);
  if (!title || !date || maxScore == null) return;
  const [t] = await db
    .insert(s.tests)
    .values({ classId, title, date, maxScore: Math.round(maxScore) })
    .returning();
  for (const [k, v] of formData.entries()) {
    const score = Number(v);
    const studentId = Number(k.slice(6));
    if (k.startsWith("score_") && String(v).trim() !== "" && enrolled.has(studentId) && score >= 0 && score <= t.maxScore) {
      await db.insert(s.testResults).values({ testId: t.id, studentId, score });
    }
  }
  revalidatePath(`/classes/${classId}`);
}
