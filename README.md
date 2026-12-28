This is a starter template for [Learn Next.js](https://nextjs.org/learn).

## Games

`/games/guess-who` is a two-team Guess Who that uses family photos.

- Set `GAMES_FAMILY_CODE` to the code family members type to get in. Without it the game stays locked. Changing it signs everyone out.
- Photos are uploaded on the site, not committed here. On Azure App Service they are kept in `/home/data/games`, which survives deploys and restarts. Locally they go in `.data/games`. Set `GAMES_DATA_DIR` to use another folder.
- Live games are held in the server's memory, so run the site on a single instance.
