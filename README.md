# Deepcore Blocks

A cozy mining block puzzle that runs in the browser and installs to the home screen. Plain JavaScript modules, no build step, and it works offline.

Play it: https://taylors-bookshelf.github.io/DeepCore-agy/ (served from `main`, so merging to `main` publishes it)

## Run it

```bash
npm start
```

Then open http://localhost:8080. Add `?debug` for the test hooks on `window.__deepcore` (localhost only).

## Check it

| Command | What it checks |
|---|---|
| `npm test` | Rules, saves and screens, end to end |
| `npm run test:touch` | The same game played with real finger presses, including turning the phone |
| `npm run test:guardrails` | Layout, fonts and touch sizes on phone and tablet |
| `npm run test:sounds` | Every sound against the loudness of the original DeepCore recordings (`OUT=folder` saves them as .wav) |
| `npm run test:screens` | Screens against the pictures in `reference/screens` (Mac only; `npm run refs:update` to re-record) |
| `npm run lint:ds` | Colours, sizes, version numbers, unused imports and art |
| `npm run sim:economy` | Ore supply against what crafting costs (about 2 minutes) |

## Where things are

| Path | What it holds |
|---|---|
| `src/data.js`, `src/maps.js` | Costs, scoring, layers and boards |
| `src/core.js` | Shapes, the piece dealer and the move solver |
| `src/state.js` | Every rule. A move is applied and saved here before anything animates |
| `src/save.js` | Storage, including the backup copy used when a save is damaged |
| `src/ui/` | Screens, drawing, dragging and effects |
| `design/` | Colour and size tokens, and the design contract |

## Releasing

Set the same version in `src/config.js`, `package.json`, `design/tokens.json`, `index.html` and the cache name in `sw.js`. `npm run lint:ds` fails if they differ.
