"use client";
import { useEffect, useState } from "react";
import { getSite, saveSite } from "@/lib/content";
import { loadAdmission, saveAdmission } from "@/lib/admission";
import { ListEditor, useAction } from "@/components/ui";

const FIELDS = ["name", "bornAfter", "exam", "subjects", "note"];
const toEnDigits = (s) => s.replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d));
const withIds = (list) => list.map((c, i) => ({ ...c, id: c.id || `class-${i}` }));

export default function AdminAdmission() {
  const [info, setInfo] = useState("");
  const [req, setReq] = useState("");
  const [classes, setClasses] = useState(null);
  const { busy, run, view } = useAction();

  useEffect(() => {
    run(async () => {
      const [site, admission] = await Promise.all([getSite(), loadAdmission()]);
      setInfo(site.admissionInfo || "");
      setReq((site.admissionRequirements || []).join("\n"));
      setClasses(withIds(admission.classes));
    });
  }, []);

  if (!classes) return <>{view || <p>লোড হচ্ছে…</p>}</>;

  const save = () => run(async () => {
    const list = classes
      .map((c) => ({ id: c.id, ...Object.fromEntries(FIELDS.map((k) => [k, String(c[k] || "").trim()])) }))
      .filter((c) => c.name)
      .map((c) => ({ ...c, bornAfter: toEnDigits(c.bornAfter) }));

    const bad = list.find((c) => c.bornAfter && (!/^\d{4}-\d{2}-\d{2}$/.test(c.bornAfter) || Number.isNaN(Date.parse(c.bornAfter))));
    if (bad) throw new Error(`"${bad.name}": তারিখ সাল-মাস-দিন আকারে লিখুন, যেমন 2013-01-01`);

    // এই দুটি ঘর "পাতার লেখা" পেজের সাথে একই তথ্য
    await saveSite({
      admissionInfo: info.trim(),
      admissionRequirements: req.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 30),
    });
    await saveAdmission({ classes: list });
  }, "সংরক্ষণ হয়েছে। ওয়েবসাইটে এখনই দেখা যাবে।");

  return (
    <>
      <h1>ভর্তি</h1>
      <p className="muted">ভর্তির নিয়ম ও "যা যা লাগবে" এখানে বদলালে "পাতার লেখা" পেজেও বদলে যাবে।</p>

      <div className="card stack">
        <h2>ভর্তির তথ্য</h2>
        <label>ভর্তির নিয়ম ও বিস্তারিত<textarea rows={6} value={info} onChange={(e) => setInfo(e.target.value)} /></label>
        <label>যা যা লাগবে (প্রতি লাইনে একটি)<textarea rows={5} value={req} onChange={(e) => setReq(e.target.value)} /></label>
      </div>

      <ListEditor label="জামাত, বয়সসীমা ও বিষয়" items={classes} onChange={setClasses} addLabel="জামাত যোগ"
        fields={[
          { key: "name", label: "জামাতের নাম" },
          { key: "bornAfter", label: "এই তারিখের পরে জন্ম হতে হবে (যেমন 2013-01-01; ফাঁকা থাকলে সীমা নেই)" },
          { key: "exam", label: "পরীক্ষার ধরন", area: true },
          { key: "subjects", label: "বিষয় (প্রতি লাইনে একটি)", area: true },
          { key: "note", label: "শর্ত", area: true },
        ]} />

      <div className="savebar no-print">
        <button disabled={busy} onClick={save}>{busy ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}</button>
        {view}
      </div>
    </>
  );
}