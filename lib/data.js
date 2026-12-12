import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  writeBatch,
  serverTimestamp,
  updateDoc,
  arrayUnion,
  arrayRemove,
} from "firebase/firestore";

import { db, auth } from "./firebase";
import { DEFAULT_SETTINGS, computeResults } from "./result.mjs";

export async function getSettings() {
  const snap = await getDoc(doc(db, "settings", "main"));
  return { ...DEFAULT_SETTINGS, ...(snap.data() || {}) };
}

export async function getAll(name) {
  const snap = await getDocs(collection(db, name));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export const getClasses = async () =>
  (await getAll("classes")).sort(
    (a, b) => (a.order || 0) - (b.order || 0)
  );

export const getExams = async () =>
  (await getAll("exams")).sort(
    (a, b) =>
      b.session.localeCompare(a.session) ||
      a.name.localeCompare(b.name)
  );

export async function getEnrollments(session, classId) {
  const snap = await getDocs(
    query(
      collection(db, "enrollments"),
      where("session", "==", session),
      where("classId", "==", classId)
    )
  );

  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => Number(a.roll) - Number(b.roll));
}

export const marksId = (examId, classId, subjectId) =>
  `${examId}__${classId}__${subjectId}`;

export const resultId = (examId, classId, roll) =>
  `${examId}__${classId}__${roll}`;

export const examFeeDocId = (examId, classId) =>
  `${examId}__${classId}`;

export async function getExamFee(examId, classId) {
  if (!examId || !classId) {
    return { amount: 0, paidRolls: [] };
  }

  const snap = await getDoc(
    doc(db, "examFees", examFeeDocId(examId, classId))
  );

  const data = snap.data() || {};

  const amount =
    Number(data.amount) > 0 ? Number(data.amount) : 0;

  const paidRolls = Array.isArray(data.paidRolls)
    ? data.paidRolls
        .map((r) => Number(r))
        .filter((r) => Number.isFinite(r))
    : [];

  return { amount, paidRolls };
}

