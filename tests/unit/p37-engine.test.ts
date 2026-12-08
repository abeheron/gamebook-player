import { describe, expect, it } from "vitest";
import rawP37 from "../fixtures/p37-marsh.json";
import { canRestore } from "../../src/engine/restore";
import { gladeCharacter } from "../../src/engine/creation";
import {
  acceptTest,
  adventureOver,
  choose,
  endedBy,
  holdTestRoll,
  rollCombatRound,
  skipTest,
  startSession,
  takeJump,
  undo,
  visibleChoices,
  withSkips,
} from "../../src/engine/rules";
import { demoSystem, p37Book } from "../../src/format/demo";
import { validateBook } from "../../src/format/validate";
import type { Session } from "../../src/format/types";
import { missingKeywordReason, mustGoReason, reasonString, skippedNote, ticksOnSection } from "../../src/ui/wording";

/** Every die comes up 1: each fight round and test passes. */
const ones = () => 0;
/** Every die comes up 6: each fight round and test fails. */
const sixes = () => 0.999;

function marsh(): Session {
  return startSession(p37Book, demoSystem, gladeCharacter(demoSystem));
}

function walk(session: Session, ...choices: string[]): Session {
  let next = session;
  for (const id of choices) next = choose(next, p37Book, demoSystem, id);
  return next;
}

function section(id: string) {
  const found = p37Book.sections.find((entry) => entry.id === id);
  if (!found) throw new Error(`No §${id}`);
  return found;
}

describe("P37 win ticks (original sample: The Salt Marsh)", () => {
  it("applies the win's tick in the turn that wins, and Undo turn takes it back with the win", () => {
    const atFight = walk(marsh(), "mud-bank");
    const round1 = rollCombatRound(atFight, p37Book, demoSystem, ones);
    expect(round1.state.ticks["eel-path"]).toBeUndefined();
    const won = rollCombatRound(round1, p37Book, demoSystem, ones);
    expect(won.state.sectionId).toBe("90");
    expect(won.state.ticks["eel-path"]).toEqual({ label: "Eel-path", count: 1 });
    const back = undo(won);
    expect(back.state.sectionId).toBe("12");
    expect(back.state.ticks["eel-path"]).toBeUndefined();
  });

  it("does not tick on a loss", () => {
    const atFight = walk(marsh(), "mud-bank");
    // Two Wounds from Vitality 2 end the fight at the defeat line.
    atFight.state.stats.vitality = 2;
    const lost = rollCombatRound(rollCombatRound(atFight, p37Book, demoSystem, sixes), p37Book, demoSystem, sixes);
    expect(lost.state.sectionId).toBe("14");
    expect(lost.state.ticks["eel-path"]).toBeUndefined();
  });

  it("shows a win's box on the section's tick row", () => {
    expect(ticksOnSection(section("12"))).toEqual([{ id: "eel-path", label: "Eel-path", max: 3 }]);
    expect(ticksOnSection(section("18"))).toEqual([{ id: "boardwalk", label: "Boardwalk", max: 1 }]);
  });

  it("accepts win steps in the format and rejects an empty list", () => {
    const raw = structuredClone(rawP37) as unknown as { sections: Record<string, unknown>[] };
    const fight = raw.sections.find((entry) => entry.id === "12") as { combat: Record<string, unknown> };
    fight.combat.win = { effects: [] };
    expect(() => validateBook(raw, demoSystem)).toThrow(/win.effects/);
    fight.combat.win = { effects: [{ op: "tick", id: "eel-path", label: "Eel-path" }], extra: 1 };
    expect(() => validateBook(raw, demoSystem)).toThrow(/unknown field extra/);
  });
});

