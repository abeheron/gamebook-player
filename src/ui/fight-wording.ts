import type { DieReroll, Effect, FightTestResult, GameState, Section, SystemDef } from "../format/types";
import { edgeNow, fightFor, type EdgeNow } from "../engine/fight-edge";
import { statLabel } from "./wording";

/** P35 copy for the fight panel, approved with the sketch. */

export const EDGE_BADGE: Record<Exclude<EdgeNow, "none">, string> = {
  advantage: "Advantage",
  disadvantage: "Disadvantage",
  cancel: "Advantage and Disadvantage cancel",
};

/** The one-line rule under the badge. */
export const EDGE_RULE: Record<Exclude<EdgeNow, "none">, string> = {
  advantage: "You may re-roll any one die, after other re-rolls, and must take the second result. Once per round.",
  disadvantage: "You must re-roll the first 1 or 2 you roll each round, and take the second result.",
  cancel: "A magic weapon grants Advantage. If the fight also has Disadvantage, they cancel and neither applies.",
};

/**
 * The line that keeps the re-roll order explicit: automatic re-rolls first, then Fortune, then
 * Advantage. Empty for a plain fight with no automatic re-roll.
 */
export function rerollOrder(edge: EdgeNow, twoHanded: boolean): string {
  const twoHandedNote = "Your two-handed weapon re-rolls the first 6 automatically, before Fortune.";
  if (edge === "disadvantage") {
    const automatic = twoHanded
      ? "Re-rolls: Disadvantage is automatic, then your two-handed weapon's first 6, before Fortune."
      : "Re-rolls: Disadvantage is automatic, before Fortune.";
    return `${automatic} Then Fortune, then Advantage. Advantage does not apply in this fight.`;
  }
  if (edge === "advantage") {
    const lead = twoHanded ? `${twoHandedNote} ` : "";
    return `${lead}Re-rolls: Fortune first, then Advantage. The Advantage button is offered once this round, after Fortune.`;
  }
  if (edge === "cancel") {
    const lead = "No Advantage button, and no automatic re-roll of a 1 or 2. Fortune still works as usual.";
    return twoHanded ? `${lead} ${twoHandedNote}` : lead;
  }
  return twoHanded ? `Re-rolls: ${twoHandedNote.charAt(0).toLowerCase()}${twoHandedNote.slice(1)} Then Fortune.` : "";
}

const CAUSE: Record<DieReroll["by"], string> = {
  disadvantage: "Disadvantage",
  "two-handed": "Two-handed weapon",
  fortune: "Fortune",
  advantage: "Advantage",
};

/** "Disadvantage re-rolled a 2 to a 5." */
export function rerollLine(entry: DieReroll): string {
  return `${CAUSE[entry.by]} re-rolled ${article(entry.from)} to ${article(entry.to)}.`;
}

function article(face: number): string {
  return face === 8 || face === 11 || face === 18 ? `an ${face}` : `a ${face}`;
}

/** What a test result does to the fight, in the player's words, lower case: "fight with Disadvantage". */
export function stake(section: Section, state: GameState, system: SystemDef, result: FightTestResult): string {
  const test = section.test;
  const combat = section.combat;
  if (!test || !combat) return "";
  const branch = result === "pass" ? test.success : test.failure;
  if (branch?.to !== undefined) return `turn to §${branch.to}`;
  const ticked = fightFor(state, section.id)?.ticked ?? [];
  const edge = edgeNow(section, { ...state, fight: { sectionId: section.id, test: result, ticked } });
  const other = result === "pass" ? test.failure : test.success;
  // When the other result skips the fight, name the fight this result starts.
  const fight = other?.to !== undefined ? `fight the ${combat.label}, ${roundsText(combat.rounds, combat.modifier)}` : "fight";
  const steps = (branch?.effects ?? []).map((effect) => effectWords(effect, system, combat.wound.stat)).filter(Boolean);
  let how: string;
  if (edge === "advantage") how = `${fight} with Advantage`;
  else if (edge === "disadvantage") how = `${fight} with Disadvantage`;
  else if (edge === "cancel") how = `${fight}; Advantage and Disadvantage cancel`;
  // A sneak-style test: the other result grants Advantage, this one grants nothing.
  else if (other?.edge === "advantage" && !branch?.edge && steps.length === 0) how = `${fight} without Advantage`;
  else how = steps.length > 0 || fight !== "fight" ? fight : "fight as normal";
  return steps.length > 0 ? `${steps.join(", ")}, then ${how}` : how;
}

/**
 * "Waiting for the Swimming test. Pass: fight as normal. Fail: fight with Disadvantage." An optional
 * test takes the fail result on a skip: "… Fail or skip: fight without Advantage."
 */
export function waitingLine(testName: string, pass: string, fail: string, optional = false): string {
  return `Waiting for the ${testName} test. Pass: ${pass}. ${optional ? "Fail or skip" : "Fail"}: ${fail}.`;
}

/** "Pass · Fight as normal", "Skip · Fight without Advantage". */
export function outcomeLabel(heading: "Pass" | "Fail" | "Skip", words: string): string {
  return `${heading} · ${capital(words)}`;
}

