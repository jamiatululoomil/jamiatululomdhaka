"use client";
import { PageHead, useSite } from "@/components/site";
import { safeUrl, telLink, waLink } from "@/lib/site.mjs";
import { toBn } from "@/lib/result.mjs";

export default function Contact() {
  const site = useSite();
  const map = safeUrl(site.mapUrl), fb = safeUrl(site.facebook), yt = safeUrl(site.youtube), wa = waLink(site.whatsapp);
  const any = site.address || site.phone || site.email || site.hours || wa || map || fb || yt;
  return (
    <>
      <PageHead title="যোগাযোগ" lead={site.name} />
      <div className="wrap section">
        {!any && <p className="muted">যোগাযোগের তথ্য শীঘ্রই যোগ করা হবে।</p>}
        <dl className="contact-list">
          {site.address && <div><dt>ঠিকানা</dt><dd style={{ whiteSpace: "pre-line" }}>{site.address}</dd></div>}
          {site.phone && <div><dt>মোবাইল</dt><dd><a href={telLink(site.phone)}>{toBn(site.phone)}</a></dd></div>}
          {site.email && <div><dt>ইমেইল</dt><dd><a href={`mailto:${site.email}`}>{site.email}</a></dd></div>}
          {site.hours && <div><dt>অফিস সময়</dt><dd style={{ whiteSpace: "pre-line" }}>{site.hours}</dd></div>}
        </dl>
        <p className="row" style={{ marginTop: 24 }}>
          {wa && <a className="btn" href={wa} target="_blank" rel="noopener noreferrer">হোয়াটসঅ্যাপে লিখুন</a>}
          {map && <a className="btn secondary" href={map} target="_blank" rel="noopener noreferrer">ম্যাপে দেখুন</a>}
          {fb && <a className="btn secondary" href={fb} target="_blank" rel="noopener noreferrer">ফেসবুক</a>}
          {yt && <a className="btn secondary" href={yt} target="_blank" rel="noopener noreferrer">ইউটিউব</a>}
        </p>
      </div>
    </>
  );
}
