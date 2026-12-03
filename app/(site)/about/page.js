"use client";
import { PageHead, Paragraphs, useSite } from "@/components/site";

export default function About() {
  const site = useSite();
  const empty = !site.about && !site.mission && !site.vision && !site.principalMessage;
  return (
    <>
      <PageHead title="পরিচিতি" lead={site.name} />
      <div className="wrap section">
        {empty && <p className="muted">পরিচিতির লেখা শীঘ্রই যোগ করা হবে।</p>}
        {site.about && <Paragraphs text={site.about} />}
        {(site.mission || site.vision) && (
          <div className="defs" style={{ marginTop: 28 }}>
            {site.mission && <div><h3>আমাদের লক্ষ্য</h3><Paragraphs text={site.mission} /></div>}
            {site.vision && <div><h3>আমাদের স্বপ্ন</h3><Paragraphs text={site.vision} /></div>}
          </div>
        )}
        {site.principalMessage && (
          <div className="quote" style={{ marginTop: 36 }}>
            <h2>{site.principalTitle || "মুহতামিমের বাণী"}</h2>
            <Paragraphs text={site.principalMessage} />
            {site.principalName && <cite>{site.principalName}</cite>}
          </div>
        )}
      </div>
    </>
  );
}
