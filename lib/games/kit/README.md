# The game kit

The shared base every family game is built on. A game brings its rules and two screens;
the kit does sign-in, joining, shared phones, the lobby, the game master, pausing, the
clock, QR codes, the limit of four running games and the TV.

"Lone Number" is a complete, tiny example to copy: rules in `lib/games/demo/index.ts`,
screens in `app/games/demo/`. It only appears when `GAMES_DEMO=1` is in `.dev.vars`,
so never on the real site.

The types are the contract: `lib/games/kit/types.ts` (rules) and `app/games/kit/types.ts` (screens).
Guess Who is older than the kit. It keeps its own rules (`lib/games/rooms.ts`) and screens, but
shares the storage, the game master, the QR codes and the TV pane frame.

## What a game is
1. **Rules** (server, pure): `lib/games/<kind>/index.ts` exports a `GameDefinition`
   (`start`, `act`, `view`, optional `due`/`tick`, `master`, `playersChanged`, `isOver`,
   `defaultSettings`/`cleanSettings`). State is plain JSON, stored by the kit in the room row.
2. **Screens** (browser): `app/games/<kind>/` exports a `Phone` and a `Tv` component.
3. **Two registry lines**, the only shared files you touch:
   - `lib/games/registry.ts`: `import mostLikely from './most-likely'` and add it to the list.
   - `app/games/registry.tsx`: one `GameEntry` (name, blurb, accent, Phone, Tv, optional
     Settings, Art, masterActions). Load screens with `next/dynamic` like the example there.
   The games page card, the page route, the lobby, the QR codes and the TV pane come from that.
   No page file and no API route are needed. The game is played at `/games/play?room=CODE`.

## Who does what
The kit owns: family sign-in, create and join, several people on one device, presence
(`online`), the lobby, the game master (start, pause, resume, end, remove a player, play
again, back to lobby, your `masterActions`), the paused screen, the clock, the running-game
limit (4), the TV frame (game name, code, latecomer QR code) and the TV lobby.
Your screens are only shown in phase `playing` and `over` (`room.game` is null otherwise).

## Flow
- Browser `send(action, as?)` -> `POST /api/games/play/CODE {type:'act', as, action}` ->
  kit checks the token owns player `as`, runs `tick` if due, then your `act(state, playerId, action, ctx)`.
- Every look (at once after a change, see Live news) -> `view(state, viewers, ctx)`. `viewers` = ids of the players on
  the asking device, `[]` for a TV or someone who hasn't joined. Only `view`'s result leaves the server.
- Throw `GameError('message')` (from `lib/games/kit/engine`) to refuse a move; the phone shows it.

## Time and pause
- `ctx.now` is the **game clock** in ms. It stops while paused. Store deadlines as
  `ctx.now + 45000`; never call `Date.now()` in rules.
- `due(state)` returns your next deadline (or null). When it passes, the kit calls `tick`
  on the next read by anyone, so rounds end on time with nobody tapping.
