import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  date,
  real,
  primaryKey,
  pgEnum,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/* ---------- Enums ---------- */

export const roleEnum = pgEnum("role", [
  "admin", // manage overall flow
  "teacher",
  "page_admin", // answers FB / Viber / TikTok / Telegram
  "content_editor", // editing and content
  "payment_verifier", // ငွေစစ်
  "accountant", // စာရင်းမှတ်
  "report_staff", // လချုပ်
  "student",
]);

export const levelEnum = pgEnum("jlpt_level", ["N5", "N4", "N3", "N2", "N1"]);
export const shiftEnum = pgEnum("shift", ["morning", "afternoon", "evening"]);
export const channelEnum = pgEnum("channel", [
  "facebook",
  "viber",
  "tiktok",
  "telegram",
  "other",
]);
export const attendanceStatusEnum = pgEnum("attendance_status", [
  "present",
  "absent",
  "late",
  "leave",
]);
export const paymentStatusEnum = pgEnum("payment_status", [
  "pending",
  "verified",
  "rejected",
]);
export const inquiryStatusEnum = pgEnum("inquiry_status", [
  "new",
  "contacted",
  "registered",
  "lost",
]);
export const enrollmentStatusEnum = pgEnum("enrollment_status", [
  "active",
  "completed",
  "dropped",
]);
export const riskEnum = pgEnum("risk_level", ["low", "medium", "high"]);
export const contentStatusEnum = pgEnum("content_status", [
  "idea",
  "draft",
  "review",
  "posted",
]);

/* ---------- Users & roles (multi-role RBAC) ---------- */

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    phone: text("phone"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("users_email_idx").on(t.email)],
);

export const userRoles = pgTable(
  "user_roles",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: roleEnum("role").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.role] })],
);

/** Staff-only details (teachers, page admins, accountants ...). */
export const staffProfiles = pgTable("staff_profiles", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  teachableLevels: text("teachable_levels").notNull().default(""), // "N5,N4"
  maxStudents: integer("max_students").notNull().default(0),
  canPlanLecture: boolean("can_plan_lecture").notNull().default(false),
  canPlanExam: boolean("can_plan_exam").notNull().default(false),
  pageChannels: text("page_channels").notNull().default(""), // "facebook,viber"
  hourlyRate: integer("hourly_rate").notNull().default(0), // MMK per teaching hour
  monthlyBase: integer("monthly_base").notNull().default(0), // MMK fixed salary
});

export const staffAvailability = pgTable(
  "staff_availability",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    dayOfWeek: integer("day_of_week").notNull(), // 0 = Sunday
    shift: shiftEnum("shift").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.dayOfWeek, t.shift] })],
);

export const studentProfiles = pgTable("student_profiles", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  level: levelEnum("level").notNull().default("N5"),
  joinDate: date("join_date").notNull().defaultNow(),
  guardianPhone: text("guardian_phone"),
});

/* ---------- Courses & classes ---------- */

export const courses = pgTable("courses", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  level: levelEnum("level").notNull(),
  fee: integer("fee").notNull(), // MMK
  durationWeeks: integer("duration_weeks").notNull().default(12),
});

export const classes = pgTable("classes", {
  id: serial("id").primaryKey(),
  courseId: integer("course_id")
    .notNull()
    .references(() => courses.id),
  teacherId: integer("teacher_id").references(() => users.id),
  name: text("name").notNull(),
  schedule: text("schedule").notNull().default(""), // "Mon/Wed 7-9 PM"
  meetLink: text("meet_link"),
  startDate: date("start_date").notNull(),
  endDate: date("end_date"),
});

