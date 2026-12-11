"use client";
import { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  updateDoc,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getAll, getClasses } from "@/lib/data";
import { toBn, toEn } from "@/lib/result.mjs";
import { useAction } from "@/components/ui";
import TeacherSelect from "@/components/TeacherSelect";

const EXAM_CHOICES = [
  { key: "1st", label: "১ম" },
  { key: "2nd", label: "২য়" },
  { key: "final", label: "বার্ষিক" },
];

const ALL_EXAM_KEYS = ["1st", "2nd", "final"];

function normalizeExamKeys(keys) {
  return Array.isArray(keys) ? keys : [...ALL_EXAM_KEYS];
}

function resolveExamKey(exam) {
  if (exam?.examKey) return exam.examKey;
  const n = String(exam?.name || "");
  if (n.includes("১ম")) return "1st";
  if (n.includes("২য়")) return "2nd";
  if (n.includes("বার্ষিক")) return "final";
  return "";
}

function ClassCard({
  cls,
  index,
  total,
  teachers,
  onTeacherSaved,
  onSaved,
  onDeleted,
  onMove,
}) {
  const [name, setName] = useState(cls.name);
  const [orderVal, setOrderVal] = useState(String(cls.order ?? index + 1));
  const [subjects, setSubjects] = useState(() =>
    (cls.subjects || []).map((s) => ({
      ...s,
      examKeys: normalizeExamKeys(s.examKeys),
    }))
  );
  const { busy, run, view } = useAction();

  useEffect(() => {
    setName(cls.name);
    setOrderVal(String(cls.order ?? index + 1));
    setSubjects(
      (cls.subjects || []).map((s) => ({
        ...s,
        examKeys: normalizeExamKeys(s.examKeys),
      }))
    );
  }, [cls, index]);

  const edit = (i, key, value) =>
    setSubjects(subjects.map((s, j) => (j === i ? { ...s, [key]: value } : s)));

  const toggleSubjectExam = (i, examKey) => {
    setSubjects((prev) =>
      prev.map((s, j) => {
        if (j !== i) return s;
        const current = normalizeExamKeys(s.examKeys);
        const exists = current.includes(examKey);
        const next = exists
          ? current.filter((k) => k !== examKey)
          : [...current, examKey];
        return { ...s, examKeys: next };
      })
    );
  };

  const save = () =>
    run(async () => {
      const numericOrder = Number(toEn(orderVal).trim());
      if (!Number.isFinite(numericOrder) || numericOrder <= 0) {
        throw new Error("সঠিক সিরিয়াল নম্বর দিন (যেমন: ১, ২, ৩)।");
      }

      const clean = subjects.map((s) => ({
        id: s.id,
        name: s.name.trim(),
        full: Number(toEn(s.full)),
        pass: Number(toEn(s.pass) || NaN),
        examKeys: normalizeExamKeys(s.examKeys),
      }));

      if (
        !name.trim() ||
        clean.some(
          (s) => !s.name || !(s.full > 0) || !(s.pass >= 0 && s.pass <= s.full)
        )
      ) {
        throw new Error("নাম, পূর্ণ নম্বর ও পাস নম্বর ঠিকমতো দিন।");
      }

      if (clean.some((s) => s.examKeys.length === 0)) {
        throw new Error(
          "প্রতিটি কিতাবে কমপক্ষে ১টি পরীক্ষায় (১ম / ২য় / বার্ষিক) টিক রাখুন।"
        );
      }

      // ১. জামাতের মাস্টার কিতাব সেভ করা
      await updateDoc(doc(db, "classes", cls.id), {
        name: name.trim(),
        order: numericOrder,
        subjects: clean,
      });

      // ২. কনফ্লিক্ট এড়াতে: শুধু অপ্রকাশিত ও আনলক থাকা পরীক্ষাগুলোর কিতাব আপডেট করা
      const examsSnap = await getDocs(collection(db, "exams"));
      for (const exDoc of examsSnap.docs) {
        const ex = exDoc.data();
        const isLockedOrPublished =
          ex.publishedClasses?.includes(cls.id) ||
          ex.lockedClasses?.includes(cls.id);

        if (isLockedOrPublished) continue;

        const key = resolveExamKey(ex);
        if (!key) continue;

        const filteredForThisExam = clean
          .filter((s) => s.examKeys.includes(key))
          .map(({ id, name: sName, full, pass }) => ({
            id,
            name: sName,
            full,
            pass,
          }));

        await updateDoc(doc(db, "exams", exDoc.id), {
          [`examSubjects.${cls.id}`]: filteredForThisExam,
        });
      }

      await onSaved();
    }, "সংরক্ষণ ও নির্ধারিত পরীক্ষাসমূহে সিঙ্ক হয়েছে।");

  const removeClass = () => {
    if (!confirm(`"${cls.name}" জামাতটি স্থায়ীভাবে ডিলিট করবেন?`)) return;
    run(async () => {
      await deleteDoc(doc(db, "classes", cls.id));
      await onDeleted();
    }, "জামাত ডিলিট হয়েছে।");
  };

  return (
    <div
      className="card"
      style={{
        margin: 0,
        minWidth: 0,
        border: "1px solid #cbd5e1",
        borderRadius: "10px",
      }}
    >
      {/* কার্ড হেডার: সিরিয়াল ব্যাজ ও পাশাপাশি সরানোর বাটন */}
      <div
        className="row"
        style={{
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "8px",
          paddingBottom: "6px",
          borderBottom: "1px solid #e2e8f0",
        }}
      >
        <span
          style={{
            fontWeight: 700,
            fontSize: "0.85rem",
            padding: "2px 8px",
            borderRadius: "999px",
            backgroundColor: "#eef2ff",
            color: "#1e3a8a",
          }}
        >
          ধাপ #{toBn(index + 1)} • কিতাব {toBn(subjects.length)}টি
        </span>

        <div className="row" style={{ gap: "4px" }}>
          <button
            type="button"
            className="secondary"
            disabled={busy || index === 0}
            title="আগে নিন"
            onClick={() => onMove(index, -1)}
            style={{ padding: "2px 8px" }}
          >
            ◀
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy || index === total - 1}
            title="পরে নিন"
            onClick={() => onMove(index, 1)}
            style={{ padding: "2px 8px" }}
          >
            ▶
          </button>
        </div>
      </div>

      {/* জামাতের নাম ও সিরিয়াল ইনপুট */}
      <div className="row" style={{ gap: "8px", marginBottom: "8px" }}>
        <label style={{ width: "70px" }}>
          সিরিয়াল
          <input
            className="small"
            value={orderVal}
            onChange={(e) => setOrderVal(e.target.value)}
          />
        </label>
        <label style={{ flex: 1 }}>
          জামাতের নাম
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
      </div>

      {/* কিতাব তালিকা */}
      {subjects.length > 0 && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            marginBottom: "8px",
          }}
        >
          {subjects.map((s, i) => {
            const activeKeys = normalizeExamKeys(s.examKeys);

            return (
              <div
                key={s.id}
                style={{
                  padding: "6px",
                  border: "1px solid #e2e8f0",
                  borderRadius: "6px",
                  backgroundColor: "#f8fafc",
                }}
              >
                <div
                  className="row"
                  style={{ gap: "6px", alignItems: "flex-end" }}
                >
                  <label style={{ flex: 1 }}>
                    কিতাব
                    <input
                      value={s.name}
                      onChange={(e) => edit(i, "name", e.target.value)}
                    />
                  </label>
                  <label style={{ width: "54px" }}>
                    পূর্ণ
                    <input
                      className="small"
                      value={s.full}
                      onChange={(e) => edit(i, "full", e.target.value)}
                    />
                  </label>
                  <label style={{ width: "54px" }}>
                    পাস
                    <input
                      className="small"
                      value={s.pass}
                      onChange={(e) => edit(i, "pass", e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="danger"
                    onClick={() =>
                      confirm("কিতাবটি বাদ দেবেন? এর নম্বর আর হিসাবে আসবে না।") &&
                      setSubjects(subjects.filter((_, j) => j !== i))
                    }
                    style={{ padding: "6px 8px" }}
                  >
                    ✕
                  </button>
                </div>

                {/* ৩টি পরীক্ষার চেকবক্স: আনচেক করলে ওই পরীক্ষার মাস্টার কিতাব হবে না */}
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: "10px",
                    marginTop: "6px",
                    paddingTop: "5px",
                    borderTop: "1px dashed #cbd5e1",
                    fontSize: "12.5px",
                  }}
                >
                  <span style={{ color: "#475569", fontWeight: 600 }}>
                    পরীক্ষা:
                  </span>
                  {EXAM_CHOICES.map((exChoice) => {
                    const checked = activeKeys.includes(exChoice.key);
                    return (
                      <label
                        key={exChoice.key}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          cursor: "pointer",
                          margin: 0,
                          padding: "1px 6px",
                          borderRadius: "4px",
                          backgroundColor: checked ? "#ecfdf5" : "#fff",
                          border: checked
                            ? "1px solid #6ee7b7"
                            : "1px solid #cbd5e1",
                          color: checked ? "#065f46" : "#64748b",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSubjectExam(i, exChoice.key)}
                        />
                        <span>{exChoice.label}</span>
                      </label>
                    );
                  })}
                </div>

                <TeacherSelect
                  teachers={teachers}
                  session={String(cls.session || "").trim()}
                  cls={cls}
                  subjectId={s.id}
                  isSavedSubject={(cls.subjects || []).some((x) => x.id === s.id)}
                  busy={busy}
                  run={run}
                  onSaved={onTeacherSaved}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* কার্ড ফুটার বাটনসমূহ */}
      <div
        className="row"
        style={{ gap: "6px", flexWrap: "wrap", marginTop: "6px" }}
      >
        <button
          type="button"
          className="secondary"
          onClick={() =>
            setSubjects([
              ...subjects,
              {
                id: Math.random().toString(36).slice(2, 10),
                name: "",
                full: 100,
                pass: 35,
                examKeys: [...ALL_EXAM_KEYS],
              },
            ])
          }
        >
          + কিতাব
        </button>
        <button type="button" disabled={busy} onClick={save}>
          সংরক্ষণ
        </button>
        <button
          type="button"
          className="danger"
          disabled={busy}
          onClick={removeClass}
        >
          ডিলিট
        </button>
      </div>
      {view}
    </div>
  );
}

