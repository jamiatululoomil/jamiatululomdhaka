"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth";
import { menuGroups, MenuIcon, isMenuActive } from "./menu";

const primaryTabs = [
  { href: "/admin/exams", label: "পরীক্ষা", icon: "award", key: "exam" },
  { href: "/admin/classes", label: "জামাত", icon: "book", key: "classes" },
  { href: "/marks", label: "নম্বর", icon: "marks", key: "marks" },
  { href: "/admin/students", label: "ছাত্র", icon: "users", key: "students" },
];

export default function MobileTabBar({ path }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const { user, profile } = useAuth();

  const moreLinks = [
    ["/admin/calendar", "ক্যালেন্ডার", "calendar"],
    ...menuGroups[0].links,
    ...menuGroups[1].links.filter(([href]) =>
      !["/admin/classes", "/admin/students", "/admin/exams"].includes(href)
    ),
  ];
  const moreActive = moreLinks.some(([href]) => isMenuActive(path, href));

  return (
    <>
      {moreOpen && (
        <>
          <button className="mobile-more-backdrop no-print" aria-label="More menu বন্ধ করুন"
            onClick={() => setMoreOpen(false)} />
          <section className="mobile-more-sheet no-print">
            <div className="mobile-more-heading">
              <strong>অন্যান্য মেনু</strong>
              <button type="button" onClick={() => setMoreOpen(false)} aria-label="বন্ধ করুন">×</button>
            </div>
            <div className="mobile-more-grid">
              {moreLinks.map(([href, label, icon]) => (
                <Link key={href} href={href}
                  className={`mobile-more-link ${isMenuActive(path, href) ? "on" : ""}`}
                  onClick={() => setMoreOpen(false)}>
                  <MenuIcon name={icon} size={21} />
                  <span>{label}</span>
                </Link>
              ))}
            </div>
            <div className="mobile-more-user">
              <MenuIcon name="user" size={18} />
              <span>{profile?.name || user?.displayName || "ব্যবহারকারী"}</span>
            </div>
          </section>
        </>
      )}

      <nav className="mobile-floating-tabs no-print" aria-label="প্রধান মোবাইল মেনু">
        {primaryTabs.map((tab) => {
          const active = isMenuActive(path, tab.href);
          return (
            <Link key={tab.key} href={tab.href}
              className={`mobile-tab mobile-tab-${tab.key} ${active ? "on" : ""}`}>
              <span className="mobile-tab-icon"><MenuIcon name={tab.icon} size={21} /></span>
              <span>{tab.label}</span>
            </Link>
          );
        })}
        <button type="button" className={`mobile-tab mobile-tab-more ${moreOpen || moreActive ? "on" : ""}`}
          onClick={() => setMoreOpen(!moreOpen)} aria-expanded={moreOpen}>
          <span className="mobile-tab-icon"><MenuIcon name="more" size={22} /></span>
          <span>আরও</span>
        </button>
      </nav>
    </>
  );
}
