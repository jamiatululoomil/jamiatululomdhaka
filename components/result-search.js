"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getClasses, getExams, resultId } from "@/lib/data";
import { toBn, toEn } from "@/lib/result.mjs";
import { Select, useAction } from "@/components/ui";
import { Marksheet } from "@/components/sheets";

const DENIED = "ফলাফল আনার অনুমতি নেই। Firebase-এ Firestore Rules প্রকাশ (Publish) করা আছে কিনা দেখুন।";

// compact = হোম পেজের ছোট ফর্ম (ফলাফল পেজে নিয়ে যায়), নইলে পুরো ফলাফল দেখায়
export default function ResultSearch({ compact = false }) {
  const router = useRouter();
  const [exams, setExams] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [examId, setExamId] = useState("");
  const [classId, setClassId] = useState("");
  const [roll, setRoll] = useState("");
  const [result, setResult] = useState(null);
  const { busy, run, view } = useAction(DENIED);

  async function fetchResult(e, c, r) {
    if (!e || !c || !/^\d+$/.test(r)) throw new Error("পরীক্ষা, জামাত ও রোল নম্বর দিন।");
    const snap = await getDoc(doc(db, "results", resultId(e, c, r)));
    if (!snap.exists()) throw new Error("এই রোলের ফলাফল পাওয়া যায়নি। পরীক্ষা, জামাত ও রোল আবার মিলিয়ে দেখুন।");
    setResult(snap.data());
  }

  useEffect(() => {
    run(async () => {
      const [e, c] = await Promise.all([getExams(), getClasses()]);
      const published = e.filter((x) => x.publishedClasses?.length);
      setExams(published);
      setClasses(c);
      if (published.length === 1) setExamId(published[0].id);
      setLoaded(true);
      if (!compact) {
        const q = new URLSearchParams(window.location.search);
        const qe = q.get("exam"), qc = q.get("class"), qr = toEn(q.get("roll") || "");
        if (qe && qc && qr) {
          setExamId(qe); setClassId(qc); setRoll(qr);
          await fetchResult(qe, qc, qr);
        }
      }
    });
  }, []);

  const exam = exams.find((e) => e.id === examId);
  const classOptions = classes.filter((c) => exam?.publishedClasses.includes(c.id));
  useEffect(() => {
    if (!classId && classOptions.length === 1) setClassId(classOptions[0].id);
  }, [examId, classes]);

  function submit(event) {
    event.preventDefault();
    const r = toEn(roll);
    if (compact) {
      if (!examId || !classId || !/^\d+$/.test(r)) return run(async () => { throw new Error("পরীক্ষা, জামাত ও রোল নম্বর দিন।"); });
      return router.push(`/result?exam=${examId}&class=${classId}&roll=${r}`);
    }
    setResult(null);
    run(async () => {
      await fetchResult(examId, classId, r);
      window.history.replaceState(null, "", `?exam=${examId}&class=${classId}&roll=${r}`);
    });
  }

  return (
    <>
      <form className={compact ? "stack" : "card row no-print"} onSubmit={submit}>
        <Select label="পরীক্ষা" value={examId} onChange={(v) => { setExamId(v); setClassId(""); setResult(null); }}
          options={exams.map((e) => ({ value: e.id, label: `${e.name} (${toBn(e.session)})` }))} />
        <Select label="জামাত" value={classId} onChange={(v) => { setClassId(v); setResult(null); }}
          options={classOptions.map((c) => ({ value: c.id, label: c.name }))} />
        <label>রোল নম্বর<input className={compact ? "" : "small"} inputMode="numeric" value={roll} onChange={(e) => setRoll(e.target.value)} /></label>
        <button disabled={busy}>{busy ? "অপেক্ষা করুন…" : "ফলাফল দেখুন"}</button>
      </form>
      {view}
      {loaded && !exams.length && <p className="msg no-print">এখনো কোনো পরীক্ষার ফলাফল প্রকাশ করা হয়নি।</p>}
      {result && (
        <>
          <Marksheet r={result} />
          <p className="no-print"><button onClick={() => window.print()}>প্রিন্ট / PDF</button></p>
        </>
      )}
    </>
  );
}
