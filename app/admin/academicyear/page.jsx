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
import {
  getAll,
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

// নির্দিষ্ট পরীক্ষার জন্য কিতাব তালিকা বের করা (কাস্টম থাকলে সেটি, নতুবা জামাতের মূল কিতাব)
function getSubjectsForExam(exam, cls) {
  const custom = exam?.examSubjects?.[cls.id];
  return Array.isArray(custom) && custom.length > 0 ? custom : cls.subjects || [];
}

// পরীক্ষায় অংশগ্রহণকারী, অসুস্থ/অনুপস্থিত এবং চলে যাওয়া শিক্ষার্থীর সংক্ষিপ্ত হিসাব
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

// ছাত্র নতুন নাকি পুরোনো তা নির্ধারণ করা
function getStudentTypeLabel(st, enroll) {
  const raw = String(
    enroll?.studentType ||
      enroll?.admissionType ||
      enroll?.type ||
      st?.studentType ||
      st?.admissionType ||
      st?.type ||
      ""
  ).toLowerCase();

  if (["old", "returning", "purono", "পুরোনো", "পুরাতন"].includes(raw)) {
    return "পুরোনো ছাত্র";
  }
  if (["new", "notun", "নতুন"].includes(raw)) {
    return "নতুন ছাত্র";
  }
  return enroll?.isReturning || st?.isReturning ? "পুরোনো ছাত্র" : "নতুন ছাত্র";
}

export default function AcademicYearPage() {
  // শিক্ষাবর্ষ সংক্রান্ত স্টেট
  const [sessions, setSessions] = useState([]);
  const [selectedSession, setSelectedSession] = useState("");
  const [newYear, setNewYear] = useState("");

  // জামাত সংক্রান্ত স্টেট (মাস্টার জামাত বনাম শিক্ষাবর্ষ-ভিত্তিক বিশেষ জামাত)
  const [allClasses, setAllClasses] = useState([]);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [newClassName, setNewClassName] = useState("");
  const [isNewClassMaster, setIsNewClassMaster] = useState(false);

  // জামাতের ভেতরে ২টি শাখা: "admission" (ভর্তি) | "kitab_teacher" (কিতাব ও শিক্ষক)
  const [activeBranch, setActiveBranch] = useState("admission");

  // অন্য পেজ থেকে আসা ছাত্র ও শিক্ষক তালিকা এবং বর্তমান জামাতের ভর্তি তথ্য
  const [students, setStudents] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [studentSearch, setStudentSearch] = useState("");
  const [admissionTypeChoice, setAdmissionTypeChoice] = useState("new");

  // কিতাব এডিট স্টেট
  const [draftSubjects, setDraftSubjects] = useState([]);

  // শিক্ষাবর্ষের একাধিক পরীক্ষা ও ফলাফল স্টেট
  const [exams, setExams] = useState([]);
  const [activeExamId, setActiveExamId] = useState("");
  const [newExamName, setNewExamName] = useState("");
  const [attendanceMap, setAttendanceMap] = useState({});
  const [preview, setPreview] = useState(null);
  const [allSheets, setAllSheets] = useState(false);

  const { busy, run, view } = useAction();

  // নির্দিষ্ট শিক্ষাবর্ষ ও জামাতের ভর্তি তালিকা নিরাপদে লোড করা
  const loadEnrollmentsSafe = async (sessionName, classId) => {
    if (!sessionName || !classId) return [];
    try {
      const res = await getEnrollments(sessionName, classId);
      if (Array.isArray(res) && res.length > 0) return res;
    } catch {
      // ফলব্যাক কুয়েরি নিচে চলবে
    }
    const allEnroll = await getAll("enrollments").catch(() => []);
    return allEnroll.filter(
      (item) =>
        String(item.session || "").trim() === String(sessionName).trim() &&
        item.classId === classId
    );
  };

  // নির্দিষ্ট শিক্ষাবর্ষের নিজস্ব বিশেষ জামাত + মাস্টার জামাত ফিল্টার
  // বিশেষ জামাত (isMaster !== true এবং session নির্দিষ্ট) শুধুমাত্র ওই শিক্ষাবর্ষেই থাকবে, অন্য বর্ষে যাবে না
  const filterClassesForSession = (classesList, yr) => {
    return classesList.filter((c) => {
      const clsSession = String(c.session || "").trim();
      if (Boolean(c.isMaster) || !clsSession) {
        return true; // মাস্টার জামাত সব শিক্ষাবর্ষে থাকবে
      }
      return clsSession === String(yr).trim(); // বিশেষ জামাত কেবল নিজ শিক্ষাবর্ষে থাকবে
    });
  };

  // সব ডেটা লোড করা
  const loadAll = async (preferredSession = "", preferredClassId = "") => {
    const [e, c, sessSnap, allUsers, allStudents] = await Promise.all([
      getExams(),
      getClasses(),
      getDocs(query(collection(db, "sessions"), orderBy("createdAt", "desc"))).catch(
        () => null
      ),
      getAll("users").catch(() => []),
      getAll("students").catch(() => []),
    ]);

    setExams(e);
    setAllClasses(c);
    setStudents(allStudents);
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

    docsList.sort((a, b) => b.name.localeCompare(a.name));
    setSessions(docsList);

    const nextSession =
      preferredSession || selectedSession || docsList[0]?.name || "";
    setSelectedSession(nextSession);

    const visibleClasses = filterClassesForSession(c, nextSession);
    const candidateClassId = preferredClassId || selectedClassId;
    const validClass = visibleClasses.find((cls) => cls.id === candidateClassId);
    const nextClassId = validClass ? validClass.id : visibleClasses[0]?.id || "";
    setSelectedClassId(nextClassId);

    const sessionExams = e.filter((ex) => ex.session === nextSession);
    if (!sessionExams.some((ex) => ex.id === activeExamId)) {
      setActiveExamId(sessionExams[0]?.id || "");
    }

    if (nextSession && nextClassId) {
      const enrolledList = await loadEnrollmentsSafe(nextSession, nextClassId);
      setEnrollments(enrolledList);
    } else {
      setEnrollments([]);
    }
  };

  useEffect(() => {
    run(() => loadAll());
  }, []);

  // বর্তমান শিক্ষাবর্ষের জামাতসমূহ (মাস্টার জামাত + শুধুমাত্র এই শিক্ষাবর্ষের বিশেষ জামাত)
  const sessionClasses = useMemo(
    () => filterClassesForSession(allClasses, selectedSession),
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

  const sessionExams = useMemo(
    () => exams.filter((ex) => ex.session === selectedSession),
    [exams, selectedSession]
  );

  const currentExam = useMemo(
    () => sessionExams.find((ex) => ex.id === activeExamId) || null,
    [sessionExams, activeExamId]
  );

  const studentById = useMemo(
    () => new Map(students.map((st) => [st.id, st])),
    [students]
  );

  const enrolledStudentIds = useMemo(
    () => new Set(enrollments.map((en) => en.studentId || en.id)),
    [enrollments]
  );

  // সার্চ অনুযায়ী এখনো ভর্তি না হওয়া ছাত্রদের ফিল্টার করা (ড্রপডাউন ছাড়া সরাসরি তালিকা)
  const matchingStudentsForAdmission = useMemo(() => {
    const q = toEn(studentSearch).trim().toLowerCase();
    if (!q) return [];
    return students
      .filter((st) => {
        if (enrolledStudentIds.has(st.id)) return false;
        const name = String(st.name || st.fullName || "").toLowerCase();
        const roll = String(st.roll || "").toLowerCase();
        const phone = String(st.phone || "").toLowerCase();
        return name.includes(q) || roll.includes(q) || phone.includes(q);
      })
      .slice(0, 15);
  }, [students, enrolledStudentIds, studentSearch]);

  // শিক্ষাবর্ষ পরিবর্তন হ্যান্ডলার
  const handleSessionChange = (yr) => {
    setSelectedSession(yr);
    setPreview(null);
    const visible = filterClassesForSession(allClasses, yr);
    const keepClass = visible.some((c) => c.id === selectedClassId)
      ? selectedClassId
      : visible[0]?.id || "";
    setSelectedClassId(keepClass);

    const firstExam = exams.find((ex) => ex.session === yr);
    setActiveExamId(firstExam?.id || "");

    run(async () => {
      if (yr && keepClass) {
        setEnrollments(await loadEnrollmentsSafe(yr, keepClass));
      } else {
        setEnrollments([]);
      }
    });
  };

  // জামাত পরিবর্তন হ্যান্ডলার
  const handleClassChange = (clsId) => {
    setSelectedClassId(clsId);
    setPreview(null);
    run(async () => {
      if (selectedSession && clsId) {
        setEnrollments(await loadEnrollmentsSafe(selectedSession, clsId));
      } else {
        setEnrollments([]);
      }
    });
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
      setPreview(null);
      await loadAll(year, selectedClassId);
    }, "শিক্ষাবর্ষ তৈরি হয়েছে।");
  };

  // নতুন জামাত যোগ (শিক্ষাবর্ষের নিজস্ব বিশেষ জামাত অথবা মাস্টার জামাত)
  const createClass = (e) => {
    e.preventDefault();
    run(async () => {
      if (!selectedSession) throw new Error("আগে একটি শিক্ষাবর্ষ নির্বাচন করুন।");
      if (!newClassName.trim()) throw new Error("জামাতের নাম লিখুন।");

      const created = await addDoc(collection(db, "classes"), {
        name: newClassName.trim(),
        session: isNewClassMaster ? "" : selectedSession,
        isMaster: Boolean(isNewClassMaster),
        order: Date.now(),
        subjects: [],
      });

      setNewClassName("");
      setIsNewClassMaster(false);
      setPreview(null);
      await loadAll(selectedSession, created.id);
    }, isNewClassMaster ? "মাস্টার জামাত যুক্ত হয়েছে।" : "এই শিক্ষাবর্ষের বিশেষ জামাত যুক্ত হয়েছে।");
  };

  // জামাতের ধরন পরিবর্তন (বিশেষ জামাত <-> মাস্টার জামাত)
  const toggleClassMasterScope = (cls) => {
    if (!cls || !selectedSession) return;
    const currentlyMaster = Boolean(cls.isMaster) || !String(cls.session || "").trim();
    const makeMaster = !currentlyMaster;

    run(async () => {
      await updateDoc(doc(db, "classes", cls.id), {
        isMaster: makeMaster,
        session: makeMaster ? "" : selectedSession,
      });
      await loadAll(selectedSession, cls.id);
    }, makeMaster ? "মাস্টার জামাত হিসেবে সেট করা হয়েছে (সব বর্ষে দেখাবে)।" : `শুধুমাত্র ${toBn(selectedSession)} শিক্ষাবর্ষের বিশেষ জামাত করা হয়েছে।`);
  };

  // সার্চ তালিকা থেকে সরাসরি ছাত্রকে জামাতে ভর্তি করা
  const enrollStudentDirectly = (st) => {
    run(async () => {
      if (!selectedSession || !currentClass) {
        throw new Error("শিক্ষাবর্ষ ও জামাত নির্বাচন করুন।");
      }

      await addDoc(collection(db, "enrollments"), {
        studentId: st.id,
        studentName: st.name || st.fullName || "",
        roll: st.roll || "",
        session: selectedSession,
        classId: currentClass.id,
        className: currentClass.name,
        studentType: admissionTypeChoice,
        status: "active",
        createdAt: Date.now(),
      });

      setStudentSearch("");
      setEnrollments(await loadEnrollmentsSafe(selectedSession, currentClass.id));
    }, `${st.name || st.fullName || "ছাত্র"} এই জামাতে ভর্তি যুক্ত হয়েছে।`);
  };

  // ভর্তিকৃত ছাত্রের অবস্থা পরিবর্তন
  const updateEnrollmentStatus = (enrollId, status) => {
    run(async () => {
      await updateDoc(doc(db, "enrollments", enrollId), { status });
      setEnrollments(await loadEnrollmentsSafe(selectedSession, currentClass.id));
    }, "ভর্তির অবস্থা আপডেট হয়েছে।");
  };

  // ভর্তি তালিকা থেকে বাদ দেওয়া
  const removeEnrollment = (enroll) => {
    if (!confirm("এই জামাতের ভর্তি তালিকা থেকে ছাত্রটিকে বাদ দেবেন?")) return;
    run(async () => {
      await deleteDoc(doc(db, "enrollments", enroll.id));
      setEnrollments(await loadEnrollmentsSafe(selectedSession, currentClass.id));
    }, "ভর্তি তালিকা থেকে বাদ দেওয়া হয়েছে।");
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

  // প্রতিটি কিতাবের পাশের ড্রপডাউন থেকে শিক্ষক নির্বাচন ও সংরক্ষণ
  const handleSelectTeacherForSubject = (subjectId, newTeacherId) => {
    if (!currentClass) return;
    run(async () => {
      const plainKey = `${currentClass.id}__${subjectId}`;
      const scopedKey = `${selectedSession}__${currentClass.id}__${subjectId}`;
      const isSpecialClass =
        !Boolean(currentClass.isMaster) && Boolean(String(currentClass.session || "").trim());
      const targetKey = isSpecialClass ? scopedKey : plainKey;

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

  // শিক্ষাবর্ষের অধীনে নতুন পরীক্ষা তৈরি
  const createExam = (e) => {
    e.preventDefault();
    run(async () => {
      if (!selectedSession) throw new Error("শিক্ষাবর্ষ নির্বাচন করুন।");
      const titleName = newExamName.trim();
      if (!titleName) {
        throw new Error(
          "পরীক্ষার নাম লিখুন (যেমন: ১ম পরীক্ষা, ২য় পরীক্ষা, বার্ষিক পরীক্ষা)।"
        );
      }

      const examSubjects = {};
      for (const c of sessionClasses) {
        examSubjects[c.id] = (c.subjects || []).map((s) => ({ ...s }));
      }

      const created = await addDoc(collection(db, "exams"), {
        name: titleName,
        session: selectedSession,
        lockedClasses: [],
        publishedClasses: [],
        examSubjects,
      });

      setNewExamName("");
      setPreview(null);
      await loadAll(selectedSession, selectedClassId);
      setActiveExamId(created.id);
    }, "পরীক্ষা তৈরি হয়েছে।");
  };

  // পরীক্ষা ডিলিট
  const deleteExam = (targetExam) => {
    if (!targetExam) return;
    if (targetExam.publishedClasses?.length > 0) {
      alert(
        "এই পরীক্ষায় প্রকাশিত ফলাফল আছে। আগে প্রকাশ বাতিল করুন, তারপর ডিলিট করুন।"
      );
      return;
    }
    if (!confirm(`"${targetExam.name}" পরীক্ষাটি ডিলিট করবেন?`)) return;

    run(async () => {
      await deleteDoc(doc(db, "exams", targetExam.id));
      if (activeExamId === targetExam.id) {
        setActiveExamId("");
        setPreview(null);
      }
      await loadAll(selectedSession, selectedClassId);
    }, "পরীক্ষা ডিলিট হয়েছে।");
  };

  // অংশগ্রহণকারী ও ফলাফল লোড
  const refreshAttendance = async (targetExam, cls) => {
    const settings = await getSettings();
    const effectiveSubjects = getSubjectsForExam(targetExam, cls);
    const clsWithSubjects = { ...cls, subjects: effectiveSubjects };
    const [data, clsEnrollments] = await Promise.all([
      loadClassResults(targetExam, clsWithSubjects, settings),
      loadEnrollmentsSafe(targetExam.session, cls.id),
    ]);
    const summary = summarizeAttendance(
      { ...data, exam: targetExam },
      clsEnrollments,
      cls
    );

    setAttendanceMap((prev) => ({
      ...prev,
      [targetExam.id]: {
        ...(prev[targetExam.id] || {}),
        [cls.id]: summary,
      },
    }));

    return { settings, clsWithSubjects, data, summary };
  };

  const verifyAndPreview = (cls) => {
    if (!currentExam) return;
    run(async () => {
      setPreview(null);
      const { settings, clsWithSubjects, data } = await refreshAttendance(
        currentExam,
        cls
      );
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
        await (publish ? publishClass : unpublishClass)(
          currentExam,
          clsWithSubjects
        );
      } finally {
        await loadAll(selectedSession, cls.id);
      }
    }, publish ? "ফলাফল প্রকাশ হয়েছে।" : "প্রকাশ বাতিল হয়েছে।");
  };

  const activeSubjectsForClass = currentClass
    ? currentExam
      ? getSubjectsForExam(currentExam, currentClass)
      : currentClass.subjects || []
    : [];

  const isCurrentClassMaster =
    currentClass &&
    (Boolean(currentClass.isMaster) || !String(currentClass.session || "").trim());

  const title =
    preview &&
    currentExam &&
    `${preview.settings.madrasaName} — ${currentExam.name} (${toBn(currentExam.session)}) — ${preview.cls.name}`;

  return (
    <>
      <h1 className="no-print">
        শিক্ষাবর্ষ ব্যবস্থাপনা (/academicyear)
        {selectedSession ? ` — ${toBn(selectedSession)}` : ""}
      </h1>

      {/* ধাপ ১: শিক্ষাবর্ষ ও জামাত নির্বাচন (প্রতি শিক্ষাবর্ষের নিজস্ব বিশেষ জামাত + মাস্টার জামাত) */}
      <div className="card no-print">
        <div className="row" style={{ justifyContent: "space-between", gap: "12px" }}>
          <label>
            ১. শিক্ষাবর্ষ নির্বাচন করুন
            <select
              value={selectedSession}
              onChange={(e) => handleSessionChange(e.target.value)}
            >
              {sessions.length === 0 && <option value="">কোনো শিক্ষাবর্ষ নেই</option>}
              {sessions.map((s) => (
                <option key={s.id} value={s.name}>
                  {toBn(s.name)}
                </option>
              ))}
            </select>
          </label>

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
            ২. জামাত নির্বাচন করুন ({toBn(selectedSession)} বর্ষের জামাতসমূহ)
            <select
              value={selectedClassId}
              onChange={(e) => handleClassChange(e.target.value)}
            >
              {sessionClasses.length === 0 && <option value="">কোনো জামাত নেই</option>}
              {sessionClasses.map((c) => {
                const master =
                  Boolean(c.isMaster) || !String(c.session || "").trim();
                return (
                  <option key={c.id} value={c.id}>
                    {c.name} {master ? "(মাস্টার জামাত)" : `(বিশেষ জামাত - ${toBn(c.session)})`}
                  </option>
                );
              })}
            </select>
          </label>

          <form className="row" onSubmit={createClass}>
            <label>
              নতুন জামাত যোগ
              <input
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                placeholder="যেমন: তাকমীল / বিশেষ হিফজ"
              />
            </label>
            <label className="check" style={{ alignSelf: "flex-end", paddingBottom: "8px" }}>
              <input
                type="checkbox"
                checked={isNewClassMaster}
                onChange={(e) => setIsNewClassMaster(e.target.checked)}
              />
              মাস্টার জামাত (সব শিক্ষাবর্ষে থাকবে)
            </label>
            <button type="submit" disabled={busy}>
              জামাত যোগ
            </button>
          </form>
        </div>
      </div>

      {/* ধাপ ২: জামাতের অধীনে ২টি শাখা — ১. ভর্তি (নতুন ও পুরোনো ছাত্র), ২. কিতাব ও শিক্ষক */}
      {selectedSession && currentClass && (
        <div className="card no-print">
          <div
            className="row"
            style={{ justifyContent: "space-between", marginBottom: "12px" }}
          >
            <div>
              <h2 style={{ margin: 0 }}>
                {currentClass.name}{" "}
                <span className="muted" style={{ fontSize: "0.85em" }}>
                  {isCurrentClassMaster
                    ? "• মাস্টার জামাত (সব বর্ষে প্রযোজ্য)"
                    : `• বিশেষ জামাত (শুধুমাত্র ${toBn(selectedSession)} শিক্ষাবর্ষ)`}
                </span>
              </h2>
              <div style={{ marginTop: "6px" }}>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => toggleClassMasterScope(currentClass)}
                >
                  {isCurrentClassMaster
                    ? `শুধু ${toBn(selectedSession)} বর্ষের বিশেষ জামাত করুন`
                    : "মাস্টার জামাতে রূপান্তর করুন"}
                </button>
              </div>
            </div>

            <div className="row" style={{ gap: "8px" }}>
              <button
                type="button"
                className={activeBranch === "admission" ? "" : "secondary"}
                onClick={() => setActiveBranch("admission")}
              >
                ১. ভর্তি ({toBn(enrollments.length)} জন)
              </button>
              <button
                type="button"
                className={activeBranch === "kitab_teacher" ? "" : "secondary"}
                onClick={() => setActiveBranch("kitab_teacher")}
              >
                ২. কিতাব ও শিক্ষক ({toBn((currentClass.subjects || []).length)} কিতাব)
              </button>
            </div>
          </div>

          {/* শাখা ১: ভর্তি (নতুন ছাত্র ও পুরোনো ছাত্র — ড্রপডাউন ছাড়া সার্চ ও সরাসরি ভর্তি) */}
          {activeBranch === "admission" && (
            <div>
              <div className="row" style={{ marginBottom: "12px", gap: "10px" }}>
                <label style={{ flex: 1 }}>
                  ভর্তিযোগ্য ছাত্র খুঁজুন (নাম, রোল বা মোবাইল নম্বর লিখুন)
                  <input
                    type="search"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="ছাত্রের নাম বা রোল লিখুন..."
                  />
                </label>

                <label>
                  ভর্তির ধরন
                  <select
                    value={admissionTypeChoice}
                    onChange={(e) => setAdmissionTypeChoice(e.target.value)}
                  >
                    <option value="new">নতুন ছাত্র (অনলাইন/নতুন আবেদন)</option>
                    <option value="old">পুরোনো ছাত্র (যোগ্য হলে ভর্তি)</option>
                  </select>
                </label>
              </div>

              {studentSearch.trim() !== "" && (
                <div
                  style={{
                    marginBottom: "14px",
                    padding: "10px",
                    border: "1px dashed #94a3b8",
                    borderRadius: "8px",
                    backgroundColor: "#f8fafc",
                  }}
                >
                  <strong>খুঁজে পাওয়া ছাত্রসমূহ:</strong>
                  {matchingStudentsForAdmission.length === 0 ? (
                    <p className="muted" style={{ margin: "6px 0 0" }}>
                      কোনো ভর্তিযোগ্য ছাত্র পাওয়া যায়নি (অথবা ইতিমধ্যে এই জামাতে ভর্তি আছে)।
                    </p>
                  ) : (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "6px",
                        marginTop: "8px",
                      }}
                    >
                      {matchingStudentsForAdmission.map((st) => (
                        <div
                          key={st.id}
                          className="row"
                          style={{
                            justifyContent: "space-between",
                            padding: "6px 8px",
                            backgroundColor: "#fff",
                            borderRadius: "6px",
                            border: "1px solid #e2e8f0",
                          }}
                        >
                          <span>
                            <strong>{st.name || st.fullName || st.id}</strong>
                            {st.roll ? ` • রোল: ${toBn(st.roll)}` : ""}
                            {st.phone ? ` • ${st.phone}` : ""}
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => enrollStudentDirectly(st)}
                          >
                            + ভর্তি যুক্ত করুন
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>ছাত্র</th>
                      <th>ধরন</th>
                      <th>অবস্থা</th>
                      <th>কাজ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {enrollments.length === 0 && (
                      <tr>
                        <td colSpan={4} className="muted">
                          এই শিক্ষাবর্ষ ও জামাতে এখনো কোনো ছাত্র ভর্তি হয়নি।
                        </td>
                      </tr>
                    )}
                    {enrollments.map((en) => {
                      const st = studentById.get(en.studentId);
                      const typeLabel = getStudentTypeLabel(st, en);
                      const statusVal = en.status || "active";

                      return (
                        <tr key={en.id}>
                          <td>
                            {st?.name || st?.fullName || en.studentName || en.studentId}
                          </td>
                          <td>{typeLabel}</td>
                          <td>
                            <select
                              value={statusVal}
                              disabled={busy}
                              onChange={(e) =>
                                updateEnrollmentStatus(en.id, e.target.value)
                              }
                            >
                              <option value="active">সক্রিয়</option>
                              <option value="sick">অসুস্থ</option>
                              <option value="left">চলে গেছে / বাদ</option>
                            </select>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="danger"
                              disabled={busy}
                              onClick={() => removeEnrollment(en)}
                            >
                              বাদ দিন
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* শাখা ২: কিতাব ও প্রতিটি কিতাবের পাশে শিক্ষক নির্বাচনের ড্রপডাউন */}
          {activeBranch === "kitab_teacher" && (
            <div>
              <h3>জামাতের কিতাব ও নির্ধারিত শিক্ষক</h3>
              <p className="muted" style={{ marginTop: 0 }}>
                প্রতিটি কিতাবের পাশে ড্রপডাউন থেকে ওই কিতাবের শিক্ষক নির্বাচন করুন (যিনি পড়াবেন ও পরীক্ষার নম্বর দেবেন)।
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
                      শিক্ষক (পড়ান ও নম্বর দেন)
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
          )}
        </div>
      )}

      {/* ধাপ ৩: ভর্তি হওয়া ছাত্র, কিতাব ও শিক্ষক নিয়ে একাধিক পরীক্ষা (১ম, ২য়, বার্ষিক ইত্যাদি) ও ফলাফল */}
      {selectedSession && (
        <div className="card no-print">
          <h2>শিক্ষাবর্ষ {toBn(selectedSession)} — একাধিক পরীক্ষা ও ফলাফল</h2>

          <form className="row" onSubmit={createExam} style={{ marginBottom: "12px" }}>
            <label>
              নতুন পরীক্ষা যুক্ত করুন
              <input
                value={newExamName}
                onChange={(e) => setNewExamName(e.target.value)}
                placeholder="যেমন: ১ম পরীক্ষা / ২য় পরীক্ষা / বার্ষিক পরীক্ষা"
              />
            </label>
            <button type="submit" disabled={busy}>
              + পরীক্ষা যোগ করুন
            </button>
          </form>

          <div
            className="row"
            style={{ flexWrap: "wrap", gap: "8px", marginBottom: "14px" }}
          >
            {sessionExams.length === 0 && (
              <span className="muted">
                এই শিক্ষাবর্ষে এখনো কোনো পরীক্ষা যুক্ত করা হয়নি।
              </span>
            )}
            {sessionExams.map((ex) => {
              const selected = ex.id === activeExamId;
              return (
                <button
                  key={ex.id}
                  type="button"
                  className={selected ? "" : "secondary"}
                  onClick={() => {
                    setActiveExamId(ex.id);
                    setPreview(null);
                  }}
                >
                  {ex.name}
                </button>
              );
            })}
          </div>

          {currentExam && currentClass && (
            <div>
              <div
                className="row"
                style={{ justifyContent: "space-between", marginBottom: "10px" }}
              >
                <div>
                  <strong>পরীক্ষা:</strong> {currentExam.name} |{" "}
                  <strong>জামাত:</strong> {currentClass.name} |{" "}
                  <strong>ভর্তি ছাত্র:</strong> {toBn(enrollments.length)} জন |{" "}
                  <strong>কিতাব:</strong> {toBn(activeSubjectsForClass.length)}টি
                </div>
                <button
                  type="button"
                  className="danger"
                  disabled={busy}
                  onClick={() => deleteExam(currentExam)}
                >
                  পরীক্ষা ডিলিট
                </button>
              </div>

              {(() => {
                const published = currentExam.publishedClasses?.includes(
                  currentClass.id
                );
                const locked = currentExam.lockedClasses?.includes(currentClass.id);
                const att = attendanceMap[currentExam.id]?.[currentClass.id];

                return (
                  <div
                    className="row"
                    style={{
                      justifyContent: "space-between",
                      padding: "10px",
                      border: "1px solid #cbd5e1",
                      borderRadius: "8px",
                    }}
                  >
                    <div>
                      <div>
                        <strong>অবস্থা:</strong>{" "}
                        {published
                          ? "প্রকাশিত"
                          : locked
                          ? "লক (প্রকাশ অসম্পূর্ণ)"
                          : "খোলা"}
                      </div>
                      {att ? (
                        <small className="muted">
                          অংশগ্রহণ: {toBn(att.participated)} /{" "}
                          {toBn(att.totalStudents)} জন | অসুস্থ/অনুপস্থিত:{" "}
                          {toBn(att.sickOrAbsent)} | চলে গেছে:{" "}
                          {toBn(att.leftCount)}
                        </small>
                      ) : (
                        <small className="muted">
                          অংশগ্রহণ ও ফলাফল যাচাই করতে &ldquo;যাচাই / ফলাফল&rdquo; চাপুন।
                        </small>
                      )}
                    </div>

                    <div className="row" style={{ gap: "8px" }}>
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy}
                        onClick={() => verifyAndPreview(currentClass)}
                      >
                        যাচাই / ফলাফল
                      </button>
                      {!published && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => changePublish(currentClass, true)}
                        >
                          প্রকাশ
                        </button>
                      )}
                      {(published || locked) && (
                        <button
                          type="button"
                          className="danger"
                          disabled={busy}
                          onClick={() => changePublish(currentClass, false)}
                        >
                          প্রকাশ বাতিল
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {view}

      {/* পরীক্ষার ফলাফল: ট্যাবুলেশন ও মার্কশিট প্রিভিউ */}
      {preview && currentExam && (
        <>
          <div className="row no-print">
            <button type="button" onClick={() => window.print()}>
              প্রিন্ট / PDF
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => setAllSheets(!allSheets)}
            >
              {allSheets ? "ফলাফল শিট দেখুন" : "সব মার্কশিট দেখুন"}
            </button>
          </div>

          {preview.missing.length > 0 && (
            <div className="msg error no-print">
              নম্বর বাকি {toBn(preview.missing.length)}টি:{"\n"}
              {preview.missing.slice(0, 20).join("\n")}
            </div>
          )}

          {allSheets ? (
            preview.rows.map((r) => (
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
          ) : (
            <Tabulation
              title={title}
              subjects={preview.cls.subjects}
              rows={preview.rows}
            />
          )}

          <p className="muted no-print">
            এটি বর্তমান নম্বর ও সেটিংস থেকে হিসাব করা। প্রকাশিত ফলাফল বদলাতে আগে বাতিল করে আবার প্রকাশ করুন।
          </p>
        </>
      )}
    </>
  );
}