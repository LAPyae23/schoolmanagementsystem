import "server-only";
import { and, eq, inArray, lte } from "drizzle-orm";
import { db, schema as s } from "@/db";

export type StudentFeatures = {
  studentId: number;
  name: string;
  className: string;
  attendanceRate: number; // 0..1 (present + late) / sessions
  lateRate: number; // late / attended
  recentAbsences: number; // absences in the last 6 sessions
  homeworkRate: number; // submitted / due assignments
  lateSubmissionRate: number;
  avgHomeworkScore: number; // 0..1
  avgTestScore: number; // 0..1
  scoreTrend: number; // last test - first test, -1..1
  paymentRatio: number; // verified payments / course fee, 0..1
};

export const FEATURE_KEYS = [
  "attendanceRate",
  "lateRate",
  "recentAbsences",
  "homeworkRate",
  "lateSubmissionRate",
  "avgHomeworkScore",
  "avgTestScore",
  "scoreTrend",
  "paymentRatio",
] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Builds the ML feature vector for every active student (optionally only some classes). */
export async function extractFeatures(classIds?: number[]): Promise<StudentFeatures[]> {
  const enrolls = await db
    .select({
      studentId: s.enrollments.studentId,
      classId: s.enrollments.classId,
      name: s.users.name,
      className: s.classes.name,
      fee: s.courses.fee,
    })
    .from(s.enrollments)
    .innerJoin(s.users, eq(s.users.id, s.enrollments.studentId))
    .innerJoin(s.classes, eq(s.classes.id, s.enrollments.classId))
    .innerJoin(s.courses, eq(s.courses.id, s.classes.courseId))
    .where(
      classIds?.length
        ? and(eq(s.enrollments.status, "active"), inArray(s.enrollments.classId, classIds))
        : eq(s.enrollments.status, "active"),
    );
  if (!enrolls.length) return [];

  const studentIds = [...new Set(enrolls.map((e) => e.studentId))];
  const cls = [...new Set(enrolls.map((e) => e.classId))];

  const [att, sess, asg, subs, tres, pays] = await Promise.all([
    db
      .select({ studentId: s.attendance.studentId, status: s.attendance.status, date: s.sessions.date, classId: s.sessions.classId })
      .from(s.attendance)
      .innerJoin(s.sessions, eq(s.sessions.id, s.attendance.sessionId))
      .where(inArray(s.attendance.studentId, studentIds)),
    db.select().from(s.sessions).where(inArray(s.sessions.classId, cls)),
    db.select().from(s.assignments).where(and(inArray(s.assignments.classId, cls), lte(s.assignments.deadline, new Date()))),
    db.select().from(s.submissions).where(inArray(s.submissions.studentId, studentIds)),
    db
      .select({ studentId: s.testResults.studentId, score: s.testResults.score, max: s.tests.maxScore, date: s.tests.date, classId: s.tests.classId })
      .from(s.testResults)
      .innerJoin(s.tests, eq(s.tests.id, s.testResults.testId))
      .where(inArray(s.testResults.studentId, studentIds)),
    db.select().from(s.payments).where(and(inArray(s.payments.studentId, studentIds), eq(s.payments.status, "verified"))),
  ]);

  return enrolls.map((e) => {
    const myAtt = att
      .filter((a) => a.studentId === e.studentId && a.classId === e.classId)
      .sort((a, b) => a.date.localeCompare(b.date));
    const totalSessions = Math.max(myAtt.length, sess.filter((x) => x.classId === e.classId && x.date <= new Date().toISOString().slice(0, 10)).length);
    const attended = myAtt.filter((a) => a.status === "present" || a.status === "late").length;
    const late = myAtt.filter((a) => a.status === "late").length;
    const recentAbsences = myAtt.slice(-6).filter((a) => a.status === "absent").length;

    const due = asg.filter((a) => a.classId === e.classId);
    const dueIds = new Set(due.map((a) => a.id));
    const mySubs = subs.filter((x) => x.studentId === e.studentId && dueIds.has(x.assignmentId));
    const maxById = new Map(due.map((a) => [a.id, a.maxScore]));
    const graded = mySubs.filter((x) => x.score != null);

    const myTests = tres.filter((t) => t.studentId === e.studentId && t.classId === e.classId).sort((a, b) => a.date.localeCompare(b.date));
    const pct = myTests.map((t) => t.score / t.max);

    const paid = pays.filter((p) => p.studentId === e.studentId && (p.classId == null || p.classId === e.classId)).reduce((a, p) => a + p.amount, 0);

    return {
      studentId: e.studentId,
      name: e.name,
      className: e.className,
      attendanceRate: totalSessions ? attended / totalSessions : 1,
      lateRate: attended ? late / attended : 0,
      recentAbsences,
      homeworkRate: due.length ? mySubs.length / due.length : 1,
      lateSubmissionRate: mySubs.length ? mySubs.filter((x) => x.isLate).length / mySubs.length : 0,
      avgHomeworkScore: graded.length ? mean(graded.map((x) => x.score! / (maxById.get(x.assignmentId) ?? 100))) : 0.7,
      avgTestScore: pct.length ? mean(pct) : 0.7,
      scoreTrend: pct.length >= 2 ? pct[pct.length - 1] - pct[0] : 0,
      paymentRatio: e.fee ? Math.min(1, paid / e.fee) : 1,
    };
  });
}
