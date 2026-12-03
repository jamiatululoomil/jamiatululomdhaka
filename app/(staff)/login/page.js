"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useAuth } from "@/components/auth";
import { useAction } from "@/components/ui";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, run, view } = useAction();
  const { user, profile, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (profile) router.replace(profile.role === "admin" ? "/admin" : "/marks");
  }, [profile, router]);

  function submit(e) {
    e.preventDefault();
    run(async () => {
      try { await signInWithEmailAndPassword(auth, email.trim(), password); }
      catch { throw new Error("ইমেইল বা পাসওয়ার্ড ঠিক নেই, অথবা ইন্টারনেট সমস্যা।"); }
    });
  }

  return (
    <>
      <h1>শিক্ষক ও অ্যাডমিন লগইন</h1>
      <form className="card row" onSubmit={submit}>
        <label>ইমেইল<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>পাসওয়ার্ড<input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <button disabled={busy}>লগইন</button>
      </form>
      {view}
      {user && !loading && !profile && <p className="msg error">এই অ্যাকাউন্টের অনুমতি নেই। আপনার UID: {user.uid}</p>}
    </>
  );
}
