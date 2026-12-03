"use client";
import { useEffect, useState } from "react";
import { addDoc, collection } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getClasses, getExams, getSettings, loadClassResults, publishClass, unpublishClass } from "@/lib/data";
import { toBn, toEn } from "@/lib/result.mjs";
import { Select, useAction } from "@/components/ui";
import { Marksheet, Tabulation } from "@/components/sheets";

export default function Exams() {
  const [exams, setExams] = useState([]);
  const [classes, setClasses] = useState([]);
  const [examId, setExamId] = useState("");
  const [name, setName] = useState("");
  const [session, setSession] = useState("");
  const [preview, setPreview] = useState(null);
  const [allSheets, setAllSheets] = useState(false);
  const { busy, run, view } = useAction();
  const load = async () => {
    const [e, c] = await Promise.all([getExams(), getClasses()]);
    setExams(e);
    setClasses(c);
  };
  useEffect(() => { run(load); }, []);
  const exam = exams.find((e) => e.id === examId);

  function add(event) {
    event.preventDefault();
    run(async () => {
      const year = toEn(session).replace(/\//g, "-");
      if (!name.trim() || !year) throw new Error("পরীক্ষার নাম ও শিক্ষাবর্ষ দিন।");
      await addDoc(collection(db, "exams"), { name: name.trim(), session: year, lockedClasses: [], publishedClasses: [] });
      setName("");
      await load();
    }, "পরীক্ষা তৈরি হয়েছে।");
  }

  const check = (cls) => run(async () => {
    setPreview(null);
    const settings = await getSettings();
    const data = await loadClassResults(exam, cls, settings);
    setAllSheets(false);
    setPreview({ cls, settings, ...data });
  });

  const change = (cls, publish) => {
    if (!confirm(publish ? `${cls.name}-এর ফলাফল প্রকাশ করবেন? নম্বর লক হয়ে যাবে।` : `${cls.name}-এর প্রকাশ বাতিল করবেন? নম্বর আবার বদলানো যাবে।`)) return;
    run(async () => {
      try { await (publish ? publishClass : unpublishClass)(exam, cls); }
      finally { await load(); }
    }, publish ? "ফলাফল প্রকাশ হয়েছে।" : "প্রকাশ বাতিল হয়েছে।");
  };

  const title = preview && `${preview.settings.madrasaName} — ${exam.name} (${toBn(exam.session)}) — ${preview.cls.name}`;

  return (
    <>
      <h1 className="no-print">পরীক্ষা ও প্রকাশ</h1>
      <form className="card row no-print" onSubmit={add}>
        <label>পরীক্ষার নাম<input value={name} onChange={(e) => setName(e.target.value)} placeholder="বার্ষিক পরীক্ষা" /></label>
        <label>শিক্ষাবর্ষ<input value={session} onChange={(e) => setSession(e.target.value)} placeholder="১৪৪৭-৪৮" /></label>
        <button disabled={busy}>তৈরি করুন</button>
      </form>
      <div className="card no-print">
        <Select label="পরীক্ষা বাছাই" value={examId} onChange={(v) => { setExamId(v); setPreview(null); }}
          options={exams.map((e) => ({ value: e.id, label: `${e.name} (${toBn(e.session)})` }))} />
        {exam && (
          <div className="scroll"><table>
            <thead><tr><th>জামাত</th><th>অবস্থা</th><th>কাজ</th></tr></thead>
            <tbody>{classes.map((c) => {
              const published = exam.publishedClasses?.includes(c.id);
              const locked = exam.lockedClasses?.includes(c.id);
              return (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td>{published ? "প্রকাশিত" : locked ? "লক (প্রকাশ অসম্পূর্ণ)" : "খোলা"}</td>
                  <td className="row">
                    <button className="secondary" disabled={busy} onClick={() => check(c)}>যাচাই</button>
                    {!published && <button disabled={busy} onClick={() => change(c, true)}>প্রকাশ</button>}
                    {(published || locked) && <button className="danger" disabled={busy} onClick={() => change(c, false)}>বাতিল</button>}
                  </td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </div>
      {view}
      {preview && exam && (
        <>
          <div className="row no-print">
            <button onClick={() => window.print()}>প্রিন্ট / PDF</button>
            <button className="secondary" onClick={() => setAllSheets(!allSheets)}>{allSheets ? "ফলাফল শিট দেখুন" : "সব মার্কশিট দেখুন"}</button>
          </div>
          {preview.missing.length > 0 && <div className="msg error no-print">নম্বর বাকি {toBn(preview.missing.length)}টি:{"\n"}{preview.missing.slice(0, 20).join("\n")}</div>}
          {allSheets
            ? preview.rows.map((r) => (
                <div key={r.studentId} style={{ breakAfter: "page" }}>
                  <Marksheet r={{ ...r, madrasaName: preview.settings.madrasaName, examName: exam.name, session: exam.session, className: preview.cls.name }} />
                </div>
              ))
            : <Tabulation title={title} subjects={preview.cls.subjects} rows={preview.rows} />}
          <p className="muted no-print">এটি বর্তমান নম্বর ও সেটিংস থেকে হিসাব করা। প্রকাশিত ফলাফল বদলাতে আগে বাতিল করে আবার প্রকাশ করুন।</p>
        </>
      )}
    </>
  );
}