describe("P37 keyword checks", () => {
  it("keeps a choice that needs a keyword closed until the player has it", () => {
    const atPost = walk(marsh(), "carved-post");
    expect(visibleChoices(section("20"), atPost.state).map((choice) => choice.id)).toEqual(["outer-channel"]);
    expect(() => choose(atPost, p37Book, demoSystem, "inner-path")).toThrow(/not available/);
    const marked = walk(marsh(), "reed-hut", "take-mark", "carved-post");
    expect(visibleChoices(section("20"), marked.state).map((choice) => choice.id)).toEqual(["inner-path", "outer-channel"]);
    expect(walk(marked, "inner-path").state.sectionId).toBe("91");
  });

  it("names the keyword in bold in the reason", () => {
    const reason = missingKeywordReason("Reed-mark");
    expect(reason).toEqual({ lead: "You do not have the keyword ", name: "Reed-mark", tail: "." });
    expect(reasonString(reason)).toBe("You do not have the keyword Reed-mark.");
  });

  it("removes an option once a keyword is set", () => {
    const start = marsh();
    expect(visibleChoices(section("1"), start.state).some((choice) => choice.id === "ferryman")).toBe(true);
    const marked = walk(start, "reed-hut", "take-mark");
    expect(visibleChoices(section("1"), marked.state).some((choice) => choice.id === "ferryman")).toBe(false);
  });
});

describe("P37 skipped sections", () => {
  const keyword = [{ kind: "keyword", id: "reed-mark", label: "Reed-mark", held: true }] as const;
  const box = [{ kind: "ticked", id: "boardwalk", label: "Boardwalk", held: true }] as const;

  it("Never skip holds the player on a keyword skip with Continue as the only way on", () => {
    const held = walk(marsh(), "reed-hut", "take-mark", "inner-crossing");
    expect(held.state.sectionId).toBe("30");
    expect(held.state.forced).toEqual({ from: "30", to: "90", because: [...keyword] });
    expect(visibleChoices(section("30"), held.state)).toEqual([]);
    expect(() => choose(held, p37Book, demoSystem, "pick-along")).toThrow(/jump must be taken/);
    expect(reasonString(mustGoReason(keyword, "90"))).toBe("You have the keyword Reed-mark, so you must go to §90.");
    const on = takeJump(held, p37Book, demoSystem);
    expect(on.state.sectionId).toBe("90");
    expect(on.state.forced).toBeNull();
    expect(on.state.skipped).toEqual([]);
    expect(undo(on).state.forced).toEqual(held.state.forced);
    expect(canRestore(held, p37Book, demoSystem)).toBe(true);
  });

  it("Never skip holds a section with a test and a fight: rolling stays disabled until Continue", () => {
    const held = walk(marsh(), "reed-hut", "take-mark", "heron-pool");
    expect(held.state.sectionId).toBe("50");
    expect(held.state.forced).toEqual({ from: "50", to: "90", because: [...keyword] });
    expect(() => holdTestRoll(held, p37Book, demoSystem, ones)).toThrow(/jump must be taken/);
    expect(() => skipTest(held, p37Book, demoSystem)).toThrow();
    expect(takeJump(held, p37Book, demoSystem).state.sectionId).toBe("90");
    // Without the keyword the heron pool reads on: the test comes before the fight.
    const open = walk(marsh(), "heron-pool");
    expect(open.state.forced).toBeNull();
    expect(holdTestRoll(open, p37Book, demoSystem, ones).state.pending?.kind).toBe("test");
  });

  it("Never skip holds the player on a ticked-box jump, without ticking the box again", () => {
    const ticked = walk(marsh(), "boardwalk");
    expect(ticked.state.forced).toBeNull();
    expect(ticked.state.ticks.boardwalk?.count).toBe(1);
    const held = walk(ticked, "mend-boards", "back", "boardwalk");
    expect(held.state.forced).toEqual({ from: "18", to: "90", because: [...box] });
    expect(held.state.ticks.boardwalk?.count).toBe(1);
    expect(reasonString(mustGoReason(box, "90"))).toBe("The Boardwalk box is ticked, so you must go to §90.");
  });

  it("Skip with note jumps in the same turn and notes why, and Undo turn rewinds the skip", () => {
    const before = walk(marsh(), "reed-hut", "take-mark");
    const skipped = withSkips(choose(before, p37Book, demoSystem, "inner-crossing"), p37Book, demoSystem, "note");
    expect(skipped.state.sectionId).toBe("90");
    expect(skipped.state.forced).toBeNull();
    expect(skipped.state.skipped).toEqual([{ from: "30", to: "90", because: [...keyword] }]);
    // P40: the section, a colon, then the check that decided.
    expect(reasonString(skippedNote({ from: "30", to: "90", because: [...keyword] }))).toBe("Skipped §30: you have the keyword Reed-mark.");
    expect(reasonString(skippedNote({ from: "18", to: "90", because: [...box] }))).toBe("Skipped §18: the Boardwalk box is ticked.");
    expect(canRestore(skipped, p37Book, demoSystem)).toBe(true);
    const back = undo(skipped);
    expect(back.state.sectionId).toBe("1");
    expect(back.state.skipped).toEqual([]);
    // The note belongs to the landing section only.
    expect(walk(skipped, "path-on").state.skipped).toEqual([]);
  });

  it("Never skip leaves a session alone; Skip with note leaves one with no held jump alone", () => {
    const held = walk(marsh(), "reed-hut", "take-mark", "inner-crossing");
    expect(withSkips(held, p37Book, demoSystem, "never")).toBe(held);
    const plain = marsh();
    expect(withSkips(plain, p37Book, demoSystem, "note")).toBe(plain);
  });

  it("names a converted box once: a label that ends in box is not doubled", () => {
    expect(reasonString(mustGoReason([{ kind: "ticked", id: "box-172", label: "§172 box", held: true }], "88"))).toBe(
      "The §172 box is ticked, so you must go to §88.",
    );
  });

  it("rejects a saved held jump that is not the section's own", () => {
    const held = walk(marsh(), "reed-hut", "take-mark", "inner-crossing");
    const wrong = structuredClone(held);
    if (wrong.state.forced) wrong.state.forced.to = "88";
    expect(canRestore(wrong, p37Book, demoSystem)).toBe(false);
    const stray = structuredClone(held);
    stray.state.skipped = [{ from: "18", to: "90", because: [{ kind: "ticked", id: "boardwalk", label: "Boardwalk", held: true }] }];
    expect(canRestore(stray, p37Book, demoSystem)).toBe(false);
  });
});

