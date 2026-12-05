import { describe, expect, it } from "vitest";
import rawP38 from "../fixtures/p38-marsh.json";
import { canRestore } from "../../src/engine/restore";
import { p38Character } from "../../src/engine/creation";
import { allChoiceTestsFailed, failedChoiceTests } from "../../src/engine/launched";
import {
  acceptTest,
  adventureOver,
  choicesOpen,
  choose,
  endedBy,
  holdTestRoll,
  rerollTestDie,
  rollChoiceTest,
  startChoiceTest,
  startSession,
  undo,
  visibleChoices,
  woundHeld,
} from "../../src/engine/rules";
import { defaultSkill, targetParts, testTarget } from "../../src/engine/target";
import { demoSystem, p38Book } from "../../src/format/demo";
import { validateBook } from "../../src/format/validate";
import type { Section, Session, TestDef } from "../../src/format/types";
import { allFailedReason, formulaTerms, formulaText, keywordBonusLine, reasonString, resultTerms, rolledWithLine, testOptionLabel, totalTerm } from "../../src/ui/wording";
import { stayHint } from "../../src/ui/skill-test";

const never = () => 0.5;

function marsh(): Session {
  return startSession(p38Book, demoSystem, p38Character(demoSystem));
}

function walk(session: Session, ...choices: string[]): Session {
  let next = session;
  for (const id of choices) next = choose(next, p38Book, demoSystem, id);
  return next;
}

function section(id: string): Section {
  const found = p38Book.sections.find((entry) => entry.id === id);
  if (!found) throw new Error(`no section ${id}`);
  return found;
}

function choiceTest(sectionId: string, choiceId: string): TestDef {
  const test = section(sectionId).choices?.find((choice) => choice.id === choiceId)?.test;
  if (!test) throw new Error(`no test on ${choiceId}`);
  return test;
}

function fresh(raw: unknown = rawP38): Record<string, unknown> {
  return structuredClone(raw) as Record<string, unknown>;
}

describe("P38 the target rule", () => {
  it("adds the skill and each keyword held: Talent 9 + 2 Linguistics + 1 Reed-mark = 12", () => {
    const start = walk(marsh(), "reed-cutter", "take-mark", "glyph-wall");
    const test = section("130").test!;
    expect(testTarget(test, start.state, demoSystem)).toBe(12);
    expect(testTarget(test, walk(marsh(), "glyph-wall").state, demoSystem)).toBe(11);
  });

  it("stacks keyword bonuses with no cap: −2 Diplomacy + 1 Reed-mark + 1 Ferry-pass = 9", () => {
    const start = walk(marsh(), "reed-cutter", "take-mark", "ferry-keeper", "take-pass", "ferry-folk");
    const parts = targetParts(section("140").test!, start.state, demoSystem);
    expect(parts.target).toBe(9);
    expect(parts.keywords.map((bonus) => bonus.label)).toEqual(["Reed-mark", "Ferry-pass"]);
    const all = { ...start.state, keywords: [...start.state.keywords, { id: "salt-friend", label: "Salt-friend" }] };
    expect(testTarget(section("140").test!, all, demoSystem)).toBe(10);
  });

  it("pre-selects the better skill, and a tie takes the first named", () => {
    const state = marsh().state;
    expect(defaultSkill(demoSystem, state.skills, { skills: ["larceny", "search"] })).toBe("search");
    expect(defaultSkill(demoSystem, state.skills, { skills: ["larceny", "tracking"] })).toBe("larceny");
    expect(defaultSkill(demoSystem, state.skills, { skills: ["linguistics", "search"] })).toBe("linguistics");
    const test = section("120").test!;
    expect(testTarget(test, state, demoSystem)).toBe(11);
    expect(testTarget(test, state, demoSystem, "larceny")).toBe(7);
    // A pick the test does not offer falls back to the better skill.
    expect(testTarget(test, state, demoSystem, "climbing")).toBe(11);
  });
});

