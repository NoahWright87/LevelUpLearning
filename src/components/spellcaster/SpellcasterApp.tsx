"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import NextLink from "next/link";
import { Button, Heading, Link, Select, Text } from "@noahwright/design";
import { ActivityBanner, ActivityPage, ActivityResults, ActivityStats } from "@/components/activity/ActivityUI";
import PlayerPicker from "@/components/PlayerPicker";
import AnswerInput from "@/components/spelling/AnswerInput";
import { useSpellingLists } from "@/components/spelling/useSpellingLists";
import { useSave } from "@/components/useSave";
import { COPY } from "@/content/copy";
import { HEARTS, multiplier } from "@/lib/spellcaster/game";
import { masteredWords, trickyWords } from "@/lib/spellcaster/learner";
import { spellcasterTotals, type SpellcasterResult } from "@/lib/spellcaster/progress";
import { listWords, normalize, PICTURE_WORDS, plainWords } from "@/lib/spellcaster/words";
import { BUILT_IN_LISTS } from "@/lib/spelling/builtInLists";
import Field from "./Field";
import { useSpellcaster } from "./useSpellcaster";
import "./spellcaster.css";

const ADVENTURE = "adventure";
type Spellcaster = ReturnType<typeof useSpellcaster>;

function Setup({ source, onSource, onPlay }: { source: string; onSource: (id: string) => void; onPlay: () => void }) {
  const { player, loaded } = useSave();
  const { builtIn, custom } = useSpellingLists();
  const best = loaded && player ? spellcasterTotals(player) : null;
  const known = loaded && player ? masteredWords(player.spellcaster.learner) : 0;
  return (
    <div className="activity-stack">
      <div>
        <Text tone="muted">{COPY.spellcaster.kicker.text}</Text>
        <Heading level={1}>{COPY.spellcaster.heading.text}</Heading>
        <Text>{COPY.spellcaster.intro.text}</Text>
      </div>
      <PlayerPicker />
      <Select label="Words" value={source} onChange={(e) => onSource(e.target.value)}>
        <option value={ADVENTURE}>{COPY.spellcaster.adventureOption.text}</option>
        {custom.length > 0 && <optgroup label="Your lists">{custom.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>}
        <optgroup label="Spelling lists">{builtIn.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>
      </Select>
      <div className="activity-actions"><Button color="primary" disabled={!loaded} onClick={onPlay}>{COPY.spellcaster.playButton.text}</Button></div>
      {best && best.games > 0 && <Text tone="muted">Best so far: {best.mostWaves} wave{best.mostWaves === 1 ? "" : "s"}, {best.best.toLocaleString()} points. Words mastered: {known}.</Text>}
      <div className="activity-rules">
        {Object.entries(COPY.spellcaster.rules).map(([key, rule]) => <Text key={key}><strong>{rule.lead.text}</strong> {rule.body.text}</Text>)}
      </div>
    </div>
  );
}

function Play({ play }: { play: Spellcaster }) {
  const { root, ghosts, note, text, paused, type, submit, pause, resume, quit } = play;
  const game = play.game!;
  const input = useRef<HTMLInputElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (paused) overlay.current?.querySelector("button")?.focus({ preventScroll: true });
    else input.current?.focus({ preventScroll: true });
  }, [paused]);
  const times = multiplier(game.combo);
  return (
    <div className="sc-play" ref={root} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); if (paused) resume(); else pause(); } }}>
      <ActivityBanner scoreLabel="Score" onExit={quit}
        score={<>{game.score.toLocaleString()}{times > 1 && <span className="sc-times" key={times}> ×{times}</span>}</>}
        center={<span className="sc-hearts" role="img" aria-label={`${game.hearts} of ${HEARTS} hearts`}>{Array.from({ length: HEARTS }, (_, i) => <span key={i} className={i < game.hearts ? "" : "sc-heart--gone"}>❤️</span>)}</span>} />
      {/* Clicking the field shouldn't take the keyboard away from the spell. */}
      <div className="sc-field" onMouseDown={(e) => { if (!paused) { e.preventDefault(); input.current?.focus({ preventScroll: true }); } }}>
        <Field game={game} ghosts={ghosts} typed={normalize(text)} />
        <span className="sc-wizard" data-wizard aria-hidden="true">🧙</span>
        {game.phase === "break" && !paused && <div className="sc-sign" key={game.wave} role="status"><strong>Wave {game.wave + 1}</strong></div>}
        {paused && <div className="sc-paused" ref={overlay}><strong>Paused</strong><Button color="primary" onClick={resume}>Keep going →</Button></div>}
      </div>
      <div className="sc-note" role="status">{note}</div>
      <form className="sc-spell" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <AnswerInput ref={input} label="Your spell" value={text} disabled={paused} onChange={type} />
        <Button type="submit" color="primary" disabled={paused}>Cast</Button>
        <Button type="button" variant="outline" onClick={paused ? resume : pause}>{paused ? "Resume" : "Pause"}</Button>
      </form>
    </div>
  );
}

function Results({ result, tricky, saved, playerName, onAgain, onSetup }: { result: SpellcasterResult; tricky: string[]; saved: boolean; playerName: string; onAgain: () => void; onSetup: () => void }) {
  const practice = [...new Set([...result.missed, ...tricky])].slice(0, 12);
  return (
    <ActivityResults title={result.waves ? `You held off ${result.waves} wave${result.waves === 1 ? "" : "s"}!` : "Good try!"} onAgain={onAgain} onSetup={onSetup} setupLabel="Back to start">
      <ActivityStats items={[
        { label: "Score", value: result.score.toLocaleString() }, { label: "Monsters", value: result.words }, { label: "Best combo", value: result.bestCombo },
      ]} />
      <ActivityStats items={[{ label: "Spells on target", value: `${result.accuracy}%` }, { label: "Words a minute", value: result.wpm || "–" }]} />
      {practice.length > 0 && <div className="activity-rules"><Text><strong>Words to watch for:</strong> {practice.join(", ")}</Text></div>}
      <Text tone="muted">{saved ? `Saved to ${playerName}’s progress.` : "This game couldn’t be saved to this browser."} <Link as={NextLink} href="/progress" motion="none">View progress →</Link></Text>
    </ActivityResults>
  );
}

export default function SpellcasterApp() {
  const play = useSpellcaster();
  const { all } = useSpellingLists();
  const [source, setSource] = useState(ADVENTURE);
  const adventure = useMemo(() => [...PICTURE_WORDS, ...plainWords(BUILT_IN_LISTS)], []);
  const start = () => {
    const list = all.find((l) => l.id === source);
    const words = list ? listWords(list) : [];
    if (list && words.length) play.open(words, list.name);
    else play.open(adventure, null);
  };
  const { game, result } = play;
  return (
    <ActivityPage effects={play.effects} focused={!!game && !result}>
      {!game ? <Setup source={source} onSource={setSource} onPlay={start} />
        : result ? <Results result={result} tricky={trickyWords(game.learner).slice(0, 6)} saved={play.saved} playerName={play.playerName} onAgain={start} onSetup={play.close} />
        : <Play play={play} />}
    </ActivityPage>
  );
}
