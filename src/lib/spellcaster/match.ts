/** Working out what a typed spell was aiming for. */
import { isLetter } from "./words";

const SOUND_ALIKE = ["aeiouy", "ckq", "cs", "sz", "gj", "fv", "dt", "bp", "mn"];
/** Swapping letters that sound alike is a smaller slip, so KAT means CAT and not BAT. */
const swapCost = (a: string, b: string) => (a === b ? 0 : SOUND_ALIKE.some((set) => set.includes(a) && set.includes(b)) ? 0.6 : 1);

/**
 * Lines the typed letters up with a word. `slots` says where in the word each typed letter
 * belongs, or null for a wrong one; `distance` is how far off the whole thing is.
 */
export function align(typed: string, word: string): { distance: number; slots: (number | null)[] } {
  const cost = Array.from({ length: typed.length + 1 }, (_, i) => Array.from({ length: word.length + 1 }, (_, j) => i + j));
  const swapped = (i: number, j: number) => i > 1 && j > 1 && typed[i - 1] !== word[j - 1] && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1];
  for (let i = 1; i <= typed.length; i++) for (let j = 1; j <= word.length; j++) {
    cost[i][j] = Math.min(cost[i - 1][j] + 1, cost[i][j - 1] + 1, cost[i - 1][j - 1] + swapCost(typed[i - 1], word[j - 1]),
      swapped(i, j) ? cost[i - 2][j - 2] + 1 : Infinity);
  }
  const slots: (number | null)[] = Array(typed.length).fill(null);
  let [i, j] = [typed.length, word.length];
  while (i > 0 && j > 0) {
    const here = cost[i][j];
    if (here === cost[i - 1][j - 1] + swapCost(typed[i - 1], word[j - 1])) {
      if (typed[i - 1] === word[j - 1]) slots[i - 1] = j - 1;
      i--; j--;
    } else if (swapped(i, j) && here === cost[i - 2][j - 2] + 1) {
      i -= 2; j -= 2;
    } else if (here === cost[i - 1][j] + 1) i--;
    else j--;
  }
  return { distance: cost[typed.length][word.length], slots };
}

/** How far off still counts as aiming for a word. */
const allowance = (word: string) => (word.length < 2 ? 0 : word.length <= 4 ? 1 : word.length <= 7 ? 2 : 3);

export function nearMiss(typed: string, word: string): ReturnType<typeof align> | null {
  const found = align(typed, word);
  const right = found.slots.filter((slot) => slot !== null && isLetter(word[slot])).length;
  return found.distance <= allowance(word) && right * 2 >= word.length ? found : null;
}

/** Where a deliberate piece of a word sits in it (ANT in ELEPHANT), or null. */
export function partOf(typed: string, word: string): (number | null)[] | null {
  if (typed.length < 2 || typed.length >= word.length) return null;
  const start = word.indexOf(typed);
  return start < 0 ? null : [...typed].map((_, i) => start + i);
}
