
'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { auth } from '@/lib/firebase';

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

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });

    return () => unsub();
  }, []);

  const missingParams =
    !clientId || !redirectUri || !codeChallenge;

  // Firebase Login
  async function handleLogin(e) {
    e.preventDefault();

    setError('');
    setLoginLoading(true);

    try {
      await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );
    } catch (err) {
      setError(
        err?.message ||
        'লগইন করা যায়নি। ইমেইল ও পাসওয়ার্ড চেক করুন।'
      );
    } finally {
      setLoginLoading(false);
    }
  }

  // OAuth Allow
  async function handleAllow() {
    if (!user || missingParams) return;

    setError('');
    setAllowLoading(true);

    try {
      // Firebase ID Token
      const idToken = await user.getIdToken(true);

      // OAuth API Request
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

      // প্রথমে Response Text হিসেবে পড়া
      const raw = await res.text();

      // এরপর JSON Parse করা
      let data;

      try {
        data = JSON.parse(raw);
      } catch {
        throw new Error(
          `OAuth API JSON পাঠায়নি। HTTP Status: ${res.status}. ` +
          `Response: ${raw.slice(0, 250)}`
        );
      }

      // Server Error Check
      if (!res.ok) {
        throw new Error(
          data.error_description ||
          data.error ||
          `Server Error: ${res.status}`
        );
      }

      // Redirect URL Check
      if (!data.redirect_to) {
        throw new Error(
          'সার্ভার Authorization URL পাঠায়নি।'
        );
      }

      const target = new URL(data.redirect_to);
      const expected = new URL(redirectUri);

      // Redirect Destination Validation
      if (
        target.origin !== expected.origin ||
        target.pathname !== expected.pathname
      ) {
        throw new Error(
          'Invalid OAuth redirect destination.'
        );
      }

      // MCP Client-এ Redirect
      window.location.assign(target.toString());

    } catch (err) {
      console.error('OAuth Authorization Error:', err);

      setError(
        err?.message ||
        'অনুমতি প্রদানে সমস্যা হয়েছে।'
      );

      setAllowLoading(false);
    }
  }

  // OAuth Deny
  function handleDeny() {
    if (!redirectUri) return;

    try {
      const url = new URL(redirectUri);

      url.searchParams.set('error', 'access_denied');

      if (state) {
        url.searchParams.set('state', state);
      }

      window.location.assign(url.toString());

    } catch (err) {
      console.error('OAuth Deny Error:', err);
      setError('Redirect URL সঠিক নয়।');
    }
  }

  // Switch Account
  async function handleSwitchAccount() {
    try {
      setError('');
      await signOut(auth);
    } catch (err) {
      setError(
        err?.message || 'অ্যাকাউন্ট পরিবর্তন করা যায়নি।'
      );
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">

      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm p-6 space-y-5">

        {/* Header */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            OAuth MCP Authorization
          </p>

          <h1 className="text-xl font-bold text-slate-900 mt-1">
            AI ক্লায়েন্ট কানেক্ট করার অনুমতি
          </h1>

          <p className="text-sm text-slate-600 mt-1">
            আপনার অ্যাকাউন্ট ব্যবহার করে MCP টুল অ্যাক্সেস করার অনুরোধ এসেছে।
          </p>
        </div>

        {/* Missing Parameters */}
        {missingParams && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            OAuth প্যারামিটার অসম্পূর্ণ
            (client_id, redirect_uri, অথবা code_challenge নেই)।
            অনুগ্রহ করে AI ক্লায়েন্ট থেকে পুনরায় কানেক্ট করুন।
          </div>
        )}

        {/* Error Message */}
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 break-words">
            {error}
          </div>
        )}

        {/* Auth Loading */}
        {!authReady ? (

          <div className="py-8 text-center text-sm text-slate-500">
            লোড হচ্ছে...
          </div>

        ) : !user ? (

          /* Login Form */
          <form onSubmit={handleLogin} className="space-y-4">

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                ইমেইল
              </label>

              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                autoComplete="username"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                পাসওয়ার্ড
              </label>

              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <button
              type="submit"
              disabled={loginLoading || missingParams}
              className="w-full py-2.5 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-medium transition"
            >
              {loginLoading
                ? 'লগইন হচ্ছে...'
                : 'লগইন করুন'}
            </button>

          </form>

        ) : (

          /* Authorization Details */
          <div className="space-y-4">

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-sm">

              <div className="flex justify-between gap-2">
                <span className="text-slate-500">
                  লগইনকৃত ইউজার:
                </span>

                <span className="font-medium text-slate-800 truncate">
                  {user.email || user.uid}
                </span>
              </div>

              <div className="flex justify-between gap-2">
                <span className="text-slate-500">
                  Client ID:
                </span>

                <span className="font-mono text-xs text-slate-700 truncate max-w-[200px]">
                  {clientId}
                </span>
              </div>

              <div className="flex justify-between gap-2">
                <span className="text-slate-500">
                  Scope:
                </span>

                <span className="font-medium text-slate-800">
                  {scope}
                </span>
              </div>

            </div>

            {/* Permission Buttons */}
            <div className="flex items-center gap-3 pt-1">

              <button
                type="button"
                onClick={handleDeny}
                disabled={allowLoading || missingParams}
                className="flex-1 py-2.5 px-4 rounded-lg border border-slate-300 hover:bg-slate-100 disabled:opacity-50 text-slate-700 text-sm font-medium transition"
              >
                বাতিল
              </button>

              <button
                type="button"
                onClick={handleAllow}
                disabled={allowLoading || missingParams}
                className="flex-1 py-2.5 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-medium transition"
              >
                {allowLoading
                  ? 'অনুমতি দেওয়া হচ্ছে...'
                  : 'Allow'}
              </button>

            </div>

            {/* Switch Account */}
            <div className="text-center pt-1">

              <button
                type="button"
                onClick={handleSwitchAccount}
                disabled={allowLoading}
                className="text-xs text-slate-500 hover:text-slate-800 underline disabled:opacity-50"
              >
                অন্য অ্যাকাউন্ট দিয়ে লগইন করুন
              </button>

            </div>

          </div>
        )}

      </div>
    </div>
  );
}

// Main Page
export default function AuthorizePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
          লোড হচ্ছে...
        </div>
      }
    >
      <AuthorizeContent />
    </Suspense>
  );
}
