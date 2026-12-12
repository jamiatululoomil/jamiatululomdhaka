"use client";
import { useEffect, useMemo, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getClasses, getEnrollments, getExams, marksId, saveMarks } from "@/lib/data";
import { ABSENT, parseScore, toBn, toEn } from "@/lib/result.mjs";
import { Guard, useAuth } from "@/components/auth";
import { Select, useAction } from "@/components/ui";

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
    "১. সরাসরি .txt ফাইলের কন্টেন্ট তৈরি করার আগে আমাকে একবার নিশ্চিত হয়ে নাও (যতজন ছাত্রের নম্বর পড়া গেছে, অনুপস্থিত থাকলে 'অ', এবং কোনো অস্পষ্টতা আছে কি না তা জানিয়ে কনফার্মেশন চাইবে)।",
    "২. যেসব ছাত্রের নম্বর পড়া নিয়ে কোনো সন্দেহ, অস্পষ্ট লেখা, কাটাকাটি বা অনিশ্চয়তা আছে, তাদের নাম, রোল ও সম্ভাব্য নম্বর আলাদা একটি 'সন্দেহজনক তালিকা' সেকশনে স্পষ্টভাবে উল্লেখ করবে।",
    "৩. কনফার্ম হওয়ার পর চূড়ান্ত .txt কন্টেন্টে প্রতিটি লাইন নিচের ফরম্যাটে দেবে:",
    "রোল | নাম | নম্বর",
    "(অনুপস্থিত হলে নম্বর এর জায়গায় 'অ' লিখবে)",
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
      if (/^#+\s/.test(line) || line.includes("চূড়ান্ত")) {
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

function parseExcelRollMarks(rawText, students, maxScore) {
  const text = String(rawText || "").trim();
  if (!text) {
    return {
      scoresMap: {},
      matchedCount: 0,
      warnings: [],
    };
  }

  const byRoll = new Map();
  for (const s of students || []) {
    const rollEn = String(toEn(s.roll ?? "")).trim();
    if (rollEn) byRoll.set(rollEn, s);
  }

  const scoresMap = {};
  const warnings = [];
  let matchedCount = 0;

  const lines = text.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // সম্ভাব্য হেডার লাইন বাদ দিন
    const lowerLine = line.toLowerCase();
    if (
      (lowerLine.includes("roll") || line.includes("রোল")) &&
      (lowerLine.includes("mark") ||
        lowerLine.includes("score") ||
        line.includes("নম্বর") ||
        line.includes("মার্ক"))
    ) {
      continue;
    }

    let rollPart = "";
    let markPart = "";

    // Excel থেকে কপি করলে সাধারণত Tab (\t) দিয়ে কলাম আলাদা থাকে; এছাড়া |, :, ;, , অথবা স্পেস সমর্থন করা হয়েছে
    if (line.includes("\t")) {
      const cols = line.split("\t").map((c) => c.trim()).filter(Boolean);
      rollPart = cols[0] || "";
      markPart = cols[1] || "";
    } else if (/[|,:;]/.test(line)) {
      const cols = line.split(/[|,:;]/).map((c) => c.trim()).filter(Boolean);
      rollPart = cols[0] || "";
      markPart = cols[1] || "";
    } else {
      const tokens = line.split(/\s+/).filter(Boolean);
      if (tokens.length >= 2) {
        rollPart = tokens[0];
        markPart = tokens.slice(1).join(" ");
      }
    }

    const rollEn = String(toEn(rollPart)).replace(/[^0-9]/g, "");
    if (!rollEn) {
      warnings.push(`রোল নম্বর বোঝা যায়নি: "${line}"`);
      continue;
    }

    const student = byRoll.get(rollEn);
    if (!student) {
      warnings.push(`রোল ${toBn(rollEn)}-এর কোনো ছাত্র এই জামাতে পাওয়া যায়নি।`);
      continue;
    }

    if (!markPart) {
      warnings.push(`${student.name} (রোল ${toBn(student.roll)})-এর নম্বর খালি আছে।`);
      continue;
    }

    const parsed = parseScore(markPart, maxScore);
    if (parsed === undefined) {
      warnings.push(
        `${student.name} (রোল ${toBn(student.roll)})-এর নম্বর "${markPart}" সঠিক নয়।`
      );
      continue;
    }

    if (parsed !== null) {
      scoresMap[student.studentId] = parsed === ABSENT ? "অ" : String(parsed);
      matchedCount += 1;
    }
  }

  return {
    scoresMap,
    matchedCount,
    warnings,
  };
}

