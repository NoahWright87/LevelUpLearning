/**
 * Bots that play Matchematics, for checking balance after changing targets, costs or rules:
 *   npx vite-node scripts/simulate-matchematics.ts [runs] [casual|steady|planner] [free]
 * `casual` swaps and shops at random; `steady` takes the best-scoring swap but shops at random;
 * `free` ignores targets and always uses every move, to show how much each round could score.
 * `planner` also picks the purchase, rule order and marbles that raise its estimated score most.
 */
import { buildFormula, evaluate, scoreOf, type Rule, type Totals } from "../src/lib/matchematics/formula";
import { possibleMoves } from "../src/lib/matchematics/board";
import { add, compare, format, fromLog, logOf, mul, type Num } from "../src/lib/matchematics/num";
import { Rng } from "../src/lib/matchematics/rng";
import { buy, formulaOf, buySlot, levelUp, lookup, makeMove, nextRound, picksFor, roundsCleared, sellRule, startRun, targetFor, valueOf, type Marble, type Run } from "../src/lib/matchematics/run";

type Bot = "casual" | "steady" | "planner";
/** Runs still going after this round are stopped, to keep the script quick. */
const MAX_ROUND = 30;
const chains: number[] = [];
let shuffles = 0;
/** Moves used to win, by round. */
const used: number[][] = [];
/** Digits scored each round, win or lose. */
const logs: number[][] = [];

/** Made-up moves to judge a build by: a few groups of three, colors as common as the bag has them. */
const LUCK = (() => { const rng = new Rng(99); return Array.from({ length: 40 }, () => Array.from({ length: 1 + (rng.next() < 0.6 ? 1 : 0) + (rng.next() < 0.35 ? 1 : 0) + (rng.next() < 0.2 ? 2 : 0) }, () => [rng.next(), rng.next(), rng.next()])); })();
function worth(bag: Marble[], rules: Rule[], moves: number): Num {
  const formula = buildFormula(rules);
  let sum: Num = 0;
  for (const move of LUCK) {
    const totals: Totals = { A: 0, B: 0, C: 0, D: 0 };
    for (const luck of move) {
      const { color } = bag[Math.floor(luck[0] * bag.length)];
      const same = bag.filter((m) => m.color === color);
      for (const l of luck) totals[color] += same[Math.floor(((l * 7.3) % 1) * same.length)].value;
    }
    sum = add(sum, scoreOf(evaluate(formula, totals)));
  }
  return mul(sum, moves);
}
const better = (a: Num, b: Num) => compare(a, b) > 0;

/** Improves the order by swapping neighbors until nothing helps. */
function bestOrder(run: Run): Run {
  let rules = run.rules;
  for (let i = 0; i + 1 < rules.length; i++) {
    const next = [...rules];
    [next[i], next[i + 1]] = [next[i + 1], next[i]];
    if (better(worth(run.bag, next, run.moves), worth(run.bag, rules, run.moves))) { rules = next; i = -1; }
  }
  return { ...run, rules };
}

function choosePicks(run: Run, index: number, bot: Bot, rng: Rng): number[] {
  const offer = run.shop!.offers[index];
  if (offer.kind !== "item" || !picksFor(offer.item)) return [];
  const ids = bot === "planner" ? [...run.bag].sort((a, b) => a.value - b.value).filter((m) => offer.item.type !== "paint" || m.color !== (offer.item as { color: string }).color).map((m) => m.id) : rng.shuffle(run.bag.map((m) => m.id));
  return ids.slice(0, picksFor(offer.item));
}

function shop(run: Run, bot: Bot, rng: Rng): Run {
  for (let i = 0; i < 12; i++) {
    const options = run.shop!.offers.flatMap((offer, index) => {
      if (offer.sold || offer.cost > run.coins) return [];
      const picks = choosePicks(run, index, bot, rng);
      let base = run;
      if (offer.kind === "rule" && run.rules.length >= run.slots) {
        if (bot !== "planner") return [];
        base = run.rules.map((_, r) => sellRule(run, r)).reduce((a, b) => (better(worth(b.bag, b.rules, b.moves), worth(a.bag, a.rules, a.moves)) ? b : a));
      }
      const next = buy(base, index, picks);
      return next === base ? [] : [bot === "planner" ? bestOrder(next) : next];
    });
    run.rules.forEach((_, r) => { const next = levelUp(run, r); if (next !== run) options.push(next); });
    const roomier = buySlot(run);
    if (bot === "casual" && roomier !== run) options.push(roomier);
    // A planner with its slots full saves up for another.
    if (bot !== "casual" && run.rules.length >= run.slots && roomier !== run) { run = roomier; continue; }
    if (!options.length) return run;
    if (bot !== "planner") { run = rng.pick(options); continue; }
    const best = options.reduce((a, b) => (better(worth(b.bag, b.rules, b.moves), worth(a.bag, a.rules, a.moves)) ? b : a));
    if (!better(worth(best.bag, best.rules, best.moves), worth(run.bag, run.rules, run.moves))) return run;
    run = best;
  }
  return run;
}

