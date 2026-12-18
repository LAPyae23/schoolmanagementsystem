import { ne } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireRole, ROLE_LABELS } from "@/lib/auth";
import { mmk } from "@/lib/format";
import { PageHeader, Badge } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import { createStaff, resetPassword, updateStaff } from "../people-actions";
import type { Role } from "@/db/schema";

const STAFF_ROLES: Role[] = ["admin", "teacher", "page_admin", "content_editor", "payment_verifier", "accountant", "report_staff"];
const LEVELS = ["N5", "N4", "N3", "N2", "N1"];
const CHANNELS = ["facebook", "viber", "tiktok", "telegram"];
const SHIFTS = [["morning", "မနက် 8-12"], ["afternoon", "နေ့လယ် 12-5"], ["evening", "ည 5-9"]] as const;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function ProfileFields({ p, roles, shifts, days }: { p?: typeof s.staffProfiles.$inferSelect; roles?: Role[]; shifts?: string[]; days?: number[] }) {
  const lv = p?.teachableLevels.split(",") ?? [];
  const ch = p?.pageChannels.split(",") ?? [];
  return (
    <>
      <div>
        <div className="label">Role (one per person)</div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {STAFF_ROLES.map((r) => (
            <label key={r} className="flex items-center gap-1 text-sm"><input type="radio" name="role" value={r} required defaultChecked={roles?.[0] === r} className="accent-brand-600" />{ROLE_LABELS[r]}</label>
          ))}
        </div>
        <p className="mt-1 text-xs text-zinc-500">Fill only the parts below that match the role: levels for teachers, channels for page admins.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <div className="label">Teachable levels</div>
          <div className="flex gap-3">{LEVELS.map((l) => <label key={l} className="flex items-center gap-1 text-sm"><input type="checkbox" name="levels" value={l} defaultChecked={lv.includes(l)} />{l}</label>)}</div>
        </div>
        <div><div className="label">Max students</div><input name="maxStudents" type="number" min={0} max={1000} defaultValue={p?.maxStudents ?? 0} className="input" /></div>
      </div>
      <div className="flex gap-4 text-sm">
        <label className="flex items-center gap-1"><input type="checkbox" name="canPlanLecture" defaultChecked={p?.canPlanLecture} />Can plan lectures</label>
        <label className="flex items-center gap-1"><input type="checkbox" name="canPlanExam" defaultChecked={p?.canPlanExam} />Can plan exams</label>
      </div>
      <div>
        <div className="label">Page channels</div>
        <div className="flex gap-3">{CHANNELS.map((c) => <label key={c} className="flex items-center gap-1 text-sm capitalize"><input type="checkbox" name="channels" value={c} defaultChecked={ch.includes(c)} />{c}</label>)}</div>
      </div>
      <div>
        <div className="label">Free time (အားတဲ့အချိန်)</div>
        <div className="flex flex-wrap gap-3">{SHIFTS.map(([v, l]) => <label key={v} className="flex items-center gap-1 text-sm"><input type="checkbox" name="shifts" value={v} defaultChecked={shifts?.includes(v)} />{l}</label>)}</div>
        <div className="mt-1 flex flex-wrap gap-3">{DAYS.map((d, i) => <label key={d} className="flex items-center gap-1 text-xs"><input type="checkbox" name="days" value={i} defaultChecked={days ? days.includes(i) : true} />{d}</label>)}</div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><div className="label">Hourly rate (Ks)</div><input name="hourlyRate" type="number" min={0} defaultValue={p?.hourlyRate ?? 0} className="input" /></div>
        <div><div className="label">Monthly base salary (Ks)</div><input name="monthlyBase" type="number" min={0} defaultValue={p?.monthlyBase ?? 0} className="input" /></div>
      </div>
    </>
  );
}

export default async function StaffPage() {
  await requireRole("admin");
  const roles = await db.select().from(s.userRoles).where(ne(s.userRoles.role, "student"));
  const ids = [...new Set(roles.map((r) => r.userId))];
  const users = (await db.select().from(s.users)).filter((u) => ids.includes(u.id));
  const profiles = await db.select().from(s.staffProfiles);
  const avail = await db.select().from(s.staffAvailability);

  return (
    <div>
      <PageHeader title="Staff & Roles" mm="ဝန်ထမ်းများနှင့် တာဝန်များ (RBAC)" />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-3 xl:col-span-2">
          {users.map((u) => {
            const ur = roles.filter((r) => r.userId === u.id).map((r) => r.role);
            const p = profiles.find((x) => x.userId === u.id);
            const av = avail.filter((a) => a.userId === u.id);
            const shifts = [...new Set(av.map((a) => a.shift))];
            const days = [...new Set(av.map((a) => a.dayOfWeek))];
            return (
              <details key={u.id} className="card">
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                  <span><span className="font-medium">{u.name}</span> <span className="text-xs text-zinc-500">{u.email}</span> {!u.active && <Badge color="red">inactive</Badge>}</span>
                  <span className="flex flex-wrap gap-1">{ur.map((r) => <Badge key={r} color="blue">{ROLE_LABELS[r]}</Badge>)}</span>
                </summary>
                <div className="mt-2 text-xs text-zinc-500">
                  Levels: {p?.teachableLevels || "-"} · Max students: {p?.maxStudents ?? 0} · Channels: {p?.pageChannels || "-"} · Shifts: {shifts.join(", ") || "-"} · Rate: {mmk(p?.hourlyRate ?? 0)}/h + {mmk(p?.monthlyBase ?? 0)}
                </div>
                <form action={updateStaff} className="mt-4 space-y-3 border-t border-zinc-100 pt-4">
                  <input type="hidden" name="userId" value={u.id} />
                  <ProfileFields p={p} roles={ur} shifts={shifts} days={days} />
                  <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="active" defaultChecked={u.active} />Account active</label>
                  <button className="btn">Save changes</button>
                </form>
                <form action={resetPassword} className="mt-3 flex gap-2">
                  <input type="hidden" name="userId" value={u.id} />
                  <input name="password" type="password" className="input" placeholder="New password (8-72)" minLength={8} maxLength={72} required autoComplete="new-password" />
                  <button className="btn-secondary shrink-0">Reset password</button>
                </form>
              </details>
            );
          })}
        </div>
        <ActionForm action={createStaff} className="card h-fit space-y-3" submit="Create staff account">
          <h2 className="h2">Add team member</h2>
          <input name="name" className="input" placeholder="Name" required />
          <input name="email" type="email" className="input" placeholder="Email (login)" required />
          <div className="grid grid-cols-2 gap-2">
            <input name="password" type="password" className="input" placeholder="Password (8-72)" required minLength={8} maxLength={72} autoComplete="new-password" />
            <input name="phone" className="input" placeholder="Phone / Viber" />
          </div>
          <ProfileFields />
        </ActionForm>
      </div>
    </div>
  );
}
