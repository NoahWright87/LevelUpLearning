import { describe, expect, it } from "vitest";
import { buildFormula, evaluate, RULE_KINDS, RULES, toText, variable, type Expr, type Rule, type Totals } from "./formula";
import { add, compare, div, format, fromLog, logOf, mul, pow, reaches } from "./num";

const totals = (t: Partial<Totals>): Totals => ({ A: 0, B: 0, C: 0, D: 0, ...t });
const C = variable("C");
const cube: Rule = { kind: "power", color: "A" };
const times: Rule = { kind: "times", color: "A", with: "B" };
const share: Rule = { kind: "share", color: "A", with: "B" };
const double: Rule = { kind: "double", color: "A" };

describe("substitution", () => {
  it("applies rules in order, as in the design notes", () => {
    expect(toText(buildFormula([cube, share, double], variable("A")))).toBe("(2 × A + B)^3");
    expect(toText(buildFormula([cube, double, share], variable("A")))).toBe("(2 × (A + B))^3");
  });

  it("replaces a variable once, not inside its own replacement", () => {
    expect(toText(buildFormula([share], variable("A")))).toBe("A + B");
    expect(evaluate(buildFormula([share, share], variable("A")), totals({ A: 5, B: 3 }))).toEqual({ ok: true, value: 11 });
  });

  it("starts from a plain sum and keeps precedence", () => {
    expect(toText(buildFormula([]))).toBe("A + B + C + D");
    const squared = buildFormula([{ kind: "square", color: "A" }, share], variable("A"));
    expect(evaluate(squared, totals({ A: 2, B: 3 }))).toEqual({ ok: true, value: 25 });
    expect(toText(squared, totals({ A: -2, B: 3 }))).toBe("((−2) + 3)^2");
  });

  it("merges like terms and factors", () => {
    const f = buildFormula([share, share, { kind: "share", color: "B", with: "A" }]);
    expect(toText(f)).toBe("A + 3 × (B + A) + C + D");
    expect(toText(buildFormula([times, times], variable("A")))).toBe("A × (B + 1)^2");
  });

  it("never changes a value by tidying", () => {
    // Against the same rules applied to plain numbers, innermost (last) rule first.
    const all: Rule[] = [share, double, { kind: "times", color: "B", with: "A" }, { kind: "square", color: "A" }, { kind: "share", color: "B", with: "C" }, { kind: "bonus", color: "C" }];
    for (const a of all) for (const b of all) for (const c of all) {
      const rules = [a, b, c];
      const plain = { A: 3, B: 5, C: 2, D: 7 };
      for (const r of [...rules].reverse()) {
        const x = plain[r.color];
        const y = r.with ? plain[r.with] : 0;
        plain[r.color] = r.kind === "share" ? x + y : r.kind === "double" ? 2 * x : r.kind === "times" ? x * (y + 1) : r.kind === "square" ? x * x : x + 5;
      }
      expect(evaluate(buildFormula(rules), { A: 3, B: 5, C: 2, D: 7 })).toEqual({ ok: true, value: plain.A + plain.B + plain.C + plain.D });
    }
  });

  it("tidies constants without changing the value", () => {
    const f = buildFormula([double, { kind: "double", color: "A", level: 2 }], variable("A"));
    expect(toText(f)).toBe("6 × A");
    const g = buildFormula([{ kind: "square", color: "A" }, { kind: "square", color: "A" }], variable("A"));
    expect(toText(g)).toBe("A^4");
  });
});

describe("evaluating", () => {
  it("handles negatives", () => {
    expect(evaluate(buildFormula([]), totals({ A: 10, B: -14 }))).toEqual({ ok: true, value: -4 });
    expect(evaluate(buildFormula([cube], variable("A")), totals({ A: -2 }))).toEqual({ ok: true, value: -8 });
  });

  it("says why a formula has no answer", () => {
    const ratio = buildFormula([{ kind: "ratio", color: "A", with: "B" }], variable("A"));
    expect(evaluate(ratio, totals({ A: 6 }))).toEqual({ ok: true, value: 60 });
    expect(evaluate(ratio, totals({ A: 6, B: 4 }))).toEqual({ ok: true, value: 12 });
    expect(evaluate(ratio, totals({ A: 6, B: -1 }))).toEqual({ ok: false, problem: "divide-by-zero" });
    const tower: Expr = { t: "pow", base: C, exp: variable("A") };
    expect(evaluate(tower, totals({}))).toEqual({ ok: false, problem: "zero-to-zero" });
    expect(evaluate(tower, totals({ A: 2 }))).toEqual({ ok: true, value: 0 });
    const result = evaluate(tower, totals({ C: 100, A: 1000 }));
    expect(result.ok && format(result.value)).toBe("1e2,000");
  });

  it("never lets an upgrade spoil a move that matched only its color", () => {
    for (const kind of RULE_KINDS) for (const level of [1, 2, 5]) {
      const rule: Rule = RULES[kind].pair ? { kind, color: "A", with: "B", level } : { kind, color: "A", level };
      const value = (r: Rule[]) => { const e = evaluate(buildFormula(r), totals({ A: 9 })); return e.ok ? (e.value as number) : NaN; };
      expect(value([rule]), kind).toBeGreaterThanOrEqual(value([]));
      const both = (r: Rule) => { const e = evaluate(buildFormula([r]), totals({ A: 9, B: 7 })); return e.ok ? (e.value as number) : NaN; };
      expect(both({ ...rule, level: level + 1 }), `${kind} leveled up`).toBeGreaterThan(both(rule));
    }
  });
});

describe("big numbers", () => {
  const huge = fromLog(1, 500);
  it("does arithmetic", () => {
    expect(logOf(mul(huge, 1000))).toBeCloseTo(503);
    expect(div(mul(huge, 50), huge)).toBeCloseTo(50);
    expect(logOf(add(huge, huge))).toBeCloseTo(500.30103);
    expect(add(huge, mul(huge, -1))).toBe(0);
    expect(add(huge, 5)).toEqual(huge);
    expect(div(5, 0)).toBeNull();
    expect(logOf(pow(10, -400) as never)).toBeCloseTo(-400);
    expect(pow(-2, 0.5)).toBe("no-real-answer");
    expect(pow(1, huge)).toBe(1);
  });

  it("never becomes Infinity or NaN", () => {
    const top = pow(huge, huge) as never;
    expect(Number.isFinite(logOf(pow(top, top) as never))).toBe(true);
    expect(format(pow(top, top) as never)).toBe("too big to write");
  });

  it("compares and reaches", () => {
    expect(compare(huge, 1e300)).toBeGreaterThan(0);
    expect(compare(mul(huge, -1), -5)).toBeLessThan(0);
    expect(reaches(59.9999999999, 60)).toBe(true);
    expect(reaches(59.9, 60)).toBe(false);
  });

  it("formats without rounding up", () => {
    expect([0, 1234, 2.5, -7, 999999, 1e6, 9.999e6, 1e29].map(format)).toEqual(["0", "1,234", "2.5", "−7", "999,999", "1e6", "9.99e6", "1e29"]);
    expect(format(59.999)).toBe("59.99");
  });
});
