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

function getSubjectsForExam(exam, cls) {
  const custom = exam?.examSubjects?.[cls.id];
  return Array.isArray(custom) && custom.length > 0 ? custom : cls.subjects || [];
}

function isAbsentScore(v) {
  return v === ABSENT || v === "A" || v === "অ";
}

function isAbsentRow(r) {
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
    passRate: "০.০০%",
  };

  for (const r of rows) {
    if (isAbsentRow(r)) {
      stats.absent += 1;
      continue;
    }

    const rawDiv = String(r.division || r.grade || r.statusText || "").trim();
    const norm = rawDiv.toLowerCase();

    if (norm.includes("মুমতায") || norm.includes("মুমতাজ") || norm.includes("mumtaz")) {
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
    } else if (norm.includes("স্থগিত") || norm.includes("held")) {
      stats.held += 1;
    }
  }

  const passed = stats.mumtaz + stats.first + stats.second + stats.third;
  const attended = Math.max(0, stats.total - stats.absent - stats.held);
  if (attended > 0) {
    const rate = ((passed / attended) * 100).toFixed(2);
    stats.passRate = `${toBn(rate)}%`;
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
    const serial = r.serial ?? r.roll ?? globalIndex + 1;
    const lines = Array.isArray(r.lines) ? r.lines : [];

    const pos = Number(r.position || r.rank || 0);
    const hl = !absent && pos >= 1 && pos <= 3 ? "hl" : "";

    const marks = subjectList.map((subj, sIdx) => {
      if (absent) return "";
      const matched =
        lines.find((l) => l.subjectId === subj.id) ||
        lines.find((l) => l.name === subj.name) ||
        lines[sIdx];

      const val = matched?.score ?? r.scores?.[subj.id] ?? r.scores?.[subj.name] ?? "";
      if (isAbsentScore(val)) return "অ";
      return formatNum(val, 0);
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
    const posVal = absent ? "" : r.position || r.rank || "";

    return (
      <tr key={r.studentId || r.id || globalIndex} className="data-row">
        <td className={`col-serial ${hl}`}>{toBn(serial)}</td>
        <td className={`col-name ${hl}`}>{r.name || ""}</td>
        {marks.map((m, mIdx) => (
          <td key={mIdx} className="col-mark">
            {m}
          </td>
        ))}
        <td className={`col-total ${hl}`}>{totalVal}</td>
        <td className={`col-avg ${hl}`}>{avgVal}</td>
        <td className={`col-div ${hl}`}>{divVal}</td>
        <td className={`col-pos ${hl}`}>{posVal ? toBn(posVal) : ""}</td>
      </tr>
    );
  };

  const renderSummaryRow = () => {
    const totalMarks = rows.reduce((sum, r) => {
      if (isAbsentRow(r)) return sum;
      const t = Number(r.total ?? 0);
      return sum + (Number.isNaN(t) ? 0 : t);
    }, 0);
    const avgOfTotals = rows.length ? (totalMarks / rows.length).toFixed(2) : "0.00";

    return (
      <tr className="summary-row">
        <td colSpan={2 + subjectList.length} style={{ textAlign: "right", fontWeight: 700 }}>
          সামারি (মোট {toBn(rows.length)} জন)
        </td>
        <td style={{ fontWeight: 700, textAlign: "center" }}>{formatNum(totalMarks, 0)}</td>
        <td style={{ fontWeight: 700, textAlign: "center" }}>{toBn(avgOfTotals)}</td>
        <td colSpan={2} />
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
          justify-self: start;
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

        .samen-table td.hl {
          background: #00ff00 !important;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
          font-weight: 700;
        }

        .samen-table tr.summary-row td {
          border-top: 1.5px solid #000;
          background: #f8fafc;
          font-size: 12.5px;
          padding: 4px 6px;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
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

                <div className="samen-title-block">
                  <div className="samen-title-main">{toBn(examTitle)}</div>
                  <div className="samen-title-sub">{toBn(madrasaName)}</div>
                  <div className="samen-title-jamat">{toBn(className)}</div>
                </div>

                <div />
              </div>
            )}

            <table className="samen-table">
              {renderColgroup()}
              {renderHead()}
              <tbody>
                {pageRows.map((r, i) => renderRow(r, start + i))}
                {isLast && renderSummaryRow()}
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

export default function Exams() {
  const [sessionDocs, setSessionDocs] = useState([]);
  const [exams, setExams] = useState([]);
  const [classes, setClasses] = useState([]);

  const [newYear, setNewYear] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedYear, setExpandedYear] = useState("");

  const [addingForYear, setAddingForYear] = useState("");
  const [inlineExamName, setInlineExamName] = useState("");

  const [openTabIds, setOpenTabIds] = useState([]);
  const [activeExamId, setActiveExamId] = useState("");

  const [attendanceMap, setAttendanceMap] = useState({});

  const [preview, setPreview] = useState(null);
  const [allSheets, setAllSheets] = useState(false);
  const [editingCls, setEditingCls] = useState(null);
  const [draftSubjects, setDraftSubjects] = useState([]);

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
    if (!q) return list;
    const yearMatches = toBn(yr).toLowerCase().includes(q) || yr.toLowerCase().includes(q);
    if (yearMatches) return list;
    return list.filter((ex) => (ex.name || "").toLowerCase().includes(q));
  };

  const createSession = (e) => {
    e.preventDefault();
    run(async () => {
      const year = toEn(newYear).replace(/\//g, "-").trim();
      if (!year) throw new Error("শিক্ষাবর্ষ লিখুন (যেমন: ১৪৪৭-৪৮)।");

      const exists = sessionDocs.some((s) => s.name === year);
      if (!exists) {
        await addDoc(collection(db, "sessions"), {
          name: year,
          createdAt: Date.now(),
        });
      }

      setNewYear("");
      setExpandedYear(year);
      await loadAll();
    }, "শিক্ষাবর্ষ তৈরি হয়েছে।");
  };

  const deleteSession = (sessObj) => {
    const yrExams = exams.filter((ex) => ex.session === sessObj.name);
    if (yrExams.length > 0) {
      alert(
        `"${toBn(sessObj.name)}" শিক্ষাবর্ষে ${toBn(yrExams.length)}টি পরীক্ষা আছে। আগে সেগুলো ডিলিট করুন।`
      );
      return;
    }
    if (!confirm(`"${toBn(sessObj.name)}" শিক্ষাবর্ষটি ডিলিট করবেন?`)) return;

    run(async () => {
      if (sessObj.fromDb && !sessObj.id.startsWith("virtual-")) {
        await deleteDoc(doc(db, "sessions", sessObj.id));
      }
      if (expandedYear === sessObj.name) setExpandedYear("");
      if (addingForYear === sessObj.name) {
        setAddingForYear("");
        setInlineExamName("");
      }
      await loadAll();
    }, "শিক্ষাবর্ষ ডিলিট হয়েছে।");
  };

  const addInlineExam = (e, yr) => {
    e.preventDefault();
    run(async () => {
      const titleName = inlineExamName.trim();
      if (!titleName) throw new Error("পরীক্ষার নাম লিখুন।");

      const examSubjects = {};
      for (const c of classes) {
        examSubjects[c.id] = (c.subjects || []).map((s) => ({ ...s }));
      }

      const created = await addDoc(collection(db, "exams"), {
        name: titleName,
        session: yr,
        lockedClasses: [],
        publishedClasses: [],
        examSubjects,
      });

      setInlineExamName("");
      setAddingForYear("");
      setExpandedYear(yr);
      await loadAll();
      openExamTab(created.id);
    }, "পরীক্ষা যুক্ত হয়েছে।");
  };

  const openExamTab = (id) => {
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

  const deleteExamItem = (targetExam) => {
    if (!targetExam) return;
    if (targetExam.publishedClasses?.length > 0) {
      alert("এই পরীক্ষায় প্রকাশিত ফলাফল আছে। আগে জামাতের প্রকাশ বাতিল করুন, তারপর পরীক্ষা ডিলিট করুন।");
      return;
    }
    if (!confirm(`"${targetExam.name} (${toBn(targetExam.session)})" পরীক্ষাটি স্থায়ীভাবে ডিলিট করবেন?`)) {
      return;
    }

    run(async () => {
      await deleteDoc(doc(db, "exams", targetExam.id));
      setOpenTabIds((prev) => prev.filter((x) => x !== targetExam.id));
      if (activeExamId === targetExam.id) {
        setActiveExamId("");
        setPreview(null);
        setEditingCls(null);
      }
      await loadAll();
    }, "পরীক্ষা ডিলিট হয়েছে।");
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
    if (!confirm(`"${cls.name}" জামাতের কিতাব মাস্টার তালিকা থেকে সিঙ্ক করবেন?`)) return;
    run(async () => {
      const nextMap = {
        ...(currentExam.examSubjects || {}),
        [cls.id]: (cls.subjects || []).map((s) => ({ ...s })),
      };
      await updateDoc(doc(db, "exams", currentExam.id), { examSubjects: nextMap });
      if (editingCls?.id === cls.id) {
        setDraftSubjects((cls.subjects || []).map((s) => ({ ...s })));
      }
      await loadAll();
    }, "মাস্টার কিতাব থেকে সিঙ্ক হয়েছে।");
  };

  return (
    <>
      <h1 className="no-print">শিক্ষাবর্ষ ও পরীক্ষা</h1>

      <form className="card row no-print" onSubmit={createSession}>
        <label>
          নতুন শিক্ষাবর্ষ
          <input
            value={newYear}
            onChange={(e) => setNewYear(e.target.value)}
            placeholder="যেমন: ১৪৪৭-৪৮"
          />
        </label>
        <button type="submit" disabled={busy}>
          বর্ষ যোগ করুন
        </button>
      </form>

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

        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {filteredSessions.length === 0 && (
            <p className="muted">কোনো শিক্ষাবর্ষ পাওয়া যায়নি।</p>
          )}

          {filteredSessions.map((sessObj) => {
            const yr = sessObj.name;
            const yrExams = getExamsForYear(yr);
            const isExpanded = expandedYear === yr || Boolean(searchQuery.trim());
            const isAddingHere = addingForYear === yr;

            return (
              <div
                key={sessObj.id}
                style={{
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  padding: "10px 12px",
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
                    onClick={() => setExpandedYear(isExpanded && expandedYear === yr ? "" : yr)}
                    style={{
                      cursor: "pointer",
                      fontWeight: 700,
                      flex: 1,
                    }}
                  >
                    {isExpanded ? "▾" : "▸"} শিক্ষাবর্ষ: {toBn(yr)} ({toBn(yrExams.length)}টি পরীক্ষা)
                  </div>

                  <div className="row" style={{ gap: "6px" }}>
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy}
                      onClick={() => {
                        setExpandedYear(yr);
                        setAddingForYear(isAddingHere ? "" : yr);
                        setInlineExamName("");
                      }}
                    >
                      + পরীক্ষা
                    </button>
                    <button
                      type="button"
                      className="danger"
                      disabled={busy}
                      onClick={() => deleteSession(sessObj)}
                    >
                      বর্ষ ডিলিট
                    </button>
                  </div>
                </div>

                {isAddingHere && (
                  <form
                    onSubmit={(e) => addInlineExam(e, yr)}
                    className="row"
                    style={{
                      marginTop: "10px",
                      paddingTop: "10px",
                      borderTop: "1px dashed #cbd5e1",
                    }}
                  >
                    <input
                      value={inlineExamName}
                      onChange={(e) => setInlineExamName(e.target.value)}
                      placeholder={`${toBn(yr)} বর্ষের পরীক্ষার নাম`}
                      autoFocus
                    />
                    <button type="submit" disabled={busy}>
                      যোগ করুন
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        setAddingForYear("");
                        setInlineExamName("");
                      }}
                    >
                      বাতিল
                    </button>
                  </form>
                )}

                {isExpanded && (
                  <div
                    style={{
                      marginTop: "10px",
                      paddingTop: "8px",
                      borderTop: "1px solid #e2e8f0",
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "8px",
                    }}
                  >
                    {yrExams.length === 0 && (
                      <span className="muted">এই শিক্ষাবর্ষে এখনো কোনো পরীক্ষা নেই।</span>
                    )}
                    {yrExams.map((ex) => {
                      const isOpen = openTabIds.includes(ex.id);
                      const isCurrent = activeExamId === ex.id;
                      return (
                        <button
                          key={ex.id}
                          type="button"
                          className={isCurrent ? "" : "secondary"}
                          onClick={() => openExamTab(ex.id)}
                        >
                          {ex.name} {isOpen ? "(খোলা)" : ""}
                        </button>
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
              onClick={() => deleteExamItem(currentExam)}
            >
              পরীক্ষা ডিলিট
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
                  const published = currentExam.publishedClasses?.includes(c.id);
                  const locked = currentExam.lockedClasses?.includes(c.id);
                  const activeSubjects = getSubjectsForExam(currentExam, c);
                  const att = attendanceMap[currentExam.id]?.[c.id];

                  return (
                    <tr key={c.id}>
                      <td>{c.name}</td>
                      <td>{toBn(activeSubjects.length)}টি</td>
                      <td>
                        {att ? (
                          <div>
                            <div>
                              <strong>অংশগ্রহণ: {toBn(att.participated)}</strong> / {toBn(att.totalStudents)} জন
                            </div>
                            <small className="muted">
                              অসুস্থ/অনুপস্থিত: {toBn(att.sickOrAbsent)} | চলে গেছে: {toBn(att.leftCount)}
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
                      <td>{published ? "প্রকাশিত" : locked ? "লক (প্রকাশ অসম্পূর্ণ)" : "খোলা"}</td>
                      <td className="row">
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
                          <button type="button" disabled={busy} onClick={() => changePublish(c, true)}>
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
                <input value={s.name} onChange={(e) => editDraft(i, "name", e.target.value)} />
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
                onClick={() => setDraftSubjects(draftSubjects.filter((_, j) => j !== i))}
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
                  { id: Math.random().toString(36).slice(2, 10), name: "", full: 100, pass: 35 },
                ])
              }
            >
              + কিতাব
            </button>
            <button type="button" disabled={busy} onClick={saveExamSubjects}>
              সংরক্ষণ
            </button>
            <button type="button" className="secondary" onClick={() => setEditingCls(null)}>
              বাতিল
            </button>
          </p>
        </div>
      )}

      {view}

      {preview && currentExam && (
        <>
          <div className="row no-print">
            <button type="button" onClick={() => window.print()}>
              প্রিন্ট / PDF
            </button>
            <button type="button" className="secondary" onClick={() => setAllSheets(!allSheets)}>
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
