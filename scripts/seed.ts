/**
 * Creates tables (runs migrations) and fills the database with demo data.
 *   npm run db:migrate   -> migrations only
 *   npm run db:seed      -> migrations + demo data (only when the DB is empty)
 *
 * Uses Neon when DATABASE_URL is set, otherwise local PGlite (./.pglite).
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { sql } from "drizzle-orm";
import * as s from "../src/db/schema";

const MIGRATE_ONLY = process.argv.includes("--migrate-only");
const DEMO_PASSWORD = process.env.SEED_PASSWORD ?? "password123";

async function getDb() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { neon } = await import("@neondatabase/serverless");
    const { drizzle } = await import("drizzle-orm/neon-http");
    const { migrate } = await import("drizzle-orm/neon-http/migrator");
    const db = drizzle(neon(url), { schema: s });
    return { db, migrate: () => migrate(db, { migrationsFolder: "./drizzle" }) };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const db = drizzle(new PGlite(process.env.PGLITE_DIR ?? "./.pglite"), { schema: s });
  return { db, migrate: () => migrate(db, { migrationsFolder: "./drizzle" }) };
}

/* deterministic random so the demo data is the same every time */
let seed = 42;
function rand() {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}
const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
const iso = (d: Date) => d.toISOString().slice(0, 10);
function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

