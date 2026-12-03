"use client";
import { useEffect, useState } from "react";
import { addPhoto, deletePhoto, getGallery, updateCaption } from "@/lib/content";
import { safeUrl } from "@/lib/site.mjs";
import { compressImage } from "@/lib/image";
import { toBn } from "@/lib/result.mjs";
import { useAction } from "@/components/ui";

function Thumb({ photo, onChange }) {
  const [caption, setCaption] = useState(photo.caption || "");
  const { busy, run, view } = useAction();
  return (
    <figure>
      <img src={safeUrl(photo.thumb)} alt={photo.caption || ""} />
      <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="ক্যাপশন" aria-label="ক্যাপশন" />
      <div className="row">
        <button className="secondary" disabled={busy || caption === (photo.caption || "")} onClick={() => run(() => updateCaption(photo.id, caption.trim()))}>সংরক্ষণ</button>
        <button className="danger" disabled={busy} onClick={() => confirm("ছবিটি মুছবেন?") && run(async () => { await deletePhoto(photo.id); await onChange(); })}>মুছুন</button>
      </div>
      {view}
    </figure>
  );
}

export default function GalleryAdmin() {
  const [photos, setPhotos] = useState([]);
  const [caption, setCaption] = useState("");
  const [progress, setProgress] = useState("");
  const { busy, run, view } = useAction();
  const load = async () => setPhotos(await getGallery());
  useEffect(() => { run(load); }, []);

  function upload(e) {
    const files = [...e.target.files];
    e.target.value = "";
    if (!files.length) return;
    run(async () => {
      try {
        for (const [i, file] of files.entries()) {
          setProgress(`ছবি ${toBn(i + 1)}/${toBn(files.length)} আপলোড হচ্ছে…`);
          const [thumb, full] = await Promise.all([
            compressImage(file, 480, { maxChars: 60000 }),
            compressImage(file, 1280, { maxChars: 700000 }),
          ]);
          await addPhoto({ thumb, full, caption: caption.trim() });
        }
        setCaption("");
      } finally {
        setProgress("");
        await load();
      }
    }, "ছবি যোগ হয়েছে।");
  }

  return (
    <>
      <h1>গ্যালারি</h1>
      <div className="card stack">
        <label>নতুন ছবির ক্যাপশন (ঐচ্ছিক, এক সাথে দেওয়া সব ছবিতে বসবে)<input value={caption} onChange={(e) => setCaption(e.target.value)} /></label>
        <label>ছবি বাছাই করুন (একাধিক দেওয়া যাবে)<input type="file" accept="image/*" multiple disabled={busy} onChange={upload} /></label>
        <p className="muted" style={{ margin: 0 }}>ছবি আপনা-আপনি ছোট করে সংরক্ষণ হয়, তাই আলাদা স্টোরেজ লাগে না।</p>
        {progress && <p role="status">{progress}</p>}
      </div>
      {view}
      {photos.length === 0 && <p className="muted">এখনো কোনো ছবি নেই।</p>}
      <div className="thumbs">
        {photos.map((p) => <Thumb key={p.id} photo={p} onChange={load} />)}
      </div>
    </>
  );
}