describe("P38 tests started from a choice", () => {
  it("rolls an option's test and holds a fail with no section: that option closes, the others stay open", () => {
    let session = walk(marsh(), "drowned-gate");
    expect(visibleChoices(section("110"), session.state).map((choice) => choice.id)).toEqual(["search-gatehouse", "climb-chain", "wade-sluice", "go-back"]);
    session = rollChoiceTest(session, p38Book, demoSystem, "climb-chain", never, [5, 6]);
    expect(session.state.sectionId).toBe("110");
    expect(session.state.pending).toMatchObject({ kind: "test", choiceId: "climb-chain", roll: { total: 11, success: false } });
    expect([...failedChoiceTests(section("110"), session.state)]).toEqual(["climb-chain"]);
    expect(() => rollChoiceTest(session, p38Book, demoSystem, "climb-chain", never, [1, 1])).toThrow();
    expect(() => acceptTest(session, p38Book, demoSystem)).toThrow(/Choose another option/);
    // Fortune still works on the held die.
    const rerolled = rerollTestDie(session, p38Book, demoSystem, 1, never, 2);
    expect(rerolled.state.pending).toMatchObject({ choiceId: "climb-chain", roll: { faces: [5, 2], total: 7, success: true } });
    expect(rerolled.state.stats.fortune).toBe(2);
    expect(failedChoiceTests(section("110"), rerolled.state).size).toBe(0);
    const passed = acceptTest(rerolled, p38Book, demoSystem);
    expect(passed.state.sectionId).toBe("112");
    expect(passed.state.rolls.at(-1)).toMatchObject({ id: "climb-chain", success: true });
    // A plain choice settles the held roll and leaves.
    const left = choose(session, p38Book, demoSystem, "go-back");
    expect(left.state.sectionId).toBe("109");
    expect(left.state.rolls.at(-1)).toMatchObject({ id: "climb-chain", success: false });
  });

  it("starting another test settles the failed one, so Fortune on it ends", () => {
    let session = walk(marsh(), "drowned-gate");
    session = rollChoiceTest(session, p38Book, demoSystem, "climb-chain", never, [5, 6]);
    const unchanged = startChoiceTest(session, p38Book, "climb-chain");
    expect(unchanged).toBe(session);
    const settled = startChoiceTest(session, p38Book, "search-gatehouse");
    expect(settled.state.pending).toBeNull();
    expect(settled.state.launched).toEqual({ sectionId: "110", failed: ["climb-chain"] });
    expect(settled.state.rolls.at(-1)).toMatchObject({ id: "climb-chain", success: false });
    expect(() => rerollTestDie(settled, p38Book, demoSystem, 0, never, 1)).toThrow(/no test to reroll/);
    // Undo turn brings the held roll back, with Fortune.
    expect(undo(settled).state.pending).toMatchObject({ choiceId: "climb-chain" });
    // Rolling another test settles it too, in the same turn.
    const next = rollChoiceTest(session, p38Book, demoSystem, "search-gatehouse", never, [6, 5]);
    expect(next.state.launched?.failed).toEqual(["climb-chain"]);
    expect(next.state.pending).toMatchObject({ choiceId: "search-gatehouse", roll: { success: true } });
    expect(undo(next).state.pending).toMatchObject({ choiceId: "climb-chain" });
  });

  it("a pass or a stated fail is taken at once, as in P32", () => {
    let session = walk(marsh(), "drowned-gate");
    session = rollChoiceTest(session, p38Book, demoSystem, "wade-sluice", never, [6, 5]);
    expect(session.state.pending).toMatchObject({ choiceId: "wade-sluice", roll: { success: false } });
    expect(visibleChoices(section("110"), session.state)).toEqual([]);
    expect(acceptTest(session, p38Book, demoSystem).state.sectionId).toBe("114");
    const pass = rollChoiceTest(walk(marsh(), "drowned-gate"), p38Book, demoSystem, "search-gatehouse", never, [2, 3]);
    expect(visibleChoices(section("110"), pass.state)).toEqual([]);
    expect(acceptTest(pass, p38Book, demoSystem).state.sectionId).toBe("111");
  });

  it("opens the way out only after both tests have failed (allTestsFailed)", () => {
    let session = walk(marsh(), "pilot-hut");
    const way = () => visibleChoices(section("115"), session.state).some((choice) => choice.id === "ferry-rope");
    expect(way()).toBe(false);
    expect(() => choose(session, p38Book, demoSystem, "ferry-rope")).toThrow(/not available/);
    session = rollChoiceTest(session, p38Book, demoSystem, "follow-footprints", never, [4, 5]);
    expect(way()).toBe(false);
    session = startChoiceTest(session, p38Book, "search-locker");
    session = rollChoiceTest(session, p38Book, demoSystem, "search-locker", never, [6, 6]);
    expect(allChoiceTestsFailed(section("115"), session.state)).toBe(true);
    expect(way()).toBe(true);
    // A re-roll that turns the held fail into a pass closes it again.
    const rerolled = rerollTestDie(session, p38Book, demoSystem, 0, never, 1);
    expect(rerolled.state.pending).toMatchObject({ roll: { success: true } });
    expect(allChoiceTestsFailed(section("115"), rerolled.state)).toBe(false);
    const out = choose(session, p38Book, demoSystem, "ferry-rope");
    expect(out.state.sectionId).toBe("117");
    expect(out.state.launched).toBeNull();
  });

  it("clears failed attempts on leaving: coming back is a fresh attempt", () => {
    let session = walk(marsh(), "drowned-gate");
    session = rollChoiceTest(session, p38Book, demoSystem, "climb-chain", never, [5, 6]);
    session = startChoiceTest(session, p38Book, "search-gatehouse");
    session = walk(session, "go-back", "to-gate");
    expect(session.state.sectionId).toBe("110");
    expect(session.state.launched).toBeNull();
    expect(failedChoiceTests(section("110"), session.state).size).toBe(0);
  });

  it("rejects a plain choose() on an option that starts a test", () => {
    expect(() => choose(walk(marsh(), "drowned-gate"), p38Book, demoSystem, "climb-chain")).toThrow(/starts a test/);
  });
});