/** The muted line on a skipped optional test: "Skipped. Fight without Advantage." */
export function skippedLine(words: string): string {
  return `Skipped. ${capital(words)}.`;
}

/**
 * "Win → §39. This fight has no losing section." Empty when the fight has a losing section. P39: a win
 * that opens the section's choices reads "Win → choose a way on. …".
 */
export function noLosingNote(combat: { then?: string; defeatSection?: string }): string {
  if (combat.defeatSection) return "";
  return combat.then === undefined
    ? "Win → choose a way on. This fight has no losing section."
    : `Win → §${combat.then}. This fight has no losing section.`;
}

/** P39: the line on a won fight's card, and the lead over its choices. */
export const WON_LINE = "You won. The ways on are below.";
export const WON_LEAD = "Once you have won, choose:";
export const BEFORE_WIN_WHY = "Only after you win the fight.";
export const FIGHT_OVER_CHOOSE = "Fight over → choose a way on";

/**
 * P39: the line under a fight's formula for one keyword bonus. When the bonus lowers the fight's
 * penalty it reads "The penalty is −2 with the keyword **Salt-friend**, which you have." (or ". You do
 * not have it."); otherwise it reads as on a test (P38).
 */
export function fightKeywordLine(
  modifier: number,
  amount: number,
  label: string,
  held: boolean,
): { lead: string; name: string; tail: string } {
  const lowered = modifier + amount;
  if (modifier < 0 && lowered <= 0) {
    const penalty = lowered === 0 ? "The penalty is 0" : `The penalty is −${Math.abs(lowered)}`;
    return { lead: `${penalty} with the keyword `, name: label, tail: held ? ", which you have." : ". You do not have it." };
  }
  return held
    ? { lead: `+${amount} for the keyword `, name: label, tail: ", which you have." }
    : { lead: `A +${amount} bonus applies with the keyword `, name: label, tail: ". You do not have it." };
}

/** The standing test card before a fight: "6 + 6 = 12. Swimming +2. Fail." even on a double. */
export function fightTestResultLine(faces: number[], total: number, success: boolean, skill: string): string {
  return `${faces.join(" + ")} = ${total}.${skill ? ` ${skill}.` : ""} ${success ? "Pass." : "Fail."}`;
}

function capital(words: string): string {
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

/** The note under a fight's formula: "1 round at this passage's penalty. …", "3 rounds at …". */
export function roundsNote(rounds: number): string {
  return `${roundCount(rounds)} at this passage's penalty. A miss is one Wound. Vitality at 0 ends the fight at the passage's defeat. Otherwise you win by finishing the rounds.`;
}

function roundCount(rounds: number): string {
  return rounds === 1 ? "1 round" : `${rounds} rounds`;
}

function roundsText(rounds: number, modifier = 0): string {
  const count = roundCount(rounds);
  if (modifier === 0) return count;
  return `${count} at ${modifier > 0 ? `+${modifier}` : `−${Math.abs(modifier)}`}`;
}

function effectWords(effect: Effect, system: SystemDef, woundStat: string): string {
  switch (effect.op) {
    case "adjustStat": {
      const amount = Math.abs(effect.by);
      if (effect.stat === woundStat && effect.by < 0) return amount === 1 ? "take a Wound" : `take ${amount} Wounds`;
      return `${effect.by < 0 ? "lose" : "gain"} ${amount} ${statLabel(system, effect.stat)}`;
    }
    case "adjustGold":
      return `${effect.by < 0 ? "pay" : "gain"} ${Math.abs(effect.by)} gold`;
    case "addItem":
      return `gain the ${effect.label}`;
    case "removeItem":
      return "lose an item";
    case "gainKeyword":
      return `gain the keyword ${effect.label}`;
    case "tick":
      return `tick ${effect.label}`;
    case "wound":
      return effect.count === 1 ? "take a Wound" : `take ${effect.count} Wounds`;
    case "armourDamage":
      return "damage your armour";
    case "armourRepair":
      return "repair your armour";
    case "restoreMax":
      return `restore ${statLabel(system, effect.stat)} to its maximum`;
    case "lasting":
      return `${effect.by < 0 ? "lose" : "gain"} ${Math.abs(effect.by)} ${statLabel(system, effect.stat)} ${effect.label}`;
    case "loseWeapon":
      return "lose your weapon";
    case "wear":
      return `wear ${effect.kind} armour`;
    case "addShield":
      return "take a shield";
    case "adjustMax":
      return `${effect.by < 0 ? "lose" : "gain"} ${Math.abs(effect.by)} maximum ${statLabel(system, effect.stat)}`;
    case "meal":
      return "eat a ration";
    case "setAssault":
      return `set your assault value to ${effect.value}`;
    case "adjustAssault":
      return `${effect.by < 0 ? "reduce" : "increase"} your assault value by ${Math.abs(effect.by)}`;
    default: {
      const unreachable: never = effect;
      return String(unreachable);
    }
  }
}

/** The muted reason under Fortune once Advantage's re-roll is spent this round. */
export const ADVANTAGE_USED_NOTE = "Advantage has already been used this round.";
