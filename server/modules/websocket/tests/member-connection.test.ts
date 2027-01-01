import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

import { closeConnection, initializeDatabase, sessionsDb, userDb, userProjectAccessDb } from '@/modules/database/index.js';
import { broadcastSessionUpserted } from '@/modules/websocket/index.js';
import { handleChatConnection, runDetachedChatTurn } from '@/modules/websocket/services/chat-websocket.service.js';
import { endShellsOfAccount, handleShellConnection } from '@/modules/websocket/services/shell-websocket.service.js';
import { connectedClients } from '@/modules/websocket/services/websocket-state.service.js';
import type { AnyRecord } from '@/shared/types.js';

const base = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'member-connection-')));
const granted = path.join(base, 'granted');
const secret = path.join(base, 'secret');
const previousDatabasePath = process.env.DATABASE_PATH;
let member = 0;

const runs: AnyRecord[] = [];
const decisions: string[] = [];
const steered: string[] = [];
let finishRun: (() => void) | null = null;
const runtime = {
  hasRuntime: () => true,
  hasBackgroundWork: () => false,
  run: (_provider: string, command: string, options: AnyRecord) => {
    runs.push({ command, ...options });
    return command === 'long' ? new Promise<void>((resolve) => { finishRun = resolve; }) : Promise.resolve();
  },
  steer: async (_provider: string, _sessionId: string, command: string) => { steered.push(command); return true; },
  resolveToolApproval: (requestId: string, decision: AnyRecord) => decisions.push(requestId + (decision.rememberEntry ?? '')),
  getPendingApprovalsForSession: (sessionId: string) => [{ requestId: `request-of-${sessionId}` }],
};

function createSocket() {
  const socket = new EventEmitter() as EventEmitter & { readyState: number; frames: AnyRecord[]; closeCode: number | null; send(data: string): void; close(code: number): void };
  Object.assign(socket, { readyState: 1, frames: [], closeCode: null });
  socket.send = (data) => { socket.frames.push(JSON.parse(data)); };
  socket.close = (code) => { socket.closeCode = code; };
  return socket;
}

function connectChat(userId: number) {
  const socket = createSocket();
  handleChatConnection(socket as never, { user: { userId } } as never, { runtime: runtime as never });
  return {
    socket,
    async send(message: AnyRecord) {
      socket.frames.length = 0;
      socket.emit('message', JSON.stringify(message));
      await new Promise((resolve) => setTimeout(resolve, 20));
      return socket.frames;
    },
  };
}

before(async () => {
  mkdirSync(granted);
  mkdirSync(secret);
  closeConnection();
  process.env.DATABASE_PATH = path.join(base, 'auth.db');
  await initializeDatabase();
  userDb.createUser('admin', 'hash', 'admin');
  member = Number(userDb.createUser('member', 'hash').id);
  userProjectAccessDb.replacePaths(member, [granted]);
  sessionsDb.createAppSession('s-granted', 'claude', granted, 'granted');
  sessionsDb.createAppSession('s-secret', 'claude', secret, 'secret');
});

after(() => {
  connectedClients.clear();
  closeConnection();
  if (previousDatabasePath === undefined) delete process.env.DATABASE_PATH;
  else process.env.DATABASE_PATH = previousDatabasePath;
  rmSync(base, { recursive: true, force: true });
});

test('a session of another project looks unknown to a member, whatever the message', async () => {
  const { send } = connectChat(member);
  for (const type of ['chat.send', 'chat.edit-send', 'chat.side_question', 'chat.steer', 'chat.abort', 'chat.stop-task', 'chat.permission-response']) {
    const frames = await send({ type, sessionId: 's-secret', content: 'x', requestId: 'request-of-s-secret', taskId: 't', anchorId: 'a', question: 'q', sideQuestionId: 'q1' });
    assert.deepEqual(frames.map((frame) => frame.code), ['SESSION_NOT_FOUND'], type);
  }
  assert.deepEqual(await send({ type: 'chat.subscribe', sessions: [{ sessionId: 's-secret' }] }), []);
  assert.equal((await send({ type: 'chat.subscribe', sessions: [{ sessionId: 's-granted' }] })).length, 1);
  assert.deepEqual([runs, decisions, steered], [[], [], []]);
});

test('a member answers only approval requests of a session it may open', async () => {
  const { send } = connectChat(member);
  await send({ type: 'chat.permission-response', requestId: 'request-of-s-secret', allow: true });
  await send({ type: 'chat.permission-response', requestId: 'request-of-s-secret', sessionId: 's-granted', allow: true });
  assert.deepEqual(decisions, []);
  await send({ type: 'chat.permission-response', requestId: 'request-of-s-granted', sessionId: 's-granted', allow: true, rememberEntry: 'Bash' });
  assert.deepEqual(decisions, ['request-of-s-granted']);
});

