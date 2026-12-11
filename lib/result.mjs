// রেজাল্টের সব হিসাব এই ফাইলে। নিয়ম বদলাতে হলে এখানে বা সেটিংস পেজে বদলান।

export const ABSENT = "A";

export const DEFAULT_SETTINGS = {
  madrasaName: "জামিয়াতুল উলূমিল ইসলামিয়া",
  grades: [
    { name: "মুমতায", min: 80 },
    { name: "জায়্যিদ জিদ্দান", min: 65 },
    { name: "জায়্যিদ", min: 50 },
    { name: "মাকবুল", min: 35 },
  ],
  zimniMax: 0, // এত বা তার কম কিতাবে অকৃতকার্য হলে "যিমনী"। 0 = বন্ধ।
};

const BN = "০১২৩৪৫৬৭৮৯";
export const toEn = (v) => String(v ?? "").replace(/[০-৯]/g, (d) => BN.indexOf(d)).trim();
export const toBn = (v) => String(v ?? "").replace(/[0-9]/g, (d) => BN[d]);

// ইনপুট থেকে নম্বর: "" = ফাঁকা (null), "A"/"অ" = অনুপস্থিত, ভুল হলে undefined
export function parseScore(raw, full) {
  const s = toEn(raw);
  if (s === "") return null;
  if (s.toUpperCase() === ABSENT || s === "অ") return ABSENT;
  if (!/^\d+(\.\d+)?$/.test(s)) return undefined;
  const n = Number(s);
  return n <= full ? n : undefined;
}

export function gradeFor(percent, grades) {
  const sorted = [...grades].sort((a, b) => b.min - a.min);
  return sorted.find((g) => percent >= g.min)?.name ?? "রাসিব";
}

/**
 * students: [{studentId, roll, name, father}]
 * subjects: [{id, name, full, pass}]
 * marks:    { subjectId: { studentId: number | "A" } }
 */
