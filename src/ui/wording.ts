import type { Condition, JumpReason, Section, SkipNote, SystemDef, WeaponType } from "../format/types";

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
): TextPart[][] {
  const terms: TextPart[][] = [[{ text: `${dice} ≤ ${statLabelText} ${statValue}` }]];
  if (modifier !== 0) terms.push([{ text: modifier > 0 ? `+ ${modifier}` : `− ${Math.abs(modifier)}` }]);
  if (skill) terms.push([{ text: skill.bonus > 0 ? `+ ${skill.bonus} ${skill.label}` : `− ${Math.abs(skill.bonus)} ${skill.label}` }]);
  for (const bonus of keywords) terms.push([{ text: `+ ${bonus.amount} ` }, { text: bonus.label, strong: true }]);
  if (terms.length === 1) return terms;
  const total = statValue + modifier + (skill?.bonus ?? 0) + keywords.reduce((sum, bonus) => sum + bonus.amount, 0);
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
      return "You do not have the item.";
    case "keyword":
      return "You do not have the keyword.";
    case "statAtLeast":
      return "A sample stat is too low.";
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
};

/** The weapon line on the sheet and the creation summary, for example "One-handed weapon + shield". */
export function weaponSummary(weapon: WeaponType, shield: boolean): string {
  return WEAPON_TEXT[weapon].name + (shield ? " + shield" : "");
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
