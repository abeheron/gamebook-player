import type { KeywordBonus, NamedValue, SkillRank, SystemDef, TestDef } from "../format/types";
import { skillAdjustment } from "./skills";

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
  target: number;
}

/** Every term of the target. Bonuses from several keywords add together, with no cap (P38). */
export function targetParts(
  test: TestDef,
  state: { stats: Record<string, number>; skills: readonly SkillRank[]; keywords: readonly NamedValue[] },
  system: SystemDef,
  pick?: string,
): TargetParts {
  const stat = state.stats[test.stat];
  if (stat === undefined) throw new Error(`Missing stat ${test.stat}`);
  const skill = usedSkill(system, state.skills, test, pick);
  const skillBonus = skillAdjustment(system, state.skills, skill);
  const keywords = keywordTerms(test, state.keywords).filter((term) => term.held).map(({ held: _held, ...bonus }) => bonus);
  const modifier = test.modifier ?? 0;
  const target = stat + modifier + skillBonus + keywords.reduce((sum, bonus) => sum + bonus.amount, 0);
  return { stat, modifier, skill, skillBonus, keywords, target };
}

export function testTarget(
  test: TestDef,
  state: { stats: Record<string, number>; skills: readonly SkillRank[]; keywords: readonly NamedValue[] },
  system: SystemDef,
  pick?: string,
): number {
  return targetParts(test, state, system, pick).target;
}