export default function Classes() {
  const [classes, setClasses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [name, setName] = useState("");
  const [orderInput, setOrderInput] = useState("");
  const { busy, run, view } = useAction();

  const load = async () => {
    const raw = await getClasses();
    const sorted = [...raw].sort(
      (a, b) => (a.order ?? 999999) - (b.order ?? 999999)
    );
    setClasses(sorted);
  };

  const loadTeachers = async () => {
    const users = await getAll("users");
    setTeachers(users.filter((u) => u.role === "teacher"));
  };

  useEffect(() => {
    run(() => Promise.all([load(), loadTeachers()]));
  }, []);

  const nextDefaultOrder = useMemo(() => classes.length + 1, [classes.length]);

  function add(e) {
    e.preventDefault();
    run(async () => {
      if (!name.trim()) throw new Error("জামাতের নাম দিন।");
      const parsedOrder = orderInput.trim()
        ? Number(toEn(orderInput).trim())
        : nextDefaultOrder;

      if (!Number.isFinite(parsedOrder) || parsedOrder <= 0) {
        throw new Error("সঠিক সিরিয়াল নম্বর দিন।");
      }

      await addDoc(collection(db, "classes"), {
        name: name.trim(),
        order: parsedOrder,
        subjects: [],
      });
      setName("");
      setOrderInput("");
      await load();
    }, "নতুন জামাত যুক্ত হয়েছে।");
  }

  const moveCard = (index, direction) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= classes.length) return;

    run(async () => {
      const reordered = [...classes];
      const [moved] = reordered.splice(index, 1);
      reordered.splice(targetIndex, 0, moved);

      await Promise.all(
        reordered.map((c, idx) =>
          updateDoc(doc(db, "classes", c.id), { order: idx + 1 })
        )
      );
      await load();
    }, "জামাতের সিরিয়াল আপডেট হয়েছে।");
  };

  return (
    <>
      <h1>জামাত ও কিতাব (সিরিয়াল অনুযায়ী)</h1>

      <form
        className="card row"
        onSubmit={add}
        style={{ alignItems: "flex-end" }}
      >
        <label style={{ width: "110px" }}>
          সিরিয়াল নম্বর
          <input
            value={orderInput}
            onChange={(e) => setOrderInput(e.target.value)}
            placeholder={toBn(nextDefaultOrder)}
          />
        </label>
        <label style={{ flex: 1 }}>
          নতুন জামাত
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="যেমন: শরহে বেকায়া"
          />
        </label>
        <button disabled={busy}>যোগ করুন</button>
      </form>

      {view}

      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fill, minmax(min(340px, 100%), 1fr))",
          alignItems: "start",
          gap: "14px",
          paddingBottom: "12px",
          marginTop: "12px",
        }}
      >
        {classes.map((c, idx) => (
          <ClassCard
            key={c.id}
            cls={c}
            index={idx}
            total={classes.length}
            teachers={teachers}
            onTeacherSaved={loadTeachers}
            onSaved={load}
            onDeleted={load}
            onMove={moveCard}
          />
        ))}
      </div>
    </>
  );
}