import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '@/modules/auth';
import { IS_PLATFORM } from '@/shared/utils';
import { expireAuthSession, isAuthTokenExpired } from '@/shared/authToken';
import type { ServerEvent } from '@/shared/types';


type ServerEventListener = (event: ServerEvent) => void;

/**
 * Where the chat socket stands. `connecting` covers a handshake the provider
 * started on purpose (after sign-in, or with a refreshed token) and the time
 * signed out; `disconnected` a socket that closed on its own (it dropped, or an
 * attempt failed) until a reconnect opens again.
 */
type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

type WebSocketContextType = {
  ws: WebSocket | null;
  /**
   * Sends a frame to the server. What the user said or decided (see
   * `RELIABLE_MESSAGE_TYPES`) is kept until the server confirms it and sent
   * again after a reconnect, so a lost connection delays it instead of losing
   * it. Any other frame is dropped while the socket is down.
   */
  sendMessage: (message: unknown) => void;
  /**
   * Subscribes to every websocket frame. Returns an unsubscribe function.
   *
   * This is the primary consumption API: events are dispatched synchronously
   * to every listener, so rapid back-to-back frames cannot be coalesced or
   * dropped. Frames are deliberately not copied into React state; each
   * listener updates only the state owned by the feature that handles it.
   */
  subscribe: (listener: ServerEventListener) => () => void;
  isConnected: boolean;
  /**
   * Lets the UI tell a lost connection (`disconnected`, reconnecting every few
   * seconds) apart from the first handshake (`connecting`), so it can show the
   * former without flashing on every page load. A socket the provider replaces
   * on purpose, such as on a token refresh, reports `connecting` until the new
   * one opens, never `disconnected`.
   */
  connectionStatus: ConnectionStatus;
};

/** Close code the server sends when an administrator, or the user, changed the account. */
const ACCOUNT_CHANGED_CLOSE_CODE = 1012;

/**
 * Frames that must arrive. Not listed: `chat.subscribe`, which every reconnect
 * sends afresh, and the stop requests, which could hit a later turn than the
 * one they were meant for.
 */
const RELIABLE_MESSAGE_TYPES = new Set([
  'chat.send',
  'chat.edit-send',
  'chat.steer',
  'chat.side_question',
  'chat.permission-response',
]);

/**
 * How long the server may stay silent after a reliable message, or during the
 * handshake, before the socket counts as dead. A browser keeps
 * reporting a socket as open for minutes after a tunnel, Wi-Fi or a sleeping
 * device cut it off, and everything sent meanwhile is lost.
 */
const SILENCE_LIMIT_MS = 8_000;

/** A reliable message awaiting the server's confirmation. */
type UnconfirmedMessage = { id: string; frame: string };

const createClientMessageId = () =>
  // `randomUUID` exists only on https and localhost.
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

const WebSocketContext = createContext<WebSocketContextType | null>(null);

export const useWebSocket = () => {
  const context = useContext(WebSocketContext);
  if (!context) {
    throw new Error('useWebSocket must be used within a WebSocketProvider');
  }
  return context;
};

const buildWebSocketUrl = (token: string | null) => {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  if (IS_PLATFORM) return `${protocol}//${window.location.host}/ws`; // Platform mode: Use same domain as the page (goes through proxy)
  if (!token) return null;
  if (isAuthTokenExpired(token)) {
    expireAuthSession();
    return null;
  }
  return `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}`; // OSS mode: Use same host:port that served the page
};

