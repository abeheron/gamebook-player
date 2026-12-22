import type { ChangedHere, Condition, Effect, JumpReason, Section, SkipNote, SystemDef, WeaponType } from "../format/types";

/** Words for the values on the loaded book and system. */

export function statLabel(system: SystemDef, statId: string): string {
  return system.stats.find((stat) => stat.id === statId)?.label ?? statId;
}

export function skillClause(label: string, bonus: number): string {
  const signed = bonus > 0 ? `+${bonus}` : bonus < 0 ? `−${Math.abs(bonus)}` : "0";
  return `${label} ${signed}`;
}

export function rollFormula(
  dice: string,
  statLabelText: string,
  statValue: number,
  modifier = 0,
  skill?: { label: string; bonus: number },
): string {
  const adjustments: string[] = [];
  if (modifier !== 0) adjustments.push(modifier > 0 ? `+ ${modifier}` : `− ${Math.abs(modifier)}`);
  if (skill) adjustments.push(skill.bonus > 0 ? `+ ${skill.bonus} ${skill.label}` : `− ${Math.abs(skill.bonus)} ${skill.label}`);
  if (adjustments.length === 0) return `${dice} ≤ ${statLabelText} ${statValue}`;
  const total = statValue + modifier + (skill?.bonus ?? 0);
  return `${dice} ≤ ${statLabelText} ${statValue} ${adjustments.join(" ")} = ${total}`;
}

/** A piece of a line; `strong` pieces (P38: keyword names) are bold. */
export interface TextPart {
  text: string;
  strong?: boolean;
}

/**
 * P38: the formula as terms, each held keyword bonus a term with its name in bold:
 * "2d6 ≤ Talent 9", "+ 2 Linguistics", "+ 1 Reed-mark", "= 12". The line wraps only between terms, so a
 * keyword name stays whole and the total stays with its "=". Joined with spaces, it reads as `rollFormula`.
 */
export function formulaTerms(
  dice: string,
  statLabelText: string,
  statValue: number,
  modifier = 0,
  skill?: { label: string; bonus: number },
  keywords: readonly { label: string; amount: number }[] = [],
  armour: { label: string; penalty: number } | null = null,
): TextPart[][] {
  const terms: TextPart[][] = [[{ text: `${dice} ≤ ${statLabelText} ${statValue}` }]];
  if (modifier !== 0) terms.push([{ text: modifier > 0 ? `+ ${modifier}` : `− ${Math.abs(modifier)}` }]);
  if (skill) terms.push([{ text: skill.bonus > 0 ? `+ ${skill.bonus} ${skill.label}` : `− ${Math.abs(skill.bonus)} ${skill.label}` }]);
  for (const bonus of keywords) terms.push([{ text: `+ ${bonus.amount} ` }, { text: bonus.label, strong: true }]);
  // P43: worn armour's full rating on Stealth, Swimming and Climbing: "− 2 (Medium armour)".
  if (armour) terms.push([{ text: `− ${armour.penalty} (` }, { text: armour.label, strong: true }, { text: " armour)" }]);
  if (terms.length === 1) return terms;
  const total = statValue + modifier + (skill?.bonus ?? 0) + keywords.reduce((sum, bonus) => sum + bonus.amount, 0) - (armour?.penalty ?? 0);
  terms.push([{ text: `= ${total}` }]);
  return terms;
}

/** The "= N" term. It is joined to the term before it with a no-break space, so the total never sits alone. */
export function totalTerm(term: readonly TextPart[]): boolean {
  return term.length === 1 && term[0]!.text.startsWith("= ");
}

/** The formula terms as one line of text. */
export function formulaText(terms: readonly (readonly TextPart[])[]): string {
  return terms.map((term) => term.map((part) => part.text).join("")).join(" ");
}

/** P38: the line under the formula for one keyword bonus, held (ok colour) or not (muted). */
export function keywordBonusLine(label: string, amount: number, held: boolean): ReasonText {
  return held
    ? { lead: `+${amount} for the keyword `, name: label, tail: ", which you have." }
    : { lead: `A +${amount} bonus applies with the keyword `, name: label, tail: ". You do not have it." };
}

/** P38: the result line's terms: "Linguistics +2, Reed-mark +1". */
export function resultTerms(skill: { label: string; bonus: number } | null, keywords: readonly { label: string; amount: number }[]): string {
  const terms = skill ? [skillClause(skill.label, skill.bonus)] : [];
  for (const bonus of keywords) terms.push(`${bonus.label} +${bonus.amount}`);
  return terms.join(", ");
}

/** P38: what a test option shows where a turn shows §N: "Test Search", "Test Larceny or Search", "Test Talent". */
export function testOptionLabel(system: SystemDef, test: { stat: string; skill?: string; skills?: readonly string[] }): string {
  const ids = test.skills ?? (test.skill ? [test.skill] : []);
  if (ids.length === 0) return `Test ${statLabel(system, test.stat)}`;
  return `Test ${ids.map((id) => system.skills.find((skill) => skill.id === id)?.label ?? id).join(" or ")}`;
}

/** P38: under an option whose test failed this visit. */
export const FAILED_TEST_WHY = "You failed this test.";

/** P38: after a two-skill test is rolled. */
export function rolledWithLine(label: string): string {
  return `Rolled with ${label}. The skill is fixed once the dice are rolled.`;
}

