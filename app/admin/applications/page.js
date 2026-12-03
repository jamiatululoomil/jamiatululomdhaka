"use client";
import { Fragment, useEffect, useState } from "react";
import { deleteApplication, getApplications, getSite, setApplicationStatus } from "@/lib/content";
import { STATUSES, fmtTs, toCsv } from "@/lib/apply.mjs";
import { toBn, toEn } from "@/lib/result.mjs";
import { useAction } from "@/components/ui";

const COLS = [
  { key: "appNo", label: "আবেদন নম্বর" }, { key: "date", label: "তারিখ" }, { key: "name", label: "ছাত্র" },
  { key: "father", label: "পিতা" }, { key: "mother", label: "মাতা" }, { key: "dob", label: "জন্মতারিখ" },
  { key: "className", label: "জামাত" }, { key: "mode", label: "ধরন" }, { key: "phone", label: "মোবাইল" },
  { key: "address", label: "ঠিকানা" }, { key: "prevSchool", label: "আগের প্রতিষ্ঠান" }, { key: "note", label: "মন্তব্য" },
  { key: "statusLabel", label: "অবস্থা" },
];

function Detail({ a, madrasa, onClose }) {
  const rows = [["ছাত্রের নাম", a.name], ["পিতা", a.father], ["মাতা", a.mother], ["জন্মতারিখ", toBn(a.dob)], ["জামাত", a.className],
    ["ধরন", a.mode], ["মোবাইল", toBn(a.phone)], ["ঠিকানা", a.address], ["আগের প্রতিষ্ঠান", a.prevSchool], ["মন্তব্য", a.note]];
  return (
    <div className="slip" style={{ marginBottom: 18 }}>
      <h2>{madrasa}</h2>
      <p style={{ textAlign: "center", margin: 0 }}>ভর্তি আবেদন — {fmtTs(a.createdAt)}</p>
      <p className="no">{a.appNo}</p>
      <dl>{rows.filter(([, v]) => v).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd style={{ whiteSpace: "pre-line" }}>{v}</dd></Fragment>)}</dl>
      <p className="no-print row"><button onClick={() => window.print()}>প্রিন্ট</button><button className="secondary" onClick={onClose}>বন্ধ করুন</button></p>
    </div>
  );
}

export default function Applications() {
  const [list, setList] = useState(null);
  const [madrasa, setMadrasa] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null);
  const { busy, run, view } = useAction();
  const load = async () => setList(await getApplications());
  useEffect(() => { run(async () => { setMadrasa((await getSite()).name); await load(); }); }, []);

  const needle = toEn(q).trim().toLowerCase();
  const shown = (list || []).filter((a) =>
    (!status || a.status === status) && (!needle || [a.name, a.father, a.phone, a.appNo].join(" ").toLowerCase().includes(needle)));

  const exportCsv = () => {
    const rows = shown.map((a) => ({ ...a, date: fmtTs(a.createdAt), statusLabel: STATUSES[a.status] || a.status }));
    const blob = new Blob(["﻿" + toCsv(rows, COLS)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "ভর্তি-আবেদন.csv";
    link.click();
    URL.revokeObjectURL(url);
  };
  const change = (a, s) => run(async () => { await setApplicationStatus(a.id, s); await load(); });
  const remove = (a) => confirm(`${a.name}-এর আবেদন মুছবেন? ফেরানো যাবে না।`) && run(async () => { await deleteApplication(a.id); setOpen(null); await load(); });
  const current = list?.find((a) => a.id === open);

  return (
    <>
      <h1 className="no-print">ভর্তি আবেদন</h1>
      {current && <Detail a={current} madrasa={madrasa} onClose={() => setOpen(null)} />}
      <div className="no-print">
        <div className="card row">
          <label>খুঁজুন (নাম, মোবাইল, আবেদন নম্বর)<input value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <label>অবস্থা
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">সব</option>
              {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <button className="secondary" disabled={!shown.length} onClick={exportCsv}>এক্সেল (CSV) ফাইল</button>
        </div>
        {view}
        {list && !shown.length && <p className="muted">{list.length ? "এই শর্তে কোনো আবেদন নেই।" : "এখনো কোনো আবেদন আসেনি।"}</p>}
        {shown.length > 0 && (
          <div className="scroll">
            <table>
              <thead><tr><th>নম্বর</th><th>তারিখ</th><th>ছাত্র</th><th>জামাত</th><th>মোবাইল</th><th>অবস্থা</th><th></th></tr></thead>
              <tbody>{shown.map((a) => (
                <tr key={a.id}>
                  <td>{a.appNo}</td><td>{fmtTs(a.createdAt)}</td><td>{a.name}<br /><span className="muted">পিতা: {a.father}</span></td>
                  <td>{a.className}<br /><span className="muted">{a.mode}</span></td><td>{toBn(a.phone)}</td>
                  <td>
                    <select aria-label="অবস্থা বদলান" disabled={busy} value={a.status} onChange={(e) => change(a, e.target.value)}>
                      {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </td>
                  <td className="row">
                    <button className="secondary" onClick={() => { setOpen(a.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}>দেখুন</button>
                    <button className="danger" disabled={busy} onClick={() => remove(a)}>মুছুন</button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
