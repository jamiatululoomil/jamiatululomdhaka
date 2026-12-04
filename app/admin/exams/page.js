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
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
  getClasses,
  getEnrollments,
  getExams,
  getSettings,
  loadClassResults,
  publishClass,
  unpublishClass,
} from "@/lib/data";
import { ABSENT, toBn, toEn } from "@/lib/result.mjs";
import { useAction } from "@/components/ui";
import { Marksheet, Tabulation } from "@/components/sheets";

function getSubjectsForExam(exam, cls) {
  const custom = exam?.examSubjects?.[cls.id];
  return Array.isArray(custom) && custom.length > 0 ? custom : cls.subjects || [];
}

function summarizeAttendance(data, enrollments, cls) {
  const rows = Array.isArray(data?.rows) ? data.rows : [];
  const totalStudents = rows.length;

  const enrollByStudentId = new Map(
    (enrollments || []).map((st) => [st.studentId, st])
  );

  let nonParticipants = 0;
  let sickOrAbsent = 0;
  let leftCount = 0;

  for (const r of rows) {
    const st = enrollByStudentId.get(r.studentId) || {};
    const status = String(st.status || st.state || r.status || "").toLowerCase();

    const isLeft =
      Boolean(st.left) ||
      Boolean(st.isLeft) ||
      ["left", "inactive", "dropped", "chole_geche", "বাদ"].includes(status);

    const isSick =
      Boolean(st.sick) ||
      Boolean(st.isSick) ||
      ["sick", "ill", "অসুস্থ"].includes(status);

    const lines = Array.isArray(r.lines) ? r.lines : [];
    const hasAnyScore = lines.some(
      (l) => typeof l.score === "number" && !Number.isNaN(l.score)
    );
    const allAbsent =
      lines.length > 0 &&
      lines.every((l) => l.score === ABSENT || l.score === "A" || l.score === "অ");

    if (isLeft) {
      leftCount += 1;
      nonParticipants += 1;
    } else if (isSick || (allAbsent && !hasAnyScore)) {
      sickOrAbsent += 1;
      nonParticipants += 1;
    } else if (!hasAnyScore && lines.length > 0) {
      nonParticipants += 1;
    }
  }

  const participated = Math.max(0, totalStudents - nonParticipants);
  return {
    totalStudents,
    participated,
    sickOrAbsent,
    leftCount,
    subjectCount: getSubjectsForExam(data?.exam || {}, cls).length,
  };
}

