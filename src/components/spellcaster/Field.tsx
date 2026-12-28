import { isLetter } from "@/lib/spellcaster/words";
import type { Foe, Game } from "@/lib/spellcaster/game";
import { LANES } from "@/lib/spellcaster/game";
import type { Ghost } from "./useSpellcaster";

/** Whether what's typed so far is heading for this word. Only given away for words in plain sight. */
const aimedAt = (foe: Foe, typed: string) => typed !== "" && foe.shown.every(Boolean) && foe.word.startsWith(typed);

function Monster({ foe, typed = "", ghost }: { foe: Foe; typed?: string; ghost?: Ghost }) {
  const aimed = !ghost && aimedAt(foe, typed);
  const lane = ((foe.lane + 0.5) / LANES) * 100;
  // Bonuses fly across the top; the rest close in on the wizard as they come down.
  const x = foe.bonus ? foe.at * 100 : lane + (50 - lane) * foe.at ** 2 * 0.6;
  const state = ghost ? ` sc-foe--${ghost.how}` : `${foe.slowFor > 0 ? " sc-foe--slow" : ""}${foe.bonus ? " sc-foe--bonus" : ""}`;
  const spelled = [...foe.word].map((c, i) => (foe.shown[i] ? c : "blank")).join(" ");
  return (
    <li className={`sc-foe${state}`} data-foe={foe.id} style={{ "--x": x, "--y": foe.bonus ? 0 : foe.at, "--letters": foe.word.length, zIndex: Math.round(foe.at * 100) } as React.CSSProperties}>
      <div className="sc-foe__body">
        {foe.word.length > 1 || !foe.picture ? <span className="sc-foe__look" aria-hidden="true">{foe.look}</span> : null}
        <span className="activity-sr-only">{foe.shown.every(Boolean) ? foe.word : spelled}</span>
        <span className="sc-word" data-word aria-hidden="true">
          {[...foe.word].map((c, i) => <span key={i} className={`${!isLetter(c) ? "" : foe.shown[i] ? "sc-shown" : "sc-blank"}${aimed && i < typed.length ? " sc-aimed" : ""}`}>{foe.shown[i] ? c : "\u00a0"}</span>)}
        </span>
      </div>
      {ghost && ghost.points > 0 && <strong className="sc-points" aria-hidden="true">+{ghost.points.toLocaleString()}</strong>}
    </li>
  );
}

export default function Field({ game, ghosts, typed }: { game: Game; ghosts: Ghost[]; typed: string }) {
  return (
    <ul className="sc-monsters" aria-label="Monsters">
      {game.foes.map((foe) => <Monster key={foe.id} foe={foe} typed={typed} />)}
      {ghosts.map((ghost) => <Monster key={ghost.foe.id} foe={ghost.foe} ghost={ghost} />)}
    </ul>
  );
}
