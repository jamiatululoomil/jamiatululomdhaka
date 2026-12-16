"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
  getClasses,
  getExams,
  getSettings,
  loadClassResults,
  resultId,
} from "@/lib/data";
import { ABSENT, toBn, toEn } from "@/lib/result.mjs";
import { Select, useAction } from "@/components/ui";
import { Marksheet } from "@/components/sheets";

const DENIED =
  "ফলাফল আনার অনুমতি নেই। Firebase-এ Firestore Rules প্রকাশ (Publish) করা আছে কিনা দেখুন।";

const FIRST_PAGE_ROWS = 10;
const OTHER_PAGE_ROWS = 15;

function isAbsentScore(v) {
  return v === ABSENT || v === "A" || v === "অ";
}

function isAbsentRow(r) {
  if (r?.isAbsent) return true;
  const lines = Array.isArray(r?.lines) ? r.lines : [];
  return lines.length > 0 && lines.every((l) => isAbsentScore(l.score));
}

function formatNum(val, decimals = 2) {
  if (val === null || val === undefined || val === "" || Number.isNaN(Number(val))) {
    return "";
  }
  const n = Number(val);
  if (Number.isInteger(n)) return toBn(n);
  return toBn(n.toFixed(decimals));
}

function paginateRows(rows) {
  if (!rows.length) return [[]];
  const pages = [rows.slice(0, FIRST_PAGE_ROWS)];
  for (let i = FIRST_PAGE_ROWS; i < rows.length; i += OTHER_PAGE_ROWS) {
    pages.push(rows.slice(i, i + OTHER_PAGE_ROWS));
  }
  return pages;
}

function buildClassStats(rows = []) {
  const stats = {
    total: rows.length,
    mumtaz: 0,
    first: 0,
    second: 0,
    third: 0,
    fail: 0,
    absent: 0,
    held: 0,
    absentOrHeld: 0,
    passed: 0,
    attended: 0,
    passRate: "০%",
  };

  for (const r of rows) {
    if (isAbsentRow(r)) {
      stats.absent += 1;
      continue;
    }

    const rawDiv = String(r.division || r.grade || r.statusText || "").trim();
    const norm = rawDiv.toLowerCase();

    if (r.isHeld || norm.includes("স্থগিত") || norm.includes("held")) {
      stats.held += 1;
    } else if (norm.includes("মুমতায") || norm.includes("মুমতাজ") || norm.includes("mumtaz")) {
      stats.mumtaz += 1;
    } else if (
      norm.includes("জিদ্দান") ||
      norm.includes("১ম") ||
      norm.includes("1st") ||
      norm.includes("প্রথম")
    ) {
      stats.first += 1;
    } else if (
      norm.includes("জায়্যিদ") ||
      norm.includes("২য়") ||
      norm.includes("2nd") ||
      norm.includes("দ্বিতীয়")
    ) {
      stats.second += 1;
    } else if (
      norm.includes("মাকবুল") ||
      norm.includes("৩য়") ||
      norm.includes("3rd") ||
      norm.includes("তৃতীয়")
    ) {
      stats.third += 1;
    } else if (norm.includes("ফেল") || norm.includes("fail") || norm.includes("রাসিব")) {
      stats.fail += 1;
    }
  }

  stats.absentOrHeld = stats.absent + stats.held;
  stats.passed = stats.mumtaz + stats.first + stats.second + stats.third;
  stats.attended = Math.max(0, stats.total - stats.absentOrHeld);
  if (stats.attended > 0) {
    const rate = (stats.passed / stats.attended) * 100;
    stats.passRate = Number.isInteger(rate)
      ? `${toBn(rate)}%`
      : `${toBn(rate.toFixed(2))}%`;
  }

  return stats;
}

