import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Role } from "@/db/schema";
import { readSession } from "./session";

export type CurrentUser = { id: number; name: string; email: string; roles: Role[] };

/** Reads the session and re-checks the user in the database (roles can change). */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await readSession();
  if (!session) return null;
  const [user] = await db
    .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, active: schema.users.active })
    .from(schema.users)
    .where(eq(schema.users.id, session.userId));
  if (!user || !user.active) return null;
  const roles = await db
    .select({ role: schema.userRoles.role })
    .from(schema.userRoles)
    .where(eq(schema.userRoles.userId, user.id));
  return { id: user.id, name: user.name, email: user.email, roles: roles.map((r) => r.role) };
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** RBAC guard: the user needs at least one of the given roles. */
export async function requireRole(...allowed: Role[]) {
  const user = await requireUser();
  if (!hasRole(user, ...allowed)) redirect("/dashboard?denied=1");
  return user;
}

export function hasRole(user: Pick<CurrentUser, "roles">, ...allowed: Role[]) {
  return user.roles.some((r) => allowed.includes(r));
}

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin / Manager",
  teacher: "Teacher",
  page_admin: "Page Admin",
  content_editor: "Content Editor",
  payment_verifier: "Payment Verifier",
  accountant: "Accountant",
  report_staff: "Report Staff",
  student: "Student",
};
