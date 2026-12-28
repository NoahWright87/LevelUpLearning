/**
 * Numbers for a game whose scores run past what a JavaScript number can hold (about 1.8e308).
 * Ordinary values stay plain numbers, so small sums are exact; anything outside 1e±300 is kept
 * as a sign and a base-10 logarithm. Both forms are plain JSON, so they save as they are.
 */
export type Big = { sign: 1 | -1; log: number };
export type Num = number | Big;

const EDGE = 300;
/** Past this, even the exponent stops fitting. Values stick here and are labelled as such. */
export const MAX_LOG = 1e300;

const signOf = (n: Num) => (typeof n === "number" ? Math.sign(n) : n.sign);
export const logOf = (n: Num) => (typeof n === "number" ? Math.log10(Math.abs(n)) : n.log);

export function fromLog(sign: 1 | -1, log: number): Num {
  if (log >= -EDGE && log <= EDGE) return sign * 10 ** log;
  return { sign, log: Math.max(-MAX_LOG, Math.min(MAX_LOG, log)) };
}

const isPlain = (n: number) => n === 0 || (Math.abs(n) <= 1e300 && Math.abs(n) >= 1e-300);

export function add(a: Num, b: Num): Num {
  if (typeof a === "number" && typeof b === "number") {
    const sum = a + b;
    if (isPlain(sum)) return sum;
  }
  if (signOf(a) === 0) return b;
  if (signOf(b) === 0) return a;
  const [hi, lo] = logOf(a) >= logOf(b) ? [a, b] : [b, a];
  const ratio = 10 ** (logOf(lo) - logOf(hi));
  const scale = signOf(hi) === signOf(lo) ? 1 + ratio : 1 - ratio;
  return scale === 0 ? 0 : fromLog(signOf(hi) as 1 | -1, logOf(hi) + Math.log10(scale));
}

export function mul(a: Num, b: Num): Num {
  if (signOf(a) === 0 || signOf(b) === 0) return 0;
  if (typeof a === "number" && typeof b === "number") {
    const product = a * b;
    if (product !== 0 && isPlain(product)) return product;
  }
  return fromLog((signOf(a) * signOf(b)) as 1 | -1, logOf(a) + logOf(b));
}

/** Null when dividing by zero. */
export function div(a: Num, b: Num): Num | null {
  if (signOf(b) === 0) return null;
  if (signOf(a) === 0) return 0;
  if (typeof a === "number" && typeof b === "number") {
    const quotient = a / b;
    if (quotient !== 0 && isPlain(quotient)) return quotient;
  }
  return fromLog((signOf(a) * signOf(b)) as 1 | -1, logOf(a) - logOf(b));
}

export type PowProblem = "zero-to-zero" | "divide-by-zero" | "no-real-answer";

export function pow(base: Num, exp: Num): Num | PowProblem {
  const b = signOf(base);
  const e = signOf(exp);
  if (b === 0) return e === 0 ? "zero-to-zero" : e < 0 ? "divide-by-zero" : 0;
  if (e === 0) return 1;
  let sign: 1 | -1 = 1;
  if (b < 0) {
    // Whether the answer is negative depends on an odd or even exponent, so it must be a whole
    // number small enough to still know which.
    if (typeof exp !== "number" || !Number.isSafeInteger(exp)) return "no-real-answer";
    sign = exp % 2 === 0 ? 1 : -1;
  }
  if (typeof base === "number" && typeof exp === "number") {
    const power = Math.pow(base, exp);
    if (power !== 0 && isPlain(power)) return power;
  }
  const log = logOf(base);
  if (log === 0) return sign;
  // Work in logs of logs, so a huge exponent saturates instead of becoming Infinity.
  const size = Math.log10(Math.abs(log)) + logOf(exp);
  const magnitude = size >= EDGE ? MAX_LOG : 10 ** size;
  return fromLog(sign, magnitude * Math.sign(log) * e);
}

export function compare(a: Num, b: Num): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (signOf(a) !== signOf(b)) return signOf(a) - signOf(b);
  return (logOf(a) - logOf(b)) * signOf(a);
}

/** Score against target, forgiving the tiny rounding error division and powers leave behind. */
export function reaches(score: Num, target: Num): boolean {
  if (compare(score, target) >= 0) return true;
  if (typeof score === "number" && typeof target === "number") return score >= target - Math.abs(target) * 1e-9;
  return signOf(score) === signOf(target) && Math.abs(logOf(score) - logOf(target)) <= 1e-9;
}

/** Cuts off instead of rounding, so a score never reads as the target before it gets there. */
const cut = (n: number, digits: number) => Math.floor(n * 10 ** digits + 1e-6) / 10 ** digits;

function scientific(sign: number, log: number): string {
  const lead = sign < 0 ? "−" : "";
  if (log >= MAX_LOG) return `${lead}too big to write`;
  // This far up the leading digits are lost, so only the exponent is shown.
  if (Math.abs(log) >= 1e9) return `${lead}1e${log < 0 ? "−" : ""}${format(Math.abs(log))}`;
  let exponent = Math.floor(log + 1e-9);
  let mantissa = cut(10 ** (log - exponent), 2);
  if (mantissa >= 10) { mantissa = 1; exponent += 1; }
  return `${lead}${Math.max(1, mantissa)}e${exponent < 0 ? "−" : ""}${Math.abs(exponent).toLocaleString("en-US")}`;
}

/** 1,234 up to a million, then 1.23e6 and on up. */
export function format(n: Num): string {
  if (typeof n !== "number") return scientific(n.sign, n.log);
  if (n === 0) return "0";
  const size = Math.abs(n);
  if (size >= 1e6 || size < 0.01) return scientific(Math.sign(n), Math.log10(size));
  return `${n < 0 ? "−" : ""}${cut(size, 2).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

export function readNum(v: unknown): Num | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "object" || v === null) return null;
  const { sign, log } = v as Partial<Big>;
  return (sign === 1 || sign === -1) && typeof log === "number" && Number.isFinite(log) ? fromLog(sign, log) : null;
}
