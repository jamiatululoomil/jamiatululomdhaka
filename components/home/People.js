"use client";
import { useState } from "react";
import { safeUrl } from "@/lib/site.mjs";
import { toBn } from "@/lib/result.mjs";
import { useReveal } from "./useReveal";
import { Head } from "./ui";
import s from "./home.module.css";

const HONORIFIC = /^(মাওলানা|মুফতি|মাও\.|হাফেজ|ক্বারী|মাস্টার)\s+/;

export default function People({ leaders = [], history = [], teachers }) {
  const [all, setAll] = useState(false);
  const list = teachers || [];
  const shown = all ? list : list.slice(0, 10);
  const ref = useReveal([leaders.length, history.length, list.length, all]);
  return (
    <div ref={ref} className={s.wrap}>
      {leaders.length > 0 && (
        <section className={s.cream}>
          <Head tag="পরিচালনা" title="আমাদের পরিচালনা ও শায়খবৃন্দ" />
          <div className={`${s.grid} ${s.four}`} data-stagger>
            {leaders.map((l, i) => (
              <div key={i} className={`${s.card} ${s.leader}`}>
                <b>{toBn(i + 1)}</b><div><small>{l.role}</small><h3>{l.name}</h3></div>
              </div>
            ))}
          </div>
        </section>
      )}
      {history.length > 0 && (
        <section>
          <Head tag="পথচলা" title="আমাদের ক্যাম্পাসের ইতিহাস" />
          <div className={s.timeline}>
            {history.map((h, i) => <div key={i} className={s.card} data-reveal><h3>{h.title}</h3><p>{h.text}</p></div>)}
          </div>
        </section>
      )}
      <section className={s.cream}>
        <Head tag="শিক্ষকমণ্ডলী" title="আমাদের উস্তাদগণ">
          {list.length > 0 && <span className={s.count}>মোট {toBn(list.length)} জন</span>}
        </Head>
        {teachers === null && <p>লোড হচ্ছে…</p>}
        {teachers !== null && !list.length && <p>শিক্ষকের তালিকা এখনো যোগ করা হয়নি।</p>}
        <div className={s.teachers} data-stagger key={shown.length}>
          {shown.map((t) => (
            <div key={t.id} className={s.card}>
              <div className={s.avatar}>
                {safeUrl(t.photo) ? <img src={safeUrl(t.photo)} alt={t.name} /> : String(t.name).replace(HONORIFIC, "").match(/\p{L}\p{M}*/u)?.[0]}
              </div>
              <h3>{t.name}</h3><p>{t.designation}</p>
            </div>
          ))}
        </div>
        {list.length > 10 && (
          <button type="button" className={`${s.btn} ${s.more}`} onClick={() => setAll(!all)}>{all ? "কম দেখুন" : "সকল উস্তাদ দেখুন"}</button>
        )}
      </section>
    </div>
  );
}
