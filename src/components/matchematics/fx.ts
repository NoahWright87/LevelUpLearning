/**
 * The show: marbles flying into the formula, then its numbers crashing, smushing and melting into
 * the score. Everything here is decoration over what React has already drawn, so it can be cut
 * short at any point. With reduced motion, numbers just change in place.
 */
import type { Op } from "@/lib/matchematics/solve";

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const middle = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
const find = (root: HTMLElement, id: string) => root.querySelector<HTMLElement>(`[data-node="${id}"]`);

/** Things in flight live here, above the page, where nothing clips them. */
function layer(): HTMLElement {
  let el = document.querySelector<HTMLElement>(".mm-fx");
  if (!el) {
    el = document.createElement("div");
    el.className = "mm-fx";
    el.setAttribute("aria-hidden", "true");
    document.body.append(el);
    // Space kept for a scrollbar can push the layer in from the window's edge.
    el.style.left = `${-el.getBoundingClientRect().left}px`;
  }
  return el;
}
export const clearFx = () => document.querySelector(".mm-fx")?.remove();

function fly(el: HTMLElement, frames: Keyframe[], timing: KeyframeAnimationOptions) {
  layer().append(el);
  const animation = el.animate(frames, { fill: "both", ...timing });
  animation.onfinish = () => el.remove();
}

function sparks(at: { x: number; y: number }, count: number, reach: number, color: string) {
  if (calm()) return;
  for (let i = 0; i < count; i++) {
    const el = document.createElement("i");
    el.className = "mm-spark";
    el.style.background = i % 3 ? color : "var(--warning)";
    const angle = Math.random() * Math.PI * 2;
    const far = reach * (0.4 + Math.random() * 0.6);
    const [dx, dy] = [Math.cos(angle) * far, Math.sin(angle) * far];
    fly(el, [
      { transform: `translate(${at.x}px, ${at.y}px) scale(1)`, opacity: 1 },
      { transform: `translate(${at.x + dx}px, ${at.y + dy}px) scale(.9)`, opacity: 1, offset: 0.6 },
      { transform: `translate(${at.x + dx * 1.15}px, ${at.y + dy * 1.15 + 24}px) scale(0)`, opacity: 0 },
    ], { duration: 420 + Math.random() * 260, easing: "cubic-bezier(.1, .7, .4, 1)" });
  }
}

function ring(at: { x: number; y: number }, size: number, color: string) {
  if (calm()) return;
  const el = document.createElement("i");
  el.className = "mm-ring";
  el.style.borderColor = color;
  fly(el, [
    { transform: `translate(${at.x}px, ${at.y}px) scale(.15)`, opacity: 0.9 },
    { transform: `translate(${at.x}px, ${at.y}px) scale(${size / 40})`, opacity: 0 },
  ], { duration: 420, easing: "ease-out" });
}

export function shake(root: HTMLElement, force: number) {
  if (calm()) return;
  const jolt = (x: number, y: number, r: number) => ({ transform: `translate(${x * force}px, ${y * force}px) rotate(${r * force * 0.08}deg)` });
  root.animate([jolt(0, 0, 0), jolt(-1, 0.7, -1), jolt(0.9, -0.8, 1), jolt(-0.6, -0.4, -0.6), jolt(0.4, 0.5, 0.4), jolt(0, 0, 0)], { duration: 260 + force * 14 });
}