const useWebSocketProviderState = (): WebSocketContextType => {
  const wsRef = useRef<WebSocket | null>(null);
  const unmountedRef = useRef(false); // Track if component is unmounted
  const hasConnectedRef = useRef(false); // Track if we've ever connected (to detect reconnects)
  /**
   * Listener registry for the subscribe API. A ref (not state) because the
   * set must be readable synchronously inside `onmessage` and never trigger
   * re-renders of the provider tree.
   */
  const listenersRef = useRef(new Set<ServerEventListener>());
  // Drives `isConnected` and the workspace header's "Reconnecting" indicator.
  // Three values rather than a boolean: a first handshake still in flight must
  // not read as a lost connection, or every page load would flash the indicator.
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  // Runs while an answer from the server is due; any frame stops it. A ref, as
  // it is armed and cleared for every frame and nothing renders from it.
  const silenceTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  // Reliable messages in the order they were sent. A ref, because a socket that
  // opens must read it synchronously and nothing renders from it.
  const unconfirmedRef = useRef<UnconfirmedMessage[]>([]);
  // Set by `connect` for the current socket, so `sendMessage` keeps its
  // identity when the token changes.
  const replaceSilentSocketRef = useRef<() => void>(() => undefined);
  const { isLoading: isAuthLoading, token, user, refreshUser } = useAuth();
  const userId = user?.id;

  const dispatch = useCallback((event: ServerEvent) => {
    for (const listener of listenersRef.current) {
      try {
        listener(event);
      } catch (error) {
        console.error('WebSocket listener error:', error);
      }
    }
  }, []);

  const clearSilenceTimeout = useCallback(() => {
    if (silenceTimeoutRef.current) {
      clearTimeout(silenceTimeoutRef.current);
      silenceTimeoutRef.current = null;
    }
  }, []);

  // Gives the server until SILENCE_LIMIT_MS to be heard from. A wait already
  // running is kept, so that sending again and again cannot put it off.
  const expectServerFrame = useCallback((onSilence: () => void) => {
    if (silenceTimeoutRef.current) return;
    silenceTimeoutRef.current = setTimeout(() => {
      silenceTimeoutRef.current = null;
      onSilence();
    }, SILENCE_LIMIT_MS);
  }, []);

  // Detaches a socket before closing it, so that it neither schedules a
  // reconnect nor delivers late frames next to the socket that replaces it.
  const discardSocket = useCallback(() => {
    clearSilenceTimeout();
    const socket = wsRef.current;
    if (!socket) return;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onclose = null;
    socket.onerror = null;
    socket.close();
    wsRef.current = null;
  }, [clearSilenceTimeout]);

  // Named function expression so the reconnect timer below can call itself
  // without reading the `connect` binding while it is still initializing.
  const connect = useCallback(function connect() {
    if (unmountedRef.current) return; // Prevent connection if unmounted
    if (!IS_PLATFORM && (isAuthLoading || !user)) return;
    try {
      // Construct WebSocket URL
      const wsUrl = buildWebSocketUrl(token);

      if (!wsUrl) return console.warn('No authentication token found for WebSocket connection');

      const websocket = new WebSocket(wsUrl);
      // Store connecting sockets too, so a token refresh can close them before
      // their handshake completes with stale credentials.
      wsRef.current = websocket;

      // Waiting for `onclose` can take minutes on a connection that was cut
      // without a goodbye, so a silent socket is replaced at once.
      const replaceSilentSocket = () => {
        if (wsRef.current !== websocket) return;
        console.warn('WebSocket went silent, reconnecting');
        discardSocket();
        setConnectionStatus('disconnected');
        connect();
      };
      replaceSilentSocketRef.current = replaceSilentSocket;
      expectServerFrame(replaceSilentSocket);

      websocket.onopen = () => {
        clearSilenceTimeout();
        setConnectionStatus('connected');
        // Before the reconnect is announced: its subscribe must find the turn
        // these messages start, not an idle session.
        if (unconfirmedRef.current.length > 0) {
          for (const { frame } of unconfirmedRef.current) websocket.send(frame);
          expectServerFrame(replaceSilentSocket);
        }
        if (hasConnectedRef.current) {
          // This is a reconnect — signal so components can catch up on missed messages
          dispatch({ kind: 'websocket_reconnected', timestamp: Date.now() });
        }
        hasConnectedRef.current = true;
      };

      websocket.onmessage = (event) => {
        clearSilenceTimeout();
        try {
          const data = JSON.parse(event.data) as ServerEvent;
          if (data.kind === 'client_message_received') {
            unconfirmedRef.current = unconfirmedRef.current.filter(({ id }) => id !== data.clientMessageId);
            return;
          }
          dispatch(data);
        } catch (error) {
          console.error('Error parsing WebSocket message:', error);
        }
      };

      websocket.onclose = ({ code }) => {
        if (wsRef.current !== websocket) {
          return;
        }
        // Also reached when the very first attempt fails, which is a lost
        // connection too. The effect cleanup detaches this handler before
        // closing a socket on purpose, so a token refresh never gets here.
        clearSilenceTimeout();
        setConnectionStatus('disconnected');
        wsRef.current = null;

        // Attempt to reconnect after 3 seconds
        reconnectTimeoutRef.current = setTimeout(() => {
          if (unmountedRef.current) return; // Prevent reconnection if unmounted
          if (code !== ACCOUNT_CHANGED_CLOSE_CODE) {
            connect();
            return;
          }
          // The new user object makes the effect below reconnect; an ended
          // login signs out. Neither happens while the server restarts.
          void refreshUser().then((isRefreshed) => {
            if (!isRefreshed) connect();
          });
        }, 3000);
      };

      websocket.onerror = (error) => {
        console.error('WebSocket error:', error);
      };

    } catch (error) {
      console.error('Error creating WebSocket connection:', error);
    }
  }, [clearSilenceTimeout, discardSocket, dispatch, expectServerFrame, isAuthLoading, refreshUser, token, user]); // reconnect with current authentication state

  // Declared after `connect` so the effect body does not reference it before
  // initialization. `connect` is memoized on [dispatch, isAuthLoading, token,
  // user] and `dispatch` is stable, so depending on it reconnects on exactly
  // the same transitions as the previous [isAuthLoading, token, user] list.
  useEffect(() => {
    // The cleanup below sets unmountedRef = true. Without this reset, every
    // re-run of the effect (e.g. on token refresh) would short-circuit connect()
    // at its unmounted guard and leave the socket permanently disconnected.
    unmountedRef.current = false;
    if (!IS_PLATFORM && (isAuthLoading || !user)) {
      return undefined;
    }
    connect();

    return () => {
      unmountedRef.current = true;
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      // Keeps the intentionally closed, old-token socket from scheduling a
      // reconnect after the refreshed-token effect has already started.
      discardSocket();
      // What comes next is a socket with a refreshed token, or none after a
      // sign-out or session expiry. Either way it starts from a fresh
      // handshake: the socket closed here is no longer live, and a drop seen
      // before must not show as "Reconnecting" after the next sign-in.
      setConnectionStatus('connecting');
    };
  }, [connect, discardSocket, isAuthLoading, user]); // reconnect after authentication or token refresh

  // A message waiting for a connection belongs to the account that wrote it.
  useEffect(() => () => {
    unconfirmedRef.current = [];
  }, [userId]);

  const sendMessage = useCallback((message: unknown) => {
    const socket = wsRef.current;
    const isOpen = socket?.readyState === WebSocket.OPEN;
    const type = (message as { type?: unknown } | null)?.type;
    if (typeof type === 'string' && RELIABLE_MESSAGE_TYPES.has(type)) {
      const id = createClientMessageId();
      const frame = JSON.stringify({ ...(message as object), clientMessageId: id });
      unconfirmedRef.current.push({ id, frame });
      if (isOpen) {
        socket.send(frame);
        expectServerFrame(() => replaceSilentSocketRef.current());
      }
      return;
    }
    if (isOpen) {
      socket.send(JSON.stringify(message));
    } else {
      console.warn('WebSocket not connected');
    }
  }, [expectServerFrame]);

  const subscribe = useCallback((listener: ServerEventListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const value: WebSocketContextType = useMemo(() =>
  ({
    // Only once open: consumers subscribe when this changes, and a socket
    // handed out during its handshake would not change again when it opens.
    ws: connectionStatus === 'connected' ? wsRef.current : null,
    sendMessage,
    subscribe,
    isConnected: connectionStatus === 'connected',
    connectionStatus,
  }), [sendMessage, subscribe, connectionStatus]);

  return value;
};

/** Mounted once by App; owns the single chat websocket that the chat, project-workspace and task-master modules subscribe to. */
export const WebSocketProvider = ({ children }: { children: React.ReactNode }) => {
  const webSocketData = useWebSocketProviderState();

  return (
    <WebSocketContext.Provider value={webSocketData}>
      {children}
    </WebSocketContext.Provider>
  );
};

export default WebSocketContext;
