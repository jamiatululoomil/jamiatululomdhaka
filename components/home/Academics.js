"use client";
import { useState } from "react";
import Link from "next/link";
import { safeUrl } from "@/lib/site.mjs";
import { toBn } from "@/lib/result.mjs";
import { IMAGES } from "@/lib/home-defaults";
import { useReveal } from "./useReveal";
import { Arrow, Head } from "./ui";
import s from "./home.module.css";

export default function Academics({ courses = [], features = [], deptImage }) {
  const [active, setActive] = useState(0);
  const ref = useReveal([courses.length, features.length]);
  const current = courses[active] || courses[0];
  return (
    <div ref={ref} className={s.wrap}>
      {courses.length > 0 && (
        <section>
          <Head tag="শিক্ষাক্রম" title="শিক্ষাক্রম পরিচিতি" />
          <div className={`${s.grid} ${s.four}`} data-stagger>
            {courses.slice(0, 4).map((c, i) => (
              <Link key={c.id} href="/academics" className={`${s.card} ${s.course}`}>
                <small>({toBn(i + 1)})</small><h3>{c.name}</h3><p>{c.desc}</p><Arrow />
              </Link>
            ))}
          </div>
        </section>
      )}
      {features.length > 0 && (
        <section className={s.cream}>
          <Head tag="বৈশিষ্ট্য" title="জামিয়ার বৈশিষ্ট্যসমূহ" />
          <div className={`${s.grid} ${s.three}`} data-stagger>
            {features.map((f, i) => (
              <div key={i} className={s.card}><span className={s.icon}>{f.icon}</span><h3>{f.title}</h3><p>{f.text}</p></div>
            ))}
          </div>
        </section>
      )}
      {current && (
        <section>
          <Head tag="বিভাগ" title="আমাদের শিক্ষা বিভাগসমূহ" />
          <div className={s.dept} data-reveal>
            <div>
              {courses.map((c, i) => (
                <button key={c.id} type="button" className={s.tab} aria-pressed={c === current} onClick={() => setActive(i)}>
                  {c.name}<span>→</span>
                </button>
              ))}
            </div>
            <div className={s.card}>
              <div className={s.wide}><img src={safeUrl(current.image) || safeUrl(deptImage) || IMAGES.dept} alt="" /></div>
              <h3>{current.name}</h3><p>{current.desc}</p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
