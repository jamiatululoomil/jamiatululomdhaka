"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Guard, StaffNav } from "@/components/auth";
import AdminSidebar from "@/components/sidebar/AdminSidebar";
import MobileTabBar from "@/components/sidebar/MobileTabBar";
import "@/components/sidebar/sidebar.css";

export default function AdminLayout({ children }) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [path]);

  return (
    <>
      <StaffNav />
      <Guard admin>
        <div className={`admin premium-admin ${collapsed ? "sidebar-collapsed" : ""} ${mobileOpen ? "mobile-sidebar-open" : ""}`}>
          {mobileOpen && (
            <button className="sidebar-backdrop no-print"
              onClick={() => setMobileOpen(false)} aria-label="মেনু বন্ধ করুন" />
          )}

          <AdminSidebar path={path} collapsed={collapsed} setCollapsed={setCollapsed} />

          <main className="admin-main premium-admin-main">
            <div className="admin-mobile-toolbar no-print">
              <button onClick={() => setMobileOpen(true)} aria-label="মেনু খুলুন">
                <span aria-hidden="true">☰</span>
              </button>
              <strong>প্রশাসনিক প্যানেল</strong>
            </div>
            {children}
          </main>

          <MobileTabBar path={path} />
        </div>
      </Guard>
    </>
  );
}
