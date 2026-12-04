"use client";
import { useEffect, useState } from "react";
import { initializeApp, deleteApp } from "firebase/app";
import { createUserWithEmailAndPassword, getAuth, inMemoryPersistence, setPersistence, signOut } from "firebase/auth";
import { deleteDoc, doc, setDoc, updateDoc } from "firebase/firestore";
import { db, firebaseConfig } from "@/lib/firebase";
import { getAll } from "@/lib/data";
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

function TeacherCard({ teacher, onRemove, onUpdate }) {
  const [editMode, setEditMode] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [name, setName] = useState(teacher.name || "");
  const [phone, setPhone] = useState(teacher.phone || "");
  const [newPassword, setNewPassword] = useState("");
  const { busy, run, view } = useAction();

  // নাম ও ফোন আপডেট
  const handleSave = () => {
    run(async () => {
      await updateDoc(doc(db, "users", teacher.id), {
        name: name.trim(),
        phone: phone.trim(),
      });
      setEditMode(false);
      onUpdate();
    }, "শিক্ষকের তথ্য সংরক্ষণ হয়েছে।");
  };

  // অ্যাডমিন থেকে পাসওয়ার্ড রিসেট (২ নম্বর ফিচার)
  const handlePasswordReset = (e) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      alert("পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।");
      return;
    }

    run(async () => {
      const res = await fetch("/api/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: teacher.id, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "পাসওয়ার্ড রিসেট ব্যর্থ হয়েছে");

      setNewPassword("");
      setResetMode(false);
    }, "নতুন পাসওয়ার্ড সেট হয়েছে।");
  };

  return (
    <div className="card">
      {editMode ? (
        <div className="row" style={{ marginBottom: "12px" }}>
          <label>
            নাম
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            ফোন
            <input value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
        </div>
      ) : (
        <h2>
          {teacher.name} <span className="muted">{teacher.email}</span>
          {teacher.phone && <span className="muted"> | {teacher.phone}</span>}
        </h2>
      )}

      {/* পাসওয়ার্ড রিসেট ইনপুট বক্স */}
      {resetMode && (
        <form className="row" onSubmit={handlePasswordReset} style={{ marginTop: "10px", marginBottom: "10px" }}>
          <label>
            নতুন পাসওয়ার্ড (কমপক্ষে ৬)
            <input
              type="text"
              required
              minLength={6}
              placeholder="নতুন পাসওয়ার্ড লিখুন"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </label>
          <button type="submit" disabled={busy}>পাসওয়ার্ড আপডেট</button>
          <button type="button" className="danger" onClick={() => { setResetMode(false); setNewPassword(""); }}>বাতিল</button>
        </form>
      )}

      <p className="row" style={{ marginTop: "12px" }}>
        {editMode ? (
          <>
            <button disabled={busy} onClick={handleSave}>সংরক্ষণ করুন</button>
            <button className="danger" onClick={() => setEditMode(false)}>বাতিল</button>
          </>
        ) : (
          <>
            <button onClick={() => { setEditMode(true); setResetMode(false); }}>তথ্য এডিট</button>
            <button onClick={() => { setResetMode(!resetMode); setEditMode(false); }}>পাসওয়ার্ড রিসেট</button>
            <button className="danger" onClick={onRemove}>ডিলিট</button>
          </>
        )}
      </p>
      {view}
    </div>
  );
}

export default function Teachers() {
  const [teachers, setTeachers] = useState([]);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({ name: "", phone: "", password: "" });
  const { busy, run, view } = useAction();

  const load = async () => {
    const users = await getAll("users");
    setTeachers(users.filter((u) => u.role === "teacher"));
  };

  useEffect(() => {
    run(load);
  }, []);

  const field = (key) => ({
    value: form[key],
    onChange: (e) => setForm({ ...form, [key]: e.target.value }),
  });

  function add(e) {
    e.preventDefault();
    run(async () => {
      const cleanPhone = form.phone.trim();
      // ফোন নম্বর থেকে ডামি ইমেইল তৈরি (যেমন: 017...@juid.com)
      const email = `${cleanPhone}@juid.com`;
      const uid = await createAccount(email, form.password);

      await setDoc(doc(db, "users", uid), {
        name: form.name.trim(),
        phone: cleanPhone,
        email,
        role: "teacher",
      });

      setForm({ name: "", phone: "", password: "" });
      await load();
    }, "শিক্ষক যোগ হয়েছে।");
  }

  const remove = (t) => {
    if (confirm(`${t.name}-কে ডিলিট করবেন? (Firestore থেকে মুছে যাবে, ওয়েবসাইট থেকে সরবে)`)) {
      run(async () => {
        await deleteDoc(doc(db, "users", t.id));
        await load();
      }, "শিক্ষক ডিলিট হয়েছে।");
    }
  };

  // সার্চ ফিল্টার (নাম, ফোন বা ইমেইল অনুযায়ী)
  const filteredTeachers = teachers.filter((t) => {
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return (
      (t.name && t.name.toLowerCase().includes(q)) ||
      (t.phone && t.phone.includes(q)) ||
      (t.email && t.email.toLowerCase().includes(q))
    );
  });

  return (
    <>
      <h1>শিক্ষক</h1>

      {/* নতুন শিক্ষক যোগ করার ফর্ম */}
      <form className="card row" onSubmit={add}>
        <label>নাম<input required {...field("name")} /></label>
        <label>ফোন নম্বর<input type="tel" required placeholder="017..." {...field("phone")} /></label>
        <label>পাসওয়ার্ড (কমপক্ষে ৬)<input type="password" required minLength={6} autoComplete="new-password" {...field("password")} /></label>
        <button disabled={busy}>শিক্ষক যোগ</button>
      </form>
      {view}

      {/* সার্চ বার */}
      <div className="card" style={{ marginTop: "16px", marginBottom: "16px" }}>
        <input
          type="search"
          placeholder="নাম বা ফোন নম্বর দিয়ে শিক্ষক খুঁজুন..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ width: "100%" }}
        />
      </div>

      {/* শিক্ষকদের তালিকা */}
      {filteredTeachers.length === 0 ? (
        <p className="muted">কোনো শিক্ষক পাওয়া যায়নি।</p>
      ) : (
        filteredTeachers.map((t) => (
          <TeacherCard key={t.id} teacher={t} onRemove={() => remove(t)} onUpdate={load} />
        ))
      )}
    </>
  );
}