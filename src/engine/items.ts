import type { Book, Drop, GameState, HereState, ItemSpec, NamedValue, Section, Session, SystemDef, Take, WeaponType } from "../format/types";
import { sectionMap } from "../format/validate";
import { ARMOUR_RATING, effectiveStat } from "./armour";
import { cloneState, emptyChanged, moreFor } from "./state";

/**
 * P44: items with counts, weight and value; the heavy limit (twice maximum Vitality, enforced on every Take,
 * Pick up and Buy); drops that remember their section; the weapon in use; and the Items here, Pick up again,
 * Eat here and either-or cards' actions. Each Take, Drop, Pick up, meal and pick is one undo step.
 */

const UNDO_LIMIT = 50;
const VITALITY = "vitality";
/** The ration's id, as the system's starting items name it. */
export const RATION = "ration";
/** Approved P31 weapon names, used for the unnamed weapon from creation. */
export const WEAPON_NAME: Record<WeaponType, string> = {
  "one-handed": "One-handed weapon",
  long: "Long weapon",
  "two-handed": "Two-handed weapon",
  ranged: "Ranged weapon",
};
/** Keys for the things a player carries that are not items. */
export const WEAPON_KEY = "@weapon";
export const SHIELD_KEY = "@shield";
export const ARMOUR_KEY = "@armour";

/** "Ration" → "Rations". Labels that already end in s stay. */
export function plural(label: string): string {
  return /s$/i.test(label) ? label : `${label}s`;
}

/** "Ration" for one, "Rations ×2" for more (the approved count form). */
export function countLabel(item: Pick<NamedValue, "label" | "count">): string {
  const count = item.count ?? 1;
  return count > 1 ? `${plural(item.label)} ×${count}` : item.label;
}

/** The article a live line uses: "a ration", "an amulet", or "the brass-framed mirror" for a named find. */
export function lowerName(label: string): string {
  return label.charAt(0).toLowerCase() + label.slice(1);
}

export function countOf(state: Pick<GameState, "items">, id: string): number {
  const item = state.items.find((entry) => entry.id === id);
  return item ? (item.count ?? 1) : 0;
}

/** One unit's weight: 0 while the item it can be dragged with is held (the rope exception). */
export function unitWeight(state: Pick<GameState, "items">, item: Pick<NamedValue, "heavy" | "drag">): number {
  const weight = item.heavy ?? 0;
  if (weight > 0 && item.drag && countOf(state, item.drag) > 0) return 0;
  return weight;
}

/** One thing that counts towards the heavy limit, for the Make room panel. */
export interface Carried {
  key: string;
  label: string;
  weight: number;
}

/**
 * Everything heavy on the sheet: the weapon from creation while in use, every heavy item (one row per unit, so a
 * pair can be dropped one at a time), the shield and worn armour. Weapons count as heavy items (§489's shape).
 */
export function heavyCarried(state: GameState): Carried[] {
  const list: Carried[] = [];
  if (state.weapon !== null && state.wielding === null) list.push({ key: WEAPON_KEY, label: WEAPON_NAME[state.weapon], weight: 1 });
  for (const item of state.items) {
    const weight = unitWeight(state, item);
    if (weight > 0) list.push({ key: item.id, label: item.label, weight });
  }
  if (state.shield) list.push({ key: SHIELD_KEY, label: "Shield", weight: 1 });
  if (state.armour) list.push({ key: ARMOUR_KEY, label: `${state.armour.kind.charAt(0).toUpperCase()}${state.armour.kind.slice(1)} armour`, weight: 1 });
  return list;
}

export function heavyCount(state: GameState): number {
  let total = state.weapon !== null && state.wielding === null ? 1 : 0;
  for (const item of state.items) total += unitWeight(state, item) * (item.count ?? 1);
  if (state.shield) total += 1;
  if (state.armour) total += 1;
  return total;
}

/** The heavy limit: twice maximum Vitality. */
export function heavyLimit(system: SystemDef, state: GameState): number {
  const def = system.stats.find((stat) => stat.id === VITALITY);
  const max = Math.min(def?.max ?? 0, state.maxima[VITALITY] ?? def?.max ?? 0);
  return max * 2;
}