/** P38: Test & fight on a section whose tests start from its options, with none open. */
export const PICK_TEST_HINT = "Pick one of this section’s tests in Read to roll it.";

export function sectionTitle(sections: readonly Section[], sectionId: string): string {
  return sections.find((section) => section.id === sectionId)?.title ?? sectionId;
}

/** A pass, fail, or fight destination. A blank title is not shown, so the control reads "Pass → §326". */
export function sectionDestination(heading: string, sectionId: string, title: string): {
  prefix: string;
  title: string;
  name: string;
} {
  const named = title.trim();
  if (!named) {
    return {
      prefix: `${heading} → §${sectionId}`,
      title: "",
      name: `${heading}, section ${sectionId}`,
    };
  }
  return {
    prefix: `${heading} → §${sectionId} · `,
    title: named,
    name: `${heading}, section ${sectionId}, ${named}`,
  };
}

/** The heading a player sees. A blank title is only the section number. */
export function sectionHeading(id: string, title: string): string {
  const named = title.trim();
  return named ? named : `§${id}`;
}

/**
 * The boxes and counts a section shows on its tick row: the ones its choices tick, its enter hook
 * ticks, or (P37) a fight win ticks. P40: `max` above 1 is a box that can be ticked more than once.
 */
export function ticksOnSection(section: Section): { id: string; label: string; max: number }[] {
  const seen = new Set<string>();
  const ticks: { id: string; label: string; max: number }[] = [];
  const effects = [
    ...(section.enter?.effects ?? []),
    ...(section.choices ?? []).flatMap((choice) => choice.effects ?? []),
    ...(section.combat?.win?.effects ?? []),
  ];
  for (const effect of effects) {
    if (effect.op !== "tick" || seen.has(effect.id)) continue;
    seen.add(effect.id);
    ticks.push({ id: effect.id, label: effect.label, max: effect.max ?? 1 });
  }
  return ticks;
}

/**
 * P40: a box's tick text. A single-use box is its label alone ("Net-mender"); a multi-use box adds its
 * count once ticked ("Eel-path: 1").
 */
export function tickText(label: string, count: number, multi: boolean): string {
  return multi && count > 0 ? `${label}: ${count}` : label;
}

/** P40, Keywords & ticks: "Tick count N" for a multi-use box, else "ticked" or "not ticked". */
export function tickDetail(count: number, multi: boolean): string {
  if (multi) return `Tick count ${count}`;
  return count > 0 ? "ticked" : "not ticked";
}

/**
 * A reason line with one name in bold, as names are in Keywords & ticks (P37). P40: `more` holds any
 * further names, each followed by its own text, for a reason that names several checks.
 */
export interface ReasonText {
  lead: string;
  name: string;
  tail: string;
  more?: { name: string; tail: string }[];
}

export function plainReason(text: string): ReasonText {
  return { lead: text, name: "", tail: "" };
}

export function reasonString(reason: ReasonText): string {
  return reason.lead + reason.name + reason.tail + (reason.more ?? []).map((part) => part.name + part.tail).join("");
}

/** P37: under a choice that needs a keyword the player does not have. */
export function missingKeywordReason(label: string): ReasonText {
  return { lead: "You do not have the keyword ", name: label, tail: "." };
}

/** A box label such as "§172 box" already says box, so the line does not say it twice. */
function boxName(label: string): string {
  return label.replace(/\s+box$/i, "");
}

/** One named check as words around its name: "you have the keyword ", "Reed-mark", "". */
function factWords(fact: JumpReason): [string, string, string] {
  if (fact.kind === "keyword") return fact.held ? ["you have the keyword ", fact.label, ""] : ["you don't have ", fact.label, ""];
  return ["the ", boxName(fact.label), fact.held ? " box is ticked" : " box is not ticked"];
}

/**
 * P40: the named checks behind an enter jump, in order, joined with "and", as one reason with every
 * name in bold. Null when no check has a name to give.
 */