export async function saveExamFeeConfig({
  examId,
  classId,
  amount,
}) {
  const numericAmount = Number(amount);

  if (!Number.isFinite(numericAmount) || numericAmount < 0) {
    throw new Error("সঠিক টাকার পরিমাণ দিন।");
  }

  const ref = doc(
    db,
    "examFees",
    examFeeDocId(examId, classId)
  );

  const batch = writeBatch(db);

  batch.set(
    ref,
    {
      examId,
      classId,
      amount: numericAmount,
      updatedBy: auth.currentUser?.uid || null,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  if (auth.currentUser?.uid) {
    logEntry(batch, {
      action: "fee_amount",
      examId,
      classId,
      amount: numericAmount,
    });
  }

  await batch.commit();
}

export async function setStudentFeePaid({
  examId,
  classId,
  roll,
  paid,
}) {
  const rollNum = Number(roll);

  if (!Number.isFinite(rollNum)) {
    throw new Error("সঠিক রোল নম্বর দিন।");
  }

  const ref = doc(
    db,
    "examFees",
    examFeeDocId(examId, classId)
  );

  const batch = writeBatch(db);

  batch.set(
    ref,
    {
      examId,
      classId,
      paidRolls: paid
        ? arrayUnion(rollNum)
        : arrayRemove(rollNum),
      updatedBy: auth.currentUser?.uid || null,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  if (auth.currentUser?.uid) {
    logEntry(batch, {
      action: "fee_payment",
      examId,
      classId,
      roll: rollNum,
      paid: Boolean(paid),
    });
  }

  await batch.commit();
}

export async function markAllStudentsFeePaid({
  examId,
  classId,
  rolls,
}) {
  const uniqueRolls = [
    ...new Set(
      (rolls || [])
        .map((r) => Number(r))
        .filter((r) => Number.isFinite(r))
    ),
  ];

  if (!uniqueRolls.length) {
    throw new Error("পরিশোধিত করার মতো কোনো রোল নেই।");
  }

  const ref = doc(
    db,
    "examFees",
    examFeeDocId(examId, classId)
  );

  const batch = writeBatch(db);

  batch.set(
    ref,
    {
      examId,
      classId,
      paidRolls: arrayUnion(...uniqueRolls),
      updatedBy: auth.currentUser?.uid || null,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  if (auth.currentUser?.uid) {
    logEntry(batch, {
      action: "fee_pay_all",
      examId,
      classId,
      count: uniqueRolls.length,
    });
  }

  await batch.commit();
}

// Firestore-এর এক ব্যাচে সর্বোচ্চ ৫০০টি লেখা যায়
export async function inBatches(items, apply) {
  for (let i = 0; i < items.length; i += 400) {
    const batch = writeBatch(db);

    items
      .slice(i, i + 400)
      .forEach((item) => apply(batch, item));

    await batch.commit();
  }
}

export async function loadClassResults(exam, cls, settings) {
  if (exam?.excludedClasses?.includes(cls.id)) {
    return { rows: [], missing: [], missingBySubject: [], excluded: true };
  }

  const enrolled = await getEnrollments(exam.session, cls.id);
  const students = enrolled.filter(
    (st) => !Array.isArray(st.excludedExams) || !st.excludedExams.includes(exam.id)
  );

  if (!students.length) {
    return { rows: [], missing: [], missingBySubject: [], noStudents: true };
  }

  const rolls = students.map((s) => s.roll);

  if (new Set(rolls).size !== rolls.length) {
    throw new Error(
      "একই রোল একাধিক ছাত্রের আছে। ছাত্র পেজে ঠিক করুন।"
    );
  }

  const marks = {};
  const missingBySubject = [];

  await Promise.all(
    (cls.subjects || []).map(async (s) => {
      const snap = await getDoc(
        doc(db, "marks", marksId(exam.id, cls.id, s.id))
      );

      const scores = snap.data()?.scores || {};
      marks[s.id] = scores;

      let pendingCount = 0;
      for (const st of students) {
        const val = scores[st.studentId];
        const valid =
          val === "A" ||
          (typeof val === "number" && val >= 0 && val <= Number(s.full));
        if (!valid) pendingCount += 1;
      }

      if (pendingCount > 0) {
        missingBySubject.push({
          subjectId: s.id,
          subjectName: s.name,
          count: pendingCount,
        });
      }
    })
  );

  const computed = computeResults({
    students,
    subjects: cls.subjects || [],
    marks,
    settings,
  });

  return {
    ...computed,
    missingBySubject,
  };
}

function logEntry(batch, data) {
  batch.set(doc(collection(db, "logs")), {
    ...data,
    by: auth.currentUser.uid,
    at: serverTimestamp(),
  });
}

async function removeResults(examId, classId) {
  const snap = await getDocs(
    query(
      collection(db, "results"),
      where("examId", "==", examId),
      where("classId", "==", classId)
    )
  );

  await inBatches(snap.docs, (b, d) => b.delete(d.ref));
}

export async function publishClass(exam, cls) {
  if (exam?.excludedClasses?.includes(cls.id)) {
    throw new Error("এই জামাতটি এই পরীক্ষা থেকে বাদ দেওয়া হয়েছে।");
  }

  const examRef = doc(db, "exams", exam.id);

  // আগে নম্বর লক, তারপর হিসাব
  await updateDoc(examRef, {
    lockedClasses: arrayUnion(cls.id),
  });

  try {
    const settings = await getSettings();

    const { rows, missing } = await loadClassResults(
      exam,
      cls,
      settings
    );

    if (missing.length) {
      throw new Error(
        `নম্বর বাকি (${missing.length}টি): ${missing
          .slice(0, 8)
          .join("; ")}`
      );
    }

    await removeResults(exam.id, cls.id);

    await inBatches(rows, (b, r) =>
      b.set(
        doc(
          db,
          "results",
          resultId(exam.id, cls.id, r.roll)
        ),
        {
          ...r,
          examId: exam.id,
          classId: cls.id,
          examName: exam.name,
          session: exam.session,
          className: cls.name,
          madrasaName: settings.madrasaName,
        }
      )
    );

    const batch = writeBatch(db);

    batch.update(examRef, {
      publishedClasses: arrayUnion(cls.id),
    });

    logEntry(batch, {
      action: "publish",
      examId: exam.id,
      classId: cls.id,
    });

    await batch.commit();
  } catch (e) {
    await removeResults(exam.id, cls.id);

    await updateDoc(examRef, {
      lockedClasses: arrayRemove(cls.id),
      publishedClasses: arrayRemove(cls.id),
    });

    throw e;
  }
}

export async function unpublishClass(exam, cls) {
  const examRef = doc(db, "exams", exam.id);

  await updateDoc(examRef, {
    publishedClasses: arrayRemove(cls.id),
  });

  await removeResults(exam.id, cls.id);

  const batch = writeBatch(db);

  batch.update(examRef, {
    lockedClasses: arrayRemove(cls.id),
  });

  logEntry(batch, {
    action: "unpublish",
    examId: exam.id,
    classId: cls.id,
  });

  await batch.commit();
}

export async function saveMarks({
  examId,
  classId,
  subjectId,
  scores,
  previous,
}) {
  const changes = {};

  for (const id of new Set([
    ...Object.keys(previous),
    ...Object.keys(scores),
  ])) {
    if (previous[id] !== scores[id]) {
      changes[id] = [
        previous[id] ?? null,
        scores[id] ?? null,
      ];
    }
  }

  const batch = writeBatch(db);

  batch.set(
    doc(db, "marks", marksId(examId, classId, subjectId)),
    {
      examId,
      classId,
      subjectId,
      scores,
      updatedBy: auth.currentUser.uid,
      updatedAt: serverTimestamp(),
    }
  );

  logEntry(batch, {
    action: "marks",
    examId,
    classId,
    subjectId,
    changes,
  });

  await batch.commit();
}