// ========== সবার প্রিন্ট ফরম্যাট: Tabulation Print Sheet ==========
function TabulationPrintSheet({
  madrasaName,
  examTitle,
  className,
  subjects = [],
  rows = [],
  signatureLabel = "নাজেমে ইমতিহানের স্বাক্ষর",
}) {
  const stats = buildClassStats(rows);
  const subjectList = Array.isArray(subjects) ? subjects : [];
  const pages = paginateRows(rows);

  const renderColgroup = () => (
    <colgroup>
      <col style={{ width: "5%" }} />
      <col style={{ width: "17%" }} />
      {subjectList.map((s) => (
        <col
          key={s.id || s.name}
          style={{ width: `${subjectList.length ? 52 / subjectList.length : 10}%` }}
        />
      ))}
      <col style={{ width: "6%" }} />
      <col style={{ width: "6%" }} />
      <col style={{ width: "9%" }} />
      <col style={{ width: "5%" }} />
    </colgroup>
  );

  const renderHead = () => (
    <thead>
      <tr className="head-row">
        <th>ক্রমিক নং</th>
        <th>নাম</th>
        {subjectList.map((s) => (
          <th key={s.id || s.name} className="subject-th">
            <span className="vtext">{s.name}</span>
          </th>
        ))}
        <th>মোট</th>
        <th>গড়</th>
        <th>বিভাগ</th>
        <th>স্থান</th>
      </tr>
    </thead>
  );

  const renderRow = (r, globalIndex) => {
    const absent = isAbsentRow(r);
    const held = Boolean(r.isHeld) || String(r.division || "").includes("স্থগিত");
    const serial = r.serial ?? r.roll ?? globalIndex + 1;
    const lines = Array.isArray(r.lines) ? r.lines : [];

    const pos = Number(r.position || r.rank || 0);
    const hl = !absent && !held && pos >= 1 && pos <= 3 ? "hl" : "";

    const marks = subjectList.map((subj, sIdx) => {
      if (absent) return { text: "", isFail: false };
      const matched =
        lines.find((l) => l.subjectId === subj.id) ||
        lines.find((l) => l.name === subj.name) ||
        lines[sIdx];

      const rawVal =
        matched?.score ?? r.scores?.[subj.id] ?? r.scores?.[subj.name] ?? "";

      if (isAbsentScore(rawVal)) return { text: "অ", isFail: false };
      if (rawVal === null || rawVal === undefined || rawVal === "") {
        return { text: "", isFail: false };
      }

      const subFull = Number(matched?.rawFull ?? subj.full ?? 100);
      const subPass = Number(matched?.rawPass ?? subj.pass ?? 35);
      const numVal = Number(rawVal);

      const displayScore =
        matched?.rawFull !== undefined
          ? numVal
          : subFull === 50
          ? numVal * 2
          : numVal;

      const isFail =
        typeof matched?.failed === "boolean"
          ? matched.failed
          : subFull === 50 && matched?.rawFull !== undefined
          ? numVal < subPass * 2
          : numVal < subPass;

      return { text: formatNum(displayScore, 0), isFail };
    });

    const totalVal =
      !absent && r.total !== undefined && r.total !== null ? formatNum(r.total, 0) : "";
    const avgVal = absent
      ? ""
      : r.average !== undefined && r.average !== null
      ? formatNum(r.average, 2)
      : r.avg !== undefined && r.avg !== null
      ? formatNum(r.avg, 2)
      : "";
    const divVal = absent ? "অনু." : r.division || r.grade || "";
    const posVal =
      absent || held || r.rankEligible === false
        ? ""
        : r.position || r.rank || "";

    return (
      <tr key={r.studentId || r.id || globalIndex} className="data-row">
        <td className={`col-serial ${hl}`}>{toBn(serial)}</td>
        <td className={`col-name ${hl}`}>{r.name || ""}</td>
        {marks.map((m, mIdx) => (
          <td key={mIdx} className="col-mark">
            {m.text ? (
              <span className={m.isFail ? "fail-underline" : ""}>{m.text}</span>
            ) : (
              ""
            )}
          </td>
        ))}
        <td className={`col-total ${hl}`}>{totalVal}</td>
        <td className={`col-avg ${hl}`}>{avgVal}</td>
        <td className={`col-div ${hl}`}>{divVal}</td>
        <td className={`col-pos ${hl}`}>{posVal ? toBn(posVal) : ""}</td>
      </tr>
    );
  };

  let offset = 0;

  return (
    <div className="samen-print-wrapper">
      <style>{`
        @font-face {
          font-family: "Kalpurush";
          src: url("/fonts/Kalpurush.ttf") format("truetype");
          font-weight: normal;
          font-style: normal;
          font-display: swap;
        }

        .samen-print-wrapper {
          font-family: "Kalpurush", "Hind Siliguri", "Noto Serif Bengali", serif;
          color: #000000;
          background: #ffffff;
          width: 100%;
          max-width: 100%;
          margin: 0 auto;
          box-sizing: border-box;
        }

        .samen-page {
          padding: 6px 8px;
          margin-bottom: 18px;
          border-bottom: 1px dashed #94a3b8;
          break-after: page;
          page-break-after: always;
        }

        .samen-page:last-child {
          break-after: auto;
          page-break-after: auto;
          border-bottom: none;
        }

        .samen-top-banner {
          display: grid;
          grid-template-columns: 1fr 1.6fr 1fr;
          align-items: center;
          gap: 12px;
          margin-bottom: 8px;
        }

        .samen-stats-grid {
          display: grid;
          grid-template-columns: auto auto;
          column-gap: 18px;
          row-gap: 1px;
          font-size: 13.5px;
          line-height: 1.4;
          font-weight: 500;
          justify-self: end;
          text-align: left;
        }

        .samen-title-block {
          text-align: center;
          line-height: 1.32;
        }

        .samen-title-main {
          font-family: "Kalpurush", "Noto Serif Bengali", serif;
          font-size: 22px;
          font-weight: 700;
          color: #000;
        }

        .samen-title-sub {
          font-family: "Kalpurush", "Noto Serif Bengali", serif;
          font-size: 19px;
          font-weight: 700;
          color: #000;
        }

        .samen-title-jamat {
          font-family: "Kalpurush", "Noto Serif Bengali", serif;
          font-size: 18.5px;
          font-weight: 700;
          color: #000;
          margin-top: 2px;
        }

        .samen-table {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
          border: 1.2px solid #000000;
        }

        .samen-table thead {
          display: table-header-group;
        }

        .samen-table tr {
          break-inside: avoid;
          page-break-inside: avoid;
        }

        .samen-table th,
        .samen-table td {
          border: 1px solid #000000;
          padding: 2px 4px;
          font-size: 12.5px;
          line-height: 1.28;
          color: #000000;
          vertical-align: middle;
          overflow-wrap: anywhere;
        }

        .samen-table th {
          font-weight: 700;
          text-align: center;
          background: #ffffff;
        }

        .samen-table tr.head-row {
          height: 34mm;
        }

        .samen-table th.subject-th {
          padding: 2px 0;
        }

        .samen-table .vtext {
          display: inline-block;
          writing-mode: vertical-rl;
          transform: rotate(180deg);
          white-space: nowrap;
          font-size: 12px;
          line-height: 1.1;
        }

        .samen-table tr.data-row {
          height: 10.5mm;
        }

        .samen-table td.col-serial {
          text-align: center;
          font-weight: 500;
        }

        .samen-table td.col-name {
          text-align: center;
          font-weight: 500;
        }

        .samen-table td.col-mark,
        .samen-table td.col-total,
        .samen-table td.col-avg,
        .samen-table td.col-div,
        .samen-table td.col-pos {
          text-align: center;
        }

        .fail-underline {
          display: inline-block;
          border-bottom: 1.6px solid #000000;
          padding: 0 2px;
          line-height: 1.1;
          font-weight: 700;
        }

        .samen-table td.hl {
          background: #00ff00 !important;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
          font-weight: 700;
        }

        .samen-signature-row {
          display: flex;
          justify-content: flex-end;
          margin-top: 40px;
          padding-right: 12px;
          break-inside: avoid;
          page-break-inside: avoid;
        }

        .samen-signature-box {
          min-width: 180px;
          text-align: center;
          font-size: 13px;
          font-weight: 500;
          color: #000;
        }

        @media print {
          @page {
            size: A4 landscape;
            margin: 8mm 10mm 8mm 10mm;
          }

          .no-print {
            display: none !important;
          }

          html,
          body {
            width: 100%;
            height: auto;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #000000 !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }

          .samen-print-wrapper {
            padding: 0;
            max-width: none;
          }

          .samen-page {
            padding: 0;
            margin: 0;
            border-bottom: none;
          }

          .samen-table {
            border: 1.2px solid #000000;
          }

          .samen-table th,
          .samen-table td {
            border: 1px solid #000000;
          }
        }
      `}</style>

      {pages.map((pageRows, pIdx) => {
        const start = offset;
        offset += pageRows.length;
        const isFirst = pIdx === 0;
        const isLast = pIdx === pages.length - 1;

        return (
          <div className="samen-page" key={pIdx}>
            {isFirst && (
              <div className="samen-top-banner">
                <div />

                <div className="samen-title-block">
                  <div className="samen-title-main">{toBn(examTitle)}</div>
                  <div className="samen-title-sub">{toBn(madrasaName)}</div>
                  <div className="samen-title-jamat">{toBn(className)}</div>
                </div>

                <div className="samen-stats-grid">
                  <div>মোট পরীক্ষার্থী: {toBn(stats.total)}</div>
                  <div>মুমতায: {toBn(stats.mumtaz)}</div>

                  <div>১ম বিভাগ: {toBn(stats.first)}</div>
                  <div>২য় বিভাগ: {toBn(stats.second)}</div>

                  <div>৩য় বিভাগ: {toBn(stats.third)}</div>
                  <div>ফেল: {toBn(stats.fail)}</div>

                  <div>অনুপস্থিত: {toBn(stats.absent)}</div>
                  <div>স্থগিত: {toBn(stats.held)}</div>

                  <div style={{ gridColumn: "1 / -1" }}>পাসের হার: {stats.passRate}</div>
                </div>
              </div>
            )}

            <table className="samen-table">
              {renderColgroup()}
              {renderHead()}
              <tbody>
                {pageRows.map((r, i) => renderRow(r, start + i))}
              </tbody>
            </table>

            {isLast && (
              <div className="samen-signature-row">
                <div className="samen-signature-box">{signatureLabel}</div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function ResultSearch({ compact = false }) {
  const router = useRouter();
  const [exams, setExams] = useState([]);
  const [classes, setClasses] = useState([]);
  const [settings, setSettings] = useState({});
  const [loaded, setLoaded] = useState(false);

  const [session, setSession] = useState("");
  const [examId, setExamId] = useState("");
  const [classId, setClassId] = useState("");
  const [roll, setRoll] = useState("");

  const [singleResult, setSingleResult] = useState(null);
  const [classBundle, setClassBundle] = useState(null);
  const [viewMode, setViewMode] = useState("sheet"); // "sheet" | "table" | "sheets"

  const { busy, run, view } = useAction(DENIED);

  const sessions = useMemo(() => {
    const set = new Set();
    exams.forEach((ex) => {
      if (ex.session !== undefined && ex.session !== null && String(ex.session).trim() !== "") {
        set.add(String(ex.session));
      }
    });
    return [...set].sort((a, b) => String(b).localeCompare(String(a)));
  }, [exams]);

  const examOptions = useMemo(() => {
    if (!session) return [];
    return exams.filter((ex) => String(ex.session) === String(session));
  }, [exams, session]);

  const selectedExam = useMemo(
    () => exams.find((e) => e.id === examId),
    [exams, examId]
  );

  const classOptions = useMemo(() => {
    if (!selectedExam) return [];
    const pub = selectedExam.publishedClasses || [];
    return classes.filter((c) => pub.includes(c.id));
  }, [classes, selectedExam]);

  async function fetchSingleResult(eId, cId, r) {
    if (!eId || !cId || !/^\d+$/.test(r)) {
      throw new Error("শিক্ষাবর্ষ, পরীক্ষা, জামাত ও রোল নম্বর দিন।");
    }
    const snap = await getDoc(doc(db, "results", resultId(eId, cId, r)));
    if (!snap.exists()) {
      throw new Error(
        "এই রোলের ফলাফল পাওয়া যায়নি। শিক্ষাবর্ষ, পরীক্ষা, জামাত ও রোল আবার মিলিয়ে দেখুন।"
      );
    }
    setClassBundle(null);
    setSingleResult(snap.data());
  }

  async function fetchAllClassResults(eId, cId) {
    if (!eId || !cId) {
      throw new Error("শিক্ষাবর্ষ, পরীক্ষা ও জামাত সিলেক্ট করুন।");
    }
    const exObj = exams.find((e) => e.id === eId);
    const clsObj = classes.find((c) => c.id === cId);
    if (!exObj || !clsObj) {
      throw new Error("নির্বাচিত পরীক্ষা বা জামাত পাওয়া যায়নি।");
    }

    const data = await loadClassResults(exObj, clsObj, settings);
    if (data?.noStudents || data?.excluded) {
      throw new Error("এই জামাতের কোনো ফলাফল পাওয়া যায়নি।");
    }

    const rows = Array.isArray(data?.rows) ? data.rows : [];
    if (!rows.length) {
      throw new Error("এই জামাতের কোনো ফলাফল প্রকাশিত হয়নি।");
    }

    const sortedRows = [...rows].sort((a, b) => {
      const ra = Number(String(a.roll ?? "").replace(/\D/g, "")) || 999999;
      const rb = Number(String(b.roll ?? "").replace(/\D/g, "")) || 999999;
      if (ra !== rb) return ra - rb;
      return String(a.name || "").localeCompare(String(b.name || ""), "bn");
    });

    setSingleResult(null);
    setViewMode("sheet");
    setClassBundle({
      exam: exObj,
      cls: { ...clsObj, subjects: data?.subjects || clsObj.subjects || [] },
      rows: sortedRows,
      stats: buildClassStats(sortedRows),
    });
  }

  useEffect(() => {
    run(async () => {
      const [e, c, st] = await Promise.all([
        getExams(),
        getClasses(),
        getSettings().catch(() => ({})),
      ]);
      const published = (e || []).filter((x) => x.publishedClasses?.length);
      setExams(published);
      setClasses(c || []);
      setSettings(st || {});

      const uniqueSessions = [
        ...new Set(
          published
            .map((x) => x.session)
            .filter((s) => s !== undefined && s !== null && String(s).trim() !== "")
            .map(String)
        ),
      ].sort((a, b) => String(b).localeCompare(String(a)));

      let initialSession = uniqueSessions.length === 1 ? uniqueSessions[0] : "";
      let initialExam = "";
      let initialClass = "";
      let initialRoll = "";

      if (!compact) {
        const params = new URLSearchParams(window.location.search);
        const qe = params.get("exam") || "";
        const qc = params.get("class") || "";
        const qr = toEn(params.get("roll") || "");

        const matchedExam = published.find((x) => x.id === qe);
        if (matchedExam) {
          initialSession = String(matchedExam.session || initialSession);
          initialExam = matchedExam.id;
          if (qc && (matchedExam.publishedClasses || []).includes(qc)) {
            initialClass = qc;
          }
          initialRoll = qr;
        }
      } else if (uniqueSessions.length === 1) {
        const sExams = published.filter((x) => String(x.session) === initialSession);
        if (sExams.length === 1) {
          initialExam = sExams[0].id;
        }
      }

      setSession(initialSession);
      setExamId(initialExam);
      setClassId(initialClass);
      setRoll(initialRoll);
      setLoaded(true);

      if (!compact && initialExam && initialClass) {
        if (initialRoll && /^\d+$/.test(initialRoll)) {
          await fetchSingleResult(initialExam, initialClass, initialRoll);
        } else {
          await fetchAllClassResults(initialExam, initialClass);
        }
      }
    });
  }, []);

  useEffect(() => {
    if (!classId && classOptions.length === 1) {
      setClassId(classOptions[0].id);
    }
  }, [examId, classOptions]);

  const clearResults = () => {
    setSingleResult(null);
    setClassBundle(null);
  };

  const handleSessionChange = (val) => {
    setSession(val);
    const matching = exams.filter((ex) => String(ex.session) === String(val));
    setExamId(matching.length === 1 ? matching[0].id : "");
    setClassId("");
    clearResults();
  };

  const handleExamChange = (val) => {
    setExamId(val);
    setClassId("");
    clearResults();
  };

  function submit(event) {
    event.preventDefault();
    const cleanRoll = toEn(roll || "").trim();

    if (!session) {
      return run(async () => {
        throw new Error("আগে শিক্ষাবর্ষ সিলেক্ট করুন।");
      });
    }
    if (!examId) {
      return run(async () => {
        throw new Error("পরীক্ষা সিলেক্ট করুন।");
      });
    }
    if (!classId) {
      return run(async () => {
        throw new Error("জামাত সিলেক্ট করুন।");
      });
    }
    if (cleanRoll && !/^\d+$/.test(cleanRoll)) {
      return run(async () => {
        throw new Error(
          "রোল নম্বর শুধুমাত্র সংখ্যায় লিখুন অথবা সবার ফলাফল একসাথে দেখতে ফাঁকা রাখুন।"
        );
      });
    }

    if (compact) {
      const qs = new URLSearchParams({
        exam: examId,
        class: classId,
      });
      if (cleanRoll) qs.set("roll", cleanRoll);
      return router.push(`/result?${qs.toString()}`);
    }

    clearResults();
    run(async () => {
      if (cleanRoll) {
        await fetchSingleResult(examId, classId, cleanRoll);
        window.history.replaceState(
          null,
          "",
          `?exam=${encodeURIComponent(examId)}&class=${encodeURIComponent(classId)}&roll=${encodeURIComponent(cleanRoll)}`
        );
      } else {
        await fetchAllClassResults(examId, classId);
        window.history.replaceState(
          null,
          "",
          `?exam=${encodeURIComponent(examId)}&class=${encodeURIComponent(classId)}`
        );
      }
    });
  }

  const renderFormFields = (isCompact) => (
    <>
      <Select
        label="১. শিক্ষাবর্ষ"
        value={session}
        onChange={handleSessionChange}
        options={sessions.map((yr) => ({
          value: yr,
          label: toBn(yr),
        }))}
      />
      <Select
        label="২. পরীক্ষা"
        value={examId}
        onChange={handleExamChange}
        options={examOptions.map((e) => ({
          value: e.id,
          label: e.session ? `${e.name} (${toBn(e.session)})` : e.name,
        }))}
      />
      <Select
        label="৩. জামাত"
        value={classId}
        onChange={(v) => {
          setClassId(v);
          clearResults();
        }}
        options={classOptions.map((c) => ({
          value: c.id,
          label: c.name,
        }))}
      />
      <label>
        ৪. রোল নম্বর (খালি রাখলে সবার ফলাফল)
        <input
          className={isCompact ? "" : "small"}
          inputMode="numeric"
          placeholder="খালি রাখলে সবার ফলাফল আসবে"
          value={roll}
          onChange={(e) => {
            setRoll(e.target.value);
            clearResults();
          }}
        />
      </label>
    </>
  );

  if (compact) {
    return (
      <div className="rs-home-card">
        <style jsx>{`
          .rs-home-card {
            background: #ffffff;
            border: 1px solid rgba(15, 23, 42, 0.08);
            border-radius: 16px;
            padding: 20px 22px;
            box-shadow: 0 8px 24px rgba(15, 23, 42, 0.05);
          }
          .rs-home-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            margin-bottom: 14px;
            padding-bottom: 10px;
            border-bottom: 1px solid rgba(15, 23, 42, 0.06);
          }
          .rs-home-badge {
            display: inline-block;
            font-size: 11.5px;
            font-weight: 600;
            color: var(--accent, #0f766e);
            background: rgba(15, 118, 110, 0.09);
            padding: 3px 10px;
            border-radius: 999px;
          }
          .rs-home-title {
            margin: 4px 0 0;
            font-size: 18px;
            font-weight: 700;
            color: #0f172a;
          }
          .rs-home-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
            gap: 12px;
            align-items: end;
          }
          .rs-home-grid :global(label) {
            display: flex;
            flex-direction: column;
            gap: 5px;
            font-size: 13px;
            font-weight: 600;
            color: #334155;
            margin: 0;
          }
          .rs-home-grid :global(select),
          .rs-home-grid :global(input) {
            width: 100%;
            height: 42px;
            padding: 0 12px;
            border-radius: 10px;
            border: 1px solid #cbd5e1;
            background: #f8fafc;
            font-size: 14px;
            color: #0f172a;
            transition: border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
          }
          .rs-home-grid :global(select:focus),
          .rs-home-grid :global(input:focus) {
            outline: none;
            background: #ffffff;
            border-color: var(--accent, #0f766e);
            box-shadow: 0 0 0 3px rgba(15, 118, 110, 0.12);
          }
          .rs-submit-btn {
            height: 42px;
            width: 100%;
            border: none;
            border-radius: 10px;
            background: var(--accent, #0f766e);
            color: #ffffff;
            font-size: 14px;
            font-weight: 600;
            cursor: pointer;
            padding: 0 18px;
            transition: opacity 0.15s ease, transform 0.15s ease;
          }
          .rs-submit-btn:hover:not(:disabled) {
            opacity: 0.92;
            transform: translateY(-1px);
          }
          .rs-submit-btn:disabled {
            opacity: 0.6;
            cursor: not-allowed;
          }
          .rs-feedback {
            margin-top: 10px;
          }
        `}</style>

        <div className="rs-home-header">
          <div>
            <span className="rs-home-badge">অনলাইন ফলাফল</span>
            <h3 className="rs-home-title">পরীক্ষার ফলাফল খুঁজুন</h3>
          </div>
        </div>

        <form className="rs-home-grid" onSubmit={submit}>
          {renderFormFields(true)}
          <button type="submit" className="rs-submit-btn" disabled={busy}>
            {busy ? "অপেক্ষা করুন…" : "ফলাফল দেখুন"}
          </button>
        </form>

        {(view || (loaded && !exams.length)) && (
          <div className="rs-feedback">
            {view}
            {loaded && !exams.length && (
              <p className="msg" style={{ margin: 0 }}>
                এখনো কোনো পরীক্ষার ফলাফল প্রকাশ করা হয়নি।
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <form
        className="card row no-print"
        onSubmit={submit}
        style={{ flexWrap: "wrap", gap: "12px", alignItems: "end" }}
      >
        {renderFormFields(false)}
        <button disabled={busy}>{busy ? "অপেক্ষা করুন…" : "ফলাফল দেখুন"}</button>
      </form>

      {view}

      {loaded && !exams.length && (
        <p className="msg no-print">এখনো কোনো পরীক্ষার ফলাফল প্রকাশ করা হয়নি।</p>
      )}

      {singleResult && (
        <>
          <Marksheet r={singleResult} />
          <p className="no-print" style={{ marginTop: "12px" }}>
            <button type="button" onClick={() => window.print()}>
              প্রিন্ট / PDF
            </button>
          </p>
        </>
      )}

      {classBundle && (
        <>
          <div
            className="no-print"
            style={{
              margin: "16px 0",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "10px",
            }}
          >
            <div>
              <strong>
                {classBundle.cls.name} — {classBundle.exam.name} ({toBn(classBundle.exam.session)})
              </strong>
              <div className="muted" style={{ fontSize: "13px" }}>
                মোট: {toBn(classBundle.stats.total)} জন | পাস: {toBn(classBundle.stats.passed)} জন | পাসের হার: {classBundle.stats.passRate}
              </div>
            </div>
            <div className="row" style={{ gap: "8px" }}>
              <button
                type="button"
                className={viewMode === "sheet" ? "" : "secondary"}
                onClick={() => setViewMode("sheet")}
              >
                ফলাফল শিট (প্রিন্ট ফরম্যাট)
              </button>
              <button
                type="button"
                className={viewMode === "table" ? "" : "secondary"}
                onClick={() => setViewMode("table")}
              >
                সবার তালিকা
              </button>
              <button
                type="button"
                className={viewMode === "sheets" ? "" : "secondary"}
                onClick={() => setViewMode("sheets")}
              >
                সব মার্কশিট
              </button>
              <button type="button" onClick={() => window.print()}>
                প্রিন্ট / PDF
              </button>
            </div>
          </div>

          {viewMode === "sheet" && (
            <TabulationPrintSheet
              madrasaName={settings?.madrasaName || ""}
              examTitle={`${classBundle.exam.name} ${toBn(classBundle.exam.session)} হিজরী`}
              className={classBundle.cls.name}
              subjects={classBundle.cls.subjects || []}
              rows={classBundle.rows}
            />
          )}

          {viewMode === "table" && (
            <div className="card scroll">
              <table>
                <thead>
                  <tr>
                    <th>রোল</th>
                    <th>নাম</th>
                    <th>মোট</th>
                    <th>গড়</th>
                    <th>বিভাগ</th>
                    <th>স্থান</th>
                  </tr>
                </thead>
                <tbody>
                  {classBundle.rows.map((r, idx) => {
                    const absent = isAbsentRow(r);
                    const totalVal =
                      !absent && r.total !== undefined && r.total !== null
                        ? formatNum(r.total, 0)
                        : "—";
                    const avgVal = absent
                      ? "—"
                      : r.average !== undefined && r.average !== null
                      ? formatNum(r.average, 2)
                      : r.avg !== undefined && r.avg !== null
                      ? formatNum(r.avg, 2)
                      : "—";
                    const divVal = absent ? "অনু." : r.division || r.grade || "—";
                    const posVal =
                      absent || r.isHeld || r.rankEligible === false
                        ? "—"
                        : r.position || r.rank
                        ? toBn(r.position || r.rank)
                        : "—";

                    return (
                      <tr key={r.studentId || r.id || idx}>
                        <td>{r.roll !== undefined && r.roll !== "" ? toBn(r.roll) : toBn(idx + 1)}</td>
                        <td>{r.name || ""}</td>
                        <td>{totalVal}</td>
                        <td>{avgVal}</td>
                        <td>{divVal}</td>
                        <td>{posVal}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {viewMode === "sheets" &&
            classBundle.rows.map((r, idx) => (
              <div key={r.studentId || r.id || idx} style={{ breakAfter: "page", marginBottom: "24px" }}>
                <Marksheet
                  r={{
                    ...r,
                    madrasaName: settings?.madrasaName || r.madrasaName,
                    examName: classBundle.exam.name,
                    session: classBundle.exam.session,
                    className: classBundle.cls.name,
                  }}
                />
              </div>
            ))}
        </>
      )}
    </>
  );
}