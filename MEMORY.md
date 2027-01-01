# Project Memory

This file is the cross-chat handoff record for this repository. Keep it short and durable.

## Direction (Oct 2026, restart with Noah)

- **Web app, not desktop.** The 2020–2021 WinForms app was judged not worth carrying forward
  and moved to `archive/`. It gets deleted once the salvage list in `archive/README.md` is done.
- **Look like Noah's other sites.** Same setup as noahwright.dev (`NoahWright87/NoahWrightDev2026`):
  Next.js 15 + React 19, `@noahwright/design` (pinned), same plum + burnt orange palette (the
  package's defaults since 1.7.0, no overrides), ⚙️ settings menu, horizon `SceneFooter`.
  `SettingsMenu.tsx`, `theme.ts` and the base/header/settings CSS in
  `globals.css` were copied from that repo; keep them in step with it.
- **Vision** (from the original README): activities across subjects that track experience so
  kids "level up" school skills; multiple kids on one install. First activities: Spelling, Math.

## Current Decisions

- Activities are listed in `ACTIVITIES` (`src/lib/site.ts`); Matchematics, Spelling, Math and Matching have real
  pages. `/[activity]` renders placeholders for future activities marked `ready: false`.
- Hosting is Netlify via `netlify.toml` (`@netlify/plugin-nextjs`, Node 20), same as noahwright.dev.
- `.npmrc` sets `legacy-peer-deps` because the design package declares React 18 peers
  (noahwright.dev does the same via `NPM_FLAGS` on Netlify).

## Spelling Quiz (Oct 2026)

- First activity, and the one the system gets built around. A web recreation of the old app's
  "classic" quiz; its auto-leveling "adventure" mode is not built yet.
- Difficulty = the old app's settings: show blanks, hint letters to start, fewer hint letters per
  correct answer in the word's streak, times each word must be spelled right to finish, and streak
  penalty on a miss. Presets Intro/Easy/Medium/Hard/Custom keep the old values.
- Scoring changed from the old app on purpose: **stars come from accuracy alone** (kid-friendly;
  94% on Intro got 1.5 stars the old way), and the difficulty multiplier feeds a separate
  **points** number instead. The old multiplier was negative on Intro (int.MaxValue hints); fixed.
- List sorting in the spelling picker and list manager is display-only, defaults to original
  order, and optionally sorts by name (natural, case-insensitive) within existing groups. It
  never changes the saved list order, selection, or quiz word order.
- Word list files and the save file are separate formats: a list file is for sharing lists;
  the save file (below) holds everything, including the lists people added.
- List file format: `{ format: "level-up-learning.spelling-lists", version: 1, lists: [{ id,
  name, grade?, words: [{ word, sentence }] }] }`, `%%` marks the word in a sentence. Import also
  takes a bare list, an array, and words as plain strings. Built-ins live in
  `src/data/spellingLists.json` and are read-only; uploaded and quick-created lists go in the
  save file.
- Speech: Web Speech API. Says the word, then the sentence; on a miss it says the word and spells
  it letter by letter (not the misspelling, which TTS reads badly). Noah requested that example
  sentences not be shown on the quiz screen, since they can give away other answers.
- The answer box is a plain `<input>` with design classes until NoahWright87/design#32 (Input
  ref + native attributes) lands, so spellcheck and autocorrect can be turned off.

## Save File (Oct 2026)

- **Decided with Noah:** everything a person has (players, results, their word lists) is one
  versioned JSON document, `src/lib/save/schema.ts` (`format: "level-up-learning.save"`,
  `version: 5`). It lives in localStorage (`lul.save.v1`, retained for migration) and can be downloaded and uploaded on
  `/progress`. **This is the contract for the future backend/accounts**: the server should store and
  return this same shape, and the download/upload path stays for people without an account (e.g. if
  accounts become paid). Not throwaway work: change it only through `SAVE_VERSION` + `migrate`.
