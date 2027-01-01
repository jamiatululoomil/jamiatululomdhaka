"use client";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { PageHead, Paragraphs, useSite } from "@/components/site";
import { loadAdmission } from "@/lib/admission";
import { toBn } from "@/lib/result.mjs";
import AdmissionForm from "@/components/admission-form";
import AdmissionChecker from "@/components/AdmissionChecker";

export default function Admission() {
  const site = useSite();
  const [choice, setChoice] = useState({ eligible: false });
  const [admission, setAdmission] = useState({ fees: null, rooms: [] });

  const pageRef = useRef(null);
  const formWrapRef = useRef(null);

  // অ্যাডমিন থেকে সংরক্ষিত ফি ও কক্ষ নম্বর (নির্দেশনা ২) লোড
  useEffect(() => {
    let active = true;
    loadAdmission()
      .then((data) => {
        if (active && data) {
          setAdmission({
            fees: data.fees || null,
            rooms: Array.isArray(data.rooms) ? data.rooms : [],
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // প্রাথমিক GSAP এন্ট্রান্স অ্যানিমেশন
  useEffect(() => {
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || !pageRef.current) return;

    const ctx = gsap.context(() => {
      gsap.from(".adm-reveal", {
        y: 18,
        opacity: 0,
        duration: 0.55,
        stagger: 0.08,
        ease: "power2.out",
        clearProps: "transform,opacity",
      });
    }, pageRef);

    return () => ctx.revert();
  }, []);

  // যোগ্য হলে আবেদন ফর্মের স্মুথ রিভিল (DOM আনমাউন্ট না করেই)
  useEffect(() => {
    if (!choice.eligible || !formWrapRef.current) return;
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        formWrapRef.current,
        { y: 16, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.45, ease: "power2.out", clearProps: "transform,opacity" }
      );
    }, formWrapRef);

    return () => ctx.revert();
  }, [choice.eligible]);

  const hasFees =
    admission.fees &&
    (admission.fees.admissionFee || admission.fees.monthlyFee || admission.fees.monthlyNote);
  const hasRooms = admission.rooms.length > 0;

  return (
    <div ref={pageRef}>
      <PageHead
        title="ভর্তি"
        lead={site.admissionSession ? `শিক্ষাবর্ষ ${toBn(site.admissionSession)}` : "অনলাইনে ভর্তির আবেদন"}
      />

      {/* ধাপ নির্দেশক (UI/UX) */}
      <div className="wrap no-print" style={{ marginTop: 16 }}>
        <div
          className="adm-reveal"
          style={{
            display: "flex",
            gap: 10,
            flexWrap: "wrap",
            alignItems: "center",
            padding: "10px 14px",
            borderRadius: 12,
            border: "1px solid #e2e8f0",
            background: "#f8fafc",
            fontSize: 14,
          }}
        >
          <span style={{ fontWeight: 600, color: "#0f766e" }}>১. নির্দেশনা ও ফি</span>
          <span className="muted">→</span>
          <span style={{ fontWeight: 600, color: choice.eligible ? "#0f766e" : "#334155" }}>
            ২. জামাত ও বয়স যাচাই
          </span>
          <span className="muted">→</span>
          <span style={{ fontWeight: choice.eligible ? 700 : 500, color: choice.eligible ? "#0f766e" : "#94a3b8" }}>
            ৩. আবেদন ফর্ম {choice.eligible ? "(খোলা)" : "(যাচাইয়ের পর)"}
          </span>
        </div>
      </div>

      <div className="wrap section two" style={{ alignItems: "start", gap: 24 }}>
        {/* বাম কলাম: তথ্য, ফি ও নির্দেশনা ২ */}
        <div className="no-print stack" style={{ gap: 18 }}>
          <div className="card adm-reveal">
            <h2>ভর্তির তথ্য</h2>
            {site.admissionDeadline && (
              <p>
                আবেদনের শেষ তারিখ: <b>{site.admissionDeadline}</b>
              </p>
            )}
            <Paragraphs text={site.admissionInfo} />

            {site.admissionRequirements?.length > 0 && (
              <>
                <h3 style={{ marginTop: 18 }}>যা যা লাগবে</h3>
                <ul className="checklist">
                  {site.admissionRequirements.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </>
            )}

            {!site.admissionInfo && !site.admissionRequirements?.length && (
              <p className="muted">ভর্তির শর্ত ও নিয়ম সরাসরি মাদরাসায় জেনে নিন।</p>
            )}
          </div>

          {/* ছবি ২ (ভর্তি নির্দেশনা ২): ফি ও কক্ষ নম্বর */}
          {(hasFees || hasRooms) && (
            <div className="card adm-reveal stack" style={{ gap: 14 }}>
              <h2>ভর্তি নির্দেশনা (২)</h2>

              {hasFees && (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                    gap: 10,
                  }}
                >
                  {admission.fees.admissionFee && (
                    <div style={{ padding: 12, borderRadius: 10, background: "#f0fdfa", border: "1px solid #99f6e4" }}>
                      <div className="muted" style={{ fontSize: 13 }}>ভর্তি ফি</div>
                      <div style={{ fontWeight: 700, marginTop: 4 }}>{admission.fees.admissionFee}</div>
                    </div>
                  )}
                  {admission.fees.monthlyFee && (
                    <div style={{ padding: 12, borderRadius: 10, background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                      <div className="muted" style={{ fontSize: 13 }}>মাসিক প্রদেয়</div>
                      <div style={{ fontWeight: 700, marginTop: 4 }}>{admission.fees.monthlyFee}</div>
                      {admission.fees.monthlyNote && (
                        <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                          ({admission.fees.monthlyNote})
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {hasRooms && (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                    <tbody>
                      {admission.rooms.map((r, i) => (
                        <tr key={r.id || i} style={{ borderBottom: "1px solid #e2e8f0" }}>
                          <td style={{ padding: "8px 6px", fontWeight: 500 }}>• {r.step}</td>
                          <td style={{ padding: "8px 6px", textAlign: "right", color: "#0f766e", fontWeight: 600 }}>
                            {r.room}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ডান কলাম: যাচাই ও ফর্ম */}
        <div className="stack" style={{ gap: 18 }}>
          <div className="card no-print adm-reveal">
            <h2>জামাত ও বয়স যাচাই</h2>
            <AdmissionChecker onChange={setChoice} />
          </div>

          {/* ফর্মটি শুধু লুকানো হয়, তাই জামাত বদলালে লেখা তথ্য মুছে যায় না */}
          <div ref={formWrapRef} style={{ display: choice.eligible ? undefined : "none" }}>
            <div className="card">
              <h2 className="no-print">আবেদন ফর্ম</h2>
              <AdmissionForm choice={choice} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
