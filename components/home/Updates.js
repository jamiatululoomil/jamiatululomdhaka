"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { getGallery, getGalleryFull, getNotices } from "@/lib/content";
import { toBn } from "@/lib/result.mjs";
import { IMAGES } from "@/lib/home-defaults";
import { useReveal } from "./useReveal";
import { Head } from "./ui";
import s from "./home.module.css";

export default function Updates() {
  const [notices, setNotices] = useState(null);
  const [photos, setPhotos] = useState(null);
  const [big, setBig] = useState("");
  useEffect(() => {
    getNotices().then((n) => setNotices(n.slice(0, 5))).catch(() => setNotices([]));
    getGallery().then((p) => setPhotos(p.slice(0, 8))).catch(() => setPhotos([]));
  }, []);
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && setBig("");
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  const ref = useReveal([notices?.length, photos?.length]);

  const demo = photos?.length === 0;
  const items = demo ? IMAGES.gallery.map((thumb) => ({ id: thumb, thumb })) : photos || [];
  const open = async (p) => {
    setBig(p.thumb);
    if (!demo) {
      const full = await getGalleryFull(p.id).catch(() => "");
      if (full) setBig((cur) => (cur ? full : ""));
    }
  };

  return (
    <div ref={ref} className={s.wrap}>
      <section>
        <Head tag="নোটিশ বোর্ড" title="সাম্প্রতিক নোটিশ"><Link href="/notices" className={s.count}>সব নোটিশ</Link></Head>
        {notices === null && <p>লোড হচ্ছে…</p>}
        {notices?.length === 0 && <p>এখনো কোনো নোটিশ দেওয়া হয়নি।</p>}
        <div className={`${s.grid} ${s.two}`} data-stagger key={notices?.length}>
          {notices?.map((n) => (
            <Link key={n.id} href="/notices" className={`${s.card} ${s.notice}`}>
              <i className={s.arrow} aria-hidden="true">•</i>
              <div><h3>{n.title}{n.pinned && <em>গুরুত্বপূর্ণ</em>}</h3><small>{toBn(n.date)}</small></div>
            </Link>
          ))}
        </div>
      </section>
      <section>
        <Head tag="গ্যালারি" title="আমাদের ক্যাম্পাস">
          {demo ? <span className={s.count}>প্রতীকী ছবি</span> : <Link href="/gallery" className={s.count}>সব ছবি</Link>}
        </Head>
        <div className={s.gallery} data-stagger key={items.length}>
          {items.map((p) => (
            <button key={p.id} type="button" className={s.shot} onClick={() => open(p)} aria-label={p.caption || "ছবি বড় করে দেখুন"}>
              <img src={p.thumb} alt={p.caption || ""} loading="lazy" />
            </button>
          ))}
        </div>
      </section>
      {big && <div className={s.lightbox} onClick={() => setBig("")}><img src={big} alt="" /></div>}
    </div>
  );
}
