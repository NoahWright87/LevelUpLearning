/**
 * Bots that play Spellcaster, for checking its balance:
 *   npx vite-node -c vitest.config.ts scripts/simulate-spellcaster.ts [games]
 * Each bot reads, types and slips up at its own rate, then plays several games in a row as one learner.
 */
import { Rng } from "../src/lib/activity/rng";
import { cast, newGame, tick, type Game } from "../src/lib/spellcaster/game";
import { newLearner } from "../src/lib/spellcaster/learner";
import { wavesCleared } from "../src/lib/spellcaster/progress";
import { PICTURE_WORDS, plainWords } from "../src/lib/spellcaster/words";
import { BUILT_IN_LISTS } from "../src/lib/spelling/builtInLists";

const BOTS = { // letters a second, ms to read and think, chance of misspelling a tier 1 word, and more per tier
  beginner: [0.8, 1500, 0.08, 0.1], kid: [1.6, 1100, 0.04, 0.06], adult: [5, 600, 0.02, 0.01],
} as const;
const learners = Number(process.argv[2] ?? 40);
const GAMES = 4;
const pool = [...PICTURE_WORDS, ...plainWords(BUILT_IN_LISTS)];
const tiers = new Map(pool.map((w) => [w.word, w.tier]));
const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

for (const [name, [speed, think, slip, more]] of Object.entries(BOTS)) {
  const games = Array.from({ length: GAMES }, () => ({ waves: [] as number[], minutes: [] as number[], skill: [] as number[] }));
  /** Skill after so many words of the first game. */
  const marks = [5, 10, 20, 40, 80];
  const climbs = marks.map(() => [] as number[]);
  for (let n = 0; n < learners; n++) {
    const rng = new Rng(n * 7919 + 1);
    let learner = newLearner();
    for (const log of games) {
      let game: Game = newGame(learner, pool);
      let time = 0;
      let spell: { id: number; word: string; text: string; done: number; ms: number } | null = null;
      while (game.phase !== "over" && game.wave < 40) {
        game = tick(game, 50, rng).game;
        time += 50;
        if (log === games[0]) marks.forEach((m, i) => { if (game.totals.words >= m && climbs[i].length === n) climbs[i].push(game.learner.skill); });
        if (spell && time >= spell.done) {
          if (game.foes.some((f) => f.id === spell!.id)) game = cast(game, spell.text, spell.ms).game;
          spell = null;
        }
        if (!spell && game.foes.length) {
          const foe = [...game.foes].filter((f) => !f.bonus).sort((a, b) => b.at - a.at)[0] ?? game.foes[0];
          const wrong = foe.word.length > 1 && !foe.shown.every(Boolean) && rng.next() < (slip + more * (tiers.get(foe.word) ?? 1)) / (1 + foe.misses);
          const at = 1 + rng.int(Math.max(1, foe.word.length - 1));
          const text = wrong ? `${foe.word.slice(0, at)}x${foe.word.slice(at + 1)}` : foe.word;
          const ms = (text.length * 1000) / speed;
          spell = { id: foe.id, word: foe.word, text, ms, done: time + think + ms };
        }
      }
      learner = game.learner;
      log.waves.push(wavesCleared(game)); log.minutes.push(time / 60000); log.skill.push(learner.skill);
    }
  }
  console.log(name.padEnd(9), games.map((g, i) => `game ${i + 1}: ${middle(g.waves)} waves, ${middle(g.minutes).toFixed(1)} min, skill ${middle(g.skill).toFixed(1)}`).join(" | "));
  console.log(" ".repeat(9), "first game, skill after", marks.map((m, i) => `${m} words: ${climbs[i].length ? middle(climbs[i]).toFixed(1) : "–"}`).join(", "));
}
