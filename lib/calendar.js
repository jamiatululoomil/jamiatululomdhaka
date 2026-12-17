import { doc, getDoc } from "firebase/firestore";
import { db } from "./firebase";
import { saveSite } from "./content";

// ক্যালেন্ডার site/main ডকুমেন্টের calendar field-এ থাকে, তাই নতুন Firestore Rules লাগে না
export const getCalendar = async () => (await getDoc(doc(db, "site", "main"))).data()?.calendar || null;
export const saveCalendar = (calendar) => saveSite({ calendar });

export const TYPES = { event: "ইভেন্ট", dars: "দরস", prep: "পরীক্ষার প্রস্তুতি", exam: "পরীক্ষা", holiday: "ছুটি", special: "সরকারি ও বিশেষ ছুটি" };

const DAY = 86400000;
const utc = (d) => new Date(`${d}T00:00:00Z`);
export const todayDhaka = (now = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(now);
export const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / DAY);
export const startAt = (d) => new Date(`${d}T00:00:00+06:00`).getTime();
export const endOf = (e) => e.end || e.start;
export const formatDate = (d) => new Intl.DateTimeFormat("bn-BD", { timeZone: "UTC", day: "numeric", month: "long", weekday: "long" }).format(utc(d));
export const range = (e) => (endOf(e) === e.start ? formatDate(e.start) : `${formatDate(e.start)} থেকে ${formatDate(endOf(e))}`);

// হাতে দিন সংখ্যা না দিলে গুনে নেয়; দরস ও প্রস্তুতিতে শুক্রবার বাদ যায়
export function duration(e) {
  if (e.days !== "" && e.days != null) return Number(e.days);
  let n = 0;
  for (let t = utc(e.start).getTime(); t <= utc(endOf(e)).getTime(); t += DAY)
    if (!["dars", "prep"].includes(e.type) || new Date(t).getUTCDay() !== 5) n++;
  return n;
}

export const sortEvents = (list = []) => [...list].filter((e) => e.start && e.title).sort((a, b) => a.start.localeCompare(b.start));
export const nextExam = (events, today) => sortEvents(events).find((e) => e.type === "exam" && endOf(e) >= today);
export const nextEvent = (events, today) => sortEvents(events).find((e) => !["exam", "special"].includes(e.type) && e.start > today);

const row = (type, title, start, end, days, hijri, note = "") => ({ id: `${type}-${start}`, type, title, start, end, days, hijri, note });

export const SAMPLE_CALENDAR = {
  title: "১৪৪৭-৪৮ হিজরী / ২০২৬-২৭ ঈসায়ী",
  note: "তৃতীয় পার্বিক পরীক্ষার সময়সূচী বেফাক রুটিন অনুযায়ী পরিবর্তনযোগ্য।",
  events: [
    row("event", "ইফতিতাহি মজলিস", "2026-04-02", "2026-04-02", 1, "১৩ শাওয়াল"),
    row("dars", "দরস (১ম পর্যায়)", "2026-04-04", "2026-05-24", 44, "১৫ শাওয়াল থেকে ৬ জিলহজ"),
    row("holiday", "ঈদুল আজহা উপলক্ষে ছুটি", "2026-05-25", "2026-06-08", 15, "৭ জিলহজ থেকে ২১ জিলহজ"),
    row("dars", "দরস (২য় পর্যায়)", "2026-06-09", "2026-07-06", 24, "২২ জিলহজ থেকে ২০ মহররম"),
    row("special", "আশুরা", "2026-06-26", "2026-06-26", 0, ""),
    row("prep", "১ম পার্বিক পরীক্ষার প্রস্তুতি", "2026-07-07", "2026-07-13", 6, "২১ মহররম থেকে ২৭ মহররম"),
    row("exam", "১ম পার্বিক পরীক্ষা", "2026-07-14", "2026-07-22", 9, "২৮ মহররম থেকে ৭ সফর"),
    row("event", "১ম পার্বিক ফল প্রকাশ", "2026-07-23", "2026-07-23", 1, "৮ সফর"),
    row("holiday", "১ম পার্বিক পরবর্তী ছুটি", "2026-07-25", "2026-07-30", 6, "১০ সফর থেকে ১৫ সফর"),
    row("dars", "দরস (৩য় পর্যায়)", "2026-08-01", "2026-10-04", 55, "১৭ সফর থেকে ২১ রবিউস সানী"),
    row("special", "জুলাই গণঅভ্যুত্থান দিবস", "2026-08-05", "2026-08-05", 1, ""),
    row("prep", "২য় পার্বিক পরীক্ষার প্রস্তুতি", "2026-10-05", "2026-10-11", 6, "২২ রবিউস সানী থেকে ২৮ রবিউস সানী"),
    row("exam", "২য় পার্বিক পরীক্ষা", "2026-10-12", "2026-10-20", 9, "২৯ রবিউস সানী থেকে ৮ জুমাদাল উলা"),
    row("event", "২য় পার্বিক ফল প্রকাশ", "2026-10-21", "2026-10-21", 1, "৯ জুমাদাল উলা"),
    row("holiday", "২য় পার্বিক পরবর্তী ছুটি", "2026-10-22", "2026-10-29", 8, "১০ জুমাদাল উলা থেকে ১৭ জুমাদাল উলা"),
    row("dars", "দরস (৪র্থ পর্যায়)", "2026-10-31", "2026-12-24", 47, "১৯ জুমাদাল উলা থেকে ৭/১৪ রজব", "তাকমীল ও বেফাকভুক্ত জামায়াত ১৭ ডিসেম্বর পর্যন্ত"),
    row("special", "বিজয় দিবস", "2026-12-16", "2026-12-16", 1, ""),
    row("prep", "৩য় পার্বিক পরীক্ষার প্রস্তুতি", "2026-12-19", "2027-01-09", 22, "৯/১৬ রজব থেকে ৩০ রজব", "শুরু ১৯/২৬ ডিসেম্বর (জামাত অনুযায়ী)"),
    row("exam", "৩য় পার্বিক পরীক্ষা (বার্ষিক)", "2027-01-10", "2027-01-19", 10, "১ শাবান থেকে ১০ শাবান"),
    row("event", "বার্ষিক পরীক্ষার ফলাফল", "2027-01-20", "2027-01-20", 1, "১১ শাবান"),
    row("event", "নতুন সেশনের ভর্তি কার্যপ্রক্রিয়া", "2027-01-20", "2027-01-21", 2, "১১-১২ শাবান"),
    row("holiday", "শিক্ষাবর্ষ সমাপ্তি ছুটি", "2027-01-23", "2027-01-23", 1, "১৪ শাবান"),
  ].map((e, i) => ({ ...e, id: `s${i}` })),
};
