"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useSceneEffects } from "@noahwright/design";
import { evaluate, type Color, type Evaluated, type Totals } from "@/lib/matchematics/formula";
import { compare, logOf, reaches, type Num } from "@/lib/matchematics/num";
import { recordRun } from "@/lib/matchematics/progress";
import { formulaOf, giveUp, makeMove, noTotals, progressTo, startRun, type Run } from "@/lib/matchematics/run";
import { solve, type Node } from "@/lib/matchematics/solve";
import { activePlayer, ensurePlayer, newId } from "@/lib/save/schema";
import { getSave, updateSave } from "@/lib/save/store";
import * as fx from "./fx";

/** A marble on screen. `key` changes when a matched marble comes back, so it drops in as a new one. */
export type Tile = { key: string; id: number };
export type Gain = { key: string; color: Color; amount: number; cells: number[] };
/** What the board shows while a move plays back; the run itself has already moved on. */
export type Playback = { tiles: Tile[]; totals: Totals; popping: number[]; gains: Gain[]; chain: number; movesLeft: number;
  /** The round's score so far; a move is only added once its numbers have played out. */
  score: Num;
  /** What the last move came to, if there's been one. */
  last: Evaluated | null;
  /** Whether the letters are filled in with their totals, which they are while a move plays out. */
  filled: boolean;
  /** The formula partway through being solved, or null while it just shows the totals. */
  solving: Node | null };

const SWAP_MS = 170;
const POP_MS = 460;
const FALL_MS = 300;
/**
 * Solving the formula: the steps share SOLVE_MS between them, within limits, and speed up as they
 * go, like a drumroll. Short enough to enjoy every move; a tap skips it.
 */
const SOLVE_MS = 2400;
const STEP_MS = 420;
const FASTEST_STEP_MS = 170;
const VANISH_MS = 180;
const SETTLE_MS = 120;
const SLAM_MS = 420;
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

let generation = 0;
const freshTiles = (board: readonly number[]): Tile[] => board.map((id) => ({ key: `${id}-${++generation}`, id }));
const still = (run: Run): Playback => ({ tiles: freshTiles(run.play.board), totals: noTotals(), popping: [], gains: [], chain: 0, movesLeft: run.play.movesLeft,
  score: run.play.score, last: null, filled: false, solving: null });

