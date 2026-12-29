import { describe, expect, it } from "vitest";
import { Rng } from "../activity/rng";
import { BUILT_IN_LISTS } from "../spelling/builtInLists";
import { accuracy, cast, FADE_AT, HEARTS, HINT_AT, newGame, tick, type Foe, type Game } from "./game";
import { newLearner, type Learner } from "./learner";
import { PICTURE_WORDS, plainWords } from "./words";

const POOL = [...PICTURE_WORDS, ...plainWords(BUILT_IN_LISTS)];
let id = 100;
const foe = (word: string, at = 0.5, more: Partial<Foe> = {}): Foe =>
  ({ id: id++, word, tier: 1, look: "👾", shown: [...word].map(() => true), fadesTo: null, lane: 0, at, walk: 10000, slowFor: 0, slows: 0, misses: 0, bonus: false, ...more });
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
  /** The first monsters a wave sends to a learner who never answers. */
  function wave(learner: Partial<Learner>, number = 1, seed = 5) {
    const rng = new Rng(seed);
    let game: Game = { ...newGame({ ...newLearner(), ...learner }, POOL), wave: number - 1, hearts: 1e6 };
    const seen = new Map<number, Foe>();
    do {
      game = tick(game, 200, rng).game;
      for (const f of [...game.foes, ...game.crowd.map((c) => c.foe)]) if (!seen.has(f.id)) seen.set(f.id, f);
    } while (game.phase === "wave" || !seen.size);
    return [...seen.values()];
  }
  /** Plays as someone who answers each monster after `think` ms, and says what they were sent. */
  function answer(learner: Partial<Learner>, count: number, think: number, right = () => true) {
    const rng = new Rng(3);
    let game = newGame({ ...newLearner(), ...learner }, POOL);
    const sent: Foe[] = [];
    let wait = think;
    while (sent.length < count) {
      game = { ...tick(game, 50, rng).game, hearts: HEARTS };
      const target = [...game.foes].filter((f) => !f.bonus).sort((a, b) => b.at - a.at)[0];
      if (!target || (wait -= 50) > 0) continue;
      wait = think;
      if (!target.misses) sent.push(target);
      game = cast(game, target.misses || right() || target.word.length < 3 ? target.word : `${target.word.slice(0, -1)}x`, 600).game;
    }
    return { sent, skill: game.learner.skill };
  }

  it("moves someone quick from letters to words within a few monsters, not a whole wave", () => {
    const { sent, skill } = answer({}, 30, 600);
    const letters = sent.filter((f) => f.word.length === 1).length;
    expect(letters).toBeGreaterThan(1);
    expect(letters).toBeLessThanOrEqual(6);
    expect(skill).toBeGreaterThan(4);
  });

  it("climbs gently for someone slow, and settles for someone who slips", () => {
    const quick = answer({ skill: 1 }, 25, 600).skill;
    const slow = answer({ skill: 1 }, 25, 7000).skill;
    expect(slow).toBeGreaterThan(1);
    expect(slow).toBeLessThan(quick);
    const rng = new Rng(9);
    const shaky = answer({ skill: 3 }, 60, 2500, () => rng.next() < 0.6).skill;
    expect(shaky).toBeLessThan(answer({ skill: 3 }, 60, 2500).skill);
  });

  it("eases off once per missed word, never back to letters, and never for a bonus", () => {
    const at = (skill: number, f: Foe) => cast({ ...field(f), learner: { ...newLearner(), skill } }, "kat");
    const once = at(3, foe("cat")).game;
    expect(once.learner.skill).toBeCloseTo(2.5);
    expect(cast(once, "kat").game.learner.skill).toBeCloseTo(2.5);
    expect(at(1.1, foe("cat")).game.learner.skill).toBe(1);
    expect(at(3, foe("cat", 0.5, { bonus: true })).game.learner.skill).toBe(3);
  });

  it("moves from words to blanks to pictures alone as skill grows", () => {
    const seen = (skill: number) => Array.from({ length: 6 }, (_, seed) => wave({ skill }, 3, seed)).flat();
    expect(seen(1).every((f) => f.shown.every(Boolean) && !f.fadesTo)).toBe(true);
    expect(seen(1.6).some((f) => f.shown.includes(false) && f.shown.includes(true))).toBe(true);
    const later = seen(3.5);
    expect(later.some((f) => f.picture && f.shown.every((s) => !s))).toBe(true);
    // Nobody can guess a blank word with no picture, so those always show themselves first.
    expect(later.filter((f) => !f.picture).every((f) => f.shown.every(Boolean))).toBe(true);
  });

  it("slows the monsters down, not the words, for a slow typist", () => {
    const [slow, fast] = [wave({ skill: 2, speed: 0.7 }), wave({ skill: 2, speed: 5 })];
    expect(slow[0].word).toBe(fast[0].word);
    expect(slow[0].walk).toBeGreaterThan(fast[0].walk);
  });

  it("sends crowds and harder bonus monsters", () => {
    const foes = Array.from({ length: 10 }, (_, seed) => wave({ skill: 2 }, 4, seed));
    expect(foes.some((w) => new Set(w.map((f) => f.word)).size < w.length)).toBe(true);
    expect(foes.every((w) => { const b = w.filter((f) => f.bonus); return b.length === 1 && b[0].tier === 4; })).toBe(true);
  });

  it("gives a heart back for a wave nothing got through", () => {
    const start = { ...field(foe("cat")), hearts: 2 };
    const { game, events } = tick(cast(start, "cat").game, 16, new Rng(1));
    expect(events).toMatchObject([{ kind: "cleared", healed: true }]);
    expect(game.hearts).toBe(3);
    expect(cast({ ...start, practice: true }, "cat").game.learner.skill).toBe(start.learner.skill);
  });
});
