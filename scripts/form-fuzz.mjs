/**
 * Bad-input test for the LOCAL app (run it after test:roles: it adds extra rows): posts every form on every page with empty, negative,
 * huge and odd values. Any 500 or crash text is a bug.   node scripts/form-fuzz.mjs
 */
import { SignJWT } from "jose";
const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
const key = new TextEncoder().encode("dev-only-secret-change-me-dev-only-secret");
const tok = (id) => new SignJWT({ userId: id, name: "t", roles: [] }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(key);
const firstClass = 1;
const PAGES = {
  1: ["/classes", `/classes/${firstClass}`, `/classes/${firstClass}?tab=attendance`, `/classes/${firstClass}?tab=homework`, `/classes/${firstClass}?tab=lessons`, `/classes/${firstClass}?tab=tests`, "/students", "/payments", "/finance", "/worklog", "/inquiries", "/shifts", "/content", "/staff", "/risk"],
  9: ["/payments", "/finance", "/worklog"], 10: ["/payments", "/worklog"], 12: ["/my"], 6: ["/inquiries"], 8: ["/content", "/worklog"],
};
const SKIP = /Log out|Delete|✕|Remove|Deactivate|Save prediction/;
const BAD = [
  () => "",
  (type) => (type === "number" ? "-5" : type === "date" ? "2026-02-31" : " "),
  (type) => (type === "number" ? "99999999999" : type === "date" ? "abc" : "x".repeat(5000)),
  (type) => (type === "number" ? "1e400" : "<script>alert(1)</script>"),
];
const out = [];
let posts = 0;
for (const [id, pages] of Object.entries(PAGES)) {
  const cookie = "session=" + (await tok(Number(id)));
  for (const p of pages) {
    const h = await (await fetch(BASE + p, { headers: { cookie } })).text();
    for (const m of h.matchAll(/<form[^>]*>([\s\S]*?)<\/form>/g)) {
      const body = m[1];
      const a = body.match(/name="(\$ACTION_ID_[^"]+)"/);
      const btn = [...body.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((b) => b[1]).join("|");
      if (!a || SKIP.test(btn)) continue;
      const hidden = Object.fromEntries([...body.matchAll(/<input[^>]*type="hidden"[^>]*name="([^"$][^"]*)"[^>]*value="([^"]*)"/g)].map((f) => [f[1], f[2]]));
      const fields = [...body.matchAll(/<(input|select|textarea)([^>]*)>/g)]
        .map((f) => ({ name: (f[2].match(/name="([^"]+)"/) ?? [])[1], type: (f[2].match(/type="([^"]+)"/) ?? [, f[1]])[1] }))
        .filter((f) => f.name && !f.name.startsWith("$") && f.type !== "hidden" && f.type !== "password");
      if (!fields.length) continue; // a plain button (Mark paid, Approve...) has nothing to type into
      for (const [bi, bad] of BAD.entries()) {
        const fd = new FormData();
        fd.append(a[1], "");
        for (const [k, v] of Object.entries(hidden)) fd.append(k, v);
        for (const f of fields) fd.append(f.name, bad(f.type));
        const r = await fetch(BASE + p, { method: "POST", body: fd, headers: { cookie }, redirect: "manual" });
        posts++;
        const t = r.status === 200 ? await r.text() : "";
        if (r.status >= 500 || /Application error|Failed query|TypeError/.test(t)) out.push(`user ${id} ${p} [${btn}] bad#${bi} -> ${r.status}`);
      }
    }
  }
}
console.log(`${posts} bad posts sent`);
console.log(out.length ? out.join("\n") : "no crashes");
process.exit(out.length ? 1 : 0);
