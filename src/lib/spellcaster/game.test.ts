import { describe, expect, it } from "vitest";
import { Rng } from "../activity/rng";
import { BUILT_IN_LISTS } from "../spelling/builtInLists";
import { accuracy, cast, FADE_AT, HEARTS, HINT_AT, newGame, tick, type Foe, type Game } from "./game";
import { newLearner, type Learner } from "./learner";
import { PICTURE_WORDS, plainWords } from "./words";

const POOL = [...PICTURE_WORDS, ...plainWords(BUILT_IN_LISTS)];
let id = 100;
const foe = (word: string, at = 0.5, more: Partial<Foe> = {}): Foe =>
  ({ id: id++, word, look: "👾", shown: [...word].map(() => true), fadesTo: null, lane: 0, at, walk: 10000, slowFor: 0, slows: 0, misses: 0, bonus: false, ...more });
const hidden = (word: string) => [...word].map(() => false);
const field = (...foes: Foe[]): Game => ({ ...newGame(newLearner(), POOL), phase: "wave", wave: 3, foes });
const showing = (f: Foe) => [...f.word].map((c, i) => (f.shown[i] ? c : "_")).join("");
const kinds = (game: Game, text: string) => cast(game, text).events.map((e) => e.kind);
const words = (game: Game) => game.foes.map((f) => f.word);

describe("casting", () => {
  it("beats only the closest match for an exact word, whatever the case", () => {
    const game = field(foe("cat", 0.2), foe("cat", 0.7), foe("dog"));
    const next = cast(game, "  CAT ").game;
    expect(next.foes.map((f) => [f.word, f.at])).toEqual([["cat", 0.2], ["dog", 0.5]]);
    expect(next.score).toBeGreaterThan(0);
  });

  it("prefers a real threat to a bonus with the same word", () => {
    expect(cast(field(foe("cat", 0.9, { bonus: true }), foe("cat", 0.1)), "cat").game.foes[0].bonus).toBe(true);
  });

  it("beats every match with the plural, regular or not", () => {
    expect(words(cast(field(foe("dog"), foe("dog"), foe("cat")), "dogs").game)).toEqual(["cat"]);
    for (const [word, plural] of [["mouse", "mice"], ["fox", "foxes"], ["cherry", "cherries"], ["leaf", "leaves"], ["sheep", "sheep"], ["key", "keys"]])
      expect(cast(field(foe(word), foe(word)), plural).game.foes, plural).toEqual([]);
  });

  it("slows a crowd for the wrong plural and says the right one, without blaming the word", () => {
    const { game, events } = cast(field(foe("mouse"), foe("mouse")), "mouses");
    expect(events).toMatchObject([{ kind: "wrongPlural", plural: "mice" }]);
    expect(game.foes.every((f) => f.slowFor > 0 && f.misses === 0)).toBe(true);
    expect(game.totals.missed).toEqual([]);
    expect(kinds(field(foe("fox")), "foxs")).toEqual(["wrongPlural"]);
  });

  it("slows with a piece of a word, shows it, and never calls it a mistake", () => {
    const { game, events } = cast(field(foe("elephant", 0.5, { shown: hidden("elephant") }), foe("dog")), "ant");
    expect(events.map((e) => e.kind)).toEqual(["partial"]);
    expect(showing(game.foes[0])).toBe("_____ant");
    expect(game.foes[0].slowFor).toBeGreaterThan(0);
    expect(game.foes[1].slowFor).toBe(0);
    expect(game.totals.mistakes).toBe(0);
  });

  it("can beat one monster and slow another with the same spell", () => {
    const { game, events } = cast(field(foe("elephant"), foe("ant")), "ant");
    expect(events.map((e) => e.kind)).toEqual(["defeat", "partial"]);
    expect(game.foes).toMatchObject([{ word: "elephant", slows: 1 }]);
  });

  it("weakens slows on the same monster", () => {
    let game = field(foe("elephant"));
    const lasted = ["ant", "ele", "ant"].map((part) => {
      game = cast(game, part).game;
      const ms = game.foes[0].slowFor;
      game = { ...game, foes: game.foes.map((f) => ({ ...f, slowFor: 0 })) };
      return ms;
    });
    expect(lasted[1]).toBeLessThan(lasted[0]);
    expect(lasted[2]).toBeLessThan(lasted[1]);
  });

  it("reads KAT as CAT, keeps the right letters, and lets it be fixed", () => {
    const start = field(foe("bat", 0.9), foe("cat", 0.4, { shown: hidden("cat") }));
    const missed = cast(start, "kat");
    expect(missed.events).toMatchObject([{ kind: "near", hits: [{ foe: { word: "cat" }, slots: [null, 1, 2] }] }]);
    expect(showing(missed.game.foes[1])).toBe("_at");
    expect(missed.game.foes[1].slowFor).toBeGreaterThan(0);
    const fixed = cast(missed.game, "cat").game;
    expect(words(fixed)).toEqual(["bat"]);
    expect(fixed.learner.words).toMatchObject([{ word: "cat", tricky: true, missed: 1 }]);
  });

  it("gives up another letter on a second miss", () => {
    let game = field(foe("banana", 0.4, { shown: hidden("banana") }));
    game = cast(game, "bonono").game;
    const first = showing(game.foes[0]);
    game = cast(game, "bonono").game;
    expect(showing(game.foes[0]).split("_").length).toBeLessThan(first.split("_").length);
  });

  it("fizzles on nonsense and stray letters without touching anything", () => {
    const game = field(foe("cat"), foe("elephant"));
    for (const text of ["zzz", "c", "q"]) {
      expect(kinds(game, text)).toEqual(["fizzle"]);
      expect(cast(game, text).game.foes).toEqual(game.foes);
    }
    expect(cast(game, "   ").game).toBe(game);
    expect(kinds(field(foe("a")), "b")).toEqual(["fizzle"]);
  });

  it("builds a combo, drops it on a mistake, and leaves it alone for a piece", () => {
    let game: Game = { ...field(foe("cat"), foe("elephant")), combo: 6 };
    game = cast(game, "ant").game;
    expect(game.combo).toBe(6);
    game = cast(game, "cat").game;
    expect(game.combo).toBe(7);
    expect(cast(game, "zzz").game.combo).toBe(0);
    expect(accuracy(cast(game, "zzz").game.totals)).toBe(50);
  });

  it("pays more for recalling a word than copying it", () => {
    const copied = cast(field(foe("cat")), "cat").game;
    const recalled = cast(field(foe("cat", 0.5, { shown: hidden("cat") })), "cat").game;
    expect(recalled.score).toBeGreaterThan(copied.score);
    expect([copied.learner.words[0].strength, recalled.learner.words[0].strength]).toEqual([1, 3]);
  });
});

