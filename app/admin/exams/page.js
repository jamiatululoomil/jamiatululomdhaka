"use client";
import { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  updateDoc,
  where,
  writeBatch,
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
import { Marksheet } from "@/components/sheets";

const FIRST_PAGE_ROWS = 10;
const OTHER_PAGE_ROWS = 15;

// প্রতি বছর নির্দিষ্ট ৩টি পরীক্ষা
const FIXED_EXAMS = [
  { key: "1st", name: "১ম সাময়িক পরীক্ষা", order: 1 },
  { key: "2nd", name: "২য় সাময়িক পরীক্ষা", order: 2 },
  { key: "final", name: "বার্ষিক পরীক্ষা", order: 3 },
];

function resolveExamKey(exam) {
  if (exam?.examKey) return exam.examKey;
  const n = String(exam?.name || "");
  if (n.includes("১ম")) return "1st";
  if (n.includes("২য়")) return "2nd";
  if (n.includes("বার্ষিক")) return "final";
  return "";
}

// শুধু নির্দিষ্ট পরীক্ষার (১ম / ২য় / বার্ষিক) জন্য বৈধ মাস্টার কিতাব
function getMasterSubjectsForExam(exam, cls) {
  const key = resolveExamKey(exam);
  const allMaster = cls?.subjects || [];
  if (!key) return allMaster.map((s) => ({ ...s }));

  return allMaster
    .filter((s) => !Array.isArray(s.examKeys) || s.examKeys.includes(key))
    .map(({ id, name, full, pass }) => ({ id, name, full, pass }));
}

function getSubjectsForExam(exam, cls) {
  const allowedMaster = getMasterSubjectsForExam(exam, cls);
  const allowedIds = new Set(allowedMaster.map((s) => s.id));
  const allowedNames = new Set(allowedMaster.map((s) => s.name));

  const custom = exam?.examSubjects?.[cls.id];
  if (Array.isArray(custom) && custom.length > 0) {
    return custom.filter(
      (s) => allowedIds.has(s.id) || allowedNames.has(s.name)
    );
  }

  return allowedMaster;
}

// নির্দিষ্ট পরীক্ষার জন্য সক্রিয় (বাদ না দেওয়া) জামাতগুলো রিটার্ন করবে
function getActiveClassesForExam(exam, classes) {
  const excluded = new Set(exam?.excludedClasses || []);
  return (classes || []).filter((c) => !excluded.has(c.id));
}

function isAbsentScore(v) {
  return v === ABSENT || v === "A" || v === "অ";
}

function isAbsentRow(r) {
  if (r?.isAbsent) return true;
  const lines = Array.isArray(r.lines) ? r.lines : [];
  return lines.length > 0 && lines.every((l) => isAbsentScore(l.score));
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
    const allAbsent = lines.length > 0 && lines.every((l) => isAbsentScore(l.score));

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

function formatNum(val, decimals = 2) {
  if (val === null || val === undefined || val === "" || Number.isNaN(Number(val))) {
    return "";
  }
  const n = Number(val);
  if (Number.isInteger(n)) return toBn(n);
  return toBn(n.toFixed(decimals));
}

function buildSummary(rows = []) {
  const stats = {
    total: rows.length,
    mumtaz: 0,
    first: 0,
    second: 0,
    third: 0,
    fail: 0,
    absent: 0,
    held: 0,
    passed: 0,
    attended: 0,
    passRateNum: 0,
    passRate: "০.০০%",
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

  stats.passed = stats.mumtaz + stats.first + stats.second + stats.third;
  stats.attended = Math.max(0, stats.total - stats.absent - stats.held);
  if (stats.attended > 0) {
    const rate = (stats.passed / stats.attended) * 100;
    stats.passRateNum = rate;
    stats.passRate = `${toBn(rate.toFixed(2))}%`;
  }

  return stats;
}

// প্রথম পেজে ১০টি, বাকি প্রতি পেজে ১৫টি সারি
function paginateRows(rows) {
  if (!rows.length) return [[]];
  const pages = [rows.slice(0, FIRST_PAGE_ROWS)];
  for (let i = FIRST_PAGE_ROWS; i < rows.length; i += OTHER_PAGE_ROWS) {
    pages.push(rows.slice(i, i + OTHER_PAGE_ROWS));
  }
  return pages;
}

function TabulationPrintSheet({
  madrasaName,
  examTitle,
  className,
  subjects = [],
  rows = [],
  signatureLabel = "নাজেমে ইমতিহানের স্বাক্ষর",
}) {
  const stats = buildSummary(rows);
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

const EXAM_ORDER = ["১ম সাময়িক পরীক্ষা", "২য় সাময়িক পরীক্ষা", "বার্ষিক পরীক্ষা"];

const COLUMNS = [
  ["total", "মোট"],
  ["attended", "অংশগ্রহণ"],
  ["mumtaz", "মুমতায"],
  ["first", "১ম বিভাগ"],
  ["second", "২য় বিভাগ"],
  ["third", "৩য় বিভাগ"],
  ["passed", "মোট পাস"],
  ["fail", "ফেল"],
  ["absent", "অনুপস্থিত"],
  ["held", "স্থগিত"],
];

function examRank(ex) {
  const i = EXAM_ORDER.indexOf(ex.name);
  return i === -1 ? 99 : i;
}

function StatCells({ stats }) {
  return (
    <>
      {COLUMNS.map(([key]) => (
        <td key={key}>{toBn(stats[key])}</td>
      ))}
      <td>
        <strong>{stats.attended > 0 ? stats.passRate : "—"}</strong>
      </td>
    </>
  );
}

function StatHeads() {
  return (
    <>
      {COLUMNS.map(([key, label]) => (
        <th key={key}>{label}</th>
      ))}
      <th>পাসের হার</th>
    </>
  );
}

function GlanceReport({
  exams,
  classes,
  sessions,
  buildSummary,
  getSubjectsForExam,
}) {
  const [mode, setMode] = useState("exam");
  const [year, setYear] = useState("");
  const [examId, setExamId] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [report, setReport] = useState(null);
  const { busy, run, view } = useAction();

  const selectedYear = year || sessions[0]?.name || "";
  const selectedExamId = examId || exams[0]?.id || "";

  const load = () => {
    run(async () => {
      setReport(null);

      const targets =
        mode === "year"
          ? exams
              .filter((x) => x.session === selectedYear)
              .sort((a, b) => examRank(a) - examRank(b))
          : exams.filter((x) => x.id === selectedExamId);

      if (!targets.length) throw new Error("কোনো পরীক্ষা পাওয়া যায়নি।");

      const settings = await getSettings();
      const warnings = [];

      const sections = await Promise.all(
        targets.map(async (ex) => {
          const activeClasses = getActiveClassesForExam(ex, classes).filter((c) =>
            classFilter === "all" ? true : c.id === classFilter
          );

          const results = await Promise.all(
            activeClasses.map(async (cls) => {
              const examSubjects = getSubjectsForExam(ex, cls);
              if (!examSubjects.length) {
                return null;
              }

              const data = await loadClassResults(
                ex,
                { ...cls, subjects: examSubjects },
                settings
              );

              if (data?.noStudents || data?.excluded) {
                return null;
              }

              const rows = data?.rows || [];
              if (!rows.length) return null;

              if (Array.isArray(data?.missingBySubject)) {
                for (const m of data.missingBySubject) {
                  warnings.push(
                    `${ex.name} — ${cls.name} জামাতের "${m.subjectName}" কিতাবের ${toBn(
                      m.count
                    )} জন ছাত্রের নম্বর দেওয়া বাকি আছে।`
                  );
                }
              }

              return {
                id: cls.id,
                name: cls.name,
                rows,
                stats: buildSummary(rows),
                missing: data?.missing?.length || 0,
                status: ex.publishedClasses?.includes(cls.id)
                  ? "প্রকাশিত"
                  : ex.lockedClasses?.includes(cls.id)
                  ? "লক"
                  : "খোলা",
              };
            })
          );

          const filled = results.filter(Boolean);
          return {
            id: ex.id,
            name: ex.name,
            session: ex.session,
            classes: filled,
            stats: buildSummary(filled.flatMap((r) => r.rows)),
            missing: filled.reduce((sum, r) => sum + r.missing, 0),
          };
        })
      );

      const selectedClassObj = classes.find((c) => c.id === classFilter);
      const classSuffix =
        classFilter !== "all" && selectedClassObj
          ? ` (${selectedClassObj.name})`
          : "";

      setReport({
        mode,
        madrasaName: settings.madrasaName,
        title:
          mode === "year"
            ? `শিক্ষাবর্ষ ${toBn(selectedYear)} হিজরী — এক নজরে ফলাফল${classSuffix}`
            : `${targets[0].name} ${toBn(targets[0].session)} হিজরী — এক নজরে ফলাফল${classSuffix}`,
        sections: sections.filter((s) => s.classes.length > 0),
        warnings,
      });
    });
  };

  return (
    <>
      <style>{`
        .glance-sheet {
          font-family: "Kalpurush", "Hind Siliguri", "Noto Serif Bengali", serif;
          background: #fff;
          color: #000;
          padding: 8px;
        }
        .glance-sheet .glance-title {
          text-align: center;
          font-size: 20px;
          font-weight: 700;
          margin-bottom: 12px;
        }
        .glance-sheet h3 {
          margin: 14px 0 6px;
          font-size: 16px;
          break-after: avoid;
        }
        .glance-sheet table {
          width: 100%;
          border-collapse: collapse;
        }
        .glance-sheet th,
        .glance-sheet td {
          border: 1px solid #000;
          padding: 4px 5px;
          font-size: 12.5px;
          text-align: center;
          color: #000;
        }
        .glance-sheet tr {
          break-inside: avoid;
        }
        .glance-sheet .total-row td {
          font-weight: 700;
          background: #e2e8f0;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .glance-sign {
          margin-top: 40px;
          text-align: right;
          font-size: 13px;
          break-inside: avoid;
        }
        @media print {
          @page { size: A4 landscape; margin: 8mm 10mm; }
          .no-print { display: none !important; }
          .glance-sheet { padding: 0; }
          .glance-scroll { overflow: visible !important; }
        }
      `}</style>

      <div className="card no-print">
        <h2 style={{ marginTop: 0 }}>এক নজরে ফলাফল</h2>
        <div className="row">
          <label>
            কী দেখবেন
            <select
              value={mode}
              disabled={busy}
              onChange={(e) => {
                setMode(e.target.value);
                setReport(null);
              }}
            >
              <option value="exam">একটি পরীক্ষা</option>
              <option value="year">একটি শিক্ষাবর্ষ</option>
            </select>
          </label>

          {mode === "year" ? (
            <label>
              শিক্ষাবর্ষ
              <select
                value={selectedYear}
                disabled={busy}
                onChange={(e) => {
                  setYear(e.target.value);
                  setReport(null);
                }}
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.name}>
                    {toBn(s.name)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              পরীক্ষা
              <select
                value={selectedExamId}
                disabled={busy}
                onChange={(e) => {
                  setExamId(e.target.value);
                  setReport(null);
                }}
              >
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name} ({toBn(ex.session)})
                  </option>
                ))}
              </select>
            </label>
          )}

          <label>
            জামাত
            <select
              value={classFilter}
              disabled={busy}
              onChange={(e) => {
                setClassFilter(e.target.value);
                setReport(null);
              }}
            >
              <option value="all">সক্রিয় সব জামাত</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <button type="button" disabled={busy} onClick={load}>
            {busy ? "লোড হচ্ছে..." : "দেখুন"}
          </button>
          {report && report.sections.length > 0 && (
            <button type="button" className="secondary" onClick={() => window.print()}>
              প্রিন্ট / PDF
            </button>
          )}
        </div>
      </div>

      {view}

      {report && report.warnings?.length > 0 && (
        <div
          className="no-print"
          style={{
            backgroundColor: "#fffbeb",
            border: "1px solid #f59e0b",
            color: "#92400e",
            padding: "10px 14px",
            borderRadius: "8px",
            marginBottom: "12px",
            fontSize: "14px",
          }}
        >
          <strong>সতর্কবার্তা (নম্বর এন্ট্রি বাকি):</strong>
          <ul style={{ margin: "6px 0 0 18px", padding: 0 }}>
            {report.warnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {report && (
        <div className="glance-sheet">
          <div className="glance-title">
            <div>{report.madrasaName}</div>
            <div>{report.title}</div>
          </div>

          {report.sections.length === 0 ? (
            <p style={{ textAlign: "center" }}>প্রদর্শনের মতো প্রস্তুতকৃত ফলাফল পাওয়া যায়নি।</p>
          ) : (
            <>
              {report.mode === "year" && report.sections.length > 1 && (
                <>
                  <h3>পরীক্ষাভিত্তিক সারাংশ</h3>
                  <div className="scroll glance-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>পরীক্ষা</th>
                          <StatHeads />
                        </tr>
                      </thead>
                      <tbody>
                        {report.sections.map((sec) => (
                          <tr key={sec.id}>
                            <td>{sec.name}</td>
                            <StatCells stats={sec.stats} />
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {report.sections.map((sec) => (
                <div key={sec.id}>
                  <h3>
                    {sec.name} — জামাতভিত্তিক
                    {sec.missing > 0 && ` (অসম্পূর্ণ: ${toBn(sec.missing)}টি নম্বর বাকি)`}
                  </h3>
                  <div className="scroll glance-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>জামাত</th>
                          <StatHeads />
                          <th>নম্বর বাকি</th>
                          <th>অবস্থা</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sec.classes.map((c) => (
                          <tr key={c.id}>
                            <td>{c.name}</td>
                            <StatCells stats={c.stats} />
                            <td>{toBn(c.missing)}</td>
                            <td>{c.status}</td>
                          </tr>
                        ))}
                        {sec.classes.length > 1 && (
                          <tr className="total-row">
                            <td>সর্বমোট</td>
                            <StatCells stats={sec.stats} />
                            <td>{toBn(sec.missing)}</td>
                            <td />
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}

              <div className="glance-sign">নাজেমে ইমতিহানের স্বাক্ষর</div>
            </>
          )}
        </div>
      )}
    </>
  );
}

export default function Exams() {
  const [sessionDocs, setSessionDocs] = useState([]);
  const [exams, setExams] = useState([]);
  const [classes, setClasses] = useState([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [expandedYear, setExpandedYear] = useState("");

  const [openTabIds, setOpenTabIds] = useState([]);
  const [activeExamId, setActiveExamId] = useState("");

  const [attendanceMap, setAttendanceMap] = useState({});

  const [preview, setPreview] = useState(null);
  const [allSheets, setAllSheets] = useState(false);
  const [editingCls, setEditingCls] = useState(null);
  const [draftSubjects, setDraftSubjects] = useState([]);

  // তুলনা (Comparison) পেজ/প্যানেল স্টেট
  const [showCompare, setShowCompare] = useState(false);
  const [compareMode, setCompareMode] = useState("exam");
  const [compareClassId, setCompareClassId] = useState("all");
  const [selectedExamIds, setSelectedExamIds] = useState([]);
  const [selectedSessions, setSelectedSessions] = useState([]);
  const [compareResults, setCompareResults] = useState([]);

  const [showGlance, setShowGlance] = useState(false);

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

    const sorted = [...list].sort((a, b) => {
      const idxA = FIXED_EXAMS.findIndex((f) => a.examKey === f.key || a.name === f.name);
      const idxB = FIXED_EXAMS.findIndex((f) => b.examKey === f.key || b.name === f.name);
      const orderA = idxA === -1 ? 99 : idxA;
      const orderB = idxB === -1 ? 99 : idxB;
      return orderA - orderB;
    });

    if (!q) return sorted;
    const yearMatches = toBn(yr).toLowerCase().includes(q) || yr.toLowerCase().includes(q);
    if (yearMatches) return sorted;
    return sorted.filter((ex) => (ex.name || "").toLowerCase().includes(q));
  };

  const ensureThreeFixedExams = (yr) => {
    run(async () => {
      const existing = exams.filter((ex) => ex.session === yr);
      const missing = FIXED_EXAMS.filter(
        (f) => !existing.some((ex) => ex.examKey === f.key || ex.name === f.name)
      );

      if (missing.length === 0) {
        throw new Error("এই শিক্ষাবর্ষে ইতিমধ্যে ৩টি পরীক্ষা যুক্ত আছে।");
      }

      for (const item of missing) {
        const examSubjects = {};
        for (const c of classes) {
          examSubjects[c.id] = getMasterSubjectsForExam({ examKey: item.key }, c);
        }

        await addDoc(collection(db, "exams"), {
          name: item.name,
          examKey: item.key,
          order: item.order,
          session: yr,
          lockedClasses: [],
          publishedClasses: [],
          excludedClasses: [],
          examSubjects,
        });
      }

      setExpandedYear(yr);
      await loadAll();
    }, "৩টি নির্ধারিত পরীক্ষা সেটআপ সম্পন্ন হয়েছে।");
  };

  const openExamTab = (id) => {
    setShowCompare(false);
    setShowGlance(false);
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

  const toggleExcludeClass = (cls) => {
    if (!currentExam) return;
    const isExcluded = currentExam.excludedClasses?.includes(cls.id);
    const isPublished = currentExam.publishedClasses?.includes(cls.id);

    if (!isExcluded && isPublished) {
      alert("প্রকাশিত ফলাফলযুক্ত জামাত বাদ দেওয়ার আগে প্রকাশ বাতিল করুন।");
      return;
    }

    const msg = isExcluded
      ? `"${cls.name}" জামাতটি পুনরায় "${currentExam.name}" পরীক্ষায় যুক্ত করবেন?`
      : `"${cls.name}" জামাতটি "${currentExam.name}" পরীক্ষা থেকে বাদ রাখবেন?`;

    if (!confirm(msg)) return;

    run(
      async () => {
        await updateDoc(doc(db, "exams", currentExam.id), {
          excludedClasses: isExcluded
            ? arrayRemove(cls.id)
            : arrayUnion(cls.id),
        });
        if (preview?.cls?.id === cls.id) {
          setPreview(null);
        }
        await loadAll();
      },
      isExcluded
        ? `${cls.name} জামাতটি পরীক্ষায় যুক্ত করা হয়েছে।`
        : `${cls.name} জামাতটি এই পরীক্ষা থেকে বাদ দেওয়া হয়েছে।`
    );
  };

  const resetExamData = (targetExam) => {
    if (!targetExam) return;
    if (targetExam.publishedClasses?.length > 0) {
      alert(
        "এই পরীক্ষায় প্রকাশিত ফলাফল আছে। রিসেট করার আগে সংশ্লিষ্ট জামাতের প্রকাশ বাতিল করুন।"
      );
      return;
    }

    const ok = confirm(
      `সতর্কতা: "${targetExam.name} (${toBn(
        targetExam.session
      )})" পরীক্ষার সব নম্বর, ফলাফল ও লক স্ট্যাটাস রিসেট হয়ে মুছে যাবে (পরীক্ষাটি তালিকায় থাকবে)। আপনি কি নিশ্চিত?`
    );
    if (!ok) return;

    run(async () => {
      const collectionsToClean = ["marks", "results", "scores"];
      for (const colName of collectionsToClean) {
        try {
          const snap = await getDocs(
            query(collection(db, colName), where("examId", "==", targetExam.id))
          );
          if (!snap.empty) {
            const batch = writeBatch(db);
            snap.forEach((d) => batch.delete(d.ref));
            await batch.commit();
          }
        } catch {
          // কালেকশন না থাকলে বা ইনডেক্স না থাকলে ইগনোর করবে
        }
      }

      const resetSubjects = {};
      for (const c of classes) {
        resetSubjects[c.id] = getMasterSubjectsForExam(targetExam, c);
      }

      await updateDoc(doc(db, "exams", targetExam.id), {
        lockedClasses: [],
        publishedClasses: [],
        excludedClasses: [],
        examSubjects: resetSubjects,
      });

      setAttendanceMap((prev) => {
        const copy = { ...prev };
        delete copy[targetExam.id];
        return copy;
      });
      setPreview(null);
      setEditingCls(null);
      await loadAll();
    }, "পরীক্ষার সব ডেটা সফলভাবে রিসেট করা হয়েছে।");
  };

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
      if (data?.noStudents) {
        throw new Error("এই শিক্ষাবর্ষে এই জামাতে কোনো ছাত্র নেই।");
      }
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
    if (
      !confirm(
        `"${cls.name}" জামাতের কিতাব (${currentExam.name}-এর জন্য নির্বাচিত মাস্টার তালিকা থেকে) সিঙ্ক করবেন?`
      )
    )
      return;
    run(async () => {
      const masterForThisExam = getMasterSubjectsForExam(currentExam, cls);
      const nextMap = {
        ...(currentExam.examSubjects || {}),
        [cls.id]: masterForThisExam,
      };
      await updateDoc(doc(db, "exams", currentExam.id), { examSubjects: nextMap });
      if (editingCls?.id === cls.id) {
        setDraftSubjects(masterForThisExam);
      }
      await loadAll();
    }, "মাস্টার কিতাব থেকে সিঙ্ক হয়েছে।");
  };

  const runComparison = () => {
    run(async () => {
      const settings = await getSettings();

      if (compareMode === "exam") {
        if (selectedExamIds.length < 2) {
          throw new Error("তুলনা করার জন্য কমপক্ষে ২টি পরীক্ষা নির্বাচন করুন।");
        }

        const results = [];
        for (const exId of selectedExamIds) {
          const ex = exams.find((x) => x.id === exId);
          if (!ex) continue;

          const activeClasses = getActiveClassesForExam(ex, classes);
          const targetClasses =
            compareClassId === "all"
              ? activeClasses
              : activeClasses.filter((c) => c.id === compareClassId);

          let allRows = [];
          for (const cls of targetClasses) {
            const subjs = getSubjectsForExam(ex, cls);
            if (!subjs.length) continue;
            const clsWithSubjects = { ...cls, subjects: subjs };
            const data = await loadClassResults(ex, clsWithSubjects, settings);
            if (Array.isArray(data?.rows)) {
              allRows = allRows.concat(data.rows);
            }
          }

          results.push({
            id: ex.id,
            title: `${ex.name} (${toBn(ex.session)})`,
            subtitle: `${toBn(ex.publishedClasses?.length || 0)}/${toBn(
              activeClasses.length
            )} জামাত প্রকাশিত`,
            stats: buildSummary(allRows),
          });
        }
        setCompareResults(results);
      } else {
        if (selectedSessions.length < 2) {
          throw new Error("তুলনা করার জন্য কমপক্ষে ২টি শিক্ষাবর্ষ নির্বাচন করুন।");
        }

        const results = [];
        for (const yr of selectedSessions) {
          const yrExams = exams.filter((x) => x.session === yr);
          let allRows = [];

          for (const ex of yrExams) {
            const activeClasses = getActiveClassesForExam(ex, classes);
            const targetClasses =
              compareClassId === "all"
                ? activeClasses
                : activeClasses.filter((c) => c.id === compareClassId);

            for (const cls of targetClasses) {
              const subjs = getSubjectsForExam(ex, cls);
              if (!subjs.length) continue;
              const clsWithSubjects = { ...cls, subjects: subjs };
              const data = await loadClassResults(ex, clsWithSubjects, settings);
              if (Array.isArray(data?.rows)) {
                allRows = allRows.concat(data.rows);
              }
            }
          }

          results.push({
            id: yr,
            title: `শিক্ষাবর্ষ ${toBn(yr)}`,
            subtitle: `মোট পরীক্ষা: ${toBn(yrExams.length)}টি`,
            stats: buildSummary(allRows),
          });
        }
        setCompareResults(results);
      }
    });
  };

  const toggleExamSelection = (id) => {
    setSelectedExamIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSessionSelection = (yr) => {
    setSelectedSessions((prev) =>
      prev.includes(yr) ? prev.filter((x) => x !== yr) : [...prev, yr]
    );
  };

  return (
    <>
      <div
        className="no-print"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "10px",
          marginBottom: "12px",
        }}
      >
        <h1 style={{ margin: 0 }}>শিক্ষাবর্ষ ও পরীক্ষা</h1>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            className={showGlance ? "" : "secondary"}
            onClick={() => {
              setShowGlance((prev) => !prev);
              setShowCompare(false);
              setPreview(null);
              setEditingCls(null);
            }}
          >
            {showGlance ? "পরীক্ষা তালিকায় ফিরুন" : "এক নজরে ফলাফল / প্রিন্ট"}
          </button>
          <button
            type="button"
            className={showCompare ? "" : "secondary"}
            onClick={() => {
              setShowCompare((prev) => !prev);
              setShowGlance(false);
              setPreview(null);
              setEditingCls(null);
            }}
          >
            {showCompare ? "পরীক্ষা তালিকায় ফিরুন" : "তুলনা (পরীক্ষা ও শিক্ষাবর্ষ)"}
          </button>
        </div>
      </div>

      {/* তুলনা প্যানেল (পরীক্ষা বনাম পরীক্ষা এবং শিক্ষাবর্ষ বনাম শিক্ষাবর্ষ) */}
      {showCompare && (
        <>
          <style>{`
            .compare-sheet {
              font-family: "Kalpurush", "Hind Siliguri", "Noto Serif Bengali", serif;
              background: #ffffff;
              color: #000000;
              padding: 12px;
              margin-top: 14px;
              border: 1px solid #cbd5e1;
              border-radius: 8px;
            }
            .compare-sheet .compare-title {
              text-align: center;
              font-size: 20px;
              font-weight: 700;
              margin-bottom: 4px;
              color: #000000;
            }
            .compare-sheet .compare-sub {
              text-align: center;
              font-size: 14px;
              margin-bottom: 12px;
              color: #000000;
            }
            .compare-sheet table {
              width: 100%;
              border-collapse: collapse;
            }
            .compare-sheet th,
            .compare-sheet td {
              border: 1px solid #000000;
              padding: 5px 6px;
              font-size: 13px;
              text-align: center;
              color: #000000;
            }
            .compare-sheet tr {
              break-inside: avoid;
              page-break-inside: avoid;
            }
            .compare-sheet .highlight-row td {
              font-weight: 700;
              background: #e2e8f0;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .compare-sign {
              margin-top: 36px;
              text-align: right;
              font-size: 13px;
              color: #000000;
              break-inside: avoid;
              page-break-inside: avoid;
            }
            @media print {
              @page {
                size: A4 landscape;
                margin: 8mm 10mm;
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
              .compare-sheet {
                border: none !important;
                padding: 0 !important;
                margin: 0 !important;
                background: #ffffff !important;
                color: #000000 !important;
              }
              .compare-scroll {
                overflow: visible !important;
              }
            }
          `}</style>

          <div className="card no-print" style={{ border: "2px solid #0f766e" }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "10px",
                marginBottom: "14px",
              }}
            >
              <h2 style={{ margin: 0 }}>ফলাফল তুলনা কেন্দ্র</h2>
              <div className="row" style={{ gap: "8px" }}>
                <button
                  type="button"
                  className={compareMode === "exam" ? "" : "secondary"}
                  onClick={() => {
                    setCompareMode("exam");
                    setCompareResults([]);
                  }}
                >
                  পরীক্ষার তুলনা (১ম / ২য় / বার্ষিক)
                </button>
                <button
                  type="button"
                  className={compareMode === "session" ? "" : "secondary"}
                  onClick={() => {
                    setCompareMode("session");
                    setCompareResults([]);
                  }}
                >
                  শিক্ষাবর্ষের তুলনা (এক বর্ষ বনাম আরেক বর্ষ)
                </button>
              </div>
            </div>

            <div className="row" style={{ marginBottom: "12px" }}>
              <label>
                জামাত নির্বাচন করুন
                <select
                  value={compareClassId}
                  onChange={(e) => {
                    setCompareClassId(e.target.value);
                    setCompareResults([]);
                  }}
                >
                  <option value="all">সব জামাত (সমন্বিত)</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {compareMode === "exam" ? (
              <div style={{ marginBottom: "12px" }}>
                <div style={{ fontWeight: 600, marginBottom: "6px" }}>
                  যে পরীক্ষাগুলোর মধ্যে তুলনা করতে চান সেগুলো টিক দিন (কমপক্ষে ২টি):
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  {exams.map((ex) => {
                    const checked = selectedExamIds.includes(ex.id);
                    return (
                      <label
                        key={ex.id}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          padding: "6px 10px",
                          border: checked ? "1.5px solid #0f766e" : "1px solid #cbd5e1",
                          borderRadius: "6px",
                          backgroundColor: checked ? "#f0fdfa" : "#fff",
                          cursor: "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleExamSelection(ex.id)}
                        />
                        <span>
                          {ex.name} ({toBn(ex.session)})
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div style={{ marginBottom: "12px" }}>
                <div style={{ fontWeight: 600, marginBottom: "6px" }}>
                  যে শিক্ষাবর্ষগুলোর মধ্যে তুলনা করতে চান সেগুলো টিক দিন (কমপক্ষে ২টি):
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  {sessionDocs.map((s) => {
                    const checked = selectedSessions.includes(s.name);
                    return (
                      <label
                        key={s.id}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          padding: "6px 10px",
                          border: checked ? "1.5px solid #0f766e" : "1px solid #cbd5e1",
                          borderRadius: "6px",
                          backgroundColor: checked ? "#f0fdfa" : "#fff",
                          cursor: "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSessionSelection(s.name)}
                        />
                        <span>শিক্ষাবর্ষ: {toBn(s.name)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="row" style={{ gap: "8px" }}>
              <button type="button" disabled={busy} onClick={runComparison}>
                {busy ? "হিসাব হচ্ছে..." : "তুলনা দেখুন"}
              </button>
              {compareResults.length > 0 && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => window.print()}
                >
                  প্রিন্ট / PDF
                </button>
              )}
            </div>
          </div>

          {compareResults.length > 0 && (
            <div className="compare-sheet">
              <div className="compare-title">ফলাফল তুলনামূলক প্রতিবেদন</div>
              <div className="compare-sub">
                {compareMode === "exam"
                  ? "পরীক্ষাভিত্তিক তুলনা"
                  : "শিক্ষাবর্ষভিত্তিক তুলনা"}{" "}
                —{" "}
                {compareClassId === "all"
                  ? "সকল সক্রিয় জামাত (সমন্বিত)"
                  : classes.find((c) => c.id === compareClassId)?.name || ""}
              </div>

              <div className="scroll compare-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>বিবরণ</th>
                      {compareResults.map((item) => (
                        <th key={item.id}>
                          <div>{item.title}</div>
                          <small style={{ fontWeight: 400 }}>{item.subtitle}</small>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>
                        <strong>মোট পরীক্ষার্থী</strong>
                      </td>
                      {compareResults.map((item) => (
                        <td key={item.id}>{toBn(item.stats.total)} জন</td>
                      ))}
                    </tr>
                    <tr>
                      <td>অংশগ্রহণকারী</td>
                      {compareResults.map((item) => (
                        <td key={item.id}>{toBn(item.stats.attended)} জন</td>
                      ))}
                    </tr>
                    <tr>
                      <td>মুমতায</td>
                      {compareResults.map((item) => (
                        <td key={item.id}>{toBn(item.stats.mumtaz)} জন</td>
                      ))}
                    </tr>
                    <tr>
                      <td>১ম বিভাগ (জায়্যিদ জিদ্দান)</td>
                      {compareResults.map((item) => (
                        <td key={item.id}>{toBn(item.stats.first)} জন</td>
                      ))}
                    </tr>
                    <tr>
                      <td>২য় বিভাগ (জায়্যিদ)</td>
                      {compareResults.map((item) => (
                        <td key={item.id}>{toBn(item.stats.second)} জন</td>
                      ))}
                    </tr>
                    <tr>
                      <td>৩য় বিভাগ (মাকবুল)</td>
                      {compareResults.map((item) => (
                        <td key={item.id}>{toBn(item.stats.third)} জন</td>
                      ))}
                    </tr>
                    <tr>
                      <td>উত্তীর্ণ (মোট পাস)</td>
                      {compareResults.map((item) => (
                        <td key={item.id}>
                          <strong>{toBn(item.stats.passed)} জন</strong>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td>ফেল (রাসিব)</td>
                      {compareResults.map((item) => (
                        <td key={item.id}>{toBn(item.stats.fail)} জন</td>
                      ))}
                    </tr>
                    <tr>
                      <td>অনুপস্থিত</td>
                      {compareResults.map((item) => (
                        <td key={item.id}>{toBn(item.stats.absent)} জন</td>
                      ))}
                    </tr>
                    <tr className="highlight-row">
                      <td>
                        <strong>পাসের হার</strong>
                      </td>
                      {compareResults.map((item) => (
                        <td key={item.id}>
                          <strong>{item.stats.passRate}</strong>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="compare-sign">নাজেমে ইমতিহানের স্বাক্ষর</div>
            </div>
          )}
        </>
      )}

      {/* এক নজরে ফলাফল */}
      {showGlance && (
        <GlanceReport
          exams={exams}
          classes={classes}
          sessions={sessionDocs}
          buildSummary={buildSummary}
          getSubjectsForExam={getSubjectsForExam}
        />
      )}

      {/* মূল শিক্ষাবর্ষ ও পরীক্ষার তালিকা */}
      {!showCompare && !showGlance && (
        <>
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

            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {filteredSessions.length === 0 && (
                <p className="muted">কোনো শিক্ষাবর্ষ পাওয়া যায়নি।</p>
              )}

              {filteredSessions.map((sessObj) => {
                const yr = sessObj.name;
                const yrExams = getExamsForYear(yr);
                const isExpanded = expandedYear === yr || Boolean(searchQuery.trim());

                const totalPossibleSlots = yrExams.reduce(
                  (acc, ex) => acc + getActiveClassesForExam(ex, classes).length,
                  0
                );
                const publishedSlots = yrExams.reduce(
                  (acc, ex) => acc + (ex.publishedClasses?.length || 0),
                  0
                );
                const lockedSlots = yrExams.reduce(
                  (acc, ex) => acc + (ex.lockedClasses?.length || 0),
                  0
                );
                const hasAllThree = yrExams.length >= 3;

                return (
                  <div
                    key={sessObj.id}
                    style={{
                      border: "1px solid #cbd5e1",
                      borderRadius: "8px",
                      padding: "12px",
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
                        onClick={() =>
                          setExpandedYear(isExpanded && expandedYear === yr ? "" : yr)
                        }
                        style={{
                          cursor: "pointer",
                          flex: 1,
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: "16px" }}>
                          {isExpanded ? "▾" : "▸"} শিক্ষাবর্ষ: {toBn(yr)}
                        </div>

                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: "8px",
                            marginTop: "6px",
                            fontSize: "13px",
                          }}
                        >
                          <span
                            style={{
                              padding: "2px 8px",
                              borderRadius: "4px",
                              backgroundColor: "#f1f5f9",
                              border: "1px solid #cbd5e1",
                            }}
                          >
                            পরীক্ষা: <strong>{toBn(yrExams.length)} / ৩টি</strong>
                          </span>
                          <span
                            style={{
                              padding: "2px 8px",
                              borderRadius: "4px",
                              backgroundColor: "#ecfdf5",
                              border: "1px solid #a7f3d0",
                              color: "#065f46",
                            }}
                          >
                            প্রকাশিত জামাত:{" "}
                            <strong>
                              {toBn(publishedSlots)} / {toBn(totalPossibleSlots)}
                            </strong>
                          </span>
                          <span
                            style={{
                              padding: "2px 8px",
                              borderRadius: "4px",
                              backgroundColor: "#fffbeb",
                              border: "1px solid #fde68a",
                              color: "#92400e",
                            }}
                          >
                            চলমান/লক: <strong>{toBn(lockedSlots)}</strong>
                          </span>
                        </div>
                      </div>

                      {!hasAllThree && (
                        <button
                          type="button"
                          className="secondary"
                          disabled={busy}
                          onClick={() => ensureThreeFixedExams(yr)}
                        >
                          ৩টি পরীক্ষা সেটআপ করুন
                        </button>
                      )}
                    </div>

                    {isExpanded && (
                      <div
                        style={{
                          marginTop: "12px",
                          paddingTop: "10px",
                          borderTop: "1px solid #e2e8f0",
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                          gap: "10px",
                        }}
                      >
                        {yrExams.length === 0 && (
                          <span className="muted">
                            এই শিক্ষাবর্ষে এখনো ৩টি পরীক্ষা সেটআপ করা হয়নি।
                          </span>
                        )}
                        {yrExams.map((ex) => {
                          const isOpen = openTabIds.includes(ex.id);
                          const isCurrent = activeExamId === ex.id;
                          const pubCount = ex.publishedClasses?.length || 0;
                          const activeClsCount = getActiveClassesForExam(ex, classes).length;

                          return (
                            <div
                              key={ex.id}
                              onClick={() => openExamTab(ex.id)}
                              style={{
                                padding: "10px 12px",
                                borderRadius: "6px",
                                cursor: "pointer",
                                border: isCurrent
                                  ? "2px solid #0f766e"
                                  : "1px solid #cbd5e1",
                                backgroundColor: isCurrent ? "#f0fdfa" : "#f8fafc",
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  fontWeight: 700,
                                }}
                              >
                                <span>{ex.name}</span>
                                {isOpen && (
                                  <small style={{ color: "#0f766e" }}>(খোলা)</small>
                                )}
                              </div>
                              <div
                                style={{
                                  fontSize: "12.5px",
                                  color: "#475569",
                                  marginTop: "4px",
                                }}
                              >
                                প্রকাশিত: {toBn(pubCount)} / {toBn(activeClsCount)} জামাত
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
          </div>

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
                  onClick={() => resetExamData(currentExam)}
                >
                  পরীক্ষার ডেটা রিসেট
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
                      const excluded = currentExam.excludedClasses?.includes(c.id);
                      const published = currentExam.publishedClasses?.includes(c.id);
                      const locked = currentExam.lockedClasses?.includes(c.id);
                      const activeSubjects = getSubjectsForExam(currentExam, c);
                      const att = attendanceMap[currentExam.id]?.[c.id];

                      return (
                        <tr
                          key={c.id}
                          style={{
                            opacity: excluded ? 0.6 : 1,
                            backgroundColor: excluded ? "#f8fafc" : undefined,
                          }}
                        >
                          <td>
                            <span style={{ textDecoration: excluded ? "line-through" : "none" }}>
                              {c.name}
                            </span>
                            {excluded && (
                              <div style={{ fontSize: "11.5px", color: "#dc2626" }}>
                                (এই পরীক্ষায় বাদ)
                              </div>
                            )}
                          </td>
                          <td>{excluded ? "—" : `${toBn(activeSubjects.length)}টি`}</td>
                          <td>
                            {excluded ? (
                              <span className="muted">বাদ রাখা হয়েছে</span>
                            ) : att ? (
                              <div>
                                <div>
                                  <strong>অংশগ্রহণ: {toBn(att.participated)}</strong> /{" "}
                                  {toBn(att.totalStudents)} জন
                                </div>
                                <small className="muted">
                                  অসুস্থ/অনুপস্থিত: {toBn(att.sickOrAbsent)} | চলে গেছে:{" "}
                                  {toBn(att.leftCount)}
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
                          <td>
                            {excluded
                              ? "বাদ"
                              : published
                              ? "প্রকাশিত"
                              : locked
                              ? "লক (প্রকাশ অসম্পূর্ণ)"
                              : "খোলা"}
                          </td>
                          <td className="row">
                            {!excluded && (
                              <>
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
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => changePublish(c, true)}
                                  >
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
                              </>
                            )}
                            <button
                              type="button"
                              className="secondary"
                              disabled={busy || published}
                              onClick={() => toggleExcludeClass(c)}
                              title={
                                excluded
                                  ? "এই জামাতটি পুনরায় পরীক্ষায় যুক্ত করুন"
                                  : "এই পরীক্ষার জন্য জামাতটি বাদ রাখুন"
                              }
                            >
                              {excluded ? "ফিরিয়ে আনুন" : "জামাত বাদ"}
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

          {editingCls && currentExam && (
            <div className="card no-print">
              <h3>
                {currentExam.name} ({toBn(currentExam.session)}) — {editingCls.name} এর কিতাব
              </h3>
              {draftSubjects.map((s, i) => (
                <div className="row" key={s.id}>
                  <label>
                    কিতাব
                    <input
                      value={s.name}
                      onChange={(e) => editDraft(i, "name", e.target.value)}
                    />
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
                    onClick={() =>
                      setDraftSubjects(draftSubjects.filter((_, j) => j !== i))
                    }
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
                <button type="button" disabled={busy} onClick={saveExamSubjects}>
                  সংরক্ষণ
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setEditingCls(null)}
                >
                  বাতিল
                </button>
              </p>
            </div>
          )}
        </>
      )}

      {view}

      {preview && currentExam && !showCompare && !showGlance && (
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
            <TabulationPrintSheet
              madrasaName={preview.settings.madrasaName}
              examTitle={`${currentExam.name} ${toBn(currentExam.session)} হিজরী`}
              className={preview.cls.name}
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