async function main() {
  const { db, migrate } = await getDb();
  console.log(`Database: ${process.env.DATABASE_URL ? "Neon (DATABASE_URL)" : "local PGlite"}`);
  await migrate();
  console.log("Migrations applied.");

  // One role per person: if anyone still has several roles, keep only the most senior one.
  await db.execute(sql`
    delete from user_roles ur using (
      select user_id, role, row_number() over (
        partition by user_id order by case role
          when 'admin' then 1 when 'accountant' then 2 when 'payment_verifier' then 3
          when 'report_staff' then 4 when 'teacher' then 5 when 'page_admin' then 6
          when 'content_editor' then 7 else 8 end) as rn
      from user_roles
    ) x
    where ur.user_id = x.user_id and ur.role = x.role and x.rn > 1`);
  if (MIGRATE_ONLY) return;

  const existing = await db.execute(sql`select count(*)::int as n from users`);
  const rows = (existing as unknown as { rows?: { n: number }[] }).rows ?? (existing as unknown as { n: number }[]);
  if (Number(rows[0]?.n ?? 0) > 0) {
    console.log("Database already has users, skipping demo data.");
    return;
  }

  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

  /** Every person has exactly one role. */
  async function addUser(name: string, email: string, role: s.Role, phone?: string) {
    const [u] = await db.insert(s.users).values({ name, email, passwordHash: hash, phone }).returning();
    await db.insert(s.userRoles).values({ userId: u.id, role });
    return u;
  }

  /* ---- staff: one person = one job ---- */
  const admin = await addUser("Khin La Pyae Htun", "admin@school.test", "admin");
  const t1 = await addUser("Sensei Aye Aye", "aye@school.test", "teacher");
  const t2 = await addUser("Sensei Hnin Wai", "hnin@school.test", "teacher");
  const t3 = await addUser("Sensei Myo Min", "myo@school.test", "teacher");
  const t4 = await addUser("Sensei Thida", "thida@school.test", "teacher");
  const pa = await addUser("Su Su (Page)", "page@school.test", "page_admin");
  const pa2 = await addUser("Nilar (Page)", "page2@school.test", "page_admin");
  const ce = await addUser("Ei Ei (Content)", "content@school.test", "content_editor");
  const acc = await addUser("Zaw Zaw (Accountant)", "account@school.test", "accountant");
  const pv = await addUser("May Thu (Payment check)", "verify@school.test", "payment_verifier");
  const rs = await addUser("Hla Hla (Monthly report)", "report@school.test", "report_staff");

  await db.insert(s.staffProfiles).values([
    { userId: admin.id, monthlyBase: 0 },
    { userId: t1.id, teachableLevels: "N5,N4", maxStudents: 20, canPlanLecture: true, hourlyRate: 12000 },
    { userId: t2.id, teachableLevels: "N5", maxStudents: 15, hourlyRate: 10000 },
    { userId: t3.id, teachableLevels: "N4,N3", maxStudents: 15, canPlanLecture: true, canPlanExam: true, hourlyRate: 15000 },
    { userId: t4.id, teachableLevels: "N3", maxStudents: 15, canPlanLecture: true, canPlanExam: true, hourlyRate: 15000 },
    { userId: pa.id, pageChannels: "facebook,tiktok,telegram", hourlyRate: 2500 },
    { userId: pa2.id, pageChannels: "facebook,viber", hourlyRate: 2500 },
    { userId: ce.id, pageChannels: "facebook,tiktok", hourlyRate: 3000 },
    { userId: acc.id, hourlyRate: 3500 },
    { userId: pv.id, hourlyRate: 3000 },
    { userId: rs.id, hourlyRate: 3000 },
  ]);

  const avail: { userId: number; dayOfWeek: number; shift: s.Shift }[] = [];
  for (let d = 0; d < 7; d++) {
    avail.push({ userId: pa.id, dayOfWeek: d, shift: "morning" });
    avail.push({ userId: pa.id, dayOfWeek: d, shift: "afternoon" });
    avail.push({ userId: pa2.id, dayOfWeek: d, shift: "afternoon" });
    avail.push({ userId: pa2.id, dayOfWeek: d, shift: "evening" });
  }
  await db.insert(s.staffAvailability).values(avail);

  /* ---- courses & classes ---- */
  const [cN5, cN4, cN3] = await db
    .insert(s.courses)
    .values([
      { name: "JLPT N5 Basic", level: "N5", fee: 150000, durationWeeks: 12 },
      { name: "JLPT N4 Intermediate", level: "N4", fee: 180000, durationWeeks: 14 },
      { name: "JLPT N3 Advanced", level: "N3", fee: 220000, durationWeeks: 16 },
    ])
    .returning();

  const start = addDays(new Date(), -56); // classes started 8 weeks ago
  const classRows = await db
    .insert(s.classes)
    .values([
      { courseId: cN5.id, teacherId: t1.id, name: "N5 Batch 7 (Evening)", schedule: "Mon / Wed / Fri 7:00-9:00 PM", meetLink: "https://meet.google.com/", startDate: iso(start) },
      { courseId: cN4.id, teacherId: t3.id, name: "N4 Batch 3 (Weekend)", schedule: "Sat / Sun 9:00-11:00 AM", meetLink: "https://meet.google.com/", startDate: iso(start) },
      { courseId: cN3.id, teacherId: t4.id, name: "N3 Batch 1", schedule: "Tue / Thu 7:00-9:00 PM", meetLink: "https://meet.google.com/", startDate: iso(start) },
    ])
    .returning();

  /* ---- students: each has a hidden "profile" that drives realistic data ---- */
  const names = [
    "Aung Aung", "Thandar", "Kyaw Zin", "Ei Mon", "Phyo Wai", "Nandar", "Htet Aung", "Yadanar", "Min Khant", "Shwe Yi",
    "Zin Mar", "Ko Ko", "Wai Yan", "Hsu Myat", "Thura", "Moe Moe", "Pyae Sone", "Khin Zaw", "Thet Htar", "Sai Lin",
    "Nay Chi", "Lin Htet", "Myat Noe", "Arkar", "Su Wai", "Hein Htet", "Ei Phyu", "Yan Naing", "May Zin", "Bo Bo",
  ];
  type Profile = { attend: number; hw: number; score: number; late: number; payDelay: number };
  const profiles: Profile[] = [];
  const studentIds: number[] = [];
  for (let i = 0; i < names.length; i++) {
    const kind = rand();
    const p: Profile =
      kind < 0.55
        ? { attend: 0.9, hw: 0.92, score: 80, late: 0.05, payDelay: 0 } // strong
        : kind < 0.8
          ? { attend: 0.75, hw: 0.7, score: 62, late: 0.2, payDelay: 7 } // average
          : { attend: 0.45, hw: 0.35, score: 45, late: 0.45, payDelay: 25 }; // at risk
    profiles.push(p);
    const u = await addUser(names[i], `student${i + 1}@school.test`, "student", `09${String(400000000 + i * 7919).slice(0, 9)}`);
    studentIds.push(u.id);
    const cls = classRows[i % 3];
    const level = (["N5", "N4", "N3"] as const)[i % 3];
    await db.insert(s.studentProfiles).values({ userId: u.id, level, joinDate: iso(start) });
    await db.insert(s.enrollments).values({ studentId: u.id, classId: cls.id });
  }

  /* ---- sessions + attendance (2 per week for 8 weeks) ---- */
  for (let c = 0; c < classRows.length; c++) {
    const cls = classRows[c];
    const members = studentIds.filter((_, i) => i % 3 === c);
    for (let w = 0; w < 16; w++) {
      const d = addDays(start, Math.floor(w * 3.5));
      const [sess] = await db
        .insert(s.sessions)
        .values({ classId: cls.id, date: iso(d), topic: `Lesson ${w + 1}`, hours: 2 })
        .returning();
      await db.insert(s.attendance).values(
        members.map((sid) => {
          const p = profiles[studentIds.indexOf(sid)];
          // at-risk students get worse over time
          const decay = p.attend < 0.6 ? w * 0.02 : 0;
          const r = rand();
          const status: "present" | "absent" | "late" | "leave" =
            r < p.attend - decay ? (rand() < p.late ? "late" : "present") : rand() < 0.3 ? "leave" : "absent";
          return { sessionId: sess.id, studentId: sid, status };
        }),
      );
    }

    /* homework: 6 per class */
    for (let h = 0; h < 6; h++) {
      const deadline = addDays(start, 7 * (h + 1));
      const [a] = await db
        .insert(s.assignments)
        .values({ classId: cls.id, title: `Homework ${h + 1}: ${pick(["Vocabulary", "Kanji writing", "Grammar", "Reading", "Listening"])}`, description: "Complete the exercise from the textbook and submit.", deadline, maxScore: 100 })
        .returning();
      const subs = members
        .filter((sid) => rand() < profiles[studentIds.indexOf(sid)].hw)
        .map((sid) => {
          const p = profiles[studentIds.indexOf(sid)];
          const isLate = rand() < p.late;
          return {
            assignmentId: a.id,
            studentId: sid,
            answer: "Submitted answer",
            submittedAt: addDays(deadline, isLate ? 2 : -1),
            isLate,
            score: Math.max(20, Math.min(100, Math.round(p.score + (rand() - 0.5) * 25))),
            feedback: "Good effort!",
          };
        });
      if (subs.length) await db.insert(s.submissions).values(subs);
    }

    /* tests: 3 per class */
    for (let t = 0; t < 3; t++) {
      const [test] = await db
        .insert(s.tests)
        .values({ classId: cls.id, title: `Unit test ${t + 1}`, date: iso(addDays(start, 18 * (t + 1))), maxScore: 100 })
        .returning();
      await db.insert(s.testResults).values(
        members.map((sid) => {
          const p = profiles[studentIds.indexOf(sid)];
          const trend = p.score < 50 ? -t * 6 : t * 3;
          return { testId: test.id, studentId: sid, score: Math.max(10, Math.min(100, Math.round(p.score + trend + (rand() - 0.5) * 20))) };
        }),
      );
    }
  }

  /* ---- payments ---- */
  const course = [cN5, cN4, cN3];
  for (let i = 0; i < studentIds.length; i++) {
    const p = profiles[i];
    const cls = classRows[i % 3];
    const fee = course[i % 3].fee;
    await db.insert(s.payments).values({
      studentId: studentIds[i],
      classId: cls.id,
      amount: p.payDelay > 20 ? Math.round(fee / 2) : fee,
      method: pick(["KPay", "WavePay", "AYA Pay", "Cash"]),
      reference: `TX${100000 + i}`,
      status: i % 7 === 0 ? "pending" : "verified",
      // most fees arrive within the last month; late payers paid soon after joining (half fee)
      paidAt: iso(p.payDelay > 20 ? addDays(start, p.payDelay) : addDays(new Date(), -((i * 3) % 28))),
      recordedBy: acc.id,
      verifiedBy: i % 7 === 0 ? null : pv.id,
    });
  }

  /* ---- expenses, salaries ---- */
  const thisMonth = new Date();
  const lastMonth = addDays(new Date(thisMonth.getFullYear(), thisMonth.getMonth(), 1), -1);
  await db.insert(s.expenses).values([
    { category: "Facebook Ads", amount: 120000, note: "Boost post for new N5 batch", date: iso(addDays(thisMonth, -5)), recordedBy: acc.id },
    { category: "Zoom subscription", amount: 60000, date: iso(addDays(thisMonth, -10)), recordedBy: acc.id },
    { category: "Books & materials", amount: 85000, date: iso(addDays(lastMonth, -3)), recordedBy: acc.id },
    { category: "Internet", amount: 45000, date: iso(addDays(lastMonth, -12)), recordedBy: acc.id },
  ]);
  /* ---- page shifts (last 60 days + next 7): Su Su mornings, afternoons alternate, Nilar evenings ---- */
  const shiftRows: { date: string; shift: s.Shift; staffId: number }[] = [];
  for (let d = -60; d < 7; d++) {
    const day = iso(addDays(new Date(), d));
    shiftRows.push({ date: day, shift: "morning", staffId: pa.id });
    shiftRows.push({ date: day, shift: "afternoon", staffId: d % 2 === 0 ? pa.id : pa2.id });
    shiftRows.push({ date: day, shift: "evening", staffId: pa2.id });
  }
  await db.insert(s.pageShifts).values(shiftRows);

  /* ---- work hours for office staff (approved in the past, a few waiting this week) ---- */
  const logRows: { staffId: number; date: string; shift: s.Shift | null; hours: number; note: string; status: "approved" | "pending" }[] = [];
  const office = [
    { id: acc.id, days: [1, 3, 5], note: "Recorded payments and expenses" },
    { id: pv.id, days: [1, 2, 3, 4, 5], note: "Checked KPay / Wave screenshots" },
    { id: ce.id, days: [2, 4, 6], note: "Made posts and TikTok video" },
    { id: rs.id, days: [5], note: "Weekly report" },
  ];
  for (let d = -60; d <= 0; d++) {
    const dt = addDays(new Date(), d);
    for (const o of office) {
      if (!o.days.includes(dt.getDay())) continue;
      const full = rand() < 0.6;
      logRows.push({ staffId: o.id, date: iso(dt), shift: full ? "afternoon" : null, hours: full ? 5 : 2 + Math.round(rand() * 4) / 2, note: o.note, status: d > -3 ? "pending" : "approved" });
    }
  }
  if (logRows.length) await db.insert(s.workLogs).values(logRows);

  /* ---- inquiries from the 4 channels ---- */
  const channels = ["facebook", "viber", "tiktok", "telegram"] as const;
  const statuses = ["new", "contacted", "registered", "lost"] as const;
  const inq = [];
  for (let i = 0; i < 40; i++) {
    inq.push({
      name: `Lead ${i + 1}`,
      phone: `09${String(700000000 + i * 104729).slice(0, 9)}`,
      channel: pick(channels),
      interestedLevel: pick(["N5", "N5", "N4", "N3"] as const),
      message: pick(["Fee ဘယ်လောက်လဲ", "N5 class ဘယ်တော့စမလဲ", "Online ပဲလား", "အချိန်ဇယား သိချင်ပါတယ်"]),
      status: pick(statuses),
      handledBy: pick([pa.id, pa2.id]),
      createdAt: addDays(new Date(), -Math.floor(rand() * 60)),
    });
  }
  await db.insert(s.inquiries).values(inq);

  await db.insert(s.contentPosts).values([
    { title: "N5 new batch announcement", channel: "facebook", status: "posted", plannedDate: iso(addDays(new Date(), -7)), ownerId: ce.id },
    { title: "Hiragana in 60 seconds (video)", channel: "tiktok", status: "draft", plannedDate: iso(addDays(new Date(), 3)), ownerId: ce.id },
    { title: "Student success story", channel: "facebook", status: "idea", ownerId: ce.id },
  ]);

  console.log(`Demo data created. All demo accounts use the password "${DEMO_PASSWORD}".`);
  console.log("  admin@ (admin), aye@ (teacher), page@ (page admin), content@, account@, verify@, report@, student1@  (all @school.test)");
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
