# Genji-kō Poetry Exchange

A small browser game modeled on **Genji-kō (源氏香)**, the incense game named after
*The Tale of Genji*. In Genji-kō, guests smell five incenses and answer with one of
52 patterns showing which were the same. Here the incense is poetry: read five waka
one at a time, remember their wording and imagery, then group the ones that belong to
the same moment in the Tale.

## How the game plays

1. The game draws from the **full collection** of 795 waka. Each poem is shown as a
   provisional English gloss with the Japanese original beneath it
   (`data/genji_glosses.json`).
2. Choose **Easy** (reopen any poem while grouping) or **Normal** (each poem is gone
   once you move on). An unscored **Practice Round** walks through the steps.
3. A game is five rounds. Each round's shape comes from the real Genji-kō draw
   (25 packets, 5 drawn; `src/genjiko.ts`), so every one of the 52 patterns appears
   with its real odds. Read each poem and select **Next Poem**. There is no timer.
4. Color the five poem buttons into groups. Positions count from the right, as in the
   traditional diagrams, and the Genji-kō pattern draws itself as you go.
5. Only an exact pattern earns a 玉. The reveal shows your pattern and the true one,
   the poems, the wording that links them, notes, and source links. After five rounds
   a final record shows your 玉 count.

Every game has a **seed** of six characters (for example `4f7k2q`), shown with a Copy
button after each round and on the final record. **Replay a Game** on the title screen
takes a seed and plays the same five rounds again, on either difficulty.

Sound is on by default and can be turned off from the header; the choice is remembered.
Sound and font credits are in `ASSETS.md` and the in-game **Credits**. The page icon is
the 真木柱 pattern, drawn in code in `index.html`.

Adding `?pilot` to the URL plays the older 15-exchange pilot (`2+2+1` rounds from
`data/genji_poetry_exchanges_pilot.json`), which is kept for reference.

## Running it

Install **Node.js 24 LTS** (24.15 or newer; 22.22.2 or newer in the 22.x line also
works). From the repository root:

```sh
npm ci
npm run dev       # local dev server; open the Local URL Vite prints
npm test          # Vitest logic and interface tests
npm run build     # type-check and build static files into dist/
npm run preview   # serve the build locally
npm run demo      # build, then package dist/genji-poetry-demo.html
```

`npm run demo` writes a single self-contained HTML file with the app, data, fonts and
sounds embedded. It opens offline in any modern browser; only the source links need
internet access.

Tests cover the data schemas, unique IDs, preserved Japanese, the Genji-kō patterns and
draw odds, seeded round generation and the round rules, label-invariant scoring, glosses,
and the full player flow in a simulated DOM.

## Repository structure

```text
.
├── AGENTS.md                         # Development and editorial guidelines
├── ASSETS.md                         # Sound and font credits and licenses
├── README.md
├── data/
│   ├── genji_poems_v2.jsonl          # All 795 waka (text, speaker, sources)
│   ├── genji_buckets.json            # 428 buckets with links and hooks
│   ├── genji_buckets_README.md       # How buckets, links, hooks and glosses work
│   ├── genji_glosses.json            # Provisional English gloss per poem
│   ├── genji_poetry_exchanges_pilot.json  # Curated 15-exchange pilot (?pilot)
│   ├── genji_poetry_exchanges_README.md   # Pilot editorial notes
│   └── archive/                      # v2 exchange notes and the 2026-11-28 link review
├── docs/PROJECT_CONTEXT.md           # Design rationale, trials, decisions
├── scripts/
│   ├── make-demo.mjs                 # Package the single-file offline demo
│   ├── derive_hook_en.py             # Fill English hook words for each link
│   ├── english_stopwords.txt         # Stopwords for derive_hook_en.py
│   ├── subset_fonts.py               # Rebuild the bundled font subsets
│   └── build_buckets.py              # One-time v2 → buckets migration (do not re-run)
├── src/
│   ├── main.ts                       # Validate the data and start the game
│   ├── linkedApp.ts                  # The game: title, reading, coloring, reveal
│   ├── linkedRound.ts                # Round generator and round rules
│   ├── genjiko.ts                    # The 52 patterns, draw odds, diagram SVG
│   ├── buckets.ts                    # Bucket, link and gloss schemas and checks
│   ├── normalize.ts                  # Kana and English normalization for the echo check
│   ├── sound.ts                      # Sound playback and the on/off setting
│   ├── immersive.css                 # Game styles and fonts
│   ├── app.ts, game.ts, style.css    # The ?pilot game
│   └── assets/                       # Fonts and sounds (see ASSETS.md)
├── tests/                            # Vitest tests
├── index.html
├── package.json, package-lock.json
├── tsconfig.json, vite.config.ts
└── .nvmrc
```

Start with the [project context](docs/PROJECT_CONTEXT.md), then the
[bucket documentation](data/genji_buckets_README.md).

## Current status and limits

Built with **TypeScript, Vite, Zod, and Vitest** and plain HTML/CSS. The full collection
(`data/genji_buckets.json`, 428 buckets) is the game, built by `src/linkedRound.ts` under
the round rules in `data/genji_buckets_README.md`. Links and hooks were drafted on
2026-11-28 and still await the owner's review.

There is no backend, persistence beyond the sound setting, telemetry, or public hosting.
Reloading starts over. Round difficulty is not calibrated, so do not treat scores as a
validated measure of skill. Data is bundled in the client; hiding metadata during play is
a presentation rule, not protection against inspection.

English glosses are **provisional interpretations**. Classical Japanese review, comparison
with a critical edition, precise source anchors, publication permissions and attribution
review, and gameplay calibration remain outstanding. `cross_checked` does not imply full
scholarly approval. No external translations have been added.
