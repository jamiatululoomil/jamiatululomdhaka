
"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Guard, StaffNav } from "@/components/auth";

const groups = [
  {
    title: "ওয়েবসাইট",
    links: [
      ["/admin", "ড্যাশবোর্ড", "dashboard"],
      ["/admin/site", "প্রতিষ্ঠানের তথ্য", "building"],
      ["/admin/content", "পাতার লেখা", "file"],
      ["/admin/notices", "নোটিশ", "bell"],
      ["/admin/gallery", "গ্যালারি", "image"],
      ["/admin/applications", "ভর্তি আবেদন", "users"],
    ],
  },
  {
    title: "পরীক্ষা ও ফলাফল",
    links: [
      ["/admin/academicyear", "শিক্ষাবর্ষ", "calendar"],
      ["/admin/classes", "জামাত ও কিতাব", "book"],
      ["/admin/students", "ছাত্র", "users"],
      ["/admin/teachers", "শিক্ষক", "teacher"],
      ["/admin/exam-routine", "পরীক্ষার রুটিন", "clock"],
      ["/admin/exams", "পরীক্ষা ও প্রকাশ", "award"],
      ["/admin/settings", "ফলাফল সেটিংস", "settings"],
    ],
  },
];

const icons = {
  dashboard: "M3 3h8v8H3z M13 3h8v5h-8z M13 10h8v11h-8z M3 13h8v8H3z",
  building: "M3 21h18 M5 21V5l7-3 7 3v16 M9 9h1 M14 9h1 M9 13h1 M14 13h1 M10 21v-4h4v4",
  file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8 M8 17h8",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4",
  image: "M3 3h18v18H3z M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3 M21 15l-5-5L5 21",
  users: "M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M20 8v6 M23 11h-6",
  calendar: "M8 2v4 M16 2v4 M3 10h18 M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2",
  book: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20 M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2",
  teacher: "M12 3 2 8l10 5 10-5-10-5 M4 10v6l8 4 8-4v-6 M22 8v6",
  clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20 M12 6v6l4 2",
  award: "M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12 M8.2 14.7 7 22l5-3 5 3-1.2-7.3",
  settings: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.8 3.1-.2-.1a1.7 1.7 0 0 0-1.9.3l-.1.1h-3.6l-.1-.2a1.7 1.7 0 0 0-1.5-1l-.2.1-3.1-1.8.1-.2a1.7 1.7 0 0 0-.3-1.9l-.1-.1v-3.6l.2-.1a1.7 1.7 0 0 0 1-1.5l-.1-.2 1.8-3.1.2.1a1.7 1.7 0 0 0 1.9-.3l.1-.1h3.6l.1.2a1.7 1.7 0 0 0 1.5 1l.2-.1 3.1 1.8-.1.2a1.7 1.7 0 0 0 .3 1.9l.1.1v3.6z",
};

function MenuIcon({ name, size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="admin-icon"
    >
      <path d={icons[name] || icons.file} />
    </svg>
  );
}

export default function AdminLayout({ children }) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [path]);

  const isActive = (href) =>
    href === "/admin"
      ? path === href
      : path === href || path.startsWith(href + "/");

  return (
    <>
      <StaffNav />

      <Guard admin>
        <div
          className={`admin premium-admin ${collapsed ? "sidebar-collapsed" : ""} ${
            mobileOpen ? "mobile-sidebar-open" : ""
          }`}
        >
          {mobileOpen && (
            <button
              className="sidebar-backdrop"
              onClick={() => setMobileOpen(false)}
              aria-label="মেনু বন্ধ করুন"
            />
          )}

          <aside className="side premium-sidebar">
            <div className="sidebar-brand">
              <div className="sidebar-logo">ج</div>
              <div className="sidebar-brand-text">
                <strong>প্রশাসনিক প্যানেল</strong>
                <small>মাদরাসা ব্যবস্থাপনা</small>
              </div>

              <button
                className="sidebar-collapse-btn"
                onClick={() => setCollapsed(!collapsed)}
                title={collapsed ? "Sidebar বড় করুন" : "Sidebar ছোট করুন"}
                aria-label="Sidebar ছোট বা বড় করুন"
              >
                <MenuIcon name="dashboard" size={18} />
              </button>
            </div>

            <div className="sidebar-scroll">
              <div className="sidebar-caption">MAIN MENU</div>

              {groups.map((group, index) => (
                <div className="sidebar-group" key={group.title}>
                  <h4>{group.title}</h4>

                  {group.links.map(([href, label, icon]) => (
                    <Link
                      key={href}
                      href={href}
                      className={`sidebar-link ${isActive(href) ? "on" : ""}`}
                      title={collapsed ? label : undefined}
                      aria-current={isActive(href) ? "page" : undefined}
                    >
                      <MenuIcon name={icon} />
                      <span className="sidebar-link-text">{label}</span>
                      {isActive(href) && (
                        <span className="sidebar-active-dot" />
                      )}
                    </Link>
                  ))}
                </div>
              ))}
            </div>

            <div className="sidebar-footer">
              <div className="sidebar-footer-mark">✦</div>
              <div className="sidebar-footer-text">
                <strong>Academic Excellence</strong>
                <small>Management System</small>
              </div>
            </div>
          </aside>

          <main className="admin-main premium-admin-main">
            <div className="admin-mobile-toolbar">
              <button
                onClick={() => setMobileOpen(true)}
                aria-label="মেনু খুলুন"
              >
                <MenuIcon name="dashboard" size={22} />
              </button>
              <strong>প্রশাসনিক প্যানেল</strong>
            </div>

            {children}
          </main>
        </div>
      </Guard>
    </>
  );
}
