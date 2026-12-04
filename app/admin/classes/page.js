"use client";
import { useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getClasses } from "@/lib/data";
import { toEn } from "@/lib/result.mjs";
import { useAction } from "@/components/ui";

function ClassCard({ cls, onDeleted }) {
  const [name, setName] = useState(cls.name);
  const [subjects, setSubjects] = useState(cls.subjects || []);
  const { busy, run, view } = useAction();
  const edit = (i, key, value) => setSubjects(subjects.map((s, j) => (j === i ? { ...s, [key]: value } : s)));

  const save = () => run(async () => {
    const clean = subjects.map((s) => ({
      id: s.id,
      name: s.name.trim(),
      full: Number(toEn(s.full)),
      pass: Number(toEn(s.pass) || NaN),
    }));
    if (!name.trim() || clean.some((s) => !s.name || !(s.full > 0) || !(s.pass >= 0 && s.pass <= s.full))) {
      throw new Error("নাম, পূর্ণ নম্বর ও পাস নম্বর ঠিকমতো দিন।");
    }
    await updateDoc(doc(db, "classes", cls.id), { name: name.trim(), subjects: clean });
  }, "সংরক্ষণ হয়েছে।");

  const removeClass = () => {
    if (!confirm(`"${cls.name}" জামাতটি স্থায়ীভাবে ডিলিট করবেন?`)) return;
    run(async () => {
      await deleteDoc(doc(db, "classes", cls.id));
      await onDeleted();
    }, "জামাত ডিলিট হয়েছে।");
  };

  return (
    <div className="card">
      <label>জামাতের নাম<input value={name} onChange={(e) => setName(e.target.value)} /></label>
      {subjects.map((s, i) => (
        <div className="row" key={s.id}>
          <label>কিতাব<input value={s.name} onChange={(e) => edit(i, "name", e.target.value)} /></label>
          <label>পূর্ণ<input className="small" value={s.full} onChange={(e) => edit(i, "full", e.target.value)} /></label>
          <label>পাস<input className="small" value={s.pass} onChange={(e) => edit(i, "pass", e.target.value)} /></label>
          <button
            className="danger"
            onClick={() => confirm("কিতাবটি বাদ দেবেন? এর নম্বর আর হিসাবে আসবে না।") && setSubjects(subjects.filter((_, j) => j !== i))}
          >
            বাদ
          </button>
        </div>
      ))}
      <p className="row">
        <button
          className="secondary"
          onClick={() => setSubjects([...subjects, { id: Math.random().toString(36).slice(2, 10), name: "", full: 100, pass: 35 }])}
        >
          + কিতাব
        </button>
        <button disabled={busy} onClick={save}>সংরক্ষণ</button>
        <button className="danger" disabled={busy} onClick={removeClass}>জামাত ডিলিট</button>
      </p>
      {view}
    </div>
  );
}

export default function Classes() {
  const [classes, setClasses] = useState([]);
  const [name, setName] = useState("");
  const { busy, run, view } = useAction();
  const load = async () => setClasses(await getClasses());
  useEffect(() => { run(load); }, []);

  function add(e) {
    e.preventDefault();
    run(async () => {
      if (!name.trim()) throw new Error("জামাতের নাম দিন।");
      await addDoc(collection(db, "classes"), { name: name.trim(), order: Date.now(), subjects: [] });
      setName("");
      await load();
    });
  }

  return (
    <>
      <h1>জামাত ও কিতাব</h1>
      <form className="card row" onSubmit={add}>
        <label>নতুন জামাত<input value={name} onChange={(e) => setName(e.target.value)} placeholder="যেমন: শরহে বেকায়া" /></label>
        <button disabled={busy}>যোগ করুন</button>
      </form>
      {view}
      {classes.map((c) => <ClassCard key={c.id} cls={c} onDeleted={load} />)}
    </>
  );
}