/** Sends each matched marble up to its letter's place in the formula. */
export function flyMarbles(root: HTMLElement, cells: number[], ms: number) {
  if (calm()) return;
  const uses = new Map<string, number>();
  cells.forEach((cell, i) => {
    const marble = root.querySelector<HTMLElement>(`[data-cell="${cell}"] .mm-marble`);
    if (!marble) return;
    const color = marble.dataset.marble!;
    const slots = [...root.querySelectorAll<HTMLElement>(`[data-stage] [data-color="${color}"]`)];
    if (!slots.length) return;
    // A letter can be in the formula more than once, so share the marbles around.
    const turn = uses.get(color) ?? 0;
    uses.set(color, turn + 1);
    const slot = slots[turn % slots.length];
    const from = marble.getBoundingClientRect();
    const to = middle(slot.getBoundingClientRect());
    const start = middle(from);
    const el = document.createElement("div");
    el.className = "mm-flyer";
    el.style.width = `${from.width}px`;
    el.style.height = `${from.height}px`;
    el.append(marble.cloneNode(true));
    const at = (x: number, y: number, scale: number, turnBy = 0) => `translate(${x - from.width / 2}px, ${y - from.height / 2}px) scale(${scale}) rotate(${turnBy}deg)`;
    const bend = (start.x < to.x ? -1 : 1) * (20 + 14 * (i % 3));
    fly(el, [
      { transform: at(start.x, start.y, 1), easing: "ease-out" },
      { transform: at(start.x + bend * 0.3, start.y + 8, 1.2), offset: 0.22, easing: "cubic-bezier(.5, 0, .9, .6)" },
      { transform: at((start.x + to.x) / 2 + bend, (start.y + to.y) / 2, 0.9, bend * 2), offset: 0.66 },
      { transform: at(to.x, to.y, 0.3, bend * 4) },
    ], { duration: ms * 0.8, delay: (ms * 0.2 * i) / cells.length });
    marble.style.visibility = "hidden";
  });
}

/** The letters' numbers jump as marbles land in them. */
export function landInFormula(root: HTMLElement, colors: string[]) {
  if (calm()) return;
  for (const color of colors) {
    for (const slot of root.querySelectorAll<HTMLElement>(`[data-stage] [data-color="${color}"]`)) {
      slot.animate([{ transform: "scale(1)" }, { transform: "scale(1.45, 1.3)", offset: 0.3 }, { transform: "scale(.92)", offset: 0.65 }, { transform: "scale(1)" }], { duration: 300 });
      sparks(middle(slot.getBoundingClientRect()), 5, 34, getComputedStyle(slot).backgroundColor);
    }
  }
}

