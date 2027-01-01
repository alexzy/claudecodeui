import assert from 'node:assert/strict';

import { act, render } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, test, vi } from 'vitest';

/**
 * Issue #582: when the chat socket dropped, nothing in the UI changed, so a
 * message typed during the outage was lost without the user noticing. The
 * provider now reports `connectionStatus`, which tells a lost connection
 * (`disconnected`) apart from the first handshake (`connecting`, which must not
 * flash a warning on every page load) and from the socket it swaps on purpose
 * when the auth token is refreshed (which must not read as lost either).
 */

type FakeAuth = { user: { id: number } | null; token: string | null; isLoading: boolean; refreshUser?: () => Promise<boolean> };

// Mutable so a test can hand the provider a refreshed token or sign the user
// out. `user` keeps one identity throughout; a fresh object would rebuild
// `connect` on every render.
const AUTH = vi.hoisted(() => {
  const user = { id: 1 };
  return { user, current: { user, token: 'token-1', isLoading: false } as FakeAuth };
});

vi.mock('@/modules/auth', () => ({
  useAuth: () => AUTH.current,
}));

class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  readyState = FakeWebSocket.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: ((error: unknown) => void) | null = null;

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  sent: Array<Record<string, unknown>> = [];

  send(frame: string) {
    this.sent.push(JSON.parse(frame) as Record<string, unknown>);
  }

  serverSends(frame: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }

  // A real socket closed by the page still fires `close`; firing it here means
  // a swap that forgot to detach its handler would be caught.
  close() {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code: 1005 });
  }

  serverOpens() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }

  /** The network or the server ends the socket (or refuses the handshake). */
  serverDrops(code = 1006) {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code });
  }
}

const { WebSocketProvider, useWebSocket } = await import('@/shared/context/WebSocketContext');

/** Every status the provider rendered, in order, so a one-render flash is caught too. */
let seen: string[] = [];
let isConnected: boolean | null = null;
let sendMessage: (message: unknown) => void = () => undefined;
/** Kinds dispatched to subscribers. */
let received: unknown[] = [];

function RecordStatus() {
  const value = useWebSocket();
  seen.push(String(value.connectionStatus));
  useEffect(() => {
    isConnected = value.isConnected;
    sendMessage = value.sendMessage;
  });
  const { subscribe } = value;
  useEffect(() => subscribe((event) => { received.push(event.kind); }), [subscribe]);
  return null;
}

const renderProvider = () => render(<WebSocketProvider><RecordStatus /></WebSocketProvider>);
const socket = (index: number) => FakeWebSocket.instances[index] as FakeWebSocket;
const lastStatus = () => seen[seen.length - 1];