/** The weight a thing would add to the sheet now. Armour replaces worn armour; a second shield adds nothing. */
export function addedWeight(state: GameState, spec: ItemSpec): number {
  if (spec.armour) return state.armour ? 0 : 1;
  if (spec.shield) return state.shield ? 0 : 1;
  return unitWeight(state, spec) * (spec.count ?? 1);
}

/** Over the limit with this much more: how many heavy items now, the limit, the count after, and how many to drop. */
export interface RoomNeed {
  now: number;
  limit: number;
  after: number;
  drop: number;
}

export function roomNeeded(system: SystemDef, state: GameState, weight: number): RoomNeed | null {
  if (weight <= 0) return null;
  const now = heavyCount(state);
  const limit = heavyLimit(system, state);
  const after = now + weight;
  return after > limit ? { now, limit, after, drop: after - limit } : null;
}

/** Puts an item on the sheet. A held id adds to its count. The first weapon while Weapon is None is the one in use. */
export function addToSheet(state: GameState, spec: ItemSpec): void {
  if (spec.armour) {
    state.armour = { kind: spec.armour, left: ARMOUR_RATING[spec.armour] };
    return;
  }
  if (spec.shield) {
    state.shield = true;
    return;
  }
  const count = spec.count ?? 1;
  const held = state.items.find((item) => item.id === spec.id);
  if (held) {
    const total = (held.count ?? 1) + count;
    if (total > 1) held.count = total;
  } else {
    const { count: _count, armour: _armour, shield: _shield, ...rest } = spec;
    state.items.push({ ...rest, ...(count > 1 ? { count } : {}) });
  }
  rearm(state);
}

/** Takes `amount` (or all) of an item off the sheet. Returns how many went. The weapon in use going leaves None. */
export function removeFromSheet(state: GameState, id: string, amount: number | "all" = "all"): number {
  const item = state.items.find((entry) => entry.id === id);
  if (!item) return 0;
  const held = item.count ?? 1;
  const moved = amount === "all" ? held : Math.min(held, amount);
  const left = held - moved;
  if (left <= 0) {
    state.items = state.items.filter((entry) => entry !== item);
    if (state.wielding === id) {
      state.wielding = null;
      state.weapon = null;
      rearm(state);
    }
  } else if (left === 1) delete item.count;
  else item.count = left;
  return moved;
}

/** P44: with Weapon None, the first weapon on the sheet becomes the one in use. */
export function rearm(state: GameState): void {
  if (state.weapon !== null) return;
  const first = state.items.find((item) => item.weapon);
  if (first?.weapon) {
    state.weapon = first.weapon;
    state.wielding = first.id;
  }
}

/** The weapon in use, by name: the item's label, or the type for the unnamed weapon from creation. "" for None. */
export function weaponInUse(state: Pick<GameState, "weapon" | "wielding" | "items">): string {
  if (state.weapon === null) return "";
  const item = state.wielding ? state.items.find((entry) => entry.id === state.wielding) : undefined;
  return item?.label ?? WEAPON_NAME[state.weapon];
}

/** P44: the weapon in use is lost (§517's shape). The shield stays. */
export function loseWeapon(state: GameState): string {
  const label = weaponInUse(state);
  if (state.weapon === null) return "";
  if (state.wielding) {
    const id = state.wielding;
    state.wielding = null;
    state.weapon = null;
    removeFromSheet(state, id, 1);
  }
  state.weapon = null;
  state.wielding = null;
  return label;
}

function commit(session: Session, state: GameState): Session {
  return { bookId: session.bookId, state, undo: [...session.undo, cloneState(session.state)].slice(-UNDO_LIMIT) };
}

function requireSection(book: Book, id: string): Section {
  const section = sectionMap(book).get(id);
  if (!section) throw new Error(`Unknown section ${id}`);
  return section;
}

/** This visit's record, made on first use. */
function hereFor(state: GameState): HereState {
  if (state.here && state.here.sectionId === state.sectionId) return state.here;
  state.here = { sectionId: state.sectionId, taken: [], events: [] };
  return state.here;
}

export function takenHere(state: GameState, section: Section): string[] {
  return state.here?.sectionId === section.id ? state.here.taken : [];
}

