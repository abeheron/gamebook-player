import { describe, expect, it } from "vitest";
import { p43Character } from "../../src/engine/creation";
import {
  adventureOver,
  choose,
  dieTableBand,
  dieTableChoiceOpen,
  dieTableHere,
  dieTableReady,
  dieTableTotal,
  holdTestRoll,
  rerollDieTableDie,
  rerollTestDie,
  rollCombatRound,
  rollDieTable,
  selectDieTableDie,
  selectTestDie,
  startSession,
  undo,
} from "../../src/engine/rules";
import { demoSystem, p48Book } from "../../src/format/demo";
import { draftToBook, isManual, routeDraft, structurePages, type DraftBook } from "../../src/format/structure-book";
import { validateBook } from "../../src/format/validate";
import type { Section, Session } from "../../src/format/types";
import { migrateSave } from "../../src/storage/migrate";
import { SAVE_VERSION } from "../../src/storage/types";
import { changedLine, dieTableWhy, reasonString } from "../../src/ui/wording";

// P48: die tables that pick the way on, and keywords gained outside tests and fights. Original Salt Marsh text only.

const never = () => {
  throw new Error("The test names every face.");
};

function dice(...faces: number[]): () => number {
  const queue = faces.map((face) => (face - 0.5) / 6);
  return () => queue.shift() ?? 0.5;
}

function hero(): Session {
  return startSession(p48Book, demoSystem, p43Character(demoSystem));
}

function walk(session: Session, ...choices: string[]): Session {
  let next = session;
  for (const id of choices) next = choose(next, p48Book, demoSystem, id);
  return next;
}

function section(id: string): Section {
  return p48Book.sections.find((entry) => entry.id === id)!;
}

function draftOf(...lines: string[]): DraftBook {
  return structurePages([{ ref: "Page 1", text: lines.join("\n") }], { title: "Sample", author: "Original sample", source: "pdf" }, demoSystem);
}

function built(draft: DraftBook): Section[] {
  const result = draftToBook(draft, demoSystem);
  if (!result.ok) throw new Error(result.error);
  return result.book.sections;
}

