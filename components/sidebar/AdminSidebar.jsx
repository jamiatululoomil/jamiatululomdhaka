"use client";

import { useState } from "react";
import Link from "next/link";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useAuth } from "@/components/auth";
import { menuGroups, MenuIcon, isMenuActive } from "./menu";

export default function AdminSidebar({ path, collapsed, setCollapsed }) {
  const { user, profile } = useAuth();
  const [profileOpen, setProfileOpen] = useState(false);

  const photo =
    profile?.photoURL || profile?.photoUrl || profile?.image || user?.photoURL;
  const role =
    profile?.designation ||
    profile?.position ||
    (profile?.role === "admin" ? "অ্যাডমিন" : "শিক্ষক");
  const displayName = profile?.name || user?.displayName || "ব্যবহারকারী";

  const linkClass = (href, extra = "") =>
    `sidebar-link ${extra} ${isMenuActive(path, href) ? "on" : ""}`;

  return (
    <aside className="side premium-sidebar no-print">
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

      <div className="sidebar-scroll">
        <div className="sidebar-caption">MAIN MENU</div>

        {/* ক্যালেন্ডার আলাদা ও সবার উপরে */}
        

        <div className="sidebar-group">
          <h4>{menuGroups[0].title}</h4>
          {menuGroups[0].links.map(([href, label, icon]) => (
            <Link key={href} href={href} className={linkClass(href)}
              title={collapsed ? label : undefined}>
              <MenuIcon name={icon} />
              <span className="sidebar-link-text">{label}</span>
              {isMenuActive(path, href) && <span className="sidebar-active-dot" />}
            </Link>
          ))}
        </div>

        <div className="sidebar-marks-section">
          <Link href="/marks" className={linkClass("/marks", "sidebar-marks-link")}
            title={collapsed ? "নম্বর এন্ট্রি" : undefined}>
            <MenuIcon name="marks" />
            <span className="sidebar-link-text">নম্বর এন্ট্রি</span>
            {isMenuActive(path, "/marks") && <span className="sidebar-active-dot" />}
          </Link>
        </div>

        <div className="sidebar-group">
          <h4>{menuGroups[1].title}</h4>
          {menuGroups[1].links.map(([href, label, icon]) => (
            <Link key={href} href={href} className={linkClass(href)}
              title={collapsed ? label : undefined}>
              <MenuIcon name={icon} />
              <span className="sidebar-link-text">{label}</span>
              {isMenuActive(path, href) && <span className="sidebar-active-dot" />}
            </Link>
          ))}
        </div>
      </div>

      <div className="sidebar-profile-area">
        <button type="button" className="sidebar-profile-trigger"
          onClick={() => setProfileOpen(!profileOpen)}
          aria-expanded={profileOpen} title={collapsed ? displayName : undefined}>
          {photo ? (
            <img src={photo} alt={displayName} className="sidebar-avatar" />
          ) : (
            <div className="sidebar-avatar sidebar-avatar-fallback">
              <MenuIcon name="user" size={23} />
            </div>
          )}
          <div className="sidebar-profile-info">
            <strong>{displayName}</strong>
            <small>{role}</small>
          </div>
          <span className="sidebar-profile-chevron"><MenuIcon name="chevron" size={17} /></span>
        </button>

        {profileOpen && (
          <div className="sidebar-profile-menu">
            <div className="sidebar-profile-details">
              <strong>{displayName}</strong>
              <small>{user?.email || "লগইন করা ব্যবহারকারী"}</small>
              <small>{role}</small>
            </div>
            <button type="button" className="sidebar-logout-btn" onClick={() => signOut(auth)}>
              <MenuIcon name="logout" size={18} /> লগআউট
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