describe("P38 either-skill tests", () => {
  it("rolls with the picked skill, stores it on the held roll, and keeps it on a re-roll", () => {
    let session = walk(marsh(), "warded-chest");
    session = holdTestRoll(session, p38Book, demoSystem, never, [4, 5], "larceny");
    expect(session.state.pending).toMatchObject({ skill: "larceny", roll: { total: 9, success: false } });
    const rerolled = rerollTestDie(session, p38Book, demoSystem, 0, never, 3);
    // 3 + 5 = 8 still fails against Larceny's 7; with Search it would pass.
    expect(rerolled.state.pending).toMatchObject({ skill: "larceny", roll: { total: 8, success: false } });
    expect(acceptTest(rerolled, p38Book, demoSystem).state.sectionId).toBe("122");
    expect(undo(session).state.pending).toBeNull();
    const better = holdTestRoll(walk(marsh(), "warded-chest"), p38Book, demoSystem, never, [4, 5]);
    expect(better.state.pending).toMatchObject({ skill: "search", roll: { success: true } });
  });

  it("works on an option's test too (§150), and a single-skill test stores no pick", () => {
    const session = rollChoiceTest(walk(marsh(), "strongbox"), p38Book, demoSystem, "work-box", never, [4, 5]);
    expect(session.state.pending).toMatchObject({ choiceId: "work-box", skill: "search", roll: { success: true } });
    const single = rollChoiceTest(walk(marsh(), "strongbox"), p38Book, demoSystem, "read-seal", never, [4, 5]);
    expect(single.state.pending && "skill" in single.state.pending).toBe(false);
  });
});