describe("P48 die-table engine (original sample: The Salt Marsh)", () => {
  it("two dice: the roll opens one band; the engine refuses the others", () => {
    const flats = section("481");
    let session = walk(hero(), "tide");
    expect(dieTableHere(flats, session.state)).toBeNull();
    expect(dieTableChoiceOpen(flats, session.state, "t-low")).toBe(false);
    expect(() => choose(session, p48Book, demoSystem, "t-low")).toThrow(/die table/);
    session = rollDieTable(session, p48Book, never, [2, 3]);
    expect(session.state.dieTableRoll).toEqual({ sectionId: "481", faces: [2, 3], selected: null });
    expect(dieTableTotal(flats, session.state)).toBe(5);
    expect(dieTableChoiceOpen(flats, session.state, "t-low")).toBe(true);
    for (const id of ["t-traps", "t-wall", "t-bank"]) expect(dieTableChoiceOpen(flats, session.state, id)).toBe(false);
    expect(() => choose(session, p48Book, demoSystem, "t-wall")).toThrow(/die table/);
    expect(() => rollDieTable(session, p48Book, never, [4, 4])).toThrow(/already/);
    expect(walk(session, "t-low").state.sectionId).toBe("486");
  });

  it("a Fortune re-roll spends 1, replaces the selected die, clears the selection and moves the open ways", () => {
    let session = rollDieTable(walk(hero(), "tide"), p48Book, never, [2, 3]);
    expect(() => rerollDieTableDie(session, p48Book, demoSystem, never)).toThrow(/no die/);
    session = selectDieTableDie(session, p48Book, 1);
    expect(session.state.dieTableRoll?.selected).toBe(1);
    expect(selectDieTableDie(session, p48Book, 1).state.dieTableRoll?.selected).toBeNull();
    // Selecting is not an undo step.
    const steps = session.undo.length;
    session = rerollDieTableDie(session, p48Book, demoSystem, never, 6);
    expect(session.undo.length).toBe(steps + 1);
    expect(session.state.dieTableRoll).toEqual({ sectionId: "481", faces: [2, 6], selected: null });
    expect(session.state.stats.fortune).toBe(2);
    expect(dieTableChoiceOpen(section("481"), session.state, "t-low")).toBe(false);
    expect(dieTableChoiceOpen(section("481"), session.state, "t-bank")).toBe(true);
    // Undo turn rewinds the re-roll and its spend, then the roll.
    const back = undo(session);
    expect(back.state.dieTableRoll?.faces).toEqual([2, 3]);
    expect(back.state.stats.fortune).toBe(3);
    expect(undo(back).state.dieTableRoll).toBeNull();
  });

  it("refuses a re-roll at 0 Fortune", () => {
    let session = rollDieTable(walk(hero(), "tide"), p48Book, never, [2, 3]);
    session = { ...session, state: { ...session.state, stats: { ...session.state.stats, fortune: 0 } } };
    session = selectDieTableDie(session, p48Book, 0);
    expect(() => rerollDieTableDie(session, p48Book, demoSystem, never, 6)).toThrow(/Fortune/);
  });

  it("a new visit starts unrolled", () => {
    const session = walk(rollDieTable(walk(hero(), "tide"), p48Book, never, [5, 5]), "t-wall", "tide");
    expect(session.state.dieTableRoll).toBeNull();
    expect(dieTableHere(section("481"), session.state)).toBeNull();
  });

  it("one die after an arrival keyword; Undo turn takes the keyword back", () => {
    const session = walk(hero(), "stones");
    expect(session.state.keywords.map((keyword) => keyword.id)).toEqual(["brine"]);
    expect(session.state.changed?.more?.keywords).toEqual(["Brine"]);
    expect(reasonString(changedLine(session.state.changed!, 1)!)).toBe("Brine gained.");
    const rolled = rollDieTable(session, p48Book, dice(2));
    expect(rolled.state.dieTableRoll?.faces).toEqual([2]);
    expect(dieTableChoiceOpen(section("482"), rolled.state, "s-1")).toBe(true);
    expect(dieTableChoiceOpen(section("482"), rolled.state, "s-2")).toBe(false);
    expect(undo(session).state.keywords).toEqual([]);
  });

  it("a keyword already held is not named again on arrival", () => {
    const session = walk(hero(), "stones");
    const again = walk(rollDieTable(session, p48Book, never, [1]), "s-1", "w-back", "stones");
    expect(again.state.keywords.filter((keyword) => keyword.id === "brine")).toHaveLength(1);
    expect(again.state.changed?.more?.keywords ?? []).toEqual([]);
  });

  it("a choice line grants its keyword once; Undo turn takes it back", () => {
    const once = walk(hero(), "heron", "h-learn");
    expect(once.state.keywords.map((keyword) => keyword.id)).toEqual(["heron"]);
    const twice = walk(once, "heron", "h-learn");
    expect(twice.state.keywords.map((keyword) => keyword.id)).toEqual(["heron"]);
    expect(undo(once).state.keywords).toEqual([]);
  });

  it("a Talent test that stays here comes first; the die locks the test's Fortune re-roll", () => {
    const mire = section("483");
    let session = walk(hero(), "sink");
    expect(session.state.stats.talent).toBe(8);
    expect(dieTableReady(mire, session.state)).toBe(false);
    expect(() => rollDieTable(session, p48Book, never, [2])).toThrow(/before the die table/);
    session = holdTestRoll(session, p48Book, demoSystem, never, [6, 6]);
    expect(session.state.stats.talent).toBe(7);
    expect(dieTableReady(mire, session.state)).toBe(true);
    // Before the die, the test can still be re-rolled.
    expect(() => rerollTestDie(selectTestDie(session, 0), p48Book, demoSystem, 0, never, 1)).not.toThrow();
    session = rollDieTable(session, p48Book, never, [2]);
    expect(() => rerollTestDie(selectTestDie(session, 0), p48Book, demoSystem, 0, never, 1)).toThrow(/result stands/);
    expect(walk(session, "m-1").state.sectionId).toBe("486");
  });

  it("a fight comes first; losing ends the adventure, so no die is rolled", () => {
    const hut = section("484");
    let session = walk(hero(), "hut");
    expect(dieTableReady(hut, session.state)).toBe(false);
    expect(() => rollDieTable(session, p48Book, never, [3])).toThrow(/before the die table/);
    const won = rollCombatRound(session, p48Book, demoSystem, dice(2, 2));
    expect(dieTableReady(hut, won.state)).toBe(true);
    expect(dieTableChoiceOpen(hut, rollDieTable(won, p48Book, never, [4]).state, "n-2")).toBe(true);
    session = { ...session, state: { ...session.state, stats: { ...session.state.stats, vitality: 1 } } };
    const lost = rollCombatRound(session, p48Book, demoSystem, dice(6, 6));
    expect(lost.state.stats.vitality).toBe(0);
    expect(adventureOver(p48Book, lost.state)).toBe(true);
  });

  it("migrates a version 15 save: every state gains an unrolled die table", () => {
    expect(SAVE_VERSION).toBe(16);
    const at = rollDieTable(walk(hero(), "tide"), p48Book, never, [2, 3]);
    const older = structuredClone(at) as unknown as { state: Record<string, unknown>; undo: Record<string, unknown>[] };
    for (const state of [older.state, ...older.undo]) delete state.dieTableRoll;
    const saved = migrateSave({ version: 15, savedAt: "2026-12-19T00:00:00.000Z", session: older, bookmarks: [] }, demoSystem, p48Book);
    expect(saved?.version).toBe(16);
    expect(saved?.session.state.dieTableRoll).toBeNull();
    expect(saved?.session.undo.every((state) => state.dieTableRoll === null)).toBe(true);
    // A version 16 save keeps the roll.
    const kept = migrateSave({ version: 16, savedAt: "2026-12-19T00:00:00.000Z", session: at, bookmarks: [] }, demoSystem, p48Book);
    expect(kept?.session.state.dieTableRoll).toEqual({ sectionId: "481", faces: [2, 3], selected: null });
  });
});

