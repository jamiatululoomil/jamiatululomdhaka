"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { getApplications, getGallery, getNotices, getSite } from "@/lib/content";
import { toBn } from "@/lib/result.mjs";
import { useAction } from "@/components/ui";

export default function Dashboard() {
  const [d, setD] = useState(null);
  const { run, view } = useAction("তথ্য আনার অনুমতি নেই। Firebase Rules প্রকাশ করা আছে কিনা দেখুন।");
  useEffect(() => {
    run(async () => {
      const [site, apps, notices, photos] = await Promise.all([getSite(), getApplications(), getNotices(), getGallery()]);
      setD({ site, apps, notices, photos });
    });
  }, []);
  if (!d) return <>{view || <p>লোড হচ্ছে…</p>}</>;

  const { site, apps, notices, photos } = d;
  const fresh = apps.filter((a) => a.status === "new").length;
  const todo = [
    [!!site.logo, "মাদরাসার লোগো", "/admin/site"],
    [!!(site.phone && site.address), "ফোন নম্বর ও ঠিকানা", "/admin/site"],
    [!!site.about, "মাদরাসার পরিচিতি", "/admin/content"],
    [site.courses.length > 0, "বিভাগ ও জামাতের তালিকা", "/admin/content"],
    [!!(site.admissionInfo || site.admissionRequirements.length), "ভর্তির তথ্য ও শর্ত", "/admin/content"],
    [notices.length > 0, "প্রথম নোটিশ", "/admin/notices"],
    [photos.length > 0, "গ্যালারির ছবি", "/admin/gallery"],
  ];
  return (
    <>
      <h1>ড্যাশবোর্ড</h1>
      <div className="tiles">
        <Link href="/admin/applications" className={`tile ${fresh ? "alert" : ""}`}><b>{toBn(fresh)}</b>নতুন ভর্তি আবেদন</Link>
        <Link href="/admin/applications" className="tile"><b>{toBn(apps.length)}</b>মোট আবেদন</Link>
        <Link href="/admin/notices" className="tile"><b>{toBn(notices.length)}</b>নোটিশ</Link>
        <Link href="/admin/gallery" className="tile"><b>{toBn(photos.length)}</b>ছবি</Link>
      </div>
      <div className="card">
        <h2>ওয়েবসাইট সাজানোর তালিকা</h2>
        <ul className="todo">
          {todo.map(([done, label, href]) => (
            <li key={label} className={done ? "done" : ""}>{done ? "✓ " : "○ "}{done ? label : <Link href={href}>{label} যোগ করুন</Link>}</li>
          ))}
        </ul>
      </div>
      <p><Link href="/" target="_blank" className="btn secondary">ওয়েবসাইট খুলুন</Link></p>
    </>
  );
}
