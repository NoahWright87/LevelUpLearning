/**
 * Spellcaster's rules. Monsters walk from 0 (the top) to 1 (the wizard) and are beaten by typing
 * their word. `tick` moves time along and `cast` answers a typed spell; both return the new game
 * and what happened, for the screen to act out.
 */
import type { Rng } from "../activity/rng";
import { adjustSkill, hiding, recordTyping, recordWord, type Help, type Learner } from "./learner";
import { nearMiss, partOf } from "./match";
import { isLetter, isWrongPlural, normalize, pluralOf, type Word } from "./words";

export const HEARTS = 5;
export const LANES = 4;
/** Plain words show themselves, then go blank here. */
export const FADE_AT = 0.3;
/** A word with nothing showing gives up its first letter here. */
export const HINT_AT = 0.6;
const BREAK_MS = 1900;
const SLOWED = 0.3;
const SLOW_MS = 3200;
/** Each slow on the same monster lasts this much as long as the one before. */
const SLOW_FADE = 0.6;
const CREATURES = ["👾", "👻", "👹", "👺", "🤖", "🧟", "🧌", "👽"];

export type Foe = {
  id: number; word: string; picture?: string; look: string;
  /** Which letters are showing. */
  shown: boolean[];
  /** What's left showing once a plain word goes blank, or null if it doesn't (or already has). */
  fadesTo: boolean[] | null;
  lane: number; at: number;
  /** Milliseconds to walk the whole way. */
  walk: number;
  slowFor: number; slows: number; misses: number;
  /** Flies across the top for extra points, and costs nothing if it gets away. */
  bonus: boolean;
};
export type Tally = { clean: number; messy: number; leaked: number };
export type Game = {
  phase: "break" | "wave" | "over";
  wave: number; clock: number; hearts: number; score: number; combo: number; bestCombo: number;
  foes: Foe[]; coming: { at: number; foe: Foe }[]; nextId: number;
  learner: Learner; pool: Word[]; /** Practicing one list, so the words don't get harder. */ practice: boolean;
  tally: Tally;
  totals: { words: number; good: number; mistakes: number; letters: number; typingMs: number; missed: string[] };
};
export type Hit = { foe: Foe; /** Where each typed letter lands in the word; null bounces off. */ slots: (number | null)[] };
export type GameEvent =
  | { kind: "defeat"; hits: Hit[]; points: number; combo: number; plural: boolean }
  | { kind: "partial"; hits: Hit[] }
  | { kind: "near"; hits: Hit[] }
  | { kind: "wrongPlural"; hits: Hit[]; plural: string }
  | { kind: "fizzle" }
  | { kind: "leak"; foe: Foe }
  | { kind: "escape"; foe: Foe }
  | { kind: "wave"; wave: number }
  | { kind: "cleared"; wave: number; healed: boolean }
  | { kind: "over" };
export type Step = { game: Game; events: GameEvent[] };

export function newGame(learner: Learner, pool: Word[], practice = false): Game {
  return {
    phase: "break", wave: 0, clock: 0, hearts: HEARTS, score: 0, combo: 0, bestCombo: 0, foes: [], coming: [], nextId: 1,
    learner, pool, practice, tally: { clean: 0, messy: 0, leaked: 0 },
    totals: { words: 0, good: 0, mistakes: 0, letters: 0, typingMs: 0, missed: [] },
  };
}

// --- Building a wave ---

/** Roughly how long this learner needs to read and type a word, in ms. */
export const timeFor = (speed: number, word: string) => 1000 + (800 + word.length * 1000) / speed;

function pickWord(game: Game, rng: Rng, used: Set<string>, above = 0): Word {
  const { learner, pool, practice } = game;
  const fresh = pool.filter((w) => !used.has(w.word));
  const words = fresh.length ? fresh : pool;
  if (practice) return rng.pick(words);
  const tier = Math.max(1, Math.floor(learner.skill)) + above;
  const highest = Math.max(...pool.map((w) => w.tier));
  const want = Math.min(tier, highest);
  if (!above) {
    const tricky = new Set(learner.words.filter((w) => w.tricky).map((w) => w.word));
    const again = words.filter((w) => tricky.has(w.word) && w.tier <= want);
    if (again.length && rng.next() < 0.3) return rng.pick(again);
  }
  const level = !above && want > 1 && rng.next() < 0.3 ? want - 1 : want;
  const at = words.filter((w) => w.tier === level);
  // Pictures are more fun, so they get first pick more often than not.
  const drawn = at.filter((w) => w.picture);
  return rng.pick(drawn.length && rng.next() < 0.6 ? drawn : at.length ? at : words);
}

