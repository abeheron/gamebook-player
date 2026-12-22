import { describe, expect, it } from "vitest";
import { p43Character } from "../../src/engine/creation";
import {
  applyDieRoll,
  choicesOpen,
  choose,
  dieRollApplied,
  dieRollCase,
  dieRollHere,
  rerollDieRollDie,
  rollDieRollDie,
  selectDieRollDie,
  startSession,
  undo,
} from "../../src/engine/rules";
import { demoSystem, p47Book } from "../../src/format/demo";
import { byHandStep, dieRollCases } from "../../src/format/read-gold";
import { draftToBook, routeDraft, sectionsToCheck, structurePages, type DraftBook } from "../../src/format/structure-book";
import { validateBook } from "../../src/format/validate";
import type { Session } from "../../src/format/types";
import { migrateSave } from "../../src/storage/migrate";
import { SAVE_VERSION } from "../../src/storage/types";
import { dieCaseFaces, dieCaseGives, dieCaseLine, dieRollTopic, dieRollWhy, reasonString } from "../../src/ui/wording";

// P47: a die roll whose cases change a stat. Original Salt Marsh text only.

const never = () => {
  throw new Error("The test names every face.");
};

function hero(): Session {
  return startSession(p47Book, demoSystem, p43Character(demoSystem));
}

function walk(session: Session, ...choices: string[]): Session {
  let next = session;
  for (const id of choices) next = choose(next, p47Book, demoSystem, id);
  return next;
}

function draftOf(...lines: string[]): DraftBook {
  return structurePages([{ ref: "Page 1", text: lines.join("\n") }], { title: "Sample", author: "Original sample", source: "pdf" }, demoSystem);
}

const SOUR = "If you roll 1-3, you pluck a sour one that puckers your mouth; lose one Talent.";
const SWEET = "If you roll 4-6, you pluck a sweet berry; restore one Vitality.";

describe("P47 converter (original sample: The Salt Marsh)", () => {
  it("reads two cases that cover the die, each with one stat change, and names them", () => {
    expect(dieRollCases(["Thorns snag your sleeves.", "Roll one die.", SOUR, SWEET, "Then choose where to go."], new Set())).toEqual([
      { from: 1, to: 3, stat: "talent", by: -1, name: "Sour berry", line: "You plucked a sour berry." },
      { from: 4, to: 6, stat: "vitality", by: 1, name: "Sweet berry", line: "You plucked a sweet berry." },
    ]);
  });

  it("reads an en dash, 'On a roll of', 'pick' and a case with no name", () => {
    expect(dieRollCases(["You pick a green reed if you roll low.", "On a roll of 1–2, the gull pecks you; lose one Talent.", "On a roll of 3–6, you rest a while; restore one Vitality."], new Set())).toEqual([
      { from: 1, to: 2, stat: "talent", by: -1 },
      { from: 3, to: 6, stat: "vitality", by: 1 },
    ]);
  });

  it("leaves a die table, a gap, a case with two changes, and a single case alone", () => {
    expect(dieRollCases(["If you roll 1-3, turn to 4.", "If you roll 4-6, turn to 5."], new Set())).toBeNull();
    expect(dieRollCases([SOUR, "If you roll 5-6, you pluck a sweet berry; restore one Vitality."], new Set())).toBeNull();
    expect(dieRollCases([SOUR, "If you roll 4-6, the eel bites; lose one Talent and one Vitality."], new Set())).toBeNull();
    expect(dieRollCases([SOUR], new Set())).toBeNull();
    // A case P47 does not read stays Not applied yet, as before.
    expect(byHandStep([SOUR], new Set())).toEqual({ kind: "case", by: -1 });
  });

  it("builds the section's die roll instead of a Not applied yet step, and the report lists it", () => {
    const draft = draftOf(
      "1.",
      "Thorns snag your sleeves as you reach in blind for a berry, so throw a die.",
      SOUR,
      SWEET,
      "To follow the dyke north, turn to 2.",
      "To climb back to the wall, turn to 2.",
      "2.",
      "The dyke runs straight towards the grey sea. Turn to 1.",
    );
    const routing = routeDraft(draft, demoSystem);
    expect(routing.notAppliedYet).toEqual([]);
    expect(routing.dieRolls).toEqual(["1: 1–3 talent −1, 4–6 vitality +1"]);
    expect(routing.talentChanges).toEqual([]);
    expect(routing.plainVitalityRestores).toEqual([]);
    expect(sectionsToCheck(draft, demoSystem)).toEqual([]);
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    const section = built.book.sections.find((entry) => entry.id === "1");
    expect(section?.byHand).toBeUndefined();
    expect(section?.enter).toBeUndefined();
    expect(section?.dieRoll?.cases.map((entry) => [entry.from, entry.to, entry.stat, entry.by, entry.name])).toEqual([
      [1, 3, "talent", -1, "Sour berry"],
      [4, 6, "vitality", 1, "Sweet berry"],
    ]);
  });

  it("validates that the cases cover 1 to 6 once each", () => {
    const raw = structuredClone(p47Book) as unknown as { sections: { id: string; dieRoll?: { cases: { from: number; to: number }[] } }[] };
    const gap = structuredClone(raw);
    gap.sections.find((entry) => entry.id === "471")!.dieRoll!.cases[1]!.from = 5;
    expect(() => validateBook(gap, demoSystem)).toThrow(/cover 1 to 6/);
    const short = structuredClone(raw);
    short.sections.find((entry) => entry.id === "471")!.dieRoll!.cases[1]!.to = 5;
    expect(() => validateBook(short, demoSystem)).toThrow(/cover 1 to 6/);
  });
});

