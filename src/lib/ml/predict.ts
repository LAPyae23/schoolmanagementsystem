import "server-only";
import model from "./model.json";
import { FEATURE_KEYS, type FeatureKey, type StudentFeatures } from "./features";

export type RiskLevel = "low" | "medium" | "high";

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  attendanceRate: "Low attendance",
  lateRate: "Often late to class",
  recentAbsences: "Absent in recent classes",
  homeworkRate: "Missing homework",
  lateSubmissionRate: "Late homework",
  avgHomeworkScore: "Low homework scores",
  avgTestScore: "Low test scores",
  scoreTrend: "Test scores going down",
  paymentRatio: "Fee not fully paid",
};

type ModelFeature = { mean: number; std: number; weight: number };
const features = model.features as Record<FeatureKey, ModelFeature>;

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

/** Logistic regression: P(at risk) = sigmoid(b + Σ w·(x-μ)/σ). Also returns the main reasons. */
export function predictRisk(f: StudentFeatures) {
  let z = model.bias;
  const contributions: { key: FeatureKey; value: number }[] = [];
  for (const key of FEATURE_KEYS) {
    const m = features[key];
    const c = (m.weight * (f[key] - m.mean)) / m.std;
    z += c;
    contributions.push({ key, value: c });
  }
  const score = sigmoid(z);
  const level: RiskLevel = score >= model.thresholds.high ? "high" : score >= model.thresholds.medium ? "medium" : "low";
  const reasons = contributions
    .filter((c) => c.value > 0.15)
    .sort((a, b) => b.value - a.value)
    .slice(0, 3)
    .map((c) => FEATURE_LABELS[c.key]);
  return { score, level, reasons, modelVersion: model.version };
}

/* ---------------- K-Means clustering ---------------- */

export const CLUSTER_KEYS: FeatureKey[] = ["attendanceRate", "homeworkRate", "avgTestScore"];

function dist2(a: number[], b: number[]) {
  return a.reduce((acc, v, i) => acc + (v - b[i]) ** 2, 0);
}

/** K-Means with deterministic k-means++ style init. Returns cluster index per row and centroids. */
export function kMeans(rows: number[][], k = 3, iterations = 50) {
  if (rows.length === 0) return { labels: [] as number[], centroids: [] as number[][] };
  k = Math.min(k, rows.length);
  // init: first = row closest to the mean, then farthest-point
  const centroids: number[][] = [];
  const meanRow = rows[0].map((_, j) => rows.reduce((a, r) => a + r[j], 0) / rows.length);
  centroids.push([...rows.reduce((best, r) => (dist2(r, meanRow) < dist2(best, meanRow) ? r : best))]);
  while (centroids.length < k) {
    let far = rows[0];
    let farD = -1;
    for (const r of rows) {
      const d = Math.min(...centroids.map((c) => dist2(r, c)));
      if (d > farD) {
        farD = d;
        far = r;
      }
    }
    centroids.push([...far]);
  }
  let labels = new Array(rows.length).fill(0);
  for (let it = 0; it < iterations; it++) {
    const next = rows.map((r) => {
      let best = 0;
      for (let c = 1; c < k; c++) if (dist2(r, centroids[c]) < dist2(r, centroids[best])) best = c;
      return best;
    });
    const changed = next.some((l, i) => l !== labels[i]);
    labels = next;
    for (let c = 0; c < k; c++) {
      const members = rows.filter((_, i) => labels[i] === c);
      if (members.length) centroids[c] = centroids[c].map((_, j) => members.reduce((a, m) => a + m[j], 0) / members.length);
    }
    if (!changed && it > 0) break;
  }
  // order clusters from strongest (0) to weakest so ids are stable and meaningful
  const order = centroids.map((c, i) => ({ i, m: c.reduce((a, b) => a + b, 0) })).sort((a, b) => b.m - a.m).map((x) => x.i);
  const remap = new Map(order.map((old, idx) => [old, idx]));
  return { labels: labels.map((l) => remap.get(l)!), centroids: order.map((i) => centroids[i]) };
}

export const CLUSTER_NAMES = [
  "Consistent & strong",
  "Attends but needs practice",
  "Irregular — needs follow-up",
];

/** Silhouette score (−1..1) to check how well separated the clusters are. */
export function silhouette(rows: number[][], labels: number[]) {
  if (rows.length < 3) return 0;
  const ks = [...new Set(labels)];
  if (ks.length < 2) return 0;
  const scores = rows.map((r, i) => {
    const own = rows.filter((_, j) => j !== i && labels[j] === labels[i]);
    const a = own.length ? own.reduce((acc, o) => acc + Math.sqrt(dist2(r, o)), 0) / own.length : 0;
    const b = Math.min(
      ...ks
        .filter((k) => k !== labels[i])
        .map((k) => {
          const other = rows.filter((_, j) => labels[j] === k);
          return other.reduce((acc, o) => acc + Math.sqrt(dist2(r, o)), 0) / other.length;
        }),
    );
    return Math.max(a, b) === 0 ? 0 : (b - a) / Math.max(a, b);
  });
  return scores.reduce((x, y) => x + y, 0) / scores.length;
}
