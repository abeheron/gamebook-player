/**
 * P43: reading armour, restores to the maximum, Pay here offers, lasting changes, Wound hooks in a fight and
 * a test taken more than once, from a section's sentences. Only short rule idioms are matched; anything else
 * stays as it was (P39 Manual, or P42 Not applied yet). Nothing here keeps or rewrites the passage.
 */
import type { ArmourKind, Effect, Offer, SeriesTest, WoundHook } from "./types";
import { AMOUNT, amountValue } from "./read-gold";

const GOLD = String.raw`${AMOUNT}\s*(?:gold pieces?|gold coins?|gp)\b`;
const STATS = "talent|vitality|fortune";

/** "your armour has been repaired", "have your armour repaired". */
const REPAIRED = /\byour armou?r (?:has been |is )?repaired\b/i;
/** "can repair Light Armour", "can repair Light or Medium Armour", "can repair any armour". */
const REPAIR_OFFER = /\bcan (?:also )?repair (light or medium|light|medium|heavy|any) armou?r\b/i;
/** "restore your Talent and Vitality to their maximum". */
const RESTORE_MAX = /\brestore your (talent|vitality) and (?:your )?(talent|vitality) to their maximum\b/i;
/** "this restores one Vitality", "restore two Talent and two Vitality", "in which case restore one Fortune". */
const OFFER_RESTORE = new RegExp(String.raw`\brestores? ${AMOUNT} (${STATS})(?: and ${AMOUNT} (${STATS}))?\b`, "i");
/** An item described by what it does ("a healing potion, which restores three Vitality") is not an offer. */
const ITEM_RESTORE = /\bwhich restores\b/i;
/** "until you leave the house", "until you return back up the stairs". */
const UNTIL = /\buntil you (leave|return)\b([^.;,:]*)/i;
/** "while using it". */
const WHILE_USING = /\bwhile using (?:it|this)\b/i;
const FOUND = /\byou have found (?:a|an|the) ([a-z][a-z-]{1,30})\b/i;
/** §28's shape: "unless you can (either) successfully Test X or cast a Y spell, you must deduct N Talent until …". */
const UNLESS_TEST_LASTING = new RegExp(
  String.raw`\bunless you can (?:either )?successfully test (\w+)(?: or cast (?:a |an )?([a-z-]+?)(?: spell)?)?, you must (?:deduct|lose) ${AMOUNT} talent (until you (?:leave|return)\b[^.;,:]*)`,
  "i",
);
/** §229's shape: "If you Take a Wound, you must successfully Test X or also lose N Talent." */
const WOUND_TEST = new RegExp(String.raw`^if you take a wound, you must (?:successfully )?test (\w+) or (?:also )?lose ${AMOUNT} talent\b`, "i");
/** §322's shape: "If you Take a Wound but have not been reduced to zero Vitality, turn to N." */
export const WOUND_TURN = /^if you take a wound\b[^,]*, turn to (\d+)/i;
/** §354's shape: "you fight with Disadvantage unless you can cast dispel or successfully Test Occult". */
const EDGE_UNLESS_TEST = /\byou (?:fight|will fight) with (advantage|disadvantage) unless you can cast (?:a |an )?([a-z-]+?)(?: spell)? or (?:successfully )?test (\w+)/i;
/** "Test Swimming twice." */
const TEST_TIMES = /^test (?:your )?(\w+) (twice|three times)\.?$/i;
const SERIES_ALL_PASS = new RegExp(String.raw`\bsucceed on (?:both|all) (?:of these )?tests\b[^.]*?\btake ${AMOUNT}(?: wounds?)?\b`, "i");
const SERIES_ONE_FAIL = new RegExp(String.raw`\bfail one (?:of these )?tests?\b[^.]*?\btake ${AMOUNT} wounds?\b`, "i");
const SERIES_TWO_FAIL = new RegExp(String.raw`\bfail (?:both|two) (?:of these )?tests\b[^.]*?\btake ${AMOUNT} wounds?\b`, "i");
const SERIES_IGNORES = /\b(?:all )?these wounds ignore armou?r\b/i;
const SERIES_CAST = /\bif you have an? ([a-z-]+) spell\b[^.]*\bautomatically succeed on one\b/i;

function count(raw: string | undefined): number {
  if (!raw) return Number.NaN;
  return raw.trim().toLowerCase() === "a" ? 1 : amountValue(raw);
}

function goldIn(text: string): number[] {
  return [...text.matchAll(new RegExp(String.raw`\b${GOLD}`, "gi"))].map((match) => amountValue(match[1] ?? "")).filter(Number.isFinite);
}

