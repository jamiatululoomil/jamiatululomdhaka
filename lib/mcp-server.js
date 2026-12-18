import crypto from 'node:crypto';
import { adminDb } from '@/lib/firebase-admin';

const SERVER_INFO = {
  name: 'madrasa-oauth-mcp-server',
  version: '1.1.0',
};

const BLOCKED_COLLECTIONS = ['oauthTokens', 'oauthCodes', 'oauthClients'];

function hasScope(auth, requiredScope) {
  const scopes = String(auth?.scope || '')
    .split(/\s+/)
    .filter(Boolean);
  return scopes.includes(requiredScope);
}

function makeSubjectId(name) {
  const base = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 12);
  const suffix = crypto.randomBytes(3).toString('hex');
  return base ? `${base}-${suffix}` : `sub-${suffix}`;
}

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
    description: 'Reads up to 20 documents from an allowed Firestore collection.',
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
  {
    name: 'get_class_students',
    description: 'Lists students for a given session and optional classId.',
    inputSchema: {
      type: 'object',
      properties: {
        session: { type: 'string', description: 'Academic session, e.g. 1446-47' },
        classId: { type: 'string', description: 'Optional Firestore class document ID' },
        limit: { type: 'number', description: 'Max records to return (1 to 200, default 50)' },
      },
      required: ['session'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_mark_drafts',
    description: 'Reads mark drafts filtered by session, classId, subjectId, or examKey.',
    inputSchema: {
      type: 'object',
      properties: {
        session: { type: 'string' },
        classId: { type: 'string' },
        subjectId: { type: 'string' },
        examKey: { type: 'string', description: 'e.g. 1st, 2nd, final' },
        limit: { type: 'number', description: 'Max records to return (1 to 100, default 25)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'add_subject_to_class',
    description: 'Safely appends a new subject to a class subjects array without removing existing subjects.',
    inputSchema: {
      type: 'object',
      properties: {
        classId: { type: 'string', description: 'Firestore class document ID' },
        name: { type: 'string', description: 'Subject name' },
        full: { type: 'number', description: 'Full marks (default 100)' },
        pass: { type: 'number', description: 'Pass marks (default 35)' },
        examKeys: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional exam keys, e.g. ["1st", "2nd", "final"]',
        },
      },
      required: ['classId', 'name'],
      additionalProperties: false,
    },
  },
  {
    name: 'upsert_mark_draft',
    description: 'Creates or updates a mark draft in markDrafts after validating marks against subject full marks.',
    inputSchema: {
      type: 'object',
      properties: {
        session: { type: 'string', description: 'Academic session, e.g. 1446-47' },
        classId: { type: 'string', description: 'Firestore class document ID' },
        subjectId: { type: 'string', description: 'Subject ID inside the class' },
        examKey: { type: 'string', description: 'Exam key, e.g. 1st, 2nd, final' },
        entries: {
          type: 'array',
          description: 'Student mark rows',
          items: {
            type: 'object',
            properties: {
              studentId: { type: 'string' },
              dakhila: { type: 'string' },
              marks: { type: ['number', 'null'] },
              absent: { type: 'boolean' },
              uncertain: { type: 'boolean' },
              note: { type: 'string' },
            },
            required: ['studentId'],
            additionalProperties: false,
          },
        },
      },
      required: ['session', 'classId', 'subjectId', 'examKey', 'entries'],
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
    if (!hasScope(auth, 'mcp:read')) {
      throw new Error('Missing required scope: mcp:read');
    }

    const colName = typeof args.collection === 'string' ? args.collection.trim() : '';
    if (!colName) throw new Error('collection name is required');
    if (BLOCKED_COLLECTIONS.includes(colName)) {
      throw new Error(`Access to collection "${colName}" is restricted`);
    }

    const rawLimit = typeof args.limit === 'number' ? args.limit : 10;
    const safeLimit = Math.max(1, Math.min(20, Math.floor(rawLimit)));

    const snap = await adminDb.collection(colName).limit(safeLimit).get();
    const items = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    return {
      content: [{ type: 'text', text: JSON.stringify({ collection: colName, count: items.length, items }, null, 2) }],
    };
  }

  if (toolName === 'get_class_students') {
    if (!hasScope(auth, 'mcp:read')) {
      throw new Error('Missing required scope: mcp:read');
    }

    const session = String(args.session || '').trim();
    if (!session) throw new Error('session is required');

    const safeLimit = Math.max(1, Math.min(200, Math.floor(typeof args.limit === 'number' ? args.limit : 50)));
    let query = adminDb.collection('students').where('session', '==', session);
    if (args.classId) {
      query = query.where('classId', '==', String(args.classId).trim());
    }

    const snap = await query.limit(safeLimit).get();
    const items = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    return {
      content: [{ type: 'text', text: JSON.stringify({ session, count: items.length, items }, null, 2) }],
    };
  }

  if (toolName === 'list_mark_drafts') {
    if (!hasScope(auth, 'mcp:read')) {
      throw new Error('Missing required scope: mcp:read');
    }

    const safeLimit = Math.max(1, Math.min(100, Math.floor(typeof args.limit === 'number' ? args.limit : 25)));
    let query = adminDb.collection('markDrafts');
    for (const field of ['session', 'classId', 'subjectId', 'examKey']) {
      if (args[field]) {
        query = query.where(field, '==', String(args[field]).trim());
      }
    }

    const snap = await query.limit(safeLimit).get();
    const items = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    return {
      content: [{ type: 'text', text: JSON.stringify({ count: items.length, items }, null, 2) }],
    };
  }

  if (toolName === 'add_subject_to_class') {
    if (!hasScope(auth, 'mcp:write')) {
      throw new Error('Missing required scope: mcp:write');
    }

    const classId = String(args.classId || '').trim();
    const name = String(args.name || '').trim();
    if (!classId || !name) throw new Error('classId and name are required');

    const full = typeof args.full === 'number' ? args.full : 100;
    const pass = typeof args.pass === 'number' ? args.pass : 35;
    if (full <= 0 || pass < 0 || pass > full) {
      throw new Error('Invalid full/pass marks');
    }

    const examKeys = Array.isArray(args.examKeys) && args.examKeys.length > 0
      ? args.examKeys.map((k) => String(k).trim()).filter(Boolean)
      : ['1st', '2nd', 'final'];

    const classRef = adminDb.collection('classes').doc(classId);
    const result = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(classRef);
      if (!snap.exists) throw new Error(`Class not found: ${classId}`);

      const data = snap.data() || {};
      const existingSubjects = Array.isArray(data.subjects) ? data.subjects : [];
      const duplicate = existingSubjects.find(
        (s) => String(s?.name || '').trim().toLowerCase() === name.toLowerCase()
      );
      if (duplicate) {
        throw new Error(`Subject "${name}" already exists in class "${data.name || classId}"`);
      }

      const newSubject = {
        id: makeSubjectId(name),
        name,
        full,
        pass,
        examKeys,
      };

      tx.update(classRef, {
        subjects: [...existingSubjects, newSubject],
        updatedAt: Date.now(),
        updatedBy: auth.userEmail || auth.userId || 'mcp',
      });

      return { classId, className: data.name || classId, subject: newSubject };
    });

    return {
      content: [{ type: 'text', text: JSON.stringify({ status: 'added', ...result }, null, 2) }],
    };
  }

  if (toolName === 'upsert_mark_draft') {
    if (!hasScope(auth, 'mcp:write')) {
      throw new Error('Missing required scope: mcp:write');
    }

    const session = String(args.session || '').trim();
    const classId = String(args.classId || '').trim();
    const subjectId = String(args.subjectId || '').trim();
    const examKey = String(args.examKey || '').trim();
    const entries = Array.isArray(args.entries) ? args.entries : [];

    if (!session || !classId || !subjectId || !examKey || entries.length === 0) {
      throw new Error('session, classId, subjectId, examKey, and non-empty entries are required');
    }

    const classSnap = await adminDb.collection('classes').doc(classId).get();
    if (!classSnap.exists) throw new Error(`Class not found: ${classId}`);

    const subjects = Array.isArray(classSnap.data()?.subjects) ? classSnap.data().subjects : [];
    const subject = subjects.find((s) => s?.id === subjectId);
    if (!subject) throw new Error(`Subject "${subjectId}" not found in class "${classId}"`);

    const fullMarks = typeof subject.full === 'number' ? subject.full : 100;
    const seenIds = new Set();

    const normalizedEntries = entries.map((row) => {
      const studentId = String(row.studentId || '').trim();
      if (!studentId) throw new Error('Each entry must include studentId');
      if (seenIds.has(studentId)) throw new Error(`Duplicate studentId in entries: ${studentId}`);
      seenIds.add(studentId);

      const absent = Boolean(row.absent);
      let marks = row.marks ?? null;
      if (absent) {
        marks = null;
      } else if (marks !== null) {
        if (typeof marks !== 'number' || Number.isNaN(marks) || marks < 0 || marks > fullMarks) {
          throw new Error(`Invalid marks (${marks}) for student ${studentId}; max is ${fullMarks}`);
        }
      }

      return {
        studentId,
        dakhila: row.dakhila ? String(row.dakhila).trim() : studentId,
        marks,
        absent,
        uncertain: Boolean(row.uncertain),
        note: row.note ? String(row.note).trim() : '',
      };
    });

    const docId = `${session}__${classId}__${subjectId}__${examKey}`;
    const draftRef = adminDb.collection('markDrafts').doc(docId);

    await draftRef.set(
      {
        session,
        classId,
        subjectId,
        subjectName: subject.name,
        fullMarks,
        passMarks: subject.pass ?? 35,
        examKey,
        entries: normalizedEntries,
        entryCount: normalizedEntries.length,
        status: 'draft',
        updatedAt: Date.now(),
        updatedBy: auth.userEmail || auth.userId || 'mcp',
      },
      { merge: true }
    );

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              status: 'saved',
              draftId: docId,
              entryCount: normalizedEntries.length,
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

  if (!method || typeof method !== 'string') {
    return {
      status: 400,
      payload: {
        jsonrpc: '2.0',
        id,
        error: { code: -32600, message: 'Invalid Request: missing method' },
      },
    };
  }

  if (method === 'notifications/initialized') {
    return { status: 202, payload: null };
  }

  if (method === 'initialize') {
    return {
      status: 200,
      payload: {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params.protocolVersion || '2025-03-26',
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
        },
      },
    };
  }

  if (method === 'tools/list') {
    return {
      status: 200,
      payload: { jsonrpc: '2.0', id, result: { tools: TOOLS } },
    };
  }

  if (method === 'tools/call') {
    const toolName = params.name;
    const args = params.arguments || {};

    try {
      const toolResult = await executeTool(toolName, args, auth);
      return { status: 200, payload: { jsonrpc: '2.0', id, result: toolResult } };
    } catch (err) {
      return {
        status: 200,
        payload: {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: err?.message || 'Tool execution failed' }],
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
      error: { code: -32601, message: `Method not found: ${method}` },
    },
  };
}
