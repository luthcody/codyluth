This is a starter template for [Learn Next.js](https://nextjs.org/learn).

## Games

`/games/guess-who` is a two-team Guess Who that uses family photos.

- The site runs as a Cloudflare Worker. Photos and live games are stored in the `codyluth-games` D1 database (see `wrangler.toml`), never in this repo.
- Set `GAMES_FAMILY_CODE` as a **secret** on the Worker (Settings → Variables and Secrets). It's the code family members type to get in; the game stays locked without it, and changing it signs everyone out.

How a turn goes:

1. The team's captain asks a question. The role moves to the next player every turn, and passes over anyone who has been away for three minutes.
2. The other team answers yes or no.
3. Teammates suggest which faces to flip or keep. Only the captain can flip them, and ends the turn by locking in.

Instead of asking, the captain can name the secret person. That only counts once every teammate who is around agrees. People without a phone can be added to someone else's, on the same team.

`/tv` shows the live game on a TV. It finds the newest game by itself, needs the family code once, and is never sent either team's secret person until the game is over.

To run it locally, put `GAMES_FAMILY_CODE=something` in `.dev.vars`, then:

```bash
npx @cloudflare/next-on-pages@1
npx wrangler d1 migrations apply codyluth-games --local
npx wrangler dev
```
