/**
 * Works out a filled-in formula one step at a time, so the screen can act out each one. Order is
 * the usual PEMDAS (deepest group first, then powers, then × and ÷, then +), except that a number
 * sitting right in front of a group multiplies into it: 4(12 + 5) becomes 48 + 20.
 */
import type { Color, Expr, Totals } from "./formula";
import { add, compare, div, mul, pow, type Num, type PowProblem } from "./num";

/** Ids are steady from step to step, so whatever survives a step can glide to its new place. */
export type Node =
  | { id: string; t: "num"; value: Num; color?: Color }
  | { id: string; t: "add"; args: Node[] }
  | { id: string; t: "mul"; args: Node[] }
  | { id: string; t: "div"; top: Node; bottom: Node }
  | { id: string; t: "pow"; base: Node; exp: Node };
type NumNode = Node & { t: "num" };

export type OpKind = "add" | "mul" | "div" | "pow" | "melt" | "vanish";
/**
 * `parts` come together into `into`. For a melt, the first part is the number out front, the rest
 * are the terms it melts into, and `into` lists the new terms in the same order. A vanish has no
 * `into`: its parts add nothing, so they just go.
 */
export type Op = { kind: OpKind; parts: string[]; into: string[]; problem?: PowProblem };
/** What's on screen, and what happens to it next. The last beat has no ops: just the answer. */
export type Beat = { tree: Node; ops: Op[] };

/** Formulas with more steps than this do all the steps of one kind at once. */
const ONE_AT_A_TIME = 9;

/** The formula with the totals in place of the letters. The same formula always gets the same ids. */
export function fillIn(expr: Expr, totals: Totals): Node {
  let next = 0;
  const go = (e: Expr): Node => {
    const id = `n${next++}`;
    switch (e.t) {
      case "num": return { id, t: "num", value: e.v };
      case "var": return { id, t: "num", value: totals[e.v], color: e.v };
      case "add": return { id, t: "add", args: e.args.map(go) };
      case "mul": return { id, t: "mul", args: e.args.map(go) };
      case "div": return { id, t: "div", top: go(e.top), bottom: go(e.bottom) };
      case "pow": return { id, t: "pow", base: go(e.base), exp: go(e.exp) };
    }
  };
  return go(expr);
}

const isNum = (n: Node): n is NumNode => n.t === "num";
const kids = (n: Node): Node[] => n.t === "num" ? [] : n.t === "div" ? [n.top, n.bottom] : n.t === "pow" ? [n.base, n.exp] : n.args;
/** Whether `child` is a group of its own: in parentheses, up in an exponent, or half a fraction. */
const isGroup = (parent: Node, child: Node) => parent.t === "div" || parent.t === "pow" || (parent.t === "mul" && child.t === "add");

type Found = { node: Node; kind: OpKind; at: number; depth: number; rank: number };
const RANK: Record<OpKind, number> = { pow: 1, mul: 2, div: 2, melt: 2, add: 3, vanish: 0 };

/** Plainly nothing, like 0, 2 × 0 or 0², without hiding a part that has no answer. */
function isNothing(n: Node): boolean {
  switch (n.t) {
    case "num": return n.value === 0;
    case "add": return n.args.every(isNothing);
    case "mul": return n.args.some(isNothing) && n.args.every((arg) => isNum(arg) || isNothing(arg));
    case "div": return isNothing(n.top) && isNum(n.bottom) && n.bottom.value !== 0;
    case "pow": return isNothing(n.base) && isNum(n.exp) && compare(n.exp.value, 0) > 0;
  }
}
const idsIn = (n: Node): string[] => [n.id, ...kids(n).flatMap(idsIn)];

/** Takes the nothings out of every sum, noting what went in `gone`. */
function dropNothings(n: Node, gone: string[]): Node {
  switch (n.t) {
    case "num": return n;
    case "div": return { ...n, top: dropNothings(n.top, gone), bottom: dropNothings(n.bottom, gone) };
    case "pow": return { ...n, base: dropNothings(n.base, gone), exp: dropNothings(n.exp, gone) };
    case "mul": return tidy({ ...n, args: n.args.map((arg) => dropNothings(arg, gone)) });
    case "add": {
      // A sum of nothing but nothings still needs a 0 left to show for it.
      const some = n.args.filter((arg) => !isNothing(arg));
      const kept = some.length ? some : [n.args.find(isNum) ?? n.args[0]];
      n.args.filter((arg) => !kept.includes(arg)).forEach((arg) => gone.push(...idsIn(arg)));
      return tidy({ ...n, args: kept.map((arg) => dropNothings(arg, gone)) });
    }
  }
}