function play(seed: number, bot: Bot): Run {
  const rng = new Rng(seed ^ 0x5bd1e995);
  let run = startRun("sim", seed);
  while (run.phase !== "over" && run.round <= MAX_ROUND) {
    if (run.phase === "shop") { run = nextRound(shop(run, bot, rng)); continue; }
    const marbles = lookup(run.bag);
    const moves = possibleMoves(run.play.board.map((id) => marbles.get(id)!.color));
    let move = rng.pick(moves);
    if (bot !== "casual") {
      const formula = formulaOf(run);
      const value = (m: typeof move) => {
        const totals: Totals = { A: 0, B: 0, C: 0, D: 0 };
        const board = [...run.play.board];
        [board[m.from], board[m.to]] = [board[m.to], board[m.from]];
        for (const c of m.matched) { const marble = marbles.get(board[c])!; totals[marble.color] += valueOf(marble, run.play.twist); }
        return scoreOf(evaluate(formula, totals));
      };
      move = moves.reduce((a, b) => (better(value(b), value(a)) ? b : a), move);
    }
    if (free) run = { ...run, play: { ...run.play, target: run.play.movesLeft > 1 ? fromLog(1, 1e12) : fromLog(-1, 1e12) } };
    const result = makeMove(run, move.from, move.to)!;
    chains.push(result.steps.filter((s) => s.kind === "match").length);
    shuffles += result.steps.filter((s) => s.kind === "shuffle").length;
    const { round, moves: allowed, play: before } = run;
    run = result.run;
    if (run.phase !== "play") {
      if (run.phase === "shop") (used[round] ??= []).push(allowed - run.play.movesLeft);
      (logs[round] ??= []).push(free ? Math.max(0, logOf(run.play.score)) : logOf(run.play.score) - logOf(before.target));
    }
  }
  return run;
}

const free = process.argv[4] === "free";
const count = Number(process.argv[2]) || 200;
const bots = process.argv[3] ? [process.argv[3] as Bot] : (["casual", "steady", "planner"] as Bot[]);
console.log("targets", Array.from({ length: 30 }, (_, i) => format(targetFor(i + 1))).join("  "));
for (const bot of bots) {
  chains.length = 0;
  shuffles = 0;
  used.length = 0;
  logs.length = 0;
  const runs = Array.from({ length: count }, (_, i) => play(i * 7919 + 1, bot));
  const cleared = runs.map(roundsCleared).sort((a, b) => a - b);
  const at = (q: number) => cleared[Math.floor(q * (count - 1))];
  const lost1 = cleared.filter((c) => c === 0).length / count;
  const best = runs.reduce((a, b) => (better(b.best, a.best) ? b : a)).best;
  console.log(`${bot.padEnd(8)} rounds cleared: 10% ${at(0.1)}, median ${at(0.5)}, 90% ${at(0.9)}, most ${at(1)}; lost round 1: ${(lost1 * 100).toFixed(1)}%;`,
    `chain avg ${(chains.reduce((a, b) => a + b, 0) / chains.length).toFixed(2)}, longest ${chains.reduce((a, b) => Math.max(a, b), 0)}; over 8 ${(100 * chains.filter((c) => c > 8).length / chains.length).toFixed(2)}%; shuffles per 100 moves ${(100 * shuffles / chains.length).toFixed(2)}; best ${format(best)} (log ${logOf(best).toFixed(0)})`);
  const mid = (list: number[] = []) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
  if (free) console.log("  digits scored, by round:", logs.slice(1, 31).map((l) => mid(l).toFixed(1)).join(" "));
  else console.log("  moves to win, by round:", used.slice(1, 21).map((u) => mid(u)).join(" "), "| still going:", logs.slice(1, 21).map((l) => l.length).join(" "));
}