function title(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function kinds(raw: string): ArmourKind[] | undefined {
  const text = raw.toLowerCase();
  if (text === "any") return undefined;
  return text.split(" or ").filter((kind): kind is ArmourKind => kind === "light" || kind === "medium" || kind === "heavy");
}

/** P43: steps on arrival the P41 step list does not hold: a restore to the maximum, an armour repair. */
export function arrivalExtras(units: readonly string[], skip: ReadonlySet<number>): Effect[] {
  const found: Effect[] = [];
  units.forEach((unit, index) => {
    if (skip.has(index) || !unit.trim() || /^if\b/i.test(unit.trim())) return;
    const max = RESTORE_MAX.exec(unit);
    if (max) {
      for (const stat of [max[1], max[2]]) if (stat) found.push({ op: "restoreMax", stat: stat.toLowerCase() });
    }
    if (REPAIRED.test(unit)) found.push({ op: "armourRepair" });
  });
  return found;
}

/**
 * P43, Pay here: "a meal … for five gold pieces; this restores one Vitality", "rooms … at a cost of five gold
 * pieces per night. If you stay a night …, restore one Talent", "can repair Light or Medium Armour for thirty
 * gold pieces". A price is in the sentence, or alone in the sentence before. A repair with no price is free.
 */
export function offersIn(units: readonly string[], chargedOnArrival = false): Offer[] {
  // A stay the passage already charges for on arrival ("the room costs five gold pieces (remove this …)") is
  // told, not offered.
  if (chargedOnArrival) return [];
  const offers: Offer[] = [];
  const fortune: { price: number; effects: Effect[] }[] = [];
  units.forEach((unit, index) => {
    if (!unit.trim()) return;
    const repair = REPAIR_OFFER.exec(unit);
    if (repair?.[1]) {
      const [price, ...more] = goldIn(unit);
      if (more.length === 0) {
        const only = kinds(repair[1]);
        offers.push({ id: `repair-${offers.length + 1}`, label: "Repair armour", price: price ?? 0, effects: [{ op: "armourRepair", ...(only ? { only } : {}) }] });
      }
      return;
    }
    const restore = OFFER_RESTORE.exec(unit);
    if (!restore || ITEM_RESTORE.test(unit)) return;
    let prices = goldIn(unit);
    if (prices.length === 0) {
      const before = units[index - 1] ?? "";
      if (!OFFER_RESTORE.test(before)) prices = goldIn(before);
    }
    const [price, ...others] = prices;
    if (price === undefined || others.some((value) => value !== price)) return;
    const effects: Effect[] = [];
    for (const [amount, stat] of [
      [restore[1], restore[2]],
      [restore[3], restore[4]],
    ]) {
      const by = count(amount);
      if (stat && Number.isFinite(by) && by > 0) effects.push({ op: "adjustStat", stat: stat.toLowerCase(), by });
    }
    if (effects.length === 0) return;
    // A blessing that restores Fortune is a row only beside a rest that restores Talent or Vitality.
    if (effects.every((effect) => effect.op === "adjustStat" && effect.stat === "fortune")) {
      fortune.push({ price, effects });
      return;
    }
    const words = effects.map((effect) => (effect.op === "adjustStat" ? `${effect.by} ${title(effect.stat)}` : "")).join(" and ");
    offers.push({ id: `rest-${offers.length + 1}`, label: `Restore ${words}`, price, effects });
  });
  const rests = offers.some((offer) => offer.effects.some((effect) => effect.op === "adjustStat"));
  if (rests) {
    for (const entry of fortune) {
      const by = entry.effects[0]?.op === "adjustStat" ? entry.effects[0].by : 1;
      offers.push({ id: `rest-${offers.length + 1}`, label: `Restore ${by} Fortune`, price: entry.price, effects: entry.effects });
    }
  }
  return offers;
}

/** The choice an "until you leave …" names: the one whose words hold every word of the place. */
function endChoice(rest: string, verb: string, choices: readonly { label: string; to: string }[]): string | null {
  const stop = new Set(["the", "a", "an", "back", "by", "to", "of", "you", "your", "this", "that", "here"]);
  const words = rest.toLowerCase().split(/[^a-z-]+/).filter((word) => word && !stop.has(word));
  const wanted = words.length > 0 ? words : [verb.toLowerCase()];
  const hits = [...new Set(choices.filter((choice) => wanted.every((word) => new RegExp(`\\b${word}\\b`, "i").test(choice.label))).map((choice) => choice.to))];
  return hits.length === 1 && hits[0] ? hits[0] : null;
}

/**
 * P43: a Talent loss that lasts, from the sentence P42 left Not applied yet: "until you leave the house" ends on
 * arriving at the choice that leaves it; "while using it" ends by hand (Put the orb away). Null when the end
 * can't be tied to one choice or one item, so it stays Not applied yet.
 */
export function lastingStep(
  number: string,
  by: number,
  units: readonly string[],
  skip: ReadonlySet<number>,
  choices: readonly { label: string; to: string }[],
): (Effect & { op: "lasting" }) | null {
  for (const [index, unit] of units.entries()) {
    if (skip.has(index)) continue;
    const until = UNTIL.exec(unit);
    if (until?.[1]) {
      const to = endChoice(until[2] ?? "", until[1], choices);
      if (!to) return null;
      return { op: "lasting", id: `lasting-${number}`, stat: "talent", by, endsAt: [to], label: until[0].trim() };
    }
    if (WHILE_USING.test(unit)) {
      const item = units.map((entry) => FOUND.exec(entry)?.[1]).find(Boolean);
      if (!item) return null;
      return { op: "lasting", id: `lasting-${number}`, stat: "talent", by, endsAt: "manual", label: `while you use the ${item.toLowerCase()}`, item: item.toLowerCase() };
    }
  }
  return null;
}

/** P43, §28's shape: a test whose fail starts a lasting loss, with the spell that counts as a pass. */
export function unlessTestLasting(
  number: string,
  unit: string,
  choices: readonly { label: string; to: string }[],
): { skill: string; fail: Effect & { op: "lasting" }; cast?: { spell: string; label: string } } | null {
  const match = UNLESS_TEST_LASTING.exec(unit);
  if (!match?.[1] || !match[4]) return null;
  const by = -count(match[3]);
  const until = UNTIL.exec(match[4]);
  if (!Number.isFinite(by) || !until?.[1]) return null;
  const to = endChoice(until[2] ?? "", until[1], choices);
  if (!to) return null;
  const spell = match[2]?.toLowerCase();
  return {
    skill: match[1].toLowerCase(),
    fail: { op: "lasting", id: `lasting-${number}`, stat: "talent", by, endsAt: [to], label: until[0].trim() },
    ...(spell ? { cast: { spell, label: `I can cast ${spell}.` } } : {}),
  };
}

/** P43, §229's shape: a test after each Wound in the fight. */
export function woundTest(unit: string): { skill: string; hook: WoundHook } | null {
  const match = WOUND_TEST.exec(unit.trim());
  if (!match?.[1]) return null;
  const by = count(match[2]);
  if (!Number.isFinite(by) || by <= 0) return null;
  const skill = match[1].toLowerCase();
  return {
    skill,
    hook: { test: { label: `Test ${title(skill)} for this Wound`, stat: "talent", ...(skill === "talent" ? {} : { skill }), dice: "2d6", failure: [{ op: "adjustStat", stat: "talent", by: -by }] } },
  };
}

/** P43, §354's shape: a test before the fight whose fail sets the fight's edge, with the spell that counts as a pass. */
export function edgeUnlessTest(unit: string): { edge: "advantage" | "disadvantage"; skill: string; cast: { spell: string; label: string } } | null {
  const match = EDGE_UNLESS_TEST.exec(unit);
  if (!match?.[1] || !match[2] || !match[3]) return null;
  const spell = match[2].toLowerCase();
  return { edge: match[1].toLowerCase() as "advantage" | "disadvantage", skill: match[3].toLowerCase(), cast: { spell, label: `I can cast ${spell}.` } };
}

/** P43, §388's shape: "Test Swimming twice", Wounds by how many failed, and a spell that counts as one pass. */
export function seriesTest(units: readonly string[]): { index: number; series: SeriesTest } | null {
  const index = units.findIndex((unit) => TEST_TIMES.test(unit.trim()));
  if (index < 0) return null;
  const head = TEST_TIMES.exec(units[index]?.trim() ?? "");
  if (!head?.[1] || head[2]?.toLowerCase() !== "twice") return null;
  const text = units.slice(index + 1).join(" ");
  const wounds = [SERIES_ALL_PASS, SERIES_ONE_FAIL, SERIES_TWO_FAIL].map((pattern) => count(pattern.exec(text)?.[1]));
  if (wounds.some((value) => !Number.isFinite(value) || value < 0 || value > 6)) return null;
  const skill = head[1].toLowerCase();
  const spell = SERIES_CAST.exec(text)?.[1]?.toLowerCase();
  return {
    index,
    series: {
      id: "series",
      label: `Test ${title(skill)} twice`,
      stat: "talent",
      ...(skill === "talent" || skill === "your" ? {} : { skill }),
      dice: "2d6",
      times: 2,
      woundsByFails: wounds,
      ...(SERIES_IGNORES.test(text) ? { ignoresArmour: true as const } : {}),
      ...(spell ? { canCast: { spell, label: `I can cast a ${spell} spell.` } } : {}),
    },
  };
}