function factsReason(because: readonly JumpReason[], capitalise: boolean, lead: string, end: string): ReasonText | null {
  const words = because.filter((fact) => fact.kind !== "other" && fact.label).map(factWords);
  const first = words[0];
  if (!first) return null;
  const joiner = (index: number) => (index === words.length - 1 ? "" : index === words.length - 2 ? " and " : ", ");
  const opening = capitalise ? capital(first[0]) : first[0];
  const parts = words.map(([, name, after], index) => ({ name, tail: after + joiner(index) + (words[index + 1]?.[0] ?? "") }));
  const last = parts[parts.length - 1];
  if (last) last.tail += end;
  const [head, ...more] = parts;
  return { lead: lead + opening, name: head?.name ?? "", tail: head?.tail ?? "", ...(more.length > 0 ? { more } : {}) };
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * P37, Never skip: under every option but Continue on a section whose enter jump applies. P40: it names
 * every check in order up to and including the one that decided, as "You don't have Lantern-bearer and
 * the Net-mender box is ticked, so you must go to §291."
 */
export function mustGoReason(because: readonly JumpReason[], to: string): ReasonText {
  return factsReason(because, true, "", `, so you must go to §${to}.`) ?? plainReason(`You must go to §${to}.`);
}

/** P37, Skip with note: the line under the landing section's title, as "Skipped §30: you have the keyword Reed-mark." */
export function skippedNote(note: SkipNote): ReasonText {
  return factsReason(note.because, false, `Skipped §${note.from}: `, ".") ?? plainReason(`Skipped §${note.from}.`);
}

/**
 * Why a choice is locked. `testName` names the section's test for a fail-only choice: the
 * skill's label, or the stat's label (Talent) for a plain test.
 */
export function blockedBecause(condition: Condition, testName = "Talent"): string {
  switch (condition.op) {
    case "testFailed":
      return failOnlyReason(testName);
    case "allTestsFailed":
      return allFailedReason(2);
    case "not":
      return condition.condition.op === "ticked" ? "That box is already ticked." : "Not available in this sample.";
    case "ticked":
      return "That box is not ticked.";
    case "hasItem":
      return condition.label ? `You don't have the ${condition.label}.` : "You do not have the item.";
    case "any": {
      const hasPass = condition.conditions.some((c) => c.op === "testPassed");
      const castCond = condition.conditions.find((c) => c.op === "canCast");
      if (hasPass && castCond?.op === "canCast") {
        const nm = castCond.spell.charAt(0).toUpperCase() + castCond.spell.slice(1);
        return `Pass the test or cast a ${nm} spell first.`;
      }
      return "You have none of these items.";
    }
    case "hasWeapon":
      return "You carry no weapon.";
    case "keyword":
      return "You do not have the keyword.";
    case "statAtLeast":
      return "A sample stat is too low.";
    case "goldAtLeast":
      return `You need ${condition.value} gold.`;
    case "canCast":
      return `Cast a ${condition.spell.charAt(0).toUpperCase()}${condition.spell.slice(1)} spell first.`;
    case "testPassed":
      return "Pass the test above first.";
    case "all": {
      const failed = condition.conditions.find((entry) => entry.op === "testFailed");
      return failed ? failOnlyReason(testName) : "Not every sample requirement is met.";
    }
    default: {
      const unreachable: never = condition;
      return String(unreachable);
    }
  }
}

/** P38: under a "none of these work" exit until every choice test on the section has failed. */
export function allFailedReason(tests: number): string {
  if (tests === 1) return "Only after the test has failed.";
  return tests === 2 ? "Only after both tests have failed." : `Only after all ${tests} tests have failed.`;
}

/** The approved P32 reason line under a locked fail-only choice. */
export function failOnlyReason(testName: string): string {
  return `Only if the ${testName} test fails.`;
}

/** The name a fail-only reason uses for a section's test: its skill, or its stat for a plain Talent test. */
export function testName(system: SystemDef, test: { stat: string; skill?: string }): string {
  if (test.skill) return system.skills.find((skill) => skill.id === test.skill)?.label ?? test.skill;
  return statLabel(system, test.stat);
}

/** Approved P31 names and one-liners for the three starting weapon types. */
export const WEAPON_TEXT: Record<WeaponType, { name: string; line: string }> = {
  "one-handed": { name: "One-handed weapon", line: "One hand, so you may also take a shield." },
  long: { name: "Long weapon", line: "Both hands, no shield. The book may give a bonus where length matters." },
  "two-handed": { name: "Two-handed weapon", line: "Both hands, no shield. Re-roll the first 6 you roll each fight round." },
  ranged: { name: "Ranged weapon", line: "A bow or sling, for the fights the book says it helps in." },
};

/** The weapon line on the sheet and the creation summary, for example "One-handed weapon + shield". P44: None. */
export function weaponSummary(weapon: WeaponType | null, shield: boolean): string {
  return (weapon ? WEAPON_TEXT[weapon].name : "None") + (shield ? " + shield" : "");
}

/** P44: "heavy" for one, "heavy ×2" for the stuffed jaguar's two. */
export function heavyTag(weight: number): string {
  return weight > 1 ? `heavy ×${weight}` : "heavy";
}

/** P44: a name inside a sentence, first letter lower case ("the vault riches"). */
export function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * P33: the one line on the game-over card. A fight label is a bare enemy name, so it reads
 * "fighting the Cinder hound"; a label that already starts with an article keeps it.
 */
export function gameOverLine(sectionId: string, enemy: string): string {
  const name = enemy.trim();
  const named = /^(the|a|an)\s/i.test(name) ? name : `the ${name}`;
  return `You fell at §${sectionId} fighting ${named}.`;
}

/** P37: the happened line when a test's Wound ended the adventure. */
export function woundOverLine(sectionId: string): string {
  return `You fell at §${sectionId}.`;
}

/** P33: the muted line under a lost fight with no losing section. */
export const FIGHT_OVER_WHY = "This fight has no losing section, so a defeat ends the adventure.";
/** P37: the muted line under a test Wound that took Vitality to 0. */
export const WOUND_OVER_WHY = "A Wound took your Vitality to 0, so the adventure ends.";

/** P37: the take-result button while a stay-here Wound to 0 is held: "Fail · The adventure ends". */
export const WOUND_HELD_STAKE = "the adventure ends";

/** P37: the muted line under a held stay-here Wound that took Vitality to 0. */
export function woundHeldHint(canReroll: boolean): string {
  return canReroll
    ? "The Wound takes your Vitality to 0. Spend Fortune to re-roll, or take the result."
    : "The Wound takes your Vitality to 0. Take the result.";
}

/** P39: the muted line under a Manual section's Game over card, after Vitality went to 0 by hand. */
export const MANUAL_OVER_WHY = "Your Vitality is 0, so the adventure ends.";

/** P39: the line under a die table's choices. */
export const DIE_TABLE_LINE = "Roll one die yourself and take the matching way on.";

/** P39: the happened line on the You won card. */
export function wonLine(sectionId: string): string {
  return `You completed the adventure at §${sectionId}.`;
}

/** P39, Manual: "The text asks for the keyword **Reed-mark**. You have it." */
export function askLine(label: string, held: boolean): ReasonText {
  return { lead: "The text asks for the keyword ", name: label, tail: held ? ". You have it." : ". You do not have it." };
}

/** P39, Adjust your sheet: "Talent −1, Vitality −2" from the values before the first change on this visit. */
export function changedTerms(changes: readonly { label: string; by: number }[]): string {
  return changes
    .filter((change) => change.by !== 0)
    .map((change) => `${change.label} ${change.by > 0 ? `+${change.by}` : `−${Math.abs(change.by)}`}`)
    .join(", ");
}

/** P39, Adjust your sheet: why − is muted. */
export function lowerWhy(id: "talent" | "vitality" | "gold", label: string): string {
  return id === "gold" ? "You have no gold." : `${label} cannot go lower.`;
}

/** P39, Adjust your sheet: why + is muted. */
export function raiseWhy(label: string, max: number): string {
  return `${label} is at its maximum, ${max}.`;
}

/** P41: under a choice the player cannot pay for yet: "You have **12** gold and need **20**." */
export function goldReason(gold: number, need: number): ReasonText {
  return { lead: "You have ", name: String(gold), tail: " gold and need ", more: [{ name: String(need), tail: "." }] };
}

/** P41: a signed amount with a real minus sign: "+12", "−12". */
export function signed(by: number): string {
  return by > 0 ? `+${by}` : `−${Math.abs(by)}`;
}

/**
 * P41: the Changed here line, after "Changed here: ", with each name in bold. Gold is summed, then Talent,
 * then (P42) Vitality, then items in the order they changed: "Gold +35, Storm-cutlass added." A charge
 * bigger than the pouch says what was asked: "Gold −12 (the text asked for 20, you had 12)." A drain at
 * the floor reads "Talent stays at 2, the lowest it can go." P42: a loss the floor cut short reads "Talent
 * −1 (the text asked for 2, Talent stops at 2)", a restore at the maximum "Talent stays at 9, its
 * maximum" (or "Vitality stays at 3, its maximum"), a restore the maximum cut short "Talent +1 (the text
 * gave 2, Talent stops at 9)", and a fight's first Wound adds ", poisoned by the first Wound" as plain words. Null when
 * nothing changed.
 */
/** P43: what Changed here needs to name armour, lasting changes and restores to the maximum. */
export interface ChangedContext {
  statName: (id: string) => string;
  /** A lasting change by id, as it stands now, for its words. */
  lasting: (id: string) => { stat: string; by: number; label: string; endsAt: readonly string[] | "manual" } | undefined;
  /** The stat as tests use it now, for "Ended: Talent back to 9". */
  effective: (stat: string) => number;
}

export function changedLine(changed: ChangedHere, talentFloor: number, talentMax = 0, vitalityMax = 0, context?: ChangedContext): ReasonText | null {
  const parts: { name: string; tail: string }[] = [];
  if (changed.short) parts.push({ name: `Gold ${signed(changed.gold)}`, tail: ` (the text asked for ${changed.short.asked}, you had ${changed.short.had})` });
  else if (changed.gold !== 0) parts.push({ name: `Gold ${signed(changed.gold)}`, tail: "" });
  if (changed.talent < 0 && changed.talentAsked !== undefined && changed.talentAsked > -changed.talent) {
    parts.push({ name: `Talent ${signed(changed.talent)}`, tail: ` (the text asked for ${changed.talentAsked}, Talent stops at ${talentFloor})` });
  } else if (changed.talent > 0 && changed.talentGiven !== undefined && changed.talentGiven > changed.talent) {
    parts.push({ name: `Talent ${signed(changed.talent)}`, tail: ` (the text gave ${changed.talentGiven}, Talent stops at ${talentMax})` });
  } else if (changed.talent !== 0) parts.push({ name: `Talent ${signed(changed.talent)}`, tail: changed.more?.hungry === "talent" ? " (you had no rations to eat)" : "" });
  else if (changed.talentFloor) parts.push({ name: `Talent stays at ${talentFloor}`, tail: ", the lowest it can go" });
  else if (changed.talentCeiling) parts.push({ name: `Talent stays at ${talentMax}`, tail: ", its maximum" });
  if (changed.vitality > 0 && changed.vitalityGiven !== undefined && changed.vitalityGiven > changed.vitality) {
    parts.push({ name: `Vitality ${signed(changed.vitality)}`, tail: ` (the text gave ${changed.vitalityGiven}, Vitality stops at ${vitalityMax})` });
  } else if (changed.vitality !== 0) parts.push({ name: `Vitality ${signed(changed.vitality)}`, tail: "" });
  else if (changed.vitalityCeiling) parts.push({ name: `Vitality stays at ${vitalityMax}`, tail: ", its maximum" });
  // P44: a counted item says how many moved ("Rations −2 (ruined)"); a plain one is added or removed.
  for (const item of changed.items) {
    const why = item.why ? ` (${item.why})` : "";
    if (item.by !== undefined) parts.push({ name: `${item.label} ${signed(item.by)}`, tail: why });
    else parts.push({ name: item.label, tail: (item.added ? " added" : " removed") + why });
  }
  // P43: restores to the maximum, armour, and lasting changes that start or end here, each its own sentence.
  const sentences: { name: string; tail: string }[] = [];
  const more = changed.more;
  // P44: a lost weapon, an item handed on, and a lowered maximum, each its own sentence.
  // P48: keywords gained on arrival, "Autochthon gained", as an item reads "Rope added".
  for (const label of more?.keywords ?? []) parts.push({ name: label, tail: " gained" });
  if (more?.weaponLost) {
    sentences.push({ name: "Weapon lost", tail: `: ${more.weaponLost.label} crossed off. You fight at −1 until you have a weapon again.${more.weaponLost.shield ? " Your shield stays." : ""}` });
  }
  for (const entry of more?.handed ?? []) sentences.push({ name: entry.label, tail: ` handed to ${entry.to}.` });
  for (const entry of more?.maxLowered ?? []) sentences.push({ name: `Maximum ${context?.statName(entry.stat) ?? entry.stat} ${entry.to}`, tail: "." });
  if (more && context) {
    for (const entry of more.restored ?? []) {
      const label = context.statName(entry.stat);
      if (entry.to > entry.from) parts.push({ name: `${label} ${signed(entry.to - entry.from)}`, tail: "" });
      else parts.push({ name: `${label} stays at ${entry.to}`, tail: ", its maximum" });
    }
    if (more.armour === "damaged") sentences.push({ name: "Armour damaged", tail: ": no protection until repaired." });
    else if (more.armour === "repaired") sentences.push({ name: "Armour repaired", tail: "." });
    else if (more.armour === "none") sentences.push({ name: "Armour damaged", tail: ": you wear no armour, so nothing changes." });
    for (const id of more.started ?? []) {
      const entry = context.lasting(id);
      if (entry) sentences.push({ name: lastingName(context.statName(entry.stat), entry.by), tail: ` ${lastingWhen(entry.label, entry.endsAt).replace(/^./, (first) => first.toLowerCase())}` });
    }
    const ended = [...new Set((more.ended ?? []).map((entry) => entry.stat))];
    for (const stat of ended) sentences.push({ name: "Ended", tail: `: ${context.statName(stat)} back to ${context.effective(stat)}.` });
  }
  // P50: the assault value set or moved here.
  const assault = more?.assault;
  if (assault?.set) sentences.push({ name: `Assault value set to ${assaultTotal(assault.now)}`, tail: "." });
  else if (assault?.by) sentences.push(assaultChange(assault.by, assault.now));
  const last = parts[parts.length - 1];
  if (last && changed.notes.includes("poisonedByFirstWound")) last.tail += `, ${POISONED_NOTE}`;
  for (const part of parts) part.tail += part === last ? "." : ", ";
  const all = [...parts, ...sentences];
  all.forEach((part, index) => {
    if (index < all.length - 1 && (index >= parts.length - 1)) part.tail += " ";
  });
  const [head, ...rest] = all;
  if (!head) return null;
  return { lead: "", name: head.name, tail: head.tail, ...(rest.length > 0 ? { more: rest } : {}) };
}

/** P50: the assault value as the sheet and a total show it: "0", "−2", "2". No plus sign. */
export function assaultTotal(value: number): string {
  return value < 0 ? signed(value) : String(value);
}

/** P50: a change to the assault value: "**Assault value −2** (total: −2)." */
export function assaultChange(by: number, now: number): { name: string; tail: string } {
  return { name: `Assault value ${signed(by)}`, tail: ` (total: ${assaultTotal(now)}).` };
}

/** P42: the plain clause Changed here ends with when a fight's first Wound took Talent. */
export const POISONED_NOTE = "poisoned by the first Wound";

/** P42, the fight card before any Wound: "The first Wound in this fight also takes 1 Talent." */
export function firstWoundStakes(by: number): string {
  return `The first Wound in this fight also takes ${Math.abs(by)} Talent.`;
}

/**
 * P42, the fight card once the first Wound has taken its Talent: "Poisoned by the first Wound: **Talent −1**."
 * At the floor: "Poisoned by the first Wound: **Talent stays at 2**, the lowest it can go."
 */
export function firstWoundLine(moved: number, floor: number): ReasonText {
  return moved !== 0
    ? { lead: "Poisoned by the first Wound: ", name: `Talent ${signed(moved)}`, tail: "." }
    : { lead: "Poisoned by the first Wound: ", name: `Talent stays at ${floor}`, tail: ", the lowest it can go." };
}

/**
 * P42: the muted line under a passage whose change the app does not apply yet, built from its kind and
 * amount. Adjust your sheet sits under it.
 */
export function byHandLine(byHand: { kind: "lasting" | "case"; by: number }, statName: string): string {
  const change = `the text ${byHand.by < 0 ? "takes" : "gives"} ${Math.abs(byHand.by)} ${statName}`;
  if (byHand.kind === "lasting") {
    return `Not applied yet: ${change} until something in the passage ends it. Take it now with Adjust your sheet, and put it back when it ends.`;
  }
  return `Not applied yet: ${change} in one case the app can't check. Use Adjust your sheet if it applies to you.`;
}

/** P41: the second sentence of Changed here for an item whose Advantage the app does not apply yet. */
export const ADVANTAGE_NOT_APPLIED = "Its Advantage in a fight isn't applied yet.";

/** P41: a test result's steps the stakes line can name: gold and Talent. Null for any other step. */
function stakeWords(effects: readonly Effect[]): string[] | null {
  const words: string[] = [];
  for (const effect of effects) {
    if (effect.op === "adjustGold") words.push(effect.by > 0 ? `you gain ${effect.by} gold` : `you pay ${-effect.by} gold`);
    else if (effect.op === "adjustStat" && effect.stat === "talent") words.push(effect.by > 0 ? `you gain ${effect.by} Talent` : `you lose ${-effect.by} Talent`);
    else return null;
  }
  return words;
}

/**
 * P41: the test card's stakes line for a test whose results both stay here and name a gold or Talent
 * change. Before the roll: "Pass: you gain 3 gold. Fail: nothing changes. Then choose below." After it:
 * "The test passed. You gain 3 gold. Choose below." A drain at the floor reads "Talent stays at 2, the
 * lowest it can go." Empty for any other test, which keeps the P32 lines.
 */
export function stakesLine(
  pass: readonly Effect[] | null,
  fail: readonly Effect[] | null,
  roll: { success: boolean } | null,
  floor: { held: boolean; value: number },
): string {
  if (!pass || !fail) return "";
  const passWords = stakeWords(pass);
  const failWords = stakeWords(fail);
  if (!passWords || !failWords || passWords.length + failWords.length === 0) return "";
  const said = (words: string[]) => (words.length > 0 ? words.join(" and ") : "nothing changes");
  if (!roll) return `Pass: ${said(passWords)}. Fail: ${said(failWords)}. Then choose below.`;
  const words = roll.success ? passWords : failWords;
  const drained = (roll.success ? pass : fail).some((effect) => effect.op === "adjustStat" && effect.stat === "talent" && effect.by < 0);
  const result = drained && floor.held ? `Talent stays at ${floor.value}, the lowest it can go` : said(words);
  return `The test ${roll.success ? "passed" : "failed"}. ${capital(result)}. Choose below.`;
}

/**
 * P42: the test card's stakes line for a section's test whose results both move on and name a gold or
 * Talent change. The change is taken as the player takes the turn. Before the roll: "Pass: nothing
 * changes. Fail: you lose 1 Talent. Then take the turn below." After a fail: "The test failed. You lose 1
 * Talent when you take the turn below." With Talent at the floor: "The test failed. Talent stays at 2, the
 * lowest it can go. Take the turn below." Empty for any other test, which keeps the earlier lines.
 */
export function moveOnStakesLine(
  pass: readonly Effect[] | null,
  fail: readonly Effect[] | null,
  roll: { success: boolean } | null,
  floor: { at: boolean; value: number },
): string {
  if (!pass || !fail) return "";
  const passWords = stakeWords(pass);
  const failWords = stakeWords(fail);
  if (!passWords || !failWords || passWords.length + failWords.length === 0) return "";
  const said = (words: string[]) => (words.length > 0 ? words.join(" and ") : "nothing changes");
  if (!roll) return `Pass: ${said(passWords)}. Fail: ${said(failWords)}. Then take the turn below.`;
  const effects = roll.success ? pass : fail;
  const words = roll.success ? passWords : failWords;
  const head = `The test ${roll.success ? "passed" : "failed"}.`;
  const drainsOnly = effects.length > 0 && effects.every((effect) => effect.op === "adjustStat" && effect.stat === "talent" && effect.by < 0);
  if (drainsOnly && floor.at) return `${head} Talent stays at ${floor.value}, the lowest it can go. Take the turn below.`;
  if (words.length === 0) return `${head} Nothing changes. Take the turn below.`;
  return `${head} ${capital(words.join(" and "))} when you take the turn below.`;
}

/**
 * P43: one change a result made, live on the card that caused it: "You lose 1 Talent: Talent 9 → 8." The
 * stat and its values are the bold part. `asked` is what the text asked for, signed; `from` and `to` are what
 * the sheet did. The floor and the maximum reuse P41's and P42's wording.
 */
export interface LiveChange {
  stat: "talent" | "vitality" | "gold";
  label: string;
  from: number;
  to: number;
  asked: number;
}

export function liveChangeLine(change: LiveChange, floor: number, max: number): ReasonText {
  const { label, from, to, asked } = change;
  const moved = to - from;
  const name = `${label} ${from} → ${to}`;
  if (change.stat === "gold") {
    if (asked >= 0) return { lead: `You gain ${asked} gold: `, name, tail: "." };
    if (moved > asked) return { lead: `You pay ${-moved} gold: `, name, tail: ` (the text asked for ${-asked}, you had ${from}).` };
    return { lead: `You pay ${-asked} gold: `, name, tail: "." };
  }
  if (asked < 0) {
    if (moved === 0) return { lead: "", name: `${label} stays at ${floor}`, tail: ", the lowest it can go." };
    if (moved > asked) return { lead: `You lose ${-moved} ${label}: `, name, tail: ` (the text asked for ${-asked}, ${label} stops at ${floor}).` };
    return { lead: `You lose ${-asked} ${label}: `, name, tail: "." };
  }
  if (moved === 0) return { lead: "", name: `${label} stays at ${max}`, tail: ", its maximum." };
  if (moved < asked) return { lead: `You gain ${moved} ${label}: `, name, tail: ` (the text gave ${asked}, ${label} stops at ${max}).` };
  return { lead: `You gain ${asked} ${label}: `, name, tail: "." };
}

/** P43: "You take 1 Wound: Vitality 3 → 2." A Wound the text says ignores armour says so ("They ignore armour."). */
export function woundLine(count: number, from: number, to: number, ignoresArmour: boolean): ReasonText {
  const lead = `You take ${count} ${count === 1 ? "Wound" : "Wounds"}: `;
  const tail = ignoresArmour ? (count === 1 ? ". It ignores armour." : ". They ignore armour.") : ".";
  return { lead, name: `Vitality ${from} → ${to}`, tail };
}

/** P43: the label on the armour toggle, the same in both states. */
export const IGNORE_WOUND_LABEL = "Ignore this Wound with armour";

function uses(count: number): string {
  return count === 1 ? "1 use" : `${count} uses`;
}

/** P43: under the toggle while it is off: what the armour can do and the uses it has left. */
export function armourOffLine(kind: string, rating: number, left: number): ReasonText {
  return {
    lead: "Your ",
    name: kind,
    tail: ` armour can ignore a Wound up to ${rating} ${rating === 1 ? "time" : "times"} in an adventure. It has ${uses(left)} left.`,
  };
}

/** P43: beside the toggle once it is on. */
export function armourOnLine(kind: string, left: number): ReasonText {
  return { lead: "This Wound is ignored. Your ", name: kind, tail: ` armour has ${uses(left)} left.` };
}

/** P43: worn armour with no protection left gets no toggle, only this line. */
export const ARMOUR_SPENT_LINE = "Your armour has no protection left, so it can't ignore this Wound.";

/** P43: how a result line ends: the turn below, or the choices below (a result that stays here). */
export function thenLine(moves: boolean): string {
  return moves ? "Then take the turn below." : "Then choose below.";
}

/** P43: the sheet's Armour row. */
export function armourRow(kind: string, left: number, rating: number): ReasonText {
  return { lead: "", name: kind, tail: ` · ${left} of ${rating} protection left${left === 0 ? " (needs repair)" : ""}.` };
}

/** P43: "Talent −1 until you leave by the yard door (§407)." for Changed here and In effect. */
export function lastingName(statName: string, by: number): string {
  return `${statName} ${signed(by)}`;
}

export function lastingWhen(label: string, endsAt: readonly string[] | "manual"): string {
  const where = Array.isArray(endsAt) && endsAt.length > 0 ? ` (${endsAt.map((id) => `§${id}`).join(", ")})` : "";
  return `${capital(label)}${where}.`;
}

/** P43: Pay here, after a payment: "Paid 5 gold: Vitality +1." */
export function paidLine(price: number, gives: string): ReasonText {
  return { lead: price > 0 ? `Paid ${price} gold: ` : "Done: ", name: gives, tail: "." };
}

/** P43: what an offer gives, as "Vitality +1" or "Talent +2, Vitality +2" or "Armour repaired". */
export function offerGives(effects: readonly Effect[], statName: (id: string) => string): string {
  const parts: string[] = [];
  for (const effect of effects) {
    if (effect.op === "adjustStat") parts.push(`${statName(effect.stat)} ${signed(effect.by)}`);
    else if (effect.op === "restoreMax") parts.push(`${statName(effect.stat)} to its maximum`);
    else if (effect.op === "armourRepair") parts.push("Armour repaired");
    else if (effect.op === "adjustGold") parts.push(`Gold ${signed(effect.by)}`);
  }
  return parts.join(", ");
}

/** P43: the effect line under an offer's name: "Restores 1 Vitality." or "Light or Medium armour goes back to full protection." */
export function offerEffect(effects: readonly Effect[], statName: (id: string) => string): string {
  const parts: string[] = [];
  for (const effect of effects) {
    if (effect.op === "adjustStat") parts.push(effect.by > 0 ? `Restores ${effect.by} ${statName(effect.stat)}.` : `${statName(effect.stat)} ${signed(effect.by)}.`);
    else if (effect.op === "restoreMax") parts.push(`Restores ${statName(effect.stat)} to its maximum.`);
    else if (effect.op === "armourRepair") {
      const only = effect.only?.map((kind) => capital(kind));
      parts.push(only && only.length > 0 ? `${only.join(" or ")} armour goes back to full protection.` : "Your armour goes back to full protection.");
    } else if (effect.op === "adjustGold") parts.push(`Gold ${signed(effect.by)}.`);
  }
  return parts.join(" ");
}

/** P43: the muted reasons under an offer that can't be paid for now, as one chain. */
export type WhyBlock =
  | { kind: "gold"; have: number; need: number }
  | { kind: "noArmour" }
  | { kind: "armourKind"; worn: string; only: string[] }
  | { kind: "armourFull" }
  | { kind: "atMax"; stat: string; max: number }
  | { kind: "limit"; limit: number }
  | { kind: "bought" }
  | { kind: "shield" }
  | { kind: "heavy"; room: { now: number; limit: number; after: number; drop: number }; label: string; weight: number };

export function offerWhy(blocks: readonly WhyBlock[], statName: (id: string) => string): ReasonText {
  // Text and bold names in turn: numbers, armour kinds and stat names are bold, as in P41's reasons.
  type Part = string | { b: string };
  const clauses: Part[][] = [];
  const sentences: Part[][] = [];
  for (const block of blocks) {
    if (block.kind === "gold") clauses.push(["You have ", { b: String(block.have) }, " gold and need ", { b: String(block.need) }]);
    else if (block.kind === "noArmour") clauses.push(["you wear no armour to repair"]);
    else if (block.kind === "armourKind") {
      const only: Part[] = block.only.flatMap((kind, index) => (index === 0 ? [{ b: kind }] : [" or ", { b: kind }]));
      clauses.push(["your armour is ", { b: block.worn }, "; the smith only repairs ", ...only]);
    } else if (block.kind === "armourFull") clauses.push(["your armour already has all its protection"]);
    else if (block.kind === "limit") clauses.push([`this can be paid for ${block.limit === 1 ? "once" : `${block.limit} times`} here`]);
    // P44: a shield needs a one-handed weapon (P31); the heavy limit names the counts.
    else if (block.kind === "shield") clauses.push(["a shield goes only with a one-handed weapon"]);
    else if (block.kind === "heavy") {
      clauses.push(["heavy items ", { b: `${block.room.now} of ${block.room.limit}` }, `; buying the ${lowerFirst(block.label)} (${heavyTag(block.weight)}) would make `, { b: String(block.room.after) }]);
      sentences.push(["Drop ", { b: String(block.room.drop) }, " heavy first."]);
    } else if (block.kind === "atMax") sentences.push([{ b: statName(block.stat) }, ` is already at its maximum, ${block.max}.`]);
  }
  const parts: Part[] = [];
  clauses.forEach((clause, index) => {
    const [first, ...rest] = clause;
    if (index > 0) parts.push(", and ");
    parts.push(index === 0 && typeof first === "string" ? capital(first) : (first ?? ""), ...rest);
  });
  if (parts.length > 0) parts.push(".");
  for (const sentence of sentences) {
    if (parts.length > 0) parts.push(" ");
    parts.push(...sentence);
  }
  // Fold into lead, then bold name and the text after it.
  const reason: ReasonText = { lead: "", name: "", tail: "" };
  const more: { name: string; tail: string }[] = [];
  for (const part of parts) {
    if (typeof part === "string") {
      if (more.length > 0) more[more.length - 1]!.tail += part;
      else if (reason.name) reason.tail += part;
      else reason.lead += part;
    } else if (!reason.name) reason.name = part.b;
    else more.push({ name: part.b, tail: "" });
  }
  return more.length > 0 ? { ...reason, more } : reason;
}

/** P43: the win choice after the first Wound ended the fight (`onWound.turnTo`). */
export const WOUND_ENDED_WHY = "You took a Wound, so this fight ended before you won.";
/** P43: the Wound choice after a win with no Wound. */
export const WON_UNHURT_WHY = "You won without taking a Wound.";

/** P47: a die case's faces, "1–3", or one face, "6". */
export function dieCaseFaces(from: number, to: number): string {
  return from === to ? `${from}` : `${from}–${to}`;
}

/** P47: a die case's row text: what it is, then the change, "Green reed · Talent −1". No full stop. */
export function dieCaseGives(name: string | undefined, statName: string, by: number): string {
  const change = `${statName} ${by < 0 ? "−" : "+"}${Math.abs(by)}`;
  return name ? `${name} · ${change}` : change;
}

/**
 * P47: what the die roll is about, for the muted reason under the choices: the shared last word of the case names
 * ("reed" from "Green reed" and "Dry reed"), else "die".
 */
export function dieRollTopic(names: readonly (string | undefined)[]): string {
  const last = names.map((name) => name?.trim().split(/\s+/).pop()?.toLowerCase() ?? "");
  const first = last[0] ?? "";
  return first && last.every((word) => word === first) ? first : "die";
}

/** P47: why the choices wait, before the roll and after it. */
export function dieRollWhy(topic: string, rolled: boolean): string {
  return rolled ? `Apply the ${topic} result first.` : `Roll and apply the ${topic} result first.`;
}

/**
 * P47: the live line under the applied case: the case's own sentence when the text names it, then the change,
 * "You lose 1 Talent: Talent 9 → 8." or "Talent stays at 2, the lowest it can go." It never mentions a re-roll.
 */
export function dieCaseLine(line: string | undefined, change: LiveChange, floor: number, max: number): ReasonText {
  const said = liveChangeLine(change, floor, max);
  return line ? { ...said, lead: `${line} ${said.lead}` } : said;
}

/**
 * P48: why a choice on a die table is muted. Before the roll: "Roll the die first." / "Roll the dice first."
 * After it: "Your roll was 4: this way is for 1–2." A band that opens several ways reads "these ways are for 7–12".
 */
export function dieTableWhy(dice: 1 | 2, total: number | null, band: { from: number; to: number; choices: readonly string[] } | null): string {
  if (total === null) return dice === 2 ? "Roll the dice first." : "Roll the die first.";
  if (!band) return `Your roll was ${total}.`;
  const range = band.from === band.to ? `${band.from}` : `${band.from}–${band.to}`;
  return `Your roll was ${total}: ${band.choices.length > 1 ? "these ways are" : "this way is"} for ${range}.`;
}
