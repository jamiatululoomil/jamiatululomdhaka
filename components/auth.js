"use client";
import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

const AuthContext = createContext({
  loading: true,
  user: null,
  profile: null,
  authError: null,
});

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [state, setState] = useState({
    loading: true,
    user: null,
    profile: null,
    authError: null,
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setState({ loading: false, user: null, profile: null, authError: null });
        return;
      }

      setState((prev) => ({ ...prev, loading: true, user, authError: null }));

      try {
        const snap = await getDoc(doc(db, "users", user.uid));
        setState({
          loading: false,
          user,
          profile: snap.exists() ? snap.data() : null,
          authError: null,
        });
      } catch {
        setState({
          loading: false,
          user,
          profile: null,
          authError: "প্রোফাইল তথ্য লোড করতে সমস্যা হয়েছে।",
        });
      }
    });

    return () => unsubscribe();
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function StaffNav() {
  const { user, profile, loading } = useAuth();
  const isAdmin = profile?.role === "admin";
  const displayLabel = profile?.name
    ? `${profile.name} (${isAdmin ? "অ্যাডমিন" : "শিক্ষক"})`
    : isAdmin
      ? "অ্যাডমিন প্যানেল"
      : "শিক্ষক পোর্টাল";

  return (
    <header className="staff-bar no-print" style={navStyles.header}>
      <div style={navStyles.brandWrap}>
        <Link href={isAdmin ? "/admin" : "/marks"} className="staff-brand" style={navStyles.brand}>
          {isAdmin ? "অ্যাডমিন প্যানেল" : "শিক্ষক পোর্টাল"}
        </Link>
        {!loading && user && (
          <span style={navStyles.userBadge} title={user.email || ""}>
            {displayLabel}
          </span>
        )}
      </div>

      <nav style={navStyles.nav}>
        <Link href="/" style={navStyles.link}>
          ওয়েবসাইট দেখুন
        </Link>
        {profile && <Link href="/marks" style={navStyles.link}>নম্বর এন্ট্রি</Link>}
        {isAdmin && <Link href="/admin" style={navStyles.link}>সেটিংস ও অ্যাডমিন</Link>}
        {user ? (
          <button
            type="button"
            onClick={() => signOut(auth)}
            style={navStyles.logoutBtn}
          >
            লগআউট
          </button>
        ) : (
          <Link href="/login" style={navStyles.loginLink}>
            লগইন
          </Link>
        )}
      </nav>
    </header>
  );
}

export function Guard({ admin = false, children }) {
  const { loading, user, profile, authError } = useAuth();

  if (loading) {
    return (
      <div className="card" style={guardStyles.card}>
        <p style={guardStyles.text}>তথ্য যাচাই ও লোড হচ্ছে…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="card" style={guardStyles.card}>
        <h2 style={guardStyles.title}>লগইন প্রয়োজন</h2>
        <p style={guardStyles.text}>এই পেজটি ব্যবহার করতে অনুগ্রহ করে লগইন করুন।</p>
        <Link href="/login" style={guardStyles.btn}>
          লগইন পেজে যান
        </Link>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="msg error" style={guardStyles.card}>
        {authError}
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="msg error" style={guardStyles.card}>
        <p style={{ margin: "0 0 6px 0", fontWeight: 600 }}>এই অ্যাকাউন্টের অনুমতি নেই।</p>
        <p style={{ margin: 0, fontSize: "0.85rem" }}>
          আপনার UID: <code>{user.uid}</code>
        </p>
      </div>
    );
  }

  if (admin && profile.role !== "admin") {
    return (
      <div className="msg error" style={guardStyles.card}>
        শুধু অ্যাডমিন এই পেজ ব্যবহার করতে পারবেন।
      </div>
    );
  }

  return children;
}

const navStyles = {
  header: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    padding: "10px 16px",
  },
  brandWrap: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    flexWrap: "wrap",
  },
  brand: {
    fontWeight: 700,
    textDecoration: "none",
  },
  userBadge: {
    fontSize: "0.8rem",
    padding: "3px 9px",
    borderRadius: "999px",
    backgroundColor: "rgba(15, 118, 110, 0.12)",
    color: "#0f766e",
    fontWeight: 600,
  },
  nav: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "12px",
  },
  link: {
    textDecoration: "none",
    fontSize: "0.92rem",
    fontWeight: 500,
  },
  loginLink: {
    textDecoration: "none",
    fontSize: "0.9rem",
    fontWeight: 600,
    padding: "5px 12px",
    borderRadius: "6px",
    backgroundColor: "#0f766e",
    color: "#fff",
  },
  logoutBtn: {
    fontSize: "0.88rem",
    fontWeight: 600,
    padding: "5px 12px",
    borderRadius: "6px",
    cursor: "pointer",
  },
};

const guardStyles = {
  card: {
    maxWidth: "460px",
    margin: "32px auto",
    padding: "24px",
    textAlign: "center",
    borderRadius: "12px",
  },
  title: {
    margin: "0 0 8px 0",
    fontSize: "1.2rem",
  },
  text: {
    margin: "0 0 16px 0",
    opacity: 0.8,
  },
  btn: {
    display: "inline-block",
    padding: "9px 18px",
    borderRadius: "8px",
    backgroundColor: "#0f766e",
    color: "#fff",
    textDecoration: "none",
    fontWeight: 600,
  },
};