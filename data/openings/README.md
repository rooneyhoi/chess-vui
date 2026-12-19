# Opening names

The five files `a.tsv` to `e.tsv` are copied unchanged from https://github.com/lichess-org/chess-openings (the lichess opening database, taken on 2026-12-19, 3,870 lines). Each line has an ECO code, an English name and the moves.

Licence: CC0 1.0 Public Domain Dedication (the data is a collection of facts). See the repository's README.

`npm run build:openings` replays every line with chess.js and writes `src/openings/openings.json`, which the app loads. The generated file is committed, so a build does not depend on the network. After replacing the TSV files, run the script again and commit both.
