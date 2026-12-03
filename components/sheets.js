import { ABSENT, toBn } from "@/lib/result.mjs";

const show = (score) => (score === null ? "—" : score === ABSENT ? "অনুপস্থিত" : toBn(score));

export function Marksheet({ r }) {
  return (
    <div className="card">
      <div className="sheet-head">
        <h2>{r.madrasaName}</h2>
        <div>{r.examName} — শিক্ষাবর্ষ {toBn(r.session)}</div>
      </div>
      <p>
        <b>নাম:</b> {r.name}<br />
        <b>পিতা:</b> {r.father}<br />
        <b>জামাত:</b> {r.className} &nbsp; <b>রোল:</b> {toBn(r.roll)} &nbsp; <b>আইডি:</b> {r.studentId}
      </p>
      <div className="scroll">
        <table>
          <thead><tr><th>কিতাব</th><th>পূর্ণ নম্বর</th><th>পাস নম্বর</th><th>প্রাপ্ত নম্বর</th></tr></thead>
          <tbody>
            {r.lines.map((l, i) => <tr key={i}><td>{l.name}</td><td>{toBn(l.full)}</td><td>{toBn(l.pass)}</td><td>{show(l.score)}</td></tr>)}
          </tbody>
        </table>
      </div>
      <p>
        <b>মোট:</b> {toBn(r.total)} / {toBn(r.fullTotal)} &nbsp; <b>গড়:</b> {toBn(r.average)} &nbsp;
        <b>বিভাগ:</b> {r.division} &nbsp; <b>মেধাস্থান:</b> {r.position ? toBn(r.position) : "—"}
      </p>
      <div className="signs"><span>নাজিমে তালিমাত</span><span>মুহতামিম</span></div>
    </div>
  );
}

export function Tabulation({ title, subjects, rows }) {
  return (
    <div className="card">
      <div className="sheet-head"><h2>{title}</h2></div>
      <div className="scroll">
        <table>
          <thead>
            <tr><th>রোল</th><th>নাম</th>{subjects.map((s) => <th key={s.id}>{s.name}</th>)}<th>মোট</th><th>গড়</th><th>বিভাগ</th><th>স্থান</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.studentId}>
                <td>{toBn(r.roll)}</td><td>{r.name}</td>
                {r.lines.map((l, i) => <td key={i}>{show(l.score)}</td>)}
                <td>{toBn(r.total)}</td><td>{toBn(r.average)}</td><td>{r.division}</td><td>{r.position ? toBn(r.position) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="signs"><span>নাজিমে তালিমাত</span><span>মুহতামিম</span></div>
    </div>
  );
}
