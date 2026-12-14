import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store',
};

function verifyPkceS256(codeVerifier, codeChallenge) {
  if (!codeVerifier || !codeChallenge) return false;
  const computed = crypto
    .createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');
  return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(codeChallenge));
}

async function parseTokenRequest(req) {
  const contentType = req.headers.get('content-type') || '';
  if (contentType.includes('application/x-www-form-urlencoded')) {
    const text = await req.text();
    const params = new URLSearchParams(text);
    return Object.fromEntries(params.entries());
  }
  return await req.json();
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req) {
  try {
    const body = await parseTokenRequest(req);
    const grantType = body.grant_type;

    if (grantType === 'authorization_code') {
      const { code, client_id, redirect_uri, code_verifier } = body;

      if (!code || !client_id || !code_verifier) {
        return NextResponse.json(
          { error: 'invalid_request', error_description: 'code, client_id, and code_verifier are required' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      const codeRef = adminDb.collection('oauthCodes').doc(code);
      const codeSnap = await codeRef.get();

      if (!codeSnap.exists) {
        return NextResponse.json(
          { error: 'invalid_grant', error_description: 'Invalid authorization code' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      const codeData = codeSnap.data();

      if (codeData.used) {
        return NextResponse.json(
          { error: 'invalid_grant', error_description: 'Authorization code already used' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      if (Date.now() > codeData.expires_at) {
        return NextResponse.json(
          { error: 'invalid_grant', error_description: 'Authorization code expired' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      if (codeData.client_id !== client_id) {
        return NextResponse.json(
          { error: 'invalid_grant', error_description: 'client_id mismatch' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      if (redirect_uri && codeData.redirect_uri !== redirect_uri) {
        return NextResponse.json(
          { error: 'invalid_grant', error_description: 'redirect_uri mismatch' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      if (!verifyPkceS256(code_verifier, codeData.code_challenge)) {
        return NextResponse.json(
          { error: 'invalid_grant', error_description: 'PKCE code_verifier verification failed' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      await codeRef.update({ used: true, used_at: Date.now() });

      const accessToken = `mcp_at_${crypto.randomBytes(32).toString('hex')}`;
      const refreshToken = `mcp_rt_${crypto.randomBytes(32).toString('hex')}`;
      const expiresIn = 3600; // ১ ঘণ্টা

      await adminDb.collection('oauthTokens').doc(accessToken).set({
        access_token: accessToken,
        refresh_token: refreshToken,
        client_id,
        user_id: codeData.user_id,
        user_email: codeData.user_email || '',
        scope: codeData.scope || 'mcp:read mcp:write',
        expires_at: Date.now() + expiresIn * 1000,
        revoked: false,
        created_at: Date.now(),
      });

      return NextResponse.json(
        {
          access_token: accessToken,
          token_type: 'Bearer',
          expires_in: expiresIn,
          refresh_token: refreshToken,
          scope: codeData.scope || 'mcp:read mcp:write',
        },
        { status: 200, headers: CORS_HEADERS }
      );
    }

    if (grantType === 'refresh_token') {
      const { refresh_token, client_id } = body;

      if (!refresh_token) {
        return NextResponse.json(
          { error: 'invalid_request', error_description: 'refresh_token is required' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      const snap = await adminDb
        .collection('oauthTokens')
        .where('refresh_token', '==', refresh_token)
        .limit(1)
        .get();

      if (snap.empty) {
        return NextResponse.json(
          { error: 'invalid_grant', error_description: 'Invalid refresh_token' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      const oldDoc = snap.docs[0];
      const oldData = oldDoc.data();

      if (oldData.revoked) {
        return NextResponse.json(
          { error: 'invalid_grant', error_description: 'Token revoked' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      if (client_id && oldData.client_id !== client_id) {
        return NextResponse.json(
          { error: 'invalid_grant', error_description: 'client_id mismatch' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      await oldDoc.ref.update({ revoked: true, revoked_at: Date.now() });

      const newAccessToken = `mcp_at_${crypto.randomBytes(32).toString('hex')}`;
      const newRefreshToken = `mcp_rt_${crypto.randomBytes(32).toString('hex')}`;
      const expiresIn = 3600;

      await adminDb.collection('oauthTokens').doc(newAccessToken).set({
        access_token: newAccessToken,
        refresh_token: newRefreshToken,
        client_id: oldData.client_id,
        user_id: oldData.user_id,
        user_email: oldData.user_email || '',
        scope: oldData.scope || 'mcp:read mcp:write',
        expires_at: Date.now() + expiresIn * 1000,
        revoked: false,
        created_at: Date.now(),
      });

      return NextResponse.json(
        {
          access_token: newAccessToken,
          token_type: 'Bearer',
          expires_in: expiresIn,
          refresh_token: newRefreshToken,
          scope: oldData.scope || 'mcp:read mcp:write',
        },
        { status: 200, headers: CORS_HEADERS }
      );
    }

    return NextResponse.json(
      { error: 'unsupported_grant_type', error_description: 'Unsupported grant_type' },
      { status: 400, headers: CORS_HEADERS }
    );
  } catch (err) {
    console.error('OAuth token error:', err);
    return NextResponse.json(
      { error: 'server_error', error_description: 'Token processing failed' },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}