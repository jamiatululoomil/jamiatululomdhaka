"use client";
import { PageHead, Paragraphs, useSite } from "@/components/site";

export default function Academics() {
  const site = useSite();
  return (
    <>
      <PageHead title="শিক্ষা কার্যক্রম" lead="বিভাগ, জামাত ও সুযোগ-সুবিধা" />
      <div className="wrap section">
        {!site.courses.length && !site.facilities.length && <p className="muted">শিক্ষা কার্যক্রমের তথ্য শীঘ্রই যোগ করা হবে।</p>}
        {site.courses.length > 0 && (
          <>
            <h2>বিভাগ ও জামাত</h2>
            <div className="defs">
              {site.courses.map((c) => <div key={c.id}><h3>{c.name}</h3><Paragraphs text={c.desc} /></div>)}
            </div>
          </>
        )}
        {site.facilities.length > 0 && (
          <>
            <h2 style={{ marginTop: 40 }}>সুযোগ-সুবিধা</h2>
            <div className="defs">
              {site.facilities.map((c) => <div key={c.id}><h3>{c.name}</h3><Paragraphs text={c.desc} /></div>)}
            </div>
          </>
        )}
      </div>
    </>
  );
}
