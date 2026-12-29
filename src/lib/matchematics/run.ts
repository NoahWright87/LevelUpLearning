/** A run: rounds of match-three with a shop between them. Pure functions over plain, savable data. */
import { areNeighbors, CELLS, deal, fall, findMatches, possibleMoves, quietPick, swapped } from "./board";
import { buildFormula, COLORS, evaluate, levelOf, RULE_KINDS, RULES, scoreOf, type Color, type Rule, type Totals } from "./formula";
import { add, compare, fromLog, logOf, MAX_LOG, reaches, type Num } from "./num";
import { Rng } from "../activity/rng";

export type Marble = { id: number; color: Color; value: number };
/** Every third round changes something for that round only. `counting` makes one color all ones. */
export type Twist = { kind: "negatives"; ids: number[] } | { kind: "hurry" } | { kind: "counting"; color: Color };

export type Play = {
  board: number[];
  /** Marbles wait in `draw`; matched ones go to `discard`, which is shuffled back in when `draw` runs out. */
  draw: number[];
  discard: number[];
  /** Every move is scored by itself and added on here. */
  score: Num;
  /** What the round's best move matched, for the shop to show upgrades with. */
  bestMove: { totals: Totals; score: Num };
  movesLeft: number;
  target: Num;
  twist: Twist | null;
};

export type MarbleItem =
  | { type: "pack"; color: Color; value: number; count: number }
  | { type: "paint"; color: Color; count: number }
  | { type: "polish"; amount: number; count: number }
  | { type: "remove"; count: number }
  | { type: "moves" };
export type Offer = { cost: number; sold: boolean } & ({ kind: "rule"; rule: Rule } | { kind: "item"; item: MarbleItem });
export type Shop = { offers: Offer[]; rerolls: number; earned: { win: number; moves: number } };

export type Run = {
  id: string;
  seed: number;
  round: number;
  phase: "play" | "shop" | "over";
  coins: number;
  /** Moves each round, before any twist. */
  moves: number;
  bag: Marble[];
  nextId: number;
  rules: Rule[];
  /** How many rules fit; more can be bought. */
  slots: number;
  play: Play;
  shop: Shop | null;
  /** The best score of any round, and moves made in all. */
  best: Num;
  movesMade: number;
};

export const START_SLOTS = 4;
export const MAX_SLOTS = 8;
export const MAX_LEVEL = 999;
export const MIN_BAG = 40;
export const MAX_BAG = 120;
export const MIN_COLOR = 8;
const MIN_COLORS = 3;
export const MAX_VALUE = 999;
export const START_MOVES = 20;
export const MAX_MOVES = 30;
const HURRY = 5;
/** After this many chain reactions, new marbles are chosen not to match, so chains wind down. */
const CALM_AFTER = 5;
const STOP_AFTER = 12;

const sameRule = (a: Rule, b: Rule) => a.kind === b.kind && a.color === b.color && a.with === b.with;
export const hasRule = (run: Run, rule: Rule) => run.rules.some((r) => sameRule(r, rule));
/** A second copy isn't sold, since leveling up the first does that job without stacking exponents out of reach. */
export const canAddRule = (run: Run, rule: Rule) => run.rules.length < run.slots && !hasRule(run, rule);

export const noTotals = (): Totals => ({ A: 0, B: 0, C: 0, D: 0 });
export const lookup = (bag: readonly Marble[]) => new Map(bag.map((m) => [m.id, m]));

/**
 * Targets, as a number of digits. Fitted to what bots can score with every move (`free` in the
 * simulator) so a round takes most of its moves. A good build gains digits at a steady rate and
 * the target gains them faster and faster, so every run meets its match someday.
 */
export function targetFor(round: number): Num {
  const r = round - 1;
  const log = 2.5 + 0.13 * r + 0.026 * r ** 2 + 0.0009 * r ** 3;
  if (log >= 300) return fromLog(1, Math.min(MAX_LOG / 10, Math.round(log)));
  const exponent = Math.floor(log);
  const lead = Math.round(10 ** (log - exponent) * 10) / 10;
  return Math.round(lead * 10) * 10 ** (exponent - 1);
}

/** What a marble adds this round, after any twist. */
export function valueOf(marble: Marble, twist: Twist | null): number {
  if (twist?.kind === "negatives" && twist.ids.includes(marble.id)) return -marble.value;
  if (twist?.kind === "counting" && twist.color === marble.color) return 1;
  return marble.value;
}

export const formulaOf = (run: Run) => buildFormula(run.rules);

