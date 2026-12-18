// app/marks/layout.js
import AdminSidebar from "@/components/sidebar/AdminSidebar";
import MobileTabBar from "@/components/sidebar/MobileTabBar";

export default function MarksLayout({ children }) {
  return (
    <div className="admin premium-admin">
      {/* Desktop Sidebar - path="/marks" দিলে সাইডবারে নম্বর এন্ট্রি অ্যাক্টিভ থাকবে */}
      <AdminSidebar path="/marks" />

      {/* Main Content */}
      <main className="admin-main">{children}</main>

      {/* Mobile Tab Bar - এটি শুধুমাত্র মোবাইলেই রেন্ডার হবে */}
      <MobileTabBar path="/marks" />
    </div>
  );
}