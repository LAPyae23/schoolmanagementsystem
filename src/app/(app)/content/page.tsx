import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireRole } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { PageHeader, Badge } from "@/components/ui";
import type { Channel } from "@/db/schema";

const COLUMNS = ["idea", "draft", "review", "posted"] as const;

async function addPost(formData: FormData) {
  "use server";
  const user = await requireRole("admin", "content_editor");
  await db.insert(s.contentPosts).values({
    title: String(formData.get("title")),
    channel: String(formData.get("channel")) as Channel,
    plannedDate: String(formData.get("plannedDate") ?? "") || null,
    note: String(formData.get("note") ?? "") || null,
    ownerId: user.id,
  });
  revalidatePath("/content");
}

async function movePost(formData: FormData) {
  "use server";
  await requireRole("admin", "content_editor");
  await db.update(s.contentPosts).set({ status: String(formData.get("status")) as "idea" }).where(eq(s.contentPosts.id, Number(formData.get("id"))));
  revalidatePath("/content");
}

export default async function ContentPage() {
  await requireRole("admin", "content_editor");
  const posts = await db.select({ p: s.contentPosts, owner: s.users.name }).from(s.contentPosts).leftJoin(s.users, eq(s.users.id, s.contentPosts.ownerId));
  return (
    <div>
      <PageHeader title="Content board" mm="Editing & Content — post / video အစီအစဉ်" />
      <div className="grid gap-4 lg:grid-cols-4">
        {COLUMNS.map((col, ci) => (
          <div key={col} className="rounded-xl bg-zinc-100 p-3">
            <div className="mb-2 text-sm font-semibold capitalize">{col} ({posts.filter((x) => x.p.status === col).length})</div>
            <div className="space-y-2">
              {posts.filter((x) => x.p.status === col).map(({ p, owner }) => (
                <div key={p.id} className="rounded-lg bg-white p-3 shadow-sm">
                  <div className="text-sm font-medium">{p.title}</div>
                  <div className="mt-1 flex flex-wrap gap-1 text-xs"><Badge color="blue">{p.channel}</Badge>{p.plannedDate && <Badge>{fmtDate(p.plannedDate)}</Badge>}</div>
                  {p.note && <p className="mt-1 text-xs text-zinc-500">{p.note}</p>}
                  <div className="mt-2 flex justify-between text-xs text-zinc-500">
                    <span>{owner}</span>
                    <span className="flex gap-1">
                      {ci > 0 && <form action={movePost}><input type="hidden" name="id" value={p.id} /><button name="status" value={COLUMNS[ci - 1]} className="btn-secondary btn-sm">←</button></form>}
                      {ci < COLUMNS.length - 1 && <form action={movePost}><input type="hidden" name="id" value={p.id} /><button name="status" value={COLUMNS[ci + 1]} className="btn-secondary btn-sm">→</button></form>}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <form action={addPost} className="card mt-6 grid gap-2 sm:grid-cols-5">
        <input name="title" className="input sm:col-span-2" placeholder="Post / video idea" required />
        <select name="channel" className="input">{["facebook", "tiktok", "viber", "telegram"].map((c) => <option key={c}>{c}</option>)}</select>
        <input name="plannedDate" type="date" className="input" />
        <button className="btn">Add idea</button>
        <input name="note" className="input sm:col-span-5" placeholder="Note (optional)" />
      </form>
    </div>
  );
}
