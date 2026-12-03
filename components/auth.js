"use client";
import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

const AuthContext = createContext({ loading: true, user: null, profile: null });
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, user: null, profile: null });
  useEffect(() => onAuthStateChanged(auth, async (user) => {
    if (!user) return setState({ loading: false, user: null, profile: null });
    setState({ loading: true, user, profile: null });
    try {
      const snap = await getDoc(doc(db, "users", user.uid));
      setState({ loading: false, user, profile: snap.data() || null });
    } catch {
      setState({ loading: false, user, profile: null });
    }
  }), []);
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function StaffNav() {
  const { user, profile } = useAuth();
  return (
    <header className="staff-bar no-print">
      <Link href="/admin" className="staff-brand">{profile?.role === "admin" ? "অ্যাডমিন প্যানেল" : "শিক্ষক পোর্টাল"}</Link>
      <nav>
        <Link href="/">ওয়েবসাইট দেখুন</Link>
        {profile && profile.role !== "admin" && <Link href="/marks">নম্বর এন্ট্রি</Link>}
        {profile?.role === "admin" && <Link href="/marks">নম্বর এন্ট্রি</Link>}
        {user ? <button onClick={() => signOut(auth)}>লগআউট</button> : <Link href="/login">লগইন</Link>}
      </nav>
    </header>
  );
}

export function Guard({ admin = false, children }) {
  const { loading, user, profile } = useAuth();
  if (loading) return <p>লোড হচ্ছে…</p>;
  if (!user) return <p>এই পেজের জন্য <Link href="/login">লগইন</Link> করুন।</p>;
  if (!profile) return <p className="msg error">এই অ্যাকাউন্টের অনুমতি নেই। আপনার UID: {user.uid}</p>;
  if (admin && profile.role !== "admin") return <p className="msg error">শুধু অ্যাডমিন এই পেজ ব্যবহার করতে পারবেন।</p>;
  return children;
}