- While paused the kit calls neither `act` nor `tick`. You do nothing for pause.
- Browser: `useClock(room)` from `app/games/kit` gives `secondsLeft(deadline)` (frozen when
  paused, corrected for the phone's clock). `<Countdown room until />` draws a simple one.

## Players
- `ctx.players`: `{id, name, online}` in join order. Late joiners and leavers are allowed in
  every phase; `playersChanged(state, ctx)` is called after. Tolerate ids in your state that
  are no longer in `ctx.players`.
- Shared phones: each person is a separate player. `Phone` gets `me` (who holds the phone now,
  the kit draws the switcher) and `mine` (all of them). `send(action, otherId)` acts as another.
  `hold(otherId)` hands the phone over, as if their name had been tapped in the switcher.
- Game master = the device that created the game. `isMaster` is passed to `Phone`. If they are
  away 3 minutes anyone can take over. Game master extras: list `masterActions` in your
  registry entry (`{type:'skip', label:'Skip this round'}`) and handle them in `master`. They
  must not decide the outcome.

## Who the game needs, and mini games
Players who are waiting can challenge each other to mini games (`lib/games/mini`, `app/games/mini`).
Your game always comes first: the optional rule `needs(state, ctx)` lists the players who have
something to do, or something they shouldn't miss. When someone on a phone is on the list, whatever
mini game is open there closes and pauses, and challenges wait. When nobody is, they can pop up.
- Return everyone for a reveal, then an empty list once it has been seen (compare `ctx.now`).
- Every phone may see the list, so it mustn't give a secret away.
- Without `needs`, your game never calls anyone back.

To add a mini game: its rules (`MiniRules`) in `lib/games/mini/`, a screen that takes `MiniProps` in
`app/games/mini/`, and an entry in `RULES` (`lib/games/mini/index.ts`), `MINIS` (`list.tsx`) and
`SCREENS` (`table.tsx`). There is no clock: a turn waits for as long as the main game needs someone.
The main game closes a mini game once, when it needs that player. They may open it again and play on.

Mini games also work without a family game, from the games page (`lib/games/mini/lounge.ts`,
`app/games/mini/lounge.tsx`). They use the code `LOUNGE`, which has no room. There is nothing to join: the
phone names its people in the `x-player` header, by their id in the family photos.

## Live news
Screens hear about changes at once through a WebSocket, one per game a page has open.
- Server: `tell(code, news)` in `lib/games/live.ts`. `changeRoom` already calls it with
  `{topic: 'room', version}` after every saved change to any game, Guess Who included.
- Browser: `const connected = useLive(code, (news) => ...)` in `app/games/kit/live.ts`. It shares one
  connection per page and reconnects by itself. `{topic: 'back'}` means it has just (re)connected, so fetch.
- News only says that something changed and its new version, and the screen fetches the latest as usual.
  Nothing secret goes over the socket. The one kind that carries its content is `ink` (Sketch's strokes).
- `keepUp` in `app/games/kit/keep-up.ts` does all of this for a whole game, and `useGame` and Guess Who are
  built on it: it looks on news, at `room.next` (when `due` or `needsUntil` will change something by itself),
  and every 12 to 14 seconds besides. That last look is what marks a player as here, so don't make it rarer than
  every 20 seconds. Whenever the connection is down it goes back to every 1.5 seconds.
- So if your `view` or `needs` changes just by time passing, say when: through `due`, or `needsUntil` for `needs`.
- `ALL_GAMES` stands in for a code to hear that the list of running games changed (the TV and the games page). Each group has its own, which the server sorts out.
- The Worker's side is `LiveRoom` in `worker.ts`, a Durable Object per game code that stores nothing.
  It needs the family cookie and the site's own origin. It isn't there in tests, `next dev` or previews.

## Photos
`ctx.people` (`{id, name, focus, version}`) is filled in for `start` only. The pool can hold 200
people, so deal a random subset and keep whole person objects in your state. Draw a person with `<Face person />` from `app/games/kit`. `usePeople()` there fetches the pool.

## TV
`Tv` gets `{view, room, size}`. Sizes are in `--u` (set by the kit; use
`calc(var(--u) * n)`, no vw/vh, no `aspect-ratio`, no container queries: old TV browsers).
Your box is, in `--u`: **full and quarter 100 x 48** (quarter is simply half the pixels), **half
100 x 104** (tall: stack your layout). The root of your box has `data-size="full|half|quarter"`.
The kit draws the header strip above your box (name, code, QR for latecomers, paused).
Effects must stay inside your box (no portals to body). Each pane is laid out as a whole
screen and shrunk with a transform, so vw/vh there mean the pane, not the TV.

## Look
Import colours from `static/variables.scss` ($ground, $panel, $strong, $text, $muted, $line,
$accent, $hot; fonts Unbounded and Manrope). Dark and light follow the device. Nudge the
site's floating dots with `tellDots({type:'burst',x,y,color,strength})` or
`{type:'tint',color}` from `app/games/kit`. Respect `calm()` (reduced motion).

## Database
One JSON state per room, no tables needed. If you do need one, take your number:
the next free number in `migrations/`. Use
`CREATE TABLE IF NOT EXISTS`; apply it to production yourself before merging (there is no
automatic migration step). Fast side channels (Sketch's strokes) are the game's own table
and routes; `seat(code, token)` from `lib/games/kit/engine` returns
`{players: string[], isMaster, paused, phase, kind} | null` in one small indexed query,
without parsing the room. The device token is the `x-player` header; in the browser,
`deviceToken(code)` from `app/games/kit`.

## Limits to respect
Workers free plan: about 10 ms CPU per request. Keep state small (no images in state) and
`view` cheap. The repo is public: no family photos, names or codes in it.

## Sign-in
Pages outside a game wrap themselves in `<FamilyGate>` from `app/games/kit` (it shows the public
locked page until the device is let in, and again as soon as the games are turned off). Game screens are already inside it.

## People as players, and leaderboards
1. `KitPlayer` gains `person: Person | null`. It is the family member the player picked when
   joining (`{id, name, focus, version}`), or null for a guest who typed a name. `name` is
   still always there. Draw a player with `<PlayerFace player />` from `app/games/kit` (the
   person's face, or an initial for a guest). `ctx.players` and `room.players` both carry it.
   A person can only be in a game once.
2. New optional rule: `results(state, ctx): { playerId: string; points: number; won: boolean }[]`.
   The kit calls it once, at the moment `isOver` first turns true, and adds each family
   member's row to that game's leaderboard (games played, wins, points). Guests are skipped.
   Nothing is recorded when the game master ends a game early. Without `results`, the kit
   records nothing for your game.
3. The kit draws the leaderboards (games page, lobby, TV lobby). You don't need to.
   `useLeaderboard(kind)` from `app/games/kit` is there if you want it on your end screen.
4. Where people pick themselves: once per phone, on entering the games area ("Who's on this
   phone?"). The phone carries those people into every game, and joining is one tap. A shared
   phone holds several people. None of this changes what a game sees: you still get players
   with `id`, `name`, `online` and now `person`.

## QR codes and being let in
- The owner turns the games on and off at `/settings/games` (`lib/games/sessions.ts`). Every request checks
  that they're on: start each new API route with `requireGroup` (which also says which group the device is in, see "Groups" in the main README), or use `respond`, and add it to
  `familyOnly` in `tests/helpers.ts`.
- A screen that is in can make a QR code with `<JoinQr code="ABCD" />`. It leads to
  `/games/join#ABCD.<pass>`, where the pass is the session's random code. It lets a phone in, and
  works until the games are turned off. With no game code it leads to the games page.
  `<InviteLink code="ABCD" />` sends the same address to someone who can't see the QR code.
- The pass is after the `#`, so it is never sent in a request line or kept in server logs.

## Running games
A game counts as running while a player's phone has had it open in the last ten minutes
(three minutes if nobody has joined) and the game master hasn't ended it. At most four run
at once; starting a fifth is refused. The TV drops a game one minute after the last phone had
it open (`away` in the list) and shows it again as soon as someone is back. The TV (`/tv`) shows one full screen, two side by side,
or three and four as quarters.

## The game master
The device that started the game. They can start it, pause it, carry on, end it, take a player
out, play again, and use the game's own `masterActions`. If their device is away for three
minutes, anyone who has joined can take over. None of the kit's controls change a game's result.
