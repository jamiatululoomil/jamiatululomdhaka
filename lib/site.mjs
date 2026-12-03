import { toEn } from "./result.mjs";

export const DEFAULT_SITE = {
  name: "জামিয়াতুল উলূমিল ইসলামিয়া",
  tagline: "কুরআন ও সুন্নাহর আলোকে দ্বীনি শিক্ষা",
  logo: "",
  heroTitle: "",
  heroSubtitle: "",
  phone: "", whatsapp: "", email: "", address: "", hours: "", mapUrl: "", facebook: "", youtube: "", footerNote: "",
  admissionOpen: true, admissionSession: "", admissionDeadline: "", admissionInfo: "", admissionRequirements: [],
  stats: [], about: "", mission: "", vision: "",
  principalName: "", principalTitle: "মুহতামিম", principalMessage: "",
  courses: [], facilities: [],
};

const withIds = (arr) => (Array.isArray(arr) ? arr : []).map((it, i) => ({ ...it, id: it?.id || `i${i}` }));

export function mergeSite(data = {}) {
  const s = { ...DEFAULT_SITE, ...data };
  s.stats = withIds(s.stats);
  s.courses = withIds(s.courses);
  s.facilities = withIds(s.facilities);
  s.admissionRequirements = Array.isArray(s.admissionRequirements) ? s.admissionRequirements.filter(Boolean) : [];
  return s;
}

// শুধু http(s) লিংক ও সংকুচিত ছবির data URL চলবে। javascript: ইত্যাদি বাদ।
export function safeUrl(u) {
  const s = String(u ?? "").trim();
  if (/^https?:\/\/[^\s]+$/i.test(s)) return s;
  if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) return s;
  return "";
}

export function normalizePhone(raw) {
  let s = toEn(raw).replace(/[\s()-]/g, "");
  if (s.startsWith("+88")) s = s.slice(3);
  else if (s.startsWith("88") && s.length === 13) s = s.slice(2);
  return /^01[3-9]\d{8}$/.test(s) ? s : "";
}

export const telLink = (p) => `tel:${toEn(p).replace(/[^\d+]/g, "")}`;
export const waLink = (p) => { const n = normalizePhone(p); return n ? `https://wa.me/88${n}` : ""; };

export function todayISO(d = new Date()) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export const uid = () => Math.random().toString(36).slice(2, 10);
