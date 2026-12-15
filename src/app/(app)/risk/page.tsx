import { revalidatePath } from "next/cache";
import { desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { hasRole, requireRole } from "@/lib/auth";
import { fmtDateTime, pct } from "@/lib/format";
import { PageHeader, Badge, Stat, statusColor } from "@/components/ui";
import { extractFeatures } from "@/lib/ml/features";
import { CLUSTER_KEYS, CLUSTER_NAMES, kMeans, predictRisk, silhouette } from "@/lib/ml/predict";

async function scopedFeatures(userId: number, seeAll: boolean) {
  if (seeAll) return extractFeatures();
  const mine = await db.select({ id: s.classes.id }).from(s.classes).where(eq(s.classes.teacherId, userId));
  return mine.length ? extractFeatures(mine.map((c) => c.id)) : [];
}

async function saveSnapshot() {
  "use server";
  await requireRole("admin");
  const feats = await extractFeatures();
  const { labels } = kMeans(feats.map((f) => CLUSTER_KEYS.map((k) => f[k])), 3);
  const rows = feats.map((f, i) => {
    const r = predictRisk(f);
    return { studentId: f.studentId, riskScore: r.score, riskLevel: r.level, clusterId: labels[i], features: JSON.stringify(f), modelVersion: r.modelVersion };
  });
  if (rows.length) await db.insert(s.predictions).values(rows);
  revalidatePath("/risk");
}

export default async function RiskPage() {
  const user = await requireRole("admin", "teacher", "report_staff");
  const seeAll = hasRole(user, "admin", "report_staff");
  const feats = await scopedFeatures(user.id, seeAll);
  const results = feats.map((f) => ({ f, r: predictRisk(f) }));
  const matrix = feats.map((f) => CLUSTER_KEYS.map((k) => f[k]));
  const { labels, centroids } = kMeans(matrix, 3);
  const sil = silhouette(matrix, labels);
  results.sort((a, b) => b.r.score - a.r.score);
  const [last] = await db.select({ at: s.predictions.predictedAt }).from(s.predictions).orderBy(desc(s.predictions.predictedAt)).limit(1);

  const count = (lv: string) => results.filter((x) => x.r.level === lv).length;
  return (
    <div>
      <PageHeader title="Student Risk Prediction" mm="AI: စာမေးပွဲကျ / ကျောင်းထွက်နိုင်ခြေ ကြိုတင်ခန့်မှန်းချက်">
        {hasRole(user, "admin") && <form action={saveSnapshot}><button className="btn">Save prediction snapshot</button></form>}
        {hasRole(user, "admin") && <a className="btn-secondary" href="/api/ml/features">Export features (CSV)</a>}
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="High risk" value={count("high")} tone="bad" />
        <Stat label="Medium risk" value={count("medium")} tone="warn" />
        <Stat label="Low risk" value={count("low")} tone="good" />
        <Stat label="K-Means silhouette" value={sil.toFixed(2)} hint={`k = 3 · ${last ? `last snapshot ${fmtDateTime(last.at)}` : "no snapshot yet"}`} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {centroids.map((c, i) => (
          <div key={i} className="card">
            <div className="text-xs font-semibold uppercase text-zinc-500">Cluster {i + 1}</div>
            <div className="font-medium">{CLUSTER_NAMES[i] ?? `Group ${i + 1}`}</div>
            <div className="mt-1 text-xs text-zinc-500">
              {labels.filter((l) => l === i).length} students · attendance {pct(c[0])} · homework {pct(c[1])} · tests {pct(c[2])}
            </div>
          </div>
        ))}
      </div>

      <div className="card mt-6 overflow-x-auto">
        <table className="table">
          <thead>
            <tr><th>Student</th><th>Risk</th><th>Attend.</th><th>Recent abs.</th><th>Homework</th><th>Test avg</th><th>Trend</th><th>Fee paid</th><th>Group</th><th>Main reasons</th></tr>
          </thead>
          <tbody>
            {results.map(({ f, r }) => (
              <tr key={`${f.studentId}-${f.className}`}>
                <td className="font-medium">{f.name}<div className="text-xs font-normal text-zinc-500">{f.className}</div></td>
                <td><Badge color={statusColor(r.level)}>{r.level} · {Math.round(r.score * 100)}%</Badge></td>
                <td>{pct(f.attendanceRate)}</td>
                <td>{f.recentAbsences}</td>
                <td>{pct(f.homeworkRate)}</td>
                <td>{pct(f.avgTestScore)}</td>
                <td className={f.scoreTrend < 0 ? "text-red-600" : "text-emerald-700"}>{f.scoreTrend >= 0 ? "+" : ""}{Math.round(f.scoreTrend * 100)}</td>
                <td>{pct(f.paymentRatio)}</td>
                <td className="text-xs">{CLUSTER_NAMES[labels[feats.indexOf(f)]]}</td>
                <td className="text-xs text-zinc-600">{r.reasons.join(", ") || "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-zinc-500">
        Model: logistic regression ({results[0]?.r.modelVersion ?? "-"}) on 9 features from roll call, homework, tests and payments. Compare Random Forest / XGBoost offline with <code>ml/train.py</code> and replace <code>src/lib/ml/model.json</code> with the trained weights.
      </p>
    </div>
  );
}