describe("P48 wording", () => {
  it("names the reason a die-table way is muted", () => {
    expect(dieTableWhy(1, null, null)).toBe("Roll the die first.");
    expect(dieTableWhy(2, null, null)).toBe("Roll the dice first.");
    expect(dieTableWhy(1, 2, { from: 3, to: 4, choices: ["b"] })).toBe("Your roll was 2: this way is for 3–4.");
    expect(dieTableWhy(2, 5, { from: 7, to: 12, choices: ["a", "b"] })).toBe("Your roll was 5: these ways are for 7–12.");
    expect(dieTableBand(section("481"), "t-bank")).toEqual({ from: 7, to: 12, choices: ["t-traps", "t-wall", "t-bank"] });
  });
});

describe("P48 validation", () => {
  it("rejects a band that names a missing choice or a bad dice count", () => {
    const raw = structuredClone(p48Book) as unknown as { sections: Record<string, unknown>[] };
    const flats = raw.sections.find((entry) => entry.id === "481")!;
    flats.dieTableRoll = { dice: 2, bands: [{ from: 2, to: 6, choices: ["nowhere"] }] };
    expect(() => validateBook(raw, demoSystem)).toThrow(/does not have/);
    flats.dieTableRoll = { dice: 3, bands: [{ from: 2, to: 6, choices: ["t-low"] }] };
    expect(() => validateBook(raw, demoSystem)).toThrow(/1 or 2/);
  });
});

