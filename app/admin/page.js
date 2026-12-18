"use client";
import { useEffect, useMemo, useState } from "react";
import { PageHead } from "@/components/site";
import ResultSearch from "@/components/result-search";
import {
  getClasses,
  getExams,
  getSettings,
  loadClassResults,
} from "@/lib/data";
import { ABSENT, toBn } from "@/lib/result.mjs";
import { useAction } from "@/components/ui";

const EXAM_ORDER = ["১ম সাময়িক পরীক্ষা", "২য় সাময়িক পরীক্ষা", "বার্ষিক পরীক্ষা"];

const GLANCE_COLUMNS = [
  ["total", "ছাত্র সংখ্যা", false],
  ["mumtaz", "মুমতায", true],
  ["first", "১ম বিভাগ", true],
  ["second", "২য় বিভাগ", true],
  ["third", "৩য় বিভাগ", true],
  ["fail", "ফেল", true],
  ["absentOrHeld", "অনু / স্থগিত", true],
];

function examRank(ex) {
  const i = EXAM_ORDER.indexOf(ex.name);
  return i === -1 ? 99 : i;
}

function toBnPad2(num) {
  const n = Number(num || 0);
  const str = n < 10 ? `0${n}` : `${n}`;
  return toBn(str);
}

function isAbsentScore(v) {
  return v === ABSENT || v === "A" || v === "অ";
}

function isAbsentRow(r) {
  if (r?.isAbsent) return true;
  const lines = Array.isArray(r.lines) ? r.lines : [];
  return lines.length > 0 && lines.every((l) => isAbsentScore(l.score));
}

function resolveExamKey(exam) {
  if (exam?.examKey) return exam.examKey;
  const n = String(exam?.name || "");
  if (n.includes("১ম")) return "1st";
  if (n.includes("২য়")) return "2nd";
  if (n.includes("বার্ষিক")) return "final";
  return "";
}

