import { describe, expect, it } from "vitest";
import { BASE_FORMULA, buildFormula, COLORS, evaluate, over, power, product, RULE_KINDS, RULES, sum, n, variable, type Rule, type Totals } from "./formula";
import { add, compare, div, format, logOf, mul, pow, type Num } from "./num";
import { Rng } from "../activity/rng";
import { solve, type Node } from "./solve";

const [A, B, C, D] = COLORS.map(variable);
const T: Totals = { A: 3, B: 12, C: 5, D: 2 };
const show = (node: Node): string => {
  const group = (x: Node) => (x.t === "num" ? show(x) : `(${show(x)})`);
  switch (node.t) {
    case "num": return format(node.value);
    case "add": return node.args.map(show).join(" + ");
    case "mul": return node.args.map((a) => (a.t === "add" ? group(a) : show(a))).join(" × ");
    case "div": return `${group(node.top)} ÷ ${group(node.bottom)}`;
    case "pow": return `${group(node.base)}^${group(node.exp)}`;
  }
};
const steps = (...args: Parameters<typeof solve>) => solve(...args).map((b) => show(b.tree));
const valueOf = (node: Node): Num => {
  switch (node.t) {
    case "num": return node.value;
    case "add": return node.args.map(valueOf).reduce(add);
    case "mul": return node.args.map(valueOf).reduce(mul);
    case "div": return div(valueOf(node.top), valueOf(node.bottom))!;
    case "pow": return pow(valueOf(node.base), valueOf(node.exp)) as Num;
  }
};

describe("solving step by step", () => {
  it("adds left to right", () => {
    expect(steps(BASE_FORMULA, T)).toEqual(["3 + 12 + 5 + 2", "15 + 5 + 2", "20 + 2", "22"]);
  });

  it("does powers, then times and divide, then plus", () => {
    expect(steps(sum(A, product(B, power(C, n(2)))), T)).toEqual(["3 + 12 × 5^2", "3 + 12 × 25", "3 + 300", "303"]);
    expect(steps(sum(A, over(B, D)), T)).toEqual(["3 + 12 ÷ 2", "3 + 6", "9"]);
  });

  it("melts a number into the group behind it, then drops the parentheses", () => {
    const beats = solve(sum(A, product(n(4), sum(B, C))), T);
    expect(beats.map((b) => show(b.tree))).toEqual(["3 + 4 × (12 + 5)", "3 + 48 + 20", "51 + 20", "71"]);
    expect(beats[0].ops).toMatchObject([{ kind: "melt" }]);
    expect(beats[0].ops[0].parts).toHaveLength(3);
    expect(beats[0].ops[0].into).toHaveLength(2);
  });

  it("solves a group before a number that comes after it", () => {
    expect(steps(product(sum(B, C), D), T)).toEqual(["(12 + 5) × 2", "17 × 2", "34"]);
    expect(steps(power(D, sum(A, D)), T)).toEqual(["2^(3 + 2)", "2^5", "32"]);
  });

  it("drops zeros together instead of adding them one by one", () => {
    expect(steps(BASE_FORMULA, { A: 0, B: 12, C: 0, D: 0 })).toEqual(["0 + 12 + 0 + 0", "12"]);
    expect(solve(BASE_FORMULA, { A: 0, B: 12, C: 0, D: 0 })[0].ops).toMatchObject([{ kind: "vanish", into: [] }]);
    // Whole terms that come to nothing go too, and a lone survivor loses its parentheses.
    expect(steps(sum(A, product(n(2), B), power(C, n(2)), product(n(4), sum(C, D))), { A: 3, B: 0, C: 0, D: 5 }))
      .toEqual(["3 + 2 × 0 + 0^2 + 4 × (0 + 5)", "3 + 4 × 5", "3 + 20", "23"]);
    expect(steps(BASE_FORMULA, { A: 0, B: 0, C: 0, D: 0 })).toEqual(["0 + 0 + 0 + 0", "0"]);
    // Numbers that cancel out still get to show it.
    expect(steps(sum(A, B, C), { A: 5, B: -5, C: 4, D: 0 })).toEqual(["5 + −5 + 4", "0 + 4", "4"]);
  });

  it("stops where there's no answer", () => {
    const beats = solve(sum(A, over(B, C)), { ...T, C: 0 });
    expect(beats.at(-1)!.ops).toMatchObject([{ kind: "div", problem: "divide-by-zero" }]);
  });

  it("agrees with the score at every step, for all sorts of builds", () => {
    const rng = new Rng(7);
    for (let i = 0; i < 1500; i++) {
      const rules: Rule[] = Array.from({ length: 1 + rng.int(8) }, () => {
        const kind = rng.pick(RULE_KINDS);
        const color = rng.pick(COLORS);
        return RULES[kind].pair ? { kind, color, with: rng.pick(COLORS.filter((c) => c !== color)), level: 1 + rng.int(4) } : { kind, color, level: 1 + rng.int(4) };
      }).filter((rule, i, all) => all.findIndex((r) => r.kind === rule.kind && r.color === rule.color && r.with === rule.with) === i);
      const totals = { A: rng.int(40) - 5, B: rng.int(40) - 5, C: rng.int(40), D: rng.int(40) };
      const expr = buildFormula(rules);
      const real = evaluate(expr, totals);
      const beats = solve(expr, totals);
      const last = beats.at(-1)!;
      expect(last.ops.some((op) => op.problem)).toBe(!real.ok);
      expect(beats.length).toBeLessThan(26);
      if (!real.ok) continue;
      expect(last.tree.t).toBe("num");
      for (const beat of beats) {
        const got = valueOf(beat.tree);
        if (compare(real.value, 0) === 0 || compare(got, 0) === 0) continue;
        expect(Math.abs(logOf(got) - logOf(real.value)) / Math.max(1, Math.abs(logOf(real.value)))).toBeLessThan(1e-6);
      }
    }
  });
});