export const enrollments = pgTable(
  "enrollments",
  {
    id: serial("id").primaryKey(),
    studentId: integer("student_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    classId: integer("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    status: enrollmentStatusEnum("status").notNull().default("active"),
    enrolledAt: timestamp("enrolled_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("enroll_unique").on(t.studentId, t.classId)],
);

/* ---------- Attendance ---------- */

export const sessions = pgTable("class_sessions", {
  id: serial("id").primaryKey(),
  classId: integer("class_id")
    .notNull()
    .references(() => classes.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  topic: text("topic").notNull().default(""),
  hours: real("hours").notNull().default(2),
});

export const attendance = pgTable(
  "attendance",
  {
    sessionId: integer("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    studentId: integer("student_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: attendanceStatusEnum("status").notNull(),
    note: text("note"),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.studentId] })],
);

/* ---------- Lessons, homework, tests ---------- */

export const lessons = pgTable("lessons", {
  id: serial("id").primaryKey(),
  classId: integer("class_id")
    .notNull()
    .references(() => classes.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  content: text("content").notNull().default(""),
  link: text("link"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const assignments = pgTable("assignments", {
  id: serial("id").primaryKey(),
  classId: integer("class_id")
    .notNull()
    .references(() => classes.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  deadline: timestamp("deadline").notNull(),
  maxScore: integer("max_score").notNull().default(100),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const submissions = pgTable(
  "submissions",
  {
    id: serial("id").primaryKey(),
    assignmentId: integer("assignment_id")
      .notNull()
      .references(() => assignments.id, { onDelete: "cascade" }),
    studentId: integer("student_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    answer: text("answer").notNull().default(""),
    link: text("link"),
    submittedAt: timestamp("submitted_at").notNull().defaultNow(),
    isLate: boolean("is_late").notNull().default(false),
    score: integer("score"),
    feedback: text("feedback"),
  },
  (t) => [uniqueIndex("submission_unique").on(t.assignmentId, t.studentId)],
);

export const tests = pgTable("tests", {
  id: serial("id").primaryKey(),
  classId: integer("class_id")
    .notNull()
    .references(() => classes.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  date: date("date").notNull(),
  maxScore: integer("max_score").notNull().default(100),
});

export const testResults = pgTable(
  "test_results",
  {
    testId: integer("test_id")
      .notNull()
      .references(() => tests.id, { onDelete: "cascade" }),
    studentId: integer("student_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    score: integer("score").notNull(),
  },
  (t) => [primaryKey({ columns: [t.testId, t.studentId] })],
);

/* ---------- Finance ---------- */

export const payments = pgTable("payments", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  classId: integer("class_id").references(() => classes.id),
  amount: integer("amount").notNull(),
  method: text("method").notNull().default("KPay"),
  reference: text("reference"), // transaction id / screenshot link
  status: paymentStatusEnum("status").notNull().default("pending"),
  paidAt: date("paid_at").notNull().defaultNow(),
  recordedBy: integer("recorded_by").references(() => users.id),
  verifiedBy: integer("verified_by").references(() => users.id),
  verifiedAt: timestamp("verified_at"),
});

export const salaries = pgTable("salaries", {
  id: serial("id").primaryKey(),
  staffId: integer("staff_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  month: text("month").notNull(), // "2026-12"
  hours: real("hours").notNull().default(0), // total paid hours
  teachingHours: real("teaching_hours").notNull().default(0), // from roll call
  shiftHours: real("shift_hours").notNull().default(0), // from page shift schedule
  logHours: real("log_hours").notNull().default(0), // from approved work logs
  amount: integer("amount").notNull(),
  paid: boolean("paid").notNull().default(false),
  paidAt: timestamp("paid_at"),
});

export const expenses = pgTable("expenses", {
  id: serial("id").primaryKey(),
  category: text("category").notNull(),
  amount: integer("amount").notNull(),
  note: text("note"),
  date: date("date").notNull().defaultNow(),
  recordedBy: integer("recorded_by").references(() => users.id),
});

/** Working hours for office staff (accountant, payment verifier, content, report). */
export const workLogStatusEnum = pgEnum("work_log_status", ["pending", "approved", "rejected"]);
export const workLogs = pgTable("work_logs", {
  id: serial("id").primaryKey(),
  staffId: integer("staff_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  shift: shiftEnum("shift"), // optional: which shift they worked
  hours: real("hours").notNull(),
  note: text("note"),
  status: workLogStatusEnum("status").notNull().default("pending"),
  reviewedBy: integer("reviewed_by").references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/* ---------- Page / inquiries / shifts / content ---------- */

export const inquiries = pgTable("inquiries", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone"),
  channel: channelEnum("channel").notNull(),
  interestedLevel: levelEnum("interested_level"),
  message: text("message"),
  status: inquiryStatusEnum("status").notNull().default("new"),
  handledBy: integer("handled_by").references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const pageShifts = pgTable(
  "page_shifts",
  {
    id: serial("id").primaryKey(),
    date: date("date").notNull(),
    shift: shiftEnum("shift").notNull(),
    staffId: integer("staff_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [uniqueIndex("page_shift_unique").on(t.date, t.shift)],
);

export const contentPosts = pgTable("content_posts", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  channel: channelEnum("channel").notNull(),
  status: contentStatusEnum("status").notNull().default("idea"),
  plannedDate: date("planned_date"),
  ownerId: integer("owner_id").references(() => users.id),
  note: text("note"),
});

/* ---------- ML ---------- */

export const predictions = pgTable("predictions", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  riskScore: real("risk_score").notNull(),
  riskLevel: riskEnum("risk_level").notNull(),
  clusterId: integer("cluster_id"),
  features: text("features").notNull(), // JSON snapshot
  modelVersion: text("model_version").notNull(),
  predictedAt: timestamp("predicted_at").notNull().defaultNow(),
});

export type Role = (typeof roleEnum.enumValues)[number];
export type Level = (typeof levelEnum.enumValues)[number];
export type Shift = (typeof shiftEnum.enumValues)[number];
export type Channel = (typeof channelEnum.enumValues)[number];