describe("P47 engine", () => {
  const at = () => walk(hero(), "brambles");
  const section = () => p47Book.sections.find((entry) => entry.id === "471")!;

  it("keeps the choices shut until the roll is applied; a 2 applies the 1–3 case", () => {
    const start = at();
    expect(choicesOpen(section(), start.state)).toBe(false);
    expect(dieRollHere(section(), start.state)).toBeNull();
    const rolled = rollDieRollDie(start, p47Book, never, 2);
    expect(rolled.state.dieRoll).toEqual({ sectionId: "471", face: 2, selected: false, applied: null });
    expect(dieRollCase(section(), 2)?.stat).toBe("talent");
    expect(choicesOpen(section(), rolled.state)).toBe(false);
    expect(() => rollDieRollDie(rolled, p47Book, never, 3)).toThrow(/already rolled/);
    const applied = applyDieRoll(rolled, p47Book, demoSystem);
    expect(applied.state.stats.talent).toBe(8);
    expect(applied.state.dieRoll?.applied).toEqual({ stat: "talent", from: 9, to: 8 });
    expect(dieRollApplied(section(), applied.state)).toBe(true);
    expect(choicesOpen(section(), applied.state)).toBe(true);
    expect(() => applyDieRoll(applied, p47Book, demoSystem)).toThrow(/no roll to apply/);
  });

  it("re-rolls the selected die for 1 Fortune; the new face moves the case; Undo rewinds each step", () => {
    const rolled = rollDieRollDie(walk(hero(), "ditch", "back-wall", "brambles"), p47Book, never, 2);
    expect(() => rerollDieRollDie(rolled, p47Book, demoSystem, never, 5)).toThrow(/no die to re-roll/);
    const picked = selectDieRollDie(rolled, p47Book);
    expect(picked.state.dieRoll?.selected).toBe(true);
    expect(picked.undo.length).toBe(rolled.undo.length);
    expect(selectDieRollDie(picked, p47Book).state.dieRoll?.selected).toBe(false);
    const again = rerollDieRollDie(picked, p47Book, demoSystem, never, 5);
    expect(again.state.stats.fortune).toBe(2);
    expect(again.state.dieRoll).toMatchObject({ face: 5, selected: false, applied: null });
    const applied = applyDieRoll(again, p47Book, demoSystem);
    expect(applied.state.stats.vitality).toBe(3);
    expect(applied.state.dieRoll?.applied).toEqual({ stat: "vitality", from: 2, to: 3 });
    // A settled roll cannot be selected or re-rolled.
    expect(selectDieRollDie(applied, p47Book)).toBe(applied);
    // Undo: Apply, then the re-roll (Fortune back), then the roll.
    const one = undo(applied);
    expect(one.state.dieRoll).toMatchObject({ face: 5, applied: null });
    expect(one.state.stats.vitality).toBe(2);
    const two = undo(one);
    expect(two.state.dieRoll).toMatchObject({ face: 2 });
    expect(two.state.stats.fortune).toBe(3);
    expect(undo(two).state.dieRoll).toBeNull();
  });

  it("stops at Fortune 0, and a new visit starts unrolled", () => {
    let session = rollDieRollDie(at(), p47Book, never, 1);
    for (const face of [2, 3, 1]) session = rerollDieRollDie(selectDieRollDie(session, p47Book), p47Book, demoSystem, never, face);
    expect(session.state.stats.fortune).toBe(0);
    expect(() => rerollDieRollDie(selectDieRollDie(session, p47Book), p47Book, demoSystem, never, 6)).toThrow(/Not enough Fortune/);
    const back = walk(applyDieRoll(session, p47Book, demoSystem), "wall", "brambles");
    expect(back.state.dieRoll).toBeNull();
    expect(choicesOpen(section(), back.state)).toBe(false);
  });

  it("stops at the Talent floor and the Vitality maximum", () => {
    const floor = applyDieRoll(rollDieRollDie(walk(hero(), "reeds", "back-wall", "brambles"), p47Book, never, 3), p47Book, demoSystem);
    expect(floor.state.dieRoll?.applied).toEqual({ stat: "talent", from: 2, to: 2 });
    const full = applyDieRoll(rollDieRollDie(at(), p47Book, never, 6), p47Book, demoSystem);
    expect(full.state.dieRoll?.applied).toEqual({ stat: "vitality", from: 3, to: 3 });
  });

  it("saves as version 15; a version 14 save gains an unrolled die", () => {
    expect(SAVE_VERSION).toBe(18);
    const older = structuredClone(at()) as unknown as { state: Record<string, unknown>; undo: Record<string, unknown>[] };
    for (const state of [older.state, ...older.undo]) delete state.dieRoll;
    const saved = migrateSave({ version: 14, savedAt: "2026-12-18T00:00:00.000Z", session: older, bookmarks: [] }, demoSystem, p47Book);
    expect(saved?.version).toBe(SAVE_VERSION);
    expect(saved?.session.state.dieRoll).toBeNull();
    expect(saved?.session.undo.every((state) => state.dieRoll === null)).toBe(true);
  });
});

