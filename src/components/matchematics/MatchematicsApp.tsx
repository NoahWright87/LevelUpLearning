"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import NextLink from "next/link";
import { Button, Heading, Link, Text } from "@noahwright/design";
import { ActivityBanner, ActivityPage, ActivityResults, ActivityStats } from "@/components/activity/ActivityUI";
import PlayerPicker from "@/components/PlayerPicker";
import { useSave } from "@/components/useSave";
import { COPY } from "@/content/copy";
import { BASE_FORMULA, buildFormula, evaluate, scoreOf, toText } from "@/lib/matchematics/formula";
import { format, type PowProblem } from "@/lib/matchematics/num";
import { matchematicsTotals } from "@/lib/matchematics/progress";
import { formulaOf, progressTo, roundsCleared, type Run, type Twist } from "@/lib/matchematics/run";
import Board from "./Board";
import { fillIn } from "@/lib/matchematics/solve";
import { COLOR_NAMES, Formula } from "./Formula";
import Shop from "./Shop";
import Stage, { FitLine } from "./Stage";
import { useMatchematics, type Playback } from "./useMatchematics";
import "./matchematics.css";

const FIZZLES: Record<PowProblem, string> = {
  "divide-by-zero": "Can’t divide by zero",
  "zero-to-zero": "0 to the power of 0 has no answer",
  "no-real-answer": "That power has no answer",
};

function twistText(twist: Twist): string {
  if (twist.kind === "negatives") return "Twist: some marbles are below zero!";
  if (twist.kind === "hurry") return "Twist: three fewer moves!";
  return `Twist: every ${COLOR_NAMES[twist.color].toLowerCase()} marble counts as 1!`;
}

function Setup({ onOpen }: { onOpen: (run: Run | null) => void }) {
  const { player, loaded } = useSave();
  const run = loaded ? (player?.matchematics.run ?? null) : null;
  const best = loaded && player ? matchematicsTotals(player) : null;
  return (
    <div className="activity-stack">
      <div>
        <Text tone="muted">{COPY.matchematics.kicker.text}</Text>
        <Heading level={1}>{COPY.matchematics.heading.text}</Heading>
        <Text>{COPY.matchematics.intro.text}</Text>
      </div>
      <PlayerPicker />
      <div className="activity-actions">
        {run && <Button color="primary" onClick={() => onOpen(run)}>{run.phase === "shop" ? `Continue: shop after round ${run.round} →` : `Continue round ${run.round} →`}</Button>}
        <Button color="primary" variant={run ? "outline" : undefined} disabled={!loaded} onClick={() => {
          if (!run || window.confirm(COPY.matchematics.newRunConfirm.text)) onOpen(null);
        }}>{run ? "New run" : COPY.matchematics.playButton.text}</Button>
      </div>
      {best && best.runs > 0 && <Text tone="muted">Best so far: {best.mostRounds} round{best.mostRounds === 1 ? "" : "s"} cleared, top score {format(best.best)}.</Text>}
      <div className="activity-rules">
        {Object.entries(COPY.matchematics.rules).map(([key, rule]) => <Text key={key}><strong>{rule.lead.text}</strong> {rule.body.text}</Text>)}
        <Text>Your first formula: <Formula expr={BASE_FORMULA} /></Text>
      </div>
    </div>
  );
}

