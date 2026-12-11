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

// বর্ষ + দাখিলা মিলিয়ে অনন্য কি তৈরি (প্রতি বছর নতুন দাখিলা হিসেবে আলাদা থাকবে)
const makeRecordKey = (year, dakhila) => `${year}__${dakhila}`;

// একটি লাইনকে ট্যাব (Excel কপি) বা কমা দিয়ে আলাদা করা
function splitSpreadsheetLine(line) {
  if (line.includes("\t")) {
    return line.split("\t").map((cell) => cell.trim());
  }
  return line.split(",").map((cell) => cell.trim());
}

// "জামাতের নাম, দাখিলা, রোল, নাম, পিতার নাম, জন্মতারিখ" ফরম্যাট পার্স করা
function parseRowsWithClassName(rawText) {
  const lines = String(rawText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const rows = [];
  const errors = [];

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    const cols = splitSpreadsheetLine(line);
    const className = (cols[0] || "").trim();
    const dakhila = toEn(cols[1] || "").trim();
    const rollRaw = toEn(cols[2] || "").trim();
    const roll = Number(rollRaw);
    const name = (cols[3] || "").trim();
    const father = (cols[4] || "").trim();
    const dob = toEn(cols[5] || "").trim();

    if (!className) {
      errors.push(`লাইন ${toBn(lineNo)}: জামাতের নাম দেওয়া হয়নি।`);
      return;
    }
    if (!dakhila) {
      errors.push(`লাইন ${toBn(lineNo)}: দাখিলা নম্বর দেওয়া হয়নি।`);
      return;
    }
    if (!rollRaw || !Number.isFinite(roll) || roll <= 0) {
      errors.push(`লাইন ${toBn(lineNo)}: সঠিক রোল নম্বর দিন।`);
      return;
    }
    if (!name) {
      errors.push(`লাইন ${toBn(lineNo)}: ছাত্রের নাম দেওয়া হয়নি।`);
      return;
    }

    rows.push({
      lineNo,
      className,
      studentId: dakhila,
      dakhila,
      roll,
      name,
      father,
      dob,
    });
  });

  return { rows, errors };
}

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

  // এক্সেল পপ-আপ মোডাল স্টেট (excelMode: "by_class" | "with_class_name")
  const [excelModalOpen, setExcelModalOpen] = useState(false);
  const [excelMode, setExcelMode] = useState("with_class_name");
  const [excelYear, setExcelYear] = useState("");
  const [excelClassId, setExcelClassId] = useState("");
  const [text, setText] = useState("");
  const [overwrite, setOverwrite] = useState(false);

  // আগের বর্ষ থেকে পরের জামাতে উত্তীর্ণকরণ (Promotion) মোডাল স্টেট
  const [promoModalOpen, setPromoModalOpen] = useState(false);
  const [fromYear, setFromYear] = useState("");
  const [fromClassId, setFromClassId] = useState("");
  const [toYear, setToYear] = useState("");
  const [toClassId, setToClassId] = useState("");
  const [promoCandidates, setPromoCandidates] = useState([]);
  const [selectedPromoKeys, setSelectedPromoKeys] = useState(new Set());
  const [keepOldRoll, setKeepOldRoll] = useState(true);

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

  // সিরিয়াল অনুযায়ী পরের জামাত খুঁজে বের করা
  const findNextClassId = (clsList, currentClsId) => {
    if (!clsList.length || !currentClsId) return clsList[0]?.id || "";
    const idx = clsList.findIndex((c) => c.id === currentClsId);
    if (idx >= 0 && idx + 1 < clsList.length) {
      return clsList[idx + 1].id;
    }
    return "";
  };

  useEffect(() => {
    run(async () => {
      const [clsList, sessSnap] = await Promise.all([
        getClasses(),
        getDocs(query(collection(db, "sessions"), orderBy("createdAt", "desc"))).catch(
          () => null
        ),
      ]);
      const sortedClasses = [...clsList].sort(
        (a, b) => (a.order ?? 999999) - (b.order ?? 999999)
      );
      setClasses(sortedClasses);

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
        setExcelYear((prev) => prev || sorted[0]);
        setFromYear((prev) => prev || sorted[1] || sorted[0]);
        setToYear((prev) => prev || sorted[0]);
      }
      if (sortedClasses.length > 0) {
        setModalClassId((prev) => prev || sortedClasses[0].id);
        setFromClassId((prev) => prev || sortedClasses[0].id);
        setToClassId((prev) => prev || sortedClasses[1]?.id || sortedClasses[0].id);
      }
    });
  }, []);

  useEffect(() => {
    setList(null);
    setEditingId(null);
  }, [year, classId]);

  // উত্তীর্ণ করার জন্য উৎস জামাতের ছাত্র তালিকা লোড করা
  const loadPromoCandidates = async (srcYear, srcClassId) => {
    const cleanSrcYear = toEn(srcYear).replace(/\//g, "-").trim();
    if (!cleanSrcYear || !srcClassId) {
      setPromoCandidates([]);
      setSelectedPromoKeys(new Set());
      return;
    }
    const rows = await getEnrollments(cleanSrcYear, srcClassId);
    const mapped = rows.map((r) => ({
      ...r,
      dakhila: toEn(String(r.dakhila || r.studentId || "")).trim(),
      dob: r.dob || "",
      status: r.status || "active",
    }));
    setPromoCandidates(mapped);
    // ডিফল্টভাবে 'left' ছাড়া বাকি ছাত্রদের সিলেক্ট রাখা
    const initialSelected = new Set(
      mapped.filter((m) => m.status !== "left").map((m) => m.id)
    );
    setSelectedPromoKeys(initialSelected);
  };

  const openPromoModal = () => {
    const defaultFromYear = sessions.length > 1 ? sessions[1] : year || sessions[0] || "";
    const defaultToYear = year || sessions[0] || "";
    const defaultFromClass = classId || classes[0]?.id || "";
    const defaultToClass = findNextClassId(classes, defaultFromClass);

    setFromYear(defaultFromYear);
    setToYear(defaultToYear);
    setFromClassId(defaultFromClass);
    setToClassId(defaultToClass);
    setPromoModalOpen(true);

    run(() => loadPromoCandidates(defaultFromYear, defaultFromClass));
  };

  const handlePromoSourceChange = (nextFromYear, nextFromClassId) => {
    setFromYear(nextFromYear);
    setFromClassId(nextFromClassId);
    const suggestedNextClass = findNextClassId(classes, nextFromClassId);
    if (suggestedNextClass) {
      setToClassId(suggestedNextClass);
    }
    run(() => loadPromoCandidates(nextFromYear, nextFromClassId));
  };

  const togglePromoCandidate = (id) => {
    setSelectedPromoKeys((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // নির্বাচিত ছাত্রদের নতুন শিক্ষাবর্ষ ও পরের জামাতে উত্তীর্ণ করা
  const executePromotion = () =>
    run(async () => {
      const cleanFromYr = toEn(fromYear).replace(/\//g, "-").trim();
      const cleanToYr = toEn(toYear).replace(/\//g, "-").trim();

      if (!cleanFromYr || !fromClassId) {
        throw new Error("আগের শিক্ষাবর্ষ ও জামাত নির্বাচন করুন।");
      }
      if (!cleanToYr || !toClassId) {
        throw new Error("নতুন শিক্ষাবর্ষ ও পরের জামাত নির্বাচন করুন।");
      }
      if (cleanFromYr === cleanToYr && fromClassId === toClassId) {
        throw new Error("একই বর্ষ ও একই জামাতে উত্তীর্ণ করা যাবে না।");
      }

      const chosenStudents = promoCandidates.filter((c) => selectedPromoKeys.has(c.id));
      if (!chosenStudents.length) {
        throw new Error("উত্তীর্ণ করার জন্য অন্তত একজন ছাত্র নির্বাচন করুন।");
      }

      const targetExisting = await getEnrollments(cleanToYr, toClassId);
      const usedRolls = new Set(targetExisting.map((r) => Number(r.roll)));
      let nextRollCounter =
        targetExisting.reduce((max, r) => Math.max(max, Number(r.roll) || 0), 0) + 1;

      const writes = [];
      for (const st of chosenStudents) {
        const dakhilaCode = toEn(String(st.dakhila || st.studentId || "")).trim();
        if (!dakhilaCode) {
          throw new Error(`"${st.name}" ছাত্রের দাখিলা নম্বর নেই।`);
        }

        let assignedRoll = Number(st.roll) || 0;
        if (!keepOldRoll || !assignedRoll || usedRolls.has(assignedRoll)) {
          while (usedRolls.has(nextRollCounter)) {
            nextRollCounter += 1;
          }
          assignedRoll = nextRollCounter;
          nextRollCounter += 1;
        }
        usedRolls.add(assignedRoll);

        const newRecordKey = makeRecordKey(cleanToYr, dakhilaCode);
        const dobVal = toEn(String(st.dob || "")).trim();

        writes.push([
          doc(db, "students", newRecordKey),
          {
            studentId: dakhilaCode,
            dakhila: dakhilaCode,
            session: cleanToYr,
            name: st.name || "",
            father: st.father || "",
            dob: dobVal,
            promotedFromSession: cleanFromYr,
            promotedFromClassId: fromClassId,
          },
        ]);

        writes.push([
          doc(db, "enrollments", newRecordKey),
          {
            session: cleanToYr,
            classId: toClassId,
            studentId: dakhilaCode,
            dakhila: dakhilaCode,
            roll: assignedRoll,
            name: st.name || "",
            father: st.father || "",
            dob: dobVal,
            status: "active",
            promotedFromSession: cleanFromYr,
            promotedFromClassId: fromClassId,
          },
        ]);
      }

      await inBatches(writes, (b, [ref, data]) => b.set(ref, data, { merge: true }));

      setPromoModalOpen(false);
      setSession(cleanToYr);
      setExpandedYear(cleanToYr);
      setClassId(toClassId);
      await load(cleanToYr, toClassId);
    }, `${toBn(selectedPromoKeys.size)} জন ছাত্র পরের জামাতে উত্তীর্ণ হয়েছে।`);

  const openAddStudentModalForClass = (yr, clsId) => {
    setModalYear(yr);
    setModalClassId(clsId);
    setAddModalOpen(true);
  };

  // অপশন ১: জামাতের অধীনে এক্সেল মোডাল খোলা
  const openExcelModalForClass = (yr, clsId) => {
    setExcelMode("by_class");
    setExcelYear(toEn(yr).replace(/\//g, "-").trim());
    setExcelClassId(clsId);
    setText("");
    setExcelModalOpen(true);
  };

  // অপশন ২: উপরের বাটন থেকে জামাতের নামসহ এক্সেল মোডাল খোলা
  const openTopExcelModal = () => {
    setExcelMode("with_class_name");
    setExcelYear(year || sessions[0] || "");
    setExcelClassId("");
    setText("");
    setExcelModalOpen(true);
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

  // এক্সেল পপ-আপ থেকে বাল্ক ইম্পোর্ট (১. জামাতের অধীনে | ২. জামাতের নাম হুবহু মিলিয়ে)
  const importRows = () =>
    run(async () => {
      const targetYr = toEn(excelYear || year).replace(/\//g, "-").trim();
      if (!targetYr) {
        throw new Error("শিক্ষাবর্ষ নির্বাচন করুন।");
      }

      let preparedItems = [];
      const errors = [];

      if (excelMode === "by_class") {
        if (!excelClassId) {
          throw new Error("জামাত নির্বাচন করুন।");
        }
        const parsed = parseStudentRows(text);
        if (!parsed.rows.length && !parsed.errors.length) {
          throw new Error("ছাত্রের তালিকা দিন।");
        }
        errors.push(...parsed.errors);
        preparedItems = parsed.rows.map((r) => ({
          ...r,
          targetClassId: excelClassId,
        }));
      } else {
        const parsed = parseRowsWithClassName(text);
        if (!parsed.rows.length && !parsed.errors.length) {
          throw new Error("ছাত্রের তালিকা দিন (জামাতের নাম, দাখিলা, রোল, নাম...)।");
        }
        errors.push(...parsed.errors);

        const exactClassMap = new Map();
        for (const c of classes) {
          const exactName = String(c.name || "").trim();
          if (exactName && !exactClassMap.has(exactName)) {
            exactClassMap.set(exactName, c.id);
          }
        }

        for (const r of parsed.rows) {
          const matchedClassId = exactClassMap.get(r.className.trim());
          if (!matchedClassId) {
            errors.push(
              `লাইন ${toBn(r.lineNo)}: "${r.className}" নামে কোনো জামাত নেই। হুবহু একই নামের জামাত থাকতে হবে।`
            );
          } else {
            preparedItems.push({
              ...r,
              targetClassId: matchedClassId,
            });
          }
        }
      }

      if (errors.length) {
        throw new Error(errors.join("\n"));
      }

      const byClass = new Map();
      for (const item of preparedItems) {
        if (!byClass.has(item.targetClassId)) {
          byClass.set(item.targetClassId, []);
        }
        byClass.get(item.targetClassId).push(item);
      }

      for (const [clsTargetId, clsItems] of byClass.entries()) {
        const current = await getEnrollments(targetYr, clsTargetId);
        const incomingIds = new Set(
          clsItems.map((r) => toEn(String(r.studentId || "")).trim())
        );

        for (const r of clsItems) {
          const dakhilaCode = toEn(String(r.studentId || "")).trim();
          const clash = current.find(
            (c) =>
              Number(c.roll) === Number(r.roll) &&
              !incomingIds.has(toEn(String(c.dakhila || c.studentId || "")).trim())
          );
          if (clash) {
            errors.push(`রোল ${toBn(r.roll)} আগে থেকেই ${clash.name}-এর`);
          }

          const recordKey = makeRecordKey(targetYr, dakhilaCode);
          const [student, enrolled] = await Promise.all([
            getDoc(doc(db, "students", recordKey)),
            getDoc(doc(db, "enrollments", recordKey)),
          ]);

          if (!overwrite && student.exists() && student.data().name !== r.name) {
            errors.push(
              `দাখিলা ${toBn(dakhilaCode)} আগে থেকেই "${student.data().name}" নামে আছে`
            );
          }
          if (enrolled.exists() && enrolled.data().classId !== clsTargetId) {
            errors.push(
              `দাখিলা ${toBn(dakhilaCode)} এই বর্ষে অন্য জামাতে আছে`
            );
          }
        }
      }

      if (errors.length) {
        throw new Error(errors.join("\n"));
      }

      const writes = preparedItems.flatMap((r) => {
        const dakhilaCode = toEn(String(r.studentId || "")).trim();
        const dobVal = toEn(String(r.dob || "")).trim();
        const recordKey = makeRecordKey(targetYr, dakhilaCode);
        return [
          [
            doc(db, "students", recordKey),
            {
              studentId: dakhilaCode,
              dakhila: dakhilaCode,
              session: targetYr,
              name: r.name,
              father: r.father,
              dob: dobVal,
            },
          ],
          [
            doc(db, "enrollments", recordKey),
            {
              session: targetYr,
              classId: r.targetClassId,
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

      const refreshClassId =
        excelMode === "by_class"
          ? excelClassId
          : preparedItems[0]?.targetClassId || classId;

      setSession(targetYr);
      setClassId(refreshClassId);
      if (refreshClassId) {
        await load(targetYr, refreshClassId);
      }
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

  // ছাত্র বাদ দেওয়া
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
  const excelTargetClassName = classes.find((c) => c.id === excelClassId)?.name || "";

  return (
    <>
      <div
        className="row no-print"
        style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}
      >
        <h1 style={{ margin: 0 }}>ছাত্র ব্যবস্থাপনা</h1>
        <div className="row" style={{ gap: "8px" }}>
          <button
            type="button"
            className="secondary"
            onClick={openPromoModal}
          >
            আগের বর্ষ থেকে উত্তীর্ণ করুন
          </button>
          <button
            type="button"
            className="secondary"
            onClick={openTopExcelModal}
          >
            এক্সেল থেকে তালিকা যোগ করুন
          </button>
        </div>
      </div>

      {/* শিক্ষাবর্ষের লিস্ট */}
      <div className="card no-print">
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            marginBottom: "14px",
          }}
        >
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
                            flexWrap: "wrap",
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

                          <div className="row" style={{ gap: "6px" }}>
                            <button
                              type="button"
                              className="secondary"
                              disabled={busy}
                              onClick={() => openExcelModalForClass(yr, c.id)}
                            >
                              এক্সেল যোগ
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
            style={{
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "10px",
            }}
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
                      ) : s.dob ? (
                        toBn(s.dob)
                      ) : (
                        "—"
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

      {/* আগের বর্ষ থেকে পরের জামাতে উত্তীর্ণকরণ (Promotion) মোডাল */}
      {promoModalOpen && (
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
          onClick={() => setPromoModalOpen(false)}
        >
          <div
            className="card"
            style={{
              width: "100%",
              maxWidth: "700px",
              maxHeight: "90vh",
              overflowY: "auto",
              backgroundColor: "#fff",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="row"
              style={{
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "10px",
              }}
            >
              <h2 style={{ margin: 0 }}>আগের বর্ষ থেকে পরের জামাতে উত্তীর্ণ করুন</h2>
              <button
                type="button"
                className="secondary"
                onClick={() => setPromoModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="row" style={{ gap: "10px", marginBottom: "10px" }}>
              <Select
                label="আগের শিক্ষাবর্ষ"
                value={fromYear}
                onChange={(v) => handlePromoSourceChange(v, fromClassId)}
                options={sessions.map((yr) => ({ value: yr, label: toBn(yr) }))}
              />
              <Select
                label="আগের জামাত"
                value={fromClassId}
                onChange={(v) => handlePromoSourceChange(fromYear, v)}
                options={classes.map((c, i) => ({
                  value: c.id,
                  label: `${toBn(i + 1)}. ${c.name}`,
                }))}
              />
            </div>

            <div className="row" style={{ gap: "10px", marginBottom: "12px" }}>
              <Select
                label="নতুন শিক্ষাবর্ষ"
                value={toYear}
                onChange={(v) => setToYear(v)}
                options={sessions.map((yr) => ({ value: yr, label: toBn(yr) }))}
              />
              <Select
                label="পরের জামাত (সিরিয়াল অনুযায়ী)"
                value={toClassId}
                onChange={(v) => setToClassId(v)}
                options={classes.map((c, i) => ({
                  value: c.id,
                  label: `${toBn(i + 1)}. ${c.name}`,
                }))}
              />
            </div>

            <label className="check" style={{ display: "block", marginBottom: "10px" }}>
              <input
                type="checkbox"
                checked={keepOldRoll}
                onChange={(e) => setKeepOldRoll(e.target.checked)}
              />
              আগের রোল নম্বর ঠিক রাখুন (ক্ল্যাশ করলে বা আনচেক থাকলে নতুন রোল বসবে)
            </label>

            <div
              style={{
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                padding: "8px",
                maxHeight: "260px",
                overflowY: "auto",
              }}
            >
              <div
                className="row"
                style={{ justifyContent: "space-between", marginBottom: "6px" }}
              >
                <strong>
                  ছাত্র নির্বাচন ({toBn(selectedPromoKeys.size)} / {toBn(promoCandidates.length)} জন)
                </strong>
                <div className="row" style={{ gap: "6px" }}>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      setSelectedPromoKeys(new Set(promoCandidates.map((c) => c.id)))
                    }
                  >
                    সবাই
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setSelectedPromoKeys(new Set())}
                  >
                    কেউ নয়
                  </button>
                </div>
              </div>

              {promoCandidates.length === 0 ? (
                <p className="muted" style={{ margin: "8px 0" }}>
                  এই বর্ষ ও জামাতে কোনো ছাত্র পাওয়া যায়নি।
                </p>
              ) : (
                promoCandidates.map((st) => (
                  <label
                    key={st.id}
                    className="check"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "4px 6px",
                      borderBottom: "1px solid #f1f5f9",
                    }}
                  >
                    <span>
                      <input
                        type="checkbox"
                        checked={selectedPromoKeys.has(st.id)}
                        onChange={() => togglePromoCandidate(st.id)}
                      />{" "}
                      <strong>{st.name}</strong> (দাখিলা: {toBn(st.dakhila || st.studentId)}, রোল:{" "}
                      {toBn(st.roll)})
                    </span>
                    <span className="muted">{statusLabel(st.status)}</span>
                  </label>
                ))
              )}
            </div>

            <div className="row" style={{ marginTop: "14px", gap: "8px" }}>
              <button
                type="button"
                disabled={busy || selectedPromoKeys.size === 0}
                onClick={executePromotion}
              >
                {busy ? "অপেক্ষা করুন…" : "উত্তীর্ণ করুন"}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => setPromoModalOpen(false)}
              >
                বন্ধ করুন
              </button>
            </div>
          </div>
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
              style={{
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "10px",
              }}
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
              maxWidth: "640px",
              maxHeight: "90vh",
              overflowY: "auto",
              backgroundColor: "#fff",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="row"
              style={{
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "8px",
              }}
            >
              <h2 style={{ margin: 0 }}>
                {excelMode === "by_class"
                  ? `এক্সেল যোগ — ${excelTargetClassName} (${
                      excelYear ? toBn(excelYear) : ""
                    })`
                  : `এক্সেল থেকে তালিকা যোগ করুন (${
                      excelYear ? toBn(excelYear) : ""
                    })`}
              </h2>
              <button
                type="button"
                className="secondary"
                onClick={() => setExcelModalOpen(false)}
              >
                ✕
              </button>
            </div>

            {excelMode === "with_class_name" && (
              <div className="row" style={{ marginBottom: "10px" }}>
                <Select
                  label="শিক্ষাবর্ষ"
                  value={excelYear}
                  onChange={(v) => setExcelYear(v)}
                  options={sessions.map((yr) => ({ value: yr, label: toBn(yr) }))}
                />
              </div>
            )}

            <p className="muted">
              {excelMode === "by_class" ? (
                <>
                  এই জামাতের তালিকা পেস্ট করুন। ক্রম:{" "}
                  <strong>দাখিলা, রোল, নাম, পিতার নাম, জন্মতারিখ</strong>। শিরোনামের লাইন দেবেন না।
                </>
              ) : (
                <>
                  এক্সেল থেকে কপি করে পেস্ট করুন। ক্রম:{" "}
                  <strong>জামাতের নাম, দাখিলা, রোল, নাম, পিতার নাম, জন্মতারিখ</strong>। জামাতের নাম একদম একই নামে থাকতে হবে; শিরোনামের লাইন দেবেন না।
                </>
              )}
            </p>

            <textarea
              rows={6}
              style={{ width: "100%" }}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                excelMode === "by_class"
                  ? "101, 1, আব্দুল্লাহ, আব্দুর রহমান, 2008-01-15"
                  : "শরহে বেকায়া, 101, 1, আব্দুল্লাহ, আব্দুর রহমান, 2008-01-15"
              }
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