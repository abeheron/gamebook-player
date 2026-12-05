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
 * ticks, or (P37) a fight win ticks.
 */
export function ticksOnSection(section: Section): { id: string; label: string }[] {
  const seen = new Set<string>();
  const ticks: { id: string; label: string }[] = [];
  const effects = [
    ...(section.enter?.effects ?? []),
    ...(section.choices ?? []).flatMap((choice) => choice.effects ?? []),
    ...(section.combat?.win?.effects ?? []),
  ];
  for (const effect of effects) {
    if (effect.op !== "tick" || seen.has(effect.id)) continue;
    seen.add(effect.id);
    ticks.push({ id: effect.id, label: effect.label });
  }
  return ticks;
}

/** A reason line with one name in bold, as names are in Keywords & ticks (P37). */
export interface ReasonText {
  lead: string;
  name: string;
  tail: string;
}

export function plainReason(text: string): ReasonText {
  return { lead: text, name: "", tail: "" };
}

export function reasonString(reason: ReasonText): string {
  return reason.lead + reason.name + reason.tail;
}

/** P37: under a choice that needs a keyword the player does not have. */
export function missingKeywordReason(label: string): ReasonText {
  return { lead: "You do not have the keyword ", name: label, tail: "." };
}

/** A box label such as "§172 box" already says box, so the line does not say it twice. */
function boxName(label: string): string {
  return label.replace(/\s+box$/i, "");
}

/** P37, Never skip: under every option but Continue on a section whose enter jump applies. */
export function mustGoReason(because: JumpReason, to: string): ReasonText {
  if (because.kind === "keyword") return { lead: "You have the keyword ", name: because.label, tail: `, so you must go to §${to}.` };
  if (because.kind === "ticked") return { lead: "The ", name: boxName(because.label), tail: ` box is ticked, so you must go to §${to}.` };
  return plainReason(`You must go to §${to}.`);
}

/** P37, Skip with note: the line under the landing section's title. */
export function skippedNote(note: SkipNote): ReasonText {
  if (note.because.kind === "keyword") return { lead: `Skipped §${note.from} because you have the keyword `, name: note.because.label, tail: "." };
  if (note.because.kind === "ticked") return { lead: `Skipped §${note.from} because the `, name: boxName(note.because.label), tail: " box is ticked." };
  return plainReason(`Skipped §${note.from}.`);
}

/**
 * Why a choice is locked. `testName` names the section's test for a fail-only choice: the
 * skill's label, or the stat's label (Talent) for a plain test.
 */
export function blockedBecause(condition: Condition, testName = "Talent"): string {
  switch (condition.op) {
    case "testFailed":
      return failOnlyReason(testName);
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
