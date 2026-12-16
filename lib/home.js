import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import { db } from "./firebase";
import { DEFAULTS, FOUNDERS } from "./home-defaults";

// হোম পেজের বাড়তি তথ্য site/main ডকুমেন্টেই থাকে (features, leaders, history, images ...)
export const getHomeDoc = async () => (await getDoc(doc(db, "site", "main"))).data() || {};

export async function getTeachers() {
  const snap = await getDocs(collection(db, "teachers"));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || String(a.name).localeCompare(String(b.name), "bn"));
}
export const addTeacher = (t) => addDoc(collection(db, "teachers"), t);
export const updateTeacher = (id, t) => updateDoc(doc(db, "teachers", id), t);
export const deleteTeacher = (id) => deleteDoc(doc(db, "teachers", id));

export async function addTeachers(list) {
  const batch = writeBatch(db);
  list.forEach((t) => batch.set(doc(collection(db, "teachers")), t));
  await batch.commit();
}

// শুধু যে তথ্যগুলো এখনো নেই সেগুলো যোগ করে, আগের কিছু মোছে না
export async function seedHome() {
  const current = await getHomeDoc();
  const patch = Object.fromEntries(
    Object.entries(DEFAULTS).filter(([k]) => !current[k] || (Array.isArray(current[k]) && !current[k].length))
  );
  if (Object.keys(patch).length) await setDoc(doc(db, "site", "main"), patch, { merge: true });
  if (!(await getTeachers()).length) await addTeachers(FOUNDERS);
  return Object.keys(patch);
}