describe("P38 restore", () => {
  it("restores a held roll on an option's test, with its picked skill", () => {
    const session = rollChoiceTest(walk(marsh(), "strongbox"), p38Book, demoSystem, "work-box", never, [5, 6], "larceny");
    expect(canRestore(structuredClone(session), p38Book, demoSystem)).toBe(true);
    const wrongSkill = structuredClone(session);
    if (wrongSkill.state.pending?.kind === "test") wrongSkill.state.pending.skill = "search";
    // 11 passes with Search, but the roll says it failed.
    expect(canRestore(wrongSkill, p38Book, demoSystem)).toBe(false);
    const noSkill = structuredClone(session);
    if (noSkill.state.pending?.kind === "test") delete noSkill.state.pending.skill;
    expect(canRestore(noSkill, p38Book, demoSystem)).toBe(false);
    const unknownChoice = structuredClone(session);
    if (unknownChoice.state.pending?.kind === "test") unknownChoice.state.pending.choiceId = "leave-box";
    expect(canRestore(unknownChoice, p38Book, demoSystem)).toBe(false);
  });

  it("restores a keyword bonus roll and settled failed tests, and rejects a held roll listed as failed", () => {
    const glyph = holdTestRoll(walk(marsh(), "reed-cutter", "take-mark", "glyph-wall"), p38Book, demoSystem, never, [6, 6 - 0]);
    expect(canRestore(glyph, p38Book, demoSystem)).toBe(true);
    const twelve = holdTestRoll(walk(marsh(), "reed-cutter", "take-mark", "glyph-wall"), p38Book, demoSystem, never, [6, 5]);
    expect(twelve.state.pending).toMatchObject({ roll: { total: 11, success: true } });
    const dropped = structuredClone(twelve);
    dropped.state.keywords = [];
    // Without Reed-mark the target is 11, so 11 still passes; 12 would not.
    expect(canRestore(dropped, p38Book, demoSystem)).toBe(true);

    let session = walk(marsh(), "pilot-hut");
    session = rollChoiceTest(session, p38Book, demoSystem, "follow-footprints", never, [4, 5]);
    session = startChoiceTest(session, p38Book, "search-locker");
    session = rollChoiceTest(session, p38Book, demoSystem, "search-locker", never, [6, 6]);
    expect(canRestore(structuredClone(session), p38Book, demoSystem)).toBe(true);
    const both = structuredClone(session);
    both.state.launched = { sectionId: "115", failed: ["follow-footprints", "search-locker"] };
    expect(canRestore(both, p38Book, demoSystem)).toBe(false);
    const elsewhere = structuredClone(session);
    elsewhere.state.launched = { sectionId: "110", failed: ["follow-footprints"] };
    expect(canRestore(elsewhere, p38Book, demoSystem)).toBe(false);
    const plain = structuredClone(session);
    plain.state.launched = { sectionId: "115", failed: ["ferry-rope"] };
    expect(canRestore(plain, p38Book, demoSystem)).toBe(false);
  });
});

describe("P38 validation", () => {
  function sectionsOf(raw: Record<string, unknown>): Record<string, unknown>[] {
    return raw.sections as Record<string, unknown>[];
  }
  function edit(id: string, change: (entry: Record<string, unknown>) => void): Record<string, unknown> {
    const raw = fresh();
    const entry = sectionsOf(raw).find((candidate) => candidate.id === id);
    if (!entry) throw new Error(id);
    change(entry);
    return raw;
  }

  it("accepts the fixture", () => {
    expect(() => validateBook(fresh(), demoSystem)).not.toThrow();
  });

  it("needs a destination or a test on a choice, not both", () => {
    const both = edit("110", (entry) => {
      (entry.choices as Record<string, unknown>[])[0]!.to = "111";
    });
    expect(() => validateBook(both, demoSystem)).toThrow(/destination or a test/);
    const neither = edit("110", (entry) => {
      delete (entry.choices as Record<string, unknown>[])[0]!.test;
    });
    expect(() => validateBook(neither, demoSystem)).toThrow(/destination or a test/);
  });

  it("needs a pass destination, and another way on after a fail that stays", () => {
    const noPass = edit("110", (entry) => {
      const test = (entry.choices as Record<string, Record<string, unknown>>[])[0]!.test!;
      test.success = { effects: [{ op: "adjustStat", stat: "fortune", by: 1 }] };
    });
    expect(() => validateBook(noPass, demoSystem)).toThrow(/pass needs a destination/);
    const alone = edit("115", (entry) => {
      entry.choices = [(entry.choices as unknown[])[0]];
    });
    expect(() => validateBook(alone, demoSystem)).toThrow(/needs another option/);
  });

  it("keeps allTestsFailed beside choice tests, and a section test apart from them", () => {
    const stray = edit("100", (entry) => {
      (entry.choices as Record<string, unknown>[])[0]!.when = { op: "allTestsFailed" };
    });
    expect(() => validateBook(stray, demoSystem)).toThrow(/allTestsFailed needs choice tests/);
    const onTest = edit("115", (entry) => {
      (entry.choices as Record<string, unknown>[])[0]!.when = { op: "allTestsFailed" };
    });
    expect(() => validateBook(onTest, demoSystem)).toThrow(/allTestsFailed needs choice tests/);
    const mixed = edit("120", (entry) => {
      (entry.choices as Record<string, unknown>[]).push({ id: "x", label: "Try", test: { id: "x", label: "Test Search", dice: "2d6", stat: "talent", skill: "search", success: { to: "121" } } });
    });
    expect(() => validateBook(mixed, demoSystem)).toThrow(/section test cannot also have choice tests/);
  });

  it("checks two skills and keyword bonuses", () => {
    const same = edit("120", (entry) => {
      (entry.test as Record<string, unknown>).skills = ["search", "search"];
    });
    expect(() => validateBook(same, demoSystem)).toThrow(/two different skills/);
    const both = edit("120", (entry) => {
      (entry.test as Record<string, unknown>).skill = "search";
    });
    expect(() => validateBook(both, demoSystem)).toThrow(/skill or skills/);
    const penalty = edit("130", (entry) => {
      (entry.test as Record<string, unknown>).keywordBonuses = [{ keyword: "reed-mark", label: "Reed-mark", amount: -1 }];
    });
    expect(() => validateBook(penalty, demoSystem)).toThrow(/expected 1 to 6/);
    const twice = edit("140", (entry) => {
      (entry.test as Record<string, unknown>).keywordBonuses = [
        { keyword: "reed-mark", label: "Reed-mark", amount: 1 },
        { keyword: "reed-mark", label: "Reed-mark", amount: 1 },
      ];
    });
    expect(() => validateBook(twice, demoSystem)).toThrow(/duplicate keyword/);
  });
});

