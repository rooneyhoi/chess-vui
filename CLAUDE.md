# Chess Vui

Chess-learning PWA: play against Stockfish (WASM, in Web Workers), every move of the user is graded and explained in short notes in Vietnamese, English and German. Vite + TypeScript, no UI framework. GPL-3.0. The product spec is in `docs/spec.md` (draft 0.2, Vietnamese); section numbers quoted in code comments refer to it.

The user writes Vietnamese: reply to them in Vietnamese. Code, comments, commit messages and this file are in English.

## Commands

Run everything from this folder. On Windows run `vitest` from PowerShell, not Git Bash (Git Bash paths make vitest load two copies of itself and every suite fails with "Cannot read properties of undefined (reading 'config')").

- `npm install` installs and copies the engine from `node_modules/stockfish/bin` to `public/stockfish/` (gitignored, done by `scripts/copy-engine.mjs`, also runs before `dev` and `build`).
- `npm run dev` serves on http://localhost:5173. The dev server loads each worker twice (one `ERR_ABORTED` in the console is normal); `npm run build` then `npx vite preview --port 4173` loads it once and is the right place to check performance.
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` must all be green before a commit. CI (`.github/workflows/ci.yml`) runs the same.
- `npx prettier --write src tests` before committing (config in `.prettierrc.json`).
- `tests/explain.test.ts` and the analyzer tests start a real Stockfish through `tests/helpers/nodeTransport.ts`; they use fixed depth (not time) so results are deterministic. A full `npm test` takes about 10 seconds.

## Layout

- `src/core/` rules wrapper (`ChessGame` over chess.js) and shared types.
- `src/engine/` UCI client (`uci.ts`), worker transport, opponent (weakened by `levels.ts`) and analyzer (full strength, cached by FEN, cancellable). The opponent and the analyzer are two separate workers.
- `src/analysis/` grading (`grade.ts`), board helpers (`board.ts`), mistake detectors (`detectors/`), `explain.ts` (picks the reason, builds the language-neutral explain data), `hints.ts` (builds the language-neutral hint for the position the player faces from the analyzer's answer; `describeMoves` turns a UCI or SAN line into `LineStep`s, shared with the notes), `consequence.ts` (what the opponent's reply line really costs the player on the board: mate, material), `score.ts` (score formatting).
- `src/i18n/` i18next setup and settings (`index.ts`: language, notation, change listeners, saved in localStorage: it is needed synchronously at start-up, before IndexedDB opens; it is copied into JSON backups and restored by `applySettings`), `locales/{vi,en,de}.json`, `notation.ts` (SAN piece letters, German K D T L S), `pieces.ts` (`pieceParams`, `squareName`, shared by notes and hints), `note.ts` (note sentences from `Reason` data, `replyLine` and the board).
- `src/core/pgn.ts` PGN export (`exportPgn`, adds tags, never modifies the game) and import (`importPgn`: first game only, `PgnError` codes `empty|invalid|no_moves`).
- `src/storage/` `Repository` interface (`types.ts`), IndexedDB implementation (`idb.ts`, DB `chess-vui` v1: stores `profile`, `games`, `moves` keyed `[gameId, ply]`), in-memory fallback (`memory.ts`, used when IndexedDB is blocked), JSON backup/restore with validation (`backup.ts`). Analyses are stored as language-neutral `MoveAnalysis`. Bump `DB_VERSION` and add an upgrade step for any schema change.
- `src/ui/` board (Chessground; coordinates are drawn by us, outside the board, with `coordinates: false`), advantage bar (`evalbar.ts`, always White's point of view, fed by `Analyzer.evaluate` of the current position), note card and move list (last 10 rows only), hint panel (`hints.ts`), dialogs built on a native `<dialog>` (`modal.ts`): import/backup (`datadialogs.ts`), end-of-game summary with mistake puzzles (`summary.ts`, pure helpers in `src/analysis/summary.ts`), About (`about.ts`). `src/app.ts` wires everything; `mountApp(root, {repo, persistent})` resumes the active game from storage, every change goes through `persist()` / `queueWrite()` (one ordered write queue), and Back/Next (and the arrow keys) only review earlier positions through `viewPly` and `BoardView.view()`: the board is locked, hints are off, the game is untouched; "Take back" is the real undo. `adoptGame()` is the single way a new, resumed or imported game becomes the current one.
- Layout: the top row (`.toprow`, one wrapping flex row) holds language, piece letters, level, colour, New game and a `<details>` Menu (summary, PGN export/import, backup, About); below it the board (with the status line, then the buttons: Back and Next under the outer edges of the board, Take back and Flip centred between them, then the eval-bar toggle) and, from 1100px, the hint panel and notes in a column to its right; narrow screens stack the same order. The size variables (`--board-max`, `--bar`, `--rank-w`) live on `.board-col` so the buttons can line up with the board. The frame's `--board-px` variable is set by `BoardView` because Chessground draws the board slightly smaller than its container; until it is measured (class `measured`) the bar and labels simply stretch to the board cell, so a failed measurement cannot collapse them.
- `tests/fixtures/positions/<reason>.json` one file per mistake type: positive and negative positions, checked against the real engine.

## Rules that are easy to break

- Analysis results are language-neutral data (`MoveAnalysis`, `Reason`). Piece colour is not stored: `note.ts` derives it from the role (the mover's pieces are in danger, the opponent's do the damage) and the mover's colour. Text is built at render time from i18n keys, never stored, so changing language re-renders old notes. Do not put translated strings into analysis objects or storage.
- Mistake detectors follow "when not sure, do not assign a reason": a board pattern is not enough, the engine line must confirm it (material actually lost). No reason means the note shows only the score, the better move and the best line. Every detector needs a positive and a negative fixture.
- Grades are in integer centipawns from the mover's point of view: good under 50, inaccuracy 50-99, mistake 100-199, blunder 200 or more. Already clearly winning or losing positions are not penalised. Thresholds live in `GRADE_THRESHOLDS_CP`.
- Colours: `src/core` uses `'white' | 'black'`, chess.js and `src/analysis/board.ts` use `'w' | 'b'`. Convert at the boundary.
- Chessground: call `cg.stop()` to lock the board (clearing `movable` is not enough) and call it before `set()` so the last move still animates. The package is `@lichess-org/chessground` (the unscoped one is deprecated).
- Engine levels in `levels.ts` are uncalibrated guesses. Level 6 uses `UCI_Elo` and deliberately plays imperfect moves, so tests that need exact moves use a custom full-strength level.
- Stockfish gives bare K+P vs K a fixed bitbase score and may not promote; do not use such positions in tests.

## Toolchain pins and Windows quirks

- `typescript@~6.0` (typescript-eslint does not support 7 yet) and `eslint@^9` (ESLint 10 pulls a package version that does not exist). Do not bump without checking `npm install` still resolves.
- Write JSON and TS files without a BOM. Windows PowerShell 5.1 `-Encoding utf8` adds one; use the Edit/Write tools or `[IO.File]::WriteAllText` with `UTF8Encoding $false`. Do not edit files containing Vietnamese with PowerShell `Get-Content`/`Set-Content` (mojibake).
- `git commit -F -` does not work with PowerShell here-strings; write the message to a file and use `-F file`.
- Vitest 5 hides `console.log` of passing tests; write probe output to a file in the scratchpad when exploring engine lines. Delete probe tests before committing.

## Workflow

- Work in milestones M1-M11 (M1-M9 are done, the rest are in `plan.md`; see the list below); one local commit per milestone, message ends with the `Co-Authored-By` trailer from the session attribution. Push to GitHub only when the user asks.
- If a GitHub push fails on auth, ask the user to run `gh auth login`; never ask for tokens in chat.
- Markdown files: one paragraph is one line, no hard wrapping.
- Translations for English and German are written by Claude and need review by a native speaker before release; say so when touching them.
- Adding UI text: add the key to all three locale files (`tests/i18n.test.ts` fails if the keys or the `{{placeholders}}` differ), use `t()` at render time, and for static markup use `data-i18n`/`data-i18n-aria` (re-applied by `applyTexts()` in `app.ts` when the language changes). Plural messages use `_one`/`_other` keys with `count` (Vietnamese has only `_other`). German word forms (der/den/dem/einen) live in `pieceForm.*` and are used as `{{PieceNom}}`, `{{byAccInd}}` etc.; languages without a form fall back to the bare name.
- Notes (`noteSentences`): the better move and the best line (3 steps, "you / your opponent") are described in words with the SAN in brackets, through `describeStep`, never as bare SAN or numbered "12. e4 e5". Three cases in order: a detector `reason` (sentence plus threat); no reason but `consequence()` finds mate or at least one pawn lost on the board; neither, then only the score and the opponent's best reply, never an invented cause. `MoveAnalysis.replyLine` (opponent's best answer, SAN, at most 3) is optional: analyses stored before M9 lack it, so the risk sentence is left out for them, and an unreadable `fenBefore` falls back to the plain-SAN keys (`note.best_plain`, `note.line`).
- Hints: four steps (where to look, which piece, best move, why plus the engine line) and an optional fifth (the best three moves, `Analyzer.topMoves`: MultiPV 3, then back to 1). A direction or a "why" is only stated when the board or the engine line proves it (same principle as the mistake detectors). The list of three goes through `preferBest` so it never contradicts step 3 when scores are within 15 cp. The panel resets whenever the position changes. Showing hints is not recorded anywhere yet.
- SAN from chess.js always has English letters; run it through `localizeSan()` whenever it is shown.

## Milestones

- M1 scaffold and CI, M2 rules and board, M3 Stockfish opponent in a worker, M4 move grading, M5 mistake detectors and notes, M6 i18n (vi/en/de), piece-letter notation and live language switch, M7 tiered hints: done.
- M8 storage (IndexedDB) with resume on reload, PGN import/export, JSON backup/restore with a reminder, end-of-game summary with the three worst mistakes as puzzles, PWA (`vite-plugin-pwa`, engine precached, offline works, PNG icons in `public/`), About/licence page with the build's commit hash (`__COMMIT__`, injected in `vite.config.ts`): done.
- M9 notes in words (plan.md part A): better move and best line described like hints, opponent's reply stored as `replyLine`, verified consequence (`consequence.ts`) and an honest sentence when nothing concrete is found: done. English and German texts are new and need native review.
- Later versions (v0.2 review and puzzles, v0.3 openings and endgames, v0.4 LLM explanations and accounts) are only sketched in the spec.
- PWA: the service worker only exists in the production build (`npm run build`, `vite preview`); `npm run dev` has none. Icons are PNGs rendered from `public/favicon.svg`. The manifest assumes the app is served from the site root.
- The commit hash on the About page comes from `git rev-parse --short HEAD` at build time (`dev` when git is unavailable); the link goes to `https://github.com/rooneyhoi/chess-vui/tree/<hash>`, so the commit must be pushed for the link to work.