describe("P48 converter (original sample text)", () => {
  it("reads a two-dice table: 2-6 opens one way, 7-12 opens the rest", () => {
    const sections = built(
      draftOf(
        "1.",
        "Wet sand shines in every direction. Roll two dice to learn whether the tide turns: If you roll 7-12, the flats stay firm:",
        "If you roll 2-6, turn to 2.",
        "To wade out to the eel traps, turn to 2.",
        "Or you could climb the old sea wall; turn to 2.",
        "2.",
        "Cold water swirls round your knees. Turn to 1.",
      ),
    );
    const table = sections.find((entry) => entry.id === "1")!.dieTableRoll;
    expect(table).toEqual({ dice: 2, bands: [{ from: 2, to: 6, choices: ["c1"] }, { from: 7, to: 12, choices: ["c2", "c3"] }] });
  });

  it("reads a one-die table and an arrival keyword", () => {
    const draft = draftOf(
      "1.",
      "The air hums inside the ring of stones. Gain the keyword Brine. Roll one die to learn where the ring sets you down.",
      "If you roll 1-2, turn to 2.",
      "If you roll 3-4, turn to 2.",
      "If you roll 5-6, turn to 2.",
      "2.",
      "Crushed shells crunch underfoot. Turn to 1.",
    );
    const one = built(draft).find((entry) => entry.id === "1")!;
    expect(one.enter?.effects).toEqual([{ op: "gainKeyword", id: "brine", label: "Brine" }]);
    expect(one.dieTableRoll?.dice).toBe(1);
    expect(one.dieTableRoll?.bands.map((band) => [band.from, band.to])).toEqual([
      [1, 2],
      [3, 4],
      [5, 6],
    ]);
    const routing = routeDraft(draft, demoSystem);
    expect(routing.dieTables).toEqual(["1: 1 die"]);
    expect(routing.keywordsGained).toEqual(["1: Brine (arrival)"]);
  });

  it("grants a keyword from a choice line that starts with it", () => {
    const draft = draftOf(
      "1.",
      "A grey heron watches you without blinking.",
      "Gain the keyword Heron and turn to 2.",
      "To leave the pool, turn to 2.",
      "2.",
      "Crushed shells crunch underfoot. Turn to 1.",
    );
    const pool = built(draft).find((entry) => entry.id === "1")!;
    expect(pool.choices?.[0]?.effects).toEqual([{ op: "gainKeyword", id: "heron", label: "Heron" }]);
    expect(pool.choices?.[1]?.effects).toBeUndefined();
    expect(routeDraft(draft, demoSystem).keywordsGained).toEqual(["1: Heron (choice)"]);
  });

  it("builds a Talent test that stays here before a one-die table, and does not play it by hand", () => {
    const draft = draftOf(
      "1.",
      "Black mud closes over your boots. Lose one Talent. Test your Talent. If you are successful, you drag yourself loose; but if you fail the mud holds you and you must lose one Talent. Free at last, roll one die to see which way the mire lets you out.",
      "If you roll 1-2, turn to 2.",
      "If you roll 3-4, turn to 2.",
      "If you roll 5-6, turn to 2.",
      "2.",
      "Crushed shells crunch underfoot. Turn to 1.",
    );
    const mire = draft.sections.find((entry) => entry.number === "1")!;
    expect(isManual(mire)).toBe(false);
    expect(routeDraft(draft, demoSystem).manual).toEqual([]);
    const one = built(draft).find((entry) => entry.id === "1")!;
    expect(one.enter?.effects).toEqual([{ op: "adjustStat", stat: "talent", by: -1 }]);
    expect(one.test).toMatchObject({ label: "Test your Talent.", stat: "talent", failure: { effects: [{ op: "adjustStat", stat: "talent", by: -1 }] } });
    expect(one.manual).toBeUndefined();
    expect(one.dieTableRoll?.dice).toBe(1);
  });
});
