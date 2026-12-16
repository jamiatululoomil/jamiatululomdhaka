"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { safeUrl } from "@/lib/site.mjs";
import { toBn } from "@/lib/result.mjs";
import { IMAGES } from "@/lib/home-defaults";
import { useGsap } from "./useReveal";
import { Arrow } from "./ui";
import s from "./home.module.css";

function Countdown({ title, note, date }) {
  const [now, setNow] = useState(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = now === null ? 0 : Math.max(0, Math.floor((new Date(date) - now) / 1000)) || 0;
  const units = [["দিন", left / 86400], ["ঘণ্টা", (left / 3600) % 24], ["মিনিট", (left / 60) % 60], ["সেকেন্ড", left % 60]];
  return (
    <div className={s.countdown}>
      <h3>{title}</h3>
      <small>{note}</small>
      <div className={s.units}>
        {units.map(([label, v]) => <div key={label}><b>{toBn(String(Math.floor(v)).padStart(2, "0"))}</b>{label}</div>)}
      </div>
    </div>
  );
}

export default function Hero({ site, home }) {
  const countdowns = home.countdowns || [];
  const ticker = (site.courses || []).map((c) => c.name);
  const ref = useGsap((g, root) => {
    g.from(root.querySelectorAll("[data-intro]"), { y: 60, opacity: 0, duration: 0.8, stagger: 0.12, ease: "power3.out", clearProps: "all" });
    g.to(root.querySelector("[data-parallax]"), { yPercent: -12, ease: "none", scrollTrigger: { trigger: root, start: "top top", end: "bottom top", scrub: true } });
    const track = root.querySelector("[data-ticker]");
    if (track) g.to(track, { xPercent: -50, duration: 30, ease: "none", repeat: -1 });
  }, [countdowns.length, ticker.length]);

  return (
    <div ref={ref}>
      <header className={s.hero}>
        <img data-parallax src={safeUrl(home.heroImage) || IMAGES.hero} alt="" />
        <div>
          {site.tagline && <span className={s.badge} data-intro>{site.tagline}</span>}
          <h1 data-intro>{site.heroTitle || site.name}</h1>
          {site.heroSubtitle && <p data-intro>{site.heroSubtitle}</p>}
          <div className={s.actions} data-intro>
            <Link href="/about" className={`${s.btn} ${s.btnLight}`}>পরিচিতি <Arrow /></Link>
            {site.admissionOpen && <Link href="/admission" className={s.btn}>ভর্তির আবেদন <Arrow /></Link>}
          </div>
        </div>
      </header>
      {countdowns.length > 0 && (
        <div className={`${s.wrap} ${s.countdowns}`}>
          {countdowns.map((c, i) => <div key={i} data-intro><Countdown {...c} /></div>)}
        </div>
      )}
      {ticker.length > 0 && (
        <div className={s.ticker} aria-hidden="true">
          <div data-ticker>{[...ticker, ...ticker, ...ticker, ...ticker].map((t, i) => <span key={i}>✦ {t}</span>)}</div>
        </div>
      )}
    </div>
  );
}
