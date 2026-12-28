/**
 * The spell itself: the typed letters fly from the wizard into the monster's word. Right letters
 * land in their places, wrong ones bounce off. Decoration only, and skipped with reduced motion.
 */
import type { Hit } from "@/lib/spellcaster/game";

export const FLIGHT_MS = 260;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const middle = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
type Point = ReturnType<typeof middle>;
const move = ({ x, y }: Point, rest = "") => `translate(${x}px, ${y}px) translate(-50%, -50%) ${rest}`;

function layer(): HTMLElement {
  let el = document.querySelector<HTMLElement>(".sc-fx");
  if (!el) {
    el = document.createElement("div");
    el.className = "sc-fx";
    el.setAttribute("aria-hidden", "true");
    document.body.append(el);
    // Space kept for a scrollbar can push the layer in from the window's edge.
    el.style.left = `${-el.getBoundingClientRect().left}px`;
  }
  return el;
}
export const clearFx = () => document.querySelector(".sc-fx")?.remove();

function fly(className: string, text: string, frames: Keyframe[], timing: KeyframeAnimationOptions) {
  const el = document.createElement("b");
  el.className = className;
  el.textContent = text;
  layer().append(el);
  el.animate(frames, { fill: "both", ...timing }).onfinish = () => el.remove();
}

/** Call before the monster's new state is drawn, while its letters are where the player saw them. */
export function castLetters(root: HTMLElement, typed: string, hits: Hit[], beaten: boolean) {
  const wizard = root.querySelector<HTMLElement>("[data-wizard]");
  if (calm() || !wizard) return;
  const from = middle(wizard.getBoundingClientRect());
  for (const { foe, slots } of hits.slice(0, 4)) {
    const word = root.querySelector<HTMLElement>(`[data-foe="${foe.id}"] [data-word]`);
    if (!word) continue;
    const places = [...word.children].map((el) => middle(el.getBoundingClientRect()));
    const box = word.getBoundingClientRect();
    [...typed].forEach((letter, i) => {
      const slot = slots[i];
      const wrong = slot === null && !beaten;
      // A plural's extra letters are right too, so they land in line after the word.
      const last = places[places.length - 1];
      const to = slot !== null ? places[slot] : beaten ? places[i] ?? { x: last.x + 13 * (i - places.length + 1), y: last.y } : { x: box.left + (box.width * (i + 0.5)) / typed.length, y: box.bottom };
      const start = { x: from.x + (i - typed.length / 2) * 14, y: from.y - 20 };
      const delay = i * Math.min(22, 120 / typed.length);
      const flight = FLIGHT_MS - delay * 0.5;
      const side = Math.random() * 2 - 1;
      // Beaten: the letters burst out with the monster. Wrong: they bounce off and drop.
      const end = wrong ? { x: to.x + side * 60, y: to.y + 90 } : beaten ? { x: to.x + side * 90, y: to.y - 30 - Math.random() * 70 } : to;
      const total = flight + 480;
      fly(`sc-rune${wrong ? " sc-rune--wrong" : ""}`, letter, [
        { transform: move(start, "scale(1.3)"), opacity: 0.4, easing: "cubic-bezier(.4, 0, .7, .4)" },
        { transform: move(to, "scale(1)"), opacity: 1, offset: flight / total },
        { transform: move(to, wrong ? "scale(.9)" : "scale(1.25)"), opacity: 1, offset: (flight + 110) / total, easing: "cubic-bezier(.2, .6, .5, 1)" },
        { transform: move(end, wrong || beaten ? `rotate(${side * 200}deg) scale(.6)` : "scale(1)"), opacity: 0 },
      ], { duration: total, delay });
    });
  }
}

/** A puff where the wizard is, for a spell that hit nothing. */
export function fizzle(root: HTMLElement) {
  const wizard = root.querySelector<HTMLElement>("[data-wizard]");
  if (calm() || !wizard) return;
  const at = middle(wizard.getBoundingClientRect());
  fly("sc-puff", "💨", [{ transform: move({ x: at.x, y: at.y - 24 }, "scale(.4)"), opacity: 1 }, { transform: move({ x: at.x + 20, y: at.y - 70 }, "scale(1.2)"), opacity: 0 }], { duration: 500, easing: "ease-out" });
}

export function shake(root: HTMLElement, pixels: number) {
  if (calm()) return;
  root.animate([0, 1, -1, 0.6, -0.4, 0].map((n) => ({ transform: `translate(${n * pixels}px, ${-n * pixels * 0.4}px)` })), { duration: 280 });
}
