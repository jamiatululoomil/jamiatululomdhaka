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

export async function loadAdmission() {
  const snap = await getDoc(ref());
  return snap.exists() ? { ...defaultAdmission, ...snap.data() } : defaultAdmission;
}

export function saveAdmission(data) {
  return setDoc(ref(), { ...data, updatedAt: serverTimestamp() });
}