beforeEach(() => {
  vi.useFakeTimers();
  FakeWebSocket.instances = [];
  seen = [];
  isConnected = null;
  received = [];
  AUTH.current = { user: AUTH.user, token: 'token-1', isLoading: false };
  vi.stubGlobal('WebSocket', FakeWebSocket);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('the first handshake reads as connecting, never as a lost connection', () => {
  renderProvider();
  assert.equal(FakeWebSocket.instances.length, 1);
  assert.equal(lastStatus(), 'connecting');
  assert.equal(isConnected, false);

  act(() => socket(0).serverOpens());
  assert.equal(lastStatus(), 'connected');
  assert.equal(isConnected, true);
  assert.ok(!seen.includes('disconnected'), `statuses seen: ${seen.join(', ')}`);
});

test('a dropped socket reads as disconnected through every failed retry, until one opens', () => {
  renderProvider();
  act(() => socket(0).serverOpens());

  act(() => socket(0).serverDrops());
  assert.equal(lastStatus(), 'disconnected');
  assert.equal(isConnected, false);

  // The retry is still handshaking: the connection is not back yet.
  act(() => { vi.advanceTimersByTime(3000); });
  assert.equal(FakeWebSocket.instances.length, 2);
  assert.equal(lastStatus(), 'disconnected');

  // The server is still unreachable.
  act(() => socket(1).serverDrops());
  assert.equal(lastStatus(), 'disconnected');

  act(() => { vi.advanceTimersByTime(3000); });
  assert.equal(FakeWebSocket.instances.length, 3);
  act(() => socket(2).serverOpens());
  assert.equal(lastStatus(), 'connected');
  assert.equal(isConnected, true);
});

test('a first attempt that fails reads as disconnected', () => {
  renderProvider();
  act(() => socket(0).serverDrops());
  assert.equal(lastStatus(), 'disconnected');

  act(() => { vi.advanceTimersByTime(3000); });
  act(() => socket(1).serverOpens());
  assert.equal(lastStatus(), 'connected');
});

test('a token refresh swaps the socket without ever reading as a lost connection', () => {
  const view = renderProvider();
  act(() => socket(0).serverOpens());

  AUTH.current = { ...AUTH.current, token: 'token-2' };
  view.rerender(<WebSocketProvider><RecordStatus /></WebSocketProvider>);

  assert.equal(FakeWebSocket.instances.length, 2, 'the refreshed token opened a new socket');
  assert.equal(socket(0).readyState, FakeWebSocket.CLOSED, 'the old-token socket was closed');
  assert.match(socket(1).url, /token=token-2/);
  // The new socket is still handshaking: not live yet, but not lost either.
  assert.equal(lastStatus(), 'connecting');
  assert.equal(isConnected, false);

  // No reconnect was scheduled for the socket closed on purpose.
  act(() => { vi.advanceTimersByTime(3000); });
  assert.equal(FakeWebSocket.instances.length, 2);

  act(() => socket(1).serverOpens());
  assert.equal(lastStatus(), 'connected');
  assert.ok(!seen.includes('disconnected'), `statuses seen: ${seen.join(', ')}`);
});

test('signing out while the socket is down does not carry the drop into the next sign-in', () => {
  const view = renderProvider();
  act(() => socket(0).serverOpens());
  act(() => socket(0).serverDrops());
  assert.equal(lastStatus(), 'disconnected');

  // The session expires (or the user signs out) during the outage.
  AUTH.current = { user: null, token: null, isLoading: false };
  view.rerender(<WebSocketProvider><RecordStatus /></WebSocketProvider>);
  assert.equal(lastStatus(), 'connecting', 'no connection is lost while nobody is signed in');
  act(() => { vi.advanceTimersByTime(3000); });
  assert.equal(FakeWebSocket.instances.length, 1, 'no reconnect while signed out');

  // Signing in again starts a fresh handshake, which must not read as lost.
  seen = [];
  AUTH.current = { user: AUTH.user, token: 'token-2', isLoading: false };
  view.rerender(<WebSocketProvider><RecordStatus /></WebSocketProvider>);
  assert.equal(FakeWebSocket.instances.length, 2);
  assert.ok(!seen.includes('disconnected'), `statuses seen after sign-in: ${seen.join(', ')}`);
  assert.equal(lastStatus(), 'connecting');

  act(() => socket(1).serverOpens());
  assert.equal(lastStatus(), 'connected');
});

test('signing out while connected stops reporting a live connection', () => {
  const view = renderProvider();
  act(() => socket(0).serverOpens());
  assert.equal(isConnected, true);

  AUTH.current = { user: null, token: null, isLoading: false };
  view.rerender(<WebSocketProvider><RecordStatus /></WebSocketProvider>);
  assert.equal(socket(0).readyState, FakeWebSocket.CLOSED, 'the socket was closed on sign-out');
  assert.equal(lastStatus(), 'connecting');
  assert.equal(isConnected, false, 'isConnected no longer reports the closed socket as live');
});

test('a socket closed because the account changed reads the account again before it reconnects', async () => {
  const refreshUser = vi.fn(async () => {
    AUTH.current = { ...AUTH.current, user: { id: 1 } };
    return true;
  });
  AUTH.current = { ...AUTH.current, refreshUser };
  const view = renderProvider();
  act(() => socket(0).serverOpens());

  act(() => socket(0).serverDrops(1012));
  await act(() => vi.advanceTimersByTimeAsync(3000));
  assert.equal(refreshUser.mock.calls.length, 1);
  // The changed user reconnects, not the timer, so there are never two sockets.
  assert.equal(FakeWebSocket.instances.length, 1);
  view.rerender(<WebSocketProvider><RecordStatus /></WebSocketProvider>);
  assert.equal(FakeWebSocket.instances.length, 2);

  // The server also closes this way when it restarts: then nothing answers yet.
  refreshUser.mockImplementation(async () => false);
  act(() => socket(1).serverDrops(1012));
  await act(() => vi.advanceTimersByTimeAsync(3000));
  assert.equal(FakeWebSocket.instances.length, 3);
});

const sentOfType = (index: number, type: string) => socket(index).sent.filter((frame) => frame.type === type);

test('a message sent into a dead socket that still reads as open is sent again on a new one', () => {
  renderProvider();
  act(() => socket(0).serverOpens());

  act(() => sendMessage({ type: 'chat.send', sessionId: 's', content: 'hello' }));
  const [first] = sentOfType(0, 'chat.send');
  assert.ok(first?.clientMessageId);

  // Nothing comes back: no close event either, as on a cut tunnel.
  act(() => { vi.advanceTimersByTime(8000); });
  assert.equal(lastStatus(), 'disconnected');
  assert.equal(FakeWebSocket.instances.length, 2, 'reconnects at once');

  act(() => socket(1).serverOpens());
  assert.equal(lastStatus(), 'connected');
  assert.deepEqual(sentOfType(1, 'chat.send'), [first], 'same id, so the server can tell a repeat');
  assert.deepEqual(received, ['websocket_reconnected']);

  // Once confirmed it is never sent again.
  act(() => socket(1).serverSends({ kind: 'client_message_received', clientMessageId: first?.clientMessageId }));
  act(() => socket(1).serverDrops());
  act(() => { vi.advanceTimersByTime(3000); });
  act(() => socket(2).serverOpens());
  assert.equal(sentOfType(2, 'chat.send').length, 0);
  assert.ok(!received.includes('client_message_received'));
});

test('messages sent while disconnected go out in order on reconnect, a stop request does not', () => {
  renderProvider();
  act(() => socket(0).serverOpens());
  act(() => socket(0).serverDrops());

  sendMessage({ type: 'chat.send', content: 'one' });
  sendMessage({ type: 'chat.abort', sessionId: 's' });
  sendMessage({ type: 'chat.steer', content: 'two' });

  act(() => { vi.advanceTimersByTime(3000); });
  act(() => socket(1).serverOpens());
  assert.deepEqual(socket(1).sent.map((frame) => frame.content), ['one', 'two']);
});

test('a handshake that never completes is retried', () => {
  renderProvider();
  act(() => { vi.advanceTimersByTime(8000); });
  assert.equal(FakeWebSocket.instances.length, 2);
  act(() => socket(1).serverOpens());
  assert.equal(lastStatus(), 'connected');
});

test('an unsent message is not handed to the next account', () => {
  const view = renderProvider();
  act(() => socket(0).serverOpens());
  act(() => socket(0).serverDrops());
  sendMessage({ type: 'chat.send', content: 'private' });

  AUTH.current = { user: { id: 2 }, token: 'token-2', isLoading: false };
  view.rerender(<WebSocketProvider><RecordStatus /></WebSocketProvider>);
  act(() => socket(FakeWebSocket.instances.length - 1).serverOpens());
  assert.equal(sentOfType(FakeWebSocket.instances.length - 1, 'chat.send').length, 0);
});
