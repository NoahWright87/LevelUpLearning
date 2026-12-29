/** Saving Matchematics: the run in progress, finished-run history, and reading both back safely. */
import { CELLS, findMatches, possibleMoves } from "./board";
import { COLORS, RULE_KINDS, RULES, toText, type Color, type Rule } from "./formula";
import { compare, readNum, type Num } from "./num";
import { bagProblem, formulaOf, lookup, MAX_LEVEL, MAX_MOVES, MAX_SLOTS, MAX_VALUE, roundsCleared, START_MOVES, START_SLOTS, targetFor,
  type Marble, type MarbleItem, type Offer, type Run, type Shop, type Twist } from "./run";
import type { Player, SaveData } from "../save/schema";

export const MAX_RUNS = 500;
const MAX_FORMULA_TEXT = 300;

export type RunResult = {
  id: string;
  finishedAt: string;
  roundsCleared: number;
  best: Num;
  formula: string;
  movesMade: number;
};
export type MatchematicsSave = { run: Run | null; sessions: RunResult[] };

export function buildResult(run: Run, finishedAt = new Date().toISOString()): RunResult {
  const formula = toText(formulaOf(run));
  return { id: run.id, finishedAt, roundsCleared: roundsCleared(run), best: run.best, movesMade: run.movesMade,
    formula: formula.length > MAX_FORMULA_TEXT ? `${formula.slice(0, MAX_FORMULA_TEXT - 1)}…` : formula };
}

const update = (save: SaveData, playerId: string, change: (old: MatchematicsSave) => MatchematicsSave): SaveData =>
  ({ ...save, players: save.players.map((p) => (p.id === playerId ? { ...p, matchematics: change(p.matchematics) } : p)) });

/** Keeps the run for next time; a run that's over moves into the history instead. */
export function recordRun(save: SaveData, playerId: string, run: Run, now?: string): SaveData {
  return update(save, playerId, (old) => run.phase === "over"
    ? { run: null, sessions: [...old.sessions.filter((s) => s.id !== run.id), buildResult(run, now)].slice(-MAX_RUNS) }
    : { ...old, run });
}

export function matchematicsTotals(player: Player) {
  const { sessions } = player.matchematics;
  return {
    runs: sessions.length,
    mostRounds: sessions.reduce((most, s) => Math.max(most, s.roundsCleared), 0),
    best: sessions.reduce<Num>((best, s) => (compare(s.best, best) > 0 ? s.best : best), 0),
  };
}

// --- Reading untrusted data. History keeps what's valid; a run is all or nothing. ---

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const isColor = (v: unknown): v is Color => COLORS.includes(v as Color);
const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

class BadRun extends Error {}
function need<T>(ok: T | null | undefined | false): T {
  if (ok === null || ok === undefined || ok === false) throw new BadRun();
  return ok;
}
const int = (v: unknown, min: number, max: number) => { need(isInt(v, min, max)); return v as number; };
const color = (v: unknown) => { need(isColor(v)); return v as Color; };

function readRule(v: unknown): Rule {
  const o = need(isObj(v) && v);
  need(RULE_KINDS.includes(o.kind as never));
  const kind = o.kind as Rule["kind"];
  const level = o.level === undefined ? {} : { level: int(o.level, 1, MAX_LEVEL) };
  if (!RULES[kind].pair) return { kind, color: color(o.color), ...level };
  need(o.with !== o.color);
  return { kind, color: color(o.color), with: color(o.with), ...level };
}

function readItem(v: unknown): MarbleItem {
  const o = need(isObj(v) && v);
  if (o.type === "moves") return { type: "moves" };
  const count = int(o.count, 1, 20);
  if (o.type === "remove") return { type: "remove", count };
  if (o.type === "paint") return { type: "paint", count, color: color(o.color) };
  if (o.type === "polish") return { type: "polish", count, amount: int(o.amount, 1, MAX_VALUE) };
  need(o.type === "pack");
  return { type: "pack", count, color: color(o.color), value: int(o.value, 1, MAX_VALUE) };
}

function readShop(v: unknown): Shop {
  const o = need(isObj(v) && v);
  const earned = need(isObj(o.earned) && o.earned);
  const offers = list(o.offers).slice(0, 12).map((raw): Offer => {
    const offer = need(isObj(raw) && raw);
    const shared = { cost: int(offer.cost, 0, 1000), sold: offer.sold === true };
    return offer.kind === "rule" ? { ...shared, kind: "rule", rule: readRule(offer.rule) } : { ...shared, kind: "item", item: readItem(offer.item) };
  });
  return { offers, rerolls: int(o.rerolls, 0, 1e6), earned: { win: int(earned.win, 0, 1000), moves: int(earned.moves, 0, 1000) } };
}

