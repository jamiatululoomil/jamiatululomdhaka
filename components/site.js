"use client";
import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getSite } from "@/lib/content";
import { mergeSite, safeUrl, telLink } from "@/lib/site.mjs";
import { toBn } from "@/lib/result.mjs";
import c from "./chrome.module.css";

export const SiteContext = createContext({ ...mergeSite(), loaded: false, failed: false });
export const useSite = () => useContext(SiteContext);

export function SiteProvider({ children }) {
  const [site, setSite] = useState({ ...mergeSite(), loaded: false, failed: false });
  useEffect(() => {
    getSite()
      .then((s) => setSite({ ...s, loaded: true, failed: false }))
      .catch(() => setSite((s) => ({ ...s, loaded: true, failed: true })));
  }, []);
  return <SiteContext.Provider value={site}>{children}</SiteContext.Provider>;
}

// প্লেইন লেখা: ফাঁকা লাইনে নতুন অনুচ্ছেদ। কোনো HTML চলে না, তাই নিরাপদ।
export function Paragraphs({ text }) {
  return String(text || "").split(/\n{2,}/).map((p, i) => (p.trim() ? <p key={i} className="prose">{p.trim()}</p> : null));
}

export function Logo({ size }) {
  const site = useSite();
  const src = safeUrl(site.logo);
  return src ? <img src={src} alt="" width={size} height={size} /> : <span className="mark" aria-hidden="true">ج</span>;
}

export function PageHead({ title, lead }) {
  return (
    <div className="page-head no-print">
      <div className="wrap">
        <h1>{title}</h1>
        {lead && <p>{lead}</p>}
      </div>
    </div>
  );
}

const links = [
  ["/", "হোম"], ["/about", "পরিচিতি"], ["/academics", "শিক্ষা কার্যক্রম"], ["/admission", "ভর্তি"],
  ["/notices", "নোটিশ"], ["/gallery", "গ্যালারি"], ["/contact", "যোগাযোগ"],
];

export function SiteHeader() {
  const site = useSite();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const active = (href) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <header className={`${c.header} no-print`}>
      <div className={c.bar}>
        <Link href="/" className={c.brand}>
          <Logo size={44} />
          <span><b>{site.name}</b><small>{site.tagline}</small></span>
        </Link>
        <button type="button" className={c.menu} aria-expanded={open} aria-controls="site-links" aria-label="মেনু খুলুন বা বন্ধ করুন" onClick={() => setOpen(!open)}>☰</button>
        <nav id="site-links" className={`${c.links} ${open ? c.open : ""}`} aria-label="প্রধান মেনু">
          {links.map(([href, label]) => (
            <Link key={href} href={href} className={active(href) ? c.active : ""} aria-current={active(href) ? "page" : undefined}>{label}</Link>
          ))}
          <Link href="/result" className={c.result}>ফলাফল</Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteNotice() {
  const site = useSite();
  if (!site.failed) return null;
  return (
    <div className="banner no-print" role="alert">
      ডাটাবেস থেকে তথ্য আনা যাচ্ছে না। Firebase-এ Firestore চালু আছে এবং Rules প্রকাশ (Publish) করা হয়েছে কিনা দেখুন।
    </div>
  );
}

export function SiteFooter() {
  const site = useSite();
  const fb = safeUrl(site.facebook);
  const yt = safeUrl(site.youtube);
  return (
    <footer className={`${c.footer} no-print`}>
      <div className="wrap">
        <div className="footer-grid">
          <div>
            <h3>{site.name}</h3>
            <p>{site.footerNote || site.tagline}</p>
          </div>
          <div>
            <h3>পাতা</h3>
            <ul>
              {links.slice(1).map(([href, label]) => <li key={href}><Link href={href}>{label}</Link></li>)}
              <li><Link href="/result">ফলাফল</Link></li>
            </ul>
          </div>
          <div>
            <h3>যোগাযোগ</h3>
            <ul>
              {site.address && <li>{site.address}</li>}
              {site.phone && <li><a href={telLink(site.phone)}>{toBn(site.phone)}</a></li>}
              {site.email && <li><a href={`mailto:${site.email}`}>{site.email}</a></li>}
              {fb && <li><a href={fb} target="_blank" rel="noopener noreferrer">ফেসবুক</a></li>}
              {yt && <li><a href={yt} target="_blank" rel="noopener noreferrer">ইউটিউব</a></li>}
            </ul>
          </div>
        </div>
        <div className={c.word} aria-hidden="true">{site.name}</div>
        <div className="copyright">
          <span>© {site.name}</span>
          <Link href="/login">শিক্ষক ও অ্যাডমিন লগইন</Link>
        </div>
      </div>
    </footer>
  );
}
