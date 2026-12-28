/**
 * What the game knows about a learner. Three things stay separate on purpose: `skill` (how hard
 * the words are, from spelling alone), `speed` (how fast they type, which only sets the monsters'
 * pace), and score. A slow typist gets slower monsters, never easier words.
 */
import { TOP_TIER, type Word } from "./words";

/** 0 unseen, 1 copied it, 2 spelled it with help, 3 recalled it, 4 recalled it again: mastered. */
export type Strength = 0 | 1 | 2 | 3 | 4;
export const MASTERED: Strength = 4;
export type WordRecord = { word: string; strength: Strength; seen: number; missed: number; /** The last try had a mistake in it. */ tricky: boolean };
export type Learner = {
  /** 0 is single letters; a whole number up means the next tier of words. */
  skill: number;
  /** Letters typed per second. */
  speed: number;
  words: WordRecord[];
};

export const START_SPEED = 1.5;
export const MIN_SPEED = 0.4;
export const MAX_SPEED = 9;
export const MAX_SKILL = TOP_TIER + 0.99;
export const newLearner = (): Learner => ({ skill: 0, speed: START_SPEED, words: [] });
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** How a word was spelled: with every letter showing, some, or none. */
export type Help = "copied" | "helped" | "recalled";

export function recordWord(learner: Learner, word: string, help: Help, clean: boolean): Learner {
  const old = learner.words.find((w) => w.word === word) ?? { word, strength: 0 as Strength, seen: 0, missed: 0, tricky: false };
  const earned = help === "copied" ? 1 : help === "helped" ? 2 : Math.min(MASTERED, Math.max(3, old.strength + 1));
  const next: WordRecord = {
    word, seen: old.seen + 1, missed: old.missed + (clean ? 0 : 1),
    strength: (clean ? Math.max(old.strength, earned) : Math.min(old.strength, 1)) as Strength,
    tricky: clean ? old.tricky && help === "copied" : true,
  };
  return { ...learner, words: [...learner.words.filter((w) => w.word !== word), next] };
}

/** Typing speed drifts toward what was just typed. Short bursts say too little to count. */
export function recordTyping(learner: Learner, letters: number, ms: number): Learner {
  if (letters < 3 || ms <= 0) return learner;
  const now = clamp((letters * 1000) / ms, MIN_SPEED, MAX_SPEED);
  return { ...learner, speed: learner.speed * 0.85 + now * 0.15 };
}

/** After a wave: harder words for spelling well, easier for struggling. Monsters getting past only holds it steady. */
export function adjustSkill(learner: Learner, clean: number, messy: number, leaked: number): Learner {
  const tries = clean + messy;
  if (tries < 3) return learner;
  const share = clean / tries;
  const change = share < 0.5 ? -0.3 : leaked > 0 ? 0 : share >= 0.95 ? 0.7 : share >= 0.75 ? 0.35 : 0;
  return { ...learner, skill: clamp(learner.skill + change, 0, MAX_SKILL) };
}

/** How much of a word to hide: 0 shows it all, 1 hides some, 2 hides everything. */
export function hiding(learner: Learner, { word, tier }: Word, known = learner.words.find((w) => w.word === word)): 0 | 1 | 2 {
  const ahead = learner.skill - tier;
  // Words well below a learner's level needn't start from scratch, unless they've been trouble.
  const expected = known?.tricky ? 0 : ahead >= 1.4 ? 2 : ahead >= 0.5 ? 1 : 0;
  return Math.min(2, Math.max(expected, known?.strength ?? 0)) as 0 | 1 | 2;
}

export const masteredWords = (learner: Learner) => learner.words.filter((w) => w.strength === MASTERED).length;
export const trickyWords = (learner: Learner) => learner.words.filter((w) => w.tricky).sort((a, b) => b.missed - a.missed).map((w) => w.word);
