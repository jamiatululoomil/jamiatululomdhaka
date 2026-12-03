"use client";
import { useEffect, useState } from "react";
import { getGallery, getGalleryFull } from "@/lib/content";
import { safeUrl } from "@/lib/site.mjs";
import { PageHead } from "@/components/site";
import { useAction } from "@/components/ui";

export default function Gallery() {
  const [photos, setPhotos] = useState(null);
  const [view, setView] = useState(null);
  const { run, view: msg } = useAction("গ্যালারি আনার অনুমতি নেই। Firebase Rules প্রকাশ করা আছে কিনা দেখুন।");
  useEffect(() => { run(async () => setPhotos(await getGallery())); }, []);

  useEffect(() => {
    if (!view) return;
    const close = (e) => e.key === "Escape" && setView(null);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [view]);

  const open = (p) => {
    setView({ src: safeUrl(p.thumb), caption: p.caption });
    getGalleryFull(p.id).then((full) => full && setView((v) => (v ? { ...v, src: safeUrl(full) } : v))).catch(() => {});
  };

  return (
    <>
      <PageHead title="গ্যালারি" lead="মাদরাসার ছবি" />
      <div className="wrap section">
        {msg}
        {photos?.length === 0 && <p className="muted">এখনো কোনো ছবি যোগ করা হয়নি।</p>}
        <div className="gallery">
          {photos?.map((p) => (
            <button key={p.id} className="secondary" onClick={() => open(p)} aria-label={p.caption || "ছবি বড় করে দেখুন"}>
              <img src={safeUrl(p.thumb)} alt={p.caption || ""} loading="lazy" />
              {p.caption && <span>{p.caption}</span>}
            </button>
          ))}
        </div>
      </div>
      {view && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label="ছবি" onClick={() => setView(null)}>
          <div onClick={(e) => e.stopPropagation()} style={{ maxWidth: "100%" }}>
            <img src={view.src} alt={view.caption || ""} />
            {view.caption && <p>{view.caption}</p>}
          </div>
          <button onClick={() => setView(null)} aria-label="বন্ধ করুন">✕</button>
        </div>
      )}
    </>
  );
}
