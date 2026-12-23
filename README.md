# Crosstalk

An incremental game about messy cables. Play it at https://crosstalk-tangled.vercel.app

- `src/index.html`: the game
- `src/patches.json`: version number and patch notes, newest first
- `api/scores.mjs`: the leaderboard, runs on Vercel
- `src/admin.html`, `api/admin.mjs`: the admin page and its server side
- `vendor/`: three.js and the fonts, so nothing loads from other sites
- `build.mjs`: puts it all together in `dist/` (needs Node, nothing to install)

Try it locally with a pretend leaderboard: `node build.mjs && node test/server.mjs`, then open http://127.0.0.1:8124

## Releasing a patch

1. Change the game.
2. Add an entry at the top of `src/patches.json` with a new number, the date and time in UTC (`"at": "2026-12-23T22:31Z"`) and notes in English and German. The game shows the time in each player's own time zone.
3. Push to `main`. Vercel updates the site, and GitHub keeps the version under Releases with its own zip.

Players who have the game open get an "update" button. Their progress stays.

| Number | When | Example |
|---|---|---|
| Last | Fixes and small changes | 0.1.0 to 0.1.1 |
| Middle | New content or balance changes | 0.1.4 to 0.2.0 |
| First | The big release | 0.9.0 to 1.0.0 |

## Switching on the leaderboard

In Vercel, open the project, then Storage, and create an Upstash Redis database connected to it. Then redeploy once. The game finds the connection by itself.

## The admin page

`/admin` lists every player, shows their progress and can add money, reset a room or bring it back. In Vercel, open Settings, then Environment Variables, and add `ADMIN_KEY` with a long random password (at least 12 characters, marked as sensitive). Then redeploy. Never put the password into this repository.

## Undoing a bad patch

Undo the change with `git revert`, add a new, higher patch number and push. Never go back to a lower number, because players' browsers only look for higher ones.

## Changing what is saved

The save has its own number, `SAVEV` in the game. Raise it only when the shape of the save changes, write the new number in `fresh()`, and teach `clean()` to read the old one. The game copies the old save before each update, and it never overwrites a save from a newer version.
