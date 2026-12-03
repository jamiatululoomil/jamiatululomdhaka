import { collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, updateDoc, deleteDoc, writeBatch, addDoc } from "firebase/firestore";
import { db } from "./firebase";
import { mergeSite } from "./site.mjs";

export async function getSite() {
  const snap = await getDoc(doc(db, "site", "main"));
  return mergeSite(snap.data() || {});
}
export const saveSite = (patch) => setDoc(doc(db, "site", "main"), patch, { merge: true });

const list = async (name) => (await getDocs(collection(db, name))).docs.map((d) => ({ id: d.id, ...d.data() }));

export async function getNotices() {
  return (await list("notices")).sort(
    (a, b) => Number(!!b.pinned) - Number(!!a.pinned) || String(b.date).localeCompare(String(a.date))
  );
}
export const addNotice = (n) => addDoc(collection(db, "notices"), { ...n, createdAt: serverTimestamp() });
export const updateNotice = (id, n) => updateDoc(doc(db, "notices", id), n);
export const deleteNotice = (id) => deleteDoc(doc(db, "notices", id));

export async function getGallery() {
  const snap = await getDocs(query(collection(db, "gallery"), orderBy("createdAt", "desc"), limit(60)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export async function getGalleryFull(id) {
  return (await getDoc(doc(db, "galleryFull", id))).data()?.full || "";
}
export async function addPhoto({ thumb, full, caption }) {
  const ref = doc(collection(db, "gallery"));
  const batch = writeBatch(db);
  batch.set(ref, { thumb, caption, createdAt: serverTimestamp() });
  batch.set(doc(db, "galleryFull", ref.id), { full });
  await batch.commit();
}
export const updateCaption = (id, caption) => updateDoc(doc(db, "gallery", id), { caption });
export async function deletePhoto(id) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "gallery", id));
  batch.delete(doc(db, "galleryFull", id));
  await batch.commit();
}

export const submitApplication = (data) =>
  setDoc(doc(db, "applications", data.appNo), { ...data, status: "new", createdAt: serverTimestamp() });
export async function getApplications() {
  const snap = await getDocs(query(collection(db, "applications"), orderBy("createdAt", "desc")));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export const setApplicationStatus = (id, status) => updateDoc(doc(db, "applications", id), { status });
export const deleteApplication = (id) => deleteDoc(doc(db, "applications", id));
