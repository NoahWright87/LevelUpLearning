"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSceneEffects } from "@noahwright/design";
import type { Color, Totals } from "@/lib/matchematics/formula";
import { recordRun } from "@/lib/matchematics/progress";
import { giveUp, makeMove, startRun, type Run } from "@/lib/matchematics/run";
import { activePlayer, ensurePlayer, newId } from "@/lib/save/schema";
import { getSave, updateSave } from "@/lib/save/store";

/** A marble on screen. `key` changes when a matched marble comes back, so it drops in as a new one. */
export type Tile = { key: string; id: number };
export type Gain = { key: string; color: Color; amount: number; cells: number[] };
/** What the board shows while a move plays back; the run itself has already moved on. */
export type Playback = { tiles: Tile[]; totals: Totals; popping: number[]; gains: Gain[]; chain: number; movesLeft: number };

const SWAP_MS = 170;
const POP_MS = 380;
const FALL_MS = 300;
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

let generation = 0;
const freshTiles = (board: readonly number[]): Tile[] => board.map((id) => ({ key: `${id}-${++generation}`, id }));
const still = (run: Run): Playback => ({ tiles: freshTiles(run.play.board), totals: run.play.totals, popping: [], gains: [], chain: 0, movesLeft: run.play.movesLeft });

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
  useEffect(() => () => { session.current++; }, []);

  const keep = useCallback((next: Run, playerId: string) => {
    const exists = getSave().players.some((p) => p.id === playerId);
    setSaved(exists && updateSave((s) => recordRun(s, playerId, next)));
  }, []);

  function show(next: Run) {
    session.current++;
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
    let now: Playback = { ...view!, tiles, movesLeft: next.play.movesLeft };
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
      await wait(POP_MS * pace);
      if (stopped()) return;
      const popped = new Set(step.cells.map((c) => tiles[c].id));
      const current = new Map(tiles.filter((t) => !popped.has(t.id)).map((t) => [t.id, t]));
      tiles = step.board.map((id) => current.get(id) ?? { key: `${id}-${++generation}`, id });
      setView((now = { ...now, tiles, totals: step.totals, popping: [] }));
      await wait(FALL_MS * pace);
    }
    if (stopped()) return;
    setView({ ...now, gains: [] });
    busyRef.current = false;
    setBusy(false);
    setRun(next);
    if (next.phase !== "play") {
      setEnding(next.phase === "shop" ? "won" : "lost");
      if (next.phase === "shop") effects.trigger({ type: "firework", size: "large" });
    }
  }

  function quit() {
    session.current++;
    busyRef.current = false;
    setBusy(false);
    setEnding(null);
    setRun(null);
    setView(null);
  }

  return { effects, run, view, ending, busy, saved, playerName: owner.name, open, update, swap, quit,
    moveOn: () => { setEnding(null); setView(null); } };
}