/** Redraws the formula, gliding every number and sign that's still there to its new spot. */
export function glide(root: HTMLElement, redraw: () => void, ms = 180) {
  const spots = () => new Map([...root.querySelectorAll<HTMLElement>("[data-stage] [data-node], [data-stage] [data-op]")].map((el) => [el.dataset.node ?? `op ${el.dataset.op}`, { el, box: el.getBoundingClientRect() }]));
  const before = spots();
  redraw();
  if (calm()) return;
  for (const [id, { el, box }] of spots()) {
    const old = before.get(id)?.box;
    if (!old) continue;
    const [from, to] = [middle(old), middle(box)];
    if (Math.abs(from.x - to.x) + Math.abs(from.y - to.y) < 1 && Math.abs(old.height - box.height) < 1) continue;
    el.animate([{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${old.height / box.height || 1})` }, { transform: "none" }], { duration: ms, easing: "ease-out" });
  }
}

/** Brings the numbers of one step together. Its result is drawn after `ms`. */
export function collide(root: HTMLElement, op: Op, ms: number) {
  const parts = op.parts.map((id) => find(root, id)).filter((el): el is HTMLElement => !!el);
  if (calm() || !parts.length) return;
  const spots = parts.map((el) => middle(el.getBoundingClientRect()));
  const timing: KeyframeAnimationOptions = { duration: ms, fill: "forwards" };
  for (const id of op.kind === "vanish" ? op.parts : op.parts.slice(1)) {
    root.querySelector(`[data-op="${id}"]`)?.animate([{ opacity: 1, transform: "scale(1.3)" }, { opacity: 0, transform: "scale(0)" }], { duration: ms * 0.6, fill: "forwards" });
  }

  if (op.kind === "vanish") {
    parts.forEach((el) => el.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(-6px) scale(0)", opacity: 0 }], { ...timing, easing: "ease-in" }));
    return;
  }

  if (op.problem) {
    parts.forEach((el) => el.animate([0, -5, 5, -6, 6, -4, 0].map((x) => ({ transform: `translateX(${x}px)` })), { ...timing, iterations: 1 }));
    return;
  }

  if (op.kind === "melt") {
    const [front, ...terms] = parts;
    const boxes = terms.map((el) => el.getBoundingClientRect());
    const [left, right] = [Math.min(...boxes.map((b) => b.left)), Math.max(...boxes.map((b) => b.right))];
    const own = front.getBoundingClientRect();
    const dx = (left + right) / 2 - spots[0].x;
    // Up and over the group, spread out wide, then sink into it.
    const above = spots[1].y - spots[0].y - own.height * 0.95;
    const wide = Math.max(1, (right - left) / own.width);
    front.style.zIndex = "2";
    front.animate([
      { transform: "none", easing: "ease-out" },
      { transform: `translate(${dx}px, ${above}px) scale(1.25)`, offset: 0.36 },
      { transform: `translate(${dx}px, ${above}px) scale(1.15)`, offset: 0.5, easing: "ease-in" },
      { transform: `translate(${dx}px, ${above * 0.45}px) scale(${wide}, .6)`, opacity: 0.85, filter: "blur(1px)", offset: 0.78 },
      { transform: `translate(${dx}px, 0) scale(${wide}, 1.1)`, opacity: 0, filter: "blur(4px)" },
    ], timing);
    terms.forEach((el) => {
      el.animate([
        { transform: "none", offset: 0.6 },
        { transform: "scale(1.12, .8) translateY(12%)", filter: "brightness(1.5)", offset: 0.85 },
        { transform: "scale(1.05, 1.15)", filter: "brightness(1.8)" },
      ], timing);
    });
    const color = getComputedStyle(root).getPropertyValue("--primary");
    // Drips.
    for (let i = 0; i < 7; i++) {
      const drip = document.createElement("i");
      drip.className = "mm-spark";
      drip.style.background = color;
      const x = left + ((right - left) * (i + 0.5)) / 7;
      fly(drip, [{ transform: `translate(${x}px, ${spots[1].y + above * 0.6}px) scale(.6, .6)`, opacity: 0.9 }, { transform: `translate(${x}px, ${spots[1].y}px) scale(.7, 2)`, opacity: 0 }], { duration: ms * 0.35, delay: ms * (0.6 + 0.05 * (i % 3)), fill: "both" });
    }
    return;
  }

  if (op.kind === "pow") {
    // The little number leaps up, then comes down like a hammer.
    const [base, exp] = parts;
    const dx = spots[0].x - spots[1].x;
    const dy = spots[0].y - spots[1].y;
    exp.style.zIndex = "2";
    exp.animate([
      { transform: "none", easing: "ease-out" },
      { transform: `translate(${dx}px, ${dy - base.offsetHeight * 1.15}px) scale(1.9) rotate(-14deg)`, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy - base.offsetHeight * 1.25}px) scale(2) rotate(-18deg)`, offset: 0.72, easing: "ease-in" },
      { transform: `translate(${dx}px, ${dy}px) scale(1.5) rotate(0deg)` },
    ], timing);
    base.animate([{ transform: "none", offset: 0.6 }, { transform: "scale(.94, 1.06)", offset: 0.85 }, { transform: "scale(1.5, .45)" }], timing);
    return;
  }

  const meet = { x: (spots[0].x + spots.at(-1)!.x) / 2, y: (spots[0].y + spots.at(-1)!.y) / 2 };
  parts.forEach((el, i) => {
    const [dx, dy] = [meet.x - spots[i].x, meet.y - spots[i].y];
    const away = { x: -Math.sign(dx) * Math.min(16, 6 + Math.abs(dx) * 0.25), y: -Math.sign(dy) * Math.min(10, Math.abs(dy) * 0.4) };
    if (op.kind === "add") {
      // Back up a step, then crash.
      el.animate([
        { transform: "none", easing: "ease-out" },
        { transform: `translate(${away.x}px, ${away.y}px) rotate(${Math.sign(away.x) * 5}deg)`, offset: 0.5, easing: "cubic-bezier(.7, 0, 1, .6)" },
        { transform: `translate(${dx}px, ${dy}px) scale(1.05)` },
      ], timing);
    } else {
      // Press together until they're squeezed tall and thin.
      const touch = { x: dx - Math.sign(dx) * Math.min(Math.abs(dx), el.offsetWidth * 0.45), y: dy * 0.6 };
      el.animate([
        { transform: "none", easing: "ease-in" },
        { transform: `translate(${touch.x}px, ${touch.y}px)`, offset: 0.4, easing: "ease-in-out" },
        { transform: `translate(${dx * 0.92}px, ${dy * 0.92}px) scale(.55, 1.35)`, offset: 0.75 },
        { transform: `translate(${dx}px, ${dy}px) scale(.22, 1.75)` },
      ], timing);
    }
  });
}