test('a member\'s turn stays in the project and asks before acting', async () => {
  const { send } = connectChat(member);
  await send({ type: 'chat.send', sessionId: 's-granted', content: 'hi', options: { cwd: secret, projectPath: secret, permissionMode: 'bypassPermissions', toolsSettings: { skipPermissions: true } } });
  const run = runs.pop()!;
  assert.deepEqual([run.cwd, run.projectPath, run.permissionMode, run.enforcePermissionMode], [granted, granted, 'default', true]);
  assert.equal(run.toolsSettings.skipPermissions, false);
});

test('a member without the bypass cannot slip a message into someone else\'s running turn', async () => {
  const owner = connectChat(1);
  const colleague = connectChat(member);
  await owner.send({ type: 'chat.send', sessionId: 's-granted', content: 'long', options: { permissionMode: 'bypassPermissions' } });
  assert.equal(runs.pop()?.permissionMode, 'bypassPermissions');
  assert.equal((await colleague.send({ type: 'chat.steer', sessionId: 's-granted', content: 'mine' }))[0].code, 'STEER_UNAVAILABLE');
  await owner.send({ type: 'chat.steer', sessionId: 's-granted', content: 'own' });
  assert.deepEqual(steered, ['own']);
  finishRun?.();
});

test('a turn planned earlier does not run once the account lost the project', async () => {
  const turn = { sessionId: 's-granted', userId: member, content: 'later', options: { permissionMode: 'auto' } };
  assert.equal((await runDetachedChatTurn(turn, { runtime: runtime as never })).started, true);
  assert.equal(runs.pop()?.permissionMode, 'default');
  userProjectAccessDb.replacePaths(member, []);
  assert.equal((await runDetachedChatTurn(turn, { runtime: runtime as never })).started, false);
  userProjectAccessDb.replacePaths(member, [granted]);
  userDb.setActive(member, false);
  assert.equal((await runDetachedChatTurn(turn, { runtime: runtime as never })).started, false);
  userDb.setActive(member, true);
  assert.equal(runs.length, 0);
});

test('sidebar updates of other projects are not sent to a member', async () => {
  connectedClients.clear();
  const { socket } = connectChat(member);
  const owner = connectChat(1).socket;
  await broadcastSessionUpserted('s-secret');
  assert.deepEqual([socket.frames.length, owner.frames.length], [0, 1]);
  await broadcastSessionUpserted('s-granted');
  assert.deepEqual([socket.frames.length, owner.frames.length], [1, 2]);
});

test('a terminal needs the Shell switch and the project, is private, and ends with the right to it', () => {
  const commands: string[][] = [];
  const killed: number[] = [];
  const dependencies = {
    resolveProviderSessionId: () => null,
    spawnPty: ((_shell: string, args: string[]) => {
      const id = commands.push(args);
      return { onData: () => undefined, onExit: () => undefined, write: () => undefined, resize: () => undefined, kill: () => killed.push(id) };
    }) as never,
  };
  const open = (userId: number, message: AnyRecord) => {
    const socket = createSocket();
    handleShellConnection(socket as never, dependencies, { userId });
    socket.emit('message', JSON.stringify({ type: 'init', provider: 'claude', projectPath: granted, ...message }));
    return socket.closeCode;
  };

  assert.equal(open(member, {}), 1008);
  userDb.updateAccountSettings(member, { role: 'member', allowShell: true, allowBypass: false });
  assert.equal(open(member, { projectPath: secret }), 1008);
  assert.equal(open(member, { projectPath: undefined }), 1008);
  assert.equal(open(member, { sessionId: 's-secret', hasSession: true }), 1008);
  assert.equal(commands.length, 0);

  assert.equal(open(member, { bypassPermissions: true }), null);
  assert.doesNotMatch(commands[0].join(' '), /dangerously/);
  // The administrator gets a terminal of their own, not the member's.
  assert.equal(open(1, { bypassPermissions: true }), null);
  assert.equal(commands.length, 2);
  assert.match(commands[1].join(' '), /dangerously/);

  endShellsOfAccount(member);
  assert.deepEqual(killed, [1]);
  endShellsOfAccount(1);
});

test('a message that arrives twice under one client id is confirmed twice and run once', async () => {
  const frame = { type: 'chat.send', sessionId: 's-granted', content: 'repeated', clientMessageId: 'client-1' };
  const ranBefore = runs.length;
  const confirmations = (frames: AnyRecord[]) => frames.filter((entry) => entry.kind === 'client_message_received');

  assert.equal(confirmations(await connectChat(member).send(frame))[0]?.clientMessageId, 'client-1');
  // The repeat comes over a new connection, as after a reconnect.
  const repeat = await connectChat(member).send(frame);
  assert.deepEqual(repeat.map((entry) => entry.kind), ['client_message_received']);
  assert.equal(runs.length, ranBefore + 1);

  // Ids are per account.
  await connectChat(1).send(frame);
  assert.equal(runs.length, ranBefore + 2);
});
