"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { getNotices } from "@/lib/content";
import { toBn } from "@/lib/result.mjs";
import { Paragraphs, useSite } from "@/components/site";
import ResultSearch from "@/components/result-search";

export default function Home() {
  const site = useSite();
  const [notices, setNotices] = useState(null);
  useEffect(() => { getNotices().then((n) => setNotices(n.slice(0, 5))).catch(() => setNotices([])); }, []);

  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div className="hero-copy">
            <p className="bismillah" lang="ar" dir="rtl">بسم الله الرحمن الرحيم</p>
            <h1>{site.heroTitle || site.name}</h1>
            <p>{site.heroSubtitle || site.tagline}</p>
            <div className="hero-actions">
              {site.admissionOpen && <Link href="/admission" className="btn gold">ভর্তির আবেদন করুন</Link>}
              <Link href="/about" className="btn ghost">মাদরাসার পরিচিতি</Link>
            </div>
          </div>
          <div className="arch">
            <h2>পরীক্ষার ফলাফল</h2>
            <ResultSearch compact />
          </div>
        </div>
      </section>

      {site.stats.length > 0 && (
        <div className="stats">
          {site.stats.map((s) => <div key={s.id}><b>{toBn(s.value)}</b><span>{s.label}</span></div>)}
        </div>
      )}

      <section className="section">
        <div className="wrap two">
          <div>
            <div className="section-head"><h2>সর্বশেষ নোটিশ</h2><Link href="/notices">সব নোটিশ</Link></div>
            {notices === null && <p className="muted">লোড হচ্ছে…</p>}
            {notices?.length === 0 && <p className="muted">এখনো কোনো নোটিশ দেওয়া হয়নি।</p>}
            {notices?.length > 0 && (
              <div className="news">
                {notices.map((n) => (
                  <Link key={n.id} href="/notices">
                    <time>{toBn(n.date)}</time>
                    <span><b>{n.title}</b>{n.pinned && <span className="pin">গুরুত্বপূর্ণ</span>}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
          <div className="admit-box">
            <h2>ভর্তি {site.admissionSession ? `— ${toBn(site.admissionSession)}` : ""}</h2>
            {site.admissionOpen ? (
              <>
                <p>অনলাইনে আবেদন করুন। মাদরাসা থেকে মোবাইলে যোগাযোগ করা হবে।</p>
                {site.admissionDeadline && <p>শেষ তারিখ: <b>{site.admissionDeadline}</b></p>}
                <Link href="/admission" className="btn gold">আবেদন ফর্ম খুলুন</Link>
              </>
            ) : (
              <p>এখন ভর্তি আবেদন বন্ধ আছে। নতুন ভর্তি শুরু হলে নোটিশে জানানো হবে।</p>
            )}
          </div>
        </div>
      </section>

      {(site.about || site.principalMessage) && (
        <section className="section tint">
          <div className="wrap two">
            {site.about && (
              <div>
                <h2>আমাদের পরিচিতি</h2>
                <p className="prose">{site.about.split(/\n{2,}/)[0]}</p>
                <Link href="/about">আরও পড়ুন</Link>
              </div>
            )}
            {site.principalMessage && (
              <blockquote className="quote" style={{ margin: 0 }}>
                <p className="prose">{site.principalMessage.length > 320 ? `${site.principalMessage.slice(0, 320)}…` : site.principalMessage}</p>
                <cite>{site.principalName}{site.principalName && site.principalTitle ? ", " : ""}{site.principalTitle}</cite>
              </blockquote>
            )}
          </div>
        </section>
      )}

      {site.courses.length > 0 && (
        <section className="section">
          <div className="wrap">
            <div className="section-head"><h2>শিক্ষা কার্যক্রম</h2><Link href="/academics">বিস্তারিত</Link></div>
            <div className="defs">
              {site.courses.slice(0, 6).map((c) => <div key={c.id}><h3>{c.name}</h3><p className="prose">{c.desc}</p></div>)}
            </div>
          </div>
        </section>
      )}

      {(site.address || site.phone) && (
        <section className="section rule">
          <div className="wrap section-head">
            <div>
              <h2>যোগাযোগ</h2>
              <p style={{ margin: 0 }}>{site.address}</p>
            </div>
            <Link href="/contact" className="btn secondary">যোগাযোগের তথ্য</Link>
          </div>
        </section>
      )}
    </>
  );
}
