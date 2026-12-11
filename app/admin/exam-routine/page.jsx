"use client";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getAll, getClasses, getExams, getSettings } from "@/lib/data";
import { toBn, toEn } from "@/lib/result.mjs";
import { uid } from "@/lib/site.mjs";
import { Select, useAction } from "@/components/ui";

const WEEKDAYS = ["শনিবার", "রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার"];
const FRIDAY = "শুক্রবার";
const MONTHS = ["মুহাররম", "সফর", "রবিউল আউয়াল", "রবিউস সানি", "জুমাদাল উলা", "জুমাদাল উখরা",
  "রজব", "শাবান", "রমজান", "শাওয়াল", "জিলকদ", "জিলহজ"];
const SLOTS = { morning: "সকাল", evening: "বিকাল" };

// শুরুতে যে সময়গুলো বসবে, পেজ থেকেই বদলানো যায়
const DEFAULT_TIMES = {
  normal: { morning: { from: "09:00", to: "12:00" }, evening: { from: "14:30", to: "16:30" } },
  friday: { morning: { from: "08:00", to: "11:00" }, evening: { from: "14:30", to: "16:30" } },
};

const currentHijriYear = () =>
  parseInt(new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { year: "numeric" }).format(new Date()), 10);

function formatTime(value) {
  if (!value) return "";
  const [h, m] = value.split(":").map(Number);
  const period = h < 4 ? "রাত" : h < 12 ? "সকাল" : h < 15 ? "দুপুর" : h < 18 ? "বিকাল" : h < 20 ? "সন্ধ্যা" : "রাত";
  return `${period} ${toBn(h % 12 || 12)}:${toBn(String(m).padStart(2, "0"))}`;
}

const timeOf = (times, day, sitting) => {
  const base = times[day.weekday === FRIDAY ? "friday" : "normal"][sitting.slot];
  return { from: sitting.from || base.from, to: sitting.to || base.to };
};
const timeText = (times, day, sitting) => {
  const t = timeOf(times, day, sitting);
  return `${formatTime(t.from)} – ${formatTime(t.to)}`;
};
const dateText = (day) => `${toBn(day.d)} ${MONTHS[day.m]} ${toBn(day.y)} হি.`;

const newSitting = (slot = "morning") => ({
  id: uid(), slot, type: "written", from: "", to: "", books: {}, examiners: {}, head: "", negrans: [],
});

function nextDay(prev) {
  if (!prev) return { id: uid(), d: 1, m: 0, y: currentHijriYear(), weekday: WEEKDAYS[0], sittings: [newSitting()] };
  const monthEnds = prev.d >= 30;
  return {
    id: uid(),
    d: monthEnds ? 1 : prev.d + 1,
    m: monthEnds ? (prev.m + 1) % 12 : prev.m,
    y: monthEnds && prev.m === 11 ? prev.y + 1 : prev.y,
    weekday: WEEKDAYS[(WEEKDAYS.indexOf(prev.weekday) + 1) % 7],
    sittings: [newSitting()],
  };
}

// ওই পরীক্ষার জন্য আলাদা কিতাব থাকলে সেটি, নইলে জামাতের মূল কিতাব
const subjectsFor = (exam, cls) => {
  const custom = exam?.examSubjects?.[cls.id];
  return Array.isArray(custom) && custom.length ? custom : cls.subjects || [];
};

