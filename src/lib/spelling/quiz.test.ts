import { describe, expect, it } from "vitest";
import { ALL_LETTERS, PRESETS, hintCount, scoreMultiplier, type DifficultySettings } from "./difficulty";
import {
  buildHint,
  fillSentence,
  isCloseCall,
  isCorrectSpelling,
  isDone,
  nextWord,
  progress,
  startQuiz,
  submitAnswer,
  summarize,
  type QuizState,
} from "./quiz";

/** Deterministic random numbers for repeatable shuffles. */
function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const WORDS = [
  { word: "cake", sentence: "Blow out the candles on your %% cake." },
  { word: "rain", sentence: "" },
  { word: "isn't", sentence: "Spelling %% hard." },
];

const settings = (patch: Partial<DifficultySettings> = {}): DifficultySettings => ({
  ...PRESETS.easy.settings,
  ...patch,
});

/** Answers whatever is asked, right or wrong, then moves on. */
function answer(state: QuizState, right: boolean, rng = seeded()) {
  const word = state.words[state.current!].word;
  const { state: after } = submitAnswer(state, right ? word : "zzz");
  return nextWord(after, rng);
}

describe("isCorrectSpelling", () => {
  it("ignores case, outer spaces and curly apostrophes", () => {
    expect(isCorrectSpelling("isn't", "  ISN’T ")).toBe(true);
    expect(isCorrectSpelling("cake", "kake")).toBe(false);
  });

  it("accepts a combining accent but not a missing one", () => {
    expect(isCorrectSpelling("café", "cafe\u0301")).toBe(true);
    expect(isCorrectSpelling("cafe\u0301", "CAFÉ")).toBe(true);
    expect(isCorrectSpelling("café", "cafe")).toBe(false);
  });
});

describe("celebration combo", () => {
  it("builds across different words and shuffled rounds without changing the previous state", () => {
    let quiz = startQuiz(WORDS, settings({ timesToFinish: 3 }), seeded());
    expect(quiz.combo).toBe(0);
    for (let count = 1; count <= 9; count++) {
      const previous = quiz;
      const outcome = submitAnswer(quiz, quiz.words[quiz.current!].word);
      expect(outcome.state.combo).toBe(count);
      expect(previous.combo).toBe(count - 1);
      quiz = nextWord(outcome.state, seeded());
      expect(quiz.combo).toBe(count);
    }
    expect(isDone(quiz)).toBe(true);
    expect(startQuiz(WORDS, settings(), seeded()).combo).toBe(0);
  });

  it("resets on a miss even when per-word hint streaks are preserved", () => {
    let quiz = startQuiz([WORDS[0]], settings({ streakPenalty: 0, timesToFinish: 5 }), seeded());
    quiz = answer(answer(quiz, true), true);
    expect(quiz.combo).toBe(2);
    const missed = submitAnswer(quiz, "wrong").state;
    expect(missed.combo).toBe(0);
    expect(missed.words[0].streak).toBe(2);
    quiz = nextWord(missed, seeded());
    expect(submitAnswer(quiz, "cake").state.combo).toBe(1);
  });
});

describe("buildHint", () => {
  it("shows the requested number of letters and always shows punctuation", () => {
    const hint = buildHint("isn't", 2, true, seeded())!;
    expect(hint).toHaveLength(5);
    expect(hint[3]).toEqual({ char: "'", fixed: true });
    expect(hint.filter((c) => !c.fixed && c.char)).toHaveLength(2);
  });

  it("is null with no letters and no blanks, all blanks with blanks on", () => {
    expect(buildHint("cake", 0, false, seeded())).toBeNull();
    expect(buildHint("cake", 0, true, seeded())!.every((c) => c.char === null)).toBe(true);
  });
});

describe("hintCount", () => {
  it("drops letters as the streak grows and caps at the word length", () => {
    const s = settings({ hintLetters: 4, hintLettersDrop: 1 });
    expect(hintCount(s, 3, 0)).toBe(3);
    expect(hintCount(s, 6, 0)).toBe(4);
    expect(hintCount(s, 6, 2)).toBe(2);
    expect(hintCount(s, 6, 9)).toBe(0);
    expect(hintCount(settings({ hintLetters: ALL_LETTERS, hintLettersDrop: 0 }), 6, 3)).toBe(6);
  });
});

