"use client";
import { useEffect, useState } from "react";
import { addTeachers, deleteTeacher, getTeachers, seedHome, updateTeacher } from "@/lib/home";
import { toBn } from "@/lib/result.mjs";

export default function UstadAdmin() {
  const [list, setList] = useState([]);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => getTeachers().then(setList).catch((e) => setMsg(e.message));
  useEffect(() => { load(); }, []);

  const run = async (job, done) => {
    setBusy(true);
    try { await job(); setMsg(done); await load(); } catch (e) { setMsg(`হয়নি: ${e.message}`); }
    setBusy(false);
  };

  const add = () => {
    const start = Math.max(0, ...list.map((t) => t.order || 0));
    const rows = text.split("\n").map((l) => l.split("|").map((x) => x.trim())).filter(([name]) => name);
    if (!rows.length) return;
    run(async () => {
      await addTeachers(rows.map(([name, designation = "", photo = ""], i) => ({ name, designation, photo, order: start + i + 1 })));
      setText("");
    }, `${toBn(rows.length)} জন যোগ হয়েছে।`);
  };

  const save = (t, key, value) => value !== String(t[key] ?? "") && run(() => updateTeacher(t.id, { [key]: key === "order" ? Number(value) : value }), "সংরক্ষণ হয়েছে।");

  return (
    <>
      <h1>উস্তাদগণের তালিকা ({toBn(list.length)} জন)</h1>
      {msg && <p className="msg" role="status">{msg}</p>}
      <div className="card stack">
        <label>প্রতি লাইনে একজন: নাম | পদবি | ছবির লিংক (ঐচ্ছিক)
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="মাওলানা ... | উস্তাদ" />
        </label>
        <div className="row">
          <button disabled={busy} onClick={add}>যোগ করুন</button>
          <button className="secondary" disabled={busy} onClick={() => run(seedHome, "প্রাথমিক তথ্য যোগ হয়েছে।")}>হোম পেজের প্রাথমিক তথ্য যোগ করুন</button>
        </div>
      </div>
      <div className="scroll">
        <table>
          <thead><tr><th>ক্রম</th><th>নাম</th><th>পদবি</th><th>ছবির লিংক</th><th></th></tr></thead>
          <tbody>
            {list.map((t) => (
              <tr key={t.id}>
                {["order", "name", "designation", "photo"].map((k) => (
                  <td key={k}><input className={k === "order" ? "small" : ""} type={k === "order" ? "number" : "text"} defaultValue={t[k] ?? ""} aria-label={k} onBlur={(e) => save(t, k, e.target.value.trim())} /></td>
                ))}
                <td><button className="danger" disabled={busy} onClick={() => confirm(`${t.name} মুছবেন?`) && run(() => deleteTeacher(t.id), "মুছে ফেলা হয়েছে।")}>মুছুন</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