function hideSome(word: string, rng: Rng): boolean[] {
  const letters = [...word].flatMap((c, i) => (isLetter(c) ? [i] : []));
  // The first letter stays to hang the word on.
  const hidden = new Set(rng.shuffle(letters.slice(1)).slice(0, Math.max(1, Math.round(letters.length / 3))));
  return [...word].map((_, i) => !hidden.has(i));
}

function makeFoe(game: Game, id: number, word: Word, rng: Rng, walk: number, lane: number, bonus = false): Foe {
  const all = [...word.word].map(() => true);
  const none = [...word.word].map((c) => !isLetter(c));
  const level = bonus ? 0 : hiding(game.learner, word);
  const goal = level === 0 ? all : level === 1 ? hideSome(word.word, rng) : none;
  // Without a picture there's no way to know a blank word, so it shows itself first.
  const fades = !word.picture && level > 0;
  return { id, word: word.word, picture: word.picture, look: word.picture ?? rng.pick(CREATURES), shown: fades ? all : goal, fadesTo: fades ? goal : null,
    lane, at: 0, walk, slowFor: 0, slows: 0, misses: 0, bonus };
}

function startWave(game: Game, rng: Rng): Game {
  const wave = game.wave + 1;
  const { speed, skill } = game.learner;
  const letters = !game.practice && skill < 1;
  const count = letters ? 8 : Math.min(20, 5 + wave);
  // Under 1, monsters come faster than they can be typed one by one.
  const room = Math.max(0.5, 1.7 * 0.89 ** (wave - 1));
  const coming: Game["coming"] = [];
  const used = new Set<string>();
  let { nextId } = game;
  let at = 0;
  let lane = rng.int(LANES);
  const add = (word: Word, bonus = false, delay = 0) => {
    lane = (lane + 1 + rng.int(LANES - 1)) % LANES;
    const need = timeFor(speed, word.word);
    const walk = bonus ? Math.max(6500, need * 2.2) : Math.min(30000, Math.max(6500, (need * 3 + 4000) * 0.97 ** (wave - 1)));
    coming.push({ at: at + delay, foe: makeFoe(game, nextId++, word, rng, walk, lane, bonus) });
  };
  for (let n = 0; n < count;) {
    if (letters) {
      const letter = String.fromCharCode(97 + rng.int(26));
      if (used.has(letter)) continue;
      used.add(letter);
      add({ word: letter, tier: 0 });
      n++;
      at += timeFor(speed, letter) * room;
      continue;
    }
    const word = pickWord(game, rng, used);
    used.add(word.word);
    // Crowds, for the plural to clear in one go.
    const crowd = pluralOf(word.word) && n < count - 1 && rng.next() < 0.28 ? Math.min(count - n, wave >= 5 && rng.next() < 0.4 ? 3 : 2) : 1;
    for (let i = 0; i < crowd; i++) add(word, false, i * 350);
    n += crowd;
    at += timeFor(speed, word.word) * room * (1 + (crowd - 1) * 0.6);
  }
  if (wave >= 2 && wave % 2 === 0 && !game.practice) {
    at *= 0.3 + rng.next() * 0.4;
    add(pickWord(game, rng, used, 2), true);
    coming.sort((a, b) => a.at - b.at);
  }
  return { ...game, phase: "wave", wave, clock: 0, coming, nextId, tally: { clean: 0, messy: 0, leaked: 0 } };
}

// --- Time ---

