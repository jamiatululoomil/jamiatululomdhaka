"use client";
import { useEffect, useState } from "react";
import { collection, addDoc, deleteDoc, doc, getDocs, query, orderBy } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getAll } from "@/lib/data";
import { Guard, useAuth } from "@/components/auth";
import { useAction } from "@/components/ui";

const BN = "০১২৩৪৫৬৭৮৯";
const toBn = (v) => String(v ?? "").replace(/[0-9]/g, (d) => BN[d]);

// ========================
// ১. পরীক্ষার সূচি ফর্ম
// ========================
function ScheduleForm({ onSave, onCancel }) {
  const [data, setData] = useState({ examName: "", session: "", date: "", classId: "", subject: "", timeFrom: "", timeTo: "" });
  const { busy, run, view } = useAction();
  const field = (key) => ({ value: data[key], onChange: (e) => setData({ ...data, [key]: e.target.value }) });

  const handleSubmit = (e) => {
    e.preventDefault();
    run(async () => {
      await onSave(data);
      setData({ examName: "", session: "", date: "", classId: "", subject: "", timeFrom: "", timeTo: "" });
    }, "পরীক্ষার সূচি যোগ হয়েছে।");
  };

  return (
    <form className="card" onSubmit={handleSubmit} style={{ display: "grid", gap: "10px" }}>
      <h3>নতুন পরীক্ষার সূচি</h3>
      <div className="row">
        <label>পরীক্ষার নাম<input required {...field("examName")} placeholder="যেমন: বার্ষিক পরীক্ষা" /></label>
        <label>সেশন<input required {...field("session")} placeholder="যেমন: ১৪৪৭-৪৮" /></label>
      </div>
      <div className="row">
        <label>তারিখ<input type="date" required {...field("date")} /></label>
        <label>জামাত / ক্লাস<input required {...field("classId")} placeholder="যেমন: মিয়ান" /></label>
        <label>কিতাব / বিষয়<input required {...field("subject")} placeholder="যেমন: সরা" /></label>
      </div>
      <div className="row">
        <label>শুরুর সময়<input required {...field("timeFrom")} placeholder="যেমন: সকাল ৯:০০" /></label>
        <label>শেষের সময়<input required {...field("timeTo")} placeholder="যেমন: দুপুর ১২:০০" /></label>
      </div>
      <div className="row">
        <button disabled={busy}>সংরক্ষণ করুন</button>
        <button type="button" className="danger" onClick={onCancel}>বাতিল</button>
      </div>
      {view}
    </form>
  );
}