describe("P38 wording", () => {
  it("uses the approved copy", () => {
    expect(testOptionLabel(demoSystem, choiceTest("110", "search-gatehouse"))).toBe("Test Search");
    expect(testOptionLabel(demoSystem, choiceTest("150", "work-box"))).toBe("Test Larceny or Search");
    expect(testOptionLabel(demoSystem, { stat: "talent" })).toBe("Test Talent");
    expect(allFailedReason(2)).toBe("Only after both tests have failed.");
    expect(allFailedReason(3)).toBe("Only after all 3 tests have failed.");
    expect(rolledWithLine("Larceny")).toBe("Rolled with Larceny. The skill is fixed once the dice are rolled.");
    expect(reasonString(keywordBonusLine("Reed-mark", 1, true))).toBe("+1 for the keyword Reed-mark, which you have.");
    expect(reasonString(keywordBonusLine("Reed-mark", 1, false))).toBe("A +1 bonus applies with the keyword Reed-mark. You do not have it.");
    expect(resultTerms({ label: "Linguistics", bonus: 2 }, [{ label: "Reed-mark", amount: 1 }])).toBe("Linguistics +2, Reed-mark +1");
    expect(stayHint(choiceTest("110", "climb-chain"), null, true)).toBe("If you fail, choose from the other options.");
    const failed = { id: "climb-chain", label: "Test Climbing", dice: "2d6", faces: [5, 6], total: 11, success: false };
    expect(stayHint(choiceTest("110", "climb-chain"), failed, true)).toBe("The test failed. Choose another option.");
    expect(stayHint(section("130").test!, null)).toBe("If you fail, choose from the options below.");
  });

  it("names held keywords in bold in the formula, as terms that wrap only between them", () => {
    const terms = formulaTerms("2d6", "Talent", 9, 0, { label: "Diplomacy", bonus: -2 }, [
      { label: "Reed-mark", amount: 1 },
      { label: "Ferry-pass", amount: 1 },
    ]);
    expect(formulaText(terms)).toBe("2d6 ≤ Talent 9 − 2 Diplomacy + 1 Reed-mark + 1 Ferry-pass = 9");
    expect(terms.map((term) => term.map((part) => part.text).join(""))).toEqual([
      "2d6 ≤ Talent 9",
      "− 2 Diplomacy",
      "+ 1 Reed-mark",
      "+ 1 Ferry-pass",
      "= 9",
    ]);
    expect(terms.flat().filter((part) => part.strong).map((part) => part.text)).toEqual(["Reed-mark", "Ferry-pass"]);
    // §130 without Reed-mark: the total is its own term with its "=".
    const plain = formulaTerms("2d6", "Talent", 9, 0, { label: "Linguistics", bonus: 2 });
    expect(plain.map((term) => term.map((part) => part.text).join(""))).toEqual(["2d6 ≤ Talent 9", "+ 2 Linguistics", "= 11"]);
    expect(formulaText(formulaTerms("2d6", "Talent", 9))).toBe("2d6 ≤ Talent 9");
    // Only "= N" is joined to the term before it.
    expect(plain.map((term) => totalTerm(term))).toEqual([false, false, true]);
  });
});

