import type { Choice, GameState, PendingTest, Section, TestDef } from "../format/types";

/** P38: tests started from a choice ("If you want to …, Test Search and if you succeed, turn to N"). */

export type TestChoice = Choice & { test: TestDef };

export function isTestChoice(choice: Choice): choice is TestChoice {
  return choice.test !== undefined;
}

/** The section's choice tests, in the book's order. */
export function choiceTests(section: Section): TestChoice[] {
  return (section.choices ?? []).filter(isTestChoice);
}

/** The held test roll on this section, or null. */
export function heldTestHere(section: Section, state: GameState): PendingTest | null {
  const pending = state.pending;
  return pending?.kind === "test" && pending.sectionId === section.id ? pending : null;
}

/**
 * The choice tests on this section with a failed roll this visit: settled ones, and a held roll that
 * has failed. A Fortune re-roll that turns a held fail into a pass takes it off the list.
 */
export function failedChoiceTests(section: Section, state: GameState): Set<string> {
  const failed = new Set(state.launched?.sectionId === section.id ? state.launched.failed : []);
  const held = heldTestHere(section, state);
  if (held?.choiceId && !held.roll.success) failed.add(held.choiceId);
  return failed;
}

/** P38, `allTestsFailed`: every choice test on the section has a failed roll. */
export function allChoiceTestsFailed(section: Section, state: GameState): boolean {
  const tests = choiceTests(section);
  if (tests.length === 0) return false;
  const failed = failedChoiceTests(section, state);
  return tests.every((choice) => failed.has(choice.id));
}

/** The test a held roll belongs to: a choice's own test, or the section's. */
export function heldTestDef(section: Section, pending: Pick<PendingTest, "choiceId">): TestDef | undefined {
  if (pending.choiceId === undefined) return section.test;
  return section.choices?.find((choice) => choice.id === pending.choiceId)?.test;
}