function Entry({ exam, cls, subject, students, onSaved }) {
  const [inputs, setInputs] = useState({});
  const [previous, setPrevious] = useState({});
  const [dirty, setDirty] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // AI .txt states
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [aiTxtInput, setAiTxtInput] = useState("");
  const [suspectNote, setSuspectNote] = useState("");
  const [parseWarnings, setParseWarnings] = useState([]);
  const [autoFillInfo, setAutoFillInfo] = useState("");

  // Excel Roll + Mark paste states
  const [excelInput, setExcelInput] = useState("");
  const [excelWarnings, setExcelWarnings] = useState([]);
  const [excelInfo, setExcelInfo] = useState("");

  const { busy, run, view } = useAction();
  const locked = exam.lockedClasses?.includes(cls.id);

  useEffect(() => {
    setLoaded(false);
    setDirty(false);
    setCopiedPrompt(false);
    setAiTxtInput("");
    setSuspectNote("");
    setParseWarnings([]);
    setAutoFillInfo("");
    setExcelInput("");
    setExcelWarnings([]);
    setExcelInfo("");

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

  const applyExcelToInputs = (rawText = excelInput) => {
    if (locked) return;
    const { scoresMap, matchedCount, warnings } = parseExcelRollMarks(
      rawText,
      students,
      subject.full
    );

    setInputs((prev) => ({ ...prev, ...scoresMap }));
    setExcelWarnings(warnings);
    setExcelInfo(`Excel থেকে ${toBn(matchedCount)} জন ছাত্রের নম্বর বসানো হয়েছে।`);
    if (matchedCount > 0) {
      setDirty(true);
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
      {/* Excel Roll + Mark Paste Card */}
      <div className="card" style={{ border: "1px solid #cbd5e1" }}>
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
          <h3 style={{ margin: 0, fontSize: "1rem" }}>
            Excel থেকে রোল ও নম্বর পেস্ট করুন ({cls.name} — {subject.name})
          </h3>
          <span className="muted" style={{ fontSize: "0.82rem" }}>
            প্রতি লাইনে: রোল ও নম্বর (যেমন: ১০১ ৮৫ বা 101	85 বা ১০১ অ)
          </span>
        </div>

        <textarea
          rows={5}
          disabled={locked}
          value={excelInput}
          onChange={(e) => {
            const val = e.target.value;
            setExcelInput(val);
            if (val.trim()) {
              applyExcelToInputs(val);
            } else {
              setExcelWarnings([]);
              setExcelInfo("");
            }
          }}
          placeholder={`Excel ফাইল থেকে রোল ও নম্বরের কলাম কপি করে এখানে পেস্ট করুন...\nউদাহরণ:\n১\t৭৮\n২\t৮৪\n৩\tঅ`}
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
            disabled={locked || !excelInput.trim()}
            onClick={() => applyExcelToInputs(excelInput)}
          >
            Excel নম্বর বসান
          </button>
          {excelInput && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setExcelInput("");
                setExcelWarnings([]);
                setExcelInfo("");
              }}
            >
              মুছে ফেলুন
            </button>
          )}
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
            <strong>Excel পেস্ট সতর্কতা:</strong>
            {"\n"}
            {excelWarnings.join("\n")}
          </div>
        )}
      </div>

      {/* AI .txt Paste & Prompt Copy Card */}
      <div className="card" style={{ border: "1px solid #cbd5e1" }}>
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
          <h3 style={{ margin: 0, fontSize: "1rem" }}>
            AI এর দেওয়া .txt লেখা পেস্ট করুন ({cls.name} — {subject.name})
          </h3>
          <button type="button" className="secondary" onClick={handleCopyPrompt}>
            {copiedPrompt ? "Prompt কপি হয়েছে ✓" : "Prompt কপি করুন"}
          </button>
        </div>

        <textarea
          rows={5}
          disabled={locked}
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
          placeholder="প্রথমে 'Prompt কপি করুন' বাটনে চাপ দিয়ে AI-কে দিন, এরপর AI থেকে পাওয়া .txt লেখা এখানে পেস্ট করুন..."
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
            disabled={locked || !aiTxtInput.trim()}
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
            <strong>সন্দেহজনক ছাত্রদের তালিকা (AI থেকে আলাদাভাবে চিহ্নিত):</strong>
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
    </div>
  );
}

