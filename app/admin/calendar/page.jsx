"use client";
import { useEffect, useState } from "react";
import { duration, getCalendar, SAMPLE_CALENDAR, saveCalendar, sortEvents, TYPES } from "@/lib/calendar";
import { toBn } from "@/lib/result.mjs";

const blank = () => ({ id: `e${Date.now()}`, type: "event", title: "", start: "", end: "", days: "", hijri: "", note: "" });

export default function CalendarAdmin() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    getCalendar().then((c) => setData(c || { title: "", note: "", events: [] })).catch((e) => setMsg(`আনা যায়নি: ${e.message}`));
  }, []);
  if (!data) return <p>{msg || "লোড হচ্ছে…"}</p>;

  const events = data.events || [];
  const change = (id, key, value) => setData({ ...data, events: events.map((e) => (e.id === id ? { ...e, [key]: value } : e)) });

  const save = async () => {
    const bad = events.find((e) => !e.title.trim() || !e.start || (e.end && e.end < e.start));
    if (bad) return setMsg(`"${bad.title || "নামহীন ইভেন্ট"}"-এর নাম ও তারিখ ঠিক করুন।`);
    setBusy(true);
    try {
      const next = { ...data, events: sortEvents(events.map((e) => ({ ...e, end: e.end || e.start }))) };
      await saveCalendar(next);
      setData(next);
      setMsg("সংরক্ষণ হয়েছে।");
    } catch (e) { setMsg(`হয়নি: ${e.message}`); }
    setBusy(false);
  };

  return (
    <>
      <h1>একাডেমিক ক্যালেন্ডার ({toBn(events.length)}টি ইভেন্ট)</h1>
      <div className="card stack">
        <label>শিক্ষাবর্ষ<input value={data.title || ""} onChange={(e) => setData({ ...data, title: e.target.value })} placeholder="১৪৪৭-৪৮ হিজরী / ২০২৬-২৭ ঈসায়ী" /></label>
        <label>বিশেষ ঘোষণা<input value={data.note || ""} onChange={(e) => setData({ ...data, note: e.target.value })} /></label>
        <div className="row">
          <button type="button" onClick={() => setData({ ...data, events: [blank(), ...events] })}>+ নতুন ইভেন্ট</button>
          {!events.length && <button type="button" className="secondary" onClick={() => { setData(SAMPLE_CALENDAR); setMsg("লোড হয়েছে। মিলিয়ে দেখে সংরক্ষণ করুন।"); }}>১৪৪৭-৪৮ এর ক্যালেন্ডার লোড করুন</button>}
        </div>
      </div>

      {events.map((e) => (
        <fieldset key={e.id} className="list-editor">
          <legend>{e.title || "নতুন ইভেন্ট"}{e.start && ` — ${toBn(duration(e))} দিন`}</legend>
          <div className="form-grid">
            <label>নাম<input value={e.title} onChange={(x) => change(e.id, "title", x.target.value)} /></label>
            <label>ধরন<select value={e.type} onChange={(x) => change(e.id, "type", x.target.value)}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>শুরু<input type="date" value={e.start} onChange={(x) => change(e.id, "start", x.target.value)} /></label>
            <label>শেষ (এক দিনের হলে খালি)<input type="date" value={e.end} onChange={(x) => change(e.id, "end", x.target.value)} /></label>
            <label>হিজরী তারিখ<input value={e.hijri} onChange={(x) => change(e.id, "hijri", x.target.value)} /></label>
            <label>দিন সংখ্যা (খালি থাকলে নিজে গুনবে)<input type="number" min="0" value={e.days} onChange={(x) => change(e.id, "days", x.target.value)} /></label>
            <label className="span-2">টীকা<input value={e.note} onChange={(x) => change(e.id, "note", x.target.value)} /></label>
          </div>
          <button type="button" className="danger" onClick={() => confirm("ইভেন্টটি মুছবেন?") && setData({ ...data, events: events.filter((x) => x.id !== e.id) })}>মুছুন</button>
        </fieldset>
      ))}

      <div className="savebar">
        <button type="button" disabled={busy} onClick={save}>{busy ? "হচ্ছে…" : "সংরক্ষণ করুন"}</button>
        {msg && <span role="status">{msg}</span>}
      </div>
    </>
  );
}
