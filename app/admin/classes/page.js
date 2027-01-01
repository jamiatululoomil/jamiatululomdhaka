"use client";
import { useEffect, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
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

function ClassCard({
  cls,
  index,
  total,
  teachers,
  isDraggingClass,
  isDragOverClass,
  onClassDragStart,
  onClassDragOver,
  onClassDrop,
  onClassDragEnd,
  onTeacherSaved,
  onSaved,
  onDeleted,
  onMoveClass,
}) {
  const [name, setName] = useState(cls.name);
  const [subjects, setSubjects] = useState(() =>
    [...(cls.subjects || [])]
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
      .map((s) => ({
        ...s,
        examKeys: normalizeExamKeys(s.examKeys),
      }))
  );
  const [draggedSubIdx, setDraggedSubIdx] = useState(null);
  const [dragOverSubIdx, setDragOverSubIdx] = useState(null);
  const { busy, run, view } = useAction();

  useEffect(() => {
    setName(cls.name);
    setSubjects(
      [...(cls.subjects || [])]
        .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
        .map((s) => ({
          ...s,
          examKeys: normalizeExamKeys(s.examKeys),
        }))
    );
  }, [cls]);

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

  const reorderSubjects = (fromIdx, toIdx) => {
    if (
      fromIdx === null ||
      toIdx === null ||
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= subjects.length ||
      toIdx >= subjects.length
    ) {
      return;
    }
    setSubjects((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const save = () =>
    run(async () => {
      const clean = subjects.map((s, idx) => ({
        id: s.id,
        order: idx + 1,
        name: s.name.trim(),
        full: Number(toEn(String(s.full))),
        pass: Number(toEn(String(s.pass))),
        examKeys: normalizeExamKeys(s.examKeys),
      }));

      if (
        !name.trim() ||
        clean.some(
          (s) =>
            !s.name ||
            !Number.isFinite(s.full) ||
            !(s.full > 0) ||
            !Number.isFinite(s.pass) ||
            !(s.pass >= 0 && s.pass <= s.full)
        )
      ) {
        throw new Error("নাম, পূর্ণ নম্বর ও পাস নম্বর ঠিকমতো দিন।");
      }

      if (clean.some((s) => s.examKeys.length === 0)) {
        throw new Error(
          "প্রতিটি কিতাবে কমপক্ষে ১টি পরীক্ষায় (১ম / ২য় / বার্ষিক) টিক রাখুন।"
        );
      }

      await updateDoc(doc(db, "classes", cls.id), {
        name: name.trim(),
        order: cls.order ?? index + 1,
        subjects: clean,
      });

      await syncClassSubjectsToExams(cls.id, clean);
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
      onDragOver={(e) => {
        e.preventDefault();
        onClassDragOver(index);
      }}
      onDrop={(e) => {
        e.preventDefault();
        onClassDrop(index);
      }}
      style={{
        margin: 0,
        minWidth: 0,
        border: isDragOverClass ? "2px dashed #2563eb" : "1px solid #cbd5e1",
        borderRadius: "10px",
        opacity: isDraggingClass ? 0.6 : 1,
        backgroundColor: isDragOverClass ? "#eff6ff" : "#fff",
      }}
    >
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
        <div className="row" style={{ gap: "6px", alignItems: "center" }}>
          <span
            draggable
            onDragStart={(e) => {
              e.stopPropagation();
              onClassDragStart(index);
            }}
            onDragEnd={onClassDragEnd}
            title="ড্র্যাগ করে জামাত আগে-পিছে নিন"
            style={{
              cursor: "grab",
              padding: "2px 6px",
              borderRadius: "6px",
              backgroundColor: "#f1f5f9",
              color: "#334155",
              fontWeight: 700,
              userSelect: "none",
            }}
          >
            ⋮⋮
          </span>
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
        </div>

        <div className="row" style={{ gap: "4px" }}>
          <button
            type="button"
            className="secondary"
            disabled={busy || index === 0}
            onClick={() => onMoveClass(index, -1)}
            style={{ padding: "2px 8px" }}
          >
            ◀
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy || index === total - 1}
            onClick={() => onMoveClass(index, 1)}
            style={{ padding: "2px 8px" }}
          >
            ▶
          </button>
        </div>
      </div>

      <div className="row" style={{ gap: "8px", marginBottom: "8px" }}>
        <label style={{ flex: 1 }}>
          জামাতের নাম
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
      </div>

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
            const isOverSub = dragOverSubIdx === i && draggedSubIdx !== i;

            return (
              <div
                key={s.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (draggedSubIdx !== null && dragOverSubIdx !== i) {
                    setDragOverSubIdx(i);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  reorderSubjects(draggedSubIdx, i);
                  setDraggedSubIdx(null);
                  setDragOverSubIdx(null);
                }}
                style={{
                  padding: "6px",
                  border: isOverSub ? "2px dashed #2563eb" : "1px solid #e2e8f0",
                  borderRadius: "6px",
                  backgroundColor: isOverSub ? "#eff6ff" : "#f8fafc",
                  opacity: draggedSubIdx === i ? 0.65 : 1,
                }}
              >
                <div className="row" style={{ gap: "6px", alignItems: "flex-end" }}>
                  <span
                    draggable
                    onDragStart={(e) => {
                      e.stopPropagation();
                      setDraggedSubIdx(i);
                    }}
                    onDragEnd={() => {
                      setDraggedSubIdx(null);
                      setDragOverSubIdx(null);
                    }}
                    title="ড্র্যাগ করে কিতাবের সিরিয়াল বদলান"
                    style={{
                      cursor: "grab",
                      padding: "6px 4px",
                      color: "#475569",
                      fontWeight: 700,
                      userSelect: "none",
                    }}
                  >
                    ⋮⋮
                  </span>
                  <span
                    style={{
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      color: "#334155",
                      paddingBottom: "8px",
                      minWidth: "24px",
                    }}
                  >
                    {toBn(i + 1)}.
                  </span>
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

      <div className="row" style={{ gap: "6px", flexWrap: "wrap", marginTop: "6px" }}>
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
        <button type="button" className="danger" disabled={busy} onClick={removeClass}>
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
  const [draggedClassIdx, setDraggedClassIdx] = useState(null);
  const [dragOverClassIdx, setDragOverClassIdx] = useState(null);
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

  function add(e) {
    e.preventDefault();
    run(async () => {
      if (!name.trim()) throw new Error("জামাতের নাম দিন।");
      await addDoc(collection(db, "classes"), {
        name: name.trim(),
        order: classes.length + 1,
        subjects: [],
      });
      setName("");
      await load();
    }, "নতুন জামাত যুক্ত হয়েছে।");
  }

  const applyClassReorder = (fromIndex, toIndex) => {
    if (
      fromIndex === null ||
      toIndex === null ||
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= classes.length ||
      toIndex >= classes.length
    ) {
      return;
    }

    run(async () => {
      const reordered = [...classes];
      const [moved] = reordered.splice(fromIndex, 1);
      reordered.splice(toIndex, 0, moved);

      await Promise.all(
        reordered.map((c, idx) =>
          updateDoc(doc(db, "classes", c.id), { order: idx + 1 })
        )
      );
      await load();
    }, "জামাতের সিরিয়াল আপডেট হয়েছে।");
  };

  const moveClass = (index, direction) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= classes.length) return;
    applyClassReorder(index, targetIndex);
  };

  return (
    <>
      <h1>জামাত ও কিতাব (ড্র্যাগ করে সিরিয়াল সাজান)</h1>

      <form className="card row" onSubmit={add} style={{ alignItems: "flex-end" }}>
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
          gridTemplateColumns: "repeat(auto-fill, minmax(min(340px, 100%), 1fr))",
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
            isDraggingClass={draggedClassIdx === idx}
            isDragOverClass={dragOverClassIdx === idx && draggedClassIdx !== idx}
            onClassDragStart={(i) => setDraggedClassIdx(i)}
            onClassDragOver={(i) => {
              if (draggedClassIdx !== null && dragOverClassIdx !== i) {
                setDragOverClassIdx(i);
              }
            }}
            onClassDrop={(i) => {
              applyClassReorder(draggedClassIdx, i);
              setDraggedClassIdx(null);
              setDragOverClassIdx(null);
            }}
            onClassDragEnd={() => {
              setDraggedClassIdx(null);
              setDragOverClassIdx(null);
            }}
            onTeacherSaved={loadTeachers}
            onSaved={load}
            onDeleted={load}
            onMoveClass={moveClass}
          />
        ))}
      </div>
    </>
  );
}
