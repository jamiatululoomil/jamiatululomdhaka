"use client";
import { useEffect, useState } from "react";
import { getNotices } from "@/lib/content";
import { toBn } from "@/lib/result.mjs";
import { PageHead, Paragraphs } from "@/components/site";

export default function Notices() {
  const [list, setList] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { getNotices().then(setList).catch(() => { setList([]); setFailed(true); }); }, []);
  return (
    <>
      <PageHead title="নোটিশ" lead="মাদরাসার সর্বশেষ ঘোষণা। বিস্তারিত দেখতে নোটিশে চাপ দিন।" />
      <div className="wrap section">
        {list === null && <p className="muted">লোড হচ্ছে…</p>}
        {failed && <p className="msg error">নোটিশ আনা যায়নি। Firebase Rules প্রকাশ করা আছে কিনা দেখুন।</p>}
        {list?.length === 0 && !failed && <p className="muted">এখনো কোনো নোটিশ দেওয়া হয়নি।</p>}
        <div className="news">
          {list?.map((n) => (
            <details key={n.id}>
              <summary>
                <time>{toBn(n.date)}</time>
                <span>{n.title}{n.pinned && <span className="pin">গুরুত্বপূর্ণ</span>}</span>
              </summary>
              <div><Paragraphs text={n.body} /></div>
            </details>
          ))}
        </div>
      </div>
    </>
  );
}