/** Why a Take row can't be taken now. Null when it can. */
export type TakeBlock =
  | { kind: "taken" }
  | { kind: "other"; label: string }
  | { kind: "needs"; label: string }
  | { kind: "room"; room: RoomNeed; weight: number };

export function takeBlock(system: SystemDef, state: GameState, section: Section, row: Take): TakeBlock | null {
  const taken = takenHere(state, section);
  if (taken.includes(row.id)) return { kind: "taken" };
  if (row.group) {
    const other = (section.takes ?? []).find((entry) => entry.group === row.group && entry.id !== row.id && taken.includes(entry.id));
    if (other) return { kind: "other", label: other.item.label };
  }
  if (row.needs && countOf(state, row.needs.id) === 0) return { kind: "needs", label: row.needs.label };
  const weight = addedWeight(state, row.item) - (row.needs ? unitWeight(state, state.items.find((item) => item.id === row.needs?.id) ?? {}) : 0);
  const room = roomNeeded(system, state, weight);
  return room ? { kind: "room", room, weight } : null;
}

/** P44: the required Take rows not taken yet (an either-or group counts as taken once one row is). */
export function takesPending(section: Section, state: GameState): Take[] {
  const taken = takenHere(state, section);
  const rows = section.takes ?? [];
  return rows.filter((row) => row.required && !taken.includes(row.id) && !(row.group && rows.some((entry) => entry.group === row.group && taken.includes(entry.id))));
}

/** P44: the section lowers a maximum on arrival (the generic over-the-limit rule). */
export function lowersMax(section: Section): boolean {
  return (section.enter?.effects ?? []).some((effect) => effect.op === "adjustMax" && effect.by < 0);
}

/** Why every way on is muted on this section now. Null when the ways on are open. */
export type WaysBlock = { kind: "take" } | { kind: "lose" } | { kind: "room"; now: number; limit: number };

export function waysOnBlock(system: SystemDef, section: Section, state: GameState): WaysBlock | null {
  if (state.sectionId !== section.id || state.forced) return null;
  if (takesPending(section, state).length > 0) return { kind: "take" };
  if (section.loseOne) {
    const options = section.loseOne.options;
    // Follow-up 2: with nothing of either to lose, the ways on stay open.
    if (!options.some((option) => takenHere(state, section).includes(option.id)) && options.some((option) => loseOpen(state, option.effect))) return { kind: "lose" };
  }
  if (lowersMax(section)) {
    const now = heavyCount(state);
    const limit = heavyLimit(system, state);
    if (now > limit) return { kind: "room", now, limit };
  }
  return null;
}

/** P44, Take: one Items here row onto the sheet, with the heavy check. One undo step. */
export function takeRow(session: Session, book: Book, system: SystemDef, rowId: string): Session {
  const section = requireSection(book, session.state.sectionId);
  const row = (section.takes ?? []).find((entry) => entry.id === rowId);
  if (!row) throw new Error("That item is not here.");
  if (session.state.forced || session.state.pending) throw new Error("Finish the current action first.");
  if (takeBlock(system, session.state, section, row)) throw new Error("That item can't be taken now.");
  const state = cloneState(session.state);
  const before = heavyCount(state);
  const armed = state.weapon !== null;
  if (row.needs) removeFromSheet(state, row.needs.id, 1);
  addToSheet(state, row.item);
  // Follow-up 2, §85's shape: the change that lasts while the item is used starts with the Take, once.
  let lasting: [number, number] | undefined;
  const step = row.lasting;
  if (step && !state.lasting.some((entry) => entry.id === step.id)) {
    const had = effectiveStat(system, state, step.stat);
    state.lasting = [...state.lasting, { id: step.id, stat: step.stat, by: step.by, endsAt: Array.isArray(step.endsAt) ? [...step.endsAt] : "manual", label: step.label, ...(step.item ? { item: step.item } : {}), from: state.sectionId }];
    lasting = [had, effectiveStat(system, state, step.stat)];
  }
  const here = hereFor(state);
  here.taken.push(row.id);
  here.events.push({ kind: "take", row: row.id, heavy: [before, heavyCount(state)], ...(!armed && state.weapon !== null ? { weapon: true as const } : {}), ...(lasting ? { lasting } : {}) });
  if (row.advantage) {
    // Follow-up 1: an item that grants Advantage says so when it is taken, as the arrival add did.
    const changed = state.changed && state.changed.sectionId === state.sectionId ? state.changed : emptyChanged(state.sectionId);
    if (!changed.notes.includes("advantageNotApplied")) changed.notes.push("advantageNotApplied");
    state.changed = changed;
  }
  if (row.handTo) {
    // §107's shape: the item is handed on as soon as it is carried there.
    removeFromSheet(state, row.item.id, row.item.count ?? 1);
    const changed = state.changed && state.changed.sectionId === state.sectionId ? state.changed : emptyChanged(state.sectionId);
    const more = moreFor(changed);
    more.handed = [...(more.handed ?? []), { label: row.item.label, to: row.handTo }];
    state.changed = changed;
  }
  return commit(session, state);
}

