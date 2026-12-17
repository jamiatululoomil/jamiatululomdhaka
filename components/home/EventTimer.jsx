"use client";
import { formatDate, nextEvent, startAt, todayDhaka } from "@/lib/calendar";
import CountdownCard, { useNow } from "./CountdownCard";

// হোম পেজের টাইমার ২: পরবর্তী ইভেন্ট, দরস বা ছুটি
export default function EventTimer({ events }) {
  const now = useNow();
  const event = now && nextEvent(events, todayDhaka(now));
  if (!event) return null;
  return <CountdownCard title={event.title} note={[event.hijri, formatDate(event.start)].filter(Boolean).join(" · ")} target={startAt(event.start)} now={now} />;
}
