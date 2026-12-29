/** The score formula: an expression tree, built by applying the player's rules in order. */
import { add, div, format, mul, pow, type Num, type PowProblem } from "./num";

export const COLORS = ["A", "B", "C", "D"] as const;
export type Color = (typeof COLORS)[number];
export type Totals = Record<Color, number>;

export type Expr =
  | { t: "num"; v: number }
  | { t: "var"; v: Color }
  | { t: "add"; args: Expr[] }
  | { t: "mul"; args: Expr[] }
  | { t: "div"; top: Expr; bottom: Expr }
  | { t: "pow"; base: Expr; exp: Expr };

export const n = (v: number): Expr => ({ t: "num", v });
export const variable = (v: Color): Expr => ({ t: "var", v });

/** A term as a count of something, or a factor as a power of something, so alike ones can be merged. */
function split(t: "add" | "mul", e: Expr): [Expr, number] {
  if (t === "mul") return e.t === "pow" && e.exp.t === "num" ? [e.base, e.exp.v] : [e, 1];
  return e.t === "mul" && e.args[0].t === "num" ? [product(...e.args.slice(1)), e.args[0].v] : [e, 1];
}

/** Flattens nested sums and products and merges what's alike: A + 2B + A is 2A + 2B, A × A is A². */
function combine(t: "add" | "mul", parts: Expr[]): Expr {
  const flat = parts.flatMap((p) => (p.t === t ? p.args : [p]));
  const identity = t === "add" ? 0 : 1;
  const constant = flat.reduce((total, p) => (p.t !== "num" ? total : t === "add" ? total + p.v : total * p.v), identity);
  const alike = new Map<string, [Expr, number]>();
  for (const part of flat.filter((p) => p.t !== "num")) {
    const [thing, count] = split(t, part);
    const key = JSON.stringify(thing);
    alike.set(key, [thing, (alike.get(key)?.[1] ?? 0) + count]);
  }
  const rest = [...alike.values()].map(([thing, count]) => (count === 1 ? thing : t === "add" ? product(n(count), thing) : power(thing, n(count))));
  const args = constant === identity ? rest : t === "add" ? [...rest, n(constant)] : [n(constant), ...rest];
  return args.length === 0 ? n(constant) : args.length === 1 ? args[0] : { t, args };
}
export const sum = (...parts: Expr[]) => combine("add", parts);
export const product = (...parts: Expr[]) => combine("mul", parts);
export const over = (top: Expr, bottom: Expr): Expr => ({ t: "div", top, bottom });

/** (x²)² reads better as x⁴, and is equal for whole-number powers. */
export function power(base: Expr, exp: Expr): Expr {
  if (base.t === "pow" && base.exp.t === "num" && exp.t === "num") return { t: "pow", base: base.base, exp: n(base.exp.v * exp.v) };
  return { t: "pow", base, exp };
}

/** Swaps every `color` in `expr` for `into`, once: a `color` inside `into` is left alone. */
export function substitute(expr: Expr, color: Color, into: Expr): Expr {
  const go = (e: Expr): Expr => {
    switch (e.t) {
      case "num": return e;
      case "var": return e.v === color ? into : e;
      case "add": return sum(...e.args.map(go));
      case "mul": return product(...e.args.map(go));
      case "div": return over(go(e.top), go(e.bottom));
      case "pow": return power(go(e.base), go(e.exp));
    }
  };
  return go(expr);
}

export type RuleKind = "bonus" | "double" | "share" | "times" | "ratio" | "square" | "power";
/** `with` is the second color, for the rules that use one. Levels start at 1 and never run out. */
export type Rule = { kind: RuleKind; color: Color; with?: Color; level?: number };
export const levelOf = (rule: Rule) => rule.level ?? 1;

type RuleInfo = { name: string; cost: number; fromRound: number; pair: boolean; build: (x: Expr, y: Expr, level: number) => Expr };
/**
 * Harder math turns up in the shop later in a run, so difficulty climbs as the player does. Each
 * move scores alone and often matches one color, so the second color always comes with a "+ 1":
 * a missing one leaves the first as it was instead of wiping it out.
 */
