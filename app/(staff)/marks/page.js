"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getClasses, getEnrollments, getExams, marksId, saveMarks } from "@/lib/data";
import { ABSENT, parseScore, toBn, toEn } from "@/lib/result.mjs";
import { Guard, useAuth } from "@/components/auth";
import { useAction } from "@/components/ui";
import { TeacherPanelShell } from "@/components/teacher-panel";
function getSubjectsForExam(exam, cls) {
  const custom = exam?.examSubjects?.[cls?.id];
  return Array.isArray(custom) && custom.length > 0 ? custom : cls?.subjects || [];
}

function buildPrefilledPrompt({ exam, cls, subject, students }) {
  const studentLines = (students || [])
    .map((s, idx) => `${idx + 1}. রোল: ${toBn(s.roll)} (${s.roll}) | নাম: ${s.name}`)
    .join("\n");

  return [
    `আমি তোমাকে "${cls.name}" জামাতের "${subject.name}" কিতাবের (${exam.name}, শিক্ষাবর্ষ: ${toBn(
      exam.session
    )}, পূর্ণ নম্বর: ${toBn(subject.full)}) পরীক্ষার খাতা/নম্বর শীটের ছবি দিচ্ছি।`,
    "",
    "গুরুত্বপূর্ণ নির্দেশনা:",
    "১. সরাসরি .txt ফাইলের কন্টেন্ট তৈরি করার আগে আমাকে একবার নিশ্চিত হয়ে নাও (যতজন ছাত্রের নম্বর পড়া গেছে, অনুপস্থিত থাকলে 'অ', এবং কোনো অস্পষ্টতা আছে কি না তা জানিয়ে কনফার্মেশন চাইবে)।",
    "২. যেসব ছাত্রের নম্বর পড়া নিয়ে কোনো সন্দেহ, অস্পষ্ট লেখা, কাটাকাটি বা অনিশ্চয়তা আছে, তাদের নাম, রোল ও সম্ভাব্য নম্বর আলাদা একটি 'সন্দেহজনক তালিকা' সেকশনে স্পষ্টভাবে উল্লেখ করবে।",
    "৩. কনফার্ম হওয়ার পর চূড়ান্ত .txt কন্টেন্টে প্রতিটি লাইন নিচের ফরম্যাটে দেবে:",
    "রোল | নাম | নম্বর",
    "(অনুপস্থিত হলে নম্বর এর জায়গায় 'অ' লিখবে)",
    "",
    "ছাত্রদের তালিকা:",
    studentLines || "কোনো ছাত্র তালিকাভুক্ত নেই।",
  ].join("\n");
}

