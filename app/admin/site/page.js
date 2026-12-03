"use client";
import { useEffect, useState } from "react";
import { getSite, saveSite } from "@/lib/content";
import { safeUrl } from "@/lib/site.mjs";
import { compressImage } from "@/lib/image";
import { useAction } from "@/components/ui";

const KEYS = ["name", "tagline", "logo", "phone", "whatsapp", "email", "address", "hours", "mapUrl", "facebook", "youtube", "footerNote", "admissionOpen", "admissionSession", "admissionDeadline"];
const LINKS = [["mapUrl", "ম্যাপ লিংক"], ["facebook", "ফেসবুক লিংক"], ["youtube", "ইউটিউব লিংক"]];

export default function SiteInfo() {
  const [s, setS] = useState(null);
  const { busy, run, view } = useAction();
  useEffect(() => { run(async () => setS(await getSite())); }, []);
  if (!s) return <>{view || <p>লোড হচ্ছে…</p>}</>;

  const bind = (k) => ({ value: s[k] ?? "", onChange: (e) => setS((p) => ({ ...p, [k]: e.target.value })) });
  const pickLogo = (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) run(async () => { const logo = await compressImage(file, 240, { png: true, maxChars: 120000 }); setS((p) => ({ ...p, logo })); });
  };
  const save = () => run(async () => {
    if (!s.name.trim()) throw new Error("প্রতিষ্ঠানের নাম দিন।");
    for (const [k, label] of LINKS) if (s[k].trim() && !safeUrl(s[k])) throw new Error(`${label} https:// দিয়ে শুরু হতে হবে।`);
    await saveSite(Object.fromEntries(KEYS.map((k) => [k, typeof s[k] === "string" ? s[k].trim() : s[k]])));
  }, "সংরক্ষণ হয়েছে। ওয়েবসাইটে এখনই দেখা যাবে।");

  return (
    <>
      <h1>প্রতিষ্ঠানের তথ্য</h1>
      <div className="card form-grid">
        <label>মাদরাসার নাম *<input {...bind("name")} /></label>
        <label>এক লাইনের পরিচয়<input {...bind("tagline")} /></label>
        <div className="span-2 row">
          {safeUrl(s.logo) && <img className="logo-prev" src={safeUrl(s.logo)} alt="লোগো" />}
          <label>লোগো (বর্গাকার ছবি ভালো)<input type="file" accept="image/*" onChange={pickLogo} /></label>
          {s.logo && <button type="button" className="danger" onClick={() => setS((p) => ({ ...p, logo: "" }))}>লোগো বাদ</button>}
        </div>
      </div>

      <div className="card form-grid">
        <h2 className="span-2">যোগাযোগ</h2>
        <label>মোবাইল<input {...bind("phone")} /></label>
        <label>হোয়াটসঅ্যাপ নম্বর<input {...bind("whatsapp")} /></label>
        <label>ইমেইল<input type="email" {...bind("email")} /></label>
        <label>অফিস সময়<input {...bind("hours")} placeholder="শনি–বৃহস্পতি, সকাল ৮টা–বিকাল ৪টা" /></label>
        <label className="span-2">ঠিকানা<textarea rows={3} {...bind("address")} /></label>
        <label className="span-2">গুগল ম্যাপ লিংক<input {...bind("mapUrl")} placeholder="https://maps.app.goo.gl/…" /></label>
        <label>ফেসবুক পেজ লিংক<input {...bind("facebook")} placeholder="https://facebook.com/…" /></label>
        <label>ইউটিউব চ্যানেল লিংক<input {...bind("youtube")} placeholder="https://youtube.com/…" /></label>
        <label className="span-2">ফুটারের লেখা<input {...bind("footerNote")} /></label>
      </div>

      <div className="card form-grid">
        <h2 className="span-2">ভর্তি</h2>
        <label className="check span-2"><input type="checkbox" checked={!!s.admissionOpen} onChange={(e) => setS((p) => ({ ...p, admissionOpen: e.target.checked }))} />অনলাইনে ভর্তি আবেদন চালু আছে</label>
        <label>ভর্তির শিক্ষাবর্ষ<input {...bind("admissionSession")} placeholder="১৪৪৭-৪৮" /></label>
        <label>আবেদনের শেষ তারিখ<input {...bind("admissionDeadline")} placeholder="১৫ শাওয়াল ১৪৪৭" /></label>
      </div>

      <div className="savebar no-print">
        <button disabled={busy} onClick={save}>{busy ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}</button>
        {view}
      </div>
    </>
  );
}
