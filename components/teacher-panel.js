
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { getClasses } from "@/lib/data";
import { getTeachers } from "@/lib/home";
import { safeUrl } from "@/lib/site.mjs";
import { useAuth } from "@/components/auth";

export function TeacherPanelShell({ children }) {
  const { user, profile } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [publicTeachers, setPublicTeachers] = useState([]);

  // ওয়েবসাইটের শিক্ষক তালিকা থেকে তথ্য আনা
  useEffect(() => {
    let active = true;

    getTeachers()
      .then((data) => {
        if (active) {
          setPublicTeachers(Array.isArray(data) ? data : []);
        }
      })
      .catch((error) => {
        console.error("শিক্ষকের তথ্য লোড হয়নি:", error);
      });

    return () => {
      active = false;
    };
  }, []);

  // অ্যাডমিনের ক্ষেত্রে বিদ্যমান পেজের ডিজাইন অপরিবর্তিত থাকবে।
  if (profile?.role === "admin") return children;

  // লগইন করা শিক্ষকের তথ্যের সঙ্গে ওয়েবসাইটের তথ্য মেলানো
  const publicTeacher =
    publicTeachers.find(
      (t) =>
        (profile?.id && t.id === profile.id) ||
        (user?.uid && t.id === user.uid)
    ) ||
    publicTeachers.find(
      (t) =>
        t.name?.trim().toLowerCase() ===
        profile?.name?.trim().toLowerCase()
    );

  // একই উৎসের ছবি ব্যবহার
  const photo = safeUrl(
    profile?.photo ||
    profile?.photoURL ||
    profile?.photoUrl ||
    profile?.image ||
    publicTeacher?.photo ||
    publicTeacher?.photoURL ||
    publicTeacher?.image ||
    user?.photoURL ||
    ""
  );

  const teacherName =
    profile?.name || publicTeacher?.name || "শিক্ষক";

  const designation =
    profile?.designation ||
    profile?.position ||
    publicTeacher?.designation ||
    publicTeacher?.role ||
    "শিক্ষক";

  return (
    <div className="teacher-panel">
      <button
        type="button"
        className="teacher-mobile-toggle no-print"
        onClick={() => setMenuOpen((v) => !v)}
      >
        {menuOpen ? "✕ মেনু বন্ধ" : "☰ মেনু"}
      </button>

      {menuOpen && (
        <button
          type="button"
          aria-label="মেনু বন্ধ করুন"
          className="teacher-backdrop no-print"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <aside className={`teacher-sidebar no-print ${menuOpen ? "open" : ""}`}>
        <div className="teacher-brand">
          <div className="teacher-brand-icon">জ</div>
          <div>
            <strong>শিক্ষক প্যানেল</strong>
            <small>জামিয়াতুল উলূমিল ইসলামিয়া</small>
          </div>
        </div>

        <div className="teacher-profile">
          {photo ? (
            <img src={photo} alt={teacherName} />
          ) : (
            <div className="teacher-avatar">
              {teacherName.charAt(0)}
            </div>
          )}

          <strong>{teacherName}</strong>
          <small>{designation}</small>
        </div>

        <nav className="teacher-menu">
          <Link href="/teacher" onClick={() => setMenuOpen(false)}>
            <span>⌂</span> ড্যাশবোর্ড
          </Link>

          <Link href="/marks" onClick={() => setMenuOpen(false)}>
            <span>✎</span> নম্বর এন্ট্রি
          </Link>
        </nav>

        <div className="teacher-sidebar-bottom">
          <Link href="/" className="teacher-site-link">
            ↗ ওয়েবসাইট দেখুন
          </Link>

          <button
            type="button"
            onClick={() => signOut(auth)}
            className="teacher-logout"
          >
            ⇥ লগআউট
          </button>
        </div>
      </aside>

      <main className="teacher-main">
        <div className="teacher-topbar no-print">
          <span>শিক্ষক পোর্টাল</span>
          <span>{teacherName || user?.email || ""}</span>
        </div>
        <div className="teacher-content">{children}</div>
      </main>
    </div>
  );
}

export function TeacherDashboard() {
  const { user, profile } = useAuth();
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    getClasses()
      .then((data) => {
        if (active) setClasses(data || []);
      })
      .catch((error) => {
        console.error("শিক্ষকের কিতাব লোড হয়নি:", error);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const assigned = Array.isArray(profile?.assigned)
    ? profile.assigned
    : [];

  const books = classes.flatMap((cls) =>
    (cls.subjects || [])
      .filter((subject) =>
        assigned.includes(`${cls.id}__${subject.id}`)
      )
      .map((subject) => ({
        classId: cls.id,
        className: cls.name,
        subjectId: subject.id,
        subjectName: subject.name,
      }))
  );

  return (
    <div className="teacher-dashboard">
      <div className="teacher-welcome">
        <div>
          <span>শিক্ষক পোর্টাল</span>
          <h1>স্বাগতম, {profile?.name || "শিক্ষক"}!</h1>
          <p>আপনার দায়িত্ব ও নম্বর এন্ট্রির তথ্য এখানে পাবেন।</p>
        </div>
        <div className="teacher-welcome-icon">📚</div>
      </div>

      <div className="teacher-info-grid">
        <section className="teacher-info-card">
          <span>নাম</span>
          <strong>{profile?.name || "—"}</strong>
        </section>

        <section className="teacher-info-card">
          <span>পদবি</span>
          <strong>
            {profile?.designation || profile?.position || "শিক্ষক"}
          </strong>
        </section>

        <section className="teacher-info-card">
          <span>ইমেইল / আইডি</span>
          <strong>{user?.email || "—"}</strong>
        </section>

        <section className="teacher-info-card">
          <span>বরাদ্দকৃত কিতাব</span>
          <strong>{books.length} টি</strong>
        </section>
      </div>

      <section className="teacher-books-card">
        <div className="teacher-section-heading">
          <div>
            <h2>আমার বরাদ্দকৃত কিতাব</h2>
            <p>
              আপনাকে যে জামাত ও কিতাবের নম্বর দেওয়ার দায়িত্ব দেওয়া হয়েছে।
            </p>
          </div>
          <Link href="/marks" className="teacher-primary-link">
            নম্বর এন্ট্রি →
          </Link>
        </div>

        {loading ? (
          <p>কিতাবের তালিকা লোড হচ্ছে…</p>
        ) : books.length === 0 ? (
          <p className="teacher-empty">
            আপনার নামে এখনো কোনো কিতাব বরাদ্দ করা হয়নি।
          </p>
        ) : (
          <div className="teacher-book-list">
            {books.map((book) => (
              <Link
                key={`${book.classId}__${book.subjectId}`}
                href="/marks"
                className="teacher-book-item"
              >
                <span className="teacher-book-icon">📖</span>
                <span>
                  <strong>{book.subjectName}</strong>
                  <small>{book.className}</small>
                </span>
                <span className="teacher-book-arrow">→</span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
