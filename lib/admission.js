import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore, doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { defaultAdmission } from "./admissionData";

// প্রজেক্টে আগে থেকে Firebase client ফাইল থাকলে এই অংশের বদলে সেটি import করুন।
function app() {
  if (getApps().length) return getApp();
  return initializeApp({
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  });
}

export const auth = () => getAuth(app());
const ref = () => doc(getFirestore(app()), "site", "admission");

const FALLBACK_FEES = {
  admissionFee: "৭,৫০০/- (সাত হাজার পাঁচশত) টাকা",
  monthlyFee: "৩,৫০০/- (তিন হাজার পাঁচশত) টাকা",
  monthlyNote: "একবার টিফিন দেওয়া হবে",
};

const FALLBACK_ROOMS = [
  { id: "r1", step: "ভর্তি ফরম সংগ্রহ", room: "কক্ষ নং ১০১" },
  { id: "r2", step: "ভর্তি পরীক্ষা", room: "মসজিদের ১ম তলায়" },
  { id: "r3", step: "মুহতামিম সাহেবের স্বাক্ষর", room: "কক্ষ নং ২০৪" },
  { id: "r4", step: "ভর্তি ফি জমা", room: "কক্ষ নং ১০২" },
  { id: "r5", step: "নাম রেজিস্ট্রেশন", room: "কক্ষ নং ১০৩" },
];

export async function loadAdmission() {
  const snap = await getDoc(ref());
  const data = snap.exists() ? snap.data() || {} : {};
  const base = defaultAdmission || {};

  const fees = {
    ...FALLBACK_FEES,
    ...(base.fees || {}),
    ...(data.fees || {}),
  };

  const rooms =
    Array.isArray(data.rooms) && data.rooms.length
      ? data.rooms
      : Array.isArray(base.rooms) && base.rooms.length
        ? base.rooms
        : FALLBACK_ROOMS;

  const classes = Array.isArray(data.classes)
    ? data.classes
    : Array.isArray(base.classes)
      ? base.classes
      : [];

  return {
    ...base,
    ...data,
    classes,
    fees,
    rooms,
  };
}

export function saveAdmission(data) {
  return setDoc(
    ref(),
    {
      ...data,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}
