"use client";
import { useEffect, useState } from "react";
import { getSite, saveSite } from "@/lib/content";
import { loadAdmission, saveAdmission } from "@/lib/admission";
import { ListEditor, useAction } from "@/components/ui";

const FIELDS = ["name", "bornAfter", "exam", "subjects", "note"];
const toEnDigits = (s) => s.replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d));
const withIds = (list) => list.map((c, i) => ({ ...c, id: c.id || `class-${i}` }));

// ছবি ২ (ভর্তি নির্দেশনা ২)-এর ডিফল্ট তথ্য
const DEFAULT_FEES = {
  admissionFee: "৭,৫০০/- (সাত হাজার পাঁচশত) টাকা",
  monthlyFee: "৩,৫০০/- (তিন হাজার পাঁচশত) টাকা",
  monthlyNote: "একবার টিফিন দেওয়া হবে",
};

const DEFAULT_ROOMS = [
  { id: "r1", step: "ভর্তি ফরম সংগ্রহ", room: "কক্ষ নং ১০১" },
  { id: "r2", step: "ভর্তি পরীক্ষা", room: "মসজিদের ১ম তলায়" },
  { id: "r3", step: "মুহতামিম সাহেবের স্বাক্ষর", room: "কক্ষ নং ২০৪" },
  { id: "r4", step: "ভর্তি ফি জমা", room: "কক্ষ নং ১০২" },
  { id: "r5", step: "নাম রেজিস্ট্রেশন", room: "কক্ষ নং ১০৩" },
];