function readTwist(v: unknown, ids: Set<number>): Twist | null {
  if (v === null || v === undefined) return null;
  const o = need(isObj(v) && v);
  if (o.kind === "hurry") return { kind: "hurry" };
  if (o.kind === "counting") return { kind: "counting", color: color(o.color) };
  need(o.kind === "negatives");
  return { kind: "negatives", ids: list(o.ids).filter((id): id is number => ids.has(id as number)) };
}

export function readRun(v: unknown): Run | null {
  try {
    const o = need(isObj(v) && v);
    const p = need(isObj(o.play) && o.play);
    need(typeof o.id === "string" && o.id !== "");
    need(o.phase === "play" || o.phase === "shop");
    const phase = o.phase as "play" | "shop";
    const bag = list(o.bag).map((raw): Marble => {
      const m = need(isObj(raw) && raw);
      return { id: int(m.id, 1, 1e9), color: color(m.color), value: int(m.value, 1, MAX_VALUE) };
    });
    const ids = new Set(bag.map((m) => m.id));
    need(ids.size === bag.length && !bagProblem(bag));
    const rules = list(o.rules).map(readRule);
    const slots = int(o.slots, START_SLOTS, MAX_SLOTS);
    need(rules.length <= slots && new Set(rules.map((r) => `${r.kind}${r.color}${r.with}`)).size === rules.length);

    const [board, draw, discard] = [p.board, p.draw, p.discard].map((pile) => list(pile) as number[]);
    if (phase === "play") {
      // Every marble is in exactly one place, and there's something to do.
      const placed = [...board, ...draw, ...discard];
      need(board.length === CELLS && placed.length === bag.length && new Set(placed).size === bag.length && placed.every((id) => ids.has(id)));
      const marbles = lookup(bag);
      const colors = board.map((id) => marbles.get(id)!.color);
      need(!findMatches(colors).length && possibleMoves(colors).length > 0);
    }
    const bestMove = need(isObj(p.bestMove) && p.bestMove);
    const totals = need(isObj(bestMove.totals) && bestMove.totals);
    const num = (v: unknown): Num => { const read = readNum(v); need(read !== null); return read!; };
    const total = (c: Color) => int(totals[c], -1e12, 1e12);
    const round = int(o.round, 1, 1000);
    return {
      id: o.id as string, seed: int(o.seed, -(2 ** 31), 2 ** 32), round, phase, coins: int(o.coins, 0, 1e9),
      moves: int(o.moves, START_MOVES, MAX_MOVES), bag, nextId: bag.reduce((most, m) => Math.max(most, m.id), 0) + 1, rules, slots,
      play: {
        // The shop has no use for the last round's board, and the bag may have changed since.
        ...(phase === "play" ? { board, draw, discard } : { board: [], draw: [], discard: [] }),
        score: num(p.score), bestMove: { totals: { A: total("A"), B: total("B"), C: total("C"), D: total("D") }, score: num(bestMove.score) },
        movesLeft: int(p.movesLeft, phase === "play" ? 1 : 0, MAX_MOVES), target: targetFor(round), twist: readTwist(p.twist, ids),
      },
      shop: phase === "shop" ? readShop(o.shop) : null,
      best: readNum(o.best) ?? 0, movesMade: int(o.movesMade, 0, 1e9),
    };
  } catch (err) {
    if (err instanceof BadRun) return null;
    throw err;
  }
}

function readResult(v: unknown, now: string): RunResult | null {
  if (!isObj(v) || typeof v.id !== "string" || !v.id) return null;
  return {
    id: v.id,
    finishedAt: typeof v.finishedAt === "string" && !Number.isNaN(Date.parse(v.finishedAt)) ? v.finishedAt : now,
    roundsCleared: isInt(v.roundsCleared, 0, 1000) ? v.roundsCleared : 0,
    best: readNum(v.best) ?? 0,
    formula: typeof v.formula === "string" ? v.formula.slice(0, MAX_FORMULA_TEXT) : "",
    movesMade: isInt(v.movesMade, 0, 1e9) ? v.movesMade : 0,
  };
}

export function readMatchematics(v: unknown, now: string): MatchematicsSave {
  if (!isObj(v)) return { run: null, sessions: [] };
  return { run: readRun(v.run), sessions: list(v.sessions).map((s) => readResult(s, now)).filter((s): s is RunResult => !!s).slice(-MAX_RUNS) };
}
