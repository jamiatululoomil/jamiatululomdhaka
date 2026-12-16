"use client";
import Link from "next/link";
import { safeUrl } from "@/lib/site.mjs";
import { toBn } from "@/lib/result.mjs";
import { IMAGES } from "@/lib/home-defaults";
import ResultSearch from "@/components/result-search";
import { useReveal, useGsap } from "./useReveal";
import { Arrow } from "./ui";
import s from "./home.module.css";

function Stats({ stats }) {
  const ref = useGsap((g, root) => {
    root.querySelectorAll("[data-count]").forEach((el) => {
      const o = { v: 0 };
      g.to(o, { v: Number(el.dataset.count), duration: 1.8, ease: "power2.out", onUpdate: () => (el.textContent = toBn(Math.round(o.v))), scrollTrigger: { trigger: el, start: "top 92%", once: true } });
    });
  }, [JSON.stringify(stats)]);
  return (
    <div ref={ref} className={`${s.grid} ${s.four}`}>
      {stats.map((x) => (
        <div key={x.id} className={`${s.card} ${s.stat}`}>
          <b {...(/^\d+$/.test(String(x.value)) && { "data-count": x.value })}>{toBn(x.value)}</b>
          <span>{x.label}</span>
        </div>
      ))}
    </div>
  );
}

export default function About({ site, home, teacherCount }) {
  const ref = useReveal([site.about, site.principalMessage]);
  // শিক্ষকের সংখ্যা সবসময় teachers কালেকশন থেকে গোনা হয়
  const stats = [
    ...(site.stats || []).filter((x) => !(teacherCount && String(x.label).includes("শিক্ষক"))),
    ...(teacherCount ? [{ id: "teachers", value: teacherCount, label: "শিক্ষক" }] : []),
  ];
  return (
    <div ref={ref} className={s.wrap}>
      <section className={s.about}>
        <div data-reveal>
          <span className={s.tag}>পরিচিতি</span>
          <h2>আমাদের পরিচিতি</h2>
          {site.about && <p className={s.lead}>{site.about.split(/\n{2,}/)[0]}</p>}
          <Link href="/about" className={s.btn}>আরও পড়ুন <Arrow /></Link>
        </div>
        <div className={s.photo} data-reveal><img src={safeUrl(home.aboutImage) || IMAGES.about} alt="" /></div>
      </section>

      {stats.length > 0 && <section><Stats stats={stats} /></section>}

      <section className={s.quick} data-stagger>
        <Link href="/admission" className={`${s.card} ${s.big}`}>
          <h2>ভর্তি {site.admissionSession ? `— ${toBn(site.admissionSession)}` : ""}</h2>
          <p>{site.admissionOpen ? "অনলাইনে আবেদন চলছে।" : "এখন ভর্তি আবেদন বন্ধ আছে।"}</p>
          {site.admissionOpen && site.admissionDeadline && <p>শেষ তারিখ: {site.admissionDeadline}</p>}
          <Arrow />
        </Link>
        <Link href="/result" className={s.card}><h3>পরীক্ষার ফলাফল</h3><p>রোল দিয়ে ফলাফল দেখুন।</p><Arrow /></Link>
        <Link href="#donate" className={`${s.card} ${s.lime}`}><h3>দান ও সহযোগিতা</h3><p>দ্বীনি শিক্ষার প্রসারে অংশ নিন।</p><Arrow /></Link>
      </section>

      <section className={`${s.card} ${s.result}`} data-reveal>
        <h2>ফলাফল খুঁজুন</h2>
        <ResultSearch compact />
      </section>

      {site.principalMessage && (
        <blockquote className={`${s.card} ${s.quote}`} data-reveal>
          <p>{site.principalMessage.length > 320 ? `${site.principalMessage.slice(0, 320)}…` : site.principalMessage}</p>
          <cite>{[site.principalName, site.principalTitle].filter(Boolean).join(", ")}</cite>
        </blockquote>
      )}
    </div>
  );
}
