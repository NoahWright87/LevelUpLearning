"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { areNeighbors, CELLS, findMatches, SIZE, swapped } from "@/lib/matchematics/board";
import { hintMove, lookup, valueOf, type Run } from "@/lib/matchematics/run";
import { format } from "@/lib/matchematics/num";
import { COLOR_NAMES } from "./Formula";
import type { Playback } from "./useMatchematics";

const HINT_MS = 7000;
const ARROWS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -SIZE, ArrowDown: SIZE };
const place = (cell: number) => ({ "--col": cell % SIZE, "--row": Math.floor(cell / SIZE) }) as CSSProperties;

/** Drag a marble, tap two neighbors, or use the arrow keys with Enter to pick one up. */
export default function Board({ run, view, locked, onSwap }: {
  run: Run; view: Playback; locked: boolean; onSwap: (from: number, to: number) => boolean;
}) {
  const board = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [cursor, setCursor] = useState(0);
  const [refused, setRefused] = useState<number[]>([]);
  const [hint, setHint] = useState<number[]>([]);
  const drag = useRef<{ cell: number; x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const marbles = lookup(run.bag);
  const { twist } = run.play;

  // A nudge for anyone who's stuck.
  useEffect(() => {
    setHint([]);
    if (locked) return;
    const timer = window.setTimeout(() => {
      const move = hintMove(run);
      if (move) setHint([move.from, move.to]);
    }, HINT_MS);
    return () => window.clearTimeout(timer);
  }, [run, locked, picked]);

  useEffect(() => {
    if (!refused.length) return;
    const timer = window.setTimeout(() => setRefused([]), 350);
    return () => window.clearTimeout(timer);
  }, [refused]);

  function trySwap(from: number, to: number) {
    setPicked(null);
    if (!onSwap(from, to)) setRefused([from, to]);
  }
  function choose(cell: number) {
    if (locked) return;
    if (picked === cell) setPicked(null);
    else if (picked !== null && areNeighbors(picked, cell)) trySwap(picked, cell);
    else setPicked(cell);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") return setPicked(null);
    const by = ARROWS[e.key];
    if (!by) return;
    e.preventDefault();
    const to = cursor + by;
    if (to < 0 || to >= CELLS || !areNeighbors(cursor, to)) return;
    if (picked === cursor) { if (!locked) trySwap(cursor, to); }
    setCursor(to);
    // Tiles are drawn in a steady order, so find the one now at that cell.
    board.current?.querySelector<HTMLElement>(`[data-cell="${to}"]`)?.focus({ preventScroll: true });
  }

  function onPointerMove(e: PointerEvent) {
    const start = drag.current;
    if (!start || locked) return;
    const [dx, dy] = [e.clientX - start.x, e.clientY - start.y];
    const reach = (board.current?.clientWidth ?? 300) / SIZE * 0.4;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < reach) return;
    const to = start.cell + (Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : Math.sign(dy) * SIZE);
    drag.current = null;
    dragged.current = true;
    if (to >= 0 && to < CELLS && areNeighbors(start.cell, to)) trySwap(start.cell, to);
  }

  /** What each neighbor of the picked marble would add if swapped. */
  const colors = view.tiles.map((t) => marbles.get(t.id)!.color);
  const previews = new Map<number, string>();
  if (picked !== null && !locked) {
    for (const to of Object.values(ARROWS).map((by) => picked + by)) {
      if (to < 0 || to >= CELLS || !areNeighbors(picked, to)) continue;
      const after = swapped(view.tiles, picked, to).map((t) => marbles.get(t.id)!);
      const matched = findMatches(swapped(colors, picked, to));
      if (!matched.length) continue;
      const gain = matched.reduce((sum, c) => sum + valueOf(after[c], twist), 0);
      previews.set(to, `${gain >= 0 ? "+" : ""}${format(gain)}`);
    }
  }

  const tiles = view.tiles.map((tile, cell) => ({ ...tile, cell })).sort((a, b) => (a.key < b.key ? -1 : 1));
  return (
    <div ref={board} className="mm-board" role="group" aria-label="Marble board" onKeyDown={onKeyDown}
      onPointerMove={onPointerMove} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      {tiles.map(({ key, id, cell }) => {
        const marble = marbles.get(id)!;
        const value = valueOf(marble, twist);
        const preview = previews.get(cell);
        const state = [picked === cell && "picked", view.popping.includes(cell) && "popping", refused.includes(cell) && "refused",
          hint.includes(cell) && "hint", preview && "option"].filter(Boolean).map((s) => `mm-tile--${s}`).join(" ");
        return (
          <button key={key} type="button" className={`mm-tile ${state}`} style={place(cell)} data-cell={cell}
            tabIndex={cell === cursor ? 0 : -1} aria-pressed={picked === cell}
            aria-label={`${COLOR_NAMES[marble.color]} ${format(value)}, row ${Math.floor(cell / SIZE) + 1}, column ${(cell % SIZE) + 1}${preview ? `, swap for ${preview}` : ""}`}
            onFocus={() => setCursor(cell)}
            onPointerDown={(e) => {
              dragged.current = false;
              drag.current = { cell, x: e.clientX, y: e.clientY };
              // Touch grabs the pointer for the pressed marble; let go so moves reach the board either way.
              if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
            }}
            onClick={(e) => {
              // A drag can end with a click on the same marble. Keyboard clicks (detail 0) always count.
              const fromDrag = dragged.current && e.detail !== 0;
              dragged.current = false;
              if (!fromDrag) choose(cell);
            }}>
            <Marble color={marble.color} value={value} />
            {preview && <span className="mm-preview" aria-hidden="true">{preview}</span>}
          </button>
        );
      })}
      {view.gains.map((gain) => {
        const middle = (axis: (cell: number) => number) => gain.cells.reduce((sum, c) => sum + axis(c), 0) / gain.cells.length;
        return <span key={gain.key} className={`mm-gain mm-${gain.color}`} aria-hidden="true"
          style={{ "--col": middle((c) => c % SIZE), "--row": middle((c) => Math.floor(c / SIZE)) } as CSSProperties}>
          {gain.amount >= 0 ? "+" : ""}{format(gain.amount)}
        </span>;
      })}
    </div>
  );
}

export function Marble({ color, value }: { color: Run["bag"][number]["color"]; value: number }) {
  const text = format(value);
  return <span data-marble={color} className={`mm-marble mm-${color}${value < 0 ? " mm-marble--negative" : ""}${text.length > 2 ? " mm-marble--long" : ""}`}>
    <span className="mm-marble__value">{text}</span><span className="mm-marble__letter" aria-hidden="true">{color}</span>
  </span>;
}
