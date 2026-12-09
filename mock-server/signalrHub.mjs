import crypto from 'node:crypto';
import WebSocket from 'ws';
import { SEED_KEY_POINTS } from './seedData.mjs';

const RECORD_SEPARATOR = '\x1e';
const WebSocketServer = WebSocket.Server;

function encodeFrame(payload) {
  return `${JSON.stringify(payload)}${RECORD_SEPARATOR}`;
}

export function createSignalRHub(simulator, faultInjector) {
  const wss = new WebSocketServer({ noServer: true });
  const clients = new Map();
  const validTagIds = new Set(SEED_KEY_POINTS.map((p) => p.tagId));
  const validAssetIds = new Set(SEED_KEY_POINTS.map((p) => p.assetId));

  function sendFrame(ws, payload) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(encodeFrame(payload));
    }
  }

  function matchesSubscription(client, tag) {
    if (client.subscribeAll) return true;
    return client.tagIds.has(tag.tagId) || client.assetIds.has(tag.assetId);
  }

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/hubs/opc', 'http://127.0.0.1');
    const connectionId = url.searchParams.get('id') || crypto.randomUUID();
    const client = {
      ws,
      connectionId,
      handshakeDone: false,
      assetIds: new Set(),
      tagIds: new Set(),
      subscribeAll: false,
    };
    clients.set(connectionId, client);

    ws.on('message', (raw) => {
      const text = typeof raw === 'string' ? raw : raw.toString('utf8');
      const frames = text.split(RECORD_SEPARATOR).filter((part) => part.length > 0);

      for (const frameText of frames) {
        let msg;
        try {
          msg = JSON.parse(frameText);
        } catch {
          continue;
        }

        if (!client.handshakeDone) {
          client.handshakeDone = true;
          sendFrame(ws, {});
          // Initial empty snapshot matching OpcHub.OnConnectedAsync
          sendFrame(ws, {
            type: 1,
            target: 'OnTagValuesSnapshot',
            arguments: [
              {
                generatedAt: new Date().toISOString(),
                values: [],
                connectionStates: faultInjector.getServerStates(),
                gatewayInstanceId: simulator.getSnapshot().gatewayInstanceId,
              },
            ],
          });
          continue;
        }

        // Ping
        if (msg.type === 6) {
          sendFrame(ws, { type: 6 });
          continue;
        }

        // Close
        if (msg.type === 7) {
          ws.close();
          continue;
        }

        // Invocation
        if (msg.type === 1) {
          const { invocationId, target, arguments: args = [] } = msg;

          if (target === 'SubscribeToAssets') {
            const assetIds = args[0];
            if (!Array.isArray(assetIds) || assetIds.length === 0) {
              if (invocationId) {
                sendFrame(ws, {
                  type: 3,
                  invocationId,
                  error: 'At least one asset ID is required.',
                });
              }
              continue;
            }
            const allowedAssetIds = assetIds.filter((id) => Number.isInteger(id) && id > 0 && validAssetIds.has(id));
            for (const id of allowedAssetIds) client.assetIds.add(id);

            const snapshot = simulator.getSnapshot({
              scoped: !client.subscribeAll,
              assetIds: Array.from(client.assetIds),
              tagIds: Array.from(client.tagIds),
            });
            sendFrame(ws, {
              type: 1,
              target: 'OnTagValuesSnapshot',
              arguments: [snapshot],
            });
            if (invocationId) {
              sendFrame(ws, { type: 3, invocationId });
            }
            continue;
          }

          if (target === 'SubscribeToTags') {
            const tagIds = args[0];
            if (!Array.isArray(tagIds) || tagIds.length === 0) {
              if (invocationId) {
                sendFrame(ws, {
                  type: 3,
                  invocationId,
                  error: 'At least one tag ID is required.',
                });
              }
              continue;
            }
            const allowedTagIds = tagIds.filter((id) => Number.isInteger(id) && id > 0 && validTagIds.has(id));
            for (const id of allowedTagIds) client.tagIds.add(id);

            const snapshot = simulator.getSnapshot({
              scoped: !client.subscribeAll,
              assetIds: Array.from(client.assetIds),
              tagIds: Array.from(client.tagIds),
            });
            sendFrame(ws, {
              type: 1,
              target: 'OnTagValuesSnapshot',
              arguments: [snapshot],
            });
            if (invocationId) {
              sendFrame(ws, {
                type: 3,
                invocationId,
                result: allowedTagIds,
              });
            }
            continue;
          }

          if (target === 'UnsubscribeFromAssets') {
            const assetIds = Array.isArray(args[0]) ? args[0] : [];
            for (const id of assetIds) client.assetIds.delete(id);
            if (invocationId) sendFrame(ws, { type: 3, invocationId });
            continue;
          }

          if (target === 'UnsubscribeFromTags') {
            const tagIds = Array.isArray(args[0]) ? args[0] : [];
            for (const id of tagIds) client.tagIds.delete(id);
            if (invocationId) sendFrame(ws, { type: 3, invocationId });
            continue;
          }

          if (target === 'SubscribeToAll') {
            client.subscribeAll = true;
            const snapshot = simulator.getSnapshot({});
            sendFrame(ws, {
              type: 1,
              target: 'OnTagValuesSnapshot',
              arguments: [snapshot],
            });
            if (invocationId) sendFrame(ws, { type: 3, invocationId });
            continue;
          }

          if (invocationId) {
            sendFrame(ws, {
              type: 3,
              invocationId,
              error: `Unsupported hub method: ${target}`,
            });
          }
        }
      }
    });

    ws.on('close', () => {
      clients.delete(connectionId);
    });
  });

  const interval = setInterval(() => {
    const changed = simulator.tick();
    if (changed.length === 0 || clients.size === 0) return;

    for (const client of clients.values()) {
      if (!client.handshakeDone) continue;
      const scoped = changed.filter((tag) => matchesSubscription(client, tag));
      if (scoped.length > 0) {
        sendFrame(client.ws, {
          type: 1,
          target: 'OnTagValuesBatch',
          arguments: [scoped],
        });
      }
    }
  }, 500);

  return {
    handleUpgrade(req, socket, head) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    },

    negotiate() {
      const connectionId = crypto.randomUUID();
      return {
        negotiateVersion: 1,
        connectionId,
        connectionToken: connectionId,
        availableTransports: [
          {
            transport: 'WebSockets',
            transferFormats: ['Text', 'Binary'],
          },
        ],
      };
    },

    broadcastTagChanged(tag) {
      if (!tag) return;
      for (const client of clients.values()) {
        if (!client.handshakeDone) continue;
        if (matchesSubscription(client, tag)) {
          sendFrame(client.ws, {
            type: 1,
            target: 'OnTagValueChanged',
            arguments: [tag],
          });
        }
      }
    },

    broadcastBatch(tags) {
      if (!Array.isArray(tags) || tags.length === 0) return;
      for (const client of clients.values()) {
        if (!client.handshakeDone) continue;
        const scoped = tags.filter((tag) => matchesSubscription(client, tag));
        if (scoped.length > 0) {
          sendFrame(client.ws, {
            type: 1,
            target: 'OnTagValuesBatch',
            arguments: [scoped],
          });
        }
      }
    },

    broadcastConnectionStateChanged(state) {
      if (!state) return;
      for (const client of clients.values()) {
        if (!client.handshakeDone) continue;
        sendFrame(client.ws, {
          type: 1,
          target: 'OnConnectionStateChanged',
          arguments: [state],
        });
      }
    },

    close() {
      clearInterval(interval);
      for (const client of clients.values()) {
        client.ws.terminate();
      }
      wss.close();
    },
  };
}
