"use client";
import { StaffNav } from "@/components/auth";

export default function StaffLayout({ children }) {
  return (
    <>
      <StaffNav />
      <main className="staff-main">{children}</main>
    </>
  );
}
