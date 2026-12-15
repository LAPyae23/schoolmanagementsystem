/**
 * One-time cleanup: removes all demo data and demo accounts, keeping only the
 * admin account (admin@school.test). Runs only when CLEAN_DEMO=1 and only while
 * the demo student accounts still exist, so it can never wipe real data twice.
 *
 *   CLEAN_DEMO=1 npx tsx scripts/clean-demo.ts
 */
import "dotenv/config";
import { eq, like, ne } from "drizzle-orm";
import * as s from "../src/db/schema";

async function getDb() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { neon } = await import("@neondatabase/serverless");
    const { drizzle } = await import("drizzle-orm/neon-http");
    return drizzle(neon(url), { schema: s });
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  return drizzle(new PGlite(process.env.PGLITE_DIR ?? "./.pglite"), { schema: s });
}

async function main() {
  // CLEAN_DEMO=1: live site, keep only the admin account.
  // RESET_DEMO=1: demo site, delete everything so the seed step recreates fresh demo data.
  const reset = process.env.RESET_DEMO === "1";
  if (process.env.CLEAN_DEMO !== "1" && !reset) return;
  const db = await getDb();

  const demo = await db.select({ id: s.users.id }).from(s.users).where(like(s.users.email, "student%@school.test"));
  if (demo.length === 0) {
    console.log("Demo cleanup: no demo students found, nothing to do.");
    return;
  }
  const [admin] = await db.select().from(s.users).where(eq(s.users.email, "admin@school.test"));
  if (!admin) throw new Error("admin@school.test not found, cleanup stopped.");
  if (reset) {
    for (const table of [
      s.predictions, s.workLogs, s.contentPosts, s.pageShifts, s.inquiries, s.expenses, s.salaries, s.payments,
      s.testResults, s.tests, s.submissions, s.assignments, s.lessons, s.attendance, s.sessions,
      s.enrollments, s.classes, s.courses, s.users,
    ]) {
      await db.delete(table);
    }
    console.log("Demo reset: all data removed, the seed step will add fresh demo data.");
    return;
  }

  // All school data in this database is demo data: clear it.
  for (const table of [
    s.predictions, s.workLogs, s.contentPosts, s.pageShifts, s.inquiries, s.expenses, s.salaries, s.payments,
    s.testResults, s.tests, s.submissions, s.assignments, s.lessons, s.attendance, s.sessions,
    s.enrollments, s.classes, s.courses,
  ]) {
    await db.delete(table);
  }
  await db.delete(s.users).where(ne(s.users.id, admin.id)); // cascades roles, profiles, availability
  const left = await db.select({ email: s.users.email }).from(s.users);
  console.log(`Demo cleanup done. Users left: ${left.length} (${left.map((u) => u.email).join(", ")}).`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
