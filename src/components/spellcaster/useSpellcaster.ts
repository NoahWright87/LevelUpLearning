"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSceneEffects } from "@noahwright/design";
import { useActivityClock } from "@/components/activity/useActivityClock";
import { Rng } from "@/lib/activity/rng";
import { activePlayer, ensurePlayer, newId } from "@/lib/save/schema";
import { getSave, updateSave } from "@/lib/save/store";
import { cast, multiplier, newGame, tick, type Foe, type Game, type GameEvent } from "@/lib/spellcaster/game";
import { buildResult, recordGame, type SpellcasterResult } from "@/lib/spellcaster/progress";
import { normalize, type Word } from "@/lib/spellcaster/words";
import * as fx from "./fx";

/** A monster that's finished, still on screen for its exit. */
export type Ghost = { foe: Foe; how: "beaten" | "through" | "away"; points: number; until: number };
const GHOST_MS = 800;
/** A stalled tab shouldn't cost anyone a heart. */
const LONGEST_TICK = 200;

/** Time, typing, saving and celebrations; the rules live in lib/spellcaster. */
export function useSpellcaster() {
  const effects = useSceneEffects();
  const [game, setGame] = useState<Game | null>(null);
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  const [note, setNote] = useState("");
  const [text, setText] = useState("");
  const [paused, setPaused] = useState(false);
  const [result, setResult] = useState<SpellcasterResult | null>(null);
  const [saved, setSaved] = useState(true);
  const [owner, setOwner] = useState({ id: "", name: "" });
  const root = useRef<HTMLDivElement>(null);
  /** The latest game, since typing and time both change it between renders. */
  const live = useRef<Game | null>(null);
  const session = useRef({ id: "", list: "", player: "", rng: new Rng(1), last: 0, typingFrom: 0, taughtPlural: false });
  useEffect(() => () => { fx.clearFx(); }, []);

  const keep = useCallback((next: Game, finished?: SpellcasterResult) => {
    const { player } = session.current;
    const exists = getSave().players.some((p) => p.id === player);
    setSaved(exists && updateSave((s) => recordGame(s, player, next.learner, finished)));
  }, []);

  function finish(next: Game) {
    const { id, list } = session.current;
    const done = buildResult(next, id, list);
    keep(next, done);
    setResult(done);
  }

  function leave(foes: { foe: Foe; points?: number }[], how: Ghost["how"], now: number) {
    setGhosts((old) => [...old.filter((g) => g.until > now), ...foes.map(({ foe, points = 0 }) => ({ foe, how, points, until: now + GHOST_MS }))]);
  }

  /** Shows what just happened. */
  function perform(next: Game, events: GameEvent[], now: number, typed = "") {
    const stage = root.current;
    for (const event of events) {
      if (stage && "hits" in event) fx.castLetters(stage, typed, event.hits, event.kind === "defeat");
      switch (event.kind) {
        case "defeat": {
          leave(event.hits.map(({ foe }, i) => ({ foe, points: i ? 0 : event.points })), "beaten", now);
          const big = event.hits.length > 1 || event.hits[0].foe.bonus;
          const stepUp = multiplier(event.combo) > multiplier(event.combo - event.hits.length);
          if (big || stepUp) effects.trigger({ type: "firework", size: "small" });
          if (stage && big) fx.shake(stage, 5);
          setNote(event.hits.length > 1 ? `${event.hits.length} at once!` : event.hits[0].foe.bonus ? "Bonus!" : stepUp ? `Points ×${multiplier(event.combo)}!` : "");
          break;
        }
        case "partial": if (!events.some((e) => e.kind === "defeat")) setNote("Slowed! Now finish the word."); break;
        case "near": setNote("So close!"); break;
        case "wrongPlural": setNote(`One ${event.hits[0].foe.word}, two ${event.plural}!`); break;
        case "fizzle": if (stage) fx.fizzle(stage); setNote("Fizzle!"); break;
        case "leak": leave([event], "through", now); if (stage) fx.shake(stage, 9); setNote(event.foe.word.length > 1 ? `That was ${event.foe.word}.` : ""); break;
        case "escape": leave([event], "away", now); break;
        case "wave": setNote(event.wave === 1 ? "Type it, then press Enter." : ""); break;
        case "cleared": effects.trigger({ type: "firework", size: "large" }); keep(next); setNote(""); break;
        case "over": finish(next); break;
      }
    }
    const twins = next.foes.find((f, i) => next.foes.findIndex((o) => o.word === f.word) !== i);
    if (twins && twins.word.length > 1 && !session.current.taughtPlural) {
      session.current.taughtPlural = true;
      setNote("Seeing double? Type the plural!");
    }
  }

  function commit(next: Game) {
    live.current = next;
    setGame(next);
  }

  const { now, sample } = useActivityClock(!!game && !paused && !result, (time) => {
    const old = live.current;
    if (!old) return;
    const ms = Math.min(LONGEST_TICK, time - session.current.last);
    session.current.last = time;
    const step = tick(old, ms, session.current.rng);
    if (step.events.length || step.game.foes.length > old.foes.length) perform(step.game, step.events, time);
    commit(step.game);
  });

  function open(pool: Word[], list: string | null) {
    const save = ensurePlayer(getSave());
    if (save !== getSave()) updateSave(() => save);
    const player = activePlayer(save)!;
    setOwner({ id: player.id, name: player.name });
    session.current = { id: newId(), list: list ?? "", player: player.id, rng: new Rng(Math.floor(Math.random() * 2 ** 31)), last: sample(), typingFrom: 0, taughtPlural: false };
    setGhosts([]); setNote(""); setText(""); setPaused(false); setResult(null); setSaved(true);
    commit(newGame(player.spellcaster.learner, pool, list !== null));
  }

  function type(value: string) {
    if (!text && value) session.current.typingFrom = performance.now();
    setText(value);
  }

  function submit() {
    const old = live.current;
    if (!old || paused || result || !text.trim()) return;
    const time = performance.now();
    const step = cast(old, text, time - session.current.typingFrom);
    perform(step.game, step.events, time, normalize(text));
    commit(step.game);
    setText("");
  }

  const pause = useCallback(() => setPaused(true), []);
  const resume = useCallback(() => {
    session.current.last = performance.now();
    // Time away isn't time typing.
    session.current.typingFrom = performance.now();
    setPaused(false);
  }, []);
  const playing = !!game && !result;
  useEffect(() => {
    if (!playing) return;
    const onHide = () => { if (document.hidden) pause(); };
    window.addEventListener("blur", pause);
    document.addEventListener("visibilitychange", onHide);
    return () => { window.removeEventListener("blur", pause); document.removeEventListener("visibilitychange", onHide); };
  }, [playing, pause]);

  /** Leaving mid-game still counts, once there's something to show for it. */
  function quit() {
    const old = live.current;
    if (old && !result && old.totals.words) finish(old);
    else close();
  }
  function close() {
    fx.clearFx();
    live.current = null;
    setGame(null); setResult(null); setGhosts([]);
  }

  return { effects, root, game, ghosts: ghosts.filter((g) => g.until > now), note, text, paused, result, saved, playerName: owner.name, open, type, submit, pause, resume, quit, close };
}
