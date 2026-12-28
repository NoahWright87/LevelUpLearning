"use client";

import { createContext, useContext, useLayoutEffect, useRef, type ReactNode } from "react";
import { compare, format, mul } from "@/lib/matchematics/num";
import type { Node } from "@/lib/matchematics/solve";

const SMALLEST = 9;
const LARGEST = 34;
const WRAP_BELOW = 15;

const Letters = createContext(false);
const isNegative = (node: Node) => node.t === "num" && compare(node.value, 0) < 0;
/** Adding a negative reads as taking away, once it's a plain number and not a letter's total. */
const isTakenAway = (node: Node, i: number) => i > 0 && isNegative(node) && node.t === "num" && !node.color;

function Show({ node, subtract = false, alone = false }: { node: Node; subtract?: boolean; alone?: boolean }) {
  const letters = useContext(Letters);
  const group = (inner: Node) => <span className="mm-group">(<Show node={inner} />)</span>;
  switch (node.t) {
    case "num": {
      // Emptied back out: the letter, with a small note of what it's holding.
      if (letters && node.color) return <span key={node.id} data-node={node.id} data-color={node.color} className={`mm-num mm-letter mm-holder mm-${node.color}`}>{node.color}<small>{format(node.value)}</small></span>;
      const negative = isNegative(node) && !alone;
      return <span key={node.id} data-node={node.id} data-color={node.color} className={`mm-num${node.color ? ` mm-letter mm-${node.color}` : ""}`}>{negative && !subtract ? `(${format(node.value)})` : format(subtract && negative ? mul(node.value, -1) : node.value)}</span>;
    }
    case "add": return node.args.map((arg, i) => <span key={arg.id}>{i > 0 && <span className="mm-op" data-op={arg.id}>{isTakenAway(arg, i) ? " − " : " + "}</span>}<Show node={arg} subtract={isTakenAway(arg, i)} /></span>);
    case "mul": return node.args.map((arg, i) => {
      // A number right in front of a group reads as 4(12 + 5), ready to melt in.
      const touching = arg.t === "add" && node.args[i - 1]?.t === "num";
      return <span key={arg.id}>{i > 0 && !touching && <span className="mm-op" data-op={arg.id}> × </span>}{arg.t === "add" ? group(arg) : <Show node={arg} />}</span>;
    });
    case "div": return <span className="mm-fraction"><span><Show node={node.top} /></span><span><Show node={node.bottom} /></span></span>;
    case "pow": return <span className={node.base.t === "num" ? "mm-power" : undefined}>{node.base.t === "num" ? <Show node={node.base} /> : group(node.base)}<sup><Show node={node.exp} /></sup></span>;
  }
}

/** Its contents on one line, as big as fits; wrapped only if that would make them tiny. */
function FitLine({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const fit = () => {
      const [outer, inner] = [box.current, line.current];
      if (!outer || !inner) return;
      const biggest = (wrap: "normal" | "nowrap") => {
        inner.style.whiteSpace = wrap;
        let [low, high] = [SMALLEST, LARGEST];
        while (low < high) {
          const size = Math.ceil((low + high) / 2);
          inner.style.fontSize = `${size}px`;
          if (inner.offsetHeight <= outer.clientHeight && inner.offsetWidth <= outer.clientWidth) low = size;
          else high = size - 1;
        }
        inner.style.fontSize = `${low}px`;
        return low;
      };
      if (biggest("nowrap") < WRAP_BELOW) biggest("normal");
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, [children]);

  return <div ref={box} className="mm-fit"><span ref={line} className="mm-fit__line">{children}</span></div>;
}

/** The formula, in letters or filled in. `fx.ts` finds the numbers in here by `data-node`. */
export default function Stage({ tree, letters }: { tree: Node; letters: boolean }) {
  return <div className="mm-stage" data-stage aria-hidden="true"><Letters.Provider value={letters}><FitLine><Show node={tree} alone /></FitLine></Letters.Provider></div>;
}