/** Playback, saving and celebrations; the rules live in lib/matchematics. */
export function useMatchematics() {
  const effects = useSceneEffects();
  const [run, setRun] = useState<Run | null>(null);
  const [view, setView] = useState<Playback | null>(null);
  /** The round's ending stays on screen until the player moves on. */
  const [ending, setEnding] = useState<"won" | "lost" | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(true);
  const [owner, setOwner] = useState({ id: "", name: "" });
  const busyRef = useRef(false);
  /** Bumped to abandon a playback in progress. */
  const session = useRef(0);
  /** The play area, for the effects to find their way around. */
  const root = useRef<HTMLDivElement>(null);
  /** Ends the solving show early. Null when there's no show. */
  const skip = useRef<(() => void) | null>(null);
  useEffect(() => () => { session.current++; fx.clearFx(); }, []);

  const keep = useCallback((next: Run, playerId: string) => {
    const exists = getSave().players.some((p) => p.id === playerId);
    setSaved(exists && updateSave((s) => recordRun(s, playerId, next)));
  }, []);

  function show(next: Run) {
    session.current++;
    skip.current = null;
    busyRef.current = false;
    setBusy(false);
    setEnding(null);
    setRun(next);
    setView(next.phase === "play" ? still(next) : null);
  }

  function open(saved: Run | null) {
    const save = ensurePlayer(getSave());
    if (save !== getSave()) updateSave(() => save);
    const player = activePlayer(save)!;
    setOwner({ id: player.id, name: player.name });
    if (!saved && player.matchematics.run) keep(giveUp(player.matchematics.run), player.id);
    const next = saved ?? startRun(newId(), Math.floor(Math.random() * 2 ** 31));
    keep(next, player.id);
    show(next);
  }

  /** Any change made in the shop, including leaving it. */
  function update(next: Run) {
    if (next === run) return;
    keep(next, owner.id);
    if (next.phase === "play") show(next);
    else setRun(next);
  }

  /** Plays a swap. False if it doesn't match anything. */
  function swap(from: number, to: number): boolean {
    if (!run || !view || busyRef.current || ending) return true;
    const result = makeMove(run, from, to);
    if (!result) return false;
    busyRef.current = true;
    setBusy(true);
    // Saved before the show, so leaving partway can't lose or replay the move.
    keep(result.run, owner.id);
    void play(result, from, to, ++session.current);
    return true;
  }

  async function play({ run: next, steps }: NonNullable<ReturnType<typeof makeMove>>, from: number, to: number, mine: number) {
    const stopped = () => session.current !== mine;
    let tiles = [...view!.tiles];
    [tiles[from], tiles[to]] = [tiles[to], tiles[from]];
    let now: Playback = { ...view!, tiles, totals: noTotals(), last: null, movesLeft: next.play.movesLeft };
    setView(now);
    await wait(SWAP_MS);
    let chain = 0;
    for (const step of steps) {
      if (stopped()) return;
      if (step.kind === "shuffle") {
        tiles = freshTiles(step.board);
        setView((now = { ...now, tiles, popping: [], gains: [] }));
        await wait(FALL_MS * 1.5);
        continue;
      }
      chain++;
      // Long chains pick up speed.
      const pace = Math.max(0.55, 1 - 0.08 * (chain - 1));
      setView((now = { ...now, popping: step.cells, chain, gains: step.gains.map((g) => ({ ...g, key: `${mine}-${chain}-${g.color}` })) }));
      if (chain > 1) effects.trigger({ type: "firework", size: "small" });
      if (root.current) fx.flyMarbles(root.current, step.cells, POP_MS * pace);
      await wait(POP_MS * pace);
      if (stopped()) return;
      const popped = new Set(step.cells.map((c) => tiles[c].id));
      const current = new Map(tiles.filter((t) => !popped.has(t.id)).map((t) => [t.id, t]));
      tiles = step.board.map((id) => current.get(id) ?? { key: `${id}-${++generation}`, id });
      const landed = (now = { ...now, tiles, totals: step.totals, filled: true, popping: [] });
      if (root.current) {
        fx.glide(root.current, () => flushSync(() => setView(landed)));
        fx.landInFormula(root.current, step.gains.map((g) => g.color));
      } else setView(landed);
      await wait(FALL_MS * pace);
    }
    if (stopped()) return;
    now = { ...now, gains: [], chain: 0 };
    await solveIt(next, now, stopped);
    if (stopped()) return;
    busyRef.current = false;
    setBusy(false);
    setRun(next);
    if (next.phase !== "play") {
      setEnding(next.phase === "shop" ? "won" : "lost");
      if (next.phase === "shop") effects.trigger({ type: "firework", size: "large" });
    }
  }

  /** Acts out the formula with the new totals, one step at a time, ending in the score. */
  async function solveIt(next: Run, now: Playback, stopped: () => boolean) {
    const expr = formulaOf(next);
    const result = evaluate(expr, now.totals);
    const { score, target } = next.play;
    const force = progressTo(score, target);
    const won = reaches(score, target);
    const beats = solve(expr, now.totals);

    let skipped = false;
    const cut = new Promise<void>((done) => { skip.current = () => { skipped = true; done(); }; });
    const pause = (ms: number) => Promise.race([wait(ms), cut]);
    const over = () => skipped || stopped();
    const draw = (solving: Node | null) => {
      const change = () => flushSync(() => setView((now = { ...now, solving })));
      if (root.current) fx.glide(root.current, change);
      else change();
    };

    draw(beats[0].tree);
    await pause(120);
    for (const [i, { ops }] of beats.entries()) {
      const stage = root.current;
      if (over() || !stage) break;
      if (!ops.length) {
        // One number left, and it's the score.
        fx.slam(stage, beats[i].tree.id, SLAM_MS);
        await pause(SLAM_MS);
        break;
      }
      // Melting has further to go, so it gets longer to be followed.
      const ms = ops[0].kind === "vanish" ? VANISH_MS : Math.max(FASTEST_STEP_MS, Math.min(STEP_MS, SOLVE_MS / beats.length) * 0.95 ** i) * (ops.some((op) => op.kind === "melt" || op.kind === "pow") ? 1.6 : 1);
      ops.forEach((op) => fx.collide(stage, op, ms));
      await pause(ms);
      if (over()) break;
      if (ops.some((op) => op.problem)) {
        fx.fizzle(stage, 420);
        await pause(420);
        break;
      }
      draw(beats[i + 1].tree);
      ops.forEach((op) => fx.burst(stage, op, force * ((i + 1) / beats.length)));
      if (ops[0].kind !== "vanish") await pause(SETTLE_MS);
    }
    skip.current = null;
    if (stopped()) return;
    const better = compare(score, now.score) > 0;
    flushSync(() => setView({ ...now, solving: null, filled: false, totals: noTotals(), score, last: result }));
    if (root.current && (better || won)) fx.impact(root.current, force, won);
    if (won) {
      // Overshooting the target by whole digits earns a bigger sky.
      const digits = compare(target, 0) > 0 ? Math.max(0, logOf(score) - logOf(target)) : 0;
      for (let i = 0; i < 2 + Math.min(8, Math.floor(digits * 2)); i++) if (!effects.trigger({ type: "firework", size: "small" })) break;
    }
    await wait(skipped ? 0 : won ? 450 : 160);
  }

  function quit() {
    session.current++;
    skip.current = null;
    fx.clearFx();
    busyRef.current = false;
    setBusy(false);
    setEnding(null);
    setRun(null);
    setView(null);
  }

  return { effects, root, skip: () => skip.current?.(), run, view, ending, busy, saved, playerName: owner.name, open, update, swap, quit,
    moveOn: () => { setEnding(null); setView(null); } };
}