describe("quiz", () => {
  it("asks each word until it's been spelled right timesToFinish times", () => {
    const rng = seeded(7);
    let state = startQuiz(WORDS, settings({ timesToFinish: 2 }), rng);
    expect(progress(state)).toEqual({ done: 0, total: 6 });
    let turns = 0;
    while (!isDone(state)) {
      state = answer(state, true, rng);
      turns++;
    }
    expect(turns).toBe(6);
    expect(state.words.every((w) => w.correct === 2 && w.attempts === 2)).toBe(true);
  });

  it("keeps asking a missed word and records the misspelling", () => {
    const rng = seeded(3);
    let state = startQuiz([WORDS[0]], settings({ timesToFinish: 1 }), rng);
    state = answer(state, false, rng);
    expect(isDone(state)).toBe(false);
    expect(state.words[0].misspellings).toEqual({ zzz: 1 });
    state = answer(state, true, rng);
    expect(isDone(state)).toBe(true);
    expect(summarize(state, 0.5)).toEqual({ attempts: 2, correct: 1, accuracy: 0.5, stars: 2.5, points: 250 });
  });

  it("knocks the streak back by the penalty on a miss", () => {
    const rng = seeded(5);
    let state = startQuiz([WORDS[0]], settings({ timesToFinish: 5, streakPenalty: 1 }), rng);
    state = answer(state, true, rng);
    state = answer(state, true, rng);
    expect(state.words[0].streak).toBe(2);
    state = answer(state, false, rng);
    expect(state.words[0].streak).toBe(1);
  });

  it("drops duplicate words across lists", () => {
    const state = startQuiz([...WORDS, { word: "Cake", sentence: "" }], settings(), seeded());
    expect(state.words).toHaveLength(3);
  });

  it("keeps the first spelling and sentence when the same accent is encoded two ways", () => {
    const first = { word: "cafe\u0301", sentence: "Meet at the %%." };
    const state = startQuiz([first, { word: "café", sentence: "" }], settings(), seeded());
    expect(state.words).toHaveLength(1);
    expect(state.words[0]).toMatchObject(first);
  });

  it("doesn't repeat a word straight away when a new round starts", () => {
    const rng = seeded(11);
    let state = startQuiz(WORDS, settings({ timesToFinish: 3 }), rng);
    let previous = state.current;
    while (!isDone(state)) {
      state = answer(state, true, rng);
      if (state.current !== null && state.words.filter((w) => w.correct < 3).length > 1) {
        expect(state.current).not.toBe(previous);
      }
      previous = state.current;
    }
  });
});

describe("scoreMultiplier", () => {
  it("is positive for every preset and rewards less help", () => {
    const values = Object.values(PRESETS).map((p) => scoreMultiplier(p.settings));
    expect(values.every((v) => v > 0)).toBe(true);
    expect(values).toEqual([...values].sort((a, b) => a - b));
  });
});

describe("fillSentence", () => {
  it("fills every placeholder and leaves sentences without one alone", () => {
    expect(fillSentence("Blow out the %% on your %%.", "cake")).toBe("Blow out the cake on your cake.");
    expect(fillSentence("I like %%.", "___")).toBe("I like ___.");
    expect(fillSentence("No blank here.", "cake")).toBe("No blank here.");
  });
});

describe("isCloseCall", () => {
  it("counts one letter changed, added, dropped or two swapped", () => {
    expect(isCloseCall("shoe", "shoo")).toBe(true);
    expect(isCloseCall("shoe", "shoes")).toBe(true);
    expect(isCloseCall("shoe", "she")).toBe(true);
    expect(isCloseCall("friend", "freind")).toBe(true);
    expect(isCloseCall("Isn't", " ISNT ")).toBe(true);
  });

  it("doesn't count right answers, bigger misses or very short words", () => {
    expect(isCloseCall("shoe", "SHOE")).toBe(false);
    expect(isCloseCall("shoe", "shuu")).toBe(false);
    expect(isCloseCall("friend", "frend s")).toBe(false);
    expect(isCloseCall("shoe", "")).toBe(false);
    expect(isCloseCall("at", "it")).toBe(false);
  });

  it("marks a near miss on the answer result", () => {
    const state = startQuiz([{ word: "shoe", sentence: "Tie your %%." }], PRESETS.intro.settings, () => 0);
    expect(submitAnswer(state, "shoo").result.close).toBe(true);
    expect(submitAnswer(state, "boot").result.close).toBe(false);
    expect(submitAnswer(state, "shoe").result.close).toBe(false);
  });
});