export function tick(old: Game, ms: number, rng: Rng): Step {
  if (old.phase === "over") return { game: old, events: [] };
  const events: GameEvent[] = [];
  let game: Game = { ...old, clock: old.clock + ms };
  if (game.phase === "break") {
    if (game.clock < BREAK_MS) return { game, events };
    game = startWave(game, rng);
    events.push({ kind: "wave", wave: game.wave });
  }

  let foes = game.foes.map((foe): Foe => {
    const slow = Math.min(ms, foe.slowFor);
    const at = foe.at + (slow * SLOWED + (ms - slow)) / foe.walk;
    let { shown, fadesTo } = foe;
    if (fadesTo && at >= FADE_AT) { shown = fadesTo; fadesTo = null; }
    if (at >= HINT_AT && !fadesTo && !hasLetter(foe.word, shown)) {
      const first = [...foe.word].findIndex(isLetter);
      shown = shown.map((s, i) => s || i === first);
    }
    return { ...foe, at, slowFor: foe.slowFor - slow, shown, fadesTo };
  });
  const arrived = foes.filter((f) => f.at >= 1);
  foes = foes.filter((f) => f.at < 1);

  // An empty field is boring, so the next one hurries up.
  let { coming, clock } = game;
  if (!foes.some((f) => !f.bonus) && coming.length) clock = Math.max(clock, coming[0].at);
  foes = [...foes, ...coming.filter((c) => c.at <= clock).map((c) => c.foe)];
  coming = coming.filter((c) => c.at > clock);
  game = { ...game, foes, coming, clock };

  for (const foe of arrived) {
    if (foe.bonus) { events.push({ kind: "escape", foe }); continue; }
    events.push({ kind: "leak", foe });
    game = { ...game, hearts: game.hearts - 1, combo: 0, tally: { ...game.tally, leaked: game.tally.leaked + 1 }, totals: withMissed(game, foe.word) };
    if (game.hearts <= 0) {
      events.push({ kind: "over" });
      return { game: { ...game, hearts: 0, phase: "over", foes: [], coming: [] }, events };
    }
  }

  if (!foes.length && !coming.length) {
    const { clean, messy, leaked } = game.tally;
    const healed = leaked === 0 && game.hearts < HEARTS;
    game = { ...game, phase: "break", clock: 0, hearts: game.hearts + (healed ? 1 : 0),
      learner: game.practice ? game.learner : adjustSkill(game.learner, clean, messy, leaked) };
    events.push({ kind: "cleared", wave: game.wave, healed });
  }
  return { game, events };
}

const hasLetter = (word: string, shown: boolean[]) => shown.some((s, i) => s && isLetter(word[i]));
const withMissed = (game: Game, word: string) =>
  word.length < 2 || game.totals.missed.includes(word) ? game.totals : { ...game.totals, missed: [...game.totals.missed, word] };

// --- Spells ---

export const multiplier = (combo: number) => Math.min(5, 1 + Math.floor(combo / 5));

function helpFor(foe: Foe): Help {
  return foe.shown.every(Boolean) ? "copied" : hasLetter(foe.word, foe.shown) ? "helped" : "recalled";
}

function pointsFor(foe: Foe, combo: number): number {
  const help = { copied: 1, helped: 1.5, recalled: 2 }[helpFor(foe)];
  return Math.round(10 * foe.word.length * help * (foe.bonus ? 3 : 1) * (1 + (1 - foe.at) / 2)) * multiplier(combo);
}

const slowed = (foe: Foe): Foe => ({ ...foe, slowFor: Math.max(foe.slowFor, SLOW_MS * SLOW_FADE ** foe.slows), slows: foe.slows + 1 });
const reveal = (foe: Foe, slots: (number | null)[]): Foe => {
  const show = (letters: boolean[]) => letters.map((s, i) => s || slots.includes(i));
  return { ...foe, shown: show(foe.shown), fadesTo: foe.fadesTo && show(foe.fadesTo) };
};
const swapIn = (foes: Foe[], changed: Foe[]) => foes.map((f) => changed.find((c) => c.id === f.id) ?? f);

/**
 * Answers a spell, always in this order: the exact word beats the monster closest to the wizard;
 * a plural beats every match; a piece of a word slows everything holding it (even alongside an
 * exact hit); and a near miss slows the closest-spelled monster and keeps the letters that were right.
 */