function parseAiTxtOutput(rawText, students, maxScore) {
  const text = String(rawText || "").trim();
  if (!text) {
    return {
      scoresMap: {},
      matchedCount: 0,
      warnings: [],
      suspectSection: "",
    };
  }

  const lines = text.split(/\r?\n/);
  const suspectLines = [];
  const dataLines = [];
  let inSuspectBlock = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (
      line.includes("সন্দেহজনক") ||
      line.toLowerCase().includes("suspect") ||
      line.toLowerCase().includes("uncertain") ||
      line.includes("অস্পষ্ট")
    ) {
      inSuspectBlock = true;
      suspectLines.push(line);
      continue;
    }

    if (inSuspectBlock) {
      if (/^#+\s/.test(line) || line.includes("চূড়ান্ত")) {
        inSuspectBlock = false;
        dataLines.push(line);
      } else {
        suspectLines.push(line);
      }
      continue;
    }

    dataLines.push(line);
  }

  const byRoll = new Map();
  const byName = new Map();
  for (const s of students || []) {
    const rollEn = String(toEn(s.roll ?? "")).trim();
    if (rollEn) byRoll.set(rollEn, s);
    const normName = String(s.name || "").trim().toLowerCase();
    if (normName) byName.set(normName, s);
  }

  const scoresMap = {};
  const warnings = [];
  let matchedCount = 0;

  for (const line of dataLines) {
    if (
      line.startsWith("রোল |") ||
      line.startsWith("রোল:") ||
      line.includes("---") ||
      line.startsWith("ছাত্রদের তালিকা")
    ) {
      continue;
    }

    let matchedStudent = null;
    let rawScoreToken = "";

    if (line.includes("|")) {
      const parts = line.split("|").map((p) => p.trim());
      const rollCandidate = toEn(parts[0] || "").replace(/[^0-9]/g, "");
      const nameCandidate = (parts[1] || "").trim().toLowerCase();
      rawScoreToken = (parts[2] || parts[1] || "").trim();

      if (rollCandidate && byRoll.has(rollCandidate)) {
        matchedStudent = byRoll.get(rollCandidate);
      } else if (nameCandidate && byName.has(nameCandidate)) {
        matchedStudent = byName.get(nameCandidate);
      }
    } else {
      const colonParts = line.split(/[:：]/);
      if (colonParts.length >= 2) {
        const left = colonParts[0].trim();
        const right = colonParts.slice(1).join(":").trim();
        const rollCandidate = toEn(left).replace(/[^0-9]/g, "");
        if (rollCandidate && byRoll.has(rollCandidate) && left.length <= 5) {
          matchedStudent = byRoll.get(rollCandidate);
          rawScoreToken = right;
        } else if (byName.has(left.toLowerCase())) {
          matchedStudent = byName.get(left.toLowerCase());
          rawScoreToken = right;
        } else {
          const tokens = line.split(/\s+/);
          rawScoreToken = tokens[tokens.length - 1] || "";
          const namePart = tokens.slice(0, -1).join(" ").trim().toLowerCase();
          if (byName.has(namePart)) matchedStudent = byName.get(namePart);
        }
      } else {
        const tokens = line.split(/\s+/);
        rawScoreToken = tokens[tokens.length - 1] || "";
        const namePart = tokens.slice(0, -1).join(" ").trim().toLowerCase();
        if (byName.has(namePart)) matchedStudent = byName.get(namePart);
      }
    }

    if (!matchedStudent) {
      warnings.push(`মেলেনি: "${line}"`);
      continue;
    }

    const parsed = parseScore(rawScoreToken, maxScore);
    if (parsed === undefined) {
      warnings.push(
        `${matchedStudent.name} (রোল ${toBn(matchedStudent.roll)})-এর নম্বর "${rawScoreToken}" সঠিক নয়।`
      );
      continue;
    }

    if (parsed !== null) {
      scoresMap[matchedStudent.studentId] = parsed === ABSENT ? "অ" : String(parsed);
      matchedCount += 1;
    }
  }

  return {
    scoresMap,
    matchedCount,
    warnings,
    suspectSection: suspectLines.join("\n"),
  };
}

function parseExcelOrCsvRows(rows2D, students, maxScore) {
  const byRoll = new Map();
  const byName = new Map();
  for (const s of students || []) {
    const rollEn = String(toEn(s.roll ?? "")).trim();
    if (rollEn) byRoll.set(rollEn, s);
    const normName = String(s.name || "").trim().toLowerCase();
    if (normName) byName.set(normName, s);
  }

  const scoresMap = {};
  const warnings = [];
  let matchedCount = 0;

  for (const row of rows2D) {
    if (!Array.isArray(row) || row.length === 0) continue;
    const cells = row.map((c) => String(c ?? "").trim());
    if (cells.every((c) => !c)) continue;

    // হেডার সারি এড়ানো
    const firstLower = cells[0].toLowerCase();
    if (
      firstLower === "roll" ||
      cells[0].includes("রোল") ||
      firstLower === "studentid"
    ) {
      continue;
    }

    const rollCandidate = toEn(cells[0] || "").replace(/[^0-9]/g, "");
    const nameCandidate = (cells[1] || "").toLowerCase();
    // সাধারণত কলাম ৩ (ইন্ডেক্স ২) বা শেষ কলামে নম্বর থাকে
    const scoreRaw =
      cells.length >= 3 ? cells[2] : cells.length === 2 ? cells[1] : "";

    let matchedStudent = null;
    if (rollCandidate && byRoll.has(rollCandidate)) {
      matchedStudent = byRoll.get(rollCandidate);
    } else if (nameCandidate && byName.has(nameCandidate)) {
      matchedStudent = byName.get(nameCandidate);
    }

    if (!matchedStudent) {
      warnings.push(`মেলেনি: "${cells.join(" | ")}"`);
      continue;
    }

    if (scoreRaw === "") continue;

    const parsed = parseScore(scoreRaw, maxScore);
    if (parsed === undefined) {
      warnings.push(
        `${matchedStudent.name} (রোল ${toBn(matchedStudent.roll)})-এর নম্বর "${scoreRaw}" সঠিক নয়।`
      );
      continue;
    }

    if (parsed !== null) {
      scoresMap[matchedStudent.studentId] = parsed === ABSENT ? "অ" : String(parsed);
      matchedCount += 1;
    }
  }

  return { scoresMap, matchedCount, warnings };
}

