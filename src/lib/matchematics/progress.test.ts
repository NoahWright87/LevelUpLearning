import { describe, expect, it } from "vitest";
import { activePlayer, addPlayer, emptySave, parseSaveFile, SAVE_VERSION, serializeSave } from "../save/schema";
import { fromLog } from "./num";
import { matchematicsTotals, MAX_RUNS, readRun, recordRun } from "./progress";
import { hintMove, makeMove, nextRound, startRun, type Run } from "./run";

const step = (run: Run) => { const m = hintMove(run); return makeMove(run, m.from, m.to)!.run; };
const toShop = (run: Run) => { while (run.phase === "play") run = step(run); return run; };
const reload = (run: unknown) => readRun(JSON.parse(JSON.stringify(run)));

describe("saving a run", () => {
  it("comes back the same mid-round", () => {
    const run = step(startRun("r", 4));
    const save = recordRun(addPlayer(emptySave(), "Ava"), "", run);
    expect(activePlayer(save)!.matchematics.run).toBeNull(); // unknown player: nothing recorded
    const saved = recordRun(save, save.activePlayerId!, run);
    expect(activePlayer(parseSaveFile(serializeSave(saved)))!.matchematics.run).toEqual(run);
  });

  it("carries on from the shop just as it would have", () => {
    const shop = toShop(startRun("r", 4));
    const loaded = reload(shop)!;
    expect(loaded.shop).toEqual(shop.shop);
    expect(nextRound(loaded)).toEqual(nextRound(shop));
  });

  it("drops a damaged run instead of crashing on it", () => {
    const run = step(startRun("r", 4));
    const bad: unknown[] = [null, "x", {}, { ...run, bag: [] }, { ...run, coins: -1 }, { ...run, bag: [...run.bag, run.bag[0]] },
      { ...run, rules: [{ kind: "nope", color: "A" }] }, { ...run, rules: [{ kind: "share", color: "A" }] },
      { ...run, play: { ...run.play, board: run.play.board.slice(1) } }, { ...run, play: { ...run.play, draw: [999] } },
      { ...run, play: { ...run.play, bestMove: { totals: { A: "1" }, score: 0 } } }, { ...run, phase: "shop", shop: null }];
    for (const b of bad) expect(reload(b)).toBeNull();
  });

  it("moves a finished run into history, newest kept", () => {
    let save = addPlayer(emptySave(), "Ava");
    const id = save.activePlayerId!;
    const run = startRun("r", 4);
    save = recordRun(save, id, run);
    for (let i = 0; i < MAX_RUNS + 2; i++) save = recordRun(save, id, { ...run, id: `r${i}`, phase: "over", round: 3, best: fromLog(1, 400) }, "2026-12-28T00:00:00.000Z");
    const { matchematics } = activePlayer(parseSaveFile(serializeSave(save)))!;
    expect(matchematics.run).toBeNull();
    expect(matchematics.sessions).toHaveLength(MAX_RUNS);
    expect(matchematics.sessions.at(-1)).toMatchObject({ id: `r${MAX_RUNS + 1}`, roundsCleared: 2, best: { sign: 1, log: 400 }, formula: "A + B + C + D" });
    expect(matchematicsTotals(activePlayer(save)!)).toMatchObject({ runs: MAX_RUNS, mostRounds: 2 });
  });

  it("upgrades version 4 saves, keeping what's there", () => {
    const save = addPlayer(emptySave(), "Ava");
    const old = JSON.parse(serializeSave(save));
    old.version = 4;
    delete old.players[0].matchematics;
    const next = parseSaveFile(JSON.stringify(old));
    expect(next.version).toBe(SAVE_VERSION);
    expect(next.players[0]).toMatchObject({ name: "Ava", matchematics: { run: null, sessions: [] } });
  });
});
