// The Worker that runs the site. Next.js answers everything (through OpenNext) except one
// address, /api/games/live/CODE, where screens keep a WebSocket open to hear that a game changed.

import { DurableObject } from 'cloudflare:workers';
// @ts-ignore -- made by "npm run build"
import site from './.open-next/worker.js';
import { COOKIE, LOCKED, Reader, keyFor, openKeys, withinGroup } from './lib/games/family';

const LIVE = /^\/api\/games\/live\/([A-Za-z]{4})$/;
const MAX_SCREENS = 100;

/** Not games, but pages every group has one of: the list of running games, and mini games without a game around them. */
const PAGES = ['LIST', 'MINI'];

type Env = { LIVE?: DurableObjectNamespace; GAMES_DB?: Reader; GAMES_FAMILY_CODE?: string };

/** One for each game that's being played. It holds its screens' connections, and sleeps while there's no news. */
export class LiveRoom extends DurableObject {
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    // Lets a screen check its connection without waking this up.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request: Request) {
    const screens = this.ctx.getWebSockets();
    if (request.headers.get('Upgrade') === 'websocket') {
      if (screens.length >= MAX_SCREENS) return new Response('Too many screens', { status: 503 });
      const { 0: theirs, 1: ours } = new WebSocketPair();
      this.ctx.acceptWebSocket(ours);
      return new Response(null, { status: 101, webSocket: theirs } as ResponseInit);
    }
    // Only the site's own code can get here: the address below lets nothing but WebSockets through.
    if (request.method === 'DELETE') {
      for (const screen of screens) screen.close(LOCKED, 'The games are off');
      return new Response(null, { status: 204 });
    }
    const news = await request.text();
    for (const screen of screens) {
      try {
        screen.send(news);
      } catch {
        // It's just closing.
      }
    }
    return new Response(null, { status: 204 });
  }

  webSocketMessage() {} // screens have nothing to say; moves go through the API

  webSocketClose(screen: WebSocket) {
    screen.close();
  }
}

async function connect(request: Request, env: Env, code: string) {
  if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
  if (!env.LIVE || !env.GAMES_DB) return new Response('Not available', { status: 503 });
  // Browsers let any site open a WebSocket to this one, cookies and all, so check where it comes from.
  if (request.headers.get('Origin') !== new URL(request.url).origin) return new Response('Wrong site', { status: 403 });
  const cookie = (request.headers.get('Cookie') || '').split(/;\s*/).find((part) => part.startsWith(`${COOKIE}=`));
  const key = cookie && (await keyFor(await openKeys(env.GAMES_DB, env.GAMES_FAMILY_CODE || ''), cookie.slice(COOKIE.length + 1)));
  if (!key) return new Response('The games are locked', { status: 401 });
  const name = code.toUpperCase();
  if (PAGES.includes(name)) return env.LIVE.get(env.LIVE.idFromName(withinGroup(name, key.group.id))).fetch(request);
  // Another group's game is as good as no game.
  const game = await env.GAMES_DB.prepare('SELECT 1 AS found FROM rooms WHERE code = ? AND group_id = ?').bind(name, key.group.id).first();
  if (!game) return new Response('No such game', { status: 404 });
  return env.LIVE.get(env.LIVE.idFromName(name)).fetch(request);
}

const worker = {
  fetch(request: Request, env: Env, ctx: unknown) {
    const live = new URL(request.url).pathname.match(LIVE);
    return live ? connect(request, env, live[1]) : site.fetch(request, env, ctx);
  },
};

export default worker;
