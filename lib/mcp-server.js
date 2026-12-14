import { adminDb } from '@/lib/firebase-admin';

const SERVER_INFO = {
  name: 'madrasa-oauth-mcp-server',
  version: '1.0.0',
};

const TOOLS = [
  {
    name: 'whoami',
    description: 'Returns the authenticated OAuth user details (userId, userEmail, clientId, scope).',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'ping_database',
    description: 'Verifies server-side Firestore connectivity and returns current server timestamp.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'list_collection_sample',
    description: 'Reads up to 20 documents from a Firestore collection (for authorized users).',
    inputSchema: {
      type: 'object',
      properties: {
        collection: {
          type: 'string',
          description: 'Firestore collection name (e.g. students, classes, subjects, markDrafts)',
        },
        limit: {
          type: 'number',
          description: 'Number of documents to return (1 to 20, default 10)',
        },
      },
      required: ['collection'],
      additionalProperties: false,
    },
  },
];

async function executeTool(toolName, args = {}, auth = {}) {
  if (toolName === 'whoami') {
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              authenticated: true,
              userId: auth.userId,
              userEmail: auth.userEmail,
              clientId: auth.clientId,
              scope: auth.scope,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (toolName === 'ping_database') {
    await adminDb.collection('_mcp_health').doc('ping').set(
      {
        lastPingAt: Date.now(),
        lastUserId: auth.userId || null,
        lastUserEmail: auth.userEmail || null,
      },
      { merge: true }
    );

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              status: 'ok',
              firestore: 'connected',
              serverTime: new Date().toISOString(),
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (toolName === 'list_collection_sample') {
    const colName = typeof args.collection === 'string' ? args.collection.trim() : '';
    if (!colName) {
      throw new Error('collection name is required');
    }

    // সুরক্ষার জন্য সরাসরি OAuth ইন্টারনাল টোকেন/কোড কালেকশন পড়া ব্লক করা হয়েছে
    const blockedCollections = ['oauthTokens', 'oauthCodes', 'oauthClients'];
    if (blockedCollections.includes(colName)) {
      throw new Error(`Access to collection "${colName}" is restricted`);
    }

    const rawLimit = typeof args.limit === 'number' ? args.limit : 10;
    const safeLimit = Math.max(1, Math.min(20, Math.floor(rawLimit)));

    const snap = await adminDb.collection(colName).limit(safeLimit).get();
    const items = snap.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              collection: colName,
              count: items.length,
              items,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  throw new Error(`Unknown tool: ${toolName}`);
}

export async function handleMcpJsonRpc(body, auth) {
  const id = body && Object.prototype.hasOwnProperty.call(body, 'id') ? body.id : null;
  const method = body?.method;
  const params = body?.params || {};

  // Notification রিকোয়েস্টে (id না থাকলে) 202 বা খালি রেসপন্স পাঠানো যায়
  if (!method || typeof method !== 'string') {
    return {
      status: 400,
      payload: {
        jsonrpc: '2.0',
        id,
        error: {
          code: -32600,
          message: 'Invalid Request: missing method',
        },
      },
    };
  }

  if (method === 'notifications/initialized') {
    return {
      status: 202,
      payload: null,
    };
  }

  if (method === 'initialize') {
    return {
      status: 200,
      payload: {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params.protocolVersion || '2025-03-26',
          capabilities: {
            tools: {},
          },
          serverInfo: SERVER_INFO,
        },
      },
    };
  }

  if (method === 'tools/list') {
    return {
      status: 200,
      payload: {
        jsonrpc: '2.0',
        id,
        result: {
          tools: TOOLS,
        },
      },
    };
  }

  if (method === 'tools/call') {
    const toolName = params.name;
    const args = params.arguments || {};

    try {
      const toolResult = await executeTool(toolName, args, auth);
      return {
        status: 200,
        payload: {
          jsonrpc: '2.0',
          id,
          result: toolResult,
        },
      };
    } catch (err) {
      return {
        status: 200,
        payload: {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [
              {
                type: 'text',
                text: err?.message || 'Tool execution failed',
              },
            ],
          },
        },
      };
    }
  }

  return {
    status: 200,
    payload: {
      jsonrpc: '2.0',
      id,
      error: {
        code: -32601,
        message: `Method not found: ${method}`,
      },
    },
  };
}