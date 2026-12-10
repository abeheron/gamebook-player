import type { Armour, ArmourKind, KeywordBonus, LastingNow, NamedValue, SkillRank, SystemDef, TestDef } from "../format/types";
import { skillAdjustment } from "./skills";
import { armourPenalty, effectiveStat } from "./armour";
import { heavyCount } from "./items";
import type { GameState } from "../format/types";

/** The parts of the state a target reads. P43: armour worn and lasting changes too. */
export type TargetState = {
  stats: Record<string, number>;
  skills: readonly SkillRank[];
  keywords: readonly NamedValue[];
  armour?: Armour | null;
  lasting?: readonly LastingNow[];
  /** P44: the sheet's heavy things, for a test with a modifier per heavy item. */
  items?: GameState["items"];
  weapon?: GameState["weapon"];
  wielding?: GameState["wielding"];
  shield?: boolean;
};

/**
 * P38: the one place a test's target is worked out. The roll, a Fortune re-roll, held-roll restore and
 * the formula line all use it: stat + modifier + skill bonus + the bonuses for keywords held now.
 */

/** The skills a test may use, in the book's order: none, one, or (P38) two to pick from. */
export function testSkills(test: Pick<TestDef, "skill" | "skills">): string[] {
  if (test.skills) return [...test.skills];
  return test.skill ? [test.skill] : [];
}

/** The pre-selected skill: the one with the better bonus for this character, a tie taking the first named. */
export function defaultSkill(system: SystemDef, skills: readonly SkillRank[], test: Pick<TestDef, "skill" | "skills">): string | undefined {
  let best: string | undefined;
  let bestBonus = Number.NEGATIVE_INFINITY;
  for (const id of testSkills(test)) {
    const bonus = skillAdjustment(system, skills, id);
    if (bonus > bestBonus) {
      best = id;
      bestBonus = bonus;
    }
  }
  return best;
}

/** The skill a roll uses: the player's pick when the test offers it, else the pre-selected one. */
export function usedSkill(
  system: SystemDef,
  skills: readonly SkillRank[],
  test: Pick<TestDef, "skill" | "skills">,
  pick?: string,
): string | undefined {
  if (pick !== undefined && test.skills?.includes(pick)) return pick;
  return defaultSkill(system, skills, test);
}

/** Each keyword bonus on the test, and whether the player holds that keyword now. */
export function keywordTerms(test: Pick<TestDef, "keywordBonuses">, keywords: readonly NamedValue[]): (KeywordBonus & { held: boolean })[] {
  return (test.keywordBonuses ?? []).map((bonus) => ({ ...bonus, held: keywords.some((keyword) => keyword.id === bonus.keyword) }));
}

export interface TargetParts {
  stat: number;
  modifier: number;
  /** The skill used, or undefined for a test that names none. */
  skill: string | undefined;
  skillBonus: number;
  /** Bonuses for keywords the player holds, in the book's order. */
  keywords: KeywordBonus[];
  /** P43: worn armour's penalty on Stealth, Swimming and Climbing, its full rating. Null when none applies. */
  armour: { kind: ArmourKind; penalty: number } | null;
  /** P44: heavy items carried and the modifier for each (§489's shape). Null when the test has none. */
  heavy: { count: number; per: number } | null;
  target: number;
}

/** Every term of the target. Bonuses from several keywords add together, with no cap (P38). */
export function targetParts(
  test: Pick<TestDef, "stat" | "skill" | "skills" | "keywordBonuses" | "modifier" | "perHeavy">,
  state: TargetState,
  system: SystemDef,
  pick?: string,
): TargetParts {
  // P43: a lasting change counts, and the floor applies to the stat it leaves.
  const stat = effectiveStat(system, state, test.stat);
  const skill = usedSkill(system, state.skills, test, pick);
  const skillBonus = skillAdjustment(system, state.skills, skill);
  const keywords = keywordTerms(test, state.keywords).filter((term) => term.held).map(({ held: _held, ...bonus }) => bonus);
  const modifier = test.modifier ?? 0;
  const penalty = armourPenalty(state.armour, skill);
  const armour = penalty > 0 && state.armour ? { kind: state.armour.kind, penalty } : null;
  const heavy = test.perHeavy && state.items ? { count: heavyCount({ armour: null, shield: false, weapon: null, wielding: null, ...state } as GameState), per: test.perHeavy } : null;
  const target = stat + modifier + skillBonus + keywords.reduce((sum, bonus) => sum + bonus.amount, 0) - penalty + (heavy ? heavy.count * heavy.per : 0);
  return { stat, modifier, skill, skillBonus, keywords, armour, heavy, target };
}

export function testTarget(
  test: Pick<TestDef, "stat" | "skill" | "skills" | "keywordBonuses" | "modifier" | "perHeavy">,
  state: TargetState,
  system: SystemDef,
  pick?: string,
): number {
  return targetParts(test, state, system, pick).target;
}
