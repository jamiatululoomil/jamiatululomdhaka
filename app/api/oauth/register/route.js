import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req) {
  try {
    const body = await req.json();
    const redirectUris = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];

    if (redirectUris.length === 0) {
      return NextResponse.json(
        { error: 'invalid_client_metadata', error_description: 'redirect_uris is required' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const clientId = `mcp_client_${crypto.randomBytes(16).toString('hex')}`;
    const clientName = typeof body.client_name === 'string' && body.client_name.trim()
      ? body.client_name.trim()
      : 'MCP Client';

    const grantTypes = Array.isArray(body.grant_types) && body.grant_types.length > 0
      ? body.grant_types
      : ['authorization_code', 'refresh_token'];

    const responseTypes = Array.isArray(body.response_types) && body.response_types.length > 0
      ? body.response_types
      : ['code'];

    const docData = {
      client_id: clientId,
      client_name: clientName,
      redirect_uris: redirectUris,
      grant_types: grantTypes,
      response_types: responseTypes,
      token_endpoint_auth_method: 'none',
      created_at: Date.now(),
    };

    await adminDb.collection('oauthClients').doc(clientId).set(docData);

    return NextResponse.json(
      {
        client_id: clientId,
        client_name: clientName,
        redirect_uris: redirectUris,
        grant_types: grantTypes,
        response_types: responseTypes,
        token_endpoint_auth_method: 'none',
        client_id_issued_at: Math.floor(Date.now() / 1000),
      },
      { status: 201, headers: CORS_HEADERS }
    );
  } catch (err) {
    console.error('OAuth register error:', err);
    return NextResponse.json(
      { error: 'server_error', error_description: 'Failed to register client' },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}