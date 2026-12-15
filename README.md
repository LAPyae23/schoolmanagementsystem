# Nihongo School Manager

AI-powered online management system for a Japanese language school (Capstone project, title 1).

All staff work online, so every job has its own role. Each person has exactly one role.

| Role | What they do in the system |
|---|---|
| Admin / Manager | Staff & roles, courses, classes, everything |
| Teacher | Roll call, homework, lessons, test scores, risk alerts for own classes |
| Page Admin | Inquiries from Facebook / Viber / TikTok / Telegram, page shift schedule |
| Content Editor | Content board (idea → draft → review → posted) |
| Payment Verifier (ငွေစစ်) | Verifies fee payments. Cannot verify a payment they recorded |
| Accountant (စာရင်းမှတ်) | Records payments, salaries, expenses |
| Report Staff (လချုပ်) | Monthly report, read-only views |
| Student | My classes, homework submission, scores, attendance, fee balance |

## Methods / algorithms

- **RBAC**: one role per person (admin, teacher, page admin, content editor, payment verifier, accountant, report staff, student), checked on the server in every page and action.
- **Student risk prediction**: logistic regression over 9 features (attendance, recent absences, homework rate, scores, score trend, payment ratio …), with the top reasons shown for each student. See `src/lib/ml/`.
- **K-Means clustering** (k = 3, silhouette score) to group students by learning pattern.
- **Random Forest / XGBoost comparison**: `ml/train.py` (5-fold CV, SMOTE) exports the trained weights to `src/lib/ml/model.json`.
- **Rule-based teacher assignment**: matches level and remaining capacity.
- **Greedy shift scheduling**: fair rotation of page admins by their free time.
- **Salary rule**: monthly base + hours × hourly rate. Teachers: roll-call hours. Page admins: page shifts worked (morning 4 h, afternoon 5 h, evening 4 h). Accountant, payment verifier, content, report: approved Work Hours.

## Tech stack

Next.js 16 (App Router, Server Actions) · TypeScript · Tailwind CSS 4 · Drizzle ORM · Neon Postgres (production) / PGlite (local) · jose (JWT session) · bcryptjs · Python scikit-learn / XGBoost (offline training).

## Run locally

```bash
npm install
npm run db:seed      # creates tables + demo data in ./.pglite (no database server needed)
npm run dev          # http://localhost:3000
```

Demo accounts (password `password123`, local demo only):
`admin@school.test`, `aye@school.test` (teacher + page admin), `account@school.test`, `verify@school.test`, `page@school.test`, `student1@school.test`.

## Deploy (Vercel + Neon)

1. Create a Neon Postgres database (Vercel → Storage → Neon) so `DATABASE_URL` is set.
2. Set `SESSION_SECRET` (a long random string) in the Vercel project.
3. Run migrations + seed against Neon once: `DATABASE_URL=... SEED_PASSWORD=... npm run db:seed`.
4. Change the demo passwords (Staff & Roles → Reset password) before real use.

## Train the model

```bash
cd ml
pip install -r requirements.txt
python train.py student_features.csv labels.csv
```

## Role test

With the local app running on fresh demo data (`npm run db:seed`, then `npm run dev`), run:

```bash
npm run test:roles
```

It checks 66 things across all 8 roles: which pages each role can open, the payment, homework, roll call, work hours, salary, inquiry and content flows, blocked actions sent straight to the server, and bad inputs.
