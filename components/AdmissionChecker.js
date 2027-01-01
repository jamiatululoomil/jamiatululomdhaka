"use client";

import { useEffect, useState } from "react";
import { loadAdmission } from "../lib/admission";
import { defaultAdmission } from "../lib/admissionData";
import { isEligible } from "../lib/eligibility";

const input = "mt-1 w-full rounded-lg border border-stone-300 bg-white p-2 text-stone-900";

export default function AdmissionChecker({ onChange }) {
  const [classes, setClasses] = useState(null);
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");

  useEffect(() => {
    loadAdmission()
      .then((d) => setClasses(d.classes))
      .catch((e) => {
        console.error(e);
        setClasses(defaultAdmission.classes);
      });
  }, []);

  const selected = classes?.find((c) => c.name === name);
  const needsDate = Boolean(selected?.bornAfter);
  const today = new Date().toLocaleDateString("en-CA");
  const validDate = birthDate >= "1950-01-01" && birthDate <= today;
  const eligible = selected
    ? !needsDate || (validDate ? isEligible(birthDate, selected.bornAfter) : null)
    : null;

  // আপনার ফর্ম এই তথ্য নিয়ে সাবমিট বাটন বন্ধ রাখতে পারবে।
  useEffect(() => {
    onChange?.({ className: name, birthDate: needsDate ? birthDate : "", eligible: eligible === true });
  }, [name, birthDate, needsDate, eligible, onChange]);

  if (!classes) return <p className="p-4 text-center">লোড হচ্ছে…</p>;

  return (
    <div className="rounded-xl border border-emerald-200 bg-white p-5 text-stone-900">
      <label className="block">
        জামাত বাছাই করুন
        <select className={input} value={name} onChange={(e) => setName(e.target.value)}>
          <option value="">-- জামাত --</option>
          {classes.map((c, i) => <option key={i} value={c.name}>{c.name}</option>)}
        </select>
      </label>

      {needsDate && (
        <label className="mt-4 block">
          জন্ম তারিখ (জন্ম সনদ অনুযায়ী)
          <input type="date" max={today} className={input} value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)} />
        </label>
      )}

      <div aria-live="polite">
        {eligible === false && (
          <p className="mt-4 rounded-lg bg-red-50 p-3 text-red-800">
            বয়স বেশি হওয়ায় এই জামাতে আবেদন করা যাবে না। জন্ম তারিখ{" "}
            {new Date(selected.bornAfter).toLocaleDateString("bn-BD", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}
            -এর পরে হতে হবে।
          </p>
        )}

        {eligible === true && (
          <div className="mt-4">
            {selected.exam && <p className="font-semibold text-emerald-900">{selected.exam}</p>}
            {selected.subjects && (
              <>
                <h3 className="mt-3 font-bold">পরীক্ষার বিষয় ও কিতাব</h3>
                <ul className="mt-1 list-disc pl-5 leading-8">
                  {selected.subjects.split("\n").filter(Boolean).map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              </>
            )}
            {selected.note && <p className="mt-3 whitespace-pre-line leading-8">{selected.note}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
