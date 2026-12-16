"use client";
import { useEffect, useMemo, useState } from "react";
import { initializeApp, deleteApp } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  getAuth,
  inMemoryPersistence,
  setPersistence,
  signOut,
} from "firebase/auth";
import { deleteDoc, doc, setDoc, updateDoc } from "firebase/firestore";
import { db, firebaseConfig } from "@/lib/firebase";
import { getAll, getClasses, getExams, getEnrollments } from "@/lib/data";
import { useAction } from "@/components/ui";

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

function toBn(n) {
  const map = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
  return String(n)
    .split("")
    .map((c) => (/\d/.test(c) ? map[Number(c)] : c))
    .join("");
}

function parseOrder(val, fallback = 9999) {
  if (val === "" || val === null || val === undefined) return fallback;
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
}

function sortByOrder(list) {
  return [...(list || [])].sort((a, b) => {
    const oa = parseOrder(a.order, 9999);
    const ob = parseOrder(b.order, 9999);
    if (oa !== ob) return oa - ob;
    return String(a.name || "").localeCompare(String(b.name || ""), "bn");
  });
}

// ========== মার্কশিট প্রিন্ট জেনারেটর (ছাত্র নাম প্রি-ফিল্ড) ==========
function openMarksheetPrint({ teacherName, examLabel, selectedItems }) {
  const fixedPages = selectedItems
    .map((item) => {
      const students = (item.students || []).slice().sort((a, b) => {
        const ra = Number(String(a.roll ?? "").replace(/\D/g, "")) || 99999;
        const rb = Number(String(b.roll ?? "").replace(/\D/g, "")) || 99999;
        return ra - rb;
      });

      const total = Math.max(students.length, 40);
      const mid = Math.ceil(total / 2);

      const leftList = [];
      const rightList = [];
      for (let i = 0; i < mid; i++) {
        leftList.push(students[i] || null);
      }
      for (let i = mid; i < total; i++) {
        rightList.push(students[i] || null);
      }
      while (rightList.length < leftList.length) {
        rightList.push(null);
      }

      const makeRows = (list, startSerial) =>
        list
          .map((s, i) => {
            const serial = toBn(startSerial + i) + ".";
            const name = s && s.name ? s.name : "";
            return `<tr>
              <td class="serial">${serial}</td>
              <td class="name">${name}</td>
              <td class="marks"></td>
            </tr>`;
          })
          .join("");

      return `
      <div class="page">
        <div class="header">
          <h1>${examLabel}</h1>
          <h2>জামিয়াতুল উলূমিল ইসলামিয়া ঢাকা</h2>
          <div class="form-type">নম্বরপত্র</div>
        </div>
        <div class="meta">
          <div class="left">জামাত : <strong>${item.className}</strong></div>
          <div class="right">উস্তাদ : <strong>${teacherName}</strong></div>
        </div>
        <div class="kitab">কিতাব : <strong>${item.subjectName}</strong></div>
        <div class="tables-wrapper">
          <div class="table-col">
            <table>
              <thead><tr><th>ক্রমিক</th><th>নাম</th><th>নম্বর</th></tr></thead>
              <tbody>${makeRows(leftList, 1)}</tbody>
            </table>
          </div>
          <div class="table-col">
            <table>
              <thead><tr><th>ক্রমিক</th><th>নাম</th><th>নম্বর</th></tr></thead>
              <tbody>${makeRows(rightList, leftList.length + 1)}</tbody>
            </table>
          </div>
        </div>
        <div class="signature-area">
          <div class="sig-box">
            <div class="sig-label">পরীক্ষকের স্বাক্ষর .....</div>
            <div class="sig-line"></div>
            <div class="sig-date"></div>
          </div>
        </div>
      </div>`;
    })
    .join("");

  const html = `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="UTF-8">
  <title>নম্বরপত্র - ${teacherName}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;500;600;700&display=swap');
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Noto Sans Bengali', sans-serif; background: #fff; color: #111; }
    .page {
      width: 210mm; min-height: 297mm; margin: 0 auto; padding: 12mm 14mm;
      page-break-after: always; position: relative;
    }
    .header { text-align: center; margin-bottom: 8px; }
    .header h1 { font-size: 15px; font-weight: 600; margin-bottom: 2px; }
    .header h2 { font-size: 16px; font-weight: 700; margin-bottom: 2px; }
    .header .form-type { font-size: 14px; font-weight: 600; margin: 4px 0; }
    .meta { display: flex; justify-content: space-between; margin: 6px 0 8px; font-size: 13px; font-weight: 500; }
    .kitab { font-size: 13px; margin-bottom: 8px; border-bottom: 1px dotted #333; padding-bottom: 2px; }
    .tables-wrapper { display: flex; gap: 10px; margin-top: 4px; }
    .table-col { flex: 1; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #222; padding: 3px 5px; text-align: center; vertical-align: middle; height: 22px; }
    th { background: #f5f5f5; font-weight: 600; }
    td.serial { width: 32px; }
    td.name { text-align: left; padding-left: 6px; font-size: 11.5px; }
    td.marks { width: 48px; }
    .signature-area { margin-top: 18px; display: flex; justify-content: flex-end; }
    .sig-box { text-align: center; min-width: 160px; }
    .sig-label { font-size: 12px; margin-bottom: 4px; }
    .sig-line { border-bottom: 1px solid #333; height: 36px; margin-bottom: 4px; }
    .sig-date { font-size: 12px; min-height: 18px; }
    @media print {
      body { background: white; }
      .page { margin: 0; box-shadow: none; width: 100%; padding: 10mm 12mm; }
      @page { size: A4; margin: 8mm; }
    }
  </style>
</head>
<body>
  ${fixedPages}
  <script>window.onload = () => setTimeout(() => window.print(), 500);</script>
</body>
</html>`;

  const win = window.open("", "_blank", "width=900,height=700");
  if (win) {
    win.document.write(html);
    win.document.close();
  } else {
    alert("পপ-আপ ব্লক করা হয়েছে। অনুগ্রহ করে পপ-আপ অনুমতি দিন।");
  }
}

