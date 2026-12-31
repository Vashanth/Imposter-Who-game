# Imposter Who?

A mobile-first, pass-and-play social deduction game. Add 3–12 players, choose a
word category and settings, then pass one phone around to reveal each player's
secret role.

## Play

1. Everyone privately views their role. Crewmates see the secret word; imposters
   see their role and, optionally, the category.
2. Players give one-word clues in the displayed order and discuss.
3. Vote by group selection or private pass-around ballots. Tied secret ballots
   trigger one revote among the tied players.
4. The crew wins by finding every imposter. Imposters win if they reach parity
   with the crew or remain after two rounds. If enabled, a caught imposter gets
   one guess to steal the win.

Player names, audio preference, and per-category used-word history are stored
locally in the browser. No account or backend is required.

## Install

Deploy over HTTPS, then use the **Install app** button or your browser's
“Install app” / “Add to Home Screen” menu. On iPhone or iPad, open the site in
Safari and choose Share → Add to Home Screen. The app shell is cached for
offline launches after the first successful load.

## Development

```sh
npm install
npm run dev
npm run build
npm run lint
```
