Cody Luth's personal site. It uses Next.js and runs as a Cloudflare Worker, through the [OpenNext adapter](https://opennext.js.org/cloudflare).

Every push to `master` goes live. In the Worker's build settings, the build command is `npm run build` and the deploy command is `npx wrangler deploy`.

## Checks

`npm test` plays through the game rules and API against a local copy of the database. `npm run lint` and `npm run typecheck` check the code. All three run on GitHub for each pull request.

## Games

`/games` is the family's games, locked unless the owner has turned them on. `/games/guess-who` is a two-team Guess Who that uses family photos.

- The site runs as a Cloudflare Worker. Photos and live games are stored in the `codyluth-games` D1 database (see `wrangler.toml`), never in this repo.
- `GAMES_FAMILY_CODE`, a secret on the Worker, is the old way in: a code people typed. It stops counting for good the first time the games are turned on from the settings page, and can be deleted after that.

### Groups

The games are played by separate groups of people, such as Family and a group of friends. Each group has its own photos and people, leaderboards, drawings, running games (four at a time each) and sessions, and the owner turns each one on and off by itself at `/settings/games`.

- A device is in one group at a time: the one whose QR code or invite link it opened last. Its cookie is made from that group's session code, and that's how the server knows (`requireGroup` in `lib/games/auth.ts`).
- Every API route looks things up within the device's group. Another group's person, photo, drawing or game answers exactly as if it didn't exist, and so does its live connection. New routes must do the same: use `respond(req, handler, { code })` or `requireGroup(req, code)`, and pass the group on to whatever reads the database. `tests/owner.test.ts` ("groups") tries every route from the other group.
- Only the owner sees across groups, to put someone in a second one ("Add people from another group"). That makes a copy with the same picture, so each group has its own name, picture and scores for them. `people.same_as` remembers they're the same person.
- The texts of questions, ideas and cards (some written by OpenAI) are shared, since nothing in them is private. What each group has already had is in `seen_texts`. OpenAI's spending limit is one for all groups.
- A phone remembers who uses it separately for each group.
- Everything from before there were groups is in the first group, whose id is `family`.

### Turning the games on and off

The owner logs in and turns the games on at `/settings/games`. That makes a random code that only goes round inside QR codes and invite links; a phone that scans or opens one is in until the games are turned off. Turning them off wipes the code, which locks out every phone and TV at once and stops anything that costs money. Photos, drawings and scores stay in the database.

- Everyone else sees the locked page (`app/games/kit/locked.tsx`): what the games are, and why they're closed. It's public, so nothing of the family's belongs on it.
- A locked TV shows its own QR code after "Connect this TV". The owner scans it and says yes, and the TV unlocks by itself.

### Logging in and settings

"Log in" at the top of every page leads to `/settings`, which has a section for each feature of the site. Games is the only one so far. `/owner`, where it used to be, redirects there.

- Logging in uses [Clerk](https://clerk.com) with our own page (`app/login/log-in.tsx`): an email address, then a code. Nobody can register. `CLERK_PUBLISHABLE_KEY` and `OWNER_USER_ID` in `wrangler.toml` say which Clerk app and which account is the owner's; neither is a secret, and no secret key is needed (`lib/accounts.ts` checks Clerk's tokens against its public keys).
- Each section lists the roles that may open it (`lib/sections.ts`). The only role is `owner`, and any other account gets nothing, even if Clerk lets it log in. The page shows only the sections an account may open, and every API route of a section checks again with `requireSection(req, 'games')`.
- To add a section: add it to `SECTIONS`, put its page in `app/settings/<id>/page.tsx`, and start its API routes with `requireSection`. To let somebody else in: add a role, list it on the sections it may open, and have `roleOf` in `lib/accounts.ts` say who has it.
- Clerk's live app only works on codyluth.com. To log in on your own machine, put the development app's `CLERK_PUBLISHABLE_KEY` and a user of it as `OWNER_USER_ID` in `.dev.vars`.

### Guess Who

How a turn goes:

1. The team's captain asks a question. The role moves to the next player every turn, and passes over anyone who has been away for three minutes.
2. The other team answers yes or no.
3. Teammates suggest which faces to flip or keep. Only the captain can flip them, and ends the turn by locking in.

Instead of asking, the captain can name the secret person. That only counts once every teammate who is around agrees. People without a phone can be added to someone else's, on the same team.

`/tv` shows the games in play on a TV: one fills the screen, two sit side by side, and three or four each take a quarter. It finds them by itself, has to be let in by the owner once per session, and is never sent anything secret, such as either Guess Who team's person, until a game is over. Its QR codes sign a phone in and take it straight into a game, with nothing to type.

While no game is running, `/tv` is a screensaver: the family's faces in short scenes picked at random (`app/tv/screensaver/scenes.ts`), with the QR code to start a game always on the screen. `/tv?scene=pong` plays one scene over and over.

Whoever starts a game is its game master. They can pause it, help it along, take a player out or end it, but can't change who wins. At most four games run at once.

Anyone who is waiting can challenge another player to a mini game (Rock Paper Scissors, Tic-Tac-Toe, Four in a Row, Dots and Boxes or Face Race). It pauses and the main game comes back to the front as soon as that player is needed. Mini games also work without a main game: challenge anyone in the family from the games page.

The games settings have stats on how often and how long games are played. A row goes in the `plays` table each time a game starts (`lib/games/plays.ts`), so lobbies that never start leave nothing, and the stats leave out games dropped within a minute.

Phones hear about changes through a WebSocket (`worker.ts` wraps the built site to add it), and check now and then as well.

### Adding a game

Games are built on a shared kit: see [`lib/games/kit/README.md`](lib/games/kit/README.md). Put `GAMES_DEMO=1` in `.dev.vars` to try its example game.

### Family photos

`/games/photos` is the one pool of people that every game uses. Photos can be added as files, by link, by dropping or by pasting, and are then cropped to one person. A group photo can be cut into several.

- Set `OPENAI_API_KEY` as a **secret** on the Worker to have each new photo redrawn as a cartoon. Without it, games use the photos as they are, and those can be drawn once it's set.
- The first two cartoons in the pool are sent along as the style to match. Spending is limited in `lib/games/openai.ts`: 50 drawings a day and $20 a month, plus $2 a month for text that games ask for with `askText`.
- `<Face>` shows when someone's cartoon is being drawn, and changes to it when it's done, on every screen. The faces on a page share one small request for that (`app/games/guess-who/live-faces.ts`).
- The original photo is kept in the same database, so a cartoon can be redrawn or undone.
- `lib/games/links.ts` only fetches ordinary public web addresses, and checks every redirect.

To run it locally, put `GAMES_FAMILY_CODE=something` in `.dev.vars` (it lets you in until you turn the games on), then:

```bash
npm ci
npx wrangler d1 migrations apply codyluth-games --local
npm run preview
```

`npm run dev` is quicker for working on pages, but the game stays locked there because it has no database.