export const RULES: Record<RuleKind, RuleInfo> = {
  bonus: { name: "Head start", cost: 3, fromRound: 1, pair: false, build: (x, _, level) => sum(x, n(5 * level)) },
  double: { name: "Double", cost: 4, fromRound: 1, pair: false, build: (x, _, level) => product(n(level + 1), x) },
  share: { name: "Team up", cost: 4, fromRound: 1, pair: true, build: (x, y, level) => sum(x, product(n(level), y)) },
  times: { name: "Multiply", cost: 7, fromRound: 3, pair: true, build: (x, y, level) => product(x, sum(product(n(level), y), n(1))) },
  ratio: { name: "Balancing act", cost: 7, fromRound: 5, pair: true, build: (x, y, level) => over(product(n(10 * level), x), sum(y, n(1))) },
  square: { name: "Square", cost: 10, fromRound: 6, pair: false, build: (x, _, level) => product(n(level), power(x, n(2))) },
  power: { name: "Power up", cost: 14, fromRound: 8, pair: false, build: (x, _, level) => power(x, n(level + 2)) },
};
export const RULE_KINDS = Object.keys(RULES) as RuleKind[];

export const ruleResult = (rule: Rule): Expr => RULES[rule.kind].build(variable(rule.color), variable(rule.with ?? rule.color), levelOf(rule));

export const BASE_FORMULA = sum(...COLORS.map(variable));
export const buildFormula = (rules: readonly Rule[], base: Expr = BASE_FORMULA): Expr =>
  rules.reduce((expr, rule) => substitute(expr, rule.color, ruleResult(rule)), base);

export type Evaluated = { ok: true; value: Num } | { ok: false; problem: PowProblem };

export function evaluate(expr: Expr, totals: Totals): Evaluated {
  const go = (e: Expr): Num | PowProblem => {
    if (e.t === "num") return e.v;
    if (e.t === "var") return totals[e.v];
    if (e.t === "add" || e.t === "mul") {
      let total: Num = e.t === "add" ? 0 : 1;
      for (const arg of e.args) {
        const value = go(arg);
        if (typeof value === "string") return value;
        total = e.t === "add" ? add(total, value) : mul(total, value);
      }
      return total;
    }
    const [first, second] = e.t === "div" ? [e.top, e.bottom] : [e.base, e.exp];
    const left = go(first);
    if (typeof left === "string") return left;
    const right = go(second);
    if (typeof right === "string") return right;
    return e.t === "div" ? (div(left, right) ?? "divide-by-zero") : pow(left, right);
  };
  const value = go(expr);
  return typeof value === "string" ? { ok: false, problem: value } : { ok: true, value };
}

/** A formula with no answer "fizzles": it scores 0 until the totals change. */
export const scoreOf = (result: Evaluated): Num => (result.ok ? result.value : 0);

/** How tightly an expression holds together, for deciding on parentheses. */
export const tightness = (e: Expr) => ({ add: 1, mul: 2, div: 2, pow: 3, num: 4, var: 4 })[e.t];

/** Plain text, for screen readers and history. */
export function toText(e: Expr, totals?: Totals): string {
  const wrap = (part: Expr, least: number) => {
    const text = toText(part, totals);
    const negative = totals && part.t === "var" && totals[part.v] < 0;
    return tightness(part) < least || negative ? `(${text})` : text;
  };
  switch (e.t) {
    case "num": return format(e.v);
    case "var": return totals ? format(totals[e.v]) : e.v;
    case "add": return e.args.map((a) => wrap(a, 1)).join(" + ");
    case "mul": return e.args.map((a) => wrap(a, 2)).join(" × ");
    case "div": return `${wrap(e.top, 3)} ÷ ${wrap(e.bottom, 3)}`;
    case "pow": return `${wrap(e.base, 4)}^${wrap(e.exp, 4)}`;
  }
}