export default function Exams() {
  const [sessionDocs, setSessionDocs] = useState([]); // { id, name }
  const [exams, setExams] = useState([]);
  const [classes, setClasses] = useState([]);

  // শিক্ষাবর্ষ তৈরি ও সার্চ
  const [newYear, setNewYear] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedYear, setExpandedYear] = useState("");

  // যে শিক্ষাবর্ষের পাশে ইনলাইন "+ পরীক্ষা" বক্স খোলা আছে
  const [addingForYear, setAddingForYear] = useState("");
  const [inlineExamName, setInlineExamName] = useState("");

  // Chrome-এর মতো পাশাপাশি খোলা পরীক্ষার ট্যাবগুলো
  const [openTabIds, setOpenTabIds] = useState([]);
  const [activeExamId, setActiveExamId] = useState("");

  // জামাতভিত্তিক অংশগ্রহণকারীর শর্ত সংখ্যা (examId -> { [classId]: summary })
  const [attendanceMap, setAttendanceMap] = useState({});

  // প্রিভিউ ও কিতাব এডিট স্টেট
  const [preview, setPreview] = useState(null);
  const [allSheets, setAllSheets] = useState(false);
  const [editingCls, setEditingCls] = useState(null);
  const [draftSubjects, setDraftSubjects] = useState([]);

  const { busy, run, view } = useAction();

  const loadAll = async () => {
    const [e, c, sessSnap] = await Promise.all([
      getExams(),
      getClasses(),
      getDocs(query(collection(db, "sessions"), orderBy("createdAt", "desc"))).catch(
        () => null
      ),
    ]);

    setExams(e);
    setClasses(c);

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

    docsList.sort((a, b) => b.name.localeCompare(a.name));
    setSessionDocs(docsList);

    if (!expandedYear && docsList.length > 0) {
      setExpandedYear(docsList[0].name);
    }
  };

  useEffect(() => {
    run(loadAll);
  }, []);

  const currentExam = useMemo(
    () => exams.find((x) => x.id === activeExamId) || null,
    [exams, activeExamId]
  );

  // সার্চ অনুযায়ী শিক্ষাবর্ষ ফিল্টার
  const filteredSessions = useMemo(() => {
    const q = toEn(searchQuery).trim().toLowerCase();
    if (!q) return sessionDocs;

    return sessionDocs.filter((s) => {
      const yr = s.name;
      const yearMatch = toBn(yr).toLowerCase().includes(q) || yr.toLowerCase().includes(q);
      const examMatch = exams.some(
        (ex) => ex.session === yr && (ex.name || "").toLowerCase().includes(q)
      );
      return yearMatch || examMatch;
    });
  }, [sessionDocs, exams, searchQuery]);

  const getExamsForYear = (yr) => {
    const q = toEn(searchQuery).trim().toLowerCase();
    const list = exams.filter((ex) => ex.session === yr);
    if (!q) return list;
    const yearMatches = toBn(yr).toLowerCase().includes(q) || yr.toLowerCase().includes(q);
    if (yearMatches) return list;
    return list.filter((ex) => (ex.name || "").toLowerCase().includes(q));
  };

  // নতুন শিক্ষাবর্ষ বানানো
  const createSession = (e) => {
    e.preventDefault();
    run(async () => {
      const year = toEn(newYear).replace(/\//g, "-").trim();
      if (!year) throw new Error("শিক্ষাবর্ষ লিখুন (যেমন: ১৪৪৭-৪৮)।");

      const exists = sessionDocs.some((s) => s.name === year);
      if (!exists) {
        await addDoc(collection(db, "sessions"), {
          name: year,
          createdAt: Date.now(),
        });
      }

      setNewYear("");
      setExpandedYear(year);
      await loadAll();
    }, "শিক্ষাবর্ষ তৈরি হয়েছে।");
  };

  // শিক্ষাবর্ষ ডিলিট
  const deleteSession = (sessObj) => {
    const yrExams = exams.filter((ex) => ex.session === sessObj.name);
    if (yrExams.length > 0) {
      alert(
        `"${toBn(sessObj.name)}" শিক্ষাবর্ষে ${toBn(yrExams.length)}টি পরীক্ষা আছে। আগে সেগুলো ডিলিট করুন।`
      );
      return;
    }
    if (!confirm(`"${toBn(sessObj.name)}" শিক্ষাবর্ষটি ডিলিট করবেন?`)) return;

    run(async () => {
      if (sessObj.fromDb && !sessObj.id.startsWith("virtual-")) {
        await deleteDoc(doc(db, "sessions", sessObj.id));
      }
      if (expandedYear === sessObj.name) setExpandedYear("");
      if (addingForYear === sessObj.name) {
        setAddingForYear("");
        setInlineExamName("");
      }
      await loadAll();
    }, "শিক্ষাবর্ষ ডিলিট হয়েছে।");
  };

  // লিস্টের পাশের "+ পরীক্ষা" থেকে সরাসরি পরীক্ষা যোগ
  const addInlineExam = (e, yr) => {
    e.preventDefault();
    run(async () => {
      const titleName = inlineExamName.trim();
      if (!titleName) throw new Error("পরীক্ষার নাম লিখুন।");

      const examSubjects = {};
      for (const c of classes) {
        examSubjects[c.id] = (c.subjects || []).map((s) => ({ ...s }));
      }

      const created = await addDoc(collection(db, "exams"), {
        name: titleName,
        session: yr,
        lockedClasses: [],
        publishedClasses: [],
        examSubjects,
      });

      setInlineExamName("");
      setAddingForYear("");
      setExpandedYear(yr);
      await loadAll();
      openExamTab(created.id);
    }, "পরীক্ষা যুক্ত হয়েছে।");
  };

  // ট্যাব ওপেন ও ক্লোজ
  const openExamTab = (id) => {
    setOpenTabIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setActiveExamId(id);
    setPreview(null);
    setEditingCls(null);
  };

  const closeExamTab = (e, id) => {
    e.stopPropagation();
    setOpenTabIds((prev) => {
      const next = prev.filter((x) => x !== id);
      if (activeExamId === id) {
        const fallback = next[next.length - 1] || "";
        setActiveExamId(fallback);
        setPreview(null);
        setEditingCls(null);
      }
      return next;
    });
  };

  // পরীক্ষা ডিলিট
  const deleteExamItem = (targetExam) => {
    if (!targetExam) return;
    if (targetExam.publishedClasses?.length > 0) {
      alert("এই পরীক্ষায় প্রকাশিত ফলাফল আছে। আগে জামাতের প্রকাশ বাতিল করুন, তারপর পরীক্ষা ডিলিট করুন।");
      return;
    }
    if (!confirm(`"${targetExam.name} (${toBn(targetExam.session)})" পরীক্ষাটি স্থায়ীভাবে ডিলিট করবেন?`)) {
      return;
    }

    run(async () => {
      await deleteDoc(doc(db, "exams", targetExam.id));
      setOpenTabIds((prev) => prev.filter((x) => x !== targetExam.id));
      if (activeExamId === targetExam.id) {
        setActiveExamId("");
        setPreview(null);
        setEditingCls(null);
      }
      await loadAll();
    }, "পরীক্ষা ডিলিট হয়েছে।");
  };

  // জামাতভিত্তিক অংশগ্রহণকারীর শর্ত সংখ্যা লোড
  const refreshAttendance = async (targetExam, cls) => {
    const settings = await getSettings();
    const effectiveSubjects = getSubjectsForExam(targetExam, cls);
    const clsWithSubjects = { ...cls, subjects: effectiveSubjects };
    const [data, enrollments] = await Promise.all([
      loadClassResults(targetExam, clsWithSubjects, settings),
      getEnrollments(targetExam.session, cls.id),
    ]);
    const summary = summarizeAttendance({ ...data, exam: targetExam }, enrollments, cls);

    setAttendanceMap((prev) => ({
      ...prev,
      [targetExam.id]: {
        ...(prev[targetExam.id] || {}),
        [cls.id]: summary,
      },
    }));

    return { settings, clsWithSubjects, data, summary };
  };

  const check = (cls) => {
    if (!currentExam) return;
    run(async () => {
      setPreview(null);
      setEditingCls(null);
      const { settings, clsWithSubjects, data } = await refreshAttendance(currentExam, cls);
      setAllSheets(false);
      setPreview({ cls: clsWithSubjects, settings, ...data });
    });
  };

  const changePublish = (cls, publish) => {
    if (!currentExam) return;
    if (
      !confirm(
        publish
          ? `${cls.name}-এর ফলাফল প্রকাশ করবেন? নম্বর লক হয়ে যাবে।`
          : `${cls.name}-এর প্রকাশ বাতিল করবেন? নম্বর আবার বদলানো যাবে।`
      )
    ) {
      return;
    }
    run(async () => {
      const effectiveSubjects = getSubjectsForExam(currentExam, cls);
      const clsWithSubjects = { ...cls, subjects: effectiveSubjects };
      try {
        await (publish ? publishClass : unpublishClass)(currentExam, clsWithSubjects);
      } finally {
        await loadAll();
      }
    }, publish ? "ফলাফল প্রকাশ হয়েছে।" : "প্রকাশ বাতিল হয়েছে।");
  };

  // নির্দিষ্ট পরীক্ষার নির্দিষ্ট জামাতের কিতাব এডিট
  const openSubjectEditor = (cls) => {
    if (!currentExam) return;
    setPreview(null);
    setEditingCls(cls);
    setDraftSubjects(getSubjectsForExam(currentExam, cls).map((s) => ({ ...s })));
  };

  const editDraft = (index, key, value) => {
    setDraftSubjects((prev) => prev.map((s, i) => (i === index ? { ...s, [key]: value } : s)));
  };

  const saveExamSubjects = () => {
    if (!currentExam || !editingCls) return;
    run(async () => {
      const clean = draftSubjects.map((s) => ({
        id: s.id,
        name: s.name.trim(),
        full: Number(toEn(s.full)),
        pass: Number(toEn(s.pass) || NaN),
      }));

      if (clean.some((s) => !s.name || !(s.full > 0) || !(s.pass >= 0 && s.pass <= s.full))) {
        throw new Error("কিতাবের নাম, পূর্ণ নম্বর ও পাস নম্বর ঠিকমতো দিন।");
      }

      const nextMap = {
        ...(currentExam.examSubjects || {}),
        [editingCls.id]: clean,
      };

      await updateDoc(doc(db, "exams", currentExam.id), { examSubjects: nextMap });
      setEditingCls(null);
      await loadAll();
    }, "এই পরীক্ষার কিতাব সংরক্ষণ হয়েছে।");
  };

  const syncFromMaster = (cls) => {
    if (!currentExam) return;
    if (!confirm(`"${cls.name}" জামাতের কিতাব মাস্টার তালিকা থেকে সিঙ্ক করবেন?`)) return;
    run(async () => {
      const nextMap = {
        ...(currentExam.examSubjects || {}),
        [cls.id]: (cls.subjects || []).map((s) => ({ ...s })),
      };
      await updateDoc(doc(db, "exams", currentExam.id), { examSubjects: nextMap });
      if (editingCls?.id === cls.id) {
        setDraftSubjects((cls.subjects || []).map((s) => ({ ...s })));
      }
      await loadAll();
    }, "মাস্টার কিতাব থেকে সিঙ্ক হয়েছে।");
  };

  const title =
    preview &&
    currentExam &&
    `${preview.settings.madrasaName} — ${currentExam.name} (${toBn(currentExam.session)}) — ${preview.cls.name}`;

  return (
    <>
      <h1 className="no-print">শিক্ষাবর্ষ ও পরীক্ষা</h1>

      {/* শিক্ষাবর্ষ বানানোর ইনপুট */}
      <form className="card row no-print" onSubmit={createSession}>
        <label>
          নতুন শিক্ষাবর্ষ
          <input
            value={newYear}
            onChange={(e) => setNewYear(e.target.value)}
            placeholder="যেমন: ১৪৪৭-৪৮"
          />
        </label>
        <button type="submit" disabled={busy}>
          বর্ষ যোগ করুন
        </button>
      </form>

      {/* সার্চ বার ও শিক্ষাবর্ষের লিস্ট (পাশেই "+ পরীক্ষা" ও ডিলিট বাটন) */}
      <div className="card no-print">
        <div className="row" style={{ marginBottom: "12px" }}>
          <label style={{ flex: 1 }}>
            খুঁজুন
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="শিক্ষাবর্ষ বা পরীক্ষার নাম লিখে খুঁজুন..."
            />
          </label>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {filteredSessions.length === 0 && (
            <p className="muted">কোনো শিক্ষাবর্ষ পাওয়া যায়নি।</p>
          )}

          {filteredSessions.map((sessObj) => {
            const yr = sessObj.name;
            const yrExams = getExamsForYear(yr);
            const isExpanded = expandedYear === yr || Boolean(searchQuery.trim());
            const isAddingHere = addingForYear === yr;

            return (
              <div
                key={sessObj.id}
                style={{
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  padding: "10px 12px",
                  backgroundColor: "#fff",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                  }}
                >
                  <div
                    onClick={() => setExpandedYear(isExpanded && expandedYear === yr ? "" : yr)}
                    style={{
                      cursor: "pointer",
                      fontWeight: 700,
                      flex: 1,
                    }}
                  >
                    {isExpanded ? "▾" : "▸"} শিক্ষাবর্ষ: {toBn(yr)} ({toBn(yrExams.length)}টি পরীক্ষা)
                  </div>

                  <div className="row" style={{ gap: "6px" }}>
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy}
                      onClick={() => {
                        setExpandedYear(yr);
                        setAddingForYear(isAddingHere ? "" : yr);
                        setInlineExamName("");
                      }}
                    >
                      + পরীক্ষা
                    </button>
                    <button
                      type="button"
                      className="danger"
                      disabled={busy}
                      onClick={() => deleteSession(sessObj)}
                    >
                      বর্ষ ডিলিট
                    </button>
                  </div>
                </div>

                {/* লিস্টের পাশের "+ পরীক্ষা" বাটনে ক্লিক করলে এই ছোট ইনলাইন বক্সটি খুলবে */}
                {isAddingHere && (
                  <form
                    onSubmit={(e) => addInlineExam(e, yr)}
                    className="row"
                    style={{
                      marginTop: "10px",
                      paddingTop: "10px",
                      borderTop: "1px dashed #cbd5e1",
                    }}
                  >
                    <input
                      value={inlineExamName}
                      onChange={(e) => setInlineExamName(e.target.value)}
                      placeholder={`${toBn(yr)} বর্ষের পরীক্ষার নাম`}
                      autoFocus
                    />
                    <button type="submit" disabled={busy}>
                      যোগ করুন
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        setAddingForYear("");
                        setInlineExamName("");
                      }}
                    >
                      বাতিল
                    </button>
                  </form>
                )}

                {isExpanded && (
                  <div
                    style={{
                      marginTop: "10px",
                      paddingTop: "8px",
                      borderTop: "1px solid #e2e8f0",
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "8px",
                    }}
                  >
                    {yrExams.length === 0 && (
                      <span className="muted">এই শিক্ষাবর্ষে এখনো কোনো পরীক্ষা নেই।</span>
                    )}
                    {yrExams.map((ex) => {
                      const isOpen = openTabIds.includes(ex.id);
                      const isCurrent = activeExamId === ex.id;
                      return (
                        <button
                          key={ex.id}
                          type="button"
                          className={isCurrent ? "" : "secondary"}
                          onClick={() => openExamTab(ex.id)}
                        >
                          {ex.name} {isOpen ? "(খোলা)" : ""}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Chrome-এর মতো পাশাপাশি খোলা পরীক্ষার ট্যাব বার */}
      {openTabIds.length > 0 && (
        <div
          className="card no-print"
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "6px",
            padding: "8px 10px",
            backgroundColor: "#f1f5f9",
          }}
        >
          {openTabIds.map((id) => {
            const tabExam = exams.find((x) => x.id === id);
            if (!tabExam) return null;
            const active = activeExamId === id;

            return (
              <div
                key={id}
                onClick={() => {
                  setActiveExamId(id);
                  setPreview(null);
                  setEditingCls(null);
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "6px 12px",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontWeight: active ? 700 : 500,
                  backgroundColor: active ? "#0f766e" : "#ffffff",
                  color: active ? "#ffffff" : "#0f172a",
                  border: "1px solid #cbd5e1",
                }}
              >
                <span>
                  {tabExam.name} ({toBn(tabExam.session)})
                </span>
                <span
                  role="button"
                  title="ট্যাব বন্ধ করুন"
                  onClick={(e) => closeExamTab(e, id)}
                  style={{
                    fontWeight: 700,
                    padding: "0 4px",
                    lineHeight: 1,
                  }}
                >
                  ×
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* সক্রিয় পরীক্ষার জামাত টেবিল ও অংশগ্রহণকারীর শর্ত সংখ্যা */}
      {currentExam && (
        <div className="card no-print">
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
              marginBottom: "12px",
            }}
          >
            <div>
              <h2 style={{ margin: 0 }}>
                {currentExam.name} — শিক্ষাবর্ষ {toBn(currentExam.session)}
              </h2>
            </div>
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={() => deleteExamItem(currentExam)}
            >
              পরীক্ষা ডিলিট
            </button>
          </div>

          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>জামাত</th>
                  <th>কিতাব</th>
                  <th>অংশগ্রহণ / শর্ত সংখ্যা</th>
                  <th>অবস্থা</th>
                  <th>কাজ</th>
                </tr>
              </thead>
              <tbody>
                {classes.map((c) => {
                  const published = currentExam.publishedClasses?.includes(c.id);
                  const locked = currentExam.lockedClasses?.includes(c.id);
                  const activeSubjects = getSubjectsForExam(currentExam, c);
                  const att = attendanceMap[currentExam.id]?.[c.id];

                  return (
                    <tr key={c.id}>
                      <td>{c.name}</td>
                      <td>{toBn(activeSubjects.length)}টি</td>
                      <td>
                        {att ? (
                          <div>
                            <div>
                              <strong>অংশগ্রহণ: {toBn(att.participated)}</strong> / {toBn(att.totalStudents)} জন
                            </div>
                            <small className="muted">
                              অসুস্থ/অনুপস্থিত: {toBn(att.sickOrAbsent)} | চলে গেছে: {toBn(att.leftCount)}
                            </small>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="secondary"
                            disabled={busy}
                            onClick={() => run(() => refreshAttendance(currentExam, c))}
                          >
                            সংখ্যা দেখুন
                          </button>
                        )}
                      </td>
                      <td>{published ? "প্রকাশিত" : locked ? "লক (প্রকাশ অসম্পূর্ণ)" : "খোলা"}</td>
                      <td className="row">
                        <button
                          type="button"
                          className="secondary"
                          disabled={busy || published}
                          onClick={() => openSubjectEditor(c)}
                        >
                          কিতাব
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          disabled={busy || published}
                          onClick={() => syncFromMaster(c)}
                        >
                          সিঙ্ক
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          disabled={busy}
                          onClick={() => check(c)}
                        >
                          যাচাই
                        </button>
                        {!published && (
                          <button type="button" disabled={busy} onClick={() => changePublish(c, true)}>
                            প্রকাশ
                          </button>
                        )}
                        {(published || locked) && (
                          <button
                            type="button"
                            className="danger"
                            disabled={busy}
                            onClick={() => changePublish(c, false)}
                          >
                            বাতিল
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* নির্বাচিত পরীক্ষার নির্দিষ্ট জামাতের কিতাব সম্পাদনা */}
      {editingCls && currentExam && (
        <div className="card no-print">
          <h3>
            {currentExam.name} ({toBn(currentExam.session)}) — {editingCls.name} এর কিতাব
          </h3>
          {draftSubjects.map((s, i) => (
            <div className="row" key={s.id}>
              <label>
                কিতাব
                <input value={s.name} onChange={(e) => editDraft(i, "name", e.target.value)} />
              </label>
              <label>
                পূর্ণ
                <input
                  className="small"
                  value={s.full}
                  onChange={(e) => editDraft(i, "full", e.target.value)}
                />
              </label>
              <label>
                পাস
                <input
                  className="small"
                  value={s.pass}
                  onChange={(e) => editDraft(i, "pass", e.target.value)}
                />
              </label>
              <button
                type="button"
                className="danger"
                onClick={() => setDraftSubjects(draftSubjects.filter((_, j) => j !== i))}
              >
                বাদ
              </button>
            </div>
          ))}
          <p className="row">
            <button
              type="button"
              className="secondary"
              onClick={() =>
                setDraftSubjects([
                  ...draftSubjects,
                  { id: Math.random().toString(36).slice(2, 10), name: "", full: 100, pass: 35 },
                ])
              }
            >
              + কিতাব
            </button>
            <button type="button" disabled={busy} onClick={saveExamSubjects}>
              সংরক্ষণ
            </button>
            <button type="button" className="secondary" onClick={() => setEditingCls(null)}>
              বাতিল
            </button>
          </p>
        </div>
      )}

      {view}

      {/* প্রিভিউ / ট্যাবুলেশন / মার্কশিট */}
      {preview && currentExam && (
        <>
          <div className="row no-print">
            <button type="button" onClick={() => window.print()}>
              প্রিন্ট / PDF
            </button>
            <button type="button" className="secondary" onClick={() => setAllSheets(!allSheets)}>
              {allSheets ? "ফলাফল শিট দেখুন" : "সব মার্কশিট দেখুন"}
            </button>
          </div>
          {preview.missing.length > 0 && (
            <div className="msg error no-print">
              নম্বর বাকি {toBn(preview.missing.length)}টি:{"\n"}
              {preview.missing.slice(0, 20).join("\n")}
            </div>
          )}
          {allSheets
            ? preview.rows.map((r) => (
                <div key={r.studentId} style={{ breakAfter: "page" }}>
                  <Marksheet
                    r={{
                      ...r,
                      madrasaName: preview.settings.madrasaName,
                      examName: currentExam.name,
                      session: currentExam.session,
                      className: preview.cls.name,
                    }}
                  />
                </div>
              ))
            : <Tabulation title={title} subjects={preview.cls.subjects} rows={preview.rows} />}
          <p className="muted no-print">
            এটি বর্তমান নম্বর ও সেটিংস থেকে হিসাব করা। প্রকাশিত ফলাফল বদলাতে আগে বাতিল করে আবার প্রকাশ করুন।
          </p>
        </>
      )}
    </>
  );
}