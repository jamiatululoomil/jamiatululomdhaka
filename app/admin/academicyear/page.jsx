"use client";
import { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getAll, getClasses, getExams } from "@/lib/data";
import { toBn, toEn } from "@/lib/result.mjs";
import { useAction } from "@/components/ui";

export default function AcademicYearPage() {
  // শিক্ষাবর্ষ সংক্রান্ত স্টেট
  const [sessions, setSessions] = useState([]);
  const [selectedSession, setSelectedSession] = useState("");
  const [newYear, setNewYear] = useState("");

  // বিশেষ জামাত সংক্রান্ত স্টেট
  const [allClasses, setAllClasses] = useState([]);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [newClassName, setNewClassName] = useState("");

  // শিক্ষক তালিকা ও কিতাব ড্রাফট স্টেট
  const [teachers, setTeachers] = useState([]);
  const [draftSubjects, setDraftSubjects] = useState([]);

  const { busy, run, view } = useAction();

  // নির্দিষ্ট শিক্ষাবর্ষের নিজস্ব বিশেষ জামাত ফিল্টার
  const filterSpecialClassesForSession = (classesList, yr) => {
    if (!yr) return [];
    return classesList.filter(
      (c) =>
        !Boolean(c.isMaster) &&
        String(c.session || "").trim() === String(yr).trim()
    );
  };

  // সব ডেটা লোড করা
  const loadAll = async (preferredSession = "", preferredClassId = "") => {
    const [e, c, sessSnap, allUsers] = await Promise.all([
      getExams().catch(() => []),
      getClasses().catch(() => []),
      getDocs(query(collection(db, "sessions"), orderBy("createdAt", "desc"))).catch(
        () => null
      ),
      getAll("users").catch(() => []),
    ]);

    setAllClasses(c);
    setTeachers(allUsers.filter((u) => u.role === "teacher"));

    const docsList = [];
    const seen = new Set();

    if (sessSnap) {
      sessSnap.forEach((d) => {
        const y = String(d.data()?.name || "").trim();
        if (y && !seen.has(y)) {
          seen.add(y);
          docsList.push({ id: d.id, name: y, fromDb: true });
        }
      });
    }

    for (const item of e) {
      const y = String(item.session || "").trim();
      if (y && !seen.has(y)) {
        seen.add(y);
        docsList.push({ id: `virtual-${y}`, name: y, fromDb: false });
      }
    }

    for (const cls of c) {
      const y = String(cls.session || "").trim();
      if (y && !seen.has(y)) {
        seen.add(y);
        docsList.push({ id: `virtual-${y}`, name: y, fromDb: false });
      }
    }

    docsList.sort((a, b) => b.name.localeCompare(a.name));
    setSessions(docsList);

    const nextSession =
      preferredSession || selectedSession || docsList[0]?.name || "";
    setSelectedSession(nextSession);

    const visibleClasses = filterSpecialClassesForSession(c, nextSession);
    const candidateClassId = preferredClassId || selectedClassId;
    const validClass = visibleClasses.find((cls) => cls.id === candidateClassId);
    const nextClassId = validClass ? validClass.id : visibleClasses[0]?.id || "";
    setSelectedClassId(nextClassId);
  };

  useEffect(() => {
    run(() => loadAll());
  }, []);

  const sessionClasses = useMemo(
    () => filterSpecialClassesForSession(allClasses, selectedSession),
    [allClasses, selectedSession]
  );

  const currentClass = useMemo(
    () => sessionClasses.find((c) => c.id === selectedClassId) || null,
    [sessionClasses, selectedClassId]
  );

  useEffect(() => {
    if (currentClass) {
      setDraftSubjects((currentClass.subjects || []).map((s) => ({ ...s })));
    } else {
      setDraftSubjects([]);
    }
  }, [currentClass]);

  // শিক্ষাবর্ষ পরিবর্তন হ্যান্ডলার
  const handleSessionChange = (yr) => {
    setSelectedSession(yr);
    const visible = filterSpecialClassesForSession(allClasses, yr);
    const keepClass = visible.some((c) => c.id === selectedClassId)
      ? selectedClassId
      : visible[0]?.id || "";
    setSelectedClassId(keepClass);
  };

  // নতুন শিক্ষাবর্ষ তৈরি
  const createSession = (e) => {
    e.preventDefault();
    run(async () => {
      const year = toEn(newYear).replace(/\//g, "-").trim();
      if (!year) throw new Error("শিক্ষাবর্ষ লিখুন (যেমন: ১৪৪৭-৪৮)।");

      const exists = sessions.some((s) => s.name === year);
      if (!exists) {
        await addDoc(collection(db, "sessions"), {
          name: year,
          createdAt: Date.now(),
        });
      }

      setNewYear("");
      await loadAll(year, "");
    }, "নতুন শিক্ষাবর্ষ তৈরি হয়েছে।");
  };

  // শিক্ষাবর্ষ ও এর সাথে যুক্ত সব বিশেষ জামাত ও পরীক্ষা ডিলিট করা
  const deleteSession = () => {
    if (!selectedSession) return;

    run(async () => {
      const targetYear = String(selectedSession).trim();

      const [classesSnap, examsSnap, sessionsSnap] = await Promise.all([
        getDocs(collection(db, "classes")),
        getDocs(collection(db, "exams")),
        getDocs(collection(db, "sessions")),
      ]);

      const relatedClasses = classesSnap.docs.filter(
        (d) =>
          !Boolean(d.data()?.isMaster) &&
          String(d.data()?.session || "").trim() === targetYear
      );

      const relatedExams = examsSnap.docs.filter(
        (d) => String(d.data()?.session || "").trim() === targetYear
      );

      const relatedSessions = sessionsSnap.docs.filter(
        (d) => String(d.data()?.name || "").trim() === targetYear
      );

      const confirmMsg = `"${toBn(targetYear)}" শিক্ষাবর্ষটি ডিলিট করলে এর সাথে যুক্ত ${toBn(
        relatedClasses.length
      )}টি বিশেষ জামাত এবং ${toBn(
        relatedExams.length
      )}টি পরীক্ষাও স্থায়ীভাবে ডিলিট হয়ে যাবে।\n\nআপনি কি সব ডিলিট করতে রাজি আছেন?`;

      if (!confirm(confirmMsg)) {
        return;
      }

      await Promise.all([
        ...relatedSessions.map((d) => deleteDoc(d.ref)),
        ...relatedClasses.map((d) => deleteDoc(d.ref)),
        ...relatedExams.map((d) => deleteDoc(d.ref)),
      ]);

      await loadAll("", "");
    }, "শিক্ষাবর্ষ এবং এর সাথে যুক্ত সব বিশেষ জামাত ও পরীক্ষা ডিলিট হয়েছে।");
  };

  // নতুন বিশেষ জামাত যোগ
  const createSpecialClass = (e) => {
    e.preventDefault();
    run(async () => {
      if (!selectedSession) throw new Error("আগে একটি শিক্ষাবর্ষ নির্বাচন করুন।");
      if (!newClassName.trim()) throw new Error("বিশেষ জামাতের নাম লিখুন।");

      const created = await addDoc(collection(db, "classes"), {
        name: newClassName.trim(),
        session: selectedSession,
        isMaster: false,
        order: Date.now(),
        subjects: [],
      });

      setNewClassName("");
      await loadAll(selectedSession, created.id);
    }, "এই শিক্ষাবর্ষের বিশেষ জামাত যুক্ত হয়েছে।");
  };

  // কিতাবের ড্রাফট সম্পাদনা
  const editDraftSubject = (index, key, value) => {
    setDraftSubjects((prev) =>
      prev.map((s, i) => (i === index ? { ...s, [key]: value } : s))
    );
  };

  // নির্দিষ্ট কিতাবে বর্তমানে কোন শিক্ষক নির্ধারিত আছেন তা বের করা
  const getAssignedTeacherIdForSubject = (classId, subjectId) => {
    const plainKey = `${classId}__${subjectId}`;
    const scopedKey = `${selectedSession}__${classId}__${subjectId}`;
    const found = teachers.find((t) => {
      const list = Array.isArray(t.assigned) ? t.assigned : [];
      return list.includes(scopedKey) || list.includes(plainKey);
    });
    return found ? found.id : "";
  };

  // ২য় অংশে প্রতিটি কিতাবের পাশে ড্রপডাউন থেকে শিক্ষক নির্বাচন ও সংরক্ষণ
  const handleSelectTeacherForSubject = (subjectId, newTeacherId) => {
    if (!currentClass) return;
    run(async () => {
      const plainKey = `${currentClass.id}__${subjectId}`;
      const scopedKey = `${selectedSession}__${currentClass.id}__${subjectId}`;
      const targetKey = scopedKey;

      const batch = writeBatch(db);
      let hasChanges = false;

      for (const t of teachers) {
        const currentList = Array.isArray(t.assigned) ? t.assigned : [];
        const hasThisSubject =
          currentList.includes(plainKey) || currentList.includes(scopedKey);

        if (t.id === newTeacherId) {
          if (!currentList.includes(targetKey)) {
            const cleaned = currentList.filter(
              (k) => k !== plainKey && k !== scopedKey
            );
            batch.update(doc(db, "users", t.id), {
              assigned: [...cleaned, targetKey],
            });
            hasChanges = true;
          }
        } else if (hasThisSubject) {
          const cleaned = currentList.filter(
            (k) => k !== plainKey && k !== scopedKey
          );
          batch.update(doc(db, "users", t.id), { assigned: cleaned });
          hasChanges = true;
        }
      }

      if (hasChanges) {
        await batch.commit();
      }
      await loadAll(selectedSession, currentClass.id);
    }, "কিতাবের শিক্ষক নির্ধারণ সংরক্ষণ হয়েছে।");
  };

  // জামাতের কিতাব তালিকা সংরক্ষণ
  const saveClassSubjects = () => {
    if (!currentClass) return;
    run(async () => {
      const clean = draftSubjects.map((s) => ({
        id: s.id,
        name: s.name.trim(),
        full: Number(toEn(s.full)),
        pass: Number(toEn(s.pass) || NaN),
      }));

      if (
        clean.some(
          (s) => !s.name || !(s.full > 0) || !(s.pass >= 0 && s.pass <= s.full)
        )
      ) {
        throw new Error("কিতাবের নাম, পূর্ণ নম্বর ও পাস নম্বর ঠিকমতো দিন।");
      }

      await updateDoc(doc(db, "classes", currentClass.id), { subjects: clean });
      await loadAll(selectedSession, currentClass.id);
    }, "জামাতের কিতাব সংরক্ষণ হয়েছে।");
  };

  return (
    <>
      <h1>
        শিক্ষাবর্ষ ব্যবস্থাপনা (/academicyear)
        {selectedSession ? ` — ${toBn(selectedSession)}` : ""}
      </h1>

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", gap: "12px" }}>
          <div className="row" style={{ gap: "8px", alignItems: "flex-end" }}>
            <label>
              ১. শিক্ষাবর্ষ নির্বাচন করুন
              <select
                value={selectedSession}
                onChange={(e) => handleSessionChange(e.target.value)}
              >
                {sessions.length === 0 && (
                  <option value="">কোনো শিক্ষাবর্ষ নেই</option>
                )}
                {sessions.map((s) => (
                  <option key={s.id} value={s.name}>
                    {toBn(s.name)}
                  </option>
                ))}
              </select>
            </label>

            {selectedSession && (
              <button
                type="button"
                className="danger"
                disabled={busy}
                onClick={deleteSession}
              >
                শিক্ষাবর্ষ ডিলিট
              </button>
            )}
          </div>

          <form className="row" onSubmit={createSession}>
            <label>
              নতুন শিক্ষাবর্ষ তৈরি
              <input
                value={newYear}
                onChange={(e) => setNewYear(e.target.value)}
                placeholder="যেমন: ১৪৪৭-৪৮"
              />
            </label>
            <button type="submit" disabled={busy}>
              বর্ষ তৈরি
            </button>
          </form>
        </div>

        <hr style={{ margin: "14px 0", borderColor: "#e2e8f0" }} />

        <div className="row" style={{ justifyContent: "space-between", gap: "12px" }}>
          <label>
            ২. বিশেষ জামাত নির্বাচন করুন ({toBn(selectedSession || "—")} বর্ষের বিশেষ জামাত)
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
            >
              {sessionClasses.length === 0 && (
                <option value="">কোনো বিশেষ জামাত নেই</option>
              )}
              {sessionClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (বিশেষ জামাত)
                </option>
              ))}
            </select>
          </label>

          <form className="row" onSubmit={createSpecialClass}>
            <label>
              নতুন বিশেষ জামাত যোগ
              <input
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                placeholder="যেমন: বিশেষ হিফজ / দাওরা"
              />
            </label>
            <button type="submit" disabled={busy}>
              বিশেষ জামাত যোগ
            </button>
          </form>
        </div>

        {selectedSession && currentClass && (
          <>
            <hr style={{ margin: "14px 0", borderColor: "#e2e8f0" }} />

            <div>
              <h3 style={{ marginTop: 0 }}>
                {currentClass.name} — কিতাব ও শিক্ষক নির্বাচন
              </h3>
              <p className="muted" style={{ marginTop: 0 }}>
                প্রতিটি কিতাবের পাশে ড্রপডাউন থেকে শিক্ষক নির্বাচন করুন।
              </p>

              {draftSubjects.map((s, i) => {
                const isSavedSubject = (currentClass.subjects || []).some(
                  (saved) => saved.id === s.id
                );
                const assignedTeacherId = isSavedSubject
                  ? getAssignedTeacherIdForSubject(currentClass.id, s.id)
                  : "";

                return (
                  <div className="row" key={s.id} style={{ alignItems: "flex-end" }}>
                    <label>
                      কিতাব
                      <input
                        value={s.name}
                        onChange={(e) => editDraftSubject(i, "name", e.target.value)}
                      />
                    </label>
                    <label>
                      পূর্ণ নম্বর
                      <input
                        className="small"
                        value={s.full}
                        onChange={(e) => editDraftSubject(i, "full", e.target.value)}
                      />
                    </label>
                    <label>
                      পাস নম্বর
                      <input
                        className="small"
                        value={s.pass}
                        onChange={(e) => editDraftSubject(i, "pass", e.target.value)}
                      />
                    </label>
                    <label>
                      শিক্ষক নির্বাচন
                      <select
                        value={assignedTeacherId}
                        disabled={busy || !isSavedSubject}
                        onChange={(e) =>
                          handleSelectTeacherForSubject(s.id, e.target.value)
                        }
                      >
                        <option value="">
                          {isSavedSubject
                            ? "-- শিক্ষক নির্বাচন করুন --"
                            : "-- আগে কিতাব সংরক্ষণ করুন --"}
                        </option>
                        {teachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} {t.phone ? `(${t.phone})` : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="danger"
                      onClick={() =>
                        setDraftSubjects(draftSubjects.filter((_, j) => j !== i))
                      }
                    >
                      বাদ
                    </button>
                  </div>
                );
              })}

              <p className="row" style={{ marginTop: "12px" }}>
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    setDraftSubjects([
                      ...draftSubjects,
                      {
                        id: Math.random().toString(36).slice(2, 10),
                        name: "",
                        full: 100,
                        pass: 35,
                      },
                    ])
                  }
                >
                  + কিতাব
                </button>
                <button type="button" disabled={busy} onClick={saveClassSubjects}>
                  কিতাব সংরক্ষণ
                </button>
              </p>
            </div>
          </>
        )}
      </div>

      {view}
    </>
  );
}
