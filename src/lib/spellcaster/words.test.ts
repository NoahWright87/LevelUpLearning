import { describe, expect, it } from "vitest";
import { addPlayer, emptySave, parseSaveFile, serializeSave } from "../save/schema";
import { newGame } from "./game";
import { climb, easeOff, hiding, newLearner, recordTyping, recordWord } from "./learner";
import { align, nearMiss, partOf } from "./match";
import { buildResult, recordGame } from "./progress";
import { listWords, PICTURE_WORDS, pluralOf } from "./words";

describe("words", () => {
  it("has one clear picture per word", () => {
    expect(PICTURE_WORDS.every((w) => /^[a-z]+$/.test(w.word) && w.picture && !/[a-z]/.test(w.picture))).toBe(true);
    expect(new Set(PICTURE_WORDS.map((w) => w.word)).size).toBe(PICTURE_WORDS.length);
    expect(new Set(PICTURE_WORDS.map((w) => w.picture)).size).toBe(PICTURE_WORDS.length);
  });

  it("never makes a plural that's another word in the game", () => {
    const words = new Set(PICTURE_WORDS.map((w) => w.word));
    for (const { word } of PICTURE_WORDS) {
      const plural = pluralOf(word);
      if (plural && plural !== word) expect(words.has(plural), plural).toBe(false);
    }
    expect(pluralOf("because")).toBeNull();
  });

  it("takes any list, with phrases and apostrophes", () => {
    const words = ["Don’t", "a  lot", "cat", "Cat", "?!"].map((word) => ({ word, sentence: "" }));
    expect(listWords({ id: "x", name: "X", words }).map((w) => w.word)).toEqual(["don't", "a lot", "cat"]);
  });
});

describe("matching", () => {
  it("lines letters up through swaps, extras and gaps", () => {
    expect(align("kat", "cat").slots).toEqual([null, 1, 2]);
    expect(align("aple", "apple").slots.every((s) => s !== null)).toBe(true);
    expect(align("ctat", "cat").distance).toBe(1);
    expect(align("freind", "friend").distance).toBe(1);
  });
  it("knows a near miss from a different word", () => {
    expect(nearMiss("elefant", "elephant")).not.toBeNull();
    expect(nearMiss("dog", "cat")).toBeNull();
    expect(nearMiss("b", "a")).toBeNull();
    expect(partOf("ant", "elephant")).toEqual([5, 6, 7]);
    expect(partOf("t", "cat")).toBeNull();
    expect(partOf("cat", "cat")).toBeNull();
  });
});

describe("learner", () => {
  it("needs two unaided recalls to master a word, and a miss brings it back", () => {
    let learner = newLearner();
    const at = () => learner.words[0];
    learner = recordWord(learner, "cat", "copied", true);
    learner = recordWord(learner, "cat", "copied", true);
    expect(at().strength).toBe(1);
    learner = recordWord(learner, "cat", "recalled", true);
    expect(at().strength).toBe(3);
    learner = recordWord(learner, "cat", "recalled", true);
    expect(at().strength).toBe(4);
    learner = recordWord(learner, "cat", "recalled", false);
    expect(at()).toMatchObject({ strength: 1, tricky: true, missed: 1 });
    // However skilled, a tricky word shows more of itself again.
    expect(hiding({ ...learner, skill: 6 }, { word: "cat", tier: 1 })).toBe(1);
  });
  it("judges spelling by mistakes, never by speed", () => {
    const start = { ...newLearner(), skill: 3 };
    expect(climb(start, 3, 0, 0).skill).toBeGreaterThan(3);
    expect(climb(start, 3, 1, 4).skill).toBeGreaterThan(climb(start, 3, 1, 0).skill);
    expect(climb(start, 1, 1, 0).skill).toBeLessThan(climb(start, 3, 1, 0).skill);
    expect(easeOff(start).skill).toBeLessThan(3);
    expect(recordTyping(start, 5, 10000)).toMatchObject({ skill: 3 });
    expect(recordTyping(start, 5, 10000).speed).toBeLessThan(start.speed);
  });
});

describe("saving", () => {
  it("keeps the learner and results through a save file", () => {
    let save = addPlayer(emptySave(), "Ava");
    const learner = recordWord({ ...newLearner(), skill: 2.4 }, "constructor", "helped", false);
    const result = buildResult({ ...newGame(learner, []), score: 120, wave: 3, phase: "over" }, "g1");
    save = recordGame(save, save.activePlayerId!, learner, result);
    expect(result.waves).toBe(2);
    expect(parseSaveFile(serializeSave(save))).toEqual(save);
  });
  it("adds Spellcaster to older saves and shrugs off damage", () => {
    const read = (version: number, spellcaster?: unknown) =>
      parseSaveFile(JSON.stringify({ format: "level-up-learning.save", version, players: [{ id: "p", name: "Ava", spellcaster }] })).players[0].spellcaster;
    expect(read(5)).toEqual({ learner: newLearner(), sessions: [] });
    expect(read(6, { learner: { skill: 99, speed: "fast", words: [{ word: "cat", strength: 9 }, 3] }, sessions: ["junk"] }))
      .toMatchObject({ learner: { speed: 1.5, words: [{ word: "cat", strength: 4 }] }, sessions: [] });
  });
});
