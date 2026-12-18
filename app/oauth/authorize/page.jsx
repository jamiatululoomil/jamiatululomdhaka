'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { auth } from '@/lib/firebase';
import gsap from 'gsap';

function AuthorizeContent() {
  const searchParams = useSearchParams();

  const clientId = searchParams.get('client_id') || '';
  const redirectUri = searchParams.get('redirect_uri') || '';
  const state = searchParams.get('state') || '';
  const codeChallenge = searchParams.get('code_challenge') || '';
  const codeChallengeMethod =
    searchParams.get('code_challenge_method') || 'S256';
  const scope = searchParams.get('scope') || 'mcp:read mcp:write';

  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [loginLoading, setLoginLoading] = useState(false);
  const [allowLoading, setAllowLoading] = useState(false);
  const [error, setError] = useState('');

  // Refs for GSAP
  const cardRef = useRef(null);
  const contentRef = useRef(null);
  const errorRef = useRef(null);
  const formFieldsRef = useRef([]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Card entrance animation
  useEffect(() => {
    if (!authReady) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        cardRef.current,
        { opacity: 0, y: 40, scale: 0.96 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.7,
          ease: 'power3.out',
        }
      );
    });

    return () => ctx.revert();
  }, [authReady]);

  // Content change animation (Login ↔ Authorize)
  useEffect(() => {
    if (!authReady || !contentRef.current) return;

    gsap.fromTo(
      contentRef.current,
      { opacity: 0, y: 18 },
      {
        opacity: 1,
        y: 0,
        duration: 0.45,
        ease: 'power2.out',
      }
    );
  }, [user, authReady]);

  // Error animation
  useEffect(() => {
    if (!error || !errorRef.current) return;

    gsap.fromTo(
      errorRef.current,
      { opacity: 0, y: -8, height: 0 },
      {
        opacity: 1,
        y: 0,
        height: 'auto',
        duration: 0.35,
        ease: 'power2.out',
      }
    );
  }, [error]);

  const missingParams = !clientId || !redirectUri || !codeChallenge;

  async function handleLogin(e) {
    e.preventDefault();
    setError('');
    setLoginLoading(true);

    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      setError(
        err?.message || 'লগইন করা যায়নি। ইমেইল ও পাসওয়ার্ড চেক করুন।'
      );
    } finally {
      setLoginLoading(false);
    }
  }

  async function handleAllow() {
    if (!user || missingParams) return;

    setError('');
    setAllowLoading(true);

    try {
      const idToken = await user.getIdToken(true);

      const res = await fetch('/api/oauth/authorize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        cache: 'no-store',
        body: JSON.stringify({
          idToken,
          client_id: clientId,
          redirect_uri: redirectUri,
          state,
          code_challenge: codeChallenge,
          code_challenge_method: codeChallengeMethod,
          scope,
        }),
      });

      const raw = await res.text();
      let data;

      try {
        data = JSON.parse(raw);
      } catch {
        throw new Error(
          `OAuth API JSON পাঠায়নি। HTTP Status: ${res.status}. Response: ${raw.slice(0, 250)}`
        );
      }

      if (!res.ok) {
        throw new Error(
          data.error_description || data.error || `Server Error: ${res.status}`
        );
      }

      if (!data.redirect_to) {
        throw new Error('সার্ভার Authorization URL পাঠায়নি।');
      }

      const target = new URL(data.redirect_to);
      const expected = new URL(redirectUri);

      if (
        target.origin !== expected.origin ||
        target.pathname !== expected.pathname
      ) {
        throw new Error('Invalid OAuth redirect destination.');
      }

      window.location.assign(target.toString());
    } catch (err) {
      console.error('OAuth Authorization Error:', err);
      setError(err?.message || 'অনুমতি প্রদানে সমস্যা হয়েছে।');
      setAllowLoading(false);
    }
  }

  function handleDeny() {
    if (!redirectUri) return;

    try {
      const url = new URL(redirectUri);
      url.searchParams.set('error', 'access_denied');
      if (state) url.searchParams.set('state', state);
      window.location.assign(url.toString());
    } catch (err) {
      console.error('OAuth Deny Error:', err);
      setError('Redirect URL সঠিক নয়।');
    }
  }

  async function handleSwitchAccount() {
    try {
      setError('');
      await signOut(auth);
    } catch (err) {
      setError(err?.message || 'অ্যাকাউন্ট পরিবর্তন করা যায়নি।');
    }
  }

  // Button press animation helper
  const animatePress = (e) => {
    gsap.to(e.currentTarget, {
      scale: 0.97,
      duration: 0.12,
      yoyo: true,
      repeat: 1,
      ease: 'power2.inOut',
    });
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center p-4 overflow-hidden">
      {/* Background */}
      <div className="absolute inset-0 bg-gradient-to-br from-slate-50 via-emerald-50/40 to-teal-50/30" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-100/40 via-transparent to-transparent" />

      <div
        ref={cardRef}
        className="relative w-full max-w-md bg-white/80 backdrop-blur-xl border border-white/60 rounded-3xl shadow-[0_20px_60px_-15px_rgba(0,0,0,0.1)] p-7 space-y-6"
      >
        {/* Header */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-emerald-600">
            OAuth MCP Authorization
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            AI ক্লায়েন্ট কানেক্ট করার অনুমতি
          </h1>
          <p className="text-sm text-slate-500 leading-relaxed">
            আপনার অ্যাকাউন্ট ব্যবহার করে MCP টুল অ্যাক্সেস করার অনুরোধ এসেছে।
          </p>
        </div>

        {/* Missing Parameters */}
        {missingParams && (
          <div className="p-3.5 rounded-xl bg-red-50/80 border border-red-100 text-sm text-red-600">
            OAuth প্যারামিটার অসম্পূর্ণ (client_id, redirect_uri, অথবা
            code_challenge নেই)। অনুগ্রহ করে AI ক্লায়েন্ট থেকে পুনরায় কানেক্ট
            করুন।
          </div>
        )}

        {/* Error Message */}
        {error && (
          <div
            ref={errorRef}
            className="p-3.5 rounded-xl bg-red-50/80 border border-red-100 text-sm text-red-600 break-words"
          >
            {error}
          </div>
        )}

        {/* Auth Loading */}
        {!authReady ? (
          <div className="py-12 flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-2 border-emerald-200 border-t-emerald-600 rounded-full animate-spin" />
            <p className="text-sm text-slate-400">লোড হচ্ছে...</p>
          </div>
        ) : (
          <div ref={contentRef}>
            {!user ? (
              /* Login Form */
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-slate-700">
                    ইমেইল
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@example.com"
                    autoComplete="username"
                    className="w-full px-4 py-2.5 bg-white/70 border border-slate-200 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-all duration-200"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-slate-700">
                    পাসওয়ার্ড
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    className="w-full px-4 py-2.5 bg-white/70 border border-slate-200 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-all duration-200"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loginLoading || missingParams}
                  onMouseDown={animatePress}
                  className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-lg shadow-emerald-600/20 transition-all duration-200 active:scale-[0.98]"
                >
                  {loginLoading ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      লগইন হচ্ছে...
                    </span>
                  ) : (
                    'লগইন করুন'
                  )}
                </button>
              </form>
            ) : (
              /* Authorization Details */
              <div className="space-y-5">
                <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-100 space-y-3.5 text-sm">
                  <div className="flex justify-between items-center gap-3">
                    <span className="text-slate-400 text-[13px]">
                      লগইনকৃত ইউজার
                    </span>
                    <span className="font-medium text-slate-800 truncate">
                      {user.email || user.uid}
                    </span>
                  </div>

                  <div className="h-px bg-slate-200/70" />

                  <div className="flex justify-between items-center gap-3">
                    <span className="text-slate-400 text-[13px]">Client ID</span>
                    <span className="font-mono text-xs text-slate-600 truncate max-w-[180px]">
                      {clientId}
                    </span>
                  </div>

                  <div className="flex justify-between items-center gap-3">
                    <span className="text-slate-400 text-[13px]">Scope</span>
                    <span className="font-medium text-emerald-700 text-[13px]">
                      {scope}
                    </span>
                  </div>
                </div>

                {/* Permission Buttons */}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleDeny}
                    disabled={allowLoading || missingParams}
                    onMouseDown={animatePress}
                    className="flex-1 py-3 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-600 text-sm font-medium transition-all duration-200"
                  >
                    বাতিল
                  </button>

                  <button
                    type="button"
                    onClick={handleAllow}
                    disabled={allowLoading || missingParams}
                    onMouseDown={animatePress}
                    className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-lg shadow-emerald-600/20 transition-all duration-200"
                  >
                    {allowLoading ? (
                      <span className="flex items-center justify-center gap-2">
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        অনুমতি দেওয়া হচ্ছে...
                      </span>
                    ) : (
                      'Allow'
                    )}
                  </button>
                </div>

                {/* Switch Account */}
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={handleSwitchAccount}
                    disabled={allowLoading}
                    className="text-xs text-slate-400 hover:text-slate-700 underline underline-offset-2 transition-colors disabled:opacity-50"
                  >
                    অন্য অ্যাকাউন্ট দিয়ে লগইন করুন
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function AuthorizePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-2 border-emerald-200 border-t-emerald-600 rounded-full animate-spin" />
            <p className="text-sm text-slate-400">লোড হচ্ছে...</p>
          </div>
        </div>
      }
    >
      <AuthorizeContent />
    </Suspense>
  );
}