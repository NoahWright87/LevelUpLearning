/** The match-three grid. Cells are numbered left to right, top to bottom, and hold marble ids. */
import type { Color } from "./formula";
import type { Rng } from "../activity/rng";

export const SIZE = 6;
export const CELLS = SIZE * SIZE;
type Paint = Color | null;

export const areNeighbors = (a: number, b: number) =>
  Math.abs(a - b) === SIZE || (Math.abs(a - b) === 1 && Math.floor(a / SIZE) === Math.floor(b / SIZE));

/** Every cell that is part of a line of three or more of one color. */
export function findMatches(colors: readonly Paint[]): number[] {
  const hit = new Set<number>();
  for (let cell = 0; cell < CELLS; cell++) {
    const color = colors[cell];
    if (!color) continue;
    if (cell % SIZE <= SIZE - 3 && colors[cell + 1] === color && colors[cell + 2] === color) [0, 1, 2].forEach((i) => hit.add(cell + i));
    if (cell < SIZE * (SIZE - 2) && colors[cell + SIZE] === color && colors[cell + 2 * SIZE] === color) [0, 1, 2].forEach((i) => hit.add(cell + i * SIZE));
  }
  return [...hit].sort((a, b) => a - b);
}

export function swapped<T>(cells: readonly T[], a: number, b: number): T[] {
  const out = [...cells];
  [out[a], out[b]] = [out[b], out[a]];
  return out;
}

export type Move = { from: number; to: number; matched: number[] };

export function possibleMoves(colors: readonly Color[]): Move[] {
  const moves: Move[] = [];
  for (let from = 0; from < CELLS; from++) {
    for (const to of [from + 1, from + SIZE]) {
      if (to >= CELLS || !areNeighbors(from, to) || colors[from] === colors[to]) continue;
      const matched = findMatches(swapped(colors, from, to));
      if (matched.length) moves.push({ from, to, matched });
    }
  }
  return moves;
}

/** Drops marbles into the gaps below them, leaving empty cells at the top of each column. */
export function fall(cells: readonly (number | null)[]): (number | null)[] {
  const out: (number | null)[] = Array(CELLS).fill(null);
  for (let col = 0; col < SIZE; col++) {
    let to = SIZE - 1;
    for (let row = SIZE - 1; row >= 0; row--) {
      const id = cells[row * SIZE + col];
      if (id !== null) out[to-- * SIZE + col] = id;
    }
  }
  return out;
}

/** Would `color` at `cell` finish a line of three? */
function completesLine(colors: readonly Paint[], cell: number, color: Color): boolean {
  const next = [...colors];
  next[cell] = color;
  return findMatches(next).includes(cell);
}

/** Index of the first marble in `pile` that wouldn't make a match at `cell`, or -1. */
export function quietPick(pile: readonly number[], colors: readonly Paint[], cell: number, colorOf: (id: number) => Color): number {
  const verdict = new Map<Color, boolean>();
  return pile.findIndex((id) => {
    const color = colorOf(id);
    if (!verdict.has(color)) verdict.set(color, !completesLine(colors, cell, color));
    return verdict.get(color);
  });
}

/** A fresh board with no ready-made matches and at least one move, plus the marbles left over. */
export function deal(ids: readonly number[], colorOf: (id: number) => Color, rng: Rng): { board: number[]; rest: number[] } {
  for (let attempt = 0; attempt < 500; attempt++) {
    const pile = rng.shuffle(ids);
    const board: number[] = [];
    const colors: Paint[] = Array(CELLS).fill(null);
    while (board.length < CELLS) {
      const pick = quietPick(pile, colors, board.length, colorOf);
      if (pick < 0) break;
      const [id] = pile.splice(pick, 1);
      colors[board.length] = colorOf(id);
      board.push(id);
    }
    if (board.length === CELLS && possibleMoves(colors as Color[]).length) return { board, rest: pile };
  }
  // The bag rules in run.ts (three real colors, none over half) are what keep this from happening.
  throw new Error("This bag can't fill a playable board.");
}
