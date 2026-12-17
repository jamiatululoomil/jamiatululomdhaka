"use client";
import { formatDate, nextExam, startAt, todayDhaka } from "@/lib/calendar";
import CountdownCard, { useNow } from "./CountdownCard";

// হোম পেজের টাইমার ১: পরবর্তী পরীক্ষা
export default function ExamTimer({ events }) {
  const now = useNow();
  const exam = now && nextExam(events, todayDhaka(now));
  if (!exam) return null;
  return <CountdownCard tone="gold" title={exam.title} note={[exam.hijri, formatDate(exam.start)].filter(Boolean).join(" · ")} target={startAt(exam.start)} now={now} />;
}
