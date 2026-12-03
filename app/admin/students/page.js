"use client";
import { useEffect, useState } from "react";
import { deleteDoc, doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getClasses, getEnrollments, inBatches } from "@/lib/data";
import { parseStudentRows, toBn, toEn } from "@/lib/result.mjs";
import { Select, useAction } from "@/components/ui";

export default function Students() {
  const [classes, setClasses] = useState([]);
  const [session, setSession] = useState("");
  const [classId, setClassId] = useState("");
  const [list, setList] = useState(null);
  const [text, setText] = useState("");
  const [overwrite, setOverwrite] = useState(false);
  const { busy, run, view } = useAction();
  const year = toEn(session).replace(/\//g, "-");

  useEffect(() => { run(async () => setClasses(await getClasses())); }, []);
  useEffect(() => { setList(null); }, [year, classId]);

  const need = () => { if (!year || !classId) throw new Error("শিক্ষাবর্ষ ও জামাত দিন।"); };
  const load = async () => { need(); setList(await getEnrollments(year, classId)); };

  const importRows = () => run(async () => {
    need();
    const { rows, errors } = parseStudentRows(text);
    if (!rows.length && !errors.length) throw new Error("ছাত্রের তালিকা দিন।");
    const current = await getEnrollments(year, classId);
    const incoming = new Set(rows.map((r) => r.studentId));
    for (const r of rows) {
      const clash = current.find((c) => c.roll === r.roll && !incoming.has(c.studentId));
      if (clash) errors.push(`রোল ${toBn(r.roll)} আগে থেকেই ${clash.name}-এর`);
      const [student, enrolled] = await Promise.all([
        getDoc(doc(db, "students", r.studentId)),
        getDoc(doc(db, "enrollments", `${year}__${r.studentId}`)),
      ]);
      if (!overwrite && student.exists() && student.data().name !== r.name) errors.push(`আইডি ${r.studentId} আগে থেকেই "${student.data().name}" নামে আছে`);
      if (enrolled.exists() && enrolled.data().classId !== classId) errors.push(`আইডি ${r.studentId} এই বর্ষে অন্য জামাতে আছে`);
    }
    // তালিকার বাইরের পুরোনো ও নতুন রোল মিলিয়ে কোনো দ্বন্দ্ব থাকলে কিছুই সংরক্ষণ হবে না
    if (errors.length) throw new Error(errors.join("\n"));
    const writes = rows.flatMap((r) => [
      [doc(db, "students", r.studentId), { studentId: r.studentId, name: r.name, father: r.father, dob: r.dob }],
      [doc(db, "enrollments", `${year}__${r.studentId}`), { session: year, classId, studentId: r.studentId, roll: r.roll, name: r.name, father: r.father }],
    ]);
    await inBatches(writes, (b, [ref, data]) => b.set(ref, data));
    setText("");
    await load();
  }, "তালিকা সংরক্ষণ হয়েছে।");

  const remove = (s) => confirm(`${s.name}-কে এই বর্ষের তালিকা থেকে বাদ দেবেন?`) && run(async () => {
    await deleteDoc(doc(db, "enrollments", s.id));
    await load();
  });

  return (
    <>
      <h1>ছাত্র</h1>
      <div className="card row">
        <label>শিক্ষাবর্ষ<input value={session} onChange={(e) => setSession(e.target.value)} placeholder="১৪৪৭-৪৮" /></label>
        <Select label="জামাত" value={classId} onChange={setClassId} options={classes.map((c) => ({ value: c.id, label: c.name }))} />
        <button disabled={busy} onClick={() => run(load)}>তালিকা দেখুন</button>
      </div>
      <div className="card">
        <h2>ছাত্র যোগ করুন</h2>
        <p className="muted">এক্সেল থেকে কলামগুলো কপি করে পেস্ট করুন। ক্রম: আইডি, রোল, নাম, পিতার নাম, জন্মতারিখ। শিরোনামের লাইন দেবেন না।</p>
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={"1001, 1, আব্দুল্লাহ, আব্দুর রহমান, 2008-01-15"} />
        <label className="check"><input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />আগের আইডির নাম সংশোধন করতে দিন</label>
        <p><button disabled={busy} onClick={importRows}>{busy ? "অপেক্ষা করুন…" : "সংরক্ষণ"}</button></p>
      </div>
      {view}
      {list && (
        <div className="card scroll">
          <h2>মোট {toBn(list.length)} জন</h2>
          <table>
            <thead><tr><th>রোল</th><th>আইডি</th><th>নাম</th><th>পিতা</th><th></th></tr></thead>
            <tbody>{list.map((s) => (
              <tr key={s.id}><td>{toBn(s.roll)}</td><td>{s.studentId}</td><td>{s.name}</td><td>{s.father}</td>
                <td><button className="danger no-print" onClick={() => remove(s)}>বাদ</button></td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  );
}
