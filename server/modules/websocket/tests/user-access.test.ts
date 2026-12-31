import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';

import { getAccountAccess } from '@/modules/access/index.js';
import { handleShellConnection } from '@/modules/websocket/services/shell-websocket.service.js';
import {
  broadcastToConnectedClients,
  clientUserIds,
  connectedClients,
} from '@/modules/websocket/services/websocket-state.service.js';

function createSocket() {
  const socket = new EventEmitter() as EventEmitter & {
    readyState: number;
    frames: string[];
    closeCode: number | null;
    send: (data: string) => void;
    close: (code: number) => void;
  };
  socket.readyState = 1;
  socket.frames = [];
  socket.closeCode = null;
  socket.send = (data) => socket.frames.push(data);
  socket.close = (code) => {
    socket.closeCode = code;
  };
  return socket;
}

test('a broadcast reaches only the accounts allowed to receive it', () => {
  const allowed = createSocket();
  const refused = createSocket();
  const unknown = createSocket();
  clientUserIds.set(allowed, 1);
  clientUserIds.set(refused, 2);

  for (const socket of [allowed, refused, unknown]) connectedClients.add(socket);
  try {
    broadcastToConnectedClients('private', (userId) => userId === 1);
    assert.deepEqual(allowed.frames, ['private']);
    assert.deepEqual(refused.frames, []);
    assert.deepEqual(unknown.frames, []);

    broadcastToConnectedClients('public', () => true);
    assert.deepEqual(refused.frames, ['public']);
  } finally {
    connectedClients.clear();
  }
});

test('a refused account can neither start a terminal nor attach to a running one', () => {
  let started = 0;
  let emitExit = () => undefined as void;
  const dependencies = {
    resolveProviderSessionId: () => null,
    getAccess: (userId: unknown) => ({ ...getAccountAccess(null), allowShell: userId === 1, canAccessPath: () => true, canAccessSession: () => true }),
    spawnPty: () => {
      started += 1;
      return {
        onData: () => ({ dispose: () => undefined }),
        onExit: (listener: (event: { exitCode: number }) => void) => {
          emitExit = () => listener({ exitCode: 0 });
          return { dispose: () => undefined };
        },
        write: () => undefined,
        resize: () => undefined,
        kill: () => undefined,
      } as never;
    },
  };
  const init = JSON.stringify({
    type: 'init',
    projectPath: process.cwd(),
    sessionId: `user-access-${Date.now()}`,
    provider: 'plain-shell',
    isPlainShell: true,
  });
  const connect = (user?: { id: number }) => {
    const socket = createSocket();
    handleShellConnection(socket as never, dependencies, user);
    socket.emit('message', init);
    return socket;
  };

  const refusedBefore = connect({ id: 2 });
  assert.equal(started, 0);
  assert.equal(refusedBefore.closeCode, 1008);

  const allowed = connect({ id: 1 });
  assert.equal(started, 1);
  assert.equal(allowed.closeCode, null);

  for (const refused of [connect({ id: 2 }), connect()]) {
    assert.equal(refused.closeCode, 1008);
    assert.equal(refused.frames.length, 1);
    assert.match(refused.frames[0], /Terminal access denied/);
  }
  assert.equal(started, 1);
  emitExit();
});