/** P44, Drop: one heavy thing off the sheet, remembered with this section. `row` is the row it made room for. */
export function dropThing(session: Session, book: Book, key: string, row?: string): Session {
  requireSection(book, session.state.sectionId);
  if (session.state.forced || session.state.pending) throw new Error("Finish the current action first.");
  const state = cloneState(session.state);
  const before = heavyCount(state);
  const carried = heavyCarried(state).find((entry) => entry.key === key);
  if (!carried) throw new Error("That is not carried.");
  let item: NamedValue;
  if (key === WEAPON_KEY && state.weapon !== null) {
    item = { id: `weapon-${state.weapon}`, label: WEAPON_NAME[state.weapon], weapon: state.weapon, heavy: 1 };
    state.weapon = null;
    rearm(state);
  } else if (key === SHIELD_KEY) {
    item = { id: "shield", label: "Shield", shield: true, heavy: 1 };
    state.shield = false;
  } else if (key === ARMOUR_KEY && state.armour) {
    item = { id: `armour-${state.armour.kind}`, label: carried.label, armour: { ...state.armour }, heavy: 1 };
    state.armour = null;
  } else {
    const held = state.items.find((entry) => entry.id === key);
    if (!held) throw new Error("That is not carried.");
    const { count: _count, ...one } = held;
    item = one;
    removeFromSheet(state, key, 1);
  }
  const drop: Drop = { id: `d${dropSerial(state)}`, at: state.sectionId, item };
  state.drops = [...state.drops, drop].slice(-40);
  hereFor(state).events.push({ kind: "drop", label: carried.label, heavy: [before, heavyCount(state)], ...(row ? { row } : {}) });
  return commit(session, state);
}

function dropSerial(state: GameState): number {
  return state.drops.reduce((max, drop) => Math.max(max, Number(drop.id.slice(1)) || 0), 0) + 1;
}

/** P44: the drops this section lets the player pick up again. */
export function dropsHere(section: Section, state: GameState): Drop[] {
  const from = section.pickUp ?? [];
  return state.drops.filter((drop) => from.includes(drop.at));
}

/** The weight a dropped thing would add back. */
export function dropWeight(state: GameState, drop: Drop): number {
  if (drop.item.armour) return state.armour ? 0 : 1;
  if (drop.item.shield) return state.shield ? 0 : 1;
  if (drop.item.weapon && !state.items.some((item) => item.weapon) && state.weapon === null && drop.item.id.startsWith("weapon-")) return 1;
  return unitWeight(state, drop.item);
}

/** P44, Pick up: a dropped thing back onto the sheet, with the same heavy check. One undo step. */
export function pickUp(session: Session, book: Book, system: SystemDef, dropId: string): Session {
  const section = requireSection(book, session.state.sectionId);
  const drop = dropsHere(section, session.state).find((entry) => entry.id === dropId);
  if (!drop) throw new Error("That is not here.");
  if (session.state.forced || session.state.pending) throw new Error("Finish the current action first.");
  if (roomNeeded(system, session.state, dropWeight(session.state, drop))) throw new Error("Make room first.");
  const state = cloneState(session.state);
  const before = heavyCount(state);
  const armed = state.weapon !== null;
  state.drops = state.drops.filter((entry) => entry.id !== dropId);
  const item = drop.item;
  if (item.armour) state.armour = { ...item.armour };
  else if (item.shield) state.shield = true;
  else if (item.weapon && item.id.startsWith("weapon-") && state.weapon === null) {
    state.weapon = item.weapon;
    state.wielding = null;
  } else {
    const { armour: _armour, shield: _shield, ...rest } = item;
    addToSheet(state, { ...rest, label: rest.label });
  }
  hereFor(state).events.push({ kind: "pickUp", label: item.label, heavy: [before, heavyCount(state)], row: dropId, ...(!armed && state.weapon !== null ? { weapon: true as const } : {}) });
  return commit(session, state);
}