function beginRound(run: Run, round: number, rng: Rng): Run {
  let twist: Twist | null = null;
  if (round % 3 === 0) {
    const kind = rng.pick(["negatives", "hurry", "counting"] as const);
    twist = kind === "negatives" ? { kind, ids: rng.shuffle(run.bag.map((m) => m.id)).slice(0, Math.round(run.bag.length / 6)) }
      : kind === "counting" ? { kind, color: rng.pick(COLORS.filter((c) => run.bag.some((m) => m.color === c))) } : { kind };
  }
  const marbles = lookup(run.bag);
  const { board, rest } = deal(run.bag.map((m) => m.id), (id) => marbles.get(id)!.color, rng);
  return {
    ...run, round, phase: "play", shop: null,
    play: { board, draw: rest, discard: [], score: 0, bestMove: { totals: noTotals(), score: 0 }, movesLeft: run.moves - (twist?.kind === "hurry" ? HURRY : 0), target: targetFor(round), twist },
    seed: rng.seed,
  };
}

export function startRun(id: string, seed: number): Run {
  // Each color starts with two each of 1 to 6.
  const bag = COLORS.flatMap((color) => [1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6].map((value) => ({ color, value }))).map((m, i) => ({ id: i + 1, ...m }));
  const run: Run = {
    id, seed, round: 1, phase: "play", coins: 0, moves: START_MOVES, bag, nextId: bag.length + 1, rules: [], slots: START_SLOTS, shop: null, best: 0, movesMade: 0,
    play: { board: [], draw: [], discard: [], score: 0, bestMove: { totals: noTotals(), score: 0 }, movesLeft: 0, target: 0, twist: null },
  };
  return beginRound(run, 1, new Rng(seed));
}

/** One beat of a move for the screen to play back. */
export type Step =
  | { kind: "match"; cells: number[]; gains: { color: Color; amount: number; cells: number[] }[]; board: number[]; totals: Totals }
  | { kind: "shuffle"; board: number[] };

/** Swaps two marbles and lets everything settle. Null if the swap makes no match (it costs nothing). */
export function makeMove(run: Run, from: number, to: number): { run: Run; steps: Step[] } | null {
  if (run.phase !== "play" || !areNeighbors(from, to) || Math.min(from, to) < 0 || Math.max(from, to) >= CELLS) return null;
  const marbles = lookup(run.bag);
  const colorOf = (id: number) => marbles.get(id)!.color;
  const colorsOf = (ids: readonly (number | null)[]) => ids.map((id) => (id === null ? null : colorOf(id)));
  const rng = new Rng(run.seed);
  let board = swapped(run.play.board, from, to);
  let matched = findMatches(colorsOf(board));
  if (!matched.length) return null;

  let draw = [...run.play.draw];
  let discard = [...run.play.discard];
  let totals = noTotals();
  const steps: Step[] = [];
  const redeal = () => {
    const fresh = deal([...board, ...draw, ...discard], colorOf, rng);
    ({ board, rest: draw } = fresh);
    discard = [];
    steps.push({ kind: "shuffle", board });
  };

  while (matched.length) {
    const gains = COLORS.map((color) => ({ color, cells: matched.filter((c) => colorOf(board[c]) === color) }))
      .filter((g) => g.cells.length)
      .map((g) => ({ ...g, amount: g.cells.reduce((total, c) => total + valueOf(marbles.get(board[c])!, run.play.twist), 0) }));
    totals = { ...totals };
    for (const gain of gains) totals[gain.color] += gain.amount;

    const gone = new Set(matched);
    discard.push(...matched.map((c) => board[c]));
    const cells = fall(board.map((id, c) => (gone.has(c) ? null : id)));
    for (let cell = CELLS - 1; cell >= 0; cell--) {
      if (cells[cell] !== null) continue;
      if (!draw.length) { draw = rng.shuffle(discard); discard = []; }
      const quiet = steps.length >= CALM_AFTER ? quietPick(draw, colorsOf(cells), cell, colorOf) : 0;
      [cells[cell]] = draw.splice(Math.max(0, quiet), 1);
    }
    board = cells as number[];
    steps.push({ kind: "match", cells: matched, gains, board, totals });
    matched = findMatches(colorsOf(board));
    if (matched.length && steps.length >= STOP_AFTER) { redeal(); matched = []; }
  }

  const movesLeft = run.play.movesLeft - 1;
  const gain = scoreOf(evaluate(formulaOf(run), totals));
  const score = add(run.play.score, gain);
  const bestMove = run.play.bestMove.score === 0 || compare(gain, run.play.bestMove.score) > 0 ? { totals, score: gain } : run.play.bestMove;
  const won = reaches(score, run.play.target);
  if (!won && movesLeft > 0 && !possibleMoves(colorsOf(board) as Color[]).length) redeal();

  const next: Run = {
    ...run, seed: rng.seed, movesMade: run.movesMade + 1, best: compare(score, run.best) > 0 ? score : run.best,
    play: { ...run.play, board, draw, discard, score, bestMove, movesLeft },
  };
  if (won) return { run: openShop(next), steps };
  return { run: movesLeft > 0 ? next : { ...next, phase: "over" }, steps };
}

