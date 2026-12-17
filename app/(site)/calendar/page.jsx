"use client";
import { useEffect, useState } from "react";
import { daysBetween, duration, endOf, formatDate, getCalendar, nextEvent, nextExam, range, sortEvents, todayDhaka, TYPES } from "@/lib/calendar";
import { toBn } from "@/lib/result.mjs";
import { useReveal } from "@/components/home/useReveal";
import s from "./calendar.module.css";

const FILTERS = [["all", "সকল ইভেন্ট"], ["exam", "পরীক্ষা ও প্রস্তুতি"], ["dars", "দরস (ক্লাস)"], ["holiday", "ছুটিসমূহ"]];
const inFilter = (e, f) => f === "all" || (f === "exam" ? ["exam", "prep"].includes(e.type) : e.type === f);

function status(e, today) {
  if (endOf(e) < today) return ["done", "সম্পন্ন"];
  if (e.start <= today) return ["now", "চলমান"];
  return ["next", `আর ${toBn(daysBetween(today, e.start))} দিন বাকি`];
}

function Next({ label, event, today, empty }) {
  return (
    <div className={s.panel}>
      <span className={s.badge}>{label}</span>
      {event ? (
        <>
          <h3>{event.title}</h3>
          <p>{[event.hijri, formatDate(event.start)].filter(Boolean).join(" · ")}</p>
          <div className={s.big}>{event.start > today ? `${toBn(daysBetween(today, event.start))} দিন বাকি` : "এখন চলছে"}</div>
        </>
      ) : <p>{empty}</p>}
    </div>
  );
}

export default function CalendarPage() {
  const [data, setData] = useState(undefined);
  const [today, setToday] = useState("");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [view, setView] = useState("grid");
  useEffect(() => {
    setToday(todayDhaka());
    getCalendar().then(setData).catch(() => setData(false));
  }, []);

  const all = sortEvents(data?.events);
  const main = all.filter((e) => e.type !== "special");
  const special = all.filter((e) => e.type === "special");
  const shown = main.filter((e) => inFilter(e, filter) && `${e.title} ${e.hijri || ""} ${range(e)}`.includes(search.trim()));
  const ref = useReveal([all.length, filter, view]);

  const total = (type) => main.filter((e) => e.type === type).reduce((n, e) => n + duration(e), 0);
  // শেষ হওয়া দরস-পর্যায় পুরো, চলমানটার আজ পর্যন্ত (শুক্রবার বাদে)
  const darsDone = main.filter((e) => e.type === "dars" && e.start <= today)
    .reduce((n, e) => n + (endOf(e) < today ? duration(e) : Math.min(duration(e), duration({ ...e, end: today, days: "" }))), 0);

  if (data === undefined) return <div className={s.root}><p className={s.wrap}>লোড হচ্ছে…</p></div>;
  if (!data || !all.length) return <div className={s.root}><p className={s.wrap}>{data === false ? "ক্যালেন্ডার আনা যায়নি।" : "একাডেমিক ক্যালেন্ডার এখনো যোগ করা হয়নি।"}</p></div>;

  return (
    <div className={s.root} ref={ref}>
      <div className={s.wrap}>
        <div className={s.head}>
          <h1>একাডেমিক ক্যালেন্ডার</h1>
          <p>{data.title} · আজ {formatDate(today)}</p>
          {data.note && <span className={s.note}>{data.note}</span>}
        </div>

        <div className={s.summary} data-stagger>
          <Next label="পরবর্তী পরীক্ষা" event={nextExam(all, today)} today={today} empty="এ শিক্ষাবর্ষে আর পরীক্ষা নেই।" />
          <Next label="আগামী ইভেন্ট" event={nextEvent(all, today)} today={today} empty="আর কোনো ইভেন্ট নেই।" />
          <div className={s.panel}>
            <span className={s.badge}>শিক্ষাবর্ষের সারসংক্ষেপ</span>
            <div className={s.stats}>
              <div>মোট দরস দিন<b>{toBn(darsDone)} / {toBn(total("dars"))}</b></div>
              <div>পরীক্ষা দিন<b>{toBn(total("exam"))} দিন</b></div>
              <div>প্রস্তুতি দিন<b>{toBn(total("prep"))} দিন</b></div>
              <div>মোট ছুটি<b>{toBn(total("holiday"))} দিন</b></div>
            </div>
          </div>
        </div>

        <div className={s.toolbar}>
          {FILTERS.map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}
          <input type="search" placeholder="ইভেন্ট বা তারিখ খুঁজুন…" aria-label="খুঁজুন" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button type="button" onClick={() => setView(view === "grid" ? "list" : "grid")}>{view === "grid" ? "☰ তালিকা" : "▦ গ্রিড"}</button>
        </div>

        {!shown.length && <p>কিছু পাওয়া যায়নি।</p>}
        <div className={view === "grid" ? s.grid : s.list} data-stagger key={filter + view}>
          {shown.map((e) => {
            const [state, text] = status(e, today);
            return (
              <article key={e.id} className={`${s.card} ${s[state]}`}>
                <div className={s.row}><span className={`${s.badge} ${s[e.type]}`}>{TYPES[e.type]}</span><span className={s.status}>{text}</span></div>
                <h3>{e.title}</h3>
                {e.note && <p className={s.warn}>{e.note}</p>}
                <div className={s.dates}>
                  {e.hijri && <p>☾ হিজরী: <b>{e.hijri}</b></p>}
                  <p>▦ ঈসায়ী: <b>{range(e)}</b></p>
                </div>
                <div className={`${s.row} ${s.foot}`}><span>মোট সময়কাল:</span><b>{toBn(duration(e))} দিন</b></div>
              </article>
            );
          })}
        </div>

        {special.length > 0 && filter === "all" && (
          <div className={s.special}>
            <h2>অন্যান্য সরকারি ও বিশেষ ছুটিসমূহ</h2>
            <div>
              {special.map((e) => <p key={e.id}><small>{formatDate(e.start)}</small><b>{e.title}</b><span>{toBn(duration(e))} দিন</span></p>)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