/** P44, Eat here: why Eat a ration is muted, every reason. Empty when the ration can be eaten. */
export function eatBlocks(system: SystemDef, state: GameState): ("noRations" | "full" | "eaten")[] {
  const blocks: ("noRations" | "full" | "eaten")[] = [];
  if (state.here?.sectionId === state.sectionId && state.here.ate) return ["eaten"];
  if (countOf(state, RATION) === 0) blocks.push("noRations");
  const def = system.stats.find((stat) => stat.id === VITALITY);
  const max = Math.min(def?.max ?? 0, state.maxima[VITALITY] ?? def?.max ?? 0);
  if ((state.stats[VITALITY] ?? 0) >= max) blocks.push("full");
  return blocks;
}

/** P44, Eat a ration: one ration for 1 Vitality, once here. One undo step. */
export function eatRation(session: Session, book: Book, system: SystemDef): Session {
  const section = requireSection(book, session.state.sectionId);
  if (!section.eat) throw new Error("There is nothing to eat here.");
  if (session.state.forced || session.state.pending) throw new Error("Finish the current action first.");
  if (eatBlocks(system, session.state).length > 0) throw new Error("You can't eat here now.");
  const state = cloneState(session.state);
  const rations = countOf(state, RATION);
  const vitality = state.stats[VITALITY] ?? 0;
  removeFromSheet(state, RATION, 1);
  state.stats[VITALITY] = vitality + 1;
  hereFor(state).ate = { rations: [rations, rations - 1], vitality: [vitality, vitality + 1] };
  return commit(session, state);
}

/** P44: picks one row of an either-or loss on arrival (§178's shape). One undo step. */
export function loseOne(session: Session, book: Book, system: SystemDef, optionId: string): Session {
  const section = requireSection(book, session.state.sectionId);
  const option = section.loseOne?.options.find((entry) => entry.id === optionId);
  if (!option) throw new Error("That is not offered here.");
  if (section.loseOne?.options.some((entry) => takenHere(session.state, section).includes(entry.id))) throw new Error("One is already lost.");
  if (!loseOpen(session.state, option.effect)) throw new Error("You have none to lose.");
  const state = cloneState(session.state);
  if (option.effect.op === "removeItem") removeFromSheet(state, option.effect.id, option.effect.amount ?? 1);
  else if (option.effect.op === "adjustGold") state.gold = Math.max(0, state.gold + option.effect.by);
  void system;
  const here = hereFor(state);
  here.taken.push(option.id);
  here.events.push({ kind: "lose", row: option.id });
  return commit(session, state);
}

/** P44: an either-or loss row can be picked while the player has something of it to lose. */
export function loseOpen(state: GameState, effect: { op: string; id?: string; by?: number }): boolean {
  if (effect.op === "removeItem" && effect.id) return countOf(state, effect.id) > 0;
  if (effect.op === "adjustGold") return state.gold > 0;
  return true;
}

/** P44: treasure on the sheet (the Treasure list), in order. */
export function treasureHeld(state: GameState): NamedValue[] {
  return state.items.filter((item) => item.treasure !== undefined);
}

/** P44, Use this weapon: another weapon on the sheet becomes the one in use. The unnamed weapon stays carried. */
export function useWeapon(session: Session, id: string): Session {
  const item = session.state.items.find((entry) => entry.id === id);
  if (!item?.weapon || session.state.wielding === id) return session;
  if (session.state.pending) throw new Error("Finish the current action first.");
  const state = cloneState(session.state);
  if (state.weapon !== null && state.wielding === null) {
    const spare = `weapon-${state.weapon}`;
    if (!state.items.some((entry) => entry.id === spare)) state.items.push({ id: spare, label: WEAPON_NAME[state.weapon], weapon: state.weapon, heavy: 1 });
  }
  state.weapon = item.weapon;
  state.wielding = id;
  return commit(session, state);
}
