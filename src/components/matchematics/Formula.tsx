import type { ReactNode } from "react";
import { toText, tightness, type Color, type Expr, type Totals } from "@/lib/matchematics/formula";
import { format } from "@/lib/matchematics/num";

/** Said aloud and shown as text; the letter and the shape mean color is never the only clue. */
export const COLOR_NAMES: Record<Color, string> = { A: "Red", B: "Blue", C: "Green", D: "Yellow" };

export function Letter({ color, children }: { color: Color; children?: ReactNode }) {
  return <span className={`mm-letter mm-${color}`}>{children ?? color}</span>;
}

function Part({ expr, totals, least = 0 }: { expr: Expr; totals?: Totals; least?: number }) {
  const inside = (() => {
    switch (expr.t) {
      case "num": return format(expr.v);
      case "var": return <Letter color={expr.v}>{totals ? format(totals[expr.v]) : expr.v}</Letter>;
      case "add": return expr.args.map((arg, i) => <span key={i}>{i > 0 && " + "}<Part expr={arg} totals={totals} least={1} /></span>);
      case "mul": return expr.args.map((arg, i) => {
        // 2A reads fine with letters, but 2 and 20 need the × between them.
        const tight = !totals && i === 1 && expr.args[0].t === "num";
        return <span key={i}>{i > 0 && !tight && " × "}<Part expr={arg} totals={totals} least={2} /></span>;
      });
      case "div": return <span className="mm-fraction"><span><Part expr={expr.top} totals={totals} /></span><span><Part expr={expr.bottom} totals={totals} /></span></span>;
      case "pow": return <><Part expr={expr.base} totals={totals} least={4} /><sup><Part expr={expr.exp} totals={totals} /></sup></>;
    }
  })();
  const negative = totals && expr.t === "var" && totals[expr.v] < 0 && least > 1;
  return tightness(expr) < least || negative ? <>({inside})</> : <>{inside}</>;
}

/** The formula in letters, or with the current totals filled in. */
export function Formula({ expr, totals, className = "" }: { expr: Expr; totals?: Totals; className?: string }) {
  return (
    <span className={`mm-formula ${className}`}>
      <span aria-hidden="true"><Part expr={expr} totals={totals} /></span>
      <span className="activity-sr-only">{toText(expr, totals)}</span>
    </span>
  );
}
