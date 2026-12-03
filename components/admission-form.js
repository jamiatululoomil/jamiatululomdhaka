"use client";
import { useEffect, useState } from "react";
import { getClasses } from "@/lib/data";
import { submitApplication } from "@/lib/content";
import { MODES, newAppNo, validateApplication } from "@/lib/apply.mjs";
import { toBn } from "@/lib/result.mjs";
import { useAction } from "@/components/ui";
import { useSite } from "@/components/site";

const EMPTY = { name: "", father: "", mother: "", dob: "", classId: "", mode: "", phone: "", address: "", prevSchool: "", note: "", website: "" };

export default function AdmissionForm() {
  const site = useSite();
  const [classes, setClasses] = useState([]);
  const [f, setF] = useState(EMPTY);
  const [done, setDone] = useState(null);
  const { busy, run, view } = useAction("আবেদন জমা নেওয়া যাচ্ছে না। ভর্তি বন্ধ থাকতে পারে, অথবা Firebase Rules প্রকাশ করা হয়নি।");

  useEffect(() => { getClasses().then(setClasses).catch(() => {}); }, []);
  const bind = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });

  function submit(event) {
    event.preventDefault();
    run(async () => {
      const { errors, data } = validateApplication(f, classes);
      if (errors.length) throw new Error(errors.join("\n"));
      const appNo = newAppNo();
      // লুকানো ঘর পূরণ হলে এটি রোবট। জমা না নিয়েই সফল দেখানো হয়।
      if (!f.website) await submitApplication({ ...data, appNo });
      setDone({ ...data, appNo });
    });
  }

  if (!site.loaded) return <p>লোড হচ্ছে…</p>;
  if (!site.admissionOpen) return <p className="msg">এখন অনলাইনে ভর্তি আবেদন বন্ধ আছে। বিস্তারিত জানতে সরাসরি যোগাযোগ করুন।</p>;

  if (done) {
    return (
      <>
        <div className="slip">
          <h2>{site.name}</h2>
          <p style={{ textAlign: "center", margin: 0 }}>ভর্তি আবেদনের রসিদ{site.admissionSession ? ` — শিক্ষাবর্ষ ${toBn(site.admissionSession)}` : ""}</p>
          <p className="no">{done.appNo}</p>
          <dl>
            <dt>ছাত্রের নাম</dt><dd>{done.name}</dd>
            <dt>পিতার নাম</dt><dd>{done.father}</dd>
            <dt>জামাত</dt><dd>{done.className}</dd>
            <dt>ধরন</dt><dd>{done.mode}</dd>
            <dt>মোবাইল</dt><dd>{toBn(done.phone)}</dd>
          </dl>
          <p className="muted">আবেদন জমা হয়েছে। এই নম্বরটি সংরক্ষণ করুন। মাদরাসা থেকে মোবাইলে যোগাযোগ করা হবে।</p>
        </div>
        <p className="no-print" style={{ textAlign: "center" }}>
          <button onClick={() => window.print()}>রসিদ প্রিন্ট করুন</button>{" "}
          <button className="secondary" onClick={() => { setDone(null); setF(EMPTY); }}>আরেকটি আবেদন করুন</button>
        </p>
      </>
    );
  }

  return (
    <form className="form-grid" onSubmit={submit} noValidate>
      <label>ছাত্রের নাম *<input required autoComplete="name" {...bind("name")} /></label>
      <label>পিতার নাম *<input required {...bind("father")} /></label>
      <label>মাতার নাম<input {...bind("mother")} /></label>
      <label>জন্মতারিখ *<input type="date" required {...bind("dob")} /></label>
      <label>ভর্তি হতে চান যে জামাতে *
        <select {...bind("classId")}>
          <option value="">বাছাই করুন</option>
          {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label>থাকার ধরন *
        <select {...bind("mode")}>
          <option value="">বাছাই করুন</option>
          {MODES.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
      <label>অভিভাবকের মোবাইল *<input type="tel" inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" {...bind("phone")} /></label>
      <label>আগের প্রতিষ্ঠান (থাকলে)<input {...bind("prevSchool")} /></label>
      <label className="span-2">ঠিকানা *<textarea rows={3} {...bind("address")} /></label>
      <label className="span-2">অন্য কিছু জানাতে চাইলে<textarea rows={3} {...bind("note")} /></label>
      <div className="hp" aria-hidden="true"><label>ওয়েবসাইট<input tabIndex={-1} autoComplete="off" {...bind("website")} /></label></div>
      <div className="span-2">
        <button disabled={busy}>{busy ? "জমা হচ্ছে…" : "আবেদন জমা দিন"}</button>
        {view}
      </div>
    </form>
  );
}
