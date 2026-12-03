"use client";
import { useEffect, useState } from "react";
import { initializeApp, deleteApp } from "firebase/app";
import { createUserWithEmailAndPassword, getAuth, inMemoryPersistence, setPersistence, signOut } from "firebase/auth";
import { deleteDoc, doc, setDoc, updateDoc } from "firebase/firestore";
import { db, firebaseConfig } from "@/lib/firebase";
import { getAll, getClasses } from "@/lib/data";
import { useAction } from "@/components/ui";

// আলাদা অ্যাপ দিয়ে অ্যাকাউন্ট খোলা হয়, যাতে অ্যাডমিন লগআউট না হন
async function createAccount(email, password) {
  const temp = initializeApp(firebaseConfig, `temp-${Date.now()}`);
  try {
    const tempAuth = getAuth(temp);
    await setPersistence(tempAuth, inMemoryPersistence);
    const { user } = await createUserWithEmailAndPassword(tempAuth, email, password);
    await signOut(tempAuth);
    return user.uid;
  } finally {
    await deleteApp(temp);
  }
}

function TeacherCard({ teacher, classes, onRemove }) {
  const [assigned, setAssigned] = useState(teacher.assigned || []);
  const { busy, run, view } = useAction();
  const toggle = (key) => setAssigned(assigned.includes(key) ? assigned.filter((k) => k !== key) : [...assigned, key]);
  return (
    <div className="card">
      <h2>{teacher.name} <span className="muted">{teacher.email}</span></h2>
      {classes.map((c) => (
        <div className="row" key={c.id}>
          <b>{c.name}:</b>
          {(c.subjects || []).map((s) => {
            const key = `${c.id}__${s.id}`;
            return <label className="check" key={key}><input type="checkbox" checked={assigned.includes(key)} onChange={() => toggle(key)} />{s.name}</label>;
          })}
        </div>
      ))}
      <p className="row">
        <button disabled={busy} onClick={() => run(() => updateDoc(doc(db, "users", teacher.id), { assigned }), "সংরক্ষণ হয়েছে।")}>কিতাব সংরক্ষণ</button>
        <button className="danger" onClick={onRemove}>অনুমতি বাতিল</button>
      </p>
      {view}
    </div>
  );
}

export default function Teachers() {
  const [teachers, setTeachers] = useState([]);
  const [classes, setClasses] = useState([]);
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const { busy, run, view } = useAction();
  const load = async () => {
    const [users, c] = await Promise.all([getAll("users"), getClasses()]);
    setTeachers(users.filter((u) => u.role === "teacher"));
    setClasses(c);
  };
  useEffect(() => { run(load); }, []);
  const field = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });

  function add(e) {
    e.preventDefault();
    run(async () => {
      const email = form.email.trim();
      const uid = await createAccount(email, form.password);
      await setDoc(doc(db, "users", uid), { name: form.name.trim(), email, role: "teacher", assigned: [] });
      setForm({ name: "", email: "", password: "" });
      await load();
    }, "শিক্ষক যোগ হয়েছে। নিচে তাঁর কিতাব বাছাই করুন।");
  }

  const remove = (t) => confirm(`${t.name}-এর অনুমতি বাতিল করবেন?`) && run(async () => {
    await deleteDoc(doc(db, "users", t.id));
    await load();
  });

  return (
    <>
      <h1>শিক্ষক</h1>
      <form className="card row" onSubmit={add}>
        <label>নাম<input required {...field("name")} /></label>
        <label>ইমেইল<input type="email" required {...field("email")} /></label>
        <label>পাসওয়ার্ড (কমপক্ষে ৬)<input type="password" required minLength={6} autoComplete="new-password" {...field("password")} /></label>
        <button disabled={busy}>শিক্ষক যোগ</button>
      </form>
      {view}
      {teachers.map((t) => <TeacherCard key={t.id} teacher={t} classes={classes} onRemove={() => remove(t)} />)}
    </>
  );
}
