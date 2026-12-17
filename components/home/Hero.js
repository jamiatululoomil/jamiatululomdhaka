"use client";
import Link from "next/link";
import { safeUrl } from "@/lib/site.mjs";
import { IMAGES } from "@/lib/home-defaults";
import { useGsap } from "./useReveal";
import { Arrow } from "./ui";
import s from "./home.module.css";
import ExamTimer from "./ExamTimer";
import EventTimer from "./EventTimer";

export default function Hero({ site, home }) {
  const events = home.calendar?.events || [];
  const ticker = (site.courses || []).map((c) => c.name);
  const ref = useGsap((g, root) => {
    g.from(root.querySelectorAll("[data-intro]"), { y: 60, opacity: 0, duration: 0.8, stagger: 0.12, ease: "power3.out", clearProps: "all" });
    g.to(root.querySelector("[data-parallax]"), { yPercent: -12, ease: "none", scrollTrigger: { trigger: root, start: "top top", end: "bottom top", scrub: true } });
    const track = root.querySelector("[data-ticker]");
    if (track) g.to(track, { xPercent: -50, duration: 30, ease: "none", repeat: -1 });
  }, [events.length, ticker.length]);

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
      {events.length > 0 && (
        <div className={`${s.wrap} ${s.countdowns}`}>
          <div data-intro><ExamTimer events={events} /></div>
          <div data-intro><EventTimer events={events} /></div>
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
