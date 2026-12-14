import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req) {
  try {
    let body;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: 'invalid_request', error_description: 'Invalid JSON request body' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const {
      idToken,
      client_id,
      redirect_uri,
      state,
      code_challenge,
      code_challenge_method = 'S256',
      scope = 'mcp:read mcp:write',
    } = body || {};

    if (!idToken || !client_id || !redirect_uri || !code_challenge) {
      return NextResponse.json(
        { error: 'invalid_request', error_description: 'Missing required OAuth parameters or idToken' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    if (code_challenge_method !== 'S256') {
      return NextResponse.json(
        { error: 'invalid_request', error_description: 'Only S256 code_challenge_method is supported' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    let decodedToken;
    try {
      decodedToken = await adminAuth.verifyIdToken(idToken);
    } catch (authErr) {
      console.error('Firebase verifyIdToken failed:', authErr);
      return NextResponse.json(
        {
          error: 'access_denied',
          error_description: `ID token verification failed: ${authErr?.message || 'unknown error'}`,
        },
        { status: 401, headers: CORS_HEADERS }
      );
    }

    let clientDoc;
    try {
      clientDoc = await adminDb.collection('oauthClients').doc(client_id).get();
    } catch (dbErr) {
      console.error('Firestore oauthClients read failed:', dbErr);
      return NextResponse.json(
        {
          error: 'server_error',
          error_description: `Firestore read failed: ${dbErr?.message || 'check Firebase Admin env vars'}`,
        },
        { status: 500, headers: CORS_HEADERS }
      );
    }

    if (!clientDoc.exists) {
      return NextResponse.json(
        {
          error: 'invalid_client',
          error_description: `Client "${client_id}" is not registered yet (expected for manual test_client)`,
        },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const clientData = clientDoc.data();
    const allowedUris = Array.isArray(clientData.redirect_uris) ? clientData.redirect_uris : [];
    if (!allowedUris.includes(redirect_uri)) {
      return NextResponse.json(
        { error: 'invalid_grant', error_description: 'redirect_uri does not match registered client URIs' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const code = `mcp_code_${crypto.randomBytes(24).toString('hex')}`;
    const expiresAt = Date.now() + 5 * 60 * 1000;

    await adminDb.collection('oauthCodes').doc(code).set({
      code,
      client_id,
      redirect_uri,
      code_challenge,
      code_challenge_method,
      scope,
      user_id: decodedToken.uid,
      user_email: decodedToken.email || '',
      expires_at: expiresAt,
      used: false,
      created_at: Date.now(),
    });

    const targetUrl = new URL(redirect_uri);
    targetUrl.searchParams.set('code', code);
    if (state) {
      targetUrl.searchParams.set('state', state);
    }

    return NextResponse.json(
      { redirect_to: targetUrl.toString() },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err) {
    console.error('OAuth authorize unexpected error:', err);
    return NextResponse.json(
      {
        error: 'server_error',
        error_description: err?.message || 'Unexpected authorization error',
      },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}