// ========================
// ২. দায়িত্ব সূচি ফর্ম
// ========================
function DutyForm({ teachers, onSave, onCancel }) {
  const [data, setData] = useState({ date: "", hall: "", nengran: "", provost: "" });
  const { busy, run, view } = useAction();
  const field = (key) => ({ value: data[key], onChange: (e) => setData({ ...data, [key]: e.target.value }) });

  const handleSubmit = (e) => {
    e.preventDefault();
    run(async () => {
      await onSave(data);
      setData({ date: "", hall: "", nengran: "", provost: "" });
    }, "দায়িত্ব সূচি যোগ হয়েছে।");
  };

  return (
    <form className="card" onSubmit={handleSubmit} style={{ display: "grid", gap: "10px" }}>
      <h3>নতুন দায়িত্ব সূচি</h3>
      <div className="row">
        <label>তারিখ<input type="date" required {...field("date")} /></label>
        <label>হল / কেন্দ্র<input required {...field("hall")} placeholder="যেমন: হল নং ১ / মিয়ান জামাত" /></label>
      </div>
      <div className="row">
        <label>
          নেগরান (পরিদর্শক)
          <select required {...field("nengran")}>
            <option value="">-- নির্বাচন করুন --</option>
            {teachers.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
          </select>
        </label>
        <label>
          প্রধান (সভাপতি/কেন্দ্র প্রধান)
          <select required {...field("provost")}>
            <option value="">-- নির্বাচন করুন --</option>
            {teachers.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
          </select>
        </label>
      </div>
      <div className="row">
        <button disabled={busy}>সংরক্ষণ করুন</button>
        <button type="button" className="danger" onClick={onCancel}>বাতিল</button>
      </div>
      {view}
    </form>
  );
}

// ========================
// মূল পেজ
// ========================
function RoutinePage() {
  const { profile } = useAuth();
  const [activeTab, setActiveTab] = useState("schedule"); // "schedule" বা "duty"
  const [schedules, setSchedules] = useState([]);
  const [duties, setDuties] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const { run, view } = useAction();

  const load = async () => {
    const [sSnap, dSnap, users] = await Promise.all([
      getDocs(query(collection(db, "exam-schedules"), orderBy("date", "asc"))),
      getDocs(query(collection(db, "exam-duties"), orderBy("date", "asc"))),
      getAll("users")
    ]);
    setSchedules(sSnap.docs.map(d => ({ id: d.id, ...d.data() })));
    setDuties(dSnap.docs.map(d => ({ id: d.id, ...d.data() })));
    setTeachers(users.filter(u => u.role === "teacher"));
  };

  useEffect(() => { run(load); }, []);

  const handleSaveSchedule = async (data) => {
    await addDoc(collection(db, "exam-schedules"), { ...data, createdAt: new Date() });
    setShowForm(false); await load();
  };
  const handleSaveDuty = async (data) => {
    await addDoc(collection(db, "exam-duties"), { ...data, createdAt: new Date() });
    setShowForm(false); await load();
  };

  const handleDelete = (colName, id) => {
    if (!confirm("এই তথ্যটি মুছে ফেলবেন?")) return;
    run(async () => {
      await deleteDoc(doc(db, colName, id));
      await load();
    }, "মুছে ফেলা হয়েছে।");
  };

  return (
    <>
      <h1>পরীক্ষার রুটিন ও দায়িত্ব</h1>

      {/* ট্যাব বাটন */}
      <div className="row" style={{ marginBottom: "16px", borderBottom: "2px solid #eee", paddingBottom: "8px" }}>
        <button 
          className={activeTab === "schedule" ? "" : "secondary"} 
          onClick={() => { setActiveTab("schedule"); setShowForm(false); }}
        >
          📅 পরীক্ষার সূচি
        </button>
        <button 
          className={activeTab === "duty" ? "" : "secondary"} 
          onClick={() => { setActiveTab("duty"); setShowForm(false); }}
        >
          👮 দায়িত্ব সূচি (নেগরান)
        </button>
      </div>

      {/* অ্যাডমিন অ্যাকশন */}
      {profile.role === "admin" && (
        <div className="row" style={{ marginBottom: "16px" }}>
          <button onClick={() => setShowForm(!showForm)}>
            {showForm ? "ফর্ম বন্ধ করুন" : `+ নতুন ${activeTab === "schedule" ? "সূচি" : "দায়িত্ব"} যোগ করুন`}
          </button>
        </div>
      )}

      {/* ফর্ম */}
      {showForm && profile.role === "admin" && activeTab === "schedule" && (
        <ScheduleForm onSave={handleSaveSchedule} onCancel={() => setShowForm(false)} />
      )}
      {showForm && profile.role === "admin" && activeTab === "duty" && (
        <DutyForm teachers={teachers} onSave={handleSaveDuty} onCancel={() => setShowForm(false)} />
      )}

      {/* ১. পরীক্ষার সূচি টেবিল */}
      {activeTab === "schedule" && (
        schedules.length === 0 ? <p className="msg">কোনো পরীক্ষার সূচি যোগ করা হয়নি।</p> : (
          <div className="card" style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
              <thead>
                <tr style={{ borderBottom: "2px solid #ddd" }}>
                  <th style={{ padding: "8px" }}>তারিখ</th>
                  <th style={{ padding: "8px" }}>পরীক্ষা</th>
                  <th style={{ padding: "8px" }}>জামাত</th>
                  <th style={{ padding: "8px" }}>কিতাব</th>
                  <th style={{ padding: "8px" }}>সময়</th>
                  {profile.role === "admin" && <th style={{ padding: "8px" }}>অ্যাকশন</th>}
                </tr>
              </thead>
              <tbody>
                {schedules.map((r) => (
                  <tr key={r.id} style={{ borderBottom: "1px solid #eee" }}>
                    <td style={{ padding: "8px" }}>{toBn(r.date)}</td>
                    <td style={{ padding: "8px" }}>{r.examName} ({r.session})</td>
                    <td style={{ padding: "8px" }}>{r.classId}</td>
                    <td style={{ padding: "8px" }}>{r.subject}</td>
                    <td style={{ padding: "8px" }}>{r.timeFrom} - {r.timeTo}</td>
                    {profile.role === "admin" && (
                      <td style={{ padding: "8px" }}>
                        <button className="danger" onClick={() => handleDelete("exam-schedules", r.id)}>ডিলিট</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* ২. দায়িত্ব সূচি টেবিল */}
      {activeTab === "duty" && (
        duties.length === 0 ? <p className="msg">কোনো দায়িত্ব সূচি যোগ করা হয়নি।</p> : (
          <div className="card" style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
              <thead>
                <tr style={{ borderBottom: "2px solid #ddd" }}>
                  <th style={{ padding: "8px" }}>তারিখ</th>
                  <th style={{ padding: "8px" }}>হল / কেন্দ্র</th>
                  <th style={{ padding: "8px" }}>নেগরান (পরিদর্শক)</th>
                  <th style={{ padding: "8px" }}>প্রধান (সভাপতি)</th>
                  {profile.role === "admin" && <th style={{ padding: "8px" }}>অ্যাকশন</th>}
                </tr>
              </thead>
              <tbody>
                {duties.map((r) => (
                  <tr key={r.id} style={{ borderBottom: "1px solid #eee" }}>
                    <td style={{ padding: "8px" }}>{toBn(r.date)}</td>
                    <td style={{ padding: "8px" }}>{r.hall}</td>
                    <td style={{ padding: "8px" }}>{r.nengran}</td>
                    <td style={{ padding: "8px" }}>{r.provost}</td>
                    {profile.role === "admin" && (
                      <td style={{ padding: "8px" }}>
                        <button className="danger" onClick={() => handleDelete("exam-duties", r.id)}>ডিলিট</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {view}
    </>
  );
}

export default function ExamRoutinePage() {
  return <Guard><RoutinePage /></Guard>;
}