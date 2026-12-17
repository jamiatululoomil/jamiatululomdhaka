"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { toBn } from "@/lib/result.mjs";
import s from "./timer.module.css";

export function useNow() {
  const [now, setNow] = useState(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export default function CountdownCard({ title, note, target, now, tone = "blue" }) {
  const left = Math.max(0, Math.floor((target - now) / 1000));
  const units = [["দিন", left / 86400], ["ঘণ্টা", (left / 3600) % 24], ["মিনিট", (left / 60) % 60], ["সেকেন্ড", left % 60]];
  return (
    <Link href="/calendar" className={s.card}>
      <div className={s.top}>
        <h3 className={s[tone]}>{title}</h3>
        <span className={s.pill}>{left ? "আর বাকি" : "চলছে"}</span>
      </div>
      <p>{note}</p>
      <div className={s.units}>
        {units.map(([label, v]) => <div key={label}><b>{toBn(String(Math.floor(v)).padStart(2, "0"))}</b><small>{label}</small></div>)}
      </div>
    </Link>
  );
}
