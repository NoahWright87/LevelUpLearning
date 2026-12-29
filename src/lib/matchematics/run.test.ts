import { describe, expect, it } from "vitest";
import { areNeighbors, CELLS, deal, fall, findMatches, possibleMoves } from "./board";
import { COLORS, evaluate, scoreOf, type Color } from "./formula";
import { add, compare } from "./num";
import { Rng } from "../activity/rng";
import { bagProblem, buy, buySlot, changeBag, hintMove, formulaOf, lookup, makeMove, levelCost, levelUp, moveRule, nextRound, reroll, rerollCost, sellPrice, sellRule, slotCost, START_SLOTS, startRun, targetFor, valueOf, type Marble, type Offer, type Run } from "./run";

const colorsOf = (run: Run) => { const m = lookup(run.bag); return run.play.board.map((id) => m.get(id)!.color); };
const sorted = (ids: number[]) => [...ids].sort((a, b) => a - b);
const playOut = (run: Run) => { while (run.phase === "play") { const m = hintMove(run); run = makeMove(run, m.from, m.to)!.run; } return run; };
/** A real run, sitting in its first shop with money to spend. */
function atShop(seed = 5): Run {
  const run = playOut(startRun("t", seed));
  expect(run.phase).toBe("shop");
  return { ...run, coins: 100 };
}
const withOffer = (run: Run, offer: Partial<Offer>): Run => ({ ...run, shop: { ...run.shop!, offers: [{ cost: 4, sold: false, ...offer } as Offer] } });

/** 36 letters to a board; "." is empty. */
const grid = (rows: string) => [...rows.replace(/\s/g, "")].map((c) => (c === "." ? null : (c as Color)));

describe("board", () => {
  it("finds lines of three or more, both ways, without wrapping", () => {
    expect(findMatches(grid("AAA... ...... ...... ...... ...... ......"))).toEqual([0, 1, 2]);
    expect(findMatches(grid("....AA A..... ...... ...... ...... ......"))).toEqual([]);
    expect(findMatches(grid("B..... B..... BBB... ...... ...... ......"))).toEqual([0, 6, 12, 13, 14]);
    expect(areNeighbors(5, 6)).toBe(false);
  });

  it("drops marbles straight down", () => {
    const cells = Array(CELLS).fill(null);
    cells[0] = 1; cells[12] = 2;
    const after = fall(cells);
    expect([after[24], after[30]]).toEqual([1, 2]);
    expect(after.filter((c) => c !== null)).toHaveLength(2);
  });

  it("deals playable boards from the most lopsided bags allowed", () => {
    const make = (counts: number[]): Marble[] => counts.flatMap((count, c) => Array.from({ length: count }, () => ({ color: COLORS[c], value: 1 }))).map((m, i) => ({ id: i + 1, ...m }));
    for (const counts of [[20, 12, 8, 0], [20, 10, 10, 0], [60, 8, 8, 44], [12, 12, 12, 12]]) {
      const bag = make(counts);
      expect(bagProblem(bag)).toBeNull();
      const colors = lookup(bag);
      for (let seed = 0; seed < 50; seed++) {
        const { board, rest } = deal(bag.map((m) => m.id), (id) => colors.get(id)!.color, new Rng(seed));
        const dealt = board.map((id) => colors.get(id)!.color);
        expect(findMatches(dealt)).toEqual([]);
        expect(possibleMoves(dealt).length).toBeGreaterThan(0);
        expect(board.length + rest.length).toBe(bag.length);
      }
    }
  });
});