- Results are a **history of sessions** per player (`player.spelling.sessions`, capped at
  `MAX_SESSIONS` = 500); bests, totals and tricky words are worked out from it
  (`src/lib/save/spellingProgress.ts`), so new stats need no migration. Each session also scores
  every list on that list's own words, like the old app's per-list performance.
- Players: several kids per browser, like the old app's users. A "Player 1" is created the first
  time a quiz finishes with nobody picked. Results go to the active player.
- Upload **replaces** what's in the browser (after a confirm showing both sides); there's no merge
  yet. Damaged files keep their valid parts; files from a newer version are refused.
- Device conveniences (last quiz setup, voice, theme) stay out of the save file.
- The first spelling release kept uploaded lists under `lul.spelling.lists.v1`; the store migrates
  them into the save file on first load and removes the old key.

## Gotchas

- **Effects need a block body.** `useEffect(() => window.scrollTo(...))` returns the call's
  value as the cleanup; newer Chrome returns a Promise from `scrollTo`, and the spelling quiz
  crashed with "u is not a function" on the first deploy preview. An ESLint rule in
  `eslint.config.mjs` now rejects expression-bodied effects.
- **Source maps** ship on every Netlify build except production (`next.config.ts` keys off
  Netlify's `CONTEXT`), so preview errors show real names in dev tools.
- Headless Chromium here has no voices and an older `scrollTo`; browser checks fake both
  (several voices, Promise-returning `scrollTo`) to match real Chrome.

## Spelling celebrations (Oct 2026)

- Design 1.6.0 provides the fireworks renderer and trigger API. The spelling app owns
  one stable `useSceneEffects` handle, passes it to `SiteShell`'s footer, and triggers
  one small firework per combo point for correct answers and a large group on quiz completion.
- The hot streak lives in UI-free `QuizState.combo`, spans words/rounds, increments per
  correct answer, and resets on a miss or new quiz. It is separate from each word's hint
  streak. The play screen shows Combo ×N between answers, with escalating cheers.
- Combo ×N launches N small fireworks at fresh random positions; no local tier cap.
  The design renderer bounds particle usage. Unavailable scenes stop the trigger loop.
- Triggers stay in event handlers, outside the UI-free quiz logic. Wrong/blank answers
  and quitting do not celebrate. The design package drops unavailable/offscreen events
  and respects Still/reduced motion; celebrations do not scroll or queue for later.
- Logo, spelling fireworks, and compact quiz layout shipped together in merged PR #30.
- Active quizzes use compact spacing and a smaller scene via public sky/sea height props,
  keeping the fireworks visible. Combo sits in the progress row; Speak shares the Check/Next
  row. A reserved feedback slot keeps the footer from shifting when an answer is checked.

## Open Questions

- Backend and accounts: when, and whether they're paid. The save file above is the data shape.
- Merging an uploaded save into an existing one (today it replaces).

## Math sprint (Oct 2026)

- `/math` is playable: addition/multiplication, 1–3 digits per operand (0–9, 10–99,
  100–999), and goals of 10/30/100 correct; default 30 is a short replayable round.
- Three hearts; a miss costs one, resets combo and shows the correction until Next.
  Correct answers advance immediately and retain input focus. Blank/invalid input is ignored.
- Each correct answer refills a five-second combo timer; expiry resets only combo, never hearts.
  Score = 10 × current combo per correct answer. Fireworks = one small shell per combo point,
  plus a large burst on reaching the goal, through the shared design renderer.
- Rules and clock calculations live in `src/lib/math/game.ts`, with tests beside them.
  Browser timing uses `performance.now()`; submission checks expiry independently of UI ticks.
- Compact scene plus responsive play layout keeps the game and footer within one viewport,
  checked at desktop, phone (including 320×568) and 844×390 landscape sizes.
- Save version 2 migrates version 1 by adding `player.math.sessions`; existing spelling data
  and the storage key stay intact. Completed wins/losses save to the player selected at round
  start, capped at 500 math rounds; quitting doesn't record a result. `/progress` shows math
  totals and recent rounds. Native numeric input uses the existing design#32 workaround.
- Math uses an on-screen numpad on coarse-pointer devices and screens up to 600px wide.
  The answer field is read-only with `inputMode="none"`, and touch play never autofocuses it,
  keeping the OS keyboard closed. Desktop retains typing/Enter. Keypad includes decimal,
  backspace and submit/next; ordinary decimal answers are compared numerically.
  Short-screen layouts put feedback beside the keys to keep the scene stable. The small
  local Button grid is temporary pending NoahWright87/design#37.

## Logo (Oct 2026)

- Noah selected the clean Graduate silhouette: graduation cap, original head/glasses,
  no collar or held objects. Source silhouette/glasses came from
  `NoahWright87/NoahWrightDev2026` `src/lib/logo.ts`.
- Shared paths in `src/lib/logo.ts` render the header via `components/Logo.tsx` and
  the SVG favicon via `app/icon.svg/route.ts`. Header colors follow the site theme;
  favicon colors follow system light/dark mode. Logo is visible at every screen width.

## Matching (Oct 2026)

- `/matching` is a reusable two-column activity. The engine in `src/lib/matching/game.ts`
  accepts plain `{ id, left, right }` pairs; math sources and future subjects use the same rules.
- Default: five rows and a 60-second challenge. Each correct match starts its own 4-second
  replacement timer after subtracting 3 seconds from all existing waits, clamped to due now.
  Customize exposes `spawnSeconds` and `reductionSeconds` (0–120 seconds, tenths supported);
  zero reduction disables acceleration. The current round captures both values at start.
  Setup preferences persist separately in `lul.matching.settings.v1` through
  `lib/matching/storage.ts`, with safe defaults for older/damaged preferences. They are device
  conveniences, not part of the portable save file, so no save-version change is needed.
  Replacements reveal at least two pairs together, independently shuffled into empty slots
  on both sides. The first expired timer releases as many waiting pairs as fit, even when
  later timers haven't expired. Refills still wait for at least two cleared slots and available
  pairs; consumed timers are removed so they cannot spawn again. Match-count rounds reserve
  enough for a final group of two. Two-slot
  decks with odd goals open with one pair, whose expired timer deals a group of two once the
  board is empty; rounds still stop exactly at the target. Saved timing choices stay intact.
  Matched cards fade out over 400 ms; new cards fade in over a fixed 1.5 seconds
  and become selectable after 500 ms. Opening cards are fully visible and ready immediately;
  later clear-the-board deals use the normal fade. Matches accelerate waiting timers, never
  the fade-in. Reduced motion skips the animation while keeping the same readiness timing.
  Customize also offers clear-the-board batches and 2–6 rows. Both styles support timed
  or match-count goals (including a short final board). Small custom decks use fewer cards.
- Quick math sources: 0–9 addition/multiplication, squares 1–12 and simplifying proper fractions
  with reduced denominators up to 10. Boards never contain duplicate prompts or answers.
- Wrong pairs remain, briefly show feedback and add a miss. Either column can be picked first;
  tapping the selected card deselects it. Pure transitions reject stale/rapid taps and check
  time on input, so delayed browser intervals cannot extend a round.
- Custom decks support create/edit/delete, 2–200 pairs, with unique labels per side to avoid
  ambiguity. Save version 3 adds `matching.decks`; v1/v2 progress migrates intact, keeping
  `lul.save.v1`. Decks are shared across players and included in Progress backup/restore.
- Results show round matches, time, misses and accuracy. Save version 4 adds per-player
  Matching history (newest 500 completed rounds), owned by the player selected at round start.
  Source names and settings are captured with results; quitting does not save. Progress shows
  totals and ten recent rounds, and backup/restore includes history. Existing v1–v3 saves migrate. All controls use the design system; card styling is activity-specific.
- Pointer clicks blur cards and never restore board focus; keyboard play retains visible
  focus and moves to an available card if the focused one disappears. The initial board focus
  is on its container so it does not light up an untouched card.
- Active Matching uses the shared compact `ActivityBanner`: matches/attempts, a monospace
  MM:SS countdown (or elapsed clock for match-count goals), and an X exit with an accessible
  name. No activity title, instructions, visible feedback, site nav or footer copy during play.
  `ActivityPage focused` keeps only the cards, banner and scene; setup/results restore the shell.
  Correct matches trigger a small shared firework, and completion with a match triggers a large
  one. Effects stay in the browser hook; misses and quitting do not celebrate.
- Fixed card bounds use shared `components/FittedText.tsx` to maximize real, wrapping text
  inside the available width/height. It refits on content, container resize and font loads;
  this small local workaround tracks NoahWright87/design#39.

## Shared activity UI (Oct 2026)

- Start new games with `src/components/activity/ActivityUI.tsx`: `ActivityPage` owns the
  standard page width/site frame, `ActivityToolbar` the quit bar, `ActivityStats` the labeled
  metrics, `ActivityFeedback` the reserved live region, and `ActivityResults` the heading
  focus and replay/setup actions. Math and Matching share these; Spelling shares results.
- `ActivityBanner` is the compact score/clock/exit alternative; `lib/activity/clock.ts`
  formats MM:SS. `ActivityPage focused` hides site navigation and footer text during play.
  The empty scene content row is hidden with one commented override pending design#40.
- Focused games use `useActivityViewport` and a constrained viewport wrapper (pending
  design#41). It measures `visualViewport.height` with an `innerHeight` fallback, updates on
  browser-bar/orientation changes, and measures content so the scene fills the remaining
  height with its ocean visible. Only focused play locks document scrolling; setup/results
  keep normal flow. Extremely short views can scroll the board region while keeping the sea.
- Shared `.activity-stack`, `.activity-actions`, `.activity-rules` and `.activity-result-score`
  replace per-game composition CSS. Use design `CardGrid` for responsive setup fields and
  design `Link` with `as={NextLink}` for links. Keep game boards and feedback states local.
- `useActivityClock(running, onTick?)` owns the browser interval and monotonic time. Call
  `sample()` on inputs/start; optional ticks let Matching advance fades and deadlines while
  Math derives its combo display from `now`. Rules remain UI-free in `src/lib/<activity>/`.
- Generic statistics belong upstream in NoahWright87/design#38; the shared stats component
  and styles are a small commented workaround. Tinted instructions track design#26.
- PRs should target `main`: the Netlify preview only builds for that base. Math Sprint #31
  is merged; Matching #32 integrates its mobile keypad with the shared activity UI. Keep
  keypad feedback inside the answer form for short-screen grid placement, and target the
  shared statistics' `dt`/`dd` elements in compact keypad styles.

## Matchematics (Dec 2026)

- `/matchematics` (#45) is a roguelite match-three. Marbles add their numbers to their color's
  letter (A–D); the player's formula turns the letters into a score; a shop sits between rounds.
- **Decided with Noah:** for all ages, so difficulty climbs over the run (harder math unlocks in
  the shop by round, targets grow) instead of an age setting; players needn't follow the math to
  play. Huge scores are part of the fun, shown as `1e29`. A formula with no answer (÷ 0, 0^0)
  "fizzles": it scores 0, says why, and recovers. Bags keep three colors of 8+ marbles, 40+ in all.
- Rules in `src/lib/matchematics/`: `num` (numbers past 1e308, as sign + log), `formula`
  (expression tree; rules substitute in order, once per occurrence; like terms merge), `board`,
  `run` (rounds, bag, shop), `progress` (saving). The seed is saved, so reloading can't reroll.
- Refills are finite draws: matched marbles go to a discard pile, reshuffled when the draw pile
  is empty. Bots found random refills play about the same, so the bag idea stayed.
- No color may pass half the bag, refills avoid matches after 5 chains, and a chain stops at 12
  with a reshuffle; together these end chain reactions.
- **Each move scores alone** and is added to the round's score (Noah's call, Dec 2026). Since most
  moves match one color, pair upgrades use "+ 1", like A(B + 1), so a missing color never zeroes a move.
- Upgrades have endless levels and slots can be bought (4, up to 8), so there's always something to
  save for. No duplicates and no A^B: stacked exponents outran every target and made rounds one move long.
- **Tune with** `npx vite-node scripts/simulate-matchematics.ts [runs] [bot]`. Add `free` to
  see what each round could score, which targets are fitted to. Noah found the first version far too
  easy and its rounds too short. Now, median rounds cleared: random play 2, best swap but random
  shopping 3, planned builds 12, over 20 moves a round.
- Every third round has a twist: some negatives, five fewer moves, or one color counts as 1.
- Save version 5 adds `player.matchematics` (`run` in progress, `sessions` newest 500). A move is
  saved before its animation. A damaged run is dropped whole; targets are worked out from the
  round, so retuning them also affects runs in progress.
- **The formula acts itself out** (Noah's ask: Balatro-style spectacle that shows how the math works).
  Matched marbles fly into their letters, then the formula (shown once: letters
  between moves, numbers during one) drops its zeros and solves one step at a time in PEMDAS
  order: + and − back up and crash, × and ÷ smush tall and thin then flatten out, an exponent
  hammers its base, and a number in front of parentheses lifts over them and melts in
  (distributing). The answer slams into the score, which only changes then. `solve.ts` decides the
  steps (tested against the real score); `fx.ts` animates what React drew, finding numbers by
  `data-node`. Formulas over nine steps do all the steps of one kind together. Pacing constants
  are at the top of `useMatchematics.ts`; a tap skips, and reduced motion shows the steps without movement.
- Not built yet from #45: special marbles, consumables, interest and discounts, a fifth color,
  and the reduction, precision and equilibrium modes.

## Spellcaster (Dec 2026)

- `/spellcaster` (#44) is a typing and spelling defense game. Monsters walk down to the wizard and
  are beaten by typing their word. Noah agreed to emoji creatures, a separate picture-word list,
  keyboard first with phones later, and partial spells of 2+ letters that weaken on repeats.
- Rules in `src/lib/spellcaster/`: `words` (pictures, list words, plurals), `match` (near misses and
  pieces), `learner`, `game` (`tick` for time, `cast` for spells), `progress` (saving).
- **Spells resolve in a fixed order:** the exact word beats the closest monster; a plural beats every
  match; a piece slows all that hold it, even alongside an exact hit; a near miss slows the
  closest-spelled monster and keeps its right letters. Pieces are never mistakes.
- **Skill, speed and score are separate.** `skill` picks the words and moves only on spelling;
  `speed` (measured typing) only sets the monsters' pace, so slow typists get slower monsters, not
  easier words. Getting overrun never counts against a word.
- **Difficulty moves with every spell** (Noah found the single letters mind-numbing). Monsters are
  picked as they appear; clean spells climb, faster when quick or on a streak, and a misspelling
  steps back half a level. A quick typist leaves letters in about five and is on the hardest words in a wave or
  two. Being slow climbs less but never drops.
- Each word goes from fully shown, to missing letters, to its picture alone; a miss brings letters
  back. Words with no picture show themselves first, then go blank, so they're never a guess.
- The typed letters are the spell: they fly into the word, and wrong ones bounce off (`fx.ts`).
- **Tune with** `npx vite-node -c vitest.config.ts scripts/simulate-spellcaster.ts [learners]`. At
  launch, slow, middling and fast typists all got games of roughly 3 to 8 minutes.
- Save version 6 adds `player.spellcaster` (`learner`, `sessions` newest 500). Learning is saved
  after each wave; a game itself can't be resumed.
- Not built yet from #44: ARCHER, WALL and REPAIR, and spending points on them.