export default function AdminAdmission() {
  const [tab, setTab] = useState("basic"); // basic | guide2 | classes
  const [info, setInfo] = useState("");
  const [req, setReq] = useState("");
  const [fees, setFees] = useState(DEFAULT_FEES);
  const [rooms, setRooms] = useState(DEFAULT_ROOMS);
  const [classes, setClasses] = useState(null);
  const { busy, run, view } = useAction();

  useEffect(() => {
    run(async () => {
      const [site, admission] = await Promise.all([getSite(), loadAdmission()]);
      setInfo(site.admissionInfo || "");
      setReq((site.admissionRequirements || []).join("\n"));
      setFees({ ...DEFAULT_FEES, ...(admission.fees || {}) });
      setRooms(admission.rooms?.length ? admission.rooms : DEFAULT_ROOMS);
      setClasses(withIds(admission.classes || []));
    });
  }, []);

  if (!classes) return <>{view || <p>লোড হচ্ছে…</p>}</>;

  const save = () => run(async () => {
    const list = classes
      .map((c) => ({ id: c.id, ...Object.fromEntries(FIELDS.map((k) => [k, String(c[k] || "").trim()])) }))
      .filter((c) => c.name)
      .map((c) => ({ ...c, bornAfter: toEnDigits(c.bornAfter) }));

    const bad = list.find(
      (c) => c.bornAfter && (!/^\d{4}-\d{2}-\d{2}$/.test(c.bornAfter) || Number.isNaN(Date.parse(c.bornAfter)))
    );
    if (bad) throw new Error(`"${bad.name}": তারিখ সাল-মাস-দিন আকারে লিখুন, যেমন 2013-01-01`);

    const cleanRooms = rooms
      .map((r, i) => ({
        id: r.id || `room-${i}`,
        step: String(r.step || "").trim(),
        room: String(r.room || "").trim(),
      }))
      .filter((r) => r.step || r.room);

    // "পাতার লেখা" পেজের সাথে একই তথ্য
    await saveSite({
      admissionInfo: info.trim(),
      admissionRequirements: req.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 30),
    });

    // জামাত + ছবি ২ (ফি ও কক্ষ নম্বর) একসাথে সংরক্ষণ
    await saveAdmission({
      classes: list,
      fees: {
        admissionFee: fees.admissionFee.trim(),
        monthlyFee: fees.monthlyFee.trim(),
        monthlyNote: fees.monthlyNote.trim(),
      },
      rooms: cleanRooms,
    });
  }, "সংরক্ষণ হয়েছে। ওয়েবসাইটে এখনই দেখা যাবে।");

  const tabs = [
    { id: "basic", label: "১. মূল তথ্য" },
    { id: "guide2", label: "২. ফি ও কক্ষ নম্বর (নির্দেশনা ২)" },
    { id: "classes", label: "৩. জামাত ও বিষয়" },
  ];

  return (
    <>
      <h1>ভর্তি</h1>
      <p className="muted">ভর্তির নিয়ম ও "যা যা লাগবে" এখানে বদলালে "পাতার লেখা" পেজেও বদলে যাবে।</p>

      {/* সহজ ট্যাব নেভিগেশন */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            style={{
              padding: "8px 14px",
              borderRadius: 8,
              border: "1px solid #cbd5e1",
              background: tab === t.id ? "#0f766e" : "#fff",
              color: tab === t.id ? "#fff" : "#1e293b",
              fontWeight: tab === t.id ? 600 : 400,
              cursor: "pointer",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ট্যাব ১: মূল তথ্য */}
      {tab === "basic" && (
        <div className="card stack">
          <h2>ভর্তির তথ্য</h2>
          <label>
            ভর্তির নিয়ম ও বিস্তারিত
            <textarea rows={5} value={info} onChange={(e) => setInfo(e.target.value)} />
          </label>
          <label>
            যা যা লাগবে (প্রতি লাইনে একটি)
            <textarea rows={5} value={req} onChange={(e) => setReq(e.target.value)} />
          </label>
        </div>
      )}

      {/* ট্যাব ২: ছবি ২ (ভর্তি নির্দেশনা ২) */}
      {tab === "guide2" && (
        <div className="stack">
          <div className="card stack">
            <h2>ভর্তি ফি ও মাসিক প্রদেয়</h2>
            <label>
              ভর্তি ফি
              <input
                type="text"
                value={fees.admissionFee}
                onChange={(e) => setFees({ ...fees, admissionFee: e.target.value })}
                placeholder="যেমন: ৭,৫০০/- (সাত হাজার পাঁচশত) টাকা"
              />
            </label>
            <label>
              মাসিক প্রদেয়
              <input
                type="text"
                value={fees.monthlyFee}
                onChange={(e) => setFees({ ...fees, monthlyFee: e.target.value })}
                placeholder="যেমন: ৩,৫০০/- (তিন হাজার পাঁচশত) টাকা"
              />
            </label>
            <label>
              মাসিক প্রদেয়ের নোট (ঐচ্ছিক)
              <input
                type="text"
                value={fees.monthlyNote}
                onChange={(e) => setFees({ ...fees, monthlyNote: e.target.value })}
                placeholder="যেমন: একবার টিফিন দেওয়া হবে"
              />
            </label>
          </div>

          <ListEditor
            label="ভর্তি নির্দেশনা (২) — ধাপ ও কক্ষ নম্বর"
            items={rooms}
            onChange={setRooms}
            addLabel="নতুন ধাপ যোগ"
            fields={[
              { key: "step", label: "কার্যক্রম (যেমন: ভর্তি ফরম সংগ্রহ)" },
              { key: "room", label: "কক্ষ নম্বর / স্থান (যেমন: কক্ষ নং ১০১)" },
            ]}
          />
        </div>
      )}

      {/* ট্যাব ৩: জামাত ও বিষয় */}
      {tab === "classes" && (
        <ListEditor
          label="জামাত, বয়সসীমা ও বিষয়"
          items={classes}
          onChange={setClasses}
          addLabel="জামাত যোগ"
          fields={[
            { key: "name", label: "জামাতের নাম" },
            { key: "bornAfter", label: "এই তারিখের পরে জন্ম হতে হবে (যেমন 2013-01-01; ফাঁকা থাকলে সীমা নেই)" },
            { key: "exam", label: "পরীক্ষার ধরন", area: true },
            { key: "subjects", label: "বিষয় (প্রতি লাইনে একটি)", area: true },
            { key: "note", label: "শর্ত", area: true },
          ]}
        />
      )}

      <div className="savebar no-print">
        <button disabled={busy} onClick={save}>{busy ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}</button>
        {view}
      </div>
    </>
  );
}
