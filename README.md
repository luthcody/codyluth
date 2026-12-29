Cody Luth's personal site. It uses Next.js and runs as a Cloudflare Worker, through the [OpenNext adapter](https://opennext.js.org/cloudflare).

Every push to `master` goes live. In the Worker's build settings, the build command is `npm run build` and the deploy command is `npx wrangler deploy`.

## Checks

`npm test` plays through the game rules and API against a local copy of the database. `npm run lint` and `npm run typecheck` check the code. All three run on GitHub for each pull request.

## Games

`/games/guess-who` is a two-team Guess Who that uses family photos.

- The site runs as a Cloudflare Worker. Photos and live games are stored in the `codyluth-games` D1 database (see `wrangler.toml`), never in this repo.
- Set `GAMES_FAMILY_CODE` as a **secret** on the Worker (Settings → Variables and Secrets). It's the code family members type to get in; the game stays locked without it, and changing it signs everyone out.

`/tv` shows the live game on a TV. It finds the newest game by itself, needs the family code once, and is never sent either team's secret person until the game is over.

To run it locally, put `GAMES_FAMILY_CODE=something` in `.dev.vars`, then:

```bash
npm ci
npx wrangler d1 migrations apply codyluth-games --local
npm run preview
```

`npm run dev` is quicker for working on pages, but the game stays locked there because it has no database.
