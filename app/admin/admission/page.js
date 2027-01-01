"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth, loadAdmission, saveAdmission } from "../../../lib/admission";

const fields = [
  ["title", "শিরোনাম"],
  ["startDate", "ভর্তি শুরুর তারিখ"],
  ["deadline", "আবেদনের শেষ তারিখ"],
  ["admissionFee", "ভর্তির সময় মোট জমা"],
  ["monthlyFee", "মাসিক প্রদেয়"],
];
const input = "mt-1 w-full rounded-lg border border-stone-300 bg-white p-2";

export default function AdminAdmissionPage() {
  const [user, setUser] = useState(undefined);
  const [data, setData] = useState(null);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => onAuthStateChanged(auth(), setUser), []);

  useEffect(() => {
    if (!user) return;
    // লোড ব্যর্থ হলে ফর্ম দেখানো হয় না, যাতে পুরোনো তথ্য সেভ হয়ে না যায়।
    loadAdmission().then(setData).catch(() => setStatus("তথ্য লোড করা যায়নি। পেজটি রিফ্রেশ করুন।"));
  }, [user]);

  if (user === undefined) return <p className="p-10 text-center">লোড হচ্ছে…</p>;
  if (!user) return <p className="p-10 text-center">আগে অ্যাডমিন হিসেবে লগইন করুন।</p>;
  if (!data) return <p className="p-10 text-center">{status || "লোড হচ্ছে…"}</p>;

  const set = (patch) => { setData({ ...data, ...patch }); setStatus(""); };
  const setSection = (i, patch) =>
    set({ sections: data.sections.map((s, n) => (n === i ? { ...s, ...patch } : s)) });
  const move = (i, step) => {
    const list = [...data.sections];
    [list[i], list[i + step]] = [list[i + step], list[i]];
    set({ sections: list });
  };
  const remove = (i) => {
    if (window.confirm("এই অংশটি মুছে ফেলবেন?"))
      set({ sections: data.sections.filter((_, n) => n !== i) });
  };

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await saveAdmission(data);
      setStatus("সেভ হয়েছে।");
    } catch (err) {
      console.error(err);
      setStatus(err.code === "permission-denied" ? "আপনার সেভ করার অনুমতি নেই।" : "সেভ হয়নি। আবার চেষ্টা করুন।");
    }
    setSaving(false);
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold">ভর্তি পেজ সম্পাদনা</h1>
      <a href="/admission" target="_blank" className="text-emerald-700 underline">পেজটি দেখুন</a>

      {fields.map(([key, label]) => (
        <label key={key} className="mt-4 block">
          {label}
          <input className={input} value={data[key]} onChange={(e) => set({ [key]: e.target.value })} />
        </label>
      ))}

      {data.sections.map((s, i) => (
        <fieldset key={i} className="mt-6 rounded-xl border border-stone-200 p-4">
          <input aria-label="অংশের শিরোনাম" className={input + " font-bold"} value={s.heading}
            onChange={(e) => setSection(i, { heading: e.target.value })} />
          <textarea aria-label="বিবরণ" rows={8} className={input} value={s.body}
            onChange={(e) => setSection(i, { body: e.target.value })} />
          <div className="mt-2 flex gap-4 text-sm">
            <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="disabled:opacity-30">↑ উপরে</button>
            <button type="button" disabled={i === data.sections.length - 1} onClick={() => move(i, 1)} className="disabled:opacity-30">↓ নিচে</button>
            <button type="button" onClick={() => remove(i)} className="text-red-700">মুছুন</button>
          </div>
        </fieldset>
      ))}

      <button type="button" className="mt-4 underline"
        onClick={() => set({ sections: [...data.sections, { heading: "", body: "" }] })}>
        + নতুন অংশ যোগ করুন
      </button>

      <div className="sticky bottom-0 mt-6 flex items-center gap-4 bg-white py-3">
        <button disabled={saving} className="rounded-lg bg-emerald-800 px-6 py-2 text-white disabled:opacity-50">
          {saving ? "সেভ হচ্ছে…" : "সেভ করুন"}
        </button>
        <span role="status">{status}</span>
      </div>
    </form>
  );
}
