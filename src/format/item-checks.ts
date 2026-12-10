import type { Book, Condition, Effect } from "./types";

/**
 * Follow-up 1: two checks on a built book's items, for the converter report and the tests.
 * `deadEnds`: sections with item routes where, with an empty sheet (no items, no gold, no weapon), every way on is
 * muted. `unsourcedGates`: item ids a gate needs that nothing in the book gives (a Take, a Buy or an arrival add).
 */
function emptySheetHolds(condition: Condition): boolean | null {
  switch (condition.op) {
    case "hasItem":
    case "hasWeapon":
      return false;
    case "goldAtLeast":
      return condition.value <= 0;
    case "not": {
      const inner = emptySheetHolds(condition.condition);
      return inner === null ? null : !inner;
    }
    case "any": {
      const parts = condition.conditions.map(emptySheetHolds);
      return parts.some((part) => part === true) ? true : parts.some((part) => part === null) ? null : false;
    }
    case "all": {
      const parts = condition.conditions.map(emptySheetHolds);
      return parts.some((part) => part === false) ? false : parts.some((part) => part === null) ? null : true;
    }
    default:
      // A keyword, a box or a stat: not about items, so not counted either way.
      return null;
  }
}

function itemIds(condition: Condition | undefined, out: Set<string>): Set<string> {
  if (!condition) return out;
  if (condition.op === "hasItem") out.add(condition.id);
  else if (condition.op === "not") itemIds(condition.condition, out);
  else if (condition.op === "any" || condition.op === "all") for (const part of condition.conditions) itemIds(part, out);
  return out;
}

export function deadEnds(book: Pick<Book, "sections">): string[] {
  const out: string[] = [];
  for (const section of book.sections) {
    const choices = section.choices ?? [];
    if (choices.length === 0 || !choices.some((choice) => itemIds(choice.when, new Set()).size > 0)) continue;
    // Every way on muted: each choice's gate is false with an empty sheet (an ungated choice is open).
    if (choices.every((choice) => choice.when !== undefined && emptySheetHolds(choice.when) === false)) out.push(section.id);
  }
  return out;
}

function given(effects: readonly Effect[] | undefined, out: Set<string>): void {
  for (const effect of effects ?? []) if (effect.op === "addItem") out.add(effect.id);
}

/** Gate ids with no source, each with the sections that gate on it. */
export function unsourcedGates(book: Pick<Book, "sections">): { id: string; gates: string[] }[] {
  const sources = new Set<string>();
  const gates = new Map<string, string[]>();
  const gate = (id: string, section: string) => gates.set(id, [...new Set([...(gates.get(id) ?? []), section])]);
  for (const section of book.sections) {
    for (const take of section.takes ?? []) sources.add(take.item.id);
    for (const offer of section.offers ?? []) given(offer.effects, sources);
    given(section.enter?.effects, sources);
    for (const choice of section.choices ?? []) {
      given(choice.effects, sources);
      for (const id of itemIds(choice.when, new Set())) gate(id, section.id);
    }
    for (const take of section.takes ?? []) if (take.needs) gate(take.needs.id, section.id);
    if (section.obstacle) gate(section.obstacle.item.id, section.id);
  }
  return [...gates.entries()].filter(([id]) => !sources.has(id)).map(([id, list]) => ({ id, gates: list })).sort((a, b) => a.id.localeCompare(b.id));
}