export function computeResults({ students, subjects, marks, settings }) {
  const missing = [];
  if (!subjects.length) throw new Error("এই জামাতে কোনো কিতাব যোগ করা হয়নি।");

  // ৫০ নম্বরের বিষয়কে ১০০ স্কেলে ধরে মোট পূর্ণমান হিসাব
  const fullTotal = subjects.reduce((sum, s) => {
    const f = Number(s.full);
    return sum + (f === 50 ? 100 : f);
  }, 0);

  if (fullTotal <= 0) throw new Error("কিতাবের পূর্ণমান সঠিক নয়।");

  const rows = students.map((st) => {
    let total = 0;
    let failed = 0;
    let absentCount = 0;
    let missingCount = 0;
    let numericCount = 0;

    const lines = subjects.map((sub) => {
      const subFull = Number(sub.full);
      const subPass = Number(sub.pass);
      const isFifty = subFull === 50;

      const score = marks[sub.id]?.[st.studentId];
      const valid =
        score === ABSENT ||
        (typeof score === "number" && score >= 0 && score <= subFull);

      if (!valid) {
        missing.push(`রোল ${toBn(st.roll)}: ${sub.name}`);
        missingCount += 1;
      }

      if (score === ABSENT) {
        absentCount += 1;
      } else if (typeof score === "number" && valid) {
        numericCount += 1;
      }

      const rawNum = typeof score === "number" && valid ? score : 0;
      const scaledScore =
        typeof score === "number" && valid
          ? isFifty
            ? rawNum * 2
            : rawNum
          : valid
          ? score
          : null;

      const scaledFull = isFifty ? 100 : subFull;
      const scaledPass = isFifty ? subPass * 2 : subPass;

      // পাস যাচাই: মূল নম্বরে পাস নম্বর না পেলে অকৃতকার্য
      const ok = typeof score === "number" && valid && rawNum >= subPass;
      if (!ok) failed += 1;

      if (typeof scaledScore === "number") {
        total += scaledScore;
      }

      return {
        subjectId: sub.id,
        name: sub.name,
        full: scaledFull,
        rawFull: subFull,
        pass: scaledPass,
        rawPass: subPass,
        score: scaledScore,
        rawScore: valid ? score : null,
        failed: typeof score === "number" && valid && !ok,
      };
    });

    const totalSubjects = subjects.length;
    const isAllAbsent = totalSubjects > 0 && absentCount === totalSubjects;
    // আংশিক পরীক্ষা বাকি (কিছু নম্বরে উপস্থিত/নম্বর আছে, কিন্তু কিছু বিষয় ফাঁকা)
    const isPartialHeld =
      !isAllAbsent && missingCount > 0 && (numericCount > 0 || absentCount > 0);

    const roundedTotal = Math.round(total * 100) / 100;
    const average = Math.round((roundedTotal / fullTotal) * 10000) / 100;

    let division = "";
    let passed = false;
    let rankEligible = false;

    if (isAllAbsent) {
      division = "অনুপস্থিত";
      passed = false;
      rankEligible = false;
    } else if (isPartialHeld) {
      division = "স্থগিত";
      passed = false;
      rankEligible = false;
    } else if (failed === 0) {
      division = gradeFor(average, settings.grades);
      passed = division !== "রাসিব";
      rankEligible = passed;
    } else if (failed === 1) {
      // ১ বিষয়ে ফেল করলে ৩য় বিভাগ (মাকবুল), মোট ও গড় থাকবে কিন্তু স্থান নেই
      division = "মাকবুল (৩য়)";
      passed = true;
      rankEligible = false;
    } else {
      division =
        failed <= (settings.zimniMax || 0) ? "যিমনী" : "রাসিব";
      passed = false;
      rankEligible = false;
    }

    return {
      studentId: st.studentId,
      roll: st.roll,
      name: st.name,
      father: st.father || "",
      lines,
      total: isAllAbsent ? null : roundedTotal,
      fullTotal,
      average: isAllAbsent ? null : average,
      division,
      passed,
      rankEligible,
      isAbsent: isAllAbsent,
      isHeld: isPartialHeld,
      failedCount: failed,
      position: null,
    };
  });

  // মেধাস্থান: শুধু সব বিষয়ে উত্তীর্ণদের (১ বিষয়ে ফেল করে ৩য় বিভাগ পেলে স্থান পাবে না)
  const totals = [
    ...new Set(rows.filter((r) => r.rankEligible).map((r) => r.total)),
  ].sort((a, b) => b - a);

  for (const r of rows) {
    if (r.rankEligible) {
      r.position = totals.indexOf(r.total) + 1;
    }
  }

  rows.sort((a, b) => Number(a.roll) - Number(b.roll));
  return { rows, missing };
}

// এক্সেল থেকে কপি করা (tab) বা CSV (comma) লাইন: আইডি, রোল, নাম, পিতা, জন্মতারিখ
export function parseStudentRows(text) {
  const rows = [];
  const errors = [];
  const ids = new Set();
  const rolls = new Set();
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const cells = line.split(line.includes("\t") ? "\t" : ",").map((c) => c.trim());
    const [rawId, rawRoll, name, father = "", dob = ""] = cells;
    const studentId = toEn(rawId);
    const roll = toEn(rawRoll);
    const at = `লাইন ${toBn(i + 1)}`;
    if (!/^[A-Za-z0-9-]{1,30}$/.test(studentId)) return errors.push(`${at}: আইডি ঠিক নেই (ইংরেজি অক্ষর, সংখ্যা বা -)`);
    if (!/^[1-9]\d{0,6}$/.test(roll)) return errors.push(`${at}: রোল ঠিক নেই`);
    if (!name) return errors.push(`${at}: নাম নেই`);
    if (ids.has(studentId)) return errors.push(`${at}: আইডি ${studentId} দুইবার আছে`);
    if (rolls.has(roll)) return errors.push(`${at}: রোল ${toBn(roll)} দুইবার আছে`);
    ids.add(studentId);
    rolls.add(roll);
    rows.push({ studentId, roll, name, father, dob });
  });
  return { rows, errors };
}