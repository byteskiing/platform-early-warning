import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { createSignalRHub } from '../signalrHub.mjs';

test('accepts a SignalR WebSocket handshake', async (t) => {
  const simulator = { tick: () => [], getSnapshot: () => ({ gatewayInstanceId: 'test' }) };
  const hub = createSignalRHub(simulator, { getServerStates: () => [] });
  const server = http.createServer();
  server.on('upgrade', (request, socket, head) => hub.handleUpgrade(request, socket, head));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { hub.close(); server.close(); });

  const client = new WebSocket(`ws://127.0.0.1:${server.address().port}/hubs/opc`);
  await once(client, 'open');
  const response = once(client, 'message');
  client.send('{"protocol":"json","version":1}\u001e');
  const [frame] = await response;
  assert.equal(frame.toString(), '{}\u001e');
  client.close();
});
