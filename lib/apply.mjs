import { toBn, toEn } from "./result.mjs";
import { normalizePhone } from "./site.mjs";

export const MODES = ["আবাসিক", "অনাবাসিক", "ডে-কেয়ার"];
export const STATUSES = { new: "নতুন", waiting: "অপেক্ষমাণ", accepted: "গৃহীত", rejected: "বাতিল" };

// আবেদন নম্বর: ৮ অক্ষরের হেক্স (যেমন 3F9A02BC)। Firestore rules-এও এই ধরনই চেক হয়।
export function newAppNo() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(4));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

const one = (v) => String(v ?? "").replace(/\s+/g, " ").trim();

export function validateApplication(f, classes, now = new Date()) {
  const errors = [];
  const data = {
    name: one(f.name), father: one(f.father), mother: one(f.mother),
    dob: toEn(f.dob), classId: one(f.classId), className: "", mode: one(f.mode),
    phone: normalizePhone(f.phone), address: one(f.address), prevSchool: one(f.prevSchool),
    note: String(f.note ?? "").trim(),
  };
  if (!data.name) errors.push("ছাত্রের নাম লিখুন।");
  else if (data.name.length > 100) errors.push("ছাত্রের নাম ১০০ অক্ষরের বেশি হতে পারবে না।");
  if (!data.father) errors.push("পিতার নাম লিখুন।");
  else if (data.father.length > 100) errors.push("পিতার নাম ১০০ অক্ষরের বেশি হতে পারবে না।");
  if (data.mother.length > 100) errors.push("মাতার নাম ১০০ অক্ষরের বেশি হতে পারবে না।");

  const d = /^\d{4}-\d{2}-\d{2}$/.test(data.dob) ? new Date(`${data.dob}T00:00:00Z`) : null;
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== data.dob) errors.push("জন্মতারিখ ঠিক নেই।");
  else {
    const age = (now - d) / (365.25 * 864e5);
    if (age < 3 || age > 30) errors.push("জন্মতারিখ থেকে বয়স ৩ থেকে ৩০ বছরের মধ্যে হতে হবে।");
  }

  const cls = classes.find((c) => c.id === data.classId);
  if (!cls) errors.push("কোন জামাতে ভর্তি হতে চান বাছাই করুন।");
  else data.className = String(cls.name).slice(0, 100);
  if (!MODES.includes(data.mode)) errors.push("আবাসিক, অনাবাসিক বা ডে-কেয়ার বাছাই করুন।");
  if (!data.phone) errors.push("মোবাইল নম্বর ঠিক নেই। যেমন: 01712345678");
  if (!data.address) errors.push("ঠিকানা লিখুন।");
  else if (data.address.length > 300) errors.push("ঠিকানা ৩০০ অক্ষরের বেশি হতে পারবে না।");
  if (data.prevSchool.length > 150) errors.push("আগের প্রতিষ্ঠানের নাম ১৫০ অক্ষরের বেশি হতে পারবে না।");
  if (data.note.length > 500) errors.push("মন্তব্য ৫০০ অক্ষরের বেশি হতে পারবে না।");
  return { errors, data };
}

// এক্সেলে খুললে সূত্র হিসেবে চলে যাওয়া ঠেকাতে = + - @ দিয়ে শুরু হলে আগে ' বসে
export function toCsv(rows, cols) {
  const esc = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const lines = [cols.map((c) => esc(c.label)).join(",")];
  for (const r of rows) lines.push(cols.map((c) => esc(r[c.key])).join(","));
  return lines.join("\r\n");
}

export const fmtTs = (ts) => (ts?.toDate ? toBn(ts.toDate().toLocaleDateString("en-GB")) : "");