describe("P47 wording", () => {
  const live = (line: string | undefined, stat: "talent" | "vitality", from: number, to: number, asked: number) =>
    reasonString(dieCaseLine(line, { stat, label: stat === "talent" ? "Talent" : "Vitality", from, to, asked }, 2, stat === "talent" ? 9 : 3));

  it("names the rows and the muted reasons", () => {
    expect(dieCaseFaces(1, 3)).toBe("1–3");
    expect(dieCaseFaces(6, 6)).toBe("6");
    expect(dieCaseGives("Sour berry", "Talent", -1)).toBe("Sour berry · Talent −1");
    expect(dieCaseGives(undefined, "Vitality", 1)).toBe("Vitality +1");
    expect(dieRollTopic(["Sour berry", "Sweet berry"])).toBe("berry");
    expect(dieRollTopic(["Sour berry", undefined])).toBe("die");
    expect(dieRollWhy("berry", false)).toBe("Roll and apply the berry result first.");
    expect(dieRollWhy("berry", true)).toBe("Apply the berry result first.");
  });

  it("says what the applied case did, at the floor and the maximum too", () => {
    expect(live("You plucked a sour berry.", "talent", 9, 8, -1)).toBe("You plucked a sour berry. You lose 1 Talent: Talent 9 → 8.");
    expect(live("You plucked a sour berry.", "talent", 2, 2, -1)).toBe("You plucked a sour berry. Talent stays at 2, the lowest it can go.");
    expect(live("You plucked a sweet berry.", "vitality", 2, 3, 1)).toBe("You plucked a sweet berry. You gain 1 Vitality: Vitality 2 → 3.");
    expect(live("You plucked a sweet berry.", "vitality", 3, 3, 1)).toBe("You plucked a sweet berry. Vitality stays at 3, its maximum.");
    expect(live(undefined, "talent", 9, 8, -1)).toBe("You lose 1 Talent: Talent 9 → 8.");
  });
});