export default function ExamRoutinePage() {
  const [exams, setExams] = useState([]);
  const [classes, setClasses] = useState([]);
  const [users, setUsers] = useState([]);
  const [madrasa, setMadrasa] = useState("");
  const [session, setSession] = useState("");
  const [examId, setExamId] = useState("");
  const [routine, setRoutine] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [printOnly, setPrintOnly] = useState(""); // "" = দুটোই
  const { busy, run, view } = useAction();

  useEffect(() => {
    run(async () => {
      const [e, c, u, s] = await Promise.all([getExams(), getClasses(), getAll("users"), getSettings()]);
      setExams(e);
      setClasses(c);
      setUsers(u);
      setMadrasa(s.madrasaName || "");
    });
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const exam = exams.find((x) => x.id === examId);
  const sessions = [...new Set(exams.map((e) => e.session))];
  const teachers = users.filter((u) => !u.disabled);
  const teacherName = (id) => {
    const t = users.find((u) => u.id === id);
    return t ? t.name || t.email || t.phone || "নামবিহীন" : "";
  };
  const bookName = (cls, id) => subjectsFor(exam, cls).find((s) => s.id === id)?.name || "";

  const canLeave = () => !dirty || confirm("পরিবর্তনগুলো সংরক্ষণ করা হয়নি। তবুও বদলাবেন?");

  const chooseSession = (value) => {
    if (!canLeave()) return;
    setSession(value);
    setExamId("");
    setRoutine(null);
    setDirty(false);
  };

  const chooseExam = (value) => {
    if (!canLeave()) return;
    const found = exams.find((x) => x.id === value);
    setExamId(value);
    setRoutine(found ? found.routine || { times: DEFAULT_TIMES, days: [] } : null);
    setDirty(false);
  };

  const change = (fn) => {
    setRoutine((prev) => {
      const next = structuredClone(prev);
      fn(next);
      return next;
    });
    setDirty(true);
  };
  const changeDay = (dayId, fn) => change((r) => fn(r.days.find((d) => d.id === dayId)));
  const changeSitting = (dayId, sittingId, fn) =>
    changeDay(dayId, (d) => fn(d.sittings.find((s) => s.id === sittingId)));

  const save = () => run(async () => {
    await updateDoc(doc(db, "exams", examId), { routine });
    setExams((list) => list.map((x) => (x.id === examId ? { ...x, routine } : x)));
    setDirty(false);
  }, "রুটিন সংরক্ষণ হয়েছে।");

  const print = (which) => {
    flushSync(() => setPrintOnly(which));
    window.print();
    setPrintOnly("");
  };

  // এই পরীক্ষায় একটি জামাতের যে কিতাবগুলো ইতিমধ্যে রুটিনে বসেছে
  const usedBooks = (classId) =>
    new Set((routine?.days || []).flatMap((d) => d.sittings.map((s) => s.books[classId]).filter(Boolean)));

  const pending = routine
    ? classes
        .map((c) => ({ cls: c, left: subjectsFor(exam, c).filter((s) => !usedBooks(c.id).has(s.id)) }))
        .filter((x) => x.left.length)
    : [];

  const sheetTitle = exam && `${exam.name} — ${toBn(exam.session)}`;
  const hasDays = routine?.days.length > 0;
  const oralRows = (routine?.days || []).flatMap((day) =>
    day.sittings.filter((s) => s.type === "oral").map((s) => ({ day, s })));
  const writtenRows = (routine?.days || []).flatMap((day) =>
    day.sittings.filter((s) => s.type === "written").map((s) => ({ day, s })));

  return (
    <>
      <style>{`
        .routine-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 10px; margin-top: 12px; }
        .routine-grid select { width: 100%; }
        .sitting { border-top: 1px dashed var(--line); margin-top: 14px; padding-top: 14px; }
        .chip { background: var(--mint); border-radius: 99px; padding: 2px 6px 2px 12px; display: inline-flex; align-items: center; gap: 6px; }
        .chip button { padding: 0 8px; border-radius: 99px; }
        .sheet table th, .sheet table td { text-align: center; vertical-align: middle; font-size: .9rem; }
        @media print {
          @page { size: A4 landscape; margin: 10mm; }
          .sheet { border: 0; padding: 0; margin: 0; }
          .sheet + .sheet:not(.no-print) { break-before: ${printOnly ? "auto" : "page"}; }
          .sheet table th, .sheet table td { border-color: #000; font-size: 11pt; padding: 5px 6px; }
          .sheet tr { break-inside: avoid; }
        }
      `}</style>

      <h1 className="no-print">পরীক্ষার রুটিন ও দায়িত্ব</h1>

      <div className="card row no-print">
        <Select label="শিক্ষাবর্ষ" value={session} onChange={chooseSession}
          options={sessions.map((s) => ({ value: s, label: toBn(s) }))} />
        <Select label="পরীক্ষা" value={examId} onChange={chooseExam}
          options={exams.filter((e) => e.session === session).map((e) => ({ value: e.id, label: e.name }))} />
      </div>

      {!routine && view}

      {routine && (
        <>
          <fieldset className="list-editor no-print">
            <legend>সাধারণ সময় (সব দিনে নিজে থেকেই বসবে)</legend>
            {[["normal", "শনি – বৃহস্পতি"], ["friday", FRIDAY]].map(([group, title]) => (
              <div className="row" key={group} style={{ marginBottom: 8 }}>
                <b style={{ minWidth: 120 }}>{title}</b>
                {Object.entries(SLOTS).map(([slot, label]) =>
                  [["from", "শুরু"], ["to", "শেষ"]].map(([key, text]) => (
                    <label key={slot + key}>
                      {label} {text}
                      <input type="time" value={routine.times[group][slot][key]}
                        onChange={(e) => change((r) => { r.times[group][slot][key] = e.target.value; })} />
                    </label>
                  )))}
              </div>
            ))}
          </fieldset>

          {routine.days.map((day, di) => (
            <div className="card no-print" key={day.id}>
              <div className="row">
                <h2 style={{ marginRight: "auto" }}>দিন {toBn(di + 1)}</h2>
                <label>
                  আরবি তারিখ
                  <select value={day.d} onChange={(e) => changeDay(day.id, (d) => { d.d = Number(e.target.value); })}>
                    {Array.from({ length: 30 }, (_, i) => <option key={i} value={i + 1}>{toBn(i + 1)}</option>)}
                  </select>
                </label>
                <label>
                  মাস
                  <select value={day.m} onChange={(e) => changeDay(day.id, (d) => { d.m = Number(e.target.value); })}>
                    {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
                  </select>
                </label>
                <label>
                  হিজরি সন
                  <input className="small" inputMode="numeric" value={toBn(day.y || "")}
                    onChange={(e) => changeDay(day.id, (d) => { d.y = Number(toEn(e.target.value).replace(/\D/g, "").slice(0, 4)); })} />
                </label>
                <Select label="বার" value={day.weekday} placeholder="বার"
                  onChange={(v) => v && changeDay(day.id, (d) => { d.weekday = v; })}
                  options={WEEKDAYS.map((w) => ({ value: w, label: w }))} />
                <button type="button" className="danger"
                  onClick={() => confirm("এই দিনটি বাদ দেবেন?") && change((r) => { r.days = r.days.filter((d) => d.id !== day.id); })}>
                  দিন বাদ
                </button>
              </div>

              {day.sittings.map((s) => {
                const t = timeOf(routine.times, day, s);
                const oral = s.type === "oral";
                const edit = (fn) => changeSitting(day.id, s.id, fn);
                const freeFor = (current) => teachers.filter((u) => u.id === current || (u.id !== s.head && !s.negrans.includes(u.id)));
                return (
                  <div className="sitting" key={s.id}>
                    <div className="row">
                      <Select label="বেলা" value={s.slot} placeholder="বেলা"
                        onChange={(v) => v && edit((x) => { x.slot = v; })}
                        options={Object.entries(SLOTS).map(([value, label]) => ({ value, label }))} />
                      <label>
                        ধরন
                        <select value={s.type} onChange={(e) => edit((x) => { x.type = e.target.value; })}>
                          <option value="written">লিখিত</option>
                          <option value="oral">মৌখিক</option>
                        </select>
                      </label>
                      <label>শুরু<input type="time" value={t.from} onChange={(e) => edit((x) => { x.from = e.target.value; })} /></label>
                      <label>শেষ<input type="time" value={t.to} onChange={(e) => edit((x) => { x.to = e.target.value; })} /></label>
                      {(s.from || s.to) && (
                        <button type="button" className="secondary" onClick={() => edit((x) => { x.from = ""; x.to = ""; })}>সাধারণ সময়</button>
                      )}
                      {day.sittings.length > 1 && (
                        <button type="button" className="danger"
                          onClick={() => confirm("এই বেলার পরীক্ষা বাদ দেবেন?") && changeDay(day.id, (d) => { d.sittings = d.sittings.filter((x) => x.id !== s.id); })}>
                          এই বেলা বাদ
                        </button>
                      )}
                    </div>

                    <div className="routine-grid">
                      {classes.map((c) => {
                        const used = usedBooks(c.id);
                        const books = subjectsFor(exam, c).filter((b) => b.id === s.books[c.id] || !used.has(b.id));
                        return (
                          <div key={c.id}>
                            <label>
                              <b>{c.name}</b>
                              <select value={s.books[c.id] || ""} onChange={(e) => edit((x) => { x.books[c.id] = e.target.value; })}>
                                <option value="">— কিতাব —</option>
                                {books.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                              </select>
                            </label>
                            {oral && (
                              <select aria-label={`${c.name} — পরীক্ষক`} value={s.examiners[c.id] || ""} style={{ marginTop: 6 }}
                                onChange={(e) => edit((x) => { x.examiners[c.id] = e.target.value; })}>
                                <option value="">— পরীক্ষক উস্তাদ —</option>
                                {teachers
                                  .filter((u) => u.id === s.examiners[c.id] || !Object.values(s.examiners).includes(u.id))
                                  .map((u) => <option key={u.id} value={u.id}>{teacherName(u.id)}</option>)}
                              </select>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {!oral && (
                      <div className="row" style={{ marginTop: 14 }}>
                        <Select label="প্রধান" value={s.head} placeholder="— প্রধান উস্তাদ —"
                          onChange={(v) => edit((x) => { x.head = v; })}
                          options={freeFor(s.head).map((u) => ({ value: u.id, label: teacherName(u.id) }))} />
                        <Select label="নেগরান যোগ করুন" value="" placeholder="— নেগরান —"
                          onChange={(v) => v && edit((x) => { x.negrans.push(v); })}
                          options={freeFor("").map((u) => ({ value: u.id, label: teacherName(u.id) }))} />
                        {s.negrans.map((id) => (
                          <span className="chip" key={id}>
                            {teacherName(id)}
                            <button type="button" className="danger" aria-label={`${teacherName(id)} বাদ দিন`}
                              onClick={() => edit((x) => { x.negrans = x.negrans.filter((n) => n !== id); })}>×</button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {day.sittings.length < 2 && (
                <p style={{ margin: "14px 0 0" }}>
                  <button type="button" className="secondary"
                    onClick={() => changeDay(day.id, (d) => d.sittings.push(newSitting(d.sittings[0].slot === "morning" ? "evening" : "morning")))}>
                    + এই দিনে আরেকটি পরীক্ষা
                  </button>
                </p>
              )}
            </div>
          ))}

          <div className="no-print">
            <button type="button" className="secondary" onClick={() => change((r) => { r.days.push(nextDay(r.days.at(-1))); })}>
              + {hasDays ? "পরের দিন" : "প্রথম দিন"} যোগ করুন
            </button>
            {hasDays && pending.length > 0 && (
              <details style={{ marginTop: 12 }}>
                <summary>যে কিতাবগুলো এখনো রুটিনে বসেনি</summary>
                {pending.map(({ cls, left }) => (
                  <p key={cls.id}><b>{cls.name}:</b> {left.map((s) => s.name).join("، ")}</p>
                ))}
              </details>
            )}
          </div>

          <div className="savebar no-print">
            <button type="button" disabled={busy || !dirty} onClick={save}>{busy ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}</button>
            <button type="button" className="secondary" disabled={!hasDays} onClick={() => print("routine")}>রুটিন প্রিন্ট</button>
            <button type="button" className="secondary" disabled={!hasDays} onClick={() => print("duty")}>দায়িত্ব সূচি প্রিন্ট</button>
            <button type="button" className="secondary" disabled={!hasDays} onClick={() => print("")}>দুটোই প্রিন্ট</button>
            {dirty && <span className="muted">সংরক্ষণ বাকি আছে</span>}
          </div>
          {view}

          {hasDays && (
            <>
              <section className={`card sheet ${printOnly === "duty" ? "no-print" : ""}`}>
                <div className="sheet-head">
                  <h2>{madrasa}</h2>
                  <div><b>পরীক্ষার রুটিন: {sheetTitle}</b></div>
                </div>
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>তারিখ ও বার</th>
                        <th>সময়</th>
                        {classes.map((c) => <th key={c.id}>{c.name}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {routine.days.map((day) => day.sittings.map((s, i) => (
                        <tr key={s.id}>
                          {i === 0 && <td rowSpan={day.sittings.length}><b>{dateText(day)}</b><br />{day.weekday}</td>}
                          <td>{timeText(routine.times, day, s)}</td>
                          {classes.map((c) => (
                            <td key={c.id}>
                              {s.type === "oral" && <><b>মৌখিক</b><br /></>}
                              {bookName(c, s.books[c.id]) || (s.type === "oral" ? "" : "—")}
                            </td>
                          ))}
                        </tr>
                      )))}
                    </tbody>
                  </table>
                </div>
                <div className="signs"><span>নাজেমে তা'লীমাত</span><span>মুহতামিম</span></div>
              </section>

              <section className={`card sheet ${printOnly === "routine" ? "no-print" : ""}`}>
                <div className="sheet-head">
                  <h2>{madrasa}</h2>
                  <div><b>দায়িত্ব সূচি: {sheetTitle}</b></div>
                </div>
                {writtenRows.length > 0 && (
                  <div className="scroll">
                    <table>
                      <thead><tr><th>তারিখ ও বার</th><th>সময়</th><th>প্রধান</th><th>নেগরানবৃন্দ</th></tr></thead>
                      <tbody>
                        {writtenRows.map(({ day, s }) => (
                          <tr key={s.id}>
                            <td><b>{dateText(day)}</b><br />{day.weekday}</td>
                            <td>{timeText(routine.times, day, s)}</td>
                            <td>{teacherName(s.head) || "—"}</td>
                            <td>{s.negrans.map(teacherName).filter(Boolean).join(", ") || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {oralRows.map(({ day, s }) => (
                  <div key={s.id} style={{ marginTop: 16 }}>
                    <h3>মৌখিক পরীক্ষা: {dateText(day)}, {day.weekday} ({timeText(routine.times, day, s)})</h3>
                    <table>
                      <thead><tr><th>জামাত</th><th>কিতাব</th><th>পরীক্ষক উস্তাদ</th></tr></thead>
                      <tbody>
                        {classes.map((c) => (
                          <tr key={c.id}>
                            <td>{c.name}</td>
                            <td>{bookName(c, s.books[c.id]) || "—"}</td>
                            <td>{teacherName(s.examiners[c.id]) || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
                <div className="signs"><span>নাজেমে তা'লীমাত</span><span>মুহতামিম</span></div>
              </section>
            </>
          )}
        </>
      )}
    </>
  );
}