describe("moves", () => {
  it("keeps every marble, settles the board, and adds up the totals", () => {
    let run = startRun("t", 11);
    for (let i = 0; i < 300 && run.phase !== "over"; i++) {
      if (run.phase === "shop") { run = nextRound(run); continue; }
      const { from, to } = hintMove(run);
      const before = run;
      const { run: next, steps } = makeMove(run, from, to)!;
      const { board, draw, discard } = next.play;
      expect(sorted([...board, ...draw, ...discard])).toEqual(sorted(run.bag.map((m) => m.id)));
      expect(findMatches(colorsOf(next))).toEqual([]);
      for (const color of COLORS) {
        const gained = steps.flatMap((s) => (s.kind === "match" ? s.gains : [])).filter((g) => g.color === color).reduce((t, g) => t + g.amount, 0);
        expect(steps.findLast((s) => s.kind === "match")!.totals[color]).toBe(gained);
      }
      // Each move is scored alone, then added on.
      const { totals } = steps.findLast((s) => s.kind === "match")!;
      expect(next.play.score).toEqual(add(before.play.score, scoreOf(evaluate(formulaOf(run), totals))));
      if (next.phase === "play") expect(possibleMoves(colorsOf(next)).length).toBeGreaterThan(0);
      run = next;
    }
    expect(run.round).toBeGreaterThan(2);
  });

  it("refuses swaps that match nothing or aren't neighbors, at no cost", () => {
    const run = startRun("t", 3);
    const good = new Set(possibleMoves(colorsOf(run)).map((m) => `${m.from}-${m.to}`));
    const bad = Array.from({ length: CELLS - 1 }, (_, i) => i).find((i) => areNeighbors(i, i + 1) && !good.has(`${i}-${i + 1}`))!;
    expect(makeMove(run, bad, bad + 1)).toBeNull();
    expect(makeMove(run, 0, 20)).toBeNull();
    expect(makeMove(run, 0, -6)).toBeNull();
  });

  it("is repeatable from a saved run", () => {
    const run = startRun("t", 8);
    const { from, to } = hintMove(run);
    expect(makeMove(JSON.parse(JSON.stringify(run)), from, to)).toEqual(makeMove(run, from, to));
  });

  it("wins as soon as the target is reached and loses when moves run out", () => {
    const run = startRun("t", 8);
    const { from, to } = hintMove(run);
    const won = makeMove({ ...run, play: { ...run.play, target: 1 } }, from, to)!.run;
    expect(won.phase).toBe("shop");
    expect(won.coins).toBe(6 + 2);
    expect(makeMove({ ...run, play: { ...run.play, target: 1e9, movesLeft: 1 } }, from, to)!.run.phase).toBe("over");
    // The last move can still win.
    expect(makeMove({ ...run, play: { ...run.play, target: 1, movesLeft: 1 } }, from, to)!.run.phase).toBe("shop");
  });
});

describe("rounds", () => {
  it("starts each round from zero but keeps the build", () => {
    const shop = buy(withOffer(atShop(), { kind: "rule", rule: { kind: "double", color: "A" } }), 0);
    const next = nextRound(shop);
    expect(next.play.score).toBe(0);
    expect(next).toMatchObject({ round: 2, phase: "play", coins: 96, rules: [{ kind: "double", color: "A" }] });
    expect(next.play.movesLeft).toBe(next.moves);
  });

  it("raises the target every round, for as long as anyone could play", () => {
    for (let r = 1; r < 60; r++) expect(compare(targetFor(r + 1), targetFor(r))).toBeGreaterThan(0);
  });

  it("twists every third round, and values follow", () => {
    const third = nextRound({ ...atShop(), round: 2 });
    expect(third.play.twist).not.toBeNull();
    expect(nextRound({ ...atShop(), round: 3 }).play.twist).toBeNull();
    const marble: Marble = { id: 1, color: "A", value: 5 };
    expect(valueOf(marble, { kind: "negatives", ids: [1] })).toBe(-5);
    expect(valueOf(marble, { kind: "counting", color: "A" })).toBe(1);
    expect(valueOf(marble, { kind: "counting", color: "B" })).toBe(5);
  });
});

