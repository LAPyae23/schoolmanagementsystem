"use server";

import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { createSession, deleteSession } from "@/lib/session";

export type LoginState = { error?: string } | undefined;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Email နဲ့ password ထည့်ပါ။" };

  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) {
    return { error: "Email သို့မဟုတ် password မှားနေပါတယ်။" };
  }
  const roles = await db
    .select({ role: schema.userRoles.role })
    .from(schema.userRoles)
    .where(eq(schema.userRoles.userId, user.id));

  await createSession({ userId: user.id, name: user.name, roles: roles.map((r) => r.role) });
  redirect("/dashboard");
}

export async function logout() {
  await deleteSession();
  redirect("/login");
}
