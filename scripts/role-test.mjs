/**
 * Role regression test (fresh seed data needed).
 *   node scripts/role-test.mjs                       local dev server: signs dev session cookies
 *   BASE=https://<demo-site> LOGIN=password123 node scripts/role-test.mjs
 *                                                    a deployed DEMO site: logs in with the seed accounts
 * It writes test rows (RT-...), so never point it at the live school site.
 */
import { SignJWT } from "jose";

const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
const key = new TextEncoder().encode("dev-only-secret-change-me-dev-only-secret");
const LOGIN = process.env.LOGIN;
const U = LOGIN
  ? Object.fromEntries(Object.entries({ admin: "admin", aye: "aye", hnin: "hnin", myo: "myo", thida: "thida", page: "page", page2: "page2", content: "content", acc: "account", pv: "verify", rs: "report", stu: "student1" }).map(([k, v]) => [k, `${v}@school.test`]))
  : { admin: 1, aye: 2, hnin: 3, myo: 4, thida: 5, page: 6, page2: 7, content: 8, acc: 9, pv: 10, rs: 11, stu: 12 };

/** Log in through the real login form and keep the session cookie. */
async function login(email) {
  const h = await (await fetchRetry(BASE + "/login")).text();
  const f = h.match(/<form[^>]*>([\s\S]*?)<\/form>/)[1];
  const fd = new FormData();
  for (const m of f.matchAll(/<input type="hidden" name="([^"]+)"(?: value="([^"]*)")?/g)) fd.append(m[1], (m[2] ?? "").replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
  fd.append("email", email);
  fd.append("password", LOGIN);
  const r = await fetchRetry(BASE + "/login", { method: "POST", body: fd, redirect: "manual" });
  const c = (r.headers.get("set-cookie") ?? "").match(/session=([^;]+)/);
  if (!c) throw new Error(`login failed for ${email} (status ${r.status})`);
  return c[1];
}
const tokens = {};
const tok = async (id) =>
  (tokens[id] ??= LOGIN ? await login(id) : await new SignJWT({ userId: id, name: "t", roles: [] }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(key));
/** fetch, retried when the connection could not even be opened (nothing was sent, so a retry is safe). */
async function fetchRetry(url, init) {
  for (let i = 0; ; i++) {
    try {
      return await fetch(url, init);
    } catch (e) {
      const why = String(e.cause?.code ?? e.cause?.message ?? "");
      if (i >= 4 || !/CONNECT_TIMEOUT|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|before secure TLS/.test(why)) throw e;
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
}
const req = async (id, path, init = {}) =>
  fetchRetry(BASE + path, { ...init, redirect: "manual", headers: { ...(init.headers ?? {}), ...(id ? { cookie: "session=" + (await tok(id)) } : {}) } });
const html = async (id, path) => (await req(id, path)).text();
const text = (h) => h.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

function forms(h) {
  const out = [];
  for (const m of h.matchAll(/<form[^>]*>([\s\S]*?)<\/form>/g)) {
    const body = m[1];
    const a = body.match(/name="(\$ACTION_ID_[^"]+)"/);
    if (!a) continue;
    const fields = {};
    for (const f of body.matchAll(/<input[^>]*type="hidden"[^>]*name="([^"$][^"]*)"[^>]*value="([^"]*)"/g)) fields[f[1]] = f[2];
    const btn = [...body.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((b) => b[1]).join("|");
    out.push({ action: a[1], fields, btn, body });
  }
  return out;
}
const form = async (id, path, pick) => {
  const f = forms(await html(id, path)).find(pick);
  if (!f) throw new Error(`form not found on ${path}`);
  return f;
};
const post = async (id, path, f, data = {}) => {
  const fd = new FormData();
  fd.append(f.action, "");
  for (const [k, v] of Object.entries({ ...f.fields, ...data })) fd.append(k, String(v));
  const r = await req(id, path, { method: "POST", body: fd });
  return { status: r.status, loc: decodeURIComponent(r.headers.get("location") ?? "") };
};

const firstClass = async (who) => Number((await html(U[who], "/classes")).match(/href="\/classes\/(\d+)"/)[1]);
const C1 = await firstClass("aye"); // Sensei Aye Aye's class (N5)
const C2 = await firstClass("myo"); // Sensei Myo Min's class (N4)

let pass = 0, fail = 0;
const check = (name, ok, extra = "") => {
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`);
};
const section = (t) => console.log(`\n== ${t} ==`);
const today = new Date().toISOString().slice(0, 10);
const month = today.slice(0, 7);

/* ---------------- 1. who can open what ---------------- */
section("1. Page access per role");
const ROUTES = ["/dashboard", "/my", "/classes", "/students", "/risk", "/payments", "/finance", "/worklog", "/reports", "/inquiries", "/shifts", "/content", "/staff"];
const ALLOW = {
  admin: ["/dashboard", "/classes", "/students", "/risk", "/payments", "/finance", "/worklog", "/reports", "/inquiries", "/shifts", "/content", "/staff"],
  aye: ["/dashboard", "/classes", "/students", "/risk"],
  page: ["/dashboard", "/inquiries", "/shifts"],
  content: ["/dashboard", "/worklog", "/content"],
  acc: ["/dashboard", "/students", "/payments", "/finance", "/worklog", "/reports"],
  pv: ["/dashboard", "/students", "/payments", "/worklog"],
  rs: ["/dashboard", "/classes", "/risk", "/worklog", "/reports", "/inquiries"],
  stu: ["/my"],
};
for (const [who, allowed] of Object.entries(ALLOW)) {
  const wrong = [];
  for (const r of ROUTES) {
    const ok = (await req(U[who], r)).status === 200;
    if (ok !== allowed.includes(r)) wrong.push(`${r}:${ok ? "open" : "blocked"}`);
  }
  check(`${who} opens only its own pages`, wrong.length === 0, wrong.join(" "));
}
check("not logged in -> login page", (await req(null, "/dashboard")).headers.get("location")?.includes("/login"));
check("ML CSV only for admin", (await req(U.admin, "/api/ml/features")).status === 200 && (await req(U.aye, "/api/ml/features")).status === 403);

/* ---------------- 2. one role each ---------------- */
section("2. One role per person");
const staffPage = text(await html(U.admin, "/staff"));
for (const [name, label] of [["Sensei Aye Aye", "Teacher"], ["Su Su (Page)", "Page Admin"], ["Zaw Zaw (Accountant)", "Accountant"], ["May Thu (Payment check)", "Payment Verifier"]]) {
  const dash = text(await html(U[{ "Sensei Aye Aye": "aye", "Su Su (Page)": "page", "Zaw Zaw (Accountant)": "acc", "May Thu (Payment check)": "pv" }[name]], "/dashboard"));
  check(`${name} shows one role (${label})`, dash.includes(name) && staffPage.includes(name));
}

/* ---------------- 3. payment: accountant records, verifier verifies ---------------- */
section("3. Payment flow (accountant -> payment verifier -> student)");
const payForm = await form(U.acc, "/payments", (f) => f.btn.includes("Save (status"));
const stuOption = (await html(U.acc, "/payments")).match(/name="studentId"[\s\S]*?<option value="(\d+)"[^>]*>([^<]+)</);
const stuId = Number(stuOption[1]);
let r = await post(U.acc, "/payments", payForm, { studentId: stuId, amount: 12345, method: "KPay", reference: "RT-PAY-1", paidAt: today });
check("accountant records payment", text(await html(U.acc, "/payments")).includes("RT-PAY-1"));
check("accountant sees no Verify button", !(await html(U.acc, "/payments?status=pending")).includes(">Verify<"));
const pendingRow = (await html(U.pv, "/payments?status=pending")).split("RT-PAY-1")[1] ?? "";
const vForm = forms("<form" + pendingRow.split("<form").slice(1).join("<form")).find((f) => f.btn.includes("Verify"));
r = await post(U.acc, "/payments", vForm, { decision: "verified" });
check("accountant blocked from verifying (server)", r.status === 303);
r = await post(U.pv, "/payments", vForm, { decision: "verified" });
const verifiedPage = text(await html(U.pv, "/payments?status=verified"));
check("payment verifier verifies it", verifiedPage.includes("RT-PAY-1"));
r = await post(U.acc, "/payments", payForm, { studentId: stuId, amount: -100, method: "KPay", reference: "RT-NEG", paidAt: today });
check("negative payment refused", !text(await html(U.admin, "/payments")).includes("RT-NEG"));

/* ---------------- 4. homework: teacher -> student -> teacher ---------------- */
section("4. Homework flow (teacher -> student -> teacher)");
const HW = "RT-HW-" + Date.now(); // unique per run, so the test can run again on the same data
const hwForm = await form(U.aye, `/classes/${C1}?tab=homework`, (f) => f.btn.includes("Post homework"));
await post(U.aye, `/classes/${C1}`, hwForm, { title: HW, description: "test", deadline: `${today}T23:59`, maxScore: 50 });
check("teacher posts homework", text(await html(U.aye, `/classes/${C1}?tab=homework`)).includes(HW));
const hwOther = await post(U.myo, `/classes/${C1}`, hwForm, { title: HW + "-OTHER", deadline: `${today}T23:59` });
check("other teacher cannot post to this class", !text(await html(U.admin, `/classes/${C1}?tab=homework`)).includes(HW + "-OTHER"), `status ${hwOther.status}`);
const myPage = await html(U.stu, "/my");
const inClass1 = text(myPage).includes(HW);
check("student of class 1 sees the homework", inClass1);
const subForm = forms(myPage.split(HW)[1] ?? "").find((f) => f.btn.includes("Submit"));
await post(U.stu, "/my", subForm, { answer: "RT-ANSWER" });
check("student submits", text(await html(U.stu, "/my")).includes("Waiting for grade"));
const gradeArea = (await html(U.aye, `/classes/${C1}?tab=homework`)).split(HW)[1] ?? "";
const gForm = forms(gradeArea).find((f) => f.fields.submissionId);
r = await post(U.aye, `/classes/${C1}`, gForm, { score: 70, feedback: "RT-OVER" });
check("score above max (70/50) refused", !text(await html(U.aye, `/classes/${C1}?tab=homework`)).includes("RT-OVER"));
r = await post(U.myo, `/classes/${C1}`, gForm, { score: 1, feedback: "RT-IDOR" });
r = await post(U.myo, `/classes/${C2}`, gForm, { classId: C2, score: 1, feedback: "RT-IDOR" });
check("other teacher cannot grade it", !(await html(U.admin, `/classes/${C1}?tab=homework`)).includes("RT-IDOR"));
await post(U.aye, `/classes/${C1}`, gForm, { score: 45, feedback: "RT-GOOD" });
const myAfter = text(await html(U.stu, "/my"));
check("student sees 45/50 and feedback", /45 ?\/ ?50/.test(myAfter) && myAfter.includes("RT-GOOD"));
await post(U.stu, "/my", subForm, { answer: "RT-CHANGED" });
const myFinal = text(await html(U.stu, "/my"));
check("graded homework cannot be resubmitted", /45 ?\/ ?50/.test(myFinal) && !myFinal.includes("RT-CHANGED"));

/* ---------------- 5. roll call -> teaching hours -> salary ---------------- */
section("5. Roll call and teacher salary");
const rcForm = await form(U.aye, `/classes/${C1}?tab=attendance`, (f) => f.btn.includes("Save roll call"));
const studentIds = [...(await html(U.aye, `/classes/${C1}?tab=attendance`)).matchAll(/name="st_(\d+)"/g)].map((m) => m[1]);
const marks = Object.fromEntries([...new Set(studentIds)].map((id, i) => [`st_${id}`, i === 0 ? "absent" : "present"]));
r = await post(U.aye, `/classes/${C1}`, rcForm, { date: today, topic: "RT-LESSON", hours: 2, ...marks, st_999999: "present" });
check("teacher saves roll call", r.loc.includes("saved="));
check("report staff cannot save roll call", (await post(U.rs, `/classes/${C1}`, rcForm, { date: today, hours: 2, ...marks })).status === 303);

/* ---------------- 6. work hours -> admin approve ---------------- */
section("6. Work hours (office staff -> admin)");
const wForm = await form(U.pv, "/worklog", (f) => f.btn.includes("Save"));
const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
check("future date refused", (await post(U.pv, "/worklog", wForm, { date: tomorrow, shift: "morning" })).loc.includes("error"));
check("13 hours refused", (await post(U.pv, "/worklog", wForm, { date: today, hours: 13 })).loc.includes("error"));
check("no shift and no hours refused", (await post(U.pv, "/worklog", wForm, { date: today })).loc.includes("error"));
// use a day in the last two weeks that has no evening shift yet, so the test can run again
const RUN = "RT-LOG-" + Date.now();
let logDay = null;
for (let d = 0; d < 14 && !logDay; d++) {
  const day = new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
  if ((await post(U.pv, "/worklog", wForm, { date: day, shift: "evening", note: RUN })).loc.includes("saved")) logDay = day;
}
check("verifier logs an evening shift", !!logDay, logDay ?? "");
check("same shift again refused", (await post(U.pv, "/worklog", wForm, { date: logDay, shift: "evening" })).loc.includes("error"));
check("teacher cannot log hours", (await post(U.aye, "/worklog", wForm, { date: today, shift: "morning" })).status === 303);
const adminLog = await html(U.admin, "/worklog");
const apForm = forms(adminLog.split(RUN)[1] ?? "").find((f) => f.btn.includes("Approve"));
check("accountant cannot approve", (await post(U.acc, "/worklog", apForm, { decision: "approved" })).status === 303);
await post(U.admin, "/worklog", apForm, { decision: "approved" });
await post(U.admin, "/worklog", apForm, { decision: "rejected" });
const logRow = text(await html(U.pv, `/worklog?month=${logDay.slice(0, 7)}`)).split(RUN)[1]?.slice(0, 30) ?? "";
check("admin approves, and it cannot be flipped later", logRow.includes("approved"), logRow);

/* ---------------- 7. salaries ---------------- */
section("7. Salaries");
const calc = await form(U.acc, "/finance", (f) => f.btn.includes("Calculate salaries"));
check("report staff cannot calculate", (await post(U.rs, "/finance", calc)).status === 303);
await post(U.acc, "/finance", calc);
const fin = text(await html(U.acc, "/finance"));
const row = (name) => fin.split(name)[1]?.slice(0, 80) ?? "";
check("teacher paid from teaching hours", /teaching/.test(row("Sensei Aye Aye")), row("Sensei Aye Aye"));
check("page admin paid from page shifts", /page shifts/.test(row("Su Su (Page)")), row("Su Su (Page)"));
check("verifier paid from work log", /work log/.test(row("May Thu (Payment check)")), row("May Thu (Payment check)"));
check("admin gets no salary row", !fin.includes("Admin Manager") || !row("Admin").includes("Ks"));
const amt = (s) => Number((s.match(/([\d,]+) Ks/) ?? ["", "0"])[1].replace(/,/g, ""));
const hours = (s) => Number((s.match(/([\d.]+) h/) ?? ["", "0"])[1]);
const pvRow = row("May Thu (Payment check)");
check("verifier: hours x 3,000 = amount", hours(pvRow) * 3000 === amt(pvRow), `${hours(pvRow)} h -> ${amt(pvRow)}`);
const expForm = await form(U.acc, "/finance", (f) => f.btn.includes("Add expense"));
await post(U.acc, "/finance", expForm, { category: "Other", amount: -5, note: "RT-NEGEXP", date: today });
check("negative expense refused", !text(await html(U.acc, "/finance")).includes("RT-NEGEXP"));
await post(U.acc, "/finance", expForm, { category: "Printing", amount: 7000, note: "RT-EXP", date: today });
check("expense added", text(await html(U.acc, "/finance")).includes("RT-EXP"));

/* ---------------- 8. page admin ---------------- */
section("8. Page admin");
const inqAdd = await form(U.page, "/inquiries", (f) => f.body.includes('name="name"'));
await post(U.page, "/inquiries", inqAdd, { name: "RT-LEAD", phone: "0900", channel: "telegram", level: "N5", message: "price?" });
const inqHtml = await html(U.page, "/inquiries");
check("page admin adds inquiry", text(inqHtml).includes("RT-LEAD"));
const stForm = forms(inqHtml.split("RT-LEAD")[1] ?? "").find((f) => f.body.includes('name="status"'));
await post(U.page, "/inquiries", stForm, { status: "registered" });
check("status -> registered", (await html(U.page, "/inquiries?status=registered")).includes("RT-LEAD"));
check("bad status does not crash", (await post(U.page, "/inquiries", stForm, { status: "hacked" })).status !== 500);
check("report staff cannot change status", (await post(U.rs, "/inquiries", stForm, { status: "lost" })).status === 303);
const allCount = async () => Number((text(await html(U.page, "/inquiries")).match(/All \((\d+)\)/) ?? ["", "0"])[1]);
const before = await allCount();
await post(U.page, "/inquiries", inqAdd, { name: "   ", channel: "facebook" });
check("blank inquiry name refused", (await allCount()) === before);
const auto = await form(U.admin, "/shifts", (f) => f.btn.includes("Auto-schedule"));
check("page admin cannot auto-schedule", (await post(U.page, "/shifts", auto)).status === 303);
await post(U.admin, "/shifts", auto);
check("admin auto-schedules week", !text(await html(U.page, "/shifts")).includes(" — "));

/* ---------------- 9. content editor ---------------- */
section("9. Content editor");
const cAdd = await form(U.content, "/content", (f) => f.btn.includes("Add idea"));
const cards = async () => (text(await html(U.content, "/content")).match(/✕/g) ?? []).length;
const n0 = await cards();
await post(U.content, "/content", cAdd, { title: "   ", channel: "facebook" });
check("blank title refused", (await cards()) === n0);
await post(U.content, "/content", cAdd, { title: "RT-POST", channel: "tiktok" });
check("post added", (await cards()) === n0 + 1);
for (const step of ["draft", "review", "posted"]) {
  const card = (await html(U.content, "/content")).split("RT-POST")[1] ?? "";
  const mv = forms(card).find((f) => f.btn.includes("→"));
  await post(U.content, "/content", mv, { status: mv.body.match(/<button value="([a-z]+)"/)[1] }); // the button carries the new status
  const col = text(await html(U.content, "/content"));
  const order = ["idea", "draft", "review", "posted"];
  const next = order[order.indexOf(step) + 1];
  const colText = col.split(new RegExp(`${step} \\( \\d+ \\)`))[1]?.split(next ? new RegExp(`${next} \\( \\d+ \\)`) : "Add idea")[0] ?? "";
  check(`moved to ${step}`, colText.includes("RT-POST"));
}
const card = (await html(U.content, "/content")).split("RT-POST")[1] ?? "";
const del = forms(card).find((f) => f.btn.includes("✕"));
check("page admin cannot delete", (await post(U.page, "/content", del)).status === 303);
await post(U.content, "/content", del);
check("content editor deletes post", (await cards()) === n0);

/* ---------------- 10. report staff ---------------- */
section("10. Monthly report");
const rep = text(await html(U.rs, `/reports?month=${month}`));
const finNow = text(await html(U.acc, `/finance?month=${month}`));
const repExp = amt(rep.split("Expenses + salaries")[1] ?? "");
const finTotal = amt(finNow.split("Total cost")[1] ?? "");
check("report costs = finance total cost", repExp === finTotal, `${repExp} vs ${finTotal}`);
const inc = amt(rep.split("Income (verified fees)")[1] ?? "");
const prof = Number(((rep.split("Profit")[1] ?? "").match(/(-?[\d,]+) Ks/) ?? ["", "0"])[1].replace(/,/g, ""));
check("profit = income - costs", prof === inc - repExp, `${inc} - ${repExp} = ${prof}`);
check("old month warns: salaries not calculated", text(await html(U.rs, "/reports?month=2025-01")).includes("not calculated"));
for (const p of ["/reports?month=abc", "/finance?month=2026-99", "/worklog?month=x"]) check(`bad URL ${p} does not crash`, (await req(U.admin, p)).status === 200);
check("/classes/abc -> 404", (await req(U.admin, "/classes/abc")).status === 404);

/* ---------------- bad input that a browser could still send ---------------- */
section("10b. Bad input is refused, not saved, never a crash");
const rc2 = await form(U.aye, `/classes/${C1}?tab=attendance`, (f) => f.btn.includes("Save roll call"));
r = await post(U.aye, `/classes/${C1}`, rc2, { date: today, topic: "RT-NEG-HOURS", hours: -5 });
check("roll call with -5 hours refused with a message", r.loc.includes("error=") && !text(await html(U.admin, `/classes/${C1}?tab=attendance`)).includes("RT-NEG-HOURS"), r.loc);
r = await post(U.aye, `/classes/${C1}`, rc2, { date: "", topic: "RT-NO-DATE", hours: 2 });
check("roll call without a date refused with a message", r.loc.includes("error=") && r.status === 303, r.loc);
check("roll call page with a bad date in the URL opens", (await req(U.aye, `/classes/${C1}?tab=attendance&date=abc`)).status === 200);
const hwBad = await form(U.aye, `/classes/${C1}?tab=homework`, (f) => f.btn.includes("Post homework"));
r = await post(U.aye, `/classes/${C1}`, hwBad, { title: "RT-NEG-MAX", deadline: `${today}T23:59`, maxScore: -5 });
check("homework with max score -5 refused", r.status < 500 && !text(await html(U.aye, `/classes/${C1}?tab=homework`)).includes("RT-NEG-MAX"));
const expBad = await form(U.acc, "/finance", (f) => f.btn.includes("Add expense"));
r = await post(U.acc, "/finance", expBad, { category: "Other", amount: 99999999999, date: today, note: "RT-HUGE" });
check("expense of 99,999,999,999 Ks refused", r.status < 500 && !text(await html(U.acc, "/finance")).includes("RT-HUGE"));
const selfForm = forms(await html(U.admin, "/staff")).find((f) => f.fields.userId && /<input[^>]*checked[^>]*value="admin"|<input[^>]*value="admin"[^>]*checked/.test(f.body));
if (selfForm) {
  const fdSelf = { ...selfForm.fields, role: "admin" }; // "active" left out = unticked
  await post(U.admin, "/staff", selfForm, fdSelf);
  check("admin cannot deactivate themself (no lock-out)", (await req(U.admin, "/dashboard")).status === 200);
} else check("admin's own staff form found", false);


/* ---------------- 11. dashboards ---------------- */
section("11. Dashboard of each role (numbers match the source page, every card opens)");
const stat = (page, label) => {
  const m = page.match(new RegExp(label.replace(/[()]/g, "\\$&") + " ([\\d,.]+)"));
  return m ? Number(m[1].replace(/,/g, "")) : NaN;
};
const dash = async (who) => {
  const h = await html(U[who], "/dashboard");
  const main = h.slice(h.indexOf("<main"));
  return { t: text(main), links: [...main.matchAll(/<a[^>]*class="card block[^"]*"[^>]*href="([^"]+)"|<a[^>]*href="([^"]+)"[^>]*class="card block/g)].map((m) => (m[1] ?? m[2]).replace(/&amp;/g, "&")) };
};
const mon = new Date().toLocaleString("en", { month: "short" });
const linksOpen = async (who, links) => {
  const bad = [];
  for (const l of links) if ((await req(U[who], l)).status !== 200) bad.push(l);
  check(`${who}: all ${links.length} dashboard cards open`, links.length > 0 && bad.length === 0, bad.join(" "));
};

// admin
let d = await dash("admin");
const repT = text(await html(U.admin, `/reports?month=${month}`));
check("admin: active students = report", stat(d.t, "Active students") === stat(repT, "Active students (today)"));
check("admin: income = report income", stat(d.t, `Income (${mon})`) === stat(repT, "Income (verified fees)"));
check("admin: payments to verify = payments page", stat(d.t, "Payments to verify") === stat(text(await html(U.admin, "/payments")), "Waiting to verify"));
check("admin: new inquiries = inquiries page", stat(d.t, "New inquiries") === Number((text(await html(U.admin, "/inquiries")).match(/New \( ?(\d+) ?\)/) ?? [])[1]));
check("admin: work hours to approve = work hours page", stat(d.t, "Work hours to approve") === stat(text(await html(U.admin, "/worklog")), "Waiting for approval"));
await linksOpen("admin", d.links);

// teacher
d = await dash("aye");
check("teacher: no school-wide totals", !d.t.includes("Active students"));
const ayeClass = text(await html(U.aye, "/classes"));
check("teacher: my students = her class size", stat(d.t, "My students") === Number((ayeClass.match(/N5 Batch 7 \(Evening\).*? (\d+)\s*$/) ?? ayeClass.match(/20 Oct 2026 (\d+)/) ?? [])[1]), `${stat(d.t, "My students")}`);
const ayeHw = text(await html(U.aye, `/classes/${C1}?tab=homework`));
const toGradeSum = [...ayeHw.matchAll(/(\d+) to grade/g)].reduce((a, m) => a + Number(m[1]), 0);
check("teacher: homework to grade = class page", stat(d.t, "Homework to grade") === toGradeSum, `${stat(d.t, "Homework to grade")} vs ${toGradeSum}`);
const finAye = text(await html(U.acc, "/finance")).split("Sensei Aye Aye")[1] ?? "";
check("teacher: teaching hours = salary page", stat(d.t, `Teaching hours (${mon})`) === Number((finAye.match(/([\d.]+) teaching/) ?? [])[1]));
await linksOpen("aye", d.links);

// page admin (recalculate salaries first: step 8 re-ran the shift schedule after step 7)
await post(U.acc, "/finance", await form(U.acc, "/finance", (f) => f.btn.includes("Calculate salaries")));
d = await dash("page");
const shiftsT = text(await html(U.page, "/shifts"));
check("page admin: shifts next 7 days = shift table", stat(d.t, "My shifts (next 7 days)") === (shiftsT.match(/Su Su \(Page\)/g) ?? []).length - 1, `${stat(d.t, "My shifts (next 7 days)")}`);
const finSu = text(await html(U.acc, "/finance")).split("Su Su (Page)")[1] ?? "";
check("page admin: shift hours = salary page", stat(d.t, `Shift hours (${mon})`) === Number((finSu.match(/([\d.]+) page shifts/) ?? [])[1]));
check("page admin: shows next shifts list", d.t.includes("My shifts — next 7 days"));
await linksOpen("page", d.links);

// content editor
d = await dash("content");
const board = text(await html(U.content, "/content"));
const colN = (c) => Number((board.match(new RegExp(c + " \\( ?(\\d+) ?\\)")) ?? [])[1]);
check("content: ideas/drafts/review = board", stat(d.t, "Ideas") === colN("idea") && stat(d.t, "Drafts") === colN("draft") && stat(d.t, "In review") === colN("review"));
const wlC = text(await html(U.content, "/worklog"));
check("content: my approved hours = work hours page", stat(d.t, `My approved hours (${mon})`) === stat(wlC, "Approved hours"));
await linksOpen("content", d.links);

// accountant
d = await dash("acc");
const finAcc = text(await html(U.acc, "/finance"));
check("accountant: unpaid salaries = finance page", stat(d.t, `Unpaid salaries (${mon})`) === Number((finAcc.match(/(\d+) unpaid/) ?? [])[1]));
check("accountant: income = report", stat(d.t, `Income (${mon})`) === stat(repT, "Income (verified fees)"));
check("accountant: my hours = work hours page", stat(d.t, `My approved hours (${mon})`) === stat(text(await html(U.acc, "/worklog")), "Approved hours"));
await linksOpen("acc", d.links);

// payment verifier
d = await dash("pv");
check("verifier: payments to verify = payments page", stat(d.t, "Payments to verify") === stat(text(await html(U.pv, "/payments")), "Waiting to verify"));
check("verifier: my hours = work hours page", stat(d.t, `My approved hours (${mon})`) === stat(text(await html(U.pv, "/worklog")), "Approved hours"));
await linksOpen("pv", d.links);

// report staff
d = await dash("rs");
check("report: income and students = report", stat(d.t, `Income (${mon})`) === stat(repT, "Income (verified fees)") && stat(d.t, "Active students") === stat(repT, "Active students (today)"));
check("report: no 'payments to verify' (not their job)", !d.t.includes("Payments to verify"));
await linksOpen("rs", d.links);

// student
check("student: dashboard goes to /my", (await req(U.stu, "/dashboard")).headers.get("location") === "/my");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