function Entry({ exam, cls, subject, students, onSaved }) {
  const [inputs, setInputs] = useState({});
  const [previous, setPrevious] = useState({});
  const [dirty, setDirty] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // পপআপ স্টেট ("ai" | "excel" | null)
  const [activePopup, setActivePopup] = useState(null);

  // AI পপআপ স্টেট
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [aiTxtInput, setAiTxtInput] = useState("");
  const [suspectNote, setSuspectNote] = useState("");
  const [parseWarnings, setParseWarnings] = useState([]);
  const [autoFillInfo, setAutoFillInfo] = useState("");

  // Excel পপআপ স্টেট
  const [excelInfo, setExcelInfo] = useState("");
  const [excelWarnings, setExcelWarnings] = useState([]);
  const fileInputRef = useRef(null);

  const { busy, run, view } = useAction();
  const locked = exam.lockedClasses?.includes(cls.id);

  useEffect(() => {
    setLoaded(false);
    setDirty(false);
    setActivePopup(null);
    setCopiedPrompt(false);
    setAiTxtInput("");
    setSuspectNote("");
    setParseWarnings([]);
    setAutoFillInfo("");
    setExcelInfo("");
    setExcelWarnings([]);

    run(async () => {
      const snap = await getDoc(doc(db, "marks", marksId(exam.id, cls.id, subject.id)));
      const scores = snap.data()?.scores || {};
      setPrevious(scores);
      setInputs(
        Object.fromEntries(
          Object.entries(scores).map(([k, v]) => [k, v === ABSENT ? "অ" : String(v)])
        )
      );
      setLoaded(true);
    });
  }, [exam.id, cls.id, subject.id]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const handleCopyPrompt = async () => {
    const textToCopy = buildPrefilledPrompt({ exam, cls, subject, students });
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2500);
    } catch {
      setCopiedPrompt(false);
    }
  };

  const applyAiTxtToInputs = (rawText = aiTxtInput) => {
    if (locked) return;
    const { scoresMap, matchedCount, warnings, suspectSection } = parseAiTxtOutput(
      rawText,
      students,
      subject.full
    );

    setInputs((prev) => ({ ...prev, ...scoresMap }));
    setSuspectNote(suspectSection);
    setParseWarnings(warnings);
    setAutoFillInfo(`${toBn(matchedCount)} জন ছাত্রের নম্বর অটো-বসানো হয়েছে।`);
    if (matchedCount > 0) {
      setDirty(true);
    }
  };

  const downloadExcelTemplate = () => {
    const header = ["রোল", "নাম", "নম্বর"];
    const body = (students || []).map((s) => {
      const existing = inputs[s.studentId] ?? "";
      return [s.roll ?? "", s.name ?? "", existing];
    });
    const csvContent =
      "\uFEFF" +
      [header, ...body]
        .map((r) =>
          r
            .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
            .join(",")
        )
        .join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${cls.name}-${subject.name}-marks.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExcelFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file || locked) return;

    setExcelWarnings([]);
    setExcelInfo("");

    try {
      let rows2D = [];
      const lowerName = file.name.toLowerCase();

      if (lowerName.endsWith(".xlsx") || lowerName.endsWith(".xls")) {
        const XLSX = await import("xlsx");
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: "array" });
        const firstSheet = wb.Sheets[wb.SheetNames[0]];
        rows2D = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });
      } else {
        const text = await file.text();
        rows2D = text.split(/\r?\n/).map((line) => {
          const delim = line.includes("\t") ? "\t" : ",";
          return line
            .split(delim)
            .map((cell) => cell.replace(/^"|"$/g, "").replace(/""/g, '"').trim());
        });
      }

      const { scoresMap, matchedCount, warnings } = parseExcelOrCsvRows(
        rows2D,
        students,
        subject.full
      );

      setInputs((prev) => ({ ...prev, ...scoresMap }));
      setExcelWarnings(warnings);
      setExcelInfo(`${toBn(matchedCount)} জন ছাত্রের নম্বর Excel থেকে বসানো হয়েছে।`);
      if (matchedCount > 0) setDirty(true);
    } catch {
      setExcelWarnings(["ফাইলটি পড়া যায়নি। .csv বা .xlsx ফাইল নির্বাচন করুন।"]);
    } finally {
      e.target.value = "";
    }
  };

  const save = () =>
    run(async () => {
      const scores = {};
      for (const s of students) {
        const value = parseScore(inputs[s.studentId], subject.full);
        if (value === undefined) throw new Error(`রোল ${toBn(s.roll)}-এর নম্বর ঠিক নেই।`);
        if (value !== null) scores[s.studentId] = value;
      }
      await saveMarks({
        examId: exam.id,
        classId: cls.id,
        subjectId: subject.id,
        scores,
        previous,
      });
      setPrevious(scores);
      setDirty(false);
      if (onSaved) onSaved(subject.id, Object.keys(scores).length);
    }, "নম্বর সংরক্ষণ হয়েছে।");

  const next = (e) => {
    if (e.key !== "Enter") return;
    const all = [...document.querySelectorAll("input[data-score]")];
    all[all.indexOf(e.target) + 1]?.focus();
  };

  if (!loaded) return view || <p>লোড হচ্ছে…</p>;
  if (!students.length) return <p className="msg">এই জামাতে কোনো ছাত্র নেই।</p>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      {/* মূল নম্বর এন্ট্রি টেবিল */}
      <div className="card">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "8px",
            marginBottom: "8px",
          }}
        >
          <h2 style={{ margin: 0 }}>
            {cls.name} — {subject.name} (পূর্ণ {toBn(subject.full)})
          </h2>

          <div className="row" style={{ gap: "8px", alignItems: "center" }}>
            <button
              type="button"
              className="secondary"
              disabled={locked}
              onClick={() => setActivePopup("ai")}
            >
              AI
            </button>
            <button
              type="button"
              className="secondary"
              disabled={locked}
              onClick={() => setActivePopup("excel")}
            >
              Excel
            </button>
            <span
              style={{
                padding: "4px 10px",
                borderRadius: "6px",
                backgroundColor: "#f0fdfa",
                border: "1px solid #0f766e",
                color: "#0f766e",
                fontWeight: 600,
                fontSize: "0.9rem",
              }}
            >
              এন্ট্রি সম্পন্ন: {toBn(Object.keys(previous).length)} / {toBn(students.length)} জন
            </span>
          </div>
        </div>

        {locked ? (
          <p className="msg error">এই জামাতের নম্বর লক করা আছে।</p>
        ) : (
          <p className="muted">
            অনুপস্থিত হলে "অ" বা A লিখুন। অন্য কিতাবে যাওয়ার আগে সংরক্ষণ করুন।
          </p>
        )}

        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>রোল</th>
                <th>নাম</th>
                <th>নম্বর</th>
              </tr>
            </thead>
            <tbody>
              {students.map((s) => (
                <tr key={s.studentId}>
                  <td>{toBn(s.roll)}</td>
                  <td>{s.name}</td>
                  <td>
                    <input
                      data-score
                      className={`small ${
                        parseScore(inputs[s.studentId], subject.full) === undefined
                          ? "invalid"
                          : ""
                      }`}
                      aria-label={`${s.name}-এর নম্বর`}
                      disabled={locked}
                      value={inputs[s.studentId] || ""}
                      onKeyDown={next}
                      onChange={(e) => {
                        setInputs({ ...inputs, [s.studentId]: e.target.value });
                        setDirty(true);
                      }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          <button disabled={busy || locked || !dirty} onClick={save}>
            সংরক্ষণ
          </button>
        </p>
        {view}
      </div>

      {/* AI পপআপ */}
      {activePopup === "ai" && (
        <div
          onClick={() => setActivePopup(null)}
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
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "600px",
              maxHeight: "90vh",
              overflowY: "auto",
              margin: 0,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "10px",
              }}
            >
              <h3 style={{ margin: 0 }}>
                AI নম্বর এন্ট্রি ({cls.name} — {subject.name})
              </h3>
              <button
                type="button"
                className="secondary"
                onClick={() => setActivePopup(null)}
              >
                বন্ধ করুন
              </button>
            </div>

            <div className="row" style={{ gap: "8px", marginBottom: "10px" }}>
              <button type="button" className="secondary" onClick={handleCopyPrompt}>
                {copiedPrompt ? "Prompt কপি হয়েছে ✓" : "Prompt কপি করুন"}
              </button>
            </div>

            <textarea
              rows={5}
              value={aiTxtInput}
              onChange={(e) => {
                const val = e.target.value;
                setAiTxtInput(val);
                if (val.trim()) {
                  applyAiTxtToInputs(val);
                } else {
                  setSuspectNote("");
                  setParseWarnings([]);
                  setAutoFillInfo("");
                }
              }}
              placeholder="AI থেকে কপি করা .txt লেখা এখানে পেস্ট করুন..."
              style={{
                width: "100%",
                padding: "8px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                fontSize: "0.9rem",
                marginBottom: "8px",
              }}
            />

            <div className="row" style={{ gap: "8px" }}>
              <button
                type="button"
                disabled={!aiTxtInput.trim()}
                onClick={() => applyAiTxtToInputs(aiTxtInput)}
              >
                নম্বর বসান
              </button>
              {aiTxtInput && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setAiTxtInput("");
                    setSuspectNote("");
                    setParseWarnings([]);
                    setAutoFillInfo("");
                  }}
                >
                  মুছে ফেলুন
                </button>
              )}
            </div>

            {autoFillInfo && (
              <p className="msg" style={{ marginTop: "10px", marginBottom: 0 }}>
                {autoFillInfo}
              </p>
            )}

            {suspectNote && (
              <div
                className="msg error"
                style={{ marginTop: "10px", marginBottom: 0, whiteSpace: "pre-line" }}
              >
                <strong>সন্দেহজনক ছাত্রদের তালিকা:</strong>
                {"\n"}
                {suspectNote}
              </div>
            )}

            {parseWarnings.length > 0 && (
              <div
                className="msg error"
                style={{ marginTop: "10px", marginBottom: 0, whiteSpace: "pre-line" }}
              >
                <strong>অমিল / সতর্কতা:</strong>
                {"\n"}
                {parseWarnings.join("\n")}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Excel পপআপ */}
      {activePopup === "excel" && (
        <div
          onClick={() => setActivePopup(null)}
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
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "540px",
              maxHeight: "90vh",
              overflowY: "auto",
              margin: 0,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "10px",
              }}
            >
              <h3 style={{ margin: 0 }}>
                Excel নম্বর এন্ট্রি ({cls.name} — {subject.name})
              </h3>
              <button
                type="button"
                className="secondary"
                onClick={() => setActivePopup(null)}
              >
                বন্ধ করুন
              </button>
            </div>

            <p className="muted" style={{ fontSize: "0.88rem", marginBottom: "12px" }}>
              প্রথমে শীট ডাউনলোড করে নম্বর বসান (অনুপস্থিত হলে <strong>অ</strong> লিখুন), এরপর ফাইল আপলোড করুন।
            </p>

            <div className="row" style={{ gap: "8px", marginBottom: "10px" }}>
              <button type="button" className="secondary" onClick={downloadExcelTemplate}>
                শীট ডাউনলোড (.csv)
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
              >
                Excel / CSV ফাইল আপলোড
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                style={{ display: "none" }}
                onChange={handleExcelFileChange}
              />
            </div>

            {excelInfo && (
              <p className="msg" style={{ marginTop: "10px", marginBottom: 0 }}>
                {excelInfo}
              </p>
            )}

            {excelWarnings.length > 0 && (
              <div
                className="msg error"
                style={{ marginTop: "10px", marginBottom: 0, whiteSpace: "pre-line" }}
              >
                <strong>অমিল / সতর্কতা:</strong>
                {"\n"}
                {excelWarnings.join("\n")}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function MarksContent() {
  const { profile } = useAuth();
  const [exams, setExams] = useState([]);
  const [classes, setClasses] = useState([]);

  const [sel, setSel] = useState({ session: "", exam: "", cls: "", subject: "" });
  const [students, setStudents] = useState([]);
  const [entryCounts, setEntryCounts] = useState({});
  const [classRemainingMap, setClassRemainingMap] = useState({});
  const [loadingStats, setLoadingStats] = useState(false);

  const { run, view } = useAction();
  const isAdmin = profile?.role === "admin";

  useEffect(() => {
    run(async () => {
      const [e, c] = await Promise.all([getExams(), getClasses()]);
      setExams(e);
      setClasses(c);

      const uniqueSessions = [...new Set(e.map((x) => x.session).filter(Boolean))].sort(
        (a, b) => b.localeCompare(a)
      );
      if (uniqueSessions.length > 0) {
        setSel((prev) => ({ ...prev, session: uniqueSessions[0] }));
      }
    });
  }, []);

  const sessions = useMemo(() => {
    return [...new Set(exams.map((e) => e.session).filter(Boolean))].sort((a, b) =>
      b.localeCompare(a)
    );
  }, [exams]);

  const filteredExams = useMemo(() => {
    if (!sel.session) return [];
    return exams.filter((e) => e.session === sel.session);
  }, [exams, sel.session]);

  const currentExam = useMemo(
    () => filteredExams.find((e) => e.id === sel.exam) || null,
    [filteredExams, sel.exam]
  );

  // শিক্ষক হলে শুধু তার বরাদ্দকৃত কিতাবের জামাতগুলো দেখাবে; অ্যাডমিন হলে সব জামাত
  const visibleClasses = useMemo(() => {
    if (!profile) return [];
    if (isAdmin) return classes;
    return classes.filter((c) => {
      const subjList = currentExam ? getSubjectsForExam(currentExam, c) : c.subjects || [];
      return subjList.some((s) => profile.assigned?.includes(`${c.id}__${s.id}`));
    });
  }, [classes, profile, isAdmin, currentExam]);

  const currentClass = useMemo(
    () => visibleClasses.find((c) => c.id === sel.cls) || null,
    [visibleClasses, sel.cls]
  );

  // নির্বাচিত জামাতের কিতাবগুলো (শিক্ষক হলে শুধু তার নিজের কিতাবগুলো)
  const subjects = useMemo(() => {
    if (!currentExam || !currentClass || !profile) return [];
    const list = getSubjectsForExam(currentExam, currentClass);
    if (isAdmin) return list;
    return list.filter((s) => profile.assigned?.includes(`${currentClass.id}__${s.id}`));
  }, [currentExam, currentClass, profile, isAdmin]);

  const currentSubject = useMemo(
    () => subjects.find((s) => s.id === sel.subject) || null,
    [subjects, sel.subject]
  );

  // পরীক্ষা সিলেক্ট হলে প্রতিটি জামাতের কয়টি কিতাব এন্ট্রি বাকি বা সব শেষ তা হিসাব করা
  useEffect(() => {
    if (!currentExam || !visibleClasses.length) {
      setClassRemainingMap({});
      return;
    }

    let cancelled = false;

    (async () => {
      const nextMap = {};

      await Promise.all(
        visibleClasses.map(async (c) => {
          const enrolled = await getEnrollments(currentExam.session, c.id);
          const validIds = new Set(enrolled.map((st) => st.studentId));
          const allSubj = getSubjectsForExam(currentExam, c);
          const relevantSubj = isAdmin
            ? allSubj
            : allSubj.filter((s) => profile?.assigned?.includes(`${c.id}__${s.id}`));

          if (!relevantSubj.length) {
            nextMap[c.id] = { totalSubj: 0, remainingSubj: 0, allDone: true };
            return;
          }

          if (!enrolled.length) {
            nextMap[c.id] = {
              totalSubj: relevantSubj.length,
              remainingSubj: 0,
              allDone: true,
            };
            return;
          }

          const snaps = await Promise.all(
            relevantSubj.map((s) =>
              getDoc(doc(db, "marks", marksId(currentExam.id, c.id, s.id)))
            )
          );

          let remaining = 0;
          relevantSubj.forEach((s, idx) => {
            const scores = snaps[idx]?.data()?.scores || {};
            const doneStudents = Object.keys(scores).filter(
              (stId) =>
                validIds.has(stId) &&
                scores[stId] !== null &&
                scores[stId] !== undefined &&
                scores[stId] !== ""
            ).length;

            if (doneStudents < enrolled.length) {
              remaining += 1;
            }
          });

          nextMap[c.id] = {
            totalSubj: relevantSubj.length,
            remainingSubj: remaining,
            allDone: remaining === 0,
          };
        })
      );

      if (!cancelled) {
        setClassRemainingMap(nextMap);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentExam, visibleClasses, isAdmin, profile]);

  // জামাত সিলেক্ট হলে ছাত্র তালিকা এবং কিতাবভিত্তিক এন্ট্রি সংখ্যা লোড করা
  useEffect(() => {
    if (!currentExam || !currentClass) {
      setStudents([]);
      setEntryCounts({});
      return;
    }

    let cancelled = false;
    setLoadingStats(true);

    (async () => {
      try {
        const list = await getEnrollments(currentExam.session, currentClass.id);
        const validStudentIds = new Set(list.map((st) => st.studentId));
        const allSubj = getSubjectsForExam(currentExam, currentClass);
        const subjList = isAdmin
          ? allSubj
          : allSubj.filter((s) => profile?.assigned?.includes(`${currentClass.id}__${s.id}`));

        const snaps = await Promise.all(
          subjList.map((s) =>
            getDoc(doc(db, "marks", marksId(currentExam.id, currentClass.id, s.id)))
          )
        );

        if (cancelled) return;

        const counts = {};
        let remainingSubj = 0;

        subjList.forEach((s, idx) => {
          const scores = snaps[idx]?.data()?.scores || {};
          const enteredCount = Object.keys(scores).filter(
            (stId) =>
              validStudentIds.has(stId) &&
              scores[stId] !== null &&
              scores[stId] !== undefined &&
              scores[stId] !== ""
          ).length;
          counts[s.id] = enteredCount;

          if (list.length > 0 && enteredCount < list.length) {
            remainingSubj += 1;
          }
        });

        setStudents(list);
        setEntryCounts(counts);
        setClassRemainingMap((prev) => ({
          ...prev,
          [currentClass.id]: {
            totalSubj: subjList.length,
            remainingSubj,
            allDone: subjList.length === 0 || list.length === 0 || remainingSubj === 0,
          },
        }));
      } finally {
        if (!cancelled) setLoadingStats(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentExam, currentClass, isAdmin, profile]);

  const handleSubjectSaved = (subjId, newCount) => {
    setEntryCounts((prev) => {
      const updated = { ...prev, [subjId]: newCount };
      if (currentClass) {
        const remaining = subjects.reduce((acc, s) => {
          const c = updated[s.id] ?? 0;
          if (students.length > 0 && c < students.length) return acc + 1;
          return acc;
        }, 0);

        setClassRemainingMap((clsPrev) => ({
          ...clsPrev,
          [currentClass.id]: {
            totalSubj: subjects.length,
            remainingSubj: remaining,
            allDone: subjects.length === 0 || students.length === 0 || remaining === 0,
          },
        }));
      }
      return updated;
    });
  };

  return (
    <>
      <h1>নম্বর এন্ট্রি</h1>

      <div className="card row">
        <label>
          শিক্ষাবর্ষ
          <select
            value={sel.session}
            onChange={(e) => setSel({ session: e.target.value, exam: "", cls: "", subject: "" })}
          >
            <option value="">নির্বাচন করুন</option>
            {sessions.map((yr) => (
              <option key={yr} value={yr}>
                {toBn(yr)}
              </option>
            ))}
          </select>
        </label>

        <label>
          পরীক্ষা
          <select
            value={sel.exam}
            onChange={(e) => setSel({ ...sel, exam: e.target.value, cls: "", subject: "" })}
          >
            <option value="">নির্বাচন করুন</option>
            {filteredExams.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </label>

        <label>
          জামাত
          <select
            value={sel.cls}
            onChange={(e) => setSel({ ...sel, cls: e.target.value, subject: "" })}
          >
            <option value="">নির্বাচন করুন</option>
            {visibleClasses.map((c) => {
              const info = classRemainingMap[c.id];
              let statusText = "";
              if (currentExam && info && info.totalSubj > 0) {
                statusText = info.allDone
                  ? " — সব কিতাব শেষ"
                  : ` — ${toBn(info.remainingSubj)}টি কিতাব বাকি`;
              }
              return (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {statusText}
                </option>
              );
            })}
          </select>
        </label>
      </div>

      {/* জামাত অনুযায়ী কিতাবের পাশাপাশি সোয়াইপযোগ্য কার্ড */}
      {currentExam && currentClass && (
        <div className="card" style={{ padding: "14px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "10px",
            }}
          >
            <h3 style={{ margin: 0, fontSize: "1rem" }}>
              {currentClass.name}-এর কিতাবসমূহ (ডানে-বামে সোয়াইপ করুন)
            </h3>
            <span className="muted" style={{ fontSize: "0.85rem" }}>
              মোট ছাত্র: {toBn(students.length)} জন
            </span>
          </div>

          {loadingStats ? (
            <p className="muted">কিতাবের তথ্য লোড হচ্ছে…</p>
          ) : subjects.length === 0 ? (
            <p className="msg">
              {isAdmin
                ? "এই জামাতে কোনো কিতাব যুক্ত নেই।"
                : "এই জামাতে আপনার নামে কোনো কিতাব বরাদ্দ নেই।"}
            </p>
          ) : (
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                flexWrap: "nowrap",
                gap: "12px",
                overflowX: "auto",
                paddingBottom: "8px",
                scrollSnapType: "x mandatory",
                WebkitOverflowScrolling: "touch",
              }}
            >
              {subjects.map((s) => {
                const isSelected = sel.subject === s.id;
                const doneCount = entryCounts[s.id] || 0;
                const totalCount = students.length;
                const isComplete = totalCount > 0 && doneCount >= totalCount;
                const percent =
                  totalCount > 0
                    ? Math.min(100, Math.round((doneCount / totalCount) * 100))
                    : 0;

                return (
                  <div
                    key={s.id}
                    onClick={() => setSel((prev) => ({ ...prev, subject: s.id }))}
                    style={{
                      flex: "0 0 210px",
                      scrollSnapAlign: "start",
                      border: isSelected
                        ? "2px solid #0f766e"
                        : isComplete
                        ? "1.5px solid #16a34a"
                        : "1px solid #cbd5e1",
                      borderRadius: "10px",
                      padding: "12px",
                      backgroundColor: isSelected
                        ? "#f0fdfa"
                        : isComplete
                        ? "#f0fdf4"
                        : "#ffffff",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                      boxShadow: isSelected
                        ? "0 2px 8px rgba(15, 118, 110, 0.15)"
                        : "none",
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: "1rem",
                        color: isSelected ? "#0f766e" : "#0f172a",
                        marginBottom: "4px",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                      title={s.name}
                    >
                      {s.name}
                    </div>

                    <div
                      style={{
                        fontSize: "0.8rem",
                        color: "#64748b",
                        marginBottom: "8px",
                      }}
                    >
                      পূর্ণ: {toBn(s.full)} | পাস: {toBn(s.pass)}
                    </div>

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        fontSize: "0.85rem",
                        fontWeight: 600,
                        color: isComplete ? "#15803d" : "#334155",
                        marginBottom: "5px",
                      }}
                    >
                      <span>এন্ট্রি শেষ:</span>
                      <span>
                        {toBn(doneCount)} / {toBn(totalCount)} জন
                      </span>
                    </div>

                    <div
                      style={{
                        width: "100%",
                        height: "6px",
                        backgroundColor: "#e2e8f0",
                        borderRadius: "999px",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${percent}%`,
                          height: "100%",
                          backgroundColor: isComplete ? "#16a34a" : "#0f766e",
                          transition: "width 0.2s ease",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {view}

      <div className="entry-section">
        {currentExam && currentClass && currentSubject && (
          <Entry
            key={`${currentExam.id}-${currentClass.id}-${currentSubject.id}`}
            exam={currentExam}
            cls={currentClass}
            subject={currentSubject}
            students={students}
            onSaved={handleSubjectSaved}
          />
        )}
      </div>
    </>
  );
}

export default function MarksPage() {
  return (
    <Guard>
      <TeacherPanelShell>
        <MarksContent />
      </TeacherPanelShell>
    </Guard>
  );
}