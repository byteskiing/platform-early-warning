import http from 'node:http';
import { runtimeConfig } from './runtimeConfig.mjs';
import {
  ACTIVE_OXYGEN_WARNING,
  HISTORICAL_WARNINGS,
  buildAgentQaResponse,
  buildAgentRun,
  createScreenStore,
} from './seedData.mjs';
import { createFaultInjector } from './faultInjector.mjs';
import { createOpcSimulator } from './opcSimulator.mjs';
import { createSignalRHub } from './signalrHub.mjs';

const PORT = Number(process.env.EARLY_WARNING_MOCK_PORT || process.env.PORT || 8299);
const HOST = process.env.EARLY_WARNING_MOCK_HOST || '127.0.0.1';

const faultInjector = createFaultInjector();
const simulator = createOpcSimulator(faultInjector);
const signalrHub = createSignalRHub(simulator, faultInjector);
const screenStore = createScreenStore();

let activeWarning = null;

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Requested-With,X-SignalR-User-Agent');
}

function sendJson(res, statusCode, payload) {
  setCorsHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    setCorsHeaders(res);
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  const pathname = url.pathname;

  if (req.method === 'GET' && pathname === '/health') {
    sendJson(res, 200, {
      ok: true,
      service: 'early-warning-mock-server',
      serverTimeUtc: new Date().toISOString(),
    });
    return;
  }

  if (req.method === 'POST' && pathname === '/hubs/opc/negotiate') {
    sendJson(res, 200, signalrHub.negotiate());
    return;
  }

  if (req.method === 'POST' && pathname === '/api/v1/opc/history/query') {
    const body = await readJsonBody(req);
    if (body === null) {
      sendJson(res, 400, { error: 'Invalid JSON request body.' });
      return;
    }
    sendJson(res, 200, simulator.queryHistory(body));
    return;
  }

  // Screens CRUD
  if (pathname === '/api/v1/early-warning/screens') {
    if (req.method === 'GET') {
      sendJson(res, 200, screenStore.list());
      return;
    }
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      if (body === null) {
        sendJson(res, 400, { error: 'Invalid JSON request body.' });
        return;
      }
      sendJson(res, 201, screenStore.create(body));
      return;
    }
  }

  const runtimeRoute = /^\/api\/v1\/early-warning\/screens\/([^/]+)\/runtime-config$/.exec(pathname);
  if (req.method === 'GET' && runtimeRoute) {
    const screen = screenStore.list().find((item) => item.id === decodeURIComponent(runtimeRoute[1]));
    sendJson(res, screen ? 200 : 404, screen ? runtimeConfig(screen) : { error: 'Screen not found.' });
    return;
  }

  if (pathname.startsWith('/api/v1/early-warning/screens/')) {
    const id = decodeURIComponent(pathname.slice('/api/v1/early-warning/screens/'.length));
    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      if (body === null) {
        sendJson(res, 400, { error: 'Invalid JSON request body.' });
        return;
      }
      const updated = screenStore.update(id, body);
      if (!updated) {
        sendJson(res, 404, { error: `Screen '${id}' not found.` });
        return;
      }
      sendJson(res, 200, updated);
      return;
    }
    if (req.method === 'DELETE') {
      const removed = screenStore.remove(id);
      if (!removed) {
        sendJson(res, 404, { error: `Screen '${id}' not found.` });
        return;
      }
      sendJson(res, 200, { ok: true, id });
      return;
    }
  }

  // Warnings
  if (req.method === 'GET' && pathname === '/api/v1/early-warning/warnings') {
    const unitId = url.searchParams.get('unitId');
    const list = activeWarning ? [activeWarning, ...HISTORICAL_WARNINGS] : [...HISTORICAL_WARNINGS];
    const filtered = unitId ? list.filter((w) => w.unitId === unitId) : list;
    sendJson(res, 200, filtered);
    return;
  }

  if (req.method === 'POST' && pathname === '/api/v1/early-warning/warnings/trigger') {
    const body = await readJsonBody(req);
    activeWarning = {
      ...ACTIVE_OXYGEN_WARNING,
      equipCode: body?.equipCode || ACTIVE_OXYGEN_WARNING.equipCode,
      time: new Date().toTimeString().slice(0, 8),
    };
    const updatedTag = simulator.setWarningActive(true);
    signalrHub.broadcastTagChanged(updatedTag);
    sendJson(res, 200, activeWarning);
    return;
  }

  if (req.method === 'POST' && pathname === '/api/v1/early-warning/warnings/recover') {
    activeWarning = null;
    const updatedTag = simulator.setWarningActive(false);
    signalrHub.broadcastTagChanged(updatedTag);
    sendJson(res, 200, { ok: true });
    return;
  }

  // Agent
  if (req.method === 'GET' && pathname === '/api/v1/early-warning/agent/run') {
    const level = url.searchParams.get('level') || 'factory';
    const unitId = url.searchParams.get('unitId') || 'gas';
    const warningParam = url.searchParams.get('warningActive');
    const warningFlag = warningParam !== null ? warningParam === 'true' : Boolean(activeWarning);
    sendJson(res, 200, buildAgentRun(level, unitId, warningFlag));
    return;
  }

  if (req.method === 'POST' && pathname === '/api/v1/early-warning/agent/qa') {
    const body = await readJsonBody(req);
    if (body === null) {
      sendJson(res, 400, { error: 'Invalid JSON request body.' });
      return;
    }
    const prompt = String(body?.prompt || '');
    const unitId = String(body?.unitId || 'gas');
    const oxygenTag = simulator.getTag(1001);
    sendJson(res, 200, buildAgentQaResponse(prompt, unitId, Boolean(activeWarning), oxygenTag?.value));
    return;
  }

  // Fault Injection
  if (req.method === 'POST' && pathname === '/api/v1/early-warning/faults/tag-quality') {
    const body = await readJsonBody(req);
    if (body === null || typeof body.tagId !== 'number') {
      sendJson(res, 400, { error: 'Numeric tagId is required.' });
      return;
    }
    const updated = simulator.applyTagFault(body.tagId, body.quality || 'Bad', body.value);
    if (!updated) {
      sendJson(res, 404, { error: `Unknown tagId ${body.tagId}.` });
      return;
    }
    signalrHub.broadcastTagChanged(updated);
    sendJson(res, 200, { ok: true, tag: updated });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/v1/early-warning/faults/server-disconnect') {
    const body = await readJsonBody(req);
    if (body === null || typeof body.serverId !== 'number') {
      sendJson(res, 400, { error: 'Numeric serverId is required.' });
      return;
    }
    const connected = Boolean(body.connected);
    const state = faultInjector.setServerDisconnect(body.serverId, connected, body.errorMessage);
    signalrHub.broadcastConnectionStateChanged(state);
    sendJson(res, 200, { ok: true, state });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/v1/early-warning/faults/reset') {
    const { recoveredServers, restoredTags } = simulator.resetFaults();
    for (const state of recoveredServers) {
      signalrHub.broadcastConnectionStateChanged(state);
    }
    signalrHub.broadcastBatch(restoredTags);
    sendJson(res, 200, { ok: true, state: faultInjector.getState() });
    return;
  }

  if (req.method === 'GET' && pathname === '/api/v1/early-warning/faults/state') {
    sendJson(res, 200, faultInjector.getState());
    return;
  }

  sendJson(res, 404, { error: `Route not found: ${req.method} ${pathname}` });
});

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  if (url.pathname === '/hubs/opc') {
    signalrHub.handleUpgrade(req, socket, head);
    return;
  }
  socket.destroy();
});

server.listen(PORT, HOST, () => {
  console.log(`[early-warning-mock-server] listening on http://${HOST}:${PORT}`);
});

function shutdown() {
  signalrHub.close();
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
