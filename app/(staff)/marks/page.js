"use client";
import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getClasses, getEnrollments, getExams, marksId, saveMarks } from "@/lib/data";
import { ABSENT, parseScore, toBn } from "@/lib/result.mjs";
import { Guard, useAuth } from "@/components/auth";
import { Select, useAction } from "@/components/ui";

function Entry({ exam, cls, subject }) {
  const [students, setStudents] = useState(null);
  const [inputs, setInputs] = useState({});
  const [previous, setPrevious] = useState({});
  const [dirty, setDirty] = useState(false);
  const { busy, run, view } = useAction();
  const locked = exam.lockedClasses?.includes(cls.id);

  useEffect(() => {
    run(async () => {
      const [list, snap] = await Promise.all([
        getEnrollments(exam.session, cls.id),
        getDoc(doc(db, "marks", marksId(exam.id, cls.id, subject.id))),
      ]);
      const scores = snap.data()?.scores || {};
      setPrevious(scores);
      setInputs(Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, v === ABSENT ? "অ" : String(v)])));
      setStudents(list);
    });
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = () => run(async () => {
    const scores = {};
    for (const s of students) {
      const value = parseScore(inputs[s.studentId], subject.full);
      if (value === undefined) throw new Error(`রোল ${toBn(s.roll)}-এর নম্বর ঠিক নেই।`);
      if (value !== null) scores[s.studentId] = value;
    }
    await saveMarks({ examId: exam.id, classId: cls.id, subjectId: subject.id, scores, previous });
    setPrevious(scores);
    setDirty(false);
  }, "নম্বর সংরক্ষণ হয়েছে।");

  const next = (e) => {
    if (e.key !== "Enter") return;
    const all = [...document.querySelectorAll("input[data-score]")];
    all[all.indexOf(e.target) + 1]?.focus();
  };

  if (!students) return view || <p>লোড হচ্ছে…</p>;
  if (!students.length) return <p className="msg">এই জামাতে কোনো ছাত্র নেই।</p>;

  return (
    <div className="card">
      <h2>{cls.name} — {subject.name} (পূর্ণ {toBn(subject.full)})</h2>
      {locked ? <p className="msg error">এই জামাতের নম্বর লক করা আছে।</p> : <p className="muted">অনুপস্থিত হলে "অ" বা A লিখুন। অন্য কিতাবে যাওয়ার আগে সংরক্ষণ করুন।</p>}
      <div className="scroll"><table>
        <thead><tr><th>রোল</th><th>নাম</th><th>নম্বর</th></tr></thead>
        <tbody>{students.map((s) => (
          <tr key={s.studentId}>
            <td>{toBn(s.roll)}</td><td>{s.name}</td>
            <td><input data-score className={`small ${parseScore(inputs[s.studentId], subject.full) === undefined ? "invalid" : ""}`}
              aria-label={`${s.name}-এর নম্বর`} disabled={locked} value={inputs[s.studentId] || ""} onKeyDown={next}
              onChange={(e) => { setInputs({ ...inputs, [s.studentId]: e.target.value }); setDirty(true); }} /></td>
          </tr>
        ))}</tbody>
      </table></div>
      <p><button disabled={busy || locked || !dirty} onClick={save}>সংরক্ষণ</button></p>
      {view}
    </div>
  );
}

function Marks() {
  const { profile } = useAuth();
  const [exams, setExams] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sel, setSel] = useState({ exam: "", cls: "", subject: "" });
  const { run, view } = useAction();

  useEffect(() => {
    run(async () => {
      const [e, c] = await Promise.all([getExams(), getClasses()]);
      setExams(e);
      setClasses(c);
    });
  }, []);

  const allowed = (c, s) => profile.role === "admin" || profile.assigned?.includes(`${c.id}__${s.id}`);
  const exam = exams.find((e) => e.id === sel.exam);
  const myClasses = classes.filter((c) => c.subjects?.some((s) => allowed(c, s)));

  // শিক্ষকের অধীনে থাকা সব কিতাবের সাথে পরীক্ষাগুলোর কম্বিনেশন তৈরি
  const myAssignedItems = exams.flatMap((e) =>
    myClasses.flatMap((c) =>
      c.subjects.filter((s) => allowed(c, s)).map((s) => ({ exam: e, cls: c, subject: s }))
    )
  );

  // লিস্ট থেকে ক্লিক করলে পরীক্ষা, জামাত ও কিতাব একসাথে সিলেক্ট হবে
  const selectFromList = (examItem, cls, subject) => {
    setSel({ exam: examItem.id, cls: cls.id, subject: subject.id });
    setTimeout(() => {
      document.querySelector(".entry-section")?.scrollIntoView({ behavior: "smooth" });
    }, 100);
  };

  const cls = myClasses.find((c) => c.id === sel.cls);
  const subjects = cls?.subjects.filter((s) => allowed(cls, s)) || [];
  const subject = subjects.find((s) => s.id === sel.subject);

  return (
    <>
      <h1>নম্বর এন্ট্রি</h1>

      {/* শিক্ষকের প্রোফাইল এবং পরীক্ষা সহ কিতাবের লিস্ট */}
      {profile && (
        <div className="card" style={{ marginBottom: "16px" }}>
          <h2>স্বাগতম, {profile.name || "শিক্ষক"}</h2>
          <p className="muted" style={{ marginBottom: "12px" }}>
            {profile.email && <>📧 {profile.email}</>} 
            {profile.phone && <> | 📞 {profile.phone}</>}
          </p>
          
          <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>আপনার অধীনে থাকা কিতাবসমূহ (নম্বর দিতে ক্লিক করুন):</h3>
          {myAssignedItems.length === 0 ? (
            <p className="msg error">আপনার নামে কোনো কিতাব এখনো বরাদ্দ করা হয়নি। অ্যাডমিনের সাথে যোগাযোগ করুন।</p>
          ) : (
            <div className="row" style={{ gap: "8px", flexWrap: "wrap" }}>
              {myAssignedItems.map(({ exam, cls, subject }, i) => {
                const isActive = sel.exam === exam.id && sel.cls === cls.id && sel.subject === subject.id;
                return (
                  <button 
                    key={`${exam.id}-${cls.id}-${subject.id}-${i}`} 
                    className={isActive ? "" : "secondary"}
                    style={{ padding: "6px 12px", fontSize: "0.9rem", textAlign: "left" }}
                    onClick={() => selectFromList(exam, cls, subject)}
                  >
                    <div style={{ fontSize: "0.75rem", opacity: 0.8, marginBottom: "2px" }}>{exam.name} ({toBn(exam.session)})</div>
                    <b>{cls.name}</b> - {subject.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="card row">
        <Select label="পরীক্ষা" value={sel.exam} onChange={(v) => setSel({ ...sel, exam: v, cls: "", subject: "" })} options={exams.map((e) => ({ value: e.id, label: `${e.name} (${toBn(e.session)})` }))} />
        <Select label="জামাত" value={sel.cls} onChange={(v) => setSel({ ...sel, cls: v, subject: "" })} options={myClasses.map((c) => ({ value: c.id, label: c.name }))} />
        <Select label="কিতাব" value={sel.subject} onChange={(v) => setSel({ ...sel, subject: v })} options={subjects.map((s) => ({ value: s.id, label: s.name }))} />
      </div>
      {view}
      <div className="entry-section">
        {exam && cls && subject && <Entry key={`${exam.id}-${cls.id}-${subject.id}`} exam={exam} cls={cls} subject={subject} />}
      </div>
    </>
  );
}

export default function MarksPage() {
  return <Guard><Marks /></Guard>;
}