// ========== TeacherCard ==========
function TeacherCard({ teacher, assignedItems, exams, onRemove, onUpdate }) {
  const [editMode, setEditMode] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [order, setOrder] = useState(teacher.order ?? "");
  const [name, setName] = useState(teacher.name || "");
  const [designation, setDesignation] = useState(teacher.designation || "");
  const [phone, setPhone] = useState(teacher.phone || "");
  const [photo, setPhoto] = useState(teacher.photo || "");
  const [imgError, setImgError] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [showMarkModal, setShowMarkModal] = useState(false);

  const [selectedSession, setSelectedSession] = useState("");
  const [selectedExamId, setSelectedExamId] = useState("");
  const [checkedKeys, setCheckedKeys] = useState({});
  const [printing, setPrinting] = useState(false);
  const [studentCountInfo, setStudentCountInfo] = useState("");

  const { busy, run, view } = useAction();

  useEffect(() => {
    setOrder(teacher.order ?? "");
    setName(teacher.name || "");
    setDesignation(teacher.designation || "");
    setPhone(teacher.phone || "");
    setPhoto(teacher.photo || "");
    setImgError(false);
  }, [teacher]);

  const sessions = useMemo(() => {
    const set = new Set();
    (exams || []).forEach((ex) => {
      if (ex.session) set.add(ex.session);
    });
    return [...set].sort((a, b) => String(b).localeCompare(String(a)));
  }, [exams]);

  const filteredExams = useMemo(() => {
    if (!selectedSession) return [];
    return (exams || []).filter((ex) => ex.session === selectedSession);
  }, [exams, selectedSession]);

  const openMarkModal = () => {
    const initial = {};
    assignedItems.forEach((item) => {
      initial[item.key] = true;
    });
    setCheckedKeys(initial);
    setStudentCountInfo("");

    if (sessions.length > 0) {
      const latest = sessions[0];
      setSelectedSession(latest);
      const exs = (exams || []).filter((ex) => ex.session === latest);
      setSelectedExamId(exs[0]?.id || "");
    } else {
      setSelectedSession("");
      setSelectedExamId("");
    }
    setShowMarkModal(true);
  };

  const handleSessionChange = (session) => {
    setSelectedSession(session);
    const exs = (exams || []).filter((ex) => ex.session === session);
    setSelectedExamId(exs[0]?.id || "");
    setStudentCountInfo("");
  };

  const toggleCheck = (key) => {
    setCheckedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handlePrint = async () => {
    const selected = assignedItems.filter((item) => checkedKeys[item.key]);
    if (selected.length === 0) {
      alert("কমপক্ষে একটি কিতাব সিলেক্ট করুন।");
      return;
    }
    if (!selectedSession) {
      alert("আগে শিক্ষাবর্ষ সিলেক্ট করুন।");
      return;
    }
    const exam = exams.find((e) => e.id === selectedExamId);
    if (!exam) {
      alert("একটি পরীক্ষা সিলেক্ট করুন।");
      return;
    }

    setPrinting(true);
    setStudentCountInfo("ছাত্র তালিকা লোড হচ্ছে…");

    try {
      const withStudents = await Promise.all(
        selected.map(async (item) => {
          let students = [];
          try {
            students = await getEnrollments(exam.session, item.classId);
            if (!Array.isArray(students)) students = [];
          } catch (err) {
            console.error("getEnrollments failed for", item.classId, err);
            students = [];
          }
          return {
            ...item,
            students: students.map((s) => ({
              name: s.name || s.studentName || "",
              roll: s.roll ?? s.rollNo ?? "",
              studentId: s.studentId || s.id,
            })),
          };
        })
      );

      const totalStudents = withStudents.reduce(
        (sum, it) => sum + (it.students?.length || 0),
        0
      );

      if (totalStudents === 0) {
        setStudentCountInfo(
          "এই জামাত/শিক্ষাবর্ষে কোনো ছাত্র পাওয়া যায়নি। খালি শিট প্রিন্ট হবে।"
        );
      } else {
        setStudentCountInfo(`${toBn(totalStudents)} জন ছাত্রের নাম লোড হয়েছে।`);
      }

      openMarksheetPrint({
        teacherName: teacher.name || teacher.email || "উস্তাদ",
        examLabel: exam.name || "পার্বিক পরীক্ষা",
        selectedItems: withStudents,
      });
      setShowMarkModal(false);
    } catch (err) {
      console.error(err);
      alert("ছাত্র তালিকা লোড করতে সমস্যা হয়েছে: " + (err.message || err));
    } finally {
      setPrinting(false);
    }
  };

  // সিরিয়াল, নাম, পদবি, ফোন ও ছবির লিংক আপডেট
  const handleSave = () => {
    run(async () => {
      const cleanPhoto = photo.trim();
      const nextOrder = order === "" ? 9999 : Number(order);
      await updateDoc(doc(db, "users", teacher.id), {
        order: Number.isFinite(nextOrder) ? nextOrder : 9999,
        name: name.trim(),
        designation: designation.trim(),
        phone: phone.trim(),
        photo: cleanPhoto,
      });
      setImgError(false);
      setEditMode(false);
      onUpdate();
    }, "শিক্ষকের তথ্য ও সিরিয়াল সংরক্ষণ হয়েছে।");
  };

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

  const activePhoto = (editMode ? photo : teacher.photo || "").trim();
  const displayOrder =
    teacher.order !== undefined && teacher.order !== null && teacher.order !== ""
      ? toBn(teacher.order)
      : "—";

  return (
    <div className="card">
      {editMode ? (
        <div className="row" style={{ marginBottom: "12px", flexWrap: "wrap", gap: "10px" }}>
          <label style={{ width: "90px" }}>
            সিরিয়াল
            <input
              type="number"
              min="1"
              value={order}
              onChange={(e) => setOrder(e.target.value)}
            />
          </label>
          <label>
            নাম
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            পদবি
            <input
              placeholder="যেমন: উস্তাদ / মুহাদ্দিস"
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
            />
          </label>
          <label>
            ফোন
            <input value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
          <label style={{ flex: "1 1 220px" }}>
            ছবির লিংক
            <input
              type="url"
              placeholder="https://..."
              value={photo}
              onChange={(e) => {
                setPhoto(e.target.value);
                setImgError(false);
              }}
            />
          </label>
        </div>
      ) : (
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <span
            style={{
              minWidth: "34px",
              height: "34px",
              borderRadius: "6px",
              background: "#f1f5f9",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 700,
              fontSize: "13px",
              flexShrink: 0,
            }}
            title="সিরিয়াল নম্বর"
          >
            #{displayOrder}
          </span>
          {activePhoto && !imgError && (
            <img
              src={activePhoto}
              alt={teacher.name || "উস্তাদের ছবি"}
              onError={() => setImgError(true)}
              style={{
                width: "56px",
                height: "56px",
                objectFit: "cover",
                borderRadius: "8px",
                border: "1px solid #ddd",
                flexShrink: 0,
              }}
            />
          )}
          <div>
            <h2 style={{ margin: 0 }}>
              {teacher.name}{" "}
              {teacher.designation && (
                <span className="muted">({teacher.designation})</span>
              )}
              {teacher.email && <span className="muted"> — {teacher.email}</span>}
              {teacher.phone && <span className="muted"> | {teacher.phone}</span>}
            </h2>
          </div>
        </div>
      )}

      {editMode && activePhoto && !imgError && (
        <div style={{ marginBottom: "10px" }}>
          <img
            src={activePhoto}
            alt="ছবির প্রিভিউ"
            onError={() => setImgError(true)}
            style={{
              width: "72px",
              height: "72px",
              objectFit: "cover",
              borderRadius: "8px",
              border: "1px solid #ddd",
            }}
          />
        </div>
      )}
      {activePhoto && imgError && (
        <p className="muted" style={{ fontSize: "12px", marginTop: "6px" }}>
          ছবির লিংকটি লোড করা যাচ্ছে না।
        </p>
      )}

      <div style={{ marginTop: "8px", marginBottom: "10px" }}>
        {assignedItems.length > 0 ? (
          <div style={{ fontSize: "13px", lineHeight: 1.5 }}>
            <strong style={{ color: "#333" }}>বরাদ্দকৃত কিতাব:</strong>
            <ul style={{ margin: "4px 0 0 16px", padding: 0 }}>
              {assignedItems.map((item) => (
                <li key={item.key}>
                  {item.className} — {item.subjectName}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="muted" style={{ margin: 0, fontSize: "13px" }}>
            কোনো কিতাব বরাদ্দ নেই
          </p>
        )}
      </div>

      {resetMode && (
        <form
          className="row"
          onSubmit={handlePasswordReset}
          style={{ marginTop: "10px", marginBottom: "10px" }}
        >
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
          <button type="submit" disabled={busy}>
            পাসওয়ার্ড আপডেট
          </button>
          <button
            type="button"
            className="danger"
            onClick={() => {
              setResetMode(false);
              setNewPassword("");
            }}
          >
            বাতিল
          </button>
        </form>
      )}

      <p className="row" style={{ marginTop: "12px", flexWrap: "wrap", gap: "6px" }}>
        {editMode ? (
          <>
            <button disabled={busy} onClick={handleSave}>
              সংরক্ষণ করুন
            </button>
            <button
              className="danger"
              onClick={() => {
                setEditMode(false);
                setOrder(teacher.order ?? "");
                setName(teacher.name || "");
                setDesignation(teacher.designation || "");
                setPhone(teacher.phone || "");
                setPhoto(teacher.photo || "");
                setImgError(false);
              }}
            >
              বাতিল
            </button>
          </>
        ) : (
          <>
            <button
              onClick={() => {
                setEditMode(true);
                setResetMode(false);
              }}
            >
              তথ্য ও সিরিয়াল এডিট
            </button>
            <button
              onClick={() => {
                setResetMode(!resetMode);
                setEditMode(false);
              }}
            >
              পাসওয়ার্ড রিসেট
            </button>
            <button
              className="secondary"
              onClick={openMarkModal}
              disabled={assignedItems.length === 0}
              title={assignedItems.length === 0 ? "কোনো কিতাব বরাদ্দ নেই" : ""}
            >
              মার্কশিট ডাউনলোড
            </button>
            <button className="danger" onClick={onRemove}>
              ডিলিট
            </button>
          </>
        )}
      </p>
      {view}

      {showMarkModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "16px",
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowMarkModal(false);
          }}
        >
          <div
            className="card"
            style={{
              maxWidth: "480px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              margin: 0,
            }}
          >
            <h2 style={{ marginTop: 0, marginBottom: "14px" }}>
              মার্কশিট প্রিন্ট — {teacher.name}
            </h2>

            <label style={{ display: "block", marginBottom: "12px" }}>
              ১. শিক্ষাবর্ষ সিলেক্ট করুন
              <select
                value={selectedSession}
                onChange={(e) => handleSessionChange(e.target.value)}
                style={{ width: "100%", marginTop: "4px" }}
              >
                <option value="">— শিক্ষাবর্ষ নির্বাচন করুন —</option>
                {sessions.map((yr) => (
                  <option key={yr} value={yr}>
                    {toBn(yr)}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: "block", marginBottom: "12px" }}>
              ২. পরীক্ষা সিলেক্ট করুন
              <select
                value={selectedExamId}
                onChange={(e) => {
                  setSelectedExamId(e.target.value);
                  setStudentCountInfo("");
                }}
                disabled={!selectedSession}
                style={{ width: "100%", marginTop: "4px" }}
              >
                <option value="">— পরীক্ষা নির্বাচন করুন —</option>
                {filteredExams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name}
                  </option>
                ))}
              </select>
            </label>

            <div style={{ marginBottom: "8px", fontWeight: 600 }}>
              ৩. কোন কোন কিতাবের নম্বরপত্র চাই?
            </div>
            <div
              style={{
                border: "1px solid #ddd",
                borderRadius: "6px",
                padding: "10px 12px",
                maxHeight: "200px",
                overflowY: "auto",
                marginBottom: "12px",
              }}
            >
              {assignedItems.length === 0 ? (
                <p className="muted">কোনো কিতাব নেই</p>
              ) : (
                assignedItems.map((item) => (
                  <label
                    key={item.key}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      marginBottom: "8px",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={!!checkedKeys[item.key]}
                      onChange={() => toggleCheck(item.key)}
                    />
                    <span>
                      {item.className} — <strong>{item.subjectName}</strong>
                    </span>
                  </label>
                ))
              )}
            </div>

            {studentCountInfo && (
              <p
                className="msg"
                style={{
                  marginBottom: "12px",
                  fontSize: "13px",
                  color: studentCountInfo.includes("পাওয়া যায়নি") ? "#b91c1c" : "#0f766e",
                }}
              >
                {studentCountInfo}
              </p>
            )}

            <div className="row" style={{ gap: "8px" }}>
              <button
                type="button"
                onClick={handlePrint}
                disabled={printing || busy || !selectedExamId || !selectedSession}
              >
                {printing ? "লোড হচ্ছে…" : "প্রিন্ট / ডাউনলোড"}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => setShowMarkModal(false)}
                disabled={printing}
              >
                বাতিল
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ========== মূল পেজ ==========
export default function Teachers() {
  const [teachers, setTeachers] = useState([]);
  const [classes, setClasses] = useState([]);
  const [exams, setExams] = useState([]);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({
    order: "",
    name: "",
    designation: "",
    phone: "",
    photo: "",
    password: "",
  });
  const { busy, run, view } = useAction();

  const load = async () => {
    const [users, clsList, examList] = await Promise.all([
      getAll("users"),
      getClasses(),
      getExams(),
    ]);
    const teacherRows = users.filter((u) => u.role === "teacher");
    setTeachers(sortByOrder(teacherRows));
    setClasses(clsList || []);

    const filtered = (examList || []).filter((ex) => {
      const n = (ex.name || "").toLowerCase();
      return (
        !n.includes("মধ্যবর্তী") &&
        !n.includes("চূড়ান্ত") &&
        !n.includes("final") &&
        !n.includes("mid")
      );
    });
    setExams(filtered.length > 0 ? filtered : examList || []);
  };

  useEffect(() => {
    run(load);
  }, []);

  const assignedByTeacher = useMemo(() => {
    const classById = new Map(classes.map((c) => [c.id, c]));
    const map = {};
    for (const t of teachers) {
      const items = [];
      for (const key of t.assigned || []) {
        const [cid, sid] = String(key).split("__");
        const cls = classById.get(cid);
        const subj = cls?.subjects?.find((x) => x.id === sid);
        if (cls && subj) {
          items.push({
            key,
            classId: cid,
            subjectId: sid,
            className: cls.name,
            subjectName: subj.name,
          });
        }
      }
      map[t.id] = items;
    }
    return map;
  }, [teachers, classes]);

  const field = (key) => ({
    value: form[key],
    onChange: (e) => setForm({ ...form, [key]: e.target.value }),
  });

  function add(e) {
    e.preventDefault();
    run(async () => {
      const cleanPhone = form.phone.trim();
      const email = `${cleanPhone}@juid.com`;
      const uid = await createAccount(email, form.password);

      const maxOrder = Math.max(
        0,
        ...teachers.map((t) => parseOrder(t.order, 0)).filter((n) => n < 9999)
      );
      const nextOrder =
        form.order !== "" && Number.isFinite(Number(form.order))
          ? Number(form.order)
          : maxOrder + 1;

      await setDoc(doc(db, "users", uid), {
        order: nextOrder,
        name: form.name.trim(),
        designation: form.designation.trim(),
        phone: cleanPhone,
        photo: form.photo.trim(),
        email,
        role: "teacher",
      });

      setForm({
        order: "",
        name: "",
        designation: "",
        phone: "",
        photo: "",
        password: "",
      });
      await load();
    }, "শিক্ষক যোগ হয়েছে।");
  }

  const remove = (t) => {
    if (
      confirm(
        `${t.name}-কে ডিলিট করবেন? (Firestore থেকে মুছে যাবে, ওয়েবসাইট থেকে সরবে)`
      )
    ) {
      run(async () => {
        await deleteDoc(doc(db, "users", t.id));
        await load();
      }, "শিক্ষক ডিলিট হয়েছে।");
    }
  };

  const filteredTeachers = teachers.filter((t) => {
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return (
      (t.name && t.name.toLowerCase().includes(q)) ||
      (t.designation && t.designation.toLowerCase().includes(q)) ||
      (t.phone && t.phone.includes(q)) ||
      (t.email && t.email.toLowerCase().includes(q)) ||
      (t.order !== undefined && String(t.order).includes(q))
    );
  });

  return (
    <>
      <h1>শিক্ষক</h1>

      <form className="card row" onSubmit={add} style={{ flexWrap: "wrap", gap: "10px" }}>
        <label style={{ width: "95px" }}>
          সিরিয়াল
          <input
            type="number"
            min="1"
            placeholder="যেমন: ১"
            {...field("order")}
          />
        </label>
        <label>
          নাম
          <input required {...field("name")} />
        </label>
        <label>
          পদবি
          <input placeholder="যেমন: উস্তাদ / মুহাদ্দিস" {...field("designation")} />
        </label>
        <label>
          ফোন নম্বর
          <input type="tel" required placeholder="017..." {...field("phone")} />
        </label>
        <label style={{ flex: "1 1 220px" }}>
          ছবির লিংক (ঐচ্ছিক)
          <input type="url" placeholder="https://..." {...field("photo")} />
        </label>
        <label>
          পাসওয়ার্ড (কমপক্ষে ৬)
          <input
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            {...field("password")}
          />
        </label>
        <button disabled={busy}>শিক্ষক যোগ</button>
      </form>
      {view}

      <div className="card" style={{ marginTop: "16px", marginBottom: "16px" }}>
        <input
          type="search"
          placeholder="নাম, পদবি, সিরিয়াল বা ফোন নম্বর দিয়ে শিক্ষক খুঁজুন..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ width: "100%" }}
        />
      </div>

      {filteredTeachers.length === 0 ? (
        <p className="muted">কোনো শিক্ষক পাওয়া যায়নি।</p>
      ) : (
        filteredTeachers.map((t) => (
          <TeacherCard
            key={t.id}
            teacher={t}
            assignedItems={assignedByTeacher[t.id] || []}
            exams={exams}
            onRemove={() => remove(t)}
            onUpdate={load}
          />
        ))
      )}
    </>
  );
}