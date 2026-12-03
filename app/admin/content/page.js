"use client";
import { useEffect, useState } from "react";
import { getSite, saveSite } from "@/lib/content";
import { ListEditor, useAction } from "@/components/ui";

const clean = (items, fields) =>
  items.map((it) => ({ id: it.id, ...Object.fromEntries(fields.map((f) => [f, String(it[f] || "").trim()])) })).filter((it) => it[fields[0]]);

export default function Content() {
  const [s, setS] = useState(null);
  const [req, setReq] = useState("");
  const { busy, run, view } = useAction();
  useEffect(() => { run(async () => { const site = await getSite(); setS(site); setReq(site.admissionRequirements.join("\n")); }); }, []);
  if (!s) return <>{view || <p>লোড হচ্ছে…</p>}</>;

  const bind = (k) => ({ value: s[k] ?? "", onChange: (e) => setS((p) => ({ ...p, [k]: e.target.value })) });
  const set = (k) => (v) => setS((p) => ({ ...p, [k]: v }));
  const save = () => run(async () => {
    await saveSite({
      heroTitle: s.heroTitle.trim(), heroSubtitle: s.heroSubtitle.trim(),
      stats: clean(s.stats, ["label", "value"]),
      about: s.about.trim(), mission: s.mission.trim(), vision: s.vision.trim(),
      principalName: s.principalName.trim(), principalTitle: s.principalTitle.trim(), principalMessage: s.principalMessage.trim(),
      courses: clean(s.courses, ["name", "desc"]), facilities: clean(s.facilities, ["name", "desc"]),
      admissionInfo: s.admissionInfo.trim(),
      admissionRequirements: req.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 30),
    });
  }, "সংরক্ষণ হয়েছে। ওয়েবসাইটে এখনই দেখা যাবে।");

  return (
    <>
      <h1>পাতার লেখা</h1>
      <p className="muted">লেখায় ফাঁকা লাইন দিলে নতুন অনুচ্ছেদ হবে। ফাঁকা রাখলে ওয়েবসাইটে ওই অংশ দেখানো হবে না।</p>

      <div className="card form-grid">
        <h2 className="span-2">হোম পেজের শুরু</h2>
        <label>বড় শিরোনাম (ফাঁকা থাকলে মাদরাসার নাম)<input {...bind("heroTitle")} /></label>
        <label>ছোট লেখা (ফাঁকা থাকলে এক লাইনের পরিচয়)<input {...bind("heroSubtitle")} /></label>
      </div>
      <ListEditor label="পরিসংখ্যান (যেমন ছাত্র সংখ্যা)" items={s.stats} onChange={set("stats")} addLabel="পরিসংখ্যান যোগ"
        fields={[{ key: "label", label: "নাম (যেমন ছাত্র)" }, { key: "value", label: "সংখ্যা" }]} />

      <div className="card stack">
        <h2>পরিচিতি</h2>
        <label>মাদরাসার পরিচিতি<textarea rows={8} {...bind("about")} /></label>
        <label>লক্ষ্য<textarea rows={4} {...bind("mission")} /></label>
        <label>স্বপ্ন<textarea rows={4} {...bind("vision")} /></label>
      </div>

      <div className="card form-grid">
        <h2 className="span-2">মুহতামিমের বাণী</h2>
        <label>নাম<input {...bind("principalName")} /></label>
        <label>পদবি<input {...bind("principalTitle")} /></label>
        <label className="span-2">বাণী<textarea rows={6} {...bind("principalMessage")} /></label>
      </div>

      <ListEditor label="বিভাগ ও জামাত" items={s.courses} onChange={set("courses")} addLabel="বিভাগ যোগ"
        fields={[{ key: "name", label: "নাম" }, { key: "desc", label: "বর্ণনা", area: true }]} />
      <ListEditor label="সুযোগ-সুবিধা" items={s.facilities} onChange={set("facilities")} addLabel="সুবিধা যোগ"
        fields={[{ key: "name", label: "নাম" }, { key: "desc", label: "বর্ণনা", area: true }]} />

      <div className="card stack">
        <h2>ভর্তির তথ্য</h2>
        <label>ভর্তির নিয়ম ও বিস্তারিত<textarea rows={6} {...bind("admissionInfo")} /></label>
        <label>যা যা লাগবে (প্রতি লাইনে একটি)<textarea rows={5} value={req} onChange={(e) => setReq(e.target.value)} placeholder={"জন্মনিবন্ধনের কপি\nপাসপোর্ট সাইজ ছবি ২ কপি"} /></label>
      </div>

      <div className="savebar no-print">
        <button disabled={busy} onClick={save}>{busy ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}</button>
        {view}
      </div>
    </>
  );
}