/** A sum or product left with one part is just that part, and a sum inside a sum loses its parentheses. */
function tidy(n: Node): Node {
  if (n.t !== "add" && n.t !== "mul") return n;
  const args = n.args.flatMap((arg) => (arg.t === n.t ? arg.args : [arg]));
  return args.length === 1 ? args[0] : { ...n, args };
}

/** Every step that could be taken now, left to right. */
function findSteps(node: Node, depth = 0): Found[] {
  const found = kids(node).flatMap((kid) => findSteps(kid, depth + (isGroup(node, kid) ? 1 : 0)));
  const here = (kind: OpKind, at = 0, deeper = 0) => found.push({ node, kind, at, depth: depth + deeper, rank: RANK[kind] });
  if (node.t === "add" || node.t === "mul") {
    const { args } = node;
    const pair = args.findIndex((arg, i) => isNum(arg) && i + 1 < args.length && isNum(args[i + 1]));
    if (pair >= 0) here(node.t, pair);
    if (node.t === "mul") {
      const melt = args.findIndex((arg, i) => { const group = args[i + 1]; return isNum(arg) && group?.t === "add" && group.args.every(isNum); });
      if (melt >= 0) here("melt", melt, 1);
    }
  } else if (node.t !== "num" && kids(node).every(isNum)) here(node.t);
  return found;
}

function solveWith(start: Node, together: boolean): Beat[] {
  let made = 0;
  const num = (value: Num): NumNode => ({ id: `s${made++}`, t: "num", value });

  const beats: Beat[] = [];
  let tree = start;
  for (;;) {
    const gone: string[] = [];
    const lighter = dropNothings(tree, gone);
    if (gone.length) {
      beats.push({ tree, ops: [{ kind: "vanish", parts: gone, into: [] }] });
      tree = lighter;
    }
    const found = findSteps(tree);
    if (!found.length) return [...beats, { tree, ops: [] }];
    const first = found.reduce((a, b) => (b.depth > a.depth || (b.depth === a.depth && b.rank < a.rank) ? b : a));
    const chosen = together ? found.filter((f) => f.depth === first.depth && f.rank === first.rank) : [first];
    const ops: Op[] = [];
    const changes = new Map<string, Node>();

    for (const { node, kind, at } of chosen) {
      if (node.t === "num") continue;
      if (node.t === "div" || node.t === "pow") {
        const [a, b] = kids(node) as NumNode[];
        const value = node.t === "div" ? (div(a.value, b.value) ?? "divide-by-zero") : pow(a.value, b.value);
        if (typeof value === "string") { ops.push({ kind, parts: [a.id, b.id], into: [], problem: value }); continue; }
        const result = num(value);
        ops.push({ kind, parts: [a.id, b.id], into: [result.id] });
        changes.set(node.id, result);
      } else if (kind === "melt") {
        const front = node.args[at] as NumNode;
        const group = node.args[at + 1] as Node & { t: "add" };
        const terms = (group.args as NumNode[]).map((term) => num(mul(front.value, term.value)));
        ops.push({ kind, parts: [front.id, ...group.args.map((a) => a.id)], into: terms.map((t) => t.id) });
        changes.set(node.id, { ...node, args: [...node.args.slice(0, at), { ...group, args: terms }, ...node.args.slice(at + 2)] });
      } else {
        let end = at + 2;
        while (together && end < node.args.length && isNum(node.args[end])) end++;
        const parts = node.args.slice(at, end) as NumNode[];
        const result = num(parts.slice(1).reduce((total, p) => (node.t === "add" ? add : mul)(total, p.value), parts[0].value));
        ops.push({ kind, parts: parts.map((p) => p.id), into: [result.id] });
        changes.set(node.id, { ...node, args: [...node.args.slice(0, at), result, ...node.args.slice(end)] });
      }
    }
    beats.push({ tree, ops });
    // No answer from here on: the whole formula fizzles.
    if (ops.some((op) => op.problem)) return beats;

    const rebuild = (n: Node): Node => {
      const now = changes.get(n.id) ?? n;
      if (now !== n) return tidy(now);
      switch (n.t) {
        case "num": return n;
        case "div": return { ...n, top: rebuild(n.top), bottom: rebuild(n.bottom) };
        case "pow": return { ...n, base: rebuild(n.base), exp: rebuild(n.exp) };
        default: return tidy({ ...n, args: n.args.map(rebuild) });
      }
    };
    tree = rebuild(tree);
  }
}

export function solve(expr: Expr, totals: Totals): Beat[] {
  const start = fillIn(expr, totals);
  const steps = solveWith(start, false);
  return steps.length - 1 > ONE_AT_A_TIME ? solveWith(start, true) : steps;
}
