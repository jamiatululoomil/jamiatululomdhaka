"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useAuth } from "@/components/auth";
import { useAction } from "@/components/ui";
import { toEn } from "@/lib/result.mjs";

const DOMAIN = "@juid.com";

export default function Login() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const { busy, run, view } = useAction();
  const { user, profile, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
  if (profile) {
    router.replace(profile.role === "admin" ? "/admin" : "/teacher");
  }
}, [profile, router]);

  function submit(e) {
    e.preventDefault();
    run(async () => {
      // বাংলা সংখ্যা থাকলে ইংরেজিতে রূপান্তর ও বাড়তি স্পেস ছাঁটাই
      const cleanId = toEn(identifier).replace(/\s+/g, "").toLowerCase();
      if (!cleanId) throw new Error("ফোন নম্বর বা ইউজার আইডি লিখুন।");

      // @ না থাকলে অটোমেটিক @juid.com যুক্ত হবে
      const finalEmail = cleanId.includes("@") ? cleanId : `${cleanId}${DOMAIN}`;

      try {
        await signInWithEmailAndPassword(auth, finalEmail, password);
      } catch {
        throw new Error("ফোন নম্বর/আইডি বা পাসওয়ার্ড ঠিক নেই, অথবা ইন্টারনেট সমস্যা।");
      }
    });
  }

  return (
    <div style={styles.wrapper}>
      <div className="card" style={styles.card}>
        <div style={styles.header}>
          <div style={styles.badge}>জামিয়াতুল উলূমিল ইসলামিয়া</div>
          <h1 style={styles.title}>শিক্ষক ও অ্যাডমিন লগইন</h1>
          <p style={styles.subtitle}>আপনার নিবন্ধিত ফোন নম্বর ও পাসওয়ার্ড দিয়ে প্রবেশ করুন</p>
        </div>

        <form onSubmit={submit} style={styles.form}>
          <div style={styles.field}>
            <label htmlFor="login-id" style={styles.label}>
              ফোন নম্বর বা ইউজার আইডি
            </label>
            <div style={styles.inputGroup}>
              <input
                id="login-id"
                type="text"
                inputMode="tel"
                autoComplete="username"
                placeholder="যেমন: 017XXXXXXXX"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                style={styles.idInput}
              />
              <span style={styles.domainTag}>{DOMAIN}</span>
            </div>
          </div>

          <div style={styles.field}>
            <label htmlFor="login-pass" style={styles.label}>
              পাসওয়ার্ড
            </label>
            <div style={styles.inputGroup}>
              <input
                id="login-pass"
                type={showPass ? "text" : "password"}
                autoComplete="current-password"
                placeholder="••••••••"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={styles.passInput}
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                style={styles.eyeBtn}
                aria-label={showPass ? "পাসওয়ার্ড লুকান" : "পাসওয়ার্ড দেখুন"}
              >
                {showPass ? "লুকান" : "দেখুন"}
              </button>
            </div>
          </div>

          <button type="submit" disabled={busy} style={styles.submitBtn}>
            {busy ? "যাচাই করা হচ্ছে..." : "লগইন করুন"}
          </button>
        </form>

        {view && <div style={styles.feedback}>{view}</div>}

        {user && !loading && !profile && (
          <div className="msg error" style={{ marginTop: "14px", fontSize: "0.9rem" }}>
            এই অ্যাকাউন্টের অনুমতি নেই। আপনার UID: <code>{user.uid}</code>
          </div>
        )}
      </div>
    </div>
  );
}

const styles = {
  wrapper: {
    minHeight: "80vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "16px",
  },
  card: {
    width: "100%",
    maxWidth: "410px",
    padding: "28px 24px",
    borderRadius: "14px",
    boxShadow: "0 8px 24px rgba(0, 0, 0, 0.06)",
  },
  header: {
    textAlign: "center",
    marginBottom: "22px",
  },
  badge: {
    display: "inline-block",
    fontSize: "0.8rem",
    fontWeight: "600",
    padding: "4px 10px",
    borderRadius: "999px",
    backgroundColor: "rgba(15, 118, 110, 0.1)",
    color: "#0f766e",
    marginBottom: "8px",
  },
  title: {
    fontSize: "1.45rem",
    margin: "0 0 6px 0",
    fontWeight: "700",
  },
  subtitle: {
    fontSize: "0.9rem",
    opacity: 0.75,
    margin: 0,
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "16px",
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: "6px",
  },
  label: {
    fontSize: "0.92rem",
    fontWeight: "600",
  },
  inputGroup: {
    display: "flex",
    alignItems: "stretch",
    border: "1px solid #cbd5e1",
    borderRadius: "8px",
    overflow: "hidden",
    backgroundColor: "#fff",
  },
  idInput: {
    flex: 1,
    border: "none",
    outline: "none",
    padding: "10px 12px",
    fontSize: "1rem",
    minWidth: 0,
    margin: 0,
  },
  domainTag: {
    display: "flex",
    alignItems: "center",
    padding: "0 11px",
    backgroundColor: "#f1f5f9",
    color: "#64748b",
    fontSize: "0.88rem",
    fontWeight: "500",
    borderLeft: "1px solid #e2e8f0",
    userSelect: "none",
  },
  passInput: {
    flex: 1,
    border: "none",
    outline: "none",
    padding: "10px 12px",
    fontSize: "1rem",
    minWidth: 0,
    margin: 0,
  },
  eyeBtn: {
    border: "none",
    background: "transparent",
    padding: "0 12px",
    fontSize: "0.85rem",
    fontWeight: "600",
    color: "#0f766e",
    cursor: "pointer",
    margin: 0,
  },
  submitBtn: {
    width: "100%",
    padding: "11px",
    fontSize: "1rem",
    fontWeight: "600",
    borderRadius: "8px",
    marginTop: "4px",
    cursor: "pointer",
  },
  feedback: {
    marginTop: "12px",
  },
};