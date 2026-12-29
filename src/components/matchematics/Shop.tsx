"use client";

import { useEffect, useRef, useState } from "react";
import { Button, CardGrid, Heading, Text } from "@noahwright/design";
import { COPY } from "@/content/copy";
import { buildFormula, COLORS, evaluate, levelOf, RULES, ruleResult, scoreOf, type Rule } from "@/lib/matchematics/formula";
import { format } from "@/lib/matchematics/num";
import { bagProblem, buy, buySlot, canAddRule, changeBag, levelCost, levelUp, MAX_SLOTS, MIN_BAG, MIN_COLOR, moveRule, nextRound, picksFor, reroll, rerollCost, sellPrice, sellRule, slotCost, targetFor,
  type BagProblem, type Marble as MarbleType, type MarbleItem, type Offer, type Run } from "@/lib/matchematics/run";
import { Marble } from "./Board";
import { COLOR_NAMES, Formula, Letter } from "./Formula";

const PROBLEMS: Record<BagProblem, string> = {
  "too-few": `Your bag needs at least ${MIN_BAG} marbles.`,
  "too-many": "Your bag is full.",
  "too-few-colors": `Keep at least three colors with ${MIN_COLOR} or more marbles each.`,
  "one-color-heavy": "One color can’t be more than half the bag.",
};
const plural = (count: number) => `${count} marble${count === 1 ? "" : "s"}`;

function describe(item: MarbleItem): { name: string; text: string; action: string } {
  switch (item.type) {
    case "pack": return { name: `${COLOR_NAMES[item.color]} pack`, text: `Add ${item.count} ${COLOR_NAMES[item.color].toLowerCase()} marbles worth ${item.value} each.`, action: "Add" };
    case "paint": return { name: `${COLOR_NAMES[item.color]} paint`, text: `Turn up to ${plural(item.count)} ${COLOR_NAMES[item.color].toLowerCase()}.`, action: "Paint" };
    case "polish": return { name: "Polish", text: `Add ${item.amount} to up to ${plural(item.count)}.`, action: "Polish" };
    case "remove": return { name: "Clear out", text: `Take up to ${plural(item.count)} out of your bag for good.`, action: "Remove" };
    case "moves": return { name: "Extra move", text: "One more move every round.", action: "Add" };
  }
}

const RuleText = ({ rule }: { rule: Rule }) => (
  <span className="mm-rule"><Letter color={rule.color} /><span aria-hidden="true"> → </span><span className="activity-sr-only"> becomes </span><Formula expr={ruleResult(rule)} /></span>
);

function Bag({ bag, picked, onToggle }: { bag: MarbleType[]; picked?: number[]; onToggle?: (id: number) => void }) {
  return (
    <div className="mm-bag">
      {COLORS.map((color) => {
        const marbles = bag.filter((m) => m.color === color).sort((a, b) => a.value - b.value || a.id - b.id);
        return marbles.length > 0 && <div key={color}>
          <Text tone="muted">{COLOR_NAMES[color]} <Letter color={color} /> · {plural(marbles.length)}</Text>
          <div className="mm-bag__row">
            {marbles.map((m) => onToggle
              ? <button key={m.id} type="button" className="mm-bag__pick" aria-pressed={picked!.includes(m.id)} aria-label={`${COLOR_NAMES[color]} ${m.value}`} onClick={() => onToggle(m.id)}><Marble color={color} value={m.value} /></button>
              : <span key={m.id} className="mm-bag__pick"><Marble color={color} value={m.value} /></span>)}
          </div>
        </div>;
      })}
    </div>
  );
}

function PickMarbles({ run, index, onDone, onCancel }: { run: Run; index: number; onDone: (run: Run) => void; onCancel: () => void }) {
  const [picked, setPicked] = useState<number[]>([]);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, []);
  const offer = run.shop!.offers[index];
  if (offer.kind !== "item") return null;
  const { item } = offer;
  const { name, text, action } = describe(item);
  const most = picksFor(item);
  const problem = picked.length ? bagProblem(changeBag(run, item, picked)) : null;
  // Painting a marble the color it already is would be a waste.
  const choices = item.type === "paint" ? run.bag.filter((m) => m.color !== item.color) : run.bag;
  return (
    <div className="activity-stack">
      <div ref={panel} tabIndex={-1}><Heading level={1}>{name}</Heading><Text>{text}</Text></div>
      <Bag bag={choices} picked={picked} onToggle={(id) => setPicked((old) => old.includes(id) ? old.filter((p) => p !== id) : old.length < most ? [...old, id] : [...old.slice(1), id])} />
      <div className="mm-sticky">
        <div role="status"><Text>{problem ? PROBLEMS[problem] : `Picked ${picked.length} of ${most}`}</Text></div>
        <div className="activity-actions">
          <Button color="primary" disabled={!picked.length || !!problem} onClick={() => onDone(buy(run, index, picked))}>{action} for {offer.cost} 🪙</Button>
          <Button variant="outline" onClick={onCancel}>Back</Button>
        </div>
      </div>
    </div>
  );
}

