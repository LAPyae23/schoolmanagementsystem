import { desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { hasRole, requireRole } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";
import { PageHeader, Badge, statusColor } from "@/components/ui";
import { addInquiry, setInquiryStatus } from "./actions";

const FAQ = [
  ["Fee", "N5 သင်တန်းကြေး 150,000 Ks ပါ။ အရစ်ကျ ၂ ကြိမ် ပေးလို့ရပါတယ်။"],
  ["Schedule", "N5 Evening: Mon/Wed/Fri 7-9 PM, Weekend: Sat/Sun 9-11 AM ပါ။"],
  ["Online", "အတန်းအားလုံး Google Meet / Zoom နဲ့ online သင်ပါတယ်။ Record ပြန်ကြည့်လို့ရပါတယ်။"],
  ["Register", "နာမည်၊ ဖုန်းနံပါတ်၊ သင်ချင်တဲ့ level ပို့ပေးပါ။ KPay နဲ့ ငွေလွှဲပြီး screenshot ပို့ပေးရင် ရပါပြီ။"],
];

export default async function InquiriesPage({ searchParams }: PageProps<"/inquiries">) {
  const user = await requireRole("admin", "page_admin", "report_staff");
  const sp = await searchParams;
  const canEdit = hasRole(user, "admin", "page_admin");
  const rows = await db
    .select({ i: s.inquiries, by: s.users.name })
    .from(s.inquiries)
    .leftJoin(s.users, eq(s.users.id, s.inquiries.handledBy))
    .orderBy(desc(s.inquiries.createdAt));
  const filter = typeof sp.status === "string" ? sp.status : "";
  const list = filter ? rows.filter((r) => r.i.status === filter) : rows;

  return (
    <div>
      <PageHeader title="Inquiries" mm="Facebook / Viber / TikTok / Telegram မေးမြန်းချက်များ">
        {[["", "All"], ["new", "New"], ["contacted", "Contacted"], ["registered", "Registered"], ["lost", "Lost"]].map(([v, l]) => (
          <a key={l} href={v ? `/inquiries?status=${v}` : "/inquiries"} className={filter === v ? "btn btn-sm" : "btn-secondary btn-sm"}>
            {l} ({v ? rows.filter((r) => r.i.status === v).length : rows.length})
          </a>
        ))}
      </PageHeader>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="card overflow-x-auto xl:col-span-2">
          <table className="table">
            <thead><tr><th>When</th><th>Name</th><th>Channel</th><th>Level</th><th>Message</th><th>Status</th></tr></thead>
            <tbody>
              {list.map(({ i, by }) => (
                <tr key={i.id}>
                  <td className="text-xs">{fmtDateTime(i.createdAt)}</td>
                  <td>{i.name}<div className="text-xs text-zinc-500">{i.phone}</div></td>
                  <td><Badge color="blue">{i.channel}</Badge></td>
                  <td>{i.interestedLevel ?? "-"}</td>
                  <td className="max-w-48 text-xs">{i.message}<div className="text-zinc-400">{by && `by ${by}`}</div></td>
                  <td>
                    {canEdit ? (
                      <form action={setInquiryStatus} className="flex gap-1">
                        <input type="hidden" name="id" value={i.id} />
                        <select key={i.status} name="status" defaultValue={i.status} className="input py-1 text-xs">
                          {["new", "contacted", "registered", "lost"].map((x) => <option key={x}>{x}</option>)}
                        </select>
                        <button className="btn-secondary btn-sm">✓</button>
                      </form>
                    ) : <Badge color={statusColor(i.status)}>{i.status}</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="space-y-6">
          {canEdit && (
            <form action={addInquiry} className="card space-y-3">
              <h2 className="h2">Log a new inquiry</h2>
              <input name="name" className="input" placeholder="Name / FB name" required />
              <input name="phone" className="input" placeholder="Phone" />
              <div className="grid grid-cols-2 gap-2">
                <select name="channel" className="input">{["facebook", "viber", "tiktok", "telegram", "other"].map((c) => <option key={c}>{c}</option>)}</select>
                <select name="level" className="input"><option value="">Level?</option>{["N5", "N4", "N3", "N2", "N1"].map((c) => <option key={c}>{c}</option>)}</select>
              </div>
              <textarea name="message" className="input" rows={2} placeholder="What did they ask?" />
              <button className="btn">Save</button>
            </form>
          )}
          <div className="card">
            <h2 className="h2">Reply templates (FAQ)</h2>
            {FAQ.map(([q, a]) => (
              <div key={q} className="mb-3">
                <div className="text-xs font-semibold text-zinc-500">{q}</div>
                <p className="select-all rounded-lg bg-zinc-50 p-2 text-sm">{a}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