describe("P37 game over from a test Wound", () => {
  it("stays on the test's section when the fail's Wound takes Vitality to 0", () => {
    const atMire = walk(marsh(), "mire");
    const held = holdTestRoll(atMire, p37Book, demoSystem, sixes, [6, 6]);
    expect(adventureOver(p37Book, held.state)).toBe(false);
    const fell = acceptTest(held, p37Book, demoSystem);
    expect(fell.state.sectionId).toBe("40");
    expect(fell.state.stats.vitality).toBe(0);
    expect(fell.state.pending).toBeNull();
    expect(adventureOver(p37Book, fell.state)).toBe(true);
    expect(endedBy(p37Book, fell.state)).toBe("test-wound");
    expect(canRestore(fell, p37Book, demoSystem)).toBe(true);
    // P43: the held fail already took the Wound; undoing the turn goes back to it, then to before the roll.
    const back = undo(fell);
    expect(adventureOver(p37Book, back.state)).toBe(false);
    expect(back.state.stats.vitality).toBe(0);
    expect(undo(back).state.stats.vitality).toBe(3);
  });

  it("turns as normal when the Wound leaves Vitality above 0", () => {
    const atMire = walk(marsh(), "mire");
    atMire.state.stats.vitality = 3;
    const pass = acceptTest(holdTestRoll(atMire, p37Book, demoSystem, ones, [1, 1]), p37Book, demoSystem);
    expect(pass.state.sectionId).toBe("41");
    expect(adventureOver(p37Book, pass.state)).toBe(false);
  });
});