describe("time", () => {
  const rng = new Rng(1);
  it("walks slowed monsters more slowly", () => {
    const { foes } = tick(field(foe("cat", 0), foe("dog", 0, { slowFor: 5000 })), 1000, rng).game;
    expect(foes[0].at).toBeCloseTo(0.1);
    expect(foes[1].at).toBeCloseTo(0.03);
  });

  it("blanks a plain word partway down, and hints at a blank one later", () => {
    let { foes } = tick(field(foe("because", FADE_AT - 0.001, { fadesTo: hidden("because") }), foe("cat", HINT_AT - 0.001, { shown: hidden("cat") })), 100, rng).game;
    expect(foes.map(showing)).toEqual(["_______", "c__"]);
    foes = cast(field(foe("because", 0.1, { fadesTo: hidden("because") })), "cause").game.foes;
    expect(showing(tick(field(foes[0]), 9000, rng).game.foes[0])).toContain("cause");
  });

  it("costs a heart when a monster gets through, but not when a bonus gets away", () => {
    const { game, events } = tick(field(foe("cat", 0.999), foe("dragon", 0.999, { bonus: true }), foe("dog", 0)), 100, rng);
    expect(game.hearts).toBe(HEARTS - 1);
    expect(events.map((e) => e.kind)).toEqual(["leak", "escape"]);
    // Being slow isn't the same as not knowing the word.
    expect(game.learner.words).toEqual([]);
  });

  it("ends at no hearts", () => {
    const { game, events } = tick({ ...field(foe("cat", 0.999), foe("dog", 0.999)), hearts: 1 }, 100, rng);
    expect(game).toMatchObject({ phase: "over", hearts: 0 });
    expect(events.at(-1)?.kind).toBe("over");
    expect(tick(game, 100, rng).game).toBe(game);
    expect(cast(game, "cat").game).toBe(game);
  });
});

describe("waves", () => {
  /** Everything a wave sends, for a learner of some skill. */
  function wave(learner: Partial<Learner>, number = 1, seed = 5) {
    const game = tick({ ...newGame({ ...newLearner(), ...learner }, POOL), wave: number - 1 }, 5000, new Rng(seed)).game;
    return [...game.foes, ...game.coming.map((c) => c.foe)];
  }

  it("starts a new learner on single letters", () => {
    const foes = wave({});
    expect(foes.length).toBeGreaterThan(5);
    expect(foes.every((f) => f.word.length === 1)).toBe(true);
  });

  it("moves from words to blanks to pictures alone as skill grows", () => {
    const seen = (skill: number) => Array.from({ length: 8 }, (_, seed) => wave({ skill }, 3, seed)).flat();
    expect(seen(1).every((f) => f.shown.every(Boolean) && !f.fadesTo)).toBe(true);
    expect(seen(1.6).some((f) => f.shown.includes(false) && f.shown.includes(true))).toBe(true);
    const later = seen(3.5);
    expect(later.some((f) => f.picture && f.shown.every((s) => !s))).toBe(true);
    // Nobody can guess a blank word with no picture, so those always show themselves first.
    expect(later.filter((f) => !f.picture).every((f) => f.shown.every(Boolean))).toBe(true);
  });

  it("slows the monsters down, not the words, for a slow typist", () => {
    const [slow, fast] = [wave({ skill: 2, speed: 0.7 }), wave({ skill: 2, speed: 5 })];
    expect(slow.map((f) => f.word)).toEqual(fast.map((f) => f.word));
    expect(slow.every((f, i) => f.walk > fast[i].walk)).toBe(true);
  });

  it("sends crowds and harder bonus monsters", () => {
    const foes = Array.from({ length: 10 }, (_, seed) => wave({ skill: 2 }, 4, seed));
    expect(foes.some((w) => new Set(w.map((f) => f.word)).size < w.length)).toBe(true);
    const bonus = foes.map((w) => w.filter((f) => f.bonus));
    expect(bonus.every((b) => b.length === 1 && POOL.find((p) => p.word === b[0].word)!.tier === 4)).toBe(true);
  });

  it("gets harder after a clean wave and gives a heart back", () => {
    const start = { ...field(foe("cat")), hearts: 2, tally: { clean: 6, messy: 0, leaked: 0 }, learner: { ...newLearner(), skill: 1 } };
    const { game, events } = tick(cast(start, "cat").game, 16, new Rng(1));
    expect(events).toMatchObject([{ kind: "cleared", healed: true }]);
    expect(game.hearts).toBe(3);
    expect(game.learner.skill).toBeGreaterThan(1);
    expect(tick({ ...start, foes: [], practice: true }, 16, new Rng(1)).game.learner.skill).toBe(1);
  });
});