function OfferCard({ run, offer, onBuy }: { run: Run; offer: Offer; onBuy: () => void }) {
  const before = scoreOf(evaluate(buildFormula(run.rules), run.play.bestMove.totals));
  const blocked = offer.sold ? "Sold"
    : offer.kind === "rule" && !canAddRule(run, offer.rule) ? (run.rules.length >= run.slots ? "No free slot. Add one, or sell an upgrade." : "You have this one. Level it up instead.")
    : offer.kind === "item" && offer.item.type === "pack" ? (() => { const p = bagProblem(changeBag(run, offer.item, [])); return p && PROBLEMS[p]; })()
    : null;
  const { name, text } = offer.kind === "rule" ? { name: RULES[offer.rule.kind].name, text: null } : describe(offer.item);
  return (
    <div className={`mm-offer${offer.sold ? " mm-offer--sold" : ""}`}>
      <strong>{name}</strong>
      {offer.kind === "rule" ? <>
        <RuleText rule={offer.rule} />
        {/* Real numbers from the round's best move show what the math would have done. */}
        <Text tone="muted">Your best move: {format(before)} → {format(scoreOf(evaluate(buildFormula([...run.rules, offer.rule]), run.play.bestMove.totals)))}</Text>
      </> : <Text>{text}</Text>}
      {blocked && !offer.sold && <Text>{blocked}</Text>}
      <Button size="small" color="primary" disabled={!!blocked || offer.cost > run.coins} onClick={onBuy}>
        {offer.sold ? "Sold" : <>{offer.cost} 🪙<span className="activity-sr-only"> Buy {name}</span></>}
      </Button>
    </div>
  );
}

export default function Shop({ run, onChange, onQuit }: { run: Run; onChange: (run: Run) => void; onQuit: () => void }) {
  const [picking, setPicking] = useState<number | null>(null);
  const heading = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (picking !== null) return;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [picking]);
  const { offers, earned } = run.shop!;
  if (picking !== null) return <PickMarbles run={run} index={picking} onCancel={() => setPicking(null)} onDone={(next) => { onChange(next); setPicking(null); }} />;

  const expr = buildFormula(run.rules);
  const result = evaluate(expr, run.play.bestMove.totals);
  const choose = (index: number) => {
    const offer = offers[index];
    if (offer.kind === "item" && picksFor(offer.item)) setPicking(index);
    else onChange(buy(run, index));
  };
  const cards = (kind: Offer["kind"]) => (
    <CardGrid minCardWidth="min(100%, 170px)" gap="sm">
      {offers.map((offer, i) => offer.kind === kind && <OfferCard key={i} run={run} offer={offer} onBuy={() => choose(i)} />)}
    </CardGrid>
  );
  const nextButton = <Button color="primary" onClick={() => onChange(nextRound(run))}>Round {run.round + 1}: reach {format(targetFor(run.round + 1))} →</Button>;
  return (
    <div className="activity-stack mm-shop">
      <div ref={heading} tabIndex={-1}>
        <Heading level={1}>Round {run.round} cleared!</Heading>
        <Text>You earned {earned.win} coins{earned.moves ? `, plus ${earned.moves} for moves you didn’t use` : ""}.</Text>
      </div>
      <div className="mm-sticky mm-sticky--top">
        <strong aria-label={`${run.coins} coins`}>🪙 {run.coins}</strong>
        {nextButton}
      </div>

      <section className="activity-rules">
        <Heading level={2}>Your formula</Heading>
        <Formula expr={expr} className="mm-formula--large" />
        <div role="status"><Text tone="muted">Your best move last round: {result.ok ? format(result.value) : "no answer, so 0"}</Text></div>
        <Text>{run.rules.length ? COPY.matchematics.shopRules.text : COPY.matchematics.shopNoRules.text}</Text>
        <ol className="mm-rules">
          {run.rules.map((rule, i) => {
            const name = RULES[rule.kind].name;
            return <li key={i}>
              <span className="mm-rules__what"><strong>{name}{levelOf(rule) > 1 && ` ${levelOf(rule)}`}</strong> <RuleText rule={rule} /></span>
              <span className="mm-rules__do">
                <Button size="small" color="primary" disabled={run.coins < levelCost(rule)} onClick={() => onChange(levelUp(run, i))}>Level up {levelCost(rule)} 🪙<span className="activity-sr-only"> {name}</span></Button>
                <Button size="small" variant="outline" disabled={i === 0} onClick={() => onChange(moveRule(run, i, -1))}>↑<span className="activity-sr-only"> Move {name} up</span></Button>
                <Button size="small" variant="outline" disabled={i === run.rules.length - 1} onClick={() => onChange(moveRule(run, i, 1))}>↓<span className="activity-sr-only"> Move {name} down</span></Button>
                <Button size="small" variant="text" onClick={() => onChange(sellRule(run, i))}>Sell {sellPrice(rule)} 🪙<span className="activity-sr-only"> {name}</span></Button>
              </span>
            </li>;
          })}
        </ol>
      </section>

      <div className="activity-actions">
        <Heading level={2}>Formula upgrades ({run.rules.length} of {run.slots})</Heading>
        {run.slots < MAX_SLOTS && <Button size="small" variant="outline" disabled={run.coins < slotCost(run)} onClick={() => onChange(buySlot(run))}>Add a slot {slotCost(run)} 🪙</Button>}
      </div>
      {cards("rule")}
      <Heading level={2}>Marbles and moves</Heading>
      {cards("item")}
      <div className="activity-actions">
        <Button variant="outline" disabled={run.coins < rerollCost(run.shop!)} onClick={() => onChange(reroll(run))}>New stock for {rerollCost(run.shop!)} 🪙</Button>
        <Button variant="text" onClick={onQuit}>Save and leave</Button>
      </div>
      <details className="mm-details">
        <summary>Your bag: {plural(run.bag.length)}, {run.moves} moves a round</summary>
        <Text>{COPY.matchematics.shopBag.text}</Text>
        <Bag bag={run.bag} />
      </details>
    </div>
  );
}