export const hintMove = (run: Run) => {
  const marbles = lookup(run.bag);
  const moves = possibleMoves(run.play.board.map((id) => marbles.get(id)!.color));
  // The biggest match on offer, so the nudge is a good one without playing the strategy.
  return moves.reduce((best, move) => (move.matched.length > best.matched.length ? move : best), moves[0]);
};

// --- The shop ---

const WIN_COINS = 6;
/** One coin for this many unused moves. Any richer and a good build snowballs past every target. */
const MOVES_PER_COIN = 7;
const RULE_OFFERS = 3;
const ITEM_OFFERS = 3;
export const rerollCost = (shop: Shop) => 1 + shop.rerolls;
/** Each level costs a little more than the last. */
export const levelCost = (rule: Rule) => Math.ceil(RULES[rule.kind].cost / 2) + 2 * levelOf(rule);
export const slotCost = (run: Run) => 8 + 5 * (run.slots - START_SLOTS);
/** Half of everything spent on it. */
export function sellPrice(rule: Rule): number {
  let spent = RULES[rule.kind].cost;
  for (let level = 1; level < levelOf(rule); level++) spent += levelCost({ ...rule, level });
  return Math.floor(spent / 2);
}

function rollOffers(run: Run, rng: Rng): Offer[] {
  // Stock for the round coming up. Newly unlocked math is a little likelier, so it gets noticed.
  const round = run.round + 1;
  const kinds = RULE_KINDS.filter((k) => RULES[k].fromRound <= round);
  const inBag = COLORS.filter((c) => run.bag.some((m) => m.color === c));
  const offers: Offer[] = [];
  const seen = new Set<string>();
  while (offers.length < RULE_OFFERS) {
    const kind = rng.next() < 0.6 ? rng.pick(kinds.slice(-4)) : rng.pick(kinds);
    const color = rng.pick(inBag);
    const rule: Rule = RULES[kind].pair ? { kind, color, with: rng.pick(inBag.filter((c) => c !== color)) } : { kind, color };
    const key = JSON.stringify(rule);
    if (seen.has(key) || hasRule(run, rule)) continue;
    seen.add(key);
    offers.push({ kind: "rule", rule, cost: RULES[kind].cost, sold: false });
  }
  const items: (Offer & { kind: "item" })[] = rng.shuffle([
    { item: { type: "pack", color: rng.pick(inBag), value: 6 + round + rng.int(4), count: 3 }, cost: 4 },
    { item: { type: "paint", color: rng.pick(inBag), count: 4 }, cost: 4 },
    { item: { type: "polish", amount: 2 + Math.floor(round / 2), count: 5 }, cost: 4 },
    { item: { type: "remove", count: 4 }, cost: 3 },
    ...(run.moves < MAX_MOVES ? [{ item: { type: "moves" } as const, cost: 5 + 2 * (run.moves - START_MOVES) }] : []),
  ] as { item: MarbleItem; cost: number }[]).map((o) => ({ kind: "item", sold: false, ...o }));
  return [...offers, ...items.slice(0, ITEM_OFFERS)];
}

function openShop(run: Run): Run {
  const rng = new Rng(run.seed);
  const earned = { win: WIN_COINS, moves: Math.floor(run.play.movesLeft / MOVES_PER_COIN) };
  const offers = rollOffers(run, rng);
  return { ...run, phase: "shop", coins: run.coins + earned.win + earned.moves, shop: { offers, rerolls: 0, earned }, seed: rng.seed };
}

export type BagProblem = "too-few" | "too-many" | "too-few-colors" | "one-color-heavy";

/** The limits that keep every bag able to deal a fair board without endless chain reactions. */
export function bagProblem(bag: readonly Marble[]): BagProblem | null {
  if (bag.length < MIN_BAG) return "too-few";
  if (bag.length > MAX_BAG) return "too-many";
  const counts = COLORS.map((c) => bag.filter((m) => m.color === c).length);
  if (counts.filter((count) => count >= MIN_COLOR).length < MIN_COLORS) return "too-few-colors";
  return Math.max(...counts) > bag.length / 2 ? "one-color-heavy" : null;
}

