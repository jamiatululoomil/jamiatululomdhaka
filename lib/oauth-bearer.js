import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';

function getOrigin(req) {
  const proto = req.headers.get('x-forwarded-proto') || 'https';
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  return `${proto}://${host}`;
}

export function unauthorizedResponse(req, description = 'Missing or invalid access token') {
  const origin = getOrigin(req);
  const metadataUrl = `${origin}/.well-known/oauth-protected-resource`;

  return NextResponse.json(
    {
      error: 'invalid_token',
      error_description: description,
    },
    {
      status: 401,
      headers: {
        'WWW-Authenticate': `Bearer resource_metadata="${metadataUrl}", error="invalid_token", error_description="${description}"`,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      },
    }
  );
}

export async function verifyOAuthBearerToken(req) {
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';

  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return {
      ok: false,
      response: unauthorizedResponse(req, 'Bearer token is required'),
    };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return {
      ok: false,
      response: unauthorizedResponse(req, 'Empty bearer token'),
    };
  }

  try {
    const snap = await adminDb.collection('oauthTokens').doc(token).get();
    if (!snap.exists) {
      return {
        ok: false,
        response: unauthorizedResponse(req, 'Access token not found'),
      };
    }

    const data = snap.data();

    if (data.revoked) {
      return {
        ok: false,
        response: unauthorizedResponse(req, 'Access token has been revoked'),
      };
    }

    if (!data.expires_at || Date.now() > data.expires_at) {
      return {
        ok: false,
        response: unauthorizedResponse(req, 'Access token has expired'),
      };
    }

    return {
      ok: true,
      auth: {
        token,
        userId: data.user_id,
        userEmail: data.user_email || '',
        clientId: data.client_id,
        scope: data.scope || 'mcp:read mcp:write',
      },
    };
  } catch (err) {
    console.error('Bearer token verification error:', err);
    return {
      ok: false,
      response: unauthorizedResponse(req, 'Token verification failed'),
    };
  }
}