function AdminMarks() {
  const { profile } = useAuth();
  const [exams, setExams] = useState([]);
  const [classes, setClasses] = useState([]);

  const [sel, setSel] = useState({ session: "", exam: "", cls: "", subject: "" });
  const [students, setStudents] = useState([]);
  const [entryCounts, setEntryCounts] = useState({});
  const [loadingStats, setLoadingStats] = useState(false);

  const { run, view } = useAction();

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

  const currentClass = useMemo(
    () => classes.find((c) => c.id === sel.cls) || null,
    [classes, sel.cls]
  );

  const subjects = useMemo(() => {
    if (!currentExam || !currentClass) return [];
    return getSubjectsForExam(currentExam, currentClass);
  }, [currentExam, currentClass]);

  const currentSubject = useMemo(
    () => subjects.find((s) => s.id === sel.subject) || null,
    [subjects, sel.subject]
  );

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
        const rawList = await getEnrollments(currentExam.session, currentClass.id);
        const list = rawList.filter(
          (st) => !Array.isArray(st.excludedExams) || !st.excludedExams.includes(currentExam.id)
        );
        const validStudentIds = new Set(list.map((st) => st.studentId));
        const subjList = getSubjectsForExam(currentExam, currentClass);

        const snaps = await Promise.all(
          subjList.map((s) =>
            getDoc(doc(db, "marks", marksId(currentExam.id, currentClass.id, s.id)))
          )
        );

        if (cancelled) return;

        const counts = {};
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
        });

        setStudents(list);
        setEntryCounts(counts);
      } finally {
        if (!cancelled) setLoadingStats(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentExam, currentClass]);

  if (profile && profile.role !== "admin") {
    return <p className="msg error">এই পেজটি শুধুমাত্র অ্যাডমিনের জন্য সংরক্ষিত।</p>;
  }

  return (
    <>
      <h1>নম্বর এন্ট্রি (অ্যাডমিন)</h1>

      <div className="card row">
        <Select
          label="শিক্ষাবর্ষ"
          value={sel.session}
          onChange={(v) => setSel({ session: v, exam: "", cls: "", subject: "" })}
          options={sessions.map((yr) => ({ value: yr, label: toBn(yr) }))}
        />
        <Select
          label="পরীক্ষা"
          value={sel.exam}
          onChange={(v) => setSel({ ...sel, exam: v, cls: "", subject: "" })}
          options={filteredExams.map((e) => ({ value: e.id, label: e.name }))}
        />
        <Select
          label="জামাত"
          value={sel.cls}
          onChange={(v) => setSel({ ...sel, cls: v, subject: "" })}
          options={classes.map((c) => ({ value: c.id, label: c.name }))}
        />
      </div>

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
            <p className="msg">এই জামাতে কোনো কিতাব যুক্ত নেই।</p>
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
            onSaved={(subjId, newCount) =>
              setEntryCounts((prev) => ({ ...prev, [subjId]: newCount }))
            }
          />
        )}
      </div>
    </>
  );
}

export default function AdminMarksPage() {
  return (
    <Guard>
      <AdminMarks />
    </Guard>
  );
}
