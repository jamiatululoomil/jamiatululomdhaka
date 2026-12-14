import { NextResponse } from 'next/server';
import { verifyOAuthBearerToken } from '@/lib/oauth-bearer';
import { handleMcpJsonRpc } from '@/lib/mcp-server';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, MCP-Protocol-Version',
  'Cache-Control': 'no-store',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req) {
  const authResult = await verifyOAuthBearerToken(req);
  if (!authResult.ok) {
    return authResult.response;
  }

  return NextResponse.json(
    {
      status: 'ok',
      server: 'madrasa-oauth-mcp-server',
      authenticatedAs: authResult.auth.userEmail || authResult.auth.userId,
      scope: authResult.auth.scope,
    },
    { status: 200, headers: CORS_HEADERS }
  );
}

export async function POST(req) {
  const authResult = await verifyOAuthBearerToken(req);
  if (!authResult.ok) {
    return authResult.response;
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32700,
          message: 'Parse error: invalid JSON',
        },
      },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const { status, payload } = await handleMcpJsonRpc(body, authResult.auth);

  if (status === 202 || payload === null) {
    return new NextResponse(null, { status: 202, headers: CORS_HEADERS });
  }

  return NextResponse.json(payload, { status, headers: CORS_HEADERS });
}