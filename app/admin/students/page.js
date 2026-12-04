"use client";
import { useEffect, useMemo, useState } from "react";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getClasses, getEnrollments, inBatches } from "@/lib/data";
import { parseStudentRows, toBn, toEn } from "@/lib/result.mjs";
import { Select, useAction } from "@/components/ui";

const STATUS_OPTIONS = [
  { value: "active", label: "সক্রিয়" },
  { value: "sick", label: "অসুস্থ" },
  { value: "left", label: "চলে গেছে" },
];

function statusLabel(st) {
  if (st === "sick") return "অসুস্থ";
  if (st === "left") return "চলে গেছে";
  return "সক্রিয়";
}

// বর্ষ + দাখিলা মিলিয়ে অনন্য কি তৈরি (প্রতি বছর নতুন দাখিলা হিসেবে আলাদা থাকবে)
const makeRecordKey = (year, dakhila) => `${year}__${dakhila}`;

export default function Students() {
  const [classes, setClasses] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [session, setSession] = useState("");
  const [expandedYear, setExpandedYear] = useState("");
  const [classId, setClassId] = useState("");
  const [list, setList] = useState(null);

  // সার্চ ও কপি ফিডব্যাক
  const [search, setSearch] = useState("");
  const [copied, setCopied] = useState(false);

  // জামাতের অধীনে "ছাত্র যোগ করুন" পপ-আপ স্টেট
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [modalYear, setModalYear] = useState("");
  const [modalClassId, setModalClassId] = useState("");
  const [single, setSingle] = useState({
    dakhila: "",
    roll: "",
    name: "",
    father: "",
    dob: "",
    status: "active",
  });

  // এক্সেল পপ-আপ মোডাল স্টেট
  const [excelModalOpen, setExcelModalOpen] = useState(false);
  const [text, setText] = useState("");
  const [overwrite, setOverwrite] = useState(false);

  // ইনলাইন এডিট স্টেট
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({
    roll: "",
    name: "",
    father: "",
    dob: "",
    status: "active",
  });

  const { busy, run, view } = useAction();
  const year = toEn(session).replace(/\//g, "-").trim();

  useEffect(() => {
    run(async () => {
      const [clsList, sessSnap] = await Promise.all([
        getClasses(),
        getDocs(query(collection(db, "sessions"), orderBy("createdAt", "desc"))).catch(
          () => null
        ),
      ]);
      setClasses(clsList);

      const yrSet = new Set();
      if (sessSnap) {
        sessSnap.forEach((d) => {
          const y = String(d.data()?.name || "").trim();
          if (y) yrSet.add(y);
        });
      }
      const sorted = [...yrSet].sort().reverse();
      setSessions(sorted);
      if (sorted.length > 0) {
        setSession((prev) => prev || sorted[0]);
        setExpandedYear((prev) => prev || sorted[0]);
      }
      if (clsList.length > 0) {
        setModalClassId((prev) => prev || clsList[0].id);
      }
    });
  }, []);

  useEffect(() => {
    setList(null);
    setEditingId(null);
  }, [year, classId]);

  const openAddStudentModalForClass = (yr, clsId) => {
    setModalYear(yr);
    setModalClassId(clsId);
    setAddModalOpen(true);
  };

  const load = async (targetYear = year, targetClassId = classId) => {
    if (!targetYear || !targetClassId) {
      throw new Error("শিক্ষাবর্ষ ও জামাত নির্বাচন করুন।");
    }
    const rows = await getEnrollments(targetYear, targetClassId);
    setList(
      rows.map((r) => ({
        ...r,
        dakhila: r.dakhila || r.studentId || "",
        dob: r.dob || "",
        status: r.status || "active",
      }))
    );
  };

  // পপ-আপ থেকে নতুন ছাত্র যোগ করা ("দাখিলা" + বর্ষ যুক্ত)
  const addSingleStudent = (e) => {
    e.preventDefault();
    run(async () => {
      const targetYr = toEn(modalYear || year).replace(/\//g, "-").trim();
      const targetCls = modalClassId || classId;
      if (!targetYr || !targetCls) {
        throw new Error("শিক্ষাবর্ষ ও জামাত নির্বাচন করুন।");
      }

      const dakhilaCode = toEn(single.dakhila).trim();
      const rollNum = Number(toEn(single.roll).trim());
      const nameVal = single.name.trim();
      const fatherVal = single.father.trim();
      const dobVal = toEn(single.dob).trim();
      const stVal = single.status || "active";

      if (!dakhilaCode) throw new Error("দাখিলা নম্বর দিন।");
      if (!rollNum || rollNum <= 0) throw new Error("সঠিক রোল নম্বর দিন।");
      if (!nameVal) throw new Error("ছাত্রের নাম দিন।");

      const recordKey = makeRecordKey(targetYr, dakhilaCode);
      const current = await getEnrollments(targetYr, targetCls);

      const rollClash = current.find(
        (c) => Number(c.roll) === rollNum && (c.dakhila || c.studentId) !== dakhilaCode
      );
      if (rollClash) {
        throw new Error(`রোল ${toBn(rollNum)} আগে থেকেই ${rollClash.name}-এর নামে আছে।`);
      }

      const [studentSnap, enrollSnap] = await Promise.all([
        getDoc(doc(db, "students", recordKey)),
        getDoc(doc(db, "enrollments", recordKey)),
      ]);

      if (enrollSnap.exists() && enrollSnap.data().classId !== targetCls) {
        throw new Error(
          `দাখিলা ${toBn(dakhilaCode)} এই ${toBn(targetYr)} বর্ষে অন্য জামাতে যুক্ত আছে।`
        );
      }

      if (!studentSnap.exists() || overwrite) {
        await setDoc(
          doc(db, "students", recordKey),
          {
            studentId: dakhilaCode,
            dakhila: dakhilaCode,
            session: targetYr,
            name: nameVal,
            father: fatherVal,
            dob: dobVal,
          },
          { merge: true }
        );
      }

      await setDoc(doc(db, "enrollments", recordKey), {
        session: targetYr,
        classId: targetCls,
        studentId: dakhilaCode,
        dakhila: dakhilaCode,
        roll: rollNum,
        name: nameVal,
        father: fatherVal,
        dob: dobVal,
        status: stVal,
      });

      setSingle({
        dakhila: "",
        roll: "",
        name: "",
        father: "",
        dob: "",
        status: "active",
      });
      setAddModalOpen(false);
      setSession(targetYr);
      setClassId(targetCls);
      await load(targetYr, targetCls);
    }, "ছাত্র যোগ হয়েছে।");
  };

  // এক্সেল পপ-আপ থেকে বাল্ক ইম্পোর্ট
  const importRows = () =>
    run(async () => {
      if (!year || !classId) {
        throw new Error("শিক্ষাবর্ষ ও জামাত নির্বাচন করুন।");
      }
      const { rows, errors } = parseStudentRows(text);
      if (!rows.length && !errors.length) throw new Error("ছাত্রের তালিকা দিন।");

      const current = await getEnrollments(year, classId);
      const incoming = new Set(rows.map((r) => String(r.studentId).trim()));

      for (const r of rows) {
        const dakhilaCode = toEn(String(r.studentId || "")).trim();
        const clash = current.find(
          (c) => Number(c.roll) === Number(r.roll) && !incoming.has(String(c.dakhila || c.studentId))
        );
        if (clash) errors.push(`রোল ${toBn(r.roll)} আগে থেকেই ${clash.name}-এর`);

        const recordKey = makeRecordKey(year, dakhilaCode);
        const [student, enrolled] = await Promise.all([
          getDoc(doc(db, "students", recordKey)),
          getDoc(doc(db, "enrollments", recordKey)),
        ]);

        if (!overwrite && student.exists() && student.data().name !== r.name) {
          errors.push(`দাখিলা ${toBn(dakhilaCode)} আগে থেকেই "${student.data().name}" নামে আছে`);
        }
        if (enrolled.exists() && enrolled.data().classId !== classId) {
          errors.push(`দাখিলা ${toBn(dakhilaCode)} এই বর্ষে অন্য জামাতে আছে`);
        }
      }

      if (errors.length) throw new Error(errors.join("\n"));

      const writes = rows.flatMap((r) => {
        const dakhilaCode = toEn(String(r.studentId || "")).trim();
        const dobVal = toEn(String(r.dob || "")).trim();
        const recordKey = makeRecordKey(year, dakhilaCode);
        return [
          [
            doc(db, "students", recordKey),
            {
              studentId: dakhilaCode,
              dakhila: dakhilaCode,
              session: year,
              name: r.name,
              father: r.father,
              dob: dobVal,
            },
          ],
          [
            doc(db, "enrollments", recordKey),
            {
              session: year,
              classId,
              studentId: dakhilaCode,
              dakhila: dakhilaCode,
              roll: r.roll,
              name: r.name,
              father: r.father,
              dob: dobVal,
              status: "active",
            },
          ],
        ];
      });

      await inBatches(writes, (b, [ref, data]) => b.set(ref, data, { merge: true }));
      setText("");
      setExcelModalOpen(false);
      await load();
    }, "তালিকা সংরক্ষণ হয়েছে।");

  // ইনলাইন এডিট শুরু
  const startEdit = (s) => {
    setEditingId(s.id);
    setEditForm({
      roll: String(s.roll ?? ""),
      name: s.name || "",
      father: s.father || "",
      dob: s.dob || "",
      status: s.status || "active",
    });
  };

  // ইনলাইন এডিট সংরক্ষণ
  const saveEdit = (s) =>
    run(async () => {
      const rollNum = Number(toEn(editForm.roll).trim());
      const nameVal = editForm.name.trim();
      const fatherVal = editForm.father.trim();
      const dobVal = toEn(editForm.dob).trim();
      const stVal = editForm.status || "active";

      if (!rollNum || rollNum <= 0) throw new Error("সঠিক রোল নম্বর দিন।");
      if (!nameVal) throw new Error("ছাত্রের নাম দিন।");

      const clash = (list || []).find(
        (item) => item.id !== s.id && Number(item.roll) === rollNum
      );
      if (clash) {
        throw new Error(`রোল ${toBn(rollNum)} আগে থেকেই ${clash.name}-এর নামে আছে।`);
      }

      await updateDoc(doc(db, "enrollments", s.id), {
        roll: rollNum,
        name: nameVal,
        father: fatherVal,
        dob: dobVal,
        status: stVal,
      });

      await setDoc(
        doc(db, "students", s.id),
        { name: nameVal, father: fatherVal, dob: dobVal },
        { merge: true }
      );

      setEditingId(null);
      await load();
    }, "তথ্য আপডেট হয়েছে।");

  // স্ট্যাটাস বদলানো
  const changeStatus = (s, nextStatus) =>
    run(async () => {
      await updateDoc(doc(db, "enrollments", s.id), { status: nextStatus });
      await load();
    }, `অবস্থা "${statusLabel(nextStatus)}" করা হয়েছে।`);

  // ছাত্র বাদ দেওয়া
  const remove = (s) =>
    confirm(
      `"${s.name}" (দাখিলা ${toBn(s.dakhila || s.studentId)}, রোল ${toBn(
        s.roll
      )})-কে এই বর্ষের তালিকা থেকে বাদ দেবেন?`
    ) &&
    run(async () => {
      await deleteDoc(doc(db, "enrollments", s.id));
      await load();
    }, "তালিকা থেকে বাদ দেওয়া হয়েছে।");

  // ফিল্টার করা তালিকা
  const filteredList = useMemo(() => {
    if (!list) return [];
    const q = toEn(search).trim().toLowerCase();
    if (!q) return list;
    return list.filter((s) => {
      const rBn = toBn(s.roll).toLowerCase();
      const rEn = String(s.roll || "").toLowerCase();
      const dakhilaVal = toBn(s.dakhila || s.studentId || "").toLowerCase();
      const dakhilaEn = String(s.dakhila || s.studentId || "").toLowerCase();
      const nm = String(s.name || "").toLowerCase();
      const ft = String(s.father || "").toLowerCase();
      const dbStr = String(s.dob || "").toLowerCase();
      return (
        rBn.includes(q) ||
        rEn.includes(q) ||
        dakhilaVal.includes(q) ||
        dakhilaEn.includes(q) ||
        nm.includes(q) ||
        ft.includes(q) ||
        dbStr.includes(q)
      );
    });
  }, [list, search]);

  // Excel-এ কপি করার জন্য
  const copyForExcel = async () => {
    if (!list || !list.length) return;
    const tsv = list
      .map((s) =>
        [
          s.dakhila || s.studentId || "",
          s.roll || "",
          s.name || "",
          s.father || "",
          s.dob || "",
          statusLabel(s.status),
        ].join("\t")
      )
      .join("\n");

    try {
      await navigator.clipboard.writeText(tsv);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert("ক্লিপবোর্ডে কপি করা যায়নি।");
    }
  };

  const modalClassName = classes.find((c) => c.id === modalClassId)?.name || "";

  return (
    <>
      <div
        className="row no-print"
        style={{ justifyContent: "space-between", alignItems: "center" }}
      >
        <h1 style={{ margin: 0 }}>ছাত্র ব্যবস্থাপনা</h1>
        <button
          type="button"
          className="secondary"
          onClick={() => setExcelModalOpen(true)}
        >
          এক্সেল থেকে তালিকা যোগ করুন
        </button>
      </div>

      {/* শিক্ষাবর্ষের লিস্ট (ভেতরে প্রতিটি জামাতের অধীনে "+ ছাত্র যোগ করুন" বাটন) + জামাত ড্রপডাউন */}
      <div className="card no-print">
        <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "14px" }}>
          {sessions.length === 0 && (
            <p className="muted">
              কোনো শিক্ষাবর্ষ পাওয়া যায়নি। আগে পরীক্ষা পেজ থেকে শিক্ষাবর্ষ তৈরি করুন।
            </p>
          )}

          {sessions.map((yr) => {
            const isExpanded = expandedYear === yr;
            const isSelectedYear = year === yr;

            return (
              <div
                key={yr}
                style={{
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  padding: "10px 12px",
                  backgroundColor: isSelectedYear ? "#f8fafc" : "#fff",
                }}
              >
                <div
                  onClick={() => {
                    setSession(yr);
                    setExpandedYear(isExpanded && expandedYear === yr ? "" : yr);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    flexWrap: "wrap",
                    cursor: "pointer",
                    fontWeight: 700,
                  }}
                >
                  <span>
                    {isExpanded ? "▾" : "▸"} শিক্ষাবর্ষ: {toBn(yr)}
                  </span>
                  <span style={{ fontSize: "0.85rem", fontWeight: 500 }}>
                    {isSelectedYear ? "নির্বাচিত বর্ষ" : "ক্লিক করে জামাত দেখুন"}
                  </span>
                </div>

                {isExpanded && (
                  <div
                    style={{
                      marginTop: "10px",
                      paddingTop: "8px",
                      borderTop: "1px solid #e2e8f0",
                      display: "flex",
                      flexDirection: "column",
                      gap: "6px",
                    }}
                  >
                    {classes.map((c) => {
                      const active = classId === c.id && isSelectedYear;
                      return (
                        <div
                          key={c.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "8px",
                            padding: "6px 8px",
                            borderRadius: "6px",
                            backgroundColor: active ? "#eef2ff" : "#f8fafc",
                          }}
                        >
                          <button
                            type="button"
                            className={active ? "" : "secondary"}
                            onClick={() => {
                              setSession(yr);
                              setClassId(c.id);
                              run(() => load(yr, c.id));
                            }}
                          >
                            {c.name}
                          </button>

                          <button
                            type="button"
                            className="secondary"
                            disabled={busy}
                            onClick={() => openAddStudentModalForClass(yr, c.id)}
                          >
                            + ছাত্র যোগ করুন
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="row" style={{ alignItems: "flex-end" }}>
          <Select
            label="শিক্ষাবর্ষ"
            value={year}
            onChange={(v) => {
              setSession(v);
              setExpandedYear(v);
            }}
            options={sessions.map((yr) => ({ value: yr, label: toBn(yr) }))}
          />
          <Select
            label="জামাত"
            value={classId}
            onChange={setClassId}
            options={classes.map((c) => ({ value: c.id, label: c.name }))}
          />
          <button type="button" disabled={busy} onClick={() => run(() => load())}>
            তালিকা দেখুন
          </button>
        </div>
      </div>

      {view}

      {/* ছাত্রদের তালিকা */}
      {list && (
        <div className="card scroll">
          <div
            className="row"
            style={{ justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}
          >
            <h2 style={{ margin: 0 }}>
              মোট {toBn(list.length)} জন{" "}
              {search.trim() ? `(দেখানো হচ্ছে ${toBn(filteredList.length)} জন)` : ""}
            </h2>

            <div className="row no-print" style={{ gap: "8px" }}>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="দাখিলা, রোল বা নাম খুঁজুন..."
              />
              <button type="button" className="secondary" onClick={copyForExcel}>
                {copied ? "কপি হয়েছে ✓" : "Excel-এ কপি"}
              </button>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th>রোল</th>
                <th>দাখিলা</th>
                <th>নাম</th>
                <th>পিতা</th>
                <th>জন্মতারিখ</th>
                <th>অবস্থা</th>
                <th className="no-print">কাজ</th>
              </tr>
            </thead>
            <tbody>
              {filteredList.map((s) => {
                const isEditing = editingId === s.id;
                const dakhilaDisplay = s.dakhila || s.studentId || "";
                return (
                  <tr key={s.id}>
                    <td>
                      {isEditing ? (
                        <input
                          className="small"
                          value={editForm.roll}
                          onChange={(e) => setEditForm({ ...editForm, roll: e.target.value })}
                        />
                      ) : (
                        toBn(s.roll)
                      )}
                    </td>
                    <td>{toBn(dakhilaDisplay)}</td>
                    <td>
                      {isEditing ? (
                        <input
                          value={editForm.name}
                          onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                        />
                      ) : (
                        s.name
                      )}
                    </td>
                    <td>
                      {isEditing ? (
                        <input
                          value={editForm.father}
                          onChange={(e) => setEditForm({ ...editForm, father: e.target.value })}
                        />
                      ) : (
                        s.father
                      )}
                    </td>
                    <td>
                      {isEditing ? (
                        <input
                          type="date"
                          value={editForm.dob}
                          onChange={(e) => setEditForm({ ...editForm, dob: e.target.value })}
                        />
                      ) : (
                        s.dob ? toBn(s.dob) : "—"
                      )}
                    </td>
                    <td>
                      <select
                        value={isEditing ? editForm.status : s.status || "active"}
                        disabled={busy}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (isEditing) {
                            setEditForm({ ...editForm, status: val });
                          } else {
                            changeStatus(s, val);
                          }
                        }}
                      >
                        {STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="row no-print">
                      {isEditing ? (
                        <>
                          <button type="button" disabled={busy} onClick={() => saveEdit(s)}>
                            সেভ
                          </button>
                          <button
                            type="button"
                            className="secondary"
                            onClick={() => setEditingId(null)}
                          >
                            বাতিল
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="secondary"
                            disabled={busy}
                            onClick={() => startEdit(s)}
                          >
                            সম্পাদনা
                          </button>
                          <button
                            type="button"
                            className="danger"
                            disabled={busy}
                            onClick={() => remove(s)}
                          >
                            বাদ
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* জামাতের অধীনে "ছাত্র যোগ করুন" পপ-আপ */}
      {addModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 999,
          }}
          onClick={() => setAddModalOpen(false)}
        >
          <form
            className="card"
            style={{
              width: "100%",
              maxWidth: "560px",
              maxHeight: "90vh",
              overflowY: "auto",
              backgroundColor: "#fff",
            }}
            onSubmit={addSingleStudent}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="row"
              style={{ justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}
            >
              <h2 style={{ margin: 0 }}>
                ছাত্র যোগ করুন — {modalClassName} ({modalYear ? toBn(modalYear) : ""})
              </h2>
              <button
                type="button"
                className="secondary"
                onClick={() => setAddModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="row" style={{ marginBottom: "10px" }}>
              <label>
                দাখিলা ({modalYear ? toBn(modalYear) : "বর্ষ"})
                <input
                  value={single.dakhila}
                  onChange={(e) => setSingle({ ...single, dakhila: e.target.value })}
                  placeholder="যেমন: ১০১"
                  required
                />
              </label>
              <label>
                রোল
                <input
                  className="small"
                  value={single.roll}
                  onChange={(e) => setSingle({ ...single, roll: e.target.value })}
                  placeholder="১"
                  required
                />
              </label>
            </div>

            <div className="row" style={{ marginBottom: "10px" }}>
              <label>
                নাম
                <input
                  value={single.name}
                  onChange={(e) => setSingle({ ...single, name: e.target.value })}
                  placeholder="ছাত্রের নাম"
                  required
                />
              </label>
              <label>
                পিতার নাম
                <input
                  value={single.father}
                  onChange={(e) => setSingle({ ...single, father: e.target.value })}
                  placeholder="পিতার নাম"
                />
              </label>
            </div>

            <div className="row" style={{ marginBottom: "14px" }}>
              <label>
                জন্মতারিখ
                <input
                  type="date"
                  value={single.dob}
                  onChange={(e) => setSingle({ ...single, dob: e.target.value })}
                />
              </label>
              <label>
                অবস্থা
                <select
                  value={single.status}
                  onChange={(e) => setSingle({ ...single, status: e.target.value })}
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="row" style={{ gap: "8px" }}>
              <button type="submit" disabled={busy}>
                যোগ করুন
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => setAddModalOpen(false)}
              >
                বন্ধ করুন
              </button>
            </div>
          </form>
        </div>
      )}

      {/* "এক্সেল থেকে তালিকা যোগ করুন" পপ-আপ */}
      {excelModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 999,
          }}
          onClick={() => setExcelModalOpen(false)}
        >
          <div
            className="card"
            style={{
              width: "100%",
              maxWidth: "620px",
              maxHeight: "90vh",
              overflowY: "auto",
              backgroundColor: "#fff",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="row"
              style={{ justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}
            >
              <h2 style={{ margin: 0 }}>
                এক্সেল থেকে তালিকা যোগ করুন {year ? `(${toBn(year)})` : ""}
              </h2>
              <button
                type="button"
                className="secondary"
                onClick={() => setExcelModalOpen(false)}
              >
                ✕
              </button>
            </div>
            <p className="muted">
              এক্সেল থেকে কলামগুলো কপি করে পেস্ট করুন। ক্রম: দাখিলা, রোল, নাম, পিতার নাম,
              জন্মতারিখ। শিরোনামের লাইন দেবেন না।
            </p>
            <textarea
              rows={6}
              style={{ width: "100%" }}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={"101, 1, আব্দুল্লাহ, আব্দুর রহমান, 2008-01-15"}
            />
            <label className="check" style={{ display: "block", marginTop: "10px" }}>
              <input
                type="checkbox"
                checked={overwrite}
                onChange={(e) => setOverwrite(e.target.checked)}
              />
              আগের দাখিলার নাম ও তথ্য সংশোধন করতে দিন
            </label>
            <div className="row" style={{ marginTop: "14px", gap: "8px" }}>
              <button type="button" disabled={busy} onClick={importRows}>
                {busy ? "অপেক্ষা করুন…" : "তালিকা সংরক্ষণ"}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => setExcelModalOpen(false)}
              >
                বন্ধ করুন
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}