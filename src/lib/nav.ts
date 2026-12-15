import type { Role } from "@/db/schema";

export type NavItem = { href: string; label: string; mm: string; roles: Role[] | "all" };

/** Sidebar menu. Each page also checks roles on the server (requireRole). */
export const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", mm: "ပင်မ", roles: "all" },
  { href: "/my", label: "My Classes", mm: "ကျွန်ုပ်၏အတန်း", roles: ["student"] },
  { href: "/classes", label: "Classes", mm: "အတန်းများ", roles: ["admin", "teacher", "report_staff"] },
  { href: "/students", label: "Students", mm: "ကျောင်းသားများ", roles: ["admin", "teacher", "accountant", "payment_verifier"] },
  { href: "/risk", label: "Risk Prediction (AI)", mm: "AI ခန့်မှန်းချက်", roles: ["admin", "teacher", "report_staff"] },
  { href: "/payments", label: "Payments", mm: "ငွေစစ်", roles: ["admin", "accountant", "payment_verifier"] },
  { href: "/finance", label: "Salaries & Expenses", mm: "စာရင်းမှတ်", roles: ["admin", "accountant"] },
  { href: "/worklog", label: "Work Hours", mm: "အလုပ်ချိန်", roles: ["admin", "accountant", "payment_verifier", "content_editor", "report_staff"] },
  { href: "/reports", label: "Monthly Report", mm: "လချုပ်", roles: ["admin", "accountant", "report_staff"] },
  { href: "/inquiries", label: "Inquiries", mm: "Page စာဖြေ", roles: ["admin", "page_admin", "report_staff"] },
  { href: "/shifts", label: "Page Shifts", mm: "အလှည့်ဇယား", roles: ["admin", "page_admin"] },
  { href: "/content", label: "Content", mm: "Editing & Content", roles: ["admin", "content_editor"] },
  { href: "/staff", label: "Staff & Roles", mm: "ဝန်ထမ်း", roles: ["admin"] },
];

export function navFor(roles: Role[]) {
  return NAV.filter((n) => n.roles === "all" || n.roles.some((r) => roles.includes(r)));
}
