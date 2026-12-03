"use client";
import { useEffect, useState } from "react";
import { addNotice, deleteNotice, getNotices, updateNotice } from "@/lib/content";
import { todayISO } from "@/lib/site.mjs";
import { toBn } from "@/lib/result.mjs";
import { useAction } from "@/components/ui";

const blank = () => ({ title: "", body: "", date: todayISO(), pinned: false });

export default function Notices() {
  const [list, setList] = useState([]);
  const [f, setF] = useState(blank());
  const [editing, setEditing] = useState(null);
  const { busy, run, view } = useAction();
  const load = async () => setList(await getNotices());
  useEffect(() => { run(load); }, []);
  const bind = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });

  function save(e) {
    e.preventDefault();
    run(async () => {
      const data = { title: f.title.trim(), body: f.body.trim(), date: f.date, pinned: !!f.pinned };
      if (!data.title) throw new Error("নোটিশের শিরোনাম দিন।");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date)) throw new Error("তারিখ দিন।");
      await (editing ? updateNotice(editing, data) : addNotice(data));
      setF(blank());
      setEditing(null);
      await load();
    }, editing ? "নোটিশ বদলানো হয়েছে।" : "নোটিশ প্রকাশ হয়েছে।");
  }

  const edit = (n) => { setEditing(n.id); setF({ title: n.title, body: n.body || "", date: n.date, pinned: !!n.pinned }); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const remove = (n) => confirm(`"${n.title}" নোটিশটি মুছবেন?`) && run(async () => { await deleteNotice(n.id); await load(); });

  return (
    <>
      <h1>নোটিশ</h1>
      <form className="card form-grid" onSubmit={save}>
        <label className="span-2">শিরোনাম *<input {...bind("title")} /></label>
        <label className="span-2">বিস্তারিত<textarea rows={5} {...bind("body")} /></label>
        <label>তারিখ<input type="date" {...bind("date")} /></label>
        <label className="check"><input type="checkbox" checked={f.pinned} onChange={(e) => setF({ ...f, pinned: e.target.checked })} />গুরুত্বপূর্ণ (সবার উপরে থাকবে)</label>
        <div className="span-2 row">
          <button disabled={busy}>{editing ? "পরিবর্তন সংরক্ষণ" : "নোটিশ প্রকাশ করুন"}</button>
          {editing && <button type="button" className="secondary" onClick={() => { setEditing(null); setF(blank()); }}>বাতিল</button>}
        </div>
      </form>
      {view}
      {list.length === 0 && <p className="muted">এখনো কোনো নোটিশ নেই।</p>}
      <div className="scroll">
        {list.length > 0 && (
          <table>
            <thead><tr><th>তারিখ</th><th>শিরোনাম</th><th></th></tr></thead>
            <tbody>{list.map((n) => (
              <tr key={n.id}>
                <td>{toBn(n.date)}</td>
                <td>{n.title}{n.pinned && <span className="pin">গুরুত্বপূর্ণ</span>}</td>
                <td className="row"><button className="secondary" onClick={() => edit(n)}>সম্পাদনা</button><button className="danger" onClick={() => remove(n)}>মুছুন</button></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </>
  );
}
