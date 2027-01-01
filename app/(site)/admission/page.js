"use client";
import { useState } from "react";
import { PageHead, Paragraphs, useSite } from "@/components/site";
import { toBn } from "@/lib/result.mjs";
import AdmissionForm from "@/components/admission-form";
import AdmissionChecker from "@/components/AdmissionChecker";

export default function Admission() {
  const site = useSite();
  const [choice, setChoice] = useState({ eligible: false });
  // ফর্মটি শুধু লুকানো হয়, তাই জামাত বদলালে লেখা তথ্য মুছে যায় না।
  return (
    <>
      <PageHead title="ভর্তি" lead={site.admissionSession ? `শিক্ষাবর্ষ ${toBn(site.admissionSession)}` : "অনলাইনে ভর্তির আবেদন"} />
      <div className="wrap section two">
        <div className="no-print">
          <h2>ভর্তির তথ্য</h2>
          {site.admissionDeadline && <p>আবেদনের শেষ তারিখ: <b>{site.admissionDeadline}</b></p>}
          <Paragraphs text={site.admissionInfo} />
          {site.admissionRequirements.length > 0 && (
            <>
              <h3 style={{ marginTop: 18 }}>যা যা লাগবে</h3>
              <ul className="checklist">{site.admissionRequirements.map((r, i) => <li key={i}>{r}</li>)}</ul>
            </>
          )}
          {!site.admissionInfo && !site.admissionRequirements.length && <p className="muted">ভর্তির শর্ত ও নিয়ম সরাসরি মাদরাসায় জেনে নিন।</p>}
        </div>
        <div>
          <div className="no-print" style={{ marginBottom: 18 }}>
            <h2>জামাত ও বয়স যাচাই</h2>
            <AdmissionChecker onChange={setChoice} />
          </div>
          <div style={{ display: choice.eligible ? undefined : "none" }}>
            <h2 className="no-print">আবেদন ফর্ম</h2>
            <AdmissionForm choice={choice} />
          </div>
        </div>
      </div>
    </>
  );
}
