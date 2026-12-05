import { describe, expect, it } from "vitest";
import { acceptTest, adventureOver, choose, endedBy, holdTestRoll, rerollTestDie, rollCombatRound, startSession, undo, visibleChoices, woundHeld } from "../../src/engine/rules";
import { fixtureCharacter } from "../../src/engine/creation";
import { demoSystem, ravineBook } from "../../src/format/demo";
import type { Session } from "../../src/format/types";
import { gameOverLine } from "../../src/ui/wording";

/** Every die comes up 6, so 6 + 6 = 12 misses Talent 9 and each round is a Wound. */
const sixes = () => 0.999;

function ravine(): Session {
  return startSession(ravineBook, demoSystem, fixtureCharacter(demoSystem));
}

function loseAllRounds(session: Session): Session {
  let next = session;
  for (let round = 0; round < 3; round += 1) next = rollCombatRound(next, ravineBook, demoSystem, sixes);
  return next;
}

describe("P33 game over (original sample: The Ash Ravine)", () => {
  it("a lost fight with no losing section stays on the section and ends the adventure", () => {
    const atFight = choose(ravine(), ravineBook, demoSystem, "cross-bridge");
    expect(atFight.state.sectionId).toBe("5");
    expect(adventureOver(ravineBook, atFight.state)).toBe(false);
    const lost = loseAllRounds(atFight);
    expect(lost.state.sectionId).toBe("5");
    expect(lost.state.stats.vitality).toBe(0);
    expect(lost.state.pending).toBeNull();
    expect(adventureOver(ravineBook, lost.state)).toBe(true);
    expect(() => rollCombatRound(lost, ravineBook, demoSystem, sixes)).toThrow("The adventure is over.");
  });

  it("undo rewinds the last fight round and leaves game over", () => {
    const lost = loseAllRounds(choose(ravine(), ravineBook, demoSystem, "cross-bridge"));
    const back = undo(lost);
    expect(adventureOver(ravineBook, back.state)).toBe(false);
    expect(back.state.stats.vitality).toBe(1);
    expect(back.state.pending).toEqual({ kind: "combat", sectionId: "5", round: 2 });
  });

  it("a fight with a losing section still turns there and is not game over", () => {
    const lost = loseAllRounds(choose(ravine(), ravineBook, demoSystem, "wade-ford"));
    expect(lost.state.sectionId).toBe("12");
    expect(lost.state.stats.vitality).toBe(0);
    expect(adventureOver(ravineBook, lost.state)).toBe(false);
  });

  it("P37: a stay-here Wound to 0 keeps the roll held with Fortune until the result is taken", () => {
    const atTest = choose(ravine(), ravineBook, demoSystem, "climb-scree");
    const held = holdTestRoll(atTest, ravineBook, demoSystem, sixes, [6, 6]);
    expect(held.state.stats.vitality).toBe(0);
    expect(held.state.sectionId).toBe("17");
    expect(held.state.pending?.kind).toBe("test");
    expect(woundHeld(ravineBook, held.state)).toBe(true);
    expect(adventureOver(ravineBook, held.state)).toBe(false);
    expect(endedBy(ravineBook, held.state)).toBeNull();
    const section = ravineBook.sections.find((entry) => entry.id === "17");
    expect(section && visibleChoices(section, held.state)).toEqual([]);
    expect(() => choose(held, ravineBook, demoSystem, "back-down")).toThrow();

    // Taking the result without spending Fortune ends the adventure on §17.
    const fortune = held.state.stats.fortune;
    const taken = acceptTest(held, ravineBook, demoSystem);
    expect(taken.state.pending).toBeNull();
    expect(taken.state.sectionId).toBe("17");
    expect(taken.state.stats.vitality).toBe(0);
    expect(taken.state.stats.fortune).toBe(fortune);
    expect(taken.state.rolls.at(-1)?.success).toBe(false);
    expect(woundHeld(ravineBook, taken.state)).toBe(false);
    expect(adventureOver(ravineBook, taken.state)).toBe(true);
    expect(endedBy(ravineBook, taken.state)).toBe("test-wound");
    expect(() => choose(taken, ravineBook, demoSystem, "back-down")).toThrow();

    // Undo turn rewinds the take, then the roll.
    const back = undo(taken);
    expect(back.state.pending?.kind).toBe("test");
    expect(adventureOver(ravineBook, back.state)).toBe(false);
    const before = undo(back);
    expect(before.state.pending).toBeNull();
    expect(before.state.stats.vitality).toBe(3);
  });

  it("P37: a Fortune re-roll that turns the held fail into a pass takes the Wound back", () => {
    const atTest = choose(ravine(), ravineBook, demoSystem, "climb-scree");
    const held = holdTestRoll(atTest, ravineBook, demoSystem, sixes, [6, 6]);
    const fortune = held.state.stats.fortune ?? 0;
    expect(fortune).toBeGreaterThanOrEqual(demoSystem.fortuneRerollCost);
    const rerolled = rerollTestDie(held, ravineBook, demoSystem, 0, sixes, 1);
    expect(rerolled.state.pending?.kind === "test" && rerolled.state.pending.roll.success).toBe(true);
    expect(rerolled.state.stats.vitality).toBe(3);
    expect(rerolled.state.stats.fortune).toBe(fortune - demoSystem.fortuneRerollCost);
    expect(woundHeld(ravineBook, rerolled.state)).toBe(false);
    expect(adventureOver(ravineBook, rerolled.state)).toBe(false);
    const on = acceptTest(rerolled, ravineBook, demoSystem);
    expect(on.state.sectionId).toBe("20");
  });

  it("P37: a held result that stays here with Vitality above 0 still cannot be taken; the choices settle it", () => {
    const atTest = choose(ravine(), ravineBook, demoSystem, "climb-scree");
    const healthy = { ...atTest, state: { ...atTest.state, stats: { ...atTest.state.stats, vitality: 6 } } };
    const held = holdTestRoll(healthy, ravineBook, demoSystem, sixes, [6, 6]);
    expect(held.state.stats.vitality).toBe(3);
    expect(woundHeld(ravineBook, held.state)).toBe(false);
    expect(() => acceptTest(held, ravineBook, demoSystem)).toThrow("This result stays here.");
    expect(choose(held, ravineBook, demoSystem, "back-down").state.sectionId).toBe("1");
  });

  it("a lost fight is game over by the fight, not by a test", () => {
    const lost = loseAllRounds(choose(ravine(), ravineBook, demoSystem, "cross-bridge"));
    expect(endedBy(ravineBook, lost.state)).toBe("fight");
  });

  it("names the section and the enemy on the card", () => {
    expect(gameOverLine("5", "Cinder hound")).toBe("You fell at §5 fighting the Cinder hound.");
    expect(gameOverLine("44", "The Grey Warden")).toBe("You fell at §44 fighting The Grey Warden.");
  });
});
