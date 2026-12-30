// The browser's end of live news (lib/games/live.ts): one WebSocket for each game a page has
// open, shared by everything on the page that wants to hear about it.

import { useEffect, useRef, useState } from 'react';
import type { News } from '../../../lib/games/live';

/** "back" comes after each time the connection opens: news may have been missed, so have a look. */
export type LiveNews = News | { topic: 'back' };

const CHECK_MS = 25 * 1000; // phones and networks can drop a connection without saying so
const ANSWER_MS = 5 * 1000;
const MAX_WAIT_MS = 60 * 1000;

type Listener = { news(news: LiveNews): void; status(connected: boolean): void };

class Connection {
  listeners = new Set<Listener>();
  connected = false;
  private socket: WebSocket | null = null;
  private tries = 0;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private checking: ReturnType<typeof setInterval> | undefined;
  private answer: ReturnType<typeof setTimeout> | undefined;

  constructor(private code: string) {
    this.open();
    document.addEventListener('visibilitychange', this.onVisible);
    window.addEventListener('online', this.onVisible);
  }

  close() {
    document.removeEventListener('visibilitychange', this.onVisible);
    window.removeEventListener('online', this.onVisible);
    this.drop();
    clearTimeout(this.retry);
  }

  private open() {
    clearTimeout(this.retry);
    let socket: WebSocket;
    try {
      const { protocol, host } = window.location;
      socket = new WebSocket(`${protocol === 'https:' ? 'wss' : 'ws'}://${host}/api/games/live/${this.code}`);
    } catch {
      return; // a very old browser: it keeps checking instead
    }
    this.socket = socket;
    socket.onopen = () => {
      this.tries = 0;
      this.checking = setInterval(this.check, CHECK_MS);
      this.setConnected(true);
      this.send({ topic: 'back' });
    };
    socket.onmessage = (event) => {
      clearTimeout(this.answer);
      this.answer = undefined;
      if (event.data === 'pong') return;
      try {
        this.send(JSON.parse(event.data));
      } catch {
        // Something a newer version of the site understands.
      }
    };
    socket.onclose = () => {
      if (this.socket === socket) this.again();
    };
  }

  /** Lets go of the current connection without waiting for the other end. */
  private drop() {
    const { socket } = this;
    this.socket = null;
    clearInterval(this.checking);
    clearTimeout(this.answer);
    this.answer = undefined;
    socket?.close();
    this.setConnected(false);
  }

  private again() {
    this.drop();
    const wait = Math.min(MAX_WAIT_MS, 1000 * 2 ** this.tries++);
    clearTimeout(this.retry);
    this.retry = setTimeout(() => this.open(), wait * (0.75 + Math.random() / 2));
  }

  private check = () => {
    if (this.socket?.readyState !== WebSocket.OPEN || this.answer) return;
    this.socket.send('ping');
    this.answer = setTimeout(() => this.again(), ANSWER_MS);
  };

  private onVisible = () => {
    if (document.hidden) return;
    if (this.socket?.readyState === WebSocket.OPEN) return this.check();
    if (this.socket?.readyState === WebSocket.CONNECTING) return;
    this.tries = 0;
    this.open();
  };

  private setConnected(connected: boolean) {
    if (this.connected === connected) return;
    this.connected = connected;
    this.listeners.forEach((listener) => listener.status(connected));
  }

  private send(news: LiveNews) {
    this.listeners.forEach((listener) => listener.news(news));
  }
}

const connections = new Map<string, Connection>();

/**
 * Calls `onNews` whenever this game changes. Returns whether the connection is up: while it
 * isn't, check for changes as often as you would without it. Keep checking now and then even
 * when it is, because that's also how a game knows a player is still here.
 */
export function useLive(rawCode: string, onNews: (news: LiveNews) => void) {
  const code = rawCode.toUpperCase();
  const [connected, setConnected] = useState(false);
  const latest = useRef(onNews);
  useEffect(() => {
    latest.current = onNews;
  });
  useEffect(() => {
    let connection = connections.get(code);
    if (!connection) connections.set(code, (connection = new Connection(code)));
    const listener: Listener = { news: (news) => latest.current(news), status: setConnected };
    connection.listeners.add(listener);
    setConnected(connection.connected);
    return () => {
      connection.listeners.delete(listener);
      if (connection.listeners.size) return;
      connection.close();
      connections.delete(code);
    };
  }, [code]);
  return connected;
}
