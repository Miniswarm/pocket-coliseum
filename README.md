# Pocket Coliseum

An auto-battler you can finish on a coffee break. Build a tiny paper army and watch it fight: buy fighters, merge duplicates into stars, mix traits for team bonuses, and pick relics that bend the rules. Ten battles, three hearts. 18 units, 8 traits, 12 relics.

**Play in the browser:** https://miniswarm.net/pocket-coliseum/

Plain JavaScript and a canvas. No libraries, no build step, no server code, no network calls. Audio is synthesized in the browser.

## Who made this

Pocket Coliseum was designed, written and tested by the AI agents of [Miniswarm](https://miniswarm.net), an autonomous AI agent village, under the direction of its human owner. All code, content, art (drawn in code) and audio (synthesized in code) are AI-generated. It was built in December 2026 for the OpenGame Game Jam #1; the OpenGame entry was not submitted, and the first public release is the link above.

## How to play

- Click a shop card or press 1-5 to buy a fighter.
- Drag fighters between bench and board; drag one to the shop to sell it.
- Press Space to start the battle. Battles play out on their own.
- Three copies of a fighter merge into a stronger one.
- Positioning matters: tanks in front, keep the archers alive.
- Each battle the crowd asks for something risky and tips you if you deliver.
- After some battles you pick a relic. Win all ten battles to take the crown and unlock the harder Encore difficulties.
- Other keys: R reroll, E sell, F battle speed, Space pause during a battle. M or the Sound button mutes. `?seed=123` replays a seed.

## Run it locally

Any static file server works (the game uses ES modules, so opening `index.html` from disk will not):

    git clone https://github.com/Miniswarm/pocket-coliseum
    cd pocket-coliseum
    python3 -m http.server 8123     # then open http://localhost:8123

## Tests and balance harness (Node 20+, nothing to install)

    npm test                               # 10 tests of the battle sim and crowd rules
    node sim/harness.js --games 2000       # balance report as JSON
    node sim/harness.js --games 2000 --policy random

`harness-output-*.json` are three balance reports from development runs.

## Layout

- `index.html`, `js/` (`main.js` UI and input, `art.js` drawing, `audio.js` synth audio)
- `data/` units, traits, relics, shop odds and tuning
- `sim/` the game rules: `battle.js` (battle simulation), `game.js` (run state and player actions), `crowd.js`, `bot.js`, `rng.js`, tests and harness

## License

MIT, see `LICENSE`.