function Play({ root, run, view, busy, ending, onSwap, onSkip, onMoveOn, onQuit }: {
  root: RefObject<HTMLDivElement | null>; onSkip: () => void;
  run: Run; view: Playback; busy: boolean; ending: "won" | "lost" | null;
  onSwap: (from: number, to: number) => boolean; onMoveOn: () => void; onQuit: () => void;
}) {
  const expr = useMemo(() => buildFormula(run.rules), [run.rules]);
  const result = evaluate(expr, view.totals);
  const { score } = view;
  const tree = useMemo(() => view.solving ?? fillIn(expr, view.totals), [expr, view.solving, view.totals]);
  const { target, twist } = run.play;
  const full = progressTo(score, target);
  const finish = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ending) finish.current?.querySelector("button")?.focus({ preventScroll: true }); }, [ending]);

  return (
    <div className="mm-play" ref={root} onClickCapture={onSkip}>
      <div className="mm-panel">
        <ActivityBanner score={`Round ${run.round}`} scoreLabel="Round" onExit={onQuit}
          center={<strong className={view.movesLeft <= 3 ? "mm-moves mm-moves--low" : "mm-moves"}>{view.movesLeft} move{view.movesLeft === 1 ? "" : "s"}</strong>} />
        <div className="mm-score">
          <strong className="mm-score__now" data-score>{format(score)}</strong>
          <span>of {format(target)}</span>
          <div className="mm-bar" role="progressbar" aria-label="Progress to the target" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(full * 100)}>
            <div style={{ transform: `scaleX(${full})` }} />
          </div>
        </div>
        <div className="mm-math">
          <FitLine largest={17}><Formula expr={expr} /></FitLine>
        </div>
        <Stage tree={tree} />
        <span className="activity-sr-only">{toText(expr, view.totals)}</span>
        <div className="mm-note" ref={finish}>
          {ending ? <>
            <strong role="status">{ending === "won" ? "🎉 You did it!" : "Out of moves!"}</strong>
            <Button size="small" color="primary" onClick={onMoveOn}>{ending === "won" ? "Go to the shop →" : "See how you did →"}</Button>
          </> : <span role="status">
            {view.solving ? <span className="mm-skip">Tap to skip</span> : !result.ok && !busy && (view.movesLeft < run.moves || run.rules.length > 0) ? `💨 Fizzle! ${FIZZLES[result.problem]}, so this scores 0 for now.`
              : busy && view.chain > 1 ? <strong key={view.chain} className="mm-chain">Chain ×{view.chain}!</strong>
              : twist ? twistText(twist) : run.round === 1 && run.movesMade === 0 ? "Swap two neighbors to line up three." : ""}
          </span>}
        </div>
      </div>
      <Board run={run} view={view} locked={busy || ending !== null} onSwap={onSwap} />
    </div>
  );
}

function Results({ run, saved, playerName, onAgain, onSetup }: { run: Run; saved: boolean; playerName: string; onAgain: () => void; onSetup: () => void }) {
  const cleared = roundsCleared(run);
  return (
    <ActivityResults title={cleared ? `You cleared ${cleared} round${cleared === 1 ? "" : "s"}!` : "Good try!"}
      description={`Round ${run.round} needed ${format(run.play.target)}, and you got to ${format(scoreOf(evaluate(formulaOf(run), run.play.totals)))}.`}
      onAgain={onAgain} onSetup={onSetup} setupLabel="Back to start">
      <ActivityStats items={[
        { label: "Rounds", value: cleared }, { label: "Best score", value: format(run.best) }, { label: "Moves", value: run.movesMade },
      ]} />
      <div className="activity-rules"><Text>Your final formula</Text><Formula expr={formulaOf(run)} className="mm-formula--large" /></div>
      <Text tone="muted">{saved ? `Saved to ${playerName}’s progress.` : "This run couldn’t be saved to this browser."} <Link as={NextLink} href="/progress" motion="none">View progress →</Link></Text>
    </ActivityResults>
  );
}

export default function MatchematicsApp() {
  const { effects, root, skip, run, view, ending, busy, saved, playerName, open, update, swap, quit, moveOn } = useMatchematics();
  return (
    <ActivityPage effects={effects} focused={!!view}>
      {!run ? <Setup onOpen={open} />
        : view ? <Play root={root} onSkip={skip} run={run} view={view} busy={busy} ending={ending} onSwap={swap} onMoveOn={moveOn} onQuit={quit} />
        : run.phase === "shop" ? <Shop run={run} onChange={update} onQuit={quit} />
        : <Results run={run} saved={saved} playerName={playerName} onAgain={() => open(null)} onSetup={quit} />}
    </ActivityPage>
  );
}