function getSubjectsForExam(exam, cls) {
  const key = resolveExamKey(exam);
  const allMaster = cls?.subjects || [];
  const allowedMaster = !key
    ? allMaster.map((s) => ({ ...s }))
    : allMaster
        .filter((s) => !Array.isArray(s.examKeys) || s.examKeys.includes(key))
        .map(({ id, name, full, pass }) => ({ id, name, full, pass }));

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

// শুধুমাত্র প্রকাশিত ও বাদ না দেওয়া জামাতগুলো রিটার্ন করবে
function getPublishedClassesForExam(exam, classes) {
  const excluded = new Set(exam?.excludedClasses || []);
  const published = new Set(exam?.publishedClasses || []);
  return (classes || []).filter((c) => published.has(c.id) && !excluded.has(c.id));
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

function GlanceStatCells({ stats }) {
  return (
    <>
      {GLANCE_COLUMNS.map(([key, , pad2]) => (
        <td key={key}>{pad2 ? toBnPad2(stats[key]) : toBn(stats[key])}</td>
      ))}
      <td>{stats.attended > 0 ? stats.passRate : "—"}</td>
    </>
  );
}

function GlanceStatHeads() {
  return (
    <>
      {GLANCE_COLUMNS.map(([key, label]) => (
        <th key={key}>{label}</th>
      ))}
      <th>পাসের হার</th>
    </>
  );
}

// ========== ১. এক নজরে পুরো ফলাফল (শুধু দেখা ও প্রিন্ট) ==========
function PublicGlanceView({ exams, classes, sessions, settings }) {
  const [mode, setMode] = useState("exam");
  const [year, setYear] = useState("");
  const [examId, setExamId] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [report, setReport] = useState(null);
  const { busy, run, view } = useAction();

  const selectedYear = year || sessions[0] || "";
  const selectedExamId = examId || exams[0]?.id || "";

  const load = () => {
    run(async () => {
      setReport(null);

      const targets =
        mode === "year"
          ? exams
              .filter((x) => String(x.session) === String(selectedYear))
              .sort((a, b) => examRank(a) - examRank(b))
          : exams.filter((x) => x.id === selectedExamId);

      if (!targets.length) throw new Error("কোনো প্রকাশিত পরীক্ষা পাওয়া যায়নি।");

      const sections = await Promise.all(
        targets.map(async (ex) => {
          const pubClasses = getPublishedClassesForExam(ex, classes).filter((c) =>
            classFilter === "all" ? true : c.id === classFilter
          );

          const results = await Promise.all(
            pubClasses.map(async (cls) => {
              const examSubjects = getSubjectsForExam(ex, cls);
              if (!examSubjects.length) return null;

              const data = await loadClassResults(
                ex,
                { ...cls, subjects: examSubjects },
                settings
              );

              if (data?.noStudents || data?.excluded) return null;
              const rows = data?.rows || [];
              if (!rows.length) return null;

              return {
                id: cls.id,
                name: cls.name,
                rows,
                stats: buildSummary(rows),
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
        madrasaName: settings?.madrasaName || "",
        mainHeading: "এক নজরে পুরো ফলাফল",
        examLine:
          mode === "year"
            ? `শিক্ষাবর্ষ ${toBn(selectedYear)} হিজরী${classSuffix}`
            : `${targets[0].name} ${toBn(targets[0].session)} হিজরী${classSuffix}`,
        sections: sections.filter((s) => s.classes.length > 0),
      });
    });
  };

  return (
    <>
      <style>{`
        .pub-glance-sheet {
          font-family: "Kalpurush", "Hind Siliguri", "Noto Serif Bengali", serif;
          background: #fff;
          color: #000;
          padding: 14px;
          margin-top: 14px;
          border: 1px solid #e2e8f0;
          border-radius: 10px;
        }
        .pub-glance-header {
          text-align: center;
          margin-bottom: 14px;
          line-height: 1.3;
        }
        .pub-glance-h1 { font-size: 25px; font-weight: 700; color: #000; }
        .pub-glance-h2 { font-size: 21px; font-weight: 700; color: #000; }
        .pub-glance-h3 { font-size: 18px; font-weight: 700; color: #000; margin-top: 2px; }
        .pub-sec-subhead {
          margin: 16px 0 6px;
          font-size: 17px;
          font-weight: 700;
          text-align: center;
          break-after: avoid;
        }
        .pub-glance-sheet table {
          width: 100%;
          border-collapse: collapse;
          border: 1.2px solid #000;
        }
        .pub-glance-sheet th,
        .pub-glance-sheet td {
          border: 1px solid #000;
          padding: 6px 8px;
          font-size: 14px;
          text-align: center;
          color: #000;
        }
        .pub-glance-sheet th { font-weight: 700; background: #fff; }
        .pub-glance-sheet tr { break-inside: avoid; }
        .pub-glance-sheet .total-row td {
          font-weight: 700;
          background: #f1f5f9;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .pub-glance-sign {
          margin-top: 44px;
          padding-right: 16px;
          text-align: right;
          font-size: 14px;
          font-weight: 500;
          color: #000;
          break-inside: avoid;
        }
        @media print {
          @page { size: A4 landscape; margin: 8mm 10mm; }
          .no-print { display: none !important; }
          .pub-glance-sheet { border: none; padding: 0; margin: 0; }
          .pub-glance-scroll { overflow: visible !important; }
        }
      `}</style>

      <div className="card no-print">
        <div className="row" style={{ flexWrap: "wrap", gap: "12px", alignItems: "end" }}>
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
                {sessions.map((yr) => (
                  <option key={yr} value={yr}>
                    {toBn(yr)}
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
              <option value="all">প্রকাশিত সব জামাত</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <button type="button" disabled={busy || !exams.length} onClick={load}>
            {busy ? "লোড হচ্ছে..." : "ফলাফল দেখুন"}
          </button>

          {report && report.sections.length > 0 && (
            <button type="button" className="secondary" onClick={() => window.print()}>
              প্রিন্ট / PDF
            </button>
          )}
        </div>
      </div>

      {view}

      {!exams.length && (
        <p className="msg no-print">এখনো কোনো পরীক্ষার ফলাফল প্রকাশ করা হয়নি।</p>
      )}

      {report && (
        <div className="pub-glance-sheet">
          <div className="pub-glance-header">
            <div className="pub-glance-h1">{report.mainHeading}</div>
            <div className="pub-glance-h2">{report.examLine}</div>
            {report.madrasaName && (
              <div className="pub-glance-h3">{report.madrasaName}</div>
            )}
          </div>

          {report.sections.length === 0 ? (
            <p style={{ textAlign: "center" }}>প্রদর্শনের মতো প্রকাশিত ফলাফল পাওয়া যায়নি।</p>
          ) : (
            <>
              {report.mode === "year" && report.sections.length > 1 && (
                <>
                  <div className="pub-sec-subhead">পরীক্ষাভিত্তিক সারাংশ</div>
                  <div className="scroll pub-glance-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>পরীক্ষা</th>
                          <GlanceStatHeads />
                        </tr>
                      </thead>
                      <tbody>
                        {report.sections.map((sec) => (
                          <tr key={sec.id}>
                            <td style={{ fontWeight: 600 }}>{sec.name}</td>
                            <GlanceStatCells stats={sec.stats} />
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {report.sections.map((sec) => (
                <div key={sec.id}>
                  {report.mode === "year" && (
                    <div className="pub-sec-subhead">{sec.name}</div>
                  )}
                  <div className="scroll pub-glance-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>শ্রেণী</th>
                          <GlanceStatHeads />
                        </tr>
                      </thead>
                      <tbody>
                        {sec.classes.map((c) => (
                          <tr key={c.id}>
                            <td style={{ fontWeight: 600 }}>{c.name}</td>
                            <GlanceStatCells stats={c.stats} />
                          </tr>
                        ))}
                        {sec.classes.length > 1 && (
                          <tr className="total-row">
                            <td>সর্বমোট</td>
                            <GlanceStatCells stats={sec.stats} />
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}

              <div className="pub-glance-sign">নাজেমে ইমতিহানের স্বাক্ষর</div>
            </>
          )}
        </div>
      )}
    </>
  );
}

// ========== ২. এক নজরে তুলনামূলক ফলাফল (শুধু দেখা ও প্রিন্ট) ==========
function PublicCompareView({ exams, classes, sessions, settings }) {
  const [compareMode, setCompareMode] = useState("exam");
  const [compareClassId, setCompareClassId] = useState("all");
  const [selectedExamIds, setSelectedExamIds] = useState([]);
  const [selectedSessions, setSelectedSessions] = useState([]);
  const [compareResults, setCompareResults] = useState([]);
  const { busy, run, view } = useAction();

  const toggleExam = (id) => {
    setSelectedExamIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
    setCompareResults([]);
  };

  const toggleSession = (yr) => {
    setSelectedSessions((prev) =>
      prev.includes(yr) ? prev.filter((x) => x !== yr) : [...prev, yr]
    );
    setCompareResults([]);
  };

  const runComparison = () => {
    run(async () => {
      if (compareMode === "exam") {
        if (selectedExamIds.length < 2) {
          throw new Error("তুলনা করার জন্য কমপক্ষে ২টি পরীক্ষা টিক দিন।");
        }

        const results = [];
        for (const exId of selectedExamIds) {
          const ex = exams.find((x) => x.id === exId);
          if (!ex) continue;

          const pubClasses = getPublishedClassesForExam(ex, classes);
          const targetClasses =
            compareClassId === "all"
              ? pubClasses
              : pubClasses.filter((c) => c.id === compareClassId);

          let allRows = [];
          for (const cls of targetClasses) {
            const subjs = getSubjectsForExam(ex, cls);
            if (!subjs.length) continue;
            const data = await loadClassResults(
              ex,
              { ...cls, subjects: subjs },
              settings
            );
            if (Array.isArray(data?.rows)) {
              allRows = allRows.concat(data.rows);
            }
          }

          results.push({
            id: ex.id,
            examName: ex.name,
            session: ex.session,
            colHeader: `${ex.name} (${toBn(ex.session)})`,
            stats: buildSummary(allRows),
          });
        }
        setCompareResults(results);
      } else {
        if (selectedSessions.length < 2) {
          throw new Error("তুলনা করার জন্য কমপক্ষে ২টি শিক্ষাবর্ষ টিক দিন।");
        }

        const results = [];
        for (const yr of selectedSessions) {
          const yrExams = exams.filter((x) => String(x.session) === String(yr));
          let allRows = [];

          for (const ex of yrExams) {
            const pubClasses = getPublishedClassesForExam(ex, classes);
            const targetClasses =
              compareClassId === "all"
                ? pubClasses
                : pubClasses.filter((c) => c.id === compareClassId);

            for (const cls of targetClasses) {
              const subjs = getSubjectsForExam(ex, cls);
              if (!subjs.length) continue;
              const data = await loadClassResults(
                ex,
                { ...cls, subjects: subjs },
                settings
              );
              if (Array.isArray(data?.rows)) {
                allRows = allRows.concat(data.rows);
              }
            }
          }

          results.push({
            id: yr,
            session: yr,
            colHeader: `${toBn(yr)} হিজরী`,
            stats: buildSummary(allRows),
          });
        }
        setCompareResults(results);
      }
    });
  };

  const compareSubTitle = useMemo(() => {
    if (!compareResults.length) return "";
    const classPart =
      compareClassId === "all"
        ? ""
        : ` — ${classes.find((c) => c.id === compareClassId)?.name || ""}`;

    if (compareMode === "exam") {
      const uniqueSessions = [...new Set(compareResults.map((r) => r.session))];
      if (uniqueSessions.length === 1) {
        return `শিক্ষাবর্ষ: ${toBn(uniqueSessions[0])} হিজরী${classPart}`;
      }
      const uniqueExamNames = [...new Set(compareResults.map((r) => r.examName))];
      if (uniqueExamNames.length === 1) {
        return `${uniqueExamNames[0]}${classPart}`;
      }
      return `পরীক্ষাভিত্তিক তুলনা${classPart}`;
    }
    return `শিক্ষাবর্ষভিত্তিক তুলনা${classPart}`;
  }, [compareResults, compareMode, compareClassId, classes]);

  return (
    <>
      <style>{`
        .pub-compare-sheet {
          font-family: "Kalpurush", "Hind Siliguri", "Noto Serif Bengali", serif;
          background: #ffffff;
          color: #000000;
          padding: 16px;
          margin-top: 14px;
          border: 1px solid #e2e8f0;
          border-radius: 10px;
        }
        .pub-compare-header {
          text-align: center;
          margin-bottom: 16px;
          line-height: 1.3;
        }
        .pub-compare-h1 { font-size: 25px; font-weight: 700; color: #000; }
        .pub-compare-h2 { font-size: 20px; font-weight: 700; color: #000; }
        .pub-compare-h3 { font-size: 19px; font-weight: 700; color: #000; margin-top: 2px; }
        .pub-compare-sheet table {
          width: 88%;
          max-width: 900px;
          margin: 0 auto;
          border-collapse: collapse;
          border: 1.2px solid #000000;
        }
        .pub-compare-sheet th,
        .pub-compare-sheet td {
          border: 1px solid #000000;
          padding: 7px 10px;
          font-size: 15px;
          text-align: center;
          color: #000000;
        }
        .pub-compare-sheet th:first-child,
        .pub-compare-sheet td:first-child {
          text-align: left;
          padding-left: 16px;
          font-weight: 600;
          width: 34%;
        }
        .pub-compare-sheet th { font-weight: 700; background: #ffffff; }
        .pub-compare-sheet tr { break-inside: avoid; }
        .pub-compare-sheet .highlight-row td {
          font-weight: 700;
          background: #f1f5f9;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .pub-compare-sign {
          width: 88%;
          max-width: 900px;
          margin: 44px auto 0;
          text-align: right;
          font-size: 14px;
          font-weight: 500;
          color: #000000;
          break-inside: avoid;
        }
        @media print {
          @page { size: A4 landscape; margin: 8mm 10mm; }
          .no-print { display: none !important; }
          .pub-compare-sheet { border: none; padding: 0; margin: 0; }
          .pub-compare-scroll { overflow: visible !important; }
        }
      `}</style>

      <div className="card no-print">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "8px",
            marginBottom: "14px",
          }}
        >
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
            <div style={{ fontWeight: 600, marginBottom: "6px", fontSize: "14px" }}>
              যে পরীক্ষাগুলোর মধ্যে তুলনা দেখতে চান সেগুলো টিক দিন (কমপক্ষে ২টি):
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
                      fontSize: "14px",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleExam(ex.id)}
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
            <div style={{ fontWeight: 600, marginBottom: "6px", fontSize: "14px" }}>
              যে শিক্ষাবর্ষগুলোর মধ্যে তুলনা দেখতে চান সেগুলো টিক দিন (কমপক্ষে ২টি):
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {sessions.map((yr) => {
                const checked = selectedSessions.includes(yr);
                return (
                  <label
                    key={yr}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "6px 10px",
                      border: checked ? "1.5px solid #0f766e" : "1px solid #cbd5e1",
                      borderRadius: "6px",
                      backgroundColor: checked ? "#f0fdfa" : "#fff",
                      cursor: "pointer",
                      fontSize: "14px",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSession(yr)}
                    />
                    <span>শিক্ষাবর্ষ: {toBn(yr)}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div className="row" style={{ gap: "8px" }}>
          <button type="button" disabled={busy || !exams.length} onClick={runComparison}>
            {busy ? "হিসাব হচ্ছে..." : "তুলনা দেখুন"}
          </button>
          {compareResults.length > 0 && (
            <button type="button" className="secondary" onClick={() => window.print()}>
              প্রিন্ট / PDF
            </button>
          )}
        </div>
      </div>

      {view}

      {compareResults.length > 0 && (
        <div className="pub-compare-sheet">
          <div className="pub-compare-header">
            <div className="pub-compare-h1">এক নজরে তুলনামূলক ফলাফল</div>
            {settings?.madrasaName && (
              <div className="pub-compare-h2">{settings.madrasaName}</div>
            )}
            {compareSubTitle && (
              <div className="pub-compare-h3">{compareSubTitle}</div>
            )}
          </div>

          <div className="scroll pub-compare-scroll">
            <table>
              <thead>
                <tr>
                  <th />
                  {compareResults.map((item) => (
                    <th key={item.id}>{item.colHeader}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>মোট পরীক্ষার্থী</td>
                  {compareResults.map((item) => (
                    <td key={item.id}>{toBn(item.stats.total)}</td>
                  ))}
                </tr>
                <tr>
                  <td>মুমতায</td>
                  {compareResults.map((item) => (
                    <td key={item.id}>{toBnPad2(item.stats.mumtaz)}</td>
                  ))}
                </tr>
                <tr>
                  <td>১ম বিভাগ</td>
                  {compareResults.map((item) => (
                    <td key={item.id}>{toBnPad2(item.stats.first)}</td>
                  ))}
                </tr>
                <tr>
                  <td>২য় বিভাগ</td>
                  {compareResults.map((item) => (
                    <td key={item.id}>{toBnPad2(item.stats.second)}</td>
                  ))}
                </tr>
                <tr>
                  <td>৩য় বিভাগ</td>
                  {compareResults.map((item) => (
                    <td key={item.id}>{toBnPad2(item.stats.third)}</td>
                  ))}
                </tr>
                <tr>
                  <td>ফেল</td>
                  {compareResults.map((item) => (
                    <td key={item.id}>{toBnPad2(item.stats.fail)}</td>
                  ))}
                </tr>
                <tr>
                  <td>অনুপস্থিত/স্থগিত</td>
                  {compareResults.map((item) => (
                    <td key={item.id}>{toBnPad2(item.stats.absentOrHeld)}</td>
                  ))}
                </tr>
                <tr className="highlight-row">
                  <td>পাসের হার</td>
                  {compareResults.map((item) => (
                    <td key={item.id}>{item.stats.passRate}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          <div className="pub-compare-sign">নাজেমে ইমতিহানের স্বাক্ষর</div>
        </div>
      )}
    </>
  );
}

// ========== মূল পাবলিক ফলাফল পেজ ==========
export default function ResultPage() {
  const [activeTab, setActiveTab] = useState("search"); // "search" | "glance" | "compare"
  const [exams, setExams] = useState([]);
  const [classes, setClasses] = useState([]);
  const [settings, setSettings] = useState({});

  useEffect(() => {
    Promise.all([
      getExams().catch(() => []),
      getClasses().catch(() => []),
      getSettings().catch(() => ({})),
    ]).then(([exList, clsList, st]) => {
      const published = (exList || []).filter((x) => x.publishedClasses?.length > 0);
      setExams(published);
      setClasses(clsList || []);
      setSettings(st || {});
    });
  }, []);

  const sessions = useMemo(() => {
    const set = new Set();
    exams.forEach((ex) => {
      if (ex.session !== undefined && ex.session !== null && String(ex.session).trim() !== "") {
        set.add(String(ex.session));
      }
    });
    return [...set].sort((a, b) => String(b).localeCompare(String(a)));
  }, [exams]);

  return (
    <>
      <div className="no-print">
        <PageHead
          title="পরীক্ষার ফলাফল"
          lead="ব্যক্তিগত বা জামাতভিত্তিক ফলাফল, এক নজরে পুরো ফলাফল এবং তুলনামূলক ফলাফল দেখুন ও প্রিন্ট করুন।"
        />
      </div>

      <div className="wrap section">
        {/* ভিউ পরিবর্তনের ট্যাব বাটন (শুধুমাত্র দেখা ও প্রিন্ট করার অপশন) */}
        <div
          className="no-print"
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "8px",
            marginBottom: "16px",
          }}
        >
          <button
            type="button"
            className={activeTab === "search" ? "" : "secondary"}
            onClick={() => setActiveTab("search")}
          >
            সাধারণ ফলাফল (ব্যক্তিগত / জামাত)
          </button>
          <button
            type="button"
            className={activeTab === "glance" ? "" : "secondary"}
            onClick={() => setActiveTab("glance")}
          >
            এক নজরে পুরো ফলাফল
          </button>
          <button
            type="button"
            className={activeTab === "compare" ? "" : "secondary"}
            onClick={() => setActiveTab("compare")}
          >
            এক নজরে তুলনামূলক ফলাফল
          </button>
        </div>

        {activeTab === "search" && <ResultSearch />}

        {activeTab === "glance" && (
          <PublicGlanceView
            exams={exams}
            classes={classes}
            sessions={sessions}
            settings={settings}
          />
        )}

        {activeTab === "compare" && (
          <PublicCompareView
            exams={exams}
            classes={classes}
            sessions={sessions}
            settings={settings}
          />
        )}
      </div>
    </>
  );
}