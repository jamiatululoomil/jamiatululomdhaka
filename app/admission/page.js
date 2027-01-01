"use client";

import { useEffect, useState } from "react";
import { loadAdmission } from "../../lib/admission";
import { defaultAdmission } from "../../lib/admissionData";

export default function AdmissionPage() {
  const [data, setData] = useState(null);

  useEffect(() => {
    loadAdmission().then(setData).catch((e) => {
      console.error(e);
      setData(defaultAdmission);
    });
  }, []);

  if (!data) return <p className="p-10 text-center">লোড হচ্ছে…</p>;

  const facts = [
    ["ভর্তি শুরু", data.startDate],
    ["আবেদনের শেষ তারিখ", data.deadline],
    ["ভর্তির সময় মোট জমা", data.admissionFee],
    ["মাসিক প্রদেয়", data.monthlyFee],
  ].filter(([, v]) => v);

  return (
    <main className="min-h-screen bg-stone-50 text-stone-900">
      <header className="bg-emerald-900 px-4 py-12 text-center text-white">
        <h1 className="text-3xl font-bold sm:text-4xl">{data.title}</h1>
      </header>

      <div className="mx-auto max-w-3xl px-4 py-8">
        <dl className="grid gap-3 sm:grid-cols-2">
          {facts.map(([label, value]) => (
            <div key={label} className="rounded-xl border border-emerald-200 bg-white p-4">
              <dt className="text-sm text-emerald-800">{label}</dt>
              <dd className="mt-1 text-lg font-semibold">{value}</dd>
            </div>
          ))}
        </dl>

        {data.sections.map((s, i) => (
          <section key={i} className="mt-6 rounded-xl border border-stone-200 bg-white p-5">
            <h2 className="mb-3 text-xl font-bold text-emerald-900">{s.heading}</h2>
            <p className="whitespace-pre-line leading-8">{s.body}</p>
          </section>
        ))}
      </div>
    </main>
  );
}