describe("shop", () => {
  it("charges once and won't sell what you can't afford", () => {
    const run = withOffer(atShop(), { kind: "rule", rule: { kind: "double", color: "A" } });
    const bought = buy(run, 0);
    expect(bought.coins).toBe(96);
    expect(buy(bought, 0)).toBe(bought);
    const broke = { ...run, coins: 3 };
    expect(buy(broke, 0)).toBe(broke);
  });

  it("limits slots, sells more of them, and sells and reorders rules", () => {
    const a = { kind: "double", color: "A" } as const;
    const others = (["B", "C", "D"] as const).map((color) => ({ kind: "bonus", color }) as const);
    const full = { ...withOffer(atShop(), { kind: "rule", rule: { kind: "square", color: "A" } }), rules: [a, ...others] };
    expect(full.rules).toHaveLength(START_SLOTS);
    expect(buy(full, 0)).toBe(full);
    const roomier = buySlot(full);
    expect(roomier).toMatchObject({ slots: START_SLOTS + 1, coins: 100 - slotCost(full) });
    expect(slotCost(roomier)).toBeGreaterThan(slotCost(full));
    expect(buy(roomier, 0).rules).toHaveLength(START_SLOTS + 1);
    expect(sellRule(full, 0)).toMatchObject({ rules: others, coins: 102 });
    expect(moveRule(full, 0, 1).rules.map((r) => r.kind)).toEqual(["bonus", "double", "bonus", "bonus"]);
    expect(moveRule(full, 0, -1)).toBe(full);
  });

  it("levels up instead of selling the same rule twice", () => {
    const rule = { kind: "double", color: "A" } as const;
    const run = { ...withOffer(atShop(), { kind: "rule", rule }), rules: [rule] };
    expect(buy(run, 0)).toBe(run);
    const next = levelUp(run, 0);
    expect(next).toMatchObject({ rules: [{ ...rule, level: 2 }], coins: 100 - levelCost(rule) });
    expect(levelCost(next.rules[0])).toBeGreaterThan(levelCost(rule));
    expect(sellPrice(next.rules[0])).toBeGreaterThan(sellPrice(rule));
    const broke = { ...run, coins: 1 };
    expect(levelUp(broke, 0)).toBe(broke);
  });

  it("changes the bag for good", () => {
    const run = atShop();
    const ids = run.bag.slice(0, 3).map((m) => m.id);
    const polished = buy(withOffer(run, { kind: "item", item: { type: "polish", amount: 2, count: 5 } }), 0, ids);
    expect(polished.bag.slice(0, 3).map((m) => m.value)).toEqual([3, 4, 5]);
    const packed = buy(withOffer(run, { kind: "item", item: { type: "pack", color: "D", value: 9, count: 3 } }), 0);
    expect(packed.bag).toHaveLength(51);
    expect(new Set(packed.bag.map((m) => m.id)).size).toBe(51);
    const next = nextRound(packed).play;
    expect(next.board.length + next.draw.length).toBe(51);
    const tooMany = withOffer(run, { kind: "item", item: { type: "remove", count: 1 } });
    expect(buy(tooMany, 0, ids)).toBe(tooMany);
    expect(buy(tooMany, 0, [])).toBe(tooMany);
  });

  it("keeps the bag at three real colors, none over half", () => {
    const { bag } = startRun("t", 1);
    const without = (...gone: Color[]) => bag.filter((m) => !gone.includes(m.color));
    expect(bagProblem(bag)).toBeNull();
    expect(bagProblem(without("A"))).toBe("too-few");
    expect(bagProblem(bag.map((m) => (m.color === "A" || m.color === "B" ? { ...m, color: "C" as const } : m)))).toBe("too-few-colors");
    expect(bagProblem(bag.map((m) => (m.color === "A" ? { ...m, color: "C" as const } : m)))).toBeNull();
    expect(bagProblem(changeBag({ ...atShop(), bag }, { type: "paint", color: "C", count: 15 }, without("C").filter((_, i) => i % 3 !== 0).slice(0, 15).map((m) => m.id)))).not.toBeNull();
  });

  it("rerolls for a rising price", () => {
    const run = atShop();
    const again = reroll(run);
    expect(again.coins).toBe(99);
    expect(rerollCost(again.shop!)).toBe(2);
    expect(reroll({ ...run, coins: 0 }).shop).toBe(run.shop);
  });
});