export function cast(game: Game, text: string, typingMs = 0): Step {
  const typed = normalize(text);
  if (!typed || game.phase === "over") return { game, events: [] };
  const close = [...game.foes].sort((a, b) => Number(a.bonus) - Number(b.bonus) || b.at - a.at);
  const events: GameEvent[] = [];

  const exact = close.filter((f) => f.word === typed);
  const many = exact.length ? exact.filter((f) => pluralOf(f.word) === typed) : close.filter((f) => pluralOf(f.word) === typed);
  const beaten = many.length ? many : exact.slice(0, 1);
  let next = game;
  if (beaten.length) {
    const combo = game.combo + beaten.length;
    const points = beaten.reduce((sum, foe) => sum + pointsFor(foe, combo), 0) * beaten.length;
    let { learner, tally } = game;
    if (typingMs) learner = recordTyping(learner, typed.length, typingMs);
    // A crowd is one word spelled once. Its worst-spelled member says how that went.
    for (const word of new Set(beaten.map((f) => f.word))) {
      const same = beaten.filter((f) => f.word === word);
      const clean = same.every((f) => f.misses === 0);
      if (word.length > 1) learner = recordWord(learner, word, helpFor(same.find((f) => f.misses) ?? same[0]), clean);
      if (!same[0].bonus) tally = { ...tally, clean: tally.clean + (clean ? 1 : 0), messy: tally.messy + (clean ? 0 : 1) };
    }
    const timed = typed.length > 1 && typingMs > 0;
    next = {
      ...game, learner, tally, combo, bestCombo: Math.max(game.bestCombo, combo), score: game.score + points,
      foes: game.foes.filter((f) => !beaten.includes(f)),
      totals: { ...game.totals, words: game.totals.words + beaten.length, good: game.totals.good + 1,
        letters: game.totals.letters + (timed ? typed.length : 0), typingMs: game.totals.typingMs + (timed ? typingMs : 0) },
    };
    events.push({ kind: "defeat", points, combo, plural: beaten.length > 1 || typed !== beaten[0].word,
      hits: beaten.map((foe) => ({ foe, slots: [...typed].map((c, i) => (foe.word[i] === c ? i : null)) })) });
  }

  const parts = close.flatMap((foe): Hit[] => {
    const slots = beaten.includes(foe) ? null : partOf(typed, foe.word);
    return slots ? [{ foe, slots }] : [];
  });
  if (parts.length) {
    next = { ...next, foes: swapIn(next.foes, parts.map(({ foe, slots }) => slowed(reveal(foe, slots)))) };
    events.push({ kind: "partial", hits: parts });
  }
  if (events.length) return { game: next, events };

  const oops = (word?: string): Game => ({ ...game, combo: 0, totals: { ...(word ? withMissed(game, word) : game.totals), mistakes: game.totals.mistakes + 1 } });

  const wrongPlural = close.filter((f) => isWrongPlural(typed, f.word));
  if (wrongPlural.length) {
    const same = wrongPlural.filter((f) => f.word === wrongPlural[0].word);
    // The word itself was right; only the ending wasn't, so it isn't held against them.
    next = { ...oops(), foes: swapIn(game.foes, same.map(slowed)) };
    return { game: next, events: [{ kind: "wrongPlural", plural: pluralOf(same[0].word)!, hits: same.map((foe) => ({ foe, slots: [...typed].map((c, i) => (foe.word[i] === c ? i : null)) })) }] };
  }

  const near = close.flatMap((foe) => { const found = nearMiss(typed, foe.word); return found ? [{ foe, ...found }] : []; })
    .sort((a, b) => a.distance - b.distance)[0];
  if (near) {
    const { foe } = near;
    // Stuck on it? Another miss gives up another letter.
    const missing = [...foe.word].findIndex((c, i) => isLetter(c) && !foe.shown[i] && !near.slots.includes(i));
    const slots = foe.misses > 0 && missing >= 0 ? [...near.slots, missing] : near.slots;
    next = { ...oops(foe.word), foes: swapIn(game.foes, [{ ...slowed(reveal(foe, slots)), misses: foe.misses + 1 }]) };
    return { game: next, events: [{ kind: "near", hits: [{ foe, slots: near.slots }] }] };
  }
  return { game: oops(), events: [{ kind: "fizzle" }] };
}

/** Percent of finished spells that were right. Pieces of words aren't mistakes, so they don't count. */
export function accuracy({ good, mistakes }: { good: number; mistakes: number }): number {
  return good + mistakes ? Math.round((good / (good + mistakes)) * 100) : 0;
}
/** Words per minute, by the usual five letters to a word. */
export const wordsPerMinute = ({ letters, typingMs }: { letters: number; typingMs: number }) => (typingMs > 0 ? Math.round(letters / 5 / (typingMs / 60000)) : 0);
