import type { Condition, GameState, ItemSpec, NamedValue, Offer, PaidLast, WeaponType } from "../format/types";
import { conditionHolds } from "../engine/state";
import { countOf, plural, type RoomNeed } from "../engine/items";
import { heavyTag, lowerFirst, WEAPON_TEXT, type ReasonText } from "./wording";

/**
 * P44: the words of the Items here, Pick up again, Make room, Buy and sell here, Eat here and either-or cards,
 * the item gates' reasons, the weapon lines and dev mode. Names and numbers are bold, as in P41's reasons.
 */

/** Plain text and bold names in turn. */
export type Part = string | { b: string };

/** Folds parts into a reason line with every bold part as a name. */
export function partsReason(parts: readonly Part[]): ReasonText {
  const reason: ReasonText = { lead: "", name: "", tail: "" };
  const more: { name: string; tail: string }[] = [];
  for (const part of parts) {
    if (typeof part === "string") {
      const last = more[more.length - 1];
      if (last) last.tail += part;
      else if (reason.name) reason.tail += part;
      else reason.lead += part;
    } else if (!reason.name) reason.name = part.b;
    else more.push({ name: part.b, tail: "" });
  }
  return more.length > 0 ? { ...reason, more } : reason;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function signed(by: number): string {
  return by > 0 ? `+${by}` : `−${Math.abs(by)}`;
}

export const ITEMS_HERE_TITLE = "Items here";
export const ITEMS_HERE_NOTE = "Take every item the text gives you. Saved as you go. Undo turn takes it back.";
export const TAKE_FIRST = "Take the item first.";
export const PICK_UP_TITLE = "Pick up again";
export const EAT_TITLE = "Eat here";
export const EAT_NOTE = "One ration here. Saved as you go. Undo turn takes it back.";
export const EAT_BUTTON = "Eat a ration";
export const EATEN_BUTTON = "Eaten here";
export const LOSE_TITLE = "Lose one";
/** Follow-up 1 (Ares approved): the note until the player has chosen; it goes once they have. */
export const LOSE_NOTE = "Pick one to lose.";
export const LOSE_FIRST = "Pick what you lose first.";
export const HELD_NOTE = "Its effect isn't applied yet.";
export const NO_WEAPON_LINE: ReasonText = { lead: "", name: "No weapon:", tail: " −1 on every round until you have a weapon." };
export const BACK_TO_NORMAL = "Fights are back to normal.";

/** The row's name: "Vault riches (treasure, 50 gold)". */
export function takeName(item: ItemSpec | NamedValue): string {
  if (item.treasure !== undefined) return `${item.label} (treasure, ${item.treasure} gold)`;
  if ("armour" in item && typeof item.armour === "string") return `${capital(item.armour)} armour`;
  return (item.count ?? 1) > 1 ? `${plural(item.label)} ×${item.count}` : item.label;
}

/** What a Take row adds: "Adds the vault riches to your treasure." */
export function takeGives(item: ItemSpec): string {
  if (item.armour) return `You wear ${capital(item.armour)} armour at full protection.`;
  if (item.shield) return "Adds a shield.";
  const count = item.count ?? 1;
  const what = count > 1 ? `${count} ${lowerFirst(plural(item.label))}` : `the ${lowerFirst(item.label)}`;
  return `Adds ${what} to your ${item.treasure !== undefined ? "treasure" : "items"}.`;
}

/** The weight tag beside a name: "heavy", "heavy ×2", or "" when it weighs nothing. */
export function weightTag(weight: number): string {
  return weight > 0 ? heavyTag(weight) : "";
}

/** "Heavy items 6 of 6; taking the vault riches (heavy) would make 7. Drop 1 heavy first." */
export function roomReason(verb: "taking" | "picking up" | "buying", label: string, weight: number, room: RoomNeed): ReasonText {
  return partsReason([
    "Heavy items ",
    { b: `${room.now} of ${room.limit}` },
    `; ${verb} the ${lowerFirst(label)} (${heavyTag(weight)}) would make `,
    { b: String(room.after) },
    ". Drop ",
    { b: String(room.drop) },
    " heavy first.",
  ]);
}

/** §107's shape, with the item that drags it on the sheet. */
export function dragLine(dragLabel: string): string {
  return `Your ${lowerFirst(dragLabel)} lets you drag it along. It doesn't count towards your heavy limit.`;
}

export function weaponName(type: WeaponType): string {
  return WEAPON_TEXT[type].name;
}

/** "Weapon None → One-handed. Fights are back to normal." */
export function rearmedParts(type: WeaponType): Part[] {
  return [{ b: `Weapon None → ${weaponName(type).replace(/ weapon$/, "")}` }, `. ${BACK_TO_NORMAL}`];
}

/** "You take the brass-framed mirror." or, for treasure, "You take the vault riches: Vault riches added (treasure, 50 gold, heavy). Heavy items 5 → 6." */
export function takeLine(item: ItemSpec, heavy: [number, number], rearmed: WeaponType | null, verb = "take", lasting?: LastingTaken): ReasonText {
  const name = lowerFirst((item.count ?? 1) > 1 ? `${item.count} ${plural(item.label)}` : item.label);
  const parts: Part[] = [];
  if (item.treasure !== undefined) {
    const tags = ["treasure", `${item.treasure} gold`, ...((item.heavy ?? 0) > 0 ? [heavyTag(item.heavy ?? 0)] : [])];
    parts.push(`You ${verb} the ${name}: `, { b: `${item.label} added` }, ` (${tags.join(", ")}).`);
  } else parts.push(`You ${verb} the ${name}.`);
  if (heavy[0] !== heavy[1]) parts.push(" Heavy items ", { b: `${heavy[0]} → ${heavy[1]}` }, ".");
  if (rearmed) parts.push(" ", ...rearmedParts(rearmed));
  if (lasting) parts.push(" ", ...lastingTakeParts(lasting));
  return partsReason(parts);
}

/** Follow-up 2: a change that lasts while the item is used, as its Take starts it (§85's shape). */
export type LastingTaken = { statName: string; by: number; label: string; now?: [number, number] };

/** "Talent −1 while you use the marsh-glim" on the row; with `now`, ": Talent 9 → 8." after the Take. */
export function lastingTakeParts(lasting: LastingTaken): Part[] {
  const parts: Part[] = [{ b: `${lasting.statName} ${signed(lasting.by)}` }, ` ${lasting.label}`];
  if (lasting.now) parts.push(": ", { b: `${lasting.statName} ${lasting.now[0]} → ${lasting.now[1]}` });
  parts.push(".");
  return parts;
}

/** The row's plain line before the Take: "Talent −1 while you use the marsh-glim." */
export function lastingTakeText(lasting: LastingTaken): string {
  return lastingTakeParts(lasting).map((part) => (typeof part === "string" ? part : part.b)).join("");
}

/** "You drop the lantern: Heavy items 6 → 5." */
export function dropLine(label: string, heavy: [number, number]): ReasonText {
  return partsReason([`You drop the ${lowerFirst(label)}: Heavy items `, { b: `${heavy[0]} → ${heavy[1]}` }, "."]);
}

/** Make room panel. */
export function makeRoomTitle(label: string): string {
  return label ? `Make room for the ${lowerFirst(label)}` : "Make room";
}

export function makeRoomNote(now: number, limit: number, drop: number): ReasonText {
  return partsReason(["Heavy items ", { b: `${now} of ${limit}` }, ". Drop ", { b: String(drop) }, " heavy to make room."]);
}

/** The ways on while a lowered maximum leaves the player over the limit. */
export function overLimitReason(now: number, limit: number): ReasonText {
  return partsReason(["Make room first. Heavy items ", { b: `${now} of ${limit}` }, "; drop ", { b: String(now - limit) }, " heavy."]);
}

/** "You dropped these at §107." */
export function droppedAtLine(sections: readonly string[]): string {
  const list = sections.map((id) => `§${id}`);
  const joined = list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
  return `You dropped these at ${joined}.`;
}

/** Shop card title: Buy and sell here where treasure sells, Buy here with Buy rows, else P43's Pay here. */
export function shopTitle(offers: readonly Offer[], sells: boolean): string {
  if (sells) return "Buy and sell here";
  return offers.some((offer) => offer.buy) ? "Buy here" : "Pay here";
}

export function shopNote(offers: readonly Offer[], sells: boolean): string {
  const buys = offers.some((offer) => offer.buy);
  const pays = offers.some((offer) => !offer.buy);
  if (!buys && !sells) return "Saved as you go. Undo turn takes back every payment made here.";
  const what = [buys ? "purchase" : "", sells ? "sale" : "", pays ? "payment" : ""].filter(Boolean);
  const list = what.length === 1 ? what[0] : `${what.slice(0, -1).join(", ")} and ${what[what.length - 1]}`;
  return `Saved as you go. Undo turn takes back every ${list} made here.`;
}

/** "Adds 1 ration · 5 gold" or "Adds a short spear · 25 gold" (P45: the price follows a middot, no full stop). */
export function buyGives(offer: Offer): string {
  const wear = offer.effects.find((effect) => effect.op === "wear");
  const price = priceText(offer.price);
  if (wear?.op === "wear") return `${capital(wear.kind)} armour, worn at full protection · ${price}`;
  if (offer.effects.some((effect) => effect.op === "addShield")) return `Adds a shield · ${price}`;
  const item = offer.effects.find((effect) => effect.op === "addItem");
  if (item?.op !== "addItem") return price;
  const count = item.count ?? 1;
  const what = item.count !== undefined ? `${count} ${lowerFirst(count > 1 ? plural(item.label) : item.label)}` : `${/^[aeiou]/i.test(item.label) ? "an" : "a"} ${lowerFirst(item.label)}`;
  return `Adds ${what} · ${price}${item.held ? `. ${HELD_NOTE}` : ""}`;
}

/** P45: "5 gold", or "free" for a price of 0. */
function priceText(price: number): string {
  return price > 0 ? `${price} gold` : "free";
}

/** P45: the button names the action; the price stays in the row text. Buy, Repair (paid or free), Restore. */
export function offerButton(offer: Offer): string {
  if (offer.buy) return "Buy";
  if (offer.effects.some((effect) => effect.op === "armourRepair")) return "Repair";
  if (offer.effects.some((effect) => (effect.op === "adjustStat" && effect.by > 0) || effect.op === "restoreMax")) return "Restore";
  return offer.price > 0 ? "Pay" : "Take";
}

/** P45: "Restores 1 Vitality · 5 gold" or "Your armour goes back to full protection · free". */
export function withPrice(gives: string, price: number): string {
  return `${gives.replace(/\.$/, "")} · ${priceText(price)}`;
}

/** P46 (Ares: Minimal): a Sell row reads "Sells for N gold", without a trailing full stop. */
export function sellGives(item: NamedValue): string {
  return `Sells for ${item.treasure ?? 0} gold`;
}

/** "You pay 5 gold and take a ration: Gold 12 → 7, Rations 1 → 2." */
export function boughtLine(offer: Offer, last: PaidLast): ReasonText {
  const item = offer.effects.find((effect) => effect.op === "addItem");
  const wear = offer.effects.find((effect) => effect.op === "wear");
  const label = item?.op === "addItem" ? item.label : wear?.op === "wear" ? `${capital(wear.kind)} armour` : "Shield";
  const article = item?.op === "addItem" && item.count !== undefined ? "a" : /^[aeiou]/i.test(label) ? "an" : "a";
  const parts: Part[] = [`You pay ${last.gold[0] - last.gold[1]} gold and take ${article} ${lowerFirst(label)}: `, { b: `Gold ${last.gold[0]} → ${last.gold[1]}` }];
  if (item?.op === "addItem" && item.count !== undefined) parts.push(", ", { b: `${plural(item.label)} ${last.count[0]} → ${last.count[1]}` });
  if (last.weapon) parts.push(", ", ...rearmedParts(last.weapon));
  else parts.push(".");
  return partsReason(parts);
}

/** "You sell the reed armband for 20 gold: Gold 7 → 27." */
export function soldLine(label: string, value: number, gold: [number, number]): ReasonText {
  return partsReason([`You sell the ${lowerFirst(label)} for ${value} gold: `, { b: `Gold ${gold[0]} → ${gold[1]}` }, "."]);
}

/** Eat here: "You eat a ration: Rations 2 → 1, Vitality 2 → 3." */
export function ateLine(rations: [number, number], vitality: [number, number]): ReasonText {
  return partsReason(["You eat a ration: ", { b: `Rations ${rations[0]} → ${rations[1]}` }, ", ", { b: `Vitality ${vitality[0]} → ${vitality[1]}` }, "."]);
}

/** "You have no rations, and Vitality is already at its maximum, 3." */
export function eatWhy(blocks: readonly ("noRations" | "full" | "eaten")[], max: number): ReasonText | null {
  const none = blocks.includes("noRations");
  const full = blocks.includes("full");
  if (none && full) return partsReason(["You have ", { b: "no rations" }, ", and ", { b: "Vitality" }, ` is already at its maximum, ${max}.`]);
  if (none) return partsReason(["You have ", { b: "no rations" }, "."]);
  if (full) return partsReason([{ b: "Vitality" }, ` is already at its maximum, ${max}.`]);
  return null;
}

/** Changed here for §517's shape. */
export function weaponLostParts(label: string, shield: boolean): Part[] {
  return [{ b: "Weapon lost" }, `: ${label} crossed off. You fight at −1 until you have a weapon again.${shield ? " Your shield stays." : ""}`];
}

/** The sheet's Items part: "Heavy items 3 of 6". */
export function heavyLine(count: number, limit: number): ReasonText {
  return partsReason(["Heavy items ", { b: `${count} of ${limit}` }]);
}

/** The sheet's Treasure line: "Treasure: Reed armband (20)". */
export function treasureLine(items: readonly NamedValue[]): string {
  return `Treasure: ${items.map((item) => `${item.label}${(item.count ?? 1) > 1 ? ` ×${item.count}` : ""} (${item.treasure ?? 0})`).join(", ")}`;
}

/** One item check that fails, and what is held, for a reason and a dev flag. */
export type RouteFact =
  | { kind: "gold"; have: number; need: number }
  | { kind: "item"; label: string; count: number; have: number }
  | { kind: "weapon" }
  | { kind: "either"; labels: string[] }
  | { kind: "held"; label: string }
  | { kind: "goldEnough"; have: number; under: number }
  | { kind: "keyword"; label: string }
  | { kind: "box"; label: string }
  | { kind: "other" };

/** Every check of a condition that fails now, in printed order. */
export function routeFacts(condition: Condition, state: GameState, keywordLabel: (id: string) => string = (id) => id, tickLabel: (id: string) => string = (id) => id): RouteFact[] {
  if (conditionHolds(condition, state)) return [];
  switch (condition.op) {
    case "goldAtLeast":
      return [{ kind: "gold", have: state.gold, need: condition.value }];
    case "hasItem":
      return [{ kind: "item", label: condition.label ?? condition.id, count: condition.count ?? 1, have: countOf(state, condition.id) }];
    case "hasWeapon":
      return [{ kind: "weapon" }];
    case "keyword":
      return [{ kind: "keyword", label: condition.label ?? keywordLabel(condition.id) }];
    case "ticked":
      return [{ kind: "box", label: tickLabel(condition.id) }];
    case "any": {
      const labels = condition.conditions.map((entry) => (entry.op === "hasItem" ? (entry.label ?? entry.id) : "")).filter(Boolean);
      if (labels.length === 0) return [];
      return [{ kind: "either", labels }];
    }
    case "not": {
      const inner = condition.condition;
      if (inner.op === "hasItem") return [{ kind: "held", label: inner.label ?? inner.id }];
      // P45: "neither of these items": each one held is named.
      if (inner.op === "any" && inner.conditions.every((entry) => entry.op === "hasItem")) {
        return inner.conditions.flatMap((entry) => (entry.op === "hasItem" && conditionHolds(entry, state) ? [{ kind: "held" as const, label: entry.label ?? entry.id }] : []));
      }
      if (inner.op === "goldAtLeast") return [{ kind: "goldEnough", have: state.gold, under: inner.value }];
      return [{ kind: "other" }];
    }
    case "all":
      return condition.conditions.flatMap((entry) => routeFacts(entry, state, keywordLabel, tickLabel));
    default:
      return [{ kind: "other" }];
  }
}

/** True when a condition is a sheet check P44 names in full (items, gold, a weapon), as gates and negative routes. */
export function isItemGate(condition: Condition | undefined): boolean {
  if (!condition) return false;
  switch (condition.op) {
    case "hasItem":
    case "hasWeapon":
      return true;
    case "any":
      // P49: an any of a passed test or a cast (§225's shape) is not an item gate.
      return condition.conditions.some((entry) => isItemGate(entry));
    case "not":
      return condition.condition.op === "hasItem" || condition.condition.op === "goldAtLeast" || (condition.condition.op === "any" && isItemGate(condition.condition));
    case "all":
      return condition.conditions.some((entry) => isItemGate(entry));
    default:
      return false;
  }
}

function itemNeed(fact: { label: string; count: number }): Part[] {
  return fact.count > 1 ? [`${fact.count} `, { b: plural(fact.label) }] : ["the ", { b: fact.label }];
}

/**
 * Why an item gate is muted, every failing check: "You have 12 gold and need 50, and you don't have the glass of
 * marsh-oil." Two items missing: "… you have neither the X nor the Y." No weapon: "… and you carry no weapon to
 * work on." A route for having both items and too little gold: "You don't have the X; this is for when you have
 * both items and too little gold." A negative route: "You have the bronze feather, so this route is for when you
 * don't."
 */
export function routeReason(facts: readonly RouteFact[], condition?: Condition): ReasonText {
  const shortRoute = condition ? hasNotGold(condition) : false;
  const items = facts.filter((fact): fact is Extract<RouteFact, { kind: "item" }> => fact.kind === "item");
  const held = facts.find((fact): fact is Extract<RouteFact, { kind: "held" }> => fact.kind === "held");
  const rich = facts.find((fact): fact is Extract<RouteFact, { kind: "goldEnough" }> => fact.kind === "goldEnough");
  if (condition && (condition.op === "all" || condition.op === "not") && condition.chain) return chainReason(facts);
  if (held) return partsReason(["You have the ", { b: held.label }, ", so this route is for when you don't."]);
  if (shortRoute && items.length > 0) {
    return partsReason(["You don't have ", ...joinItems(items, "or"), "; this is for when you have both items and too little gold."]);
  }
  if (rich) return partsReason(["You have ", { b: String(rich.have) }, " gold; this is for when you have both items and too little gold."]);
  const clauses: Part[][] = [];
  let itemsPlaced = false;
  for (const fact of facts) {
    if (fact.kind === "item") {
      if (itemsPlaced) continue;
      itemsPlaced = true;
      const first = items[0];
      if (items.length === 1 && first) clauses.push(["you don't have ", ...itemNeed(first)]);
      else if (items.length === 2) clauses.push(["you have neither ", ...joinItems(items, "nor")]);
      else clauses.push(["you don't have ", ...joinItems(items, "or")]);
    } else if (fact.kind === "gold") clauses.push(["you have ", { b: String(fact.have) }, " gold and need ", { b: String(fact.need) }]);
    else if (fact.kind === "keyword") clauses.push(["you don't have the keyword ", { b: fact.label }]);
    else if (fact.kind === "box") clauses.push(["the ", { b: fact.label.replace(/\s+box$/i, "") }, " box is not ticked"]);
    else if (fact.kind === "either") clauses.push(["you have neither ", ...joinItems(fact.labels.map((label) => ({ label, count: 1 })), "nor")]);
    else if (fact.kind === "weapon") clauses.push(["you carry no weapon to work on"]);
  }
  if (clauses.length === 0) return partsReason(["Not available with what you carry."]);
  const parts: Part[] = [];
  clauses.forEach((clause, index) => {
    if (index > 0) parts.push(index === clauses.length - 1 ? ", and " : ", ");
    const [first, ...rest] = clause;
    parts.push(index === 0 && typeof first === "string" ? capital(first) : (first ?? ""), ...rest);
  });
  parts.push(".");
  return partsReason(parts);
}

/**
 * P45: a later route of a chain of item routes names each check that fails: the chain's earlier items held ("You
 * have the X." or "You have the X and the Y.") and this route's items missing ("Needs the Z.").
 */
function chainReason(facts: readonly RouteFact[]): ReasonText {
  const held = facts.filter((fact): fact is Extract<RouteFact, { kind: "held" }> => fact.kind === "held").map((fact) => ({ label: fact.label, count: 1 }));
  const needs = facts.filter((fact): fact is Extract<RouteFact, { kind: "item" }> => fact.kind === "item");
  const and = (items: readonly { label: string; count: number }[]): Part[] => items.flatMap((item, index) => [...(index === 0 ? [] : index === items.length - 1 ? [" and "] : [", "]), ...itemNeed(item)]);
  const parts: Part[] = [];
  if (held.length > 0) parts.push("You have ", ...and(held), ".");
  if (needs.length > 0) parts.push(...(parts.length > 0 ? [" "] : []), "Needs ", ...and(needs), ".");
  return partsReason(parts.length > 0 ? parts : ["Not available with what you carry."]);
}

function joinItems(items: readonly { label: string; count: number }[], word: "or" | "nor"): Part[] {
  if (word === "nor") return items.flatMap((item, index) => [...(index === 0 ? [] : index === items.length - 1 ? [" nor "] : [", "]), ...itemNeed(item)]);
  return items.flatMap((item, index) => [...(index === 0 ? [] : index === items.length - 1 ? [" or "] : [", "]), ...itemNeed(item)]);
}

function hasNotGold(condition: Condition): boolean {
  if (condition.op === "not") return condition.condition.op === "goldAtLeast";
  if (condition.op === "all") return condition.conditions.some(hasNotGold);
  return false;
}

/** Dev mode: "glass of marsh-oil and 50 gold", what a flagged route needs. */
export function needsSummary(facts: readonly RouteFact[]): string {
  const list: string[] = [];
  for (const fact of facts) {
    if (fact.kind === "item") list.push(fact.count > 1 ? `${fact.count} ${plural(fact.label)}` : fact.label);
    else if (fact.kind === "gold") list.push(`${fact.need} gold`);
    else if (fact.kind === "weapon") list.push("a weapon");
    else if (fact.kind === "either") list.push(fact.labels.join(" or "));
    else if (fact.kind === "held") list.push(`no ${fact.label}`);
    else if (fact.kind === "goldEnough") list.push(`under ${fact.under} gold`);
    else if (fact.kind === "keyword") list.push(`the keyword ${fact.label}`);
    else if (fact.kind === "box") list.push(`the ${fact.label} box ticked`);
  }
  return list.length <= 1 ? (list[0] ?? "something the sheet lacks") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

/** Dev mode: "gold 12 of 50; glass of marsh-oil missing", every failing check with what is held. */
export function heldSummary(facts: readonly RouteFact[]): string {
  return facts
    .map((fact) => {
      if (fact.kind === "gold") return `gold ${fact.have} of ${fact.need}`;
      if (fact.kind === "item") return fact.count > 1 ? `${plural(fact.label)} ${fact.have} of ${fact.count}` : `${fact.label} missing`;
      if (fact.kind === "weapon") return "no weapon on sheet";
      if (fact.kind === "either") return `${fact.labels.join(" and ")} missing`;
      if (fact.kind === "held") return `${fact.label} held`;
      if (fact.kind === "goldEnough") return `gold ${fact.have}, not under ${fact.under}`;
      if (fact.kind === "keyword") return `keyword ${fact.label} missing`;
      if (fact.kind === "box") return `${fact.label} not ticked`;
      return "a check failed";
    })
    .join("; ");
}

/** Changed here, the signed count of an item: "Rations −2 (ruined)". */
export function countChange(label: string, by: number, why?: string): Part[] {
  return [{ b: `${label} ${signed(by)}` }, why ? ` (${why})` : ""];
}

/**
 * Follow-up 1 (Ares approved), §178's shape: "You lose a ration: Rations 1 → 0." or "You lose a gold piece:
 * Gold 10 → 9." `label` is the option as built ("Ration", "A gold piece").
 */
export function loseLine(label: string, gold: boolean, before: number, after: number): ReasonText {
  const thing = label.replace(/^(?:a|an|one)\s+/i, "").toLowerCase();
  const name = gold ? "Gold" : plural(thing.charAt(0).toUpperCase() + thing.slice(1));
  return partsReason([`You lose ${/^[aeiou]/.test(thing) ? "an" : "a"} ${thing}: ${name} `, { b: `${before} → ${after}` }, "."]);
}
