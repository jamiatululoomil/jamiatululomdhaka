"use client";

import { Guard } from "@/components/auth";
import {
  TeacherPanelShell,
  TeacherDashboard,
} from "@/components/teacher-panel";

export default function TeacherPage() {
  return (
    <Guard>
      <TeacherPanelShell>
        <TeacherDashboard />
      </TeacherPanelShell>
    </Guard>
  );
}