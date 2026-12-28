/** Saving Spellcaster: what the learner knows, finished games, and reading both back safely. */
import type { Player, SaveData } from "../save/schema";
import { accuracy, wordsPerMinute, type Game } from "./game";
import { MASTERED, MAX_SKILL, MAX_SPEED, MIN_SPEED, newLearner, START_SPEED, type Learner, type Strength, type WordRecord } from "./learner";
import { normalize } from "./words";

export const MAX_GAMES = 500;
const MAX_WORDS = 3000;

export type SpellcasterResult = {
  id: string; finishedAt: string; /** What was practiced: a list's name, or "" for the adventure. */ list: string;
  waves: number; score: number; words: number; bestCombo: number; accuracy: number; wpm: number; missed: string[];
};
export type SpellcasterSave = { learner: Learner; sessions: SpellcasterResult[] };
export const emptySpellcaster = (): SpellcasterSave => ({ learner: newLearner(), sessions: [] });

export const wavesCleared = (game: Game) => (game.phase === "break" ? game.wave : Math.max(0, game.wave - 1));

export function buildResult(game: Game, id: string, list = "", finishedAt = new Date().toISOString()): SpellcasterResult {
  return { id, finishedAt, list, waves: wavesCleared(game), score: game.score, words: game.totals.words, bestCombo: game.bestCombo,
    accuracy: accuracy(game.totals), wpm: wordsPerMinute(game.totals), missed: game.totals.missed.slice(0, 50) };
}

/** Keeps what's been learned so far and, once the game is done, its result. */
export function recordGame(save: SaveData, playerId: string, learner: Learner, result?: SpellcasterResult): SaveData {
  const kept = { ...learner, words: learner.words.slice(-MAX_WORDS) };
  return { ...save, players: save.players.map((p) => (p.id !== playerId ? p : { ...p, spellcaster: {
    learner: kept,
    sessions: result ? [...p.spellcaster.sessions.filter((s) => s.id !== result.id), result].slice(-MAX_GAMES) : p.spellcaster.sessions,
  } })) };
}

export function spellcasterTotals(player: Player) {
  const { sessions } = player.spellcaster;
  return {
    games: sessions.length, words: sessions.reduce((n, s) => n + s.words, 0),
    mostWaves: sessions.reduce((n, s) => Math.max(n, s.waves), 0), best: sessions.reduce((n, s) => Math.max(n, s.score), 0),
  };
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const number = (v: unknown, low: number, high: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : fallback);
const count = (v: unknown, high = 1e12) => Math.floor(number(v, 0, high, 0));

function readWord(v: unknown): WordRecord | null {
  if (!isObj(v) || typeof v.word !== "string" || !normalize(v.word)) return null;
  return { word: normalize(v.word), strength: count(v.strength, MASTERED) as Strength, seen: count(v.seen), missed: count(v.missed), tricky: v.tricky === true };
}

function readResult(v: unknown, now: string): SpellcasterResult | null {
  if (!isObj(v) || typeof v.id !== "string" || !v.id) return null;
  return {
    id: v.id, finishedAt: typeof v.finishedAt === "string" && !Number.isNaN(Date.parse(v.finishedAt)) ? v.finishedAt : now,
    list: typeof v.list === "string" ? v.list : "", waves: count(v.waves), score: count(v.score), words: count(v.words),
    bestCombo: count(v.bestCombo), accuracy: count(v.accuracy, 100), wpm: count(v.wpm, 1000),
    missed: list(v.missed).filter((w): w is string => typeof w === "string").slice(0, 50),
  };
}

export function readSpellcaster(v: unknown, now: string): SpellcasterSave {
  if (!isObj(v)) return emptySpellcaster();
  const learner = isObj(v.learner) ? v.learner : {};
  const words = new Map(list(learner.words).map(readWord).filter((w): w is WordRecord => !!w).map((w) => [w.word, w]));
  return {
    learner: { skill: number(learner.skill, 0, MAX_SKILL, 0), speed: number(learner.speed, MIN_SPEED, MAX_SPEED, START_SPEED), words: [...words.values()].slice(-MAX_WORDS) },
    sessions: list(v.sessions).map((s) => readResult(s, now)).filter((s): s is SpellcasterResult => !!s).slice(-MAX_GAMES),
  };
}