/** How many marbles the player picks for an item; 0 for ones that just happen. */
export const picksFor = (item: MarbleItem) => (item.type === "pack" || item.type === "moves" ? 0 : item.count);

export function changeBag(run: Run, item: MarbleItem, picked: readonly number[]): Marble[] {
  const ids = new Set(picked);
  switch (item.type) {
    case "moves": return run.bag;
    case "pack": return [...run.bag, ...Array.from({ length: item.count }, (_, i) => ({ id: run.nextId + i, color: item.color, value: item.value }))];
    case "remove": return run.bag.filter((m) => !ids.has(m.id));
    case "paint": return run.bag.map((m) => (ids.has(m.id) ? { ...m, color: item.color } : m));
    case "polish": return run.bag.map((m) => (ids.has(m.id) ? { ...m, value: Math.min(MAX_VALUE, m.value + item.amount) } : m));
  }
}

/** Buys an offer. Returns the same run if it isn't allowed; the screen checks first and says why. */
export function buy(run: Run, index: number, picked: readonly number[] = []): Run {
  const offer = run.shop?.offers[index];
  if (run.phase !== "shop" || !run.shop || !offer || offer.sold || offer.cost > run.coins) return run;
  const paid: Run = {
    ...run, coins: run.coins - offer.cost,
    shop: { ...run.shop, offers: run.shop.offers.map((o, i) => (i === index ? { ...o, sold: true } : o)) },
  };
  if (offer.kind === "rule") return !canAddRule(run, offer.rule) ? run : { ...paid, rules: [...run.rules, offer.rule] };
  const { item } = offer;
  if (item.type === "moves") return { ...paid, moves: Math.min(MAX_MOVES, run.moves + 1) };
  const wanted = picksFor(item);
  if (wanted && (!picked.length || picked.length > wanted || new Set(picked).size !== picked.length)) return run;
  const bag = changeBag(run, item, picked);
  return bagProblem(bag) ? run : { ...paid, bag, nextId: run.nextId + (item.type === "pack" ? item.count : 0) };
}

export function sellRule(run: Run, index: number): Run {
  const rule = run.rules[index];
  if (run.phase !== "shop" || !rule) return run;
  return { ...run, coins: run.coins + sellPrice(rule), rules: run.rules.filter((_, i) => i !== index) };
}

export function levelUp(run: Run, index: number): Run {
  const rule = run.rules[index];
  if (run.phase !== "shop" || !rule || levelOf(rule) >= MAX_LEVEL || run.coins < levelCost(rule)) return run;
  return { ...run, coins: run.coins - levelCost(rule), rules: run.rules.map((r, i) => (i === index ? { ...r, level: levelOf(r) + 1 } : r)) };
}

export function buySlot(run: Run): Run {
  if (run.phase !== "shop" || run.slots >= MAX_SLOTS || run.coins < slotCost(run)) return run;
  return { ...run, coins: run.coins - slotCost(run), slots: run.slots + 1 };
}

export function moveRule(run: Run, index: number, by: -1 | 1): Run {
  const to = index + by;
  if (run.phase !== "shop" || !run.rules[index] || !run.rules[to]) return run;
  return { ...run, rules: swapped(run.rules, index, to) };
}

export function reroll(run: Run): Run {
  if (run.phase !== "shop" || !run.shop || run.coins < rerollCost(run.shop)) return run;
  const rng = new Rng(run.seed);
  const offers = rollOffers(run, rng);
  return { ...run, coins: run.coins - rerollCost(run.shop), shop: { ...run.shop, offers, rerolls: run.shop.rerolls + 1 }, seed: rng.seed };
}

export const nextRound = (run: Run): Run => (run.phase === "shop" ? beginRound(run, run.round + 1, new Rng(run.seed)) : run);
/** Ends a run early, crediting a round already won. */
export const giveUp = (run: Run): Run => ({ ...run, round: roundsCleared(run) + 1, phase: "over", shop: null });
export const roundsCleared = (run: Run) => (run.phase === "shop" ? run.round : run.round - 1);

/** How full the target bar is. By digits once targets are huge, or it would sit empty until the end. */
export function progressTo(score: Num, target: Num): number {
  if (reaches(score, target)) return 1;
  if (compare(score, 0) <= 0) return 0;
  const byDigits = logOf(target) > 4 ? logOf(score) / logOf(target) : (score as number) / (target as number);
  return Math.max(0, Math.min(0.99, byDigits));
}
