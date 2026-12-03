"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Guard, StaffNav } from "@/components/auth";

const groups = [
  { title: "ওয়েবসাইট", links: [
    ["/admin", "ড্যাশবোর্ড"], ["/admin/site", "প্রতিষ্ঠানের তথ্য"], ["/admin/content", "পাতার লেখা"],
    ["/admin/notices", "নোটিশ"], ["/admin/gallery", "গ্যালারি"], ["/admin/applications", "ভর্তি আবেদন"],
  ] },
  { title: "পরীক্ষা ও ফলাফল", links: [
    ["/admin/classes", "জামাত ও কিতাব"], ["/admin/students", "ছাত্র"], ["/admin/teachers", "শিক্ষক"],
    ["/admin/exams", "পরীক্ষা ও প্রকাশ"], ["/admin/settings", "ফলাফল সেটিংস"],
  ] },
];

export default function AdminLayout({ children }) {
  const path = usePathname();
  return (
    <>
      <StaffNav />
      <Guard admin>
        <div className="admin">
          <aside className="side no-print">
            {groups.map((g) => (
              <div key={g.title}>
                <h4>{g.title}</h4>
                {g.links.map(([href, label]) => (
                  <Link key={href} href={href} className={path === href ? "on" : ""}>{label}</Link>
                ))}
              </div>
            ))}
          </aside>
          <main className="admin-main">{children}</main>
        </div>
      </Guard>
    </>
  );
}