/** The result bursts out of the collision. `force` runs from 0 to 1 as the numbers heat up. */
export function burst(root: HTMLElement, op: Op, force: number) {
  if (calm()) return;
  const color = getComputedStyle(root).getPropertyValue("--primary");
  for (const id of op.into) {
    const el = find(root, id);
    if (!el) continue;
    const grow = 1.25 + force * 0.5;
    const from = op.kind === "mul" || op.kind === "div" ? [{ transform: "scale(.22, 1.75)" }, { transform: `scale(${grow + 0.2}, .7)`, offset: 0.4 }, { transform: "scale(.93, 1.08)", offset: 0.7 }]
      : op.kind === "pow" ? [{ transform: "scale(1.5, .45)" }, { transform: `scale(${grow + 0.35})`, offset: 0.35 }, { transform: "scale(.94)", offset: 0.7 }]
      : op.kind === "melt" ? [{ transform: "scale(1.05, 1.15)", filter: "brightness(1.8)" }, { transform: "scale(.96, 1.04)", offset: 0.6 }]
      : [{ transform: "scale(.7)" }, { transform: `scale(${grow})`, offset: 0.35 }, { transform: "scale(.96)", offset: 0.7 }];
    el.animate([...from, { transform: "none", filter: "none" }], { duration: 300, easing: "ease-out" });
    const at = middle(el.getBoundingClientRect());
    if (op.kind !== "melt") {
      sparks(at, Math.round((op.kind === "add" ? 5 : op.kind === "pow" ? 16 : 9) + force * 10), 40 + force * 60, color);
      if (op.kind !== "add") ring(at, 90 + force * 90, color);
    }
  }
  if (op.kind === "pow" || force > 0.5) shake(root, 2 + force * 4);
}

/** The final answer rears back and slams into the score. */
export function slam(root: HTMLElement, id: string, ms: number) {
  const el = find(root, id);
  const score = root.querySelector<HTMLElement>("[data-score]");
  if (calm() || !el || !score) return;
  const [from, to] = [middle(el.getBoundingClientRect()), middle(score.getBoundingClientRect())];
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  el.style.zIndex = "3";
  el.animate([
    { transform: "none", easing: "ease-out" },
    { transform: `translate(${-dx * 0.08}px, ${-dy * 0.18}px) scale(1.5)`, offset: 0.55, easing: "cubic-bezier(.8, 0, 1, .7)" },
    { transform: `translate(${dx}px, ${dy}px) scale(.8)` },
  ], { duration: ms, fill: "forwards" });
}

/** The score takes the hit. */
export function impact(root: HTMLElement, force: number, won: boolean) {
  const score = root.querySelector<HTMLElement>("[data-score]");
  if (calm() || !score) return;
  score.animate([{ transform: `scale(${1.3 + force * 0.6})`, filter: "brightness(1.6)" }, { transform: "scale(.94)", offset: 0.5 }, { transform: "none", filter: "none" }], { duration: 380, easing: "ease-out" });
  const at = middle(score.getBoundingClientRect());
  const color = getComputedStyle(root).getPropertyValue("--primary");
  sparks(at, Math.round(8 + force * 22 + (won ? 40 : 0)), 60 + force * 80 + (won ? 140 : 0), color);
  ring(at, 120 + force * 120 + (won ? 240 : 0), color);
  shake(root, 1 + force * 5 + (won ? 6 : 0));
}

/** No answer: the formula puffs away. */
export function fizzle(root: HTMLElement, ms: number) {
  const stage = root.querySelector<HTMLElement>("[data-stage]");
  if (calm() || !stage) return;
  stage.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(-14px) scale(1.08)", filter: "blur(7px) grayscale(1)" }], { duration: ms, easing: "ease-in", fill: "none" });
}
