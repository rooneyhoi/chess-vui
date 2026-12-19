# Opening names

The five files `a.tsv` to `e.tsv` are copied unchanged from https://github.com/lichess-org/chess-openings (the lichess opening database, taken on 2026-12-19, 3,870 lines). Each line has an ECO code, an English name and the moves.

Licence: CC0 1.0 Public Domain Dedication (the data is a collection of facts). See the repository's README.

`npm run build:openings` replays every line with chess.js and writes `src/openings/openings.json`, which the app loads. The generated file is committed, so a build does not depend on the network. After replacing the TSV files, run the script again and commit both.

`evals.json` is made by `npm run eval:openings`: Stockfish 19 (lite, single thread) at depth 14 scores every position of every drill card once, as centipawns for the side to move (a mate counts as 1000 minus its distance). `npm run build:drills` turns it into `src/openings/drills.json` (the drill cards with each side's largest loss). It takes about 3 minutes on 8 engines; the script resumes where it stopped and refuses to mix depths.
