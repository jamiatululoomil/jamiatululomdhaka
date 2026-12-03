"use client";
import { useEffect, useState } from "react";
import { doc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getSettings } from "@/lib/data";
import { toEn } from "@/lib/result.mjs";
import { useAction } from "@/components/ui";

export default function Settings() {
  const [s, setS] = useState(null);
  const { busy, run, view } = useAction();
  useEffect(() => { run(async () => setS(await getSettings())); }, []);
  if (!s) return view || <p>লোড হচ্ছে…</p>;

  const setGrade = (i, key, value) => setS({ ...s, grades: s.grades.map((g, j) => (j === i ? { ...g, [key]: value } : g)) });

  const save = () => run(async () => {
    const grades = s.grades.map((g) => ({ name: g.name.trim(), min: Number(toEn(g.min) || NaN) }));
    if (!grades.length || grades.some((g) => !g.name || !(g.min >= 0 && g.min <= 100))) throw new Error("প্রতিটি বিভাগের নাম ও ০–১০০ এর মধ্যে নম্বর দিন।");
    const zimniMax = Number(toEn(s.zimniMax) || 0);
    if (!Number.isInteger(zimniMax) || zimniMax < 0) throw new Error("যিমনীর সংখ্যা ঠিক নেই।");
    await setDoc(doc(db, "settings", "main"), { madrasaName: s.madrasaName.trim(), grades, zimniMax });
  }, "সংরক্ষণ হয়েছে।");

  return (
    <>
      <h1>সেটিংস</h1>
      <div className="card">
        <label>মাদরাসার নাম<input value={s.madrasaName} onChange={(e) => setS({ ...s, madrasaName: e.target.value })} /></label>
        <h2>বিভাগ (গড় নম্বর অনুযায়ী)</h2>
        {s.grades.map((g, i) => (
          <div className="row" key={i}>
            <label>বিভাগ<input value={g.name} onChange={(e) => setGrade(i, "name", e.target.value)} /></label>
            <label>সর্বনিম্ন গড়<input className="small" value={g.min} onChange={(e) => setGrade(i, "min", e.target.value)} /></label>
            <button className="danger" onClick={() => setS({ ...s, grades: s.grades.filter((_, j) => j !== i) })}>বাদ</button>
          </div>
        ))}
        <p><button className="secondary" onClick={() => setS({ ...s, grades: [...s.grades, { name: "", min: "" }] })}>+ বিভাগ</button></p>
        <label>সর্বোচ্চ কয়টি কিতাবে ফেল করলে "যিমনী" (০ = বন্ধ)
          <input className="small" value={s.zimniMax} onChange={(e) => setS({ ...s, zimniMax: e.target.value })} />
        </label>
        <p><button disabled={busy} onClick={save}>সংরক্ষণ</button></p>
        {view}
      </div>
    </>
  );
}
