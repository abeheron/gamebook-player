import type { Armour, ArmourKind, Effect, GameState, LastingNow, SheetBase, SystemDef } from "../format/types";

/**
 * P43: armour and lasting changes. Armour comes in Light, Medium and Heavy, with 1, 2 and 3 protection: a
 * Wound may be ignored that many times an adventure, and a repair restores it. While armour is worn, Stealth,
 * Swimming and Climbing tests take a penalty of its full rating, even when its protection is spent (GNAT p. 11).
 */

export const ARMOUR_KINDS: readonly ArmourKind[] = ["light", "medium", "heavy"];
export const ARMOUR_RATING: Record<ArmourKind, number> = { light: 1, medium: 2, heavy: 3 };
export const ARMOUR_LABEL: Record<ArmourKind, string> = { light: "Light", medium: "Medium", heavy: "Heavy" };
/** Skills a worn armour's rating is taken from. */
export const ARMOUR_SKILLS: readonly string[] = ["stealth", "swimming", "climbing"];

export function isArmourKind(value: unknown): value is ArmourKind {
  return typeof value === "string" && (ARMOUR_KINDS as readonly string[]).includes(value);
}

/** The penalty worn armour puts on a test of this skill: its full rating, or 0. */
export function armourPenalty(armour: Armour | null | undefined, skill: string | undefined): number {
  if (!armour || !skill || !ARMOUR_SKILLS.includes(skill)) return 0;
  return ARMOUR_RATING[armour.kind];
}

/** Worn armour with protection left can ignore a Wound that does not ignore armour. */
export function canIgnore(armour: Armour | null | undefined): boolean {
  return Boolean(armour && armour.left > 0);
}

/** The lasting changes in effect on a stat now (one put away does not count). */
/** Follow-up 2: a lasting change's item ("glim") names this item ("Glim of …") as a whole word. */
export function namesItem(lastingItem: string | undefined, label: string): boolean {
  if (!lastingItem) return false;
  const escaped = lastingItem.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z-])${escaped}(?:$|[^a-z-])`).test(label.toLowerCase());
}

export function lastingOn(lasting: readonly LastingNow[] | undefined, stat: string): number {
  return (lasting ?? []).filter((entry) => entry.stat === stat && !entry.off).reduce((sum, entry) => sum + entry.by, 0);
}

/**
 * The stat as tests and fights use it: the stored value with every lasting change in effect, never below
 * the system's floor (the floor of 2 applies to the effective Talent).
 */
export function effectiveStat(system: SystemDef, state: { stats: Record<string, number>; lasting?: readonly LastingNow[] }, stat: string): number {
  const value = state.stats[stat];
  if (value === undefined) throw new Error(`Missing stat ${stat}`);
  const by = lastingOn(state.lasting, stat);
  if (by === 0) return value;
  const def = system.stats.find((entry) => entry.id === stat);
  return Math.max(def?.min ?? Number.NEGATIVE_INFINITY, value + by);
}

/**
 * The single Wounds in a list of steps that armour could ignore, in order, as indexes into the list of every
 * such Wound. A Wound that ignores armour is never counted.
 */
export function armourWoundCount(effects: readonly Effect[]): number {
  return effects.reduce((sum, effect) => sum + (effect.op === "wound" && !effect.ignoresArmour ? effect.count : 0), 0);
}

/**
 * Steps with each Wound as its own step, and the ones in `ignored` (by their order among the Wounds armour can
 * ignore) marked to be ignored with armour.
 */
export function withIgnored(effects: readonly Effect[], ignored: readonly number[]): Effect[] {
  const out: Effect[] = [];
  let index = 0;
  for (const effect of effects) {
    if (effect.op !== "wound") {
      out.push(effect);
      continue;
    }
    for (let at = 0; at < effect.count; at += 1) {
      if (effect.ignoresArmour) out.push({ op: "wound", count: 1, ignoresArmour: true });
      else {
        out.push({ op: "wound", count: 1, ...(ignored.includes(index) ? { ignoreWithArmour: true } : {}) });
        index += 1;
      }
    }
  }
  return out;
}

/** P43: the parts of the sheet a result's steps can change. */
export function sheetBase(state: GameState): SheetBase {
  return structuredClone({
    stats: state.stats,
    gold: state.gold,
    items: state.items,
    keywords: state.keywords,
    ticks: state.ticks,
    armour: state.armour,
    lasting: state.lasting,
  });
}

/** Puts the base back on a copy of the state, keeping the Fortune spent since. */
export function fromBase(state: GameState, base: SheetBase, fortuneStat: string): GameState {
  const next = structuredClone(state);
  const fortune = next.stats[fortuneStat];
  const restored = structuredClone(base);
  next.stats = restored.stats;
  if (fortune !== undefined) next.stats[fortuneStat] = fortune;
  next.gold = restored.gold;
  next.items = restored.items;
  next.keywords = restored.keywords;
  next.ticks = restored.ticks;
  next.armour = restored.armour;
  next.lasting = restored.lasting;
  return next;
}
