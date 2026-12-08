import type { Armour, Effect } from "../format/types";
import { ARMOUR_LABEL, ARMOUR_RATING, armourWoundCount } from "../engine/armour";
import { ARMOUR_SPENT_LINE, armourOffLine, armourOnLine, liveChangeLine, plainReason, woundLine, type ReasonText } from "./wording";

/**
 * P43: what a result did, live on the card that caused it, as blocks: lines of text, and one armour toggle for
 * each Wound armour could ignore. Plain text is never a control; only the toggle is a button.
 */
export type LiveBlock =
  | { kind: "text"; parts: ReasonText[] }
  | { kind: "toggle"; index: number; on: boolean; disabled: boolean; line: ReasonText };

/** The values a result's steps can move, before and after. */
export interface LiveSheet {
  talent: number;
  vitality: number;
  gold: number;
  armour: Armour | null;
}

export interface LiveContext {
  floor: number;
  talentMax: number;
  vitalityMax: number;
  statName: (id: string) => string;
}

/** Joins text blocks that sit next to each other into one paragraph. */
function push(blocks: LiveBlock[], part: ReasonText): void {
  const last = blocks[blocks.length - 1];
  if (last?.kind === "text") last.parts.push(part);
  else blocks.push({ kind: "text", parts: [part] });
}

/**
 * The toggles for Wounds armour could ignore. `left` is the protection before the result; `ignored` are the
 * Wounds turned on. With no armour there is no toggle and no line; worn at 0, a line says why.
 */
export function armourToggles(blocks: LiveBlock[], count: number, before: Armour | null, now: Armour | null, ignored: readonly number[], locked: boolean): void {
  if (!before || count === 0) return;
  const kind = ARMOUR_LABEL[before.kind];
  const rating = ARMOUR_RATING[before.kind];
  for (let index = 0; index < count; index += 1) {
    const on = ignored.includes(index);
    const usedBefore = ignored.filter((entry) => entry < index).length;
    if (on) blocks.push({ kind: "toggle", index, on, disabled: locked, line: armourOnLine(kind, now?.left ?? 0) });
    else if (before.left - usedBefore > 0) blocks.push({ kind: "toggle", index, on, disabled: locked, line: armourOffLine(kind, rating, now?.left ?? 0) });
    else push(blocks, plainReason(ARMOUR_SPENT_LINE));
  }
}

/**
 * A test result's blocks: "The test failed.", the Wound with its toggle, the other changes, and the line that
 * says what to do next. Empty when the result's steps change none of these.
 */
export function resultBlocks(
  lead: string,
  effects: readonly Effect[],
  before: LiveSheet,
  now: LiveSheet,
  ignored: readonly number[],
  context: LiveContext,
  then: string,
  locked = false,
): LiveBlock[] {
  const blocks: LiveBlock[] = [];
  const wounds = effects.filter((effect) => effect.op === "wound");
  const total = wounds.reduce((sum, effect) => sum + (effect.op === "wound" ? effect.count : 0), 0);
  const talent = effects.reduce((sum, effect) => sum + (effect.op === "adjustStat" && effect.stat === "talent" ? effect.by : 0), 0);
  const gold = effects.reduce((sum, effect) => sum + (effect.op === "adjustGold" ? effect.by : 0), 0);
  const vitality = effects.reduce((sum, effect) => sum + (effect.op === "adjustStat" && effect.stat === "vitality" ? effect.by : 0), 0);
  if (lead) push(blocks, plainReason(lead));
  if (total > 0) {
    const taken = before.vitality - now.vitality + Math.max(0, vitality);
    const ignoresAll = wounds.every((effect) => effect.op === "wound" && effect.ignoresArmour);
    if (taken > 0) push(blocks, woundLine(taken, before.vitality, now.vitality, ignoresAll));
    armourToggles(blocks, armourWoundCount(effects), before.armour, now.armour, ignored, locked);
  } else if (vitality !== 0) {
    push(blocks, liveChangeLine({ stat: "vitality", label: context.statName("vitality"), from: before.vitality, to: now.vitality, asked: vitality }, 0, context.vitalityMax));
  }
  if (talent !== 0) push(blocks, liveChangeLine({ stat: "talent", label: context.statName("talent"), from: before.talent, to: now.talent, asked: talent }, context.floor, context.talentMax));
  if (gold !== 0) push(blocks, liveChangeLine({ stat: "gold", label: "Gold", from: before.gold, to: now.gold, asked: gold }, 0, 0));
  if (then) push(blocks, plainReason(then));
  return blocks;
}

/** True when a result's steps include something the live line reports. */
export function liveReported(effects: readonly Effect[]): boolean {
  return effects.some(
    (effect) => effect.op === "wound" || effect.op === "adjustGold" || (effect.op === "adjustStat" && (effect.stat === "talent" || effect.stat === "vitality")),
  );
}
