# Crosstalk

An incremental game about messy cables.

- `src/index.html`: the game
- `src/patches.json`: version number and patch notes, newest first
- `vendor/`: three.js and the fonts, so nothing loads from other sites
- `build.mjs`: puts it all together in `dist/` (needs Node, nothing to install)

Play it locally: run `node build.mjs`, then open `dist/index.html`.

## Putting it online the first time

1. Create a repository on GitHub and push this folder to the `main` branch.
2. In the repository, open Settings, then Pages, and set Source to "GitHub Actions".
3. Open Actions and run "Release" once more if the first run failed before step 2.

## Releasing a patch

1. Change the game.
2. Add an entry at the top of `src/patches.json` with a new number, the date and notes in English and German.
3. Push to `main`. The site updates, and the version is saved under Releases with its own zip.

Players who have the game open get an "update" button. Their progress stays.

| Number | When | Example |
|---|---|---|
| Last | Fixes and small changes | 0.1.0 to 0.1.1 |
| Middle | New content or balance changes | 0.1.4 to 0.2.0 |
| First | The big release | 0.9.0 to 1.0.0 |

Work on bigger things in a branch called `dev` and merge it into `main` when it is ready.

## Undoing a bad patch

Undo the change with `git revert`, add a new patch number (0.2.1 bad, 0.2.2 is the undo) and push. Never go back to a lower number, because players' browsers only look for higher ones.

## Changing what is saved

The save has its own number, `SAVEV` in the game. Raise it only when the shape of the save changes, write the new number in `fresh()`, and teach `clean()` to read the old one. The game copies the old save before each update, and it never overwrites a save from a newer version.
