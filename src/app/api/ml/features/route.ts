import { getCurrentUser, hasRole } from "@/lib/auth";
import { extractFeatures, FEATURE_KEYS } from "@/lib/ml/features";

/** CSV export of the feature table, used by ml/train.py to train and compare models. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !hasRole(user, "admin")) return new Response("Forbidden", { status: 403 });
  const feats = await extractFeatures();
  const header = ["student_id", "class", ...FEATURE_KEYS].join(",");
  const lines = feats.map((f) => [f.studentId, JSON.stringify(f.className), ...FEATURE_KEYS.map((k) => f[k].toFixed(4))].join(","));
  return new Response([header, ...lines].join("\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=student_features.csv" },
  });
}
