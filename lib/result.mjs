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
  const fullTotal = subjects.reduce((sum, s) => sum + Number(s.full), 0);
  if (!subjects.length || fullTotal <= 0) throw new Error("এই জামাতে কোনো কিতাব যোগ করা হয়নি।");

  const rows = students.map((st) => {
    let total = 0;
    let failed = 0;
    const lines = subjects.map((sub) => {
      const score = marks[sub.id]?.[st.studentId];
      const valid = score === ABSENT || (typeof score === "number" && score >= 0 && score <= sub.full);
      if (!valid) missing.push(`রোল ${toBn(st.roll)}: ${sub.name}`);
      const num = typeof score === "number" ? score : 0;
      const ok = typeof score === "number" && score >= sub.pass;
      if (!ok) failed += 1;
      total += num;
      return { name: sub.name, full: Number(sub.full), pass: Number(sub.pass), score: valid ? score : null };
    });
    const average = Math.round((total / fullTotal) * 10000) / 100;
    let division = gradeFor(average, settings.grades);
    if (failed > 0) division = failed <= (settings.zimniMax || 0) ? "যিমনী" : "রাসিব";
    const passed = failed === 0 && division !== "রাসিব";
    return {
      studentId: st.studentId, roll: st.roll, name: st.name, father: st.father || "",
      lines, total: Math.round(total * 100) / 100, fullTotal, average, division, passed, position: null,
    };
  });

  // মেধাস্থান: শুধু উত্তীর্ণদের। সমান মোট = সমান স্থান, পরের জন ঠিক পরের স্থান (১, ১, ২)।
  const totals = [...new Set(rows.filter((r) => r.passed).map((r) => r.total))].sort((a, b) => b - a);
  for (const r of rows) if (r.passed) r.position = totals.indexOf(r.total) + 1;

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