describe("P38 a launched test's Wound to 0 (P37)", () => {
  function atGap(): Session {
    return walk(marsh(), "east-boardwalk");
  }

  it("holds the roll at Vitality 0 with Fortune offered, and no game over yet", () => {
    const held = rollChoiceTest(atGap(), p38Book, demoSystem, "jump-gap", never, [6, 5]);
    expect(held.state.pending).toMatchObject({ choiceId: "jump-gap", roll: { total: 11, success: false } });
    expect(held.state.stats.vitality).toBe(0);
    expect(woundHeld(p38Book, held.state)).toBe(true);
    expect(adventureOver(p38Book, held.state)).toBe(false);
    expect(endedBy(p38Book, held.state)).toBeNull();
    // The choices wait; Fortune is not blocked.
    expect(choicesOpen(section("160"), held.state)).toBe(false);
    expect(visibleChoices(section("160"), held.state)).toEqual([]);
    expect(() => choose(held, p38Book, demoSystem, "turn-back")).toThrow();
    expect(held.state.stats.fortune).toBe(3);
    const spent = rerollTestDie(held, p38Book, demoSystem, 0, never, 5);
    expect(spent.state.pending).toMatchObject({ roll: { total: 10, success: false } });
    expect(spent.state.stats).toMatchObject({ fortune: 2, vitality: 0 });
    expect(woundHeld(p38Book, spent.state)).toBe(true);
    // Undo turn rewinds the held roll first, Wound and all.
    const back = undo(held);
    expect(back.state.pending).toBeNull();
    expect(back.state.stats.vitality).toBe(3);
    expect(canRestore(held, p38Book, demoSystem)).toBe(true);
  });

  it("ends the adventure on §160 once the result is taken, without spending the Fortune left", () => {
    const held = rollChoiceTest(atGap(), p38Book, demoSystem, "jump-gap", never, [6, 5]);
    const fell = acceptTest(held, p38Book, demoSystem);
    expect(fell.state.sectionId).toBe("160");
    expect(fell.state.pending).toBeNull();
    expect(fell.state.stats).toMatchObject({ vitality: 0, fortune: 3 });
    expect(fell.state.rolls.at(-1)).toMatchObject({ id: "jump-gap", success: false });
    expect(adventureOver(p38Book, fell.state)).toBe(true);
    expect(endedBy(p38Book, fell.state)).toBe("test-wound");
    expect(woundHeld(p38Book, fell.state)).toBe(false);
    expect(visibleChoices(section("160"), fell.state)).toEqual([]);
    expect(canRestore(fell, p38Book, demoSystem)).toBe(true);
    // Undo turn brings back the held roll, then the moment before it.
    const back = undo(fell);
    expect(back.state.pending).toMatchObject({ choiceId: "jump-gap" });
    expect(adventureOver(p38Book, back.state)).toBe(false);
    expect(undo(back).state.stats.vitality).toBe(3);
  });

  it("a Fortune re-roll that turns the fail into a pass takes the Wound back", () => {
    const held = rollChoiceTest(atGap(), p38Book, demoSystem, "jump-gap", never, [6, 5]);
    const passed = rerollTestDie(held, p38Book, demoSystem, 0, never, 1);
    expect(passed.state.pending).toMatchObject({ roll: { faces: [1, 5], total: 6, success: true } });
    expect(passed.state.stats).toMatchObject({ vitality: 3, fortune: 2 });
    expect(woundHeld(p38Book, passed.state)).toBe(false);
    expect(adventureOver(p38Book, passed.state)).toBe(false);
    expect(acceptTest(passed, p38Book, demoSystem).state.sectionId).toBe("161");
  });

  it("a fail that leaves Vitality above 0 stays open as any launched fail", () => {
    const start = atGap();
    start.state.stats.vitality = 5;
    const held = rollChoiceTest(start, p38Book, demoSystem, "jump-gap", never, [6, 5]);
    expect(held.state.stats.vitality).toBe(2);
    expect(woundHeld(p38Book, held.state)).toBe(false);
    expect(visibleChoices(section("160"), held.state).map((choice) => choice.id)).toEqual(["jump-gap", "turn-back"]);
    expect(() => acceptTest(held, p38Book, demoSystem)).toThrow(/Choose another option/);
    expect(choose(held, p38Book, demoSystem, "turn-back").state.sectionId).toBe("100");
  });
});
