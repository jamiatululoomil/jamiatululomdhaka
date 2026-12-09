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

  let offset = 0;

  return (
    <div className="samen-print-wrapper">
      <style>{`
        @import url("https://fonts.maateen.me/kalpurush/font.css");

        @font-face {
          font-family: "KalpurushLocal";
          src: local("Kalpurush"), url("/fonts/Kalpurush.ttf") format("truetype");
          font-display: swap;
        }

        .samen-print-wrapper,
        .samen-print-wrapper * {
          font-family: "Kalpurush", "KalpurushLocal", "Hind Siliguri", "Noto Serif Bengali", serif;
        }

        .samen-print-wrapper {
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
          grid-template-columns: 1fr 2fr 1fr;
          align-items: center;
          gap: 12px;
          margin-bottom: 8px;
        }

        .samen-stats-grid {
          display: grid;
          grid-template-columns: auto auto;
          column-gap: 18px;
          row-gap: 1px;
          font-size: 12.5px;
          line-height: 1.35;
          justify-self: end;
        }

        .samen-title-block {
          text-align: center;
          line-height: 1.35;
        }

        .samen-title-main {
          font-size: 27px;
          font-weight: 700;
          color: #000;
        }

        .samen-title-sub {
          font-size: 23px;
          font-weight: 700;
          color: #000;
        }

        .samen-title-jamat {
          font-size: 22px;
          font-weight: 700;
          color: #000;
          margin-top: 1px;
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
          padding: 1px 4px;
          font-size: 12.5px;
          line-height: 1.25;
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
          height: 30mm;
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
          height: 9mm;
        }

        .samen-table td.col-serial,
        .samen-table td.col-name,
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

        .samen-signature-row {
          display: flex;
          justify-content: flex-end;
          margin-top: 12mm;
          padding-right: 12px;
          break-inside: avoid;
          page-break-inside: avoid;
        }

        .samen-signature-box {
          min-width: 180px;
          text-align: center;
          font-size: 13px;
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
              <tbody>{pageRows.map((r, i) => renderRow(r, start + i))}</tbody>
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
