
"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { Guard, StaffNav, useAuth } from "@/components/auth";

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
  building: "M3 21h18 M5 21V5l7-3 7 3v16 M9 9h1 M14 9h1 M9 13h1 M14 13h1",
  file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8 M8 17h8",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4",
  image: "M3 3h18v18H3z M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3 M21 15l-5-5L5 21",
  users: "M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M20 8v6 M23 11h-6",
  calendar: "M8 2v4 M16 2v4 M3 10h18 M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2",
  book: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20 M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2",
  teacher: "M12 3 2 8l10 5 10-5-10-5 M4 10v6l8 4 8-4v-6 M22 8v6",
  clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20 M12 6v6l4 2",
  award: "M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12 M8 15l-1 7 5-3 5 3-1-7",
  settings: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.8 3.1-.2-.1a1.7 1.7 0 0 0-1.9.3l-.1.1h-3.6l-.1-.2a1.7 1.7 0 0 0-1.5-1l-.2.1-3.1-1.8.1-.2a1.7 1.7 0 0 0-.3-1.9l-.1-.1v-3.6l.2-.1a1.7 1.7 0 0 0 1-1.5l-.1-.2 1.8-3.1.2.1a1.7 1.7 0 0 0 1.9-.3l.1-.1h3.6l.1.2a1.7 1.7 0 0 0 1.5 1l.2-.1 3.1 1.8-.1.2a1.7 1.7 0 0 0 .3 1.9l.1.1v3.6z",
  marks: "M4 4h16v16H4z M8 8h8 M8 12h8 M8 16h5",
  user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
  logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9",
  chevron: "m7 10 5 5 5-5",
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
    >
      <path d={icons[name] || icons.file} />
    </svg>
  );
}

export default function AdminLayout({ children }) {
  const path = usePathname();
  const { user, profile } = useAuth();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
    setProfileOpen(false);
  }, [path]);

  const isActive = (href) =>
    href === "/admin"
      ? path === href
      : path === href || path.startsWith(href + "/");

  const photo =
    profile?.photoURL ||
    profile?.photoUrl ||
    profile?.image ||
    user?.photoURL;

  const role =
    profile?.designation ||
    profile?.position ||
    (profile?.role === "admin" ? "অ্যাডমিন" : "শিক্ষক");

  const displayName =
    profile?.name || user?.displayName || "ব্যবহারকারী";

  return (
    <>
      <StaffNav />

      <Guard admin>
        <div
          className={`admin premium-admin ${
            collapsed ? "sidebar-collapsed" : ""
          } ${mobileOpen ? "mobile-sidebar-open" : ""}`}
        >
          {mobileOpen && (
            <button
              className="sidebar-backdrop no-print"
              onClick={() => setMobileOpen(false)}
              aria-label="মেনু বন্ধ করুন"
            />
          )}

          <aside className="side premium-sidebar no-print">

            {/* Sidebar Header */}
            <div className="sidebar-brand">
              <div className="sidebar-logo">ج</div>

              <div className="sidebar-brand-text">
                <strong>প্রশাসনিক প্যানেল</strong>
                <small>মাদরাসা ব্যবস্থাপনা</small>
              </div>

              <button
                className="sidebar-collapse-btn no-print"
                onClick={() => setCollapsed(!collapsed)}
                title={collapsed ? "Sidebar বড় করুন" : "Sidebar ছোট করুন"}
                aria-label="Sidebar ছোট বা বড় করুন"
              >
                <MenuIcon name="dashboard" size={18} />
              </button>
            </div>

            {/* Sidebar Menu */}
            <div className="sidebar-scroll">
              <div className="sidebar-caption">MAIN MENU</div>

              {/* Website Group */}
              <div className="sidebar-group">
                <h4>ওয়েবসাইট</h4>

                {groups[0].links.map(([href, label, icon]) => (
                  <Link
                    key={href}
                    href={href}
                    className={`sidebar-link ${
                      isActive(href) ? "on" : ""
                    }`}
                    title={collapsed ? label : undefined}
                  >
                    <MenuIcon name={icon} />
                    <span className="sidebar-link-text">{label}</span>
                    {isActive(href) && (
                      <span className="sidebar-active-dot" />
                    )}
                  </Link>
                ))}
              </div>

              {/* Marks - Middle Menu */}
              <div className="sidebar-marks-section">
                <Link
                  href="/marks"
                  className={`sidebar-link sidebar-marks-link ${
                    isActive("/marks") ? "on" : ""
                  }`}
                  title={collapsed ? "নম্বর এন্ট্রি" : undefined}
                >
                  <MenuIcon name="marks" />
                  <span className="sidebar-link-text">নম্বর এন্ট্রি</span>
                  {isActive("/marks") && (
                    <span className="sidebar-active-dot" />
                  )}
                </Link>
              </div>

              {/* Exam Group */}
              <div className="sidebar-group">
                <h4>পরীক্ষা ও ফলাফল</h4>

                {groups[1].links.map(([href, label, icon]) => (
                  <Link
                    key={href}
                    href={href}
                    className={`sidebar-link ${
                      isActive(href) ? "on" : ""
                    }`}
                    title={collapsed ? label : undefined}
                  >
                    <MenuIcon name={icon} />
                    <span className="sidebar-link-text">{label}</span>
                    {isActive(href) && (
                      <span className="sidebar-active-dot" />
                    )}
                  </Link>
                ))}
              </div>
            </div>

            {/* Logged-in User Profile */}
            <div className="sidebar-profile-area">

              <button
                type="button"
                className="sidebar-profile-trigger"
                onClick={() => setProfileOpen(!profileOpen)}
                aria-expanded={profileOpen}
                title={collapsed ? displayName : undefined}
              >
                {photo ? (
                  <img
                    src={photo}
                    alt={displayName}
                    className="sidebar-avatar"
                  />
                ) : (
                  <div className="sidebar-avatar sidebar-avatar-fallback">
                    <MenuIcon name="user" size={23} />
                  </div>
                )}

                <div className="sidebar-profile-info">
                  <strong>{displayName}</strong>
                  <small>{role}</small>
                </div>

                <span className="sidebar-profile-chevron">
                  <MenuIcon name="chevron" size={17} />
                </span>
              </button>

              {profileOpen && (
                <div className="sidebar-profile-menu">
                  <div className="sidebar-profile-details">
                    <strong>{displayName}</strong>
                    <small>{user?.email || "লগইন করা ব্যবহারকারী"}</small>
                    <small>{role}</small>
                  </div>

                  <button
                    type="button"
                    className="sidebar-logout-btn"
                    onClick={() => signOut(auth)}
                  >
                    <MenuIcon name="logout" size={18} />
                    লগআউট
                  </button>
                </div>
              )}
            </div>
          </aside>

          {/* Main Content */}
          <main className="admin-main premium-admin-main">
            <div className="admin-mobile-toolbar no-print">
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
