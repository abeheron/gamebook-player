import { describe, expect, it } from "vitest";
import rawP39 from "../fixtures/p39-marsh.json";
import { canRestore } from "../../src/engine/restore";
import { marshCharacter } from "../../src/engine/creation";
import {
  adjustSheet,
  adventureOver,
  adventureWon,
  choicesOpen,
  choose,
  endedBy,
  fightWon,
  rerollFinalRound,
  rollCombatRound,
  sheetBounds,
  startSession,
  undo,
  visibleChoices,
} from "../../src/engine/rules";
import { demoSystem, p39Book } from "../../src/format/demo";
import { validateBook } from "../../src/format/validate";
import type { Section, Session } from "../../src/format/types";
import { migrateSave } from "../../src/storage/migrate";
import { SAVE_VERSION } from "../../src/storage/types";
import { fightKeywordLine, noLosingNote } from "../../src/ui/fight-wording";
import { askLine, changedTerms, lowerWhy, raiseWhy, wonLine } from "../../src/ui/wording";

/** Dice that roll the faces given, in order. */
function dice(...faces: number[]): () => number {
  const queue = faces.map((face) => (face - 0.5) / 6);
  return () => queue.shift() ?? 0.5;
}

function marsh(): Session {
  return startSession(p39Book, demoSystem, marshCharacter(demoSystem));
}

function walk(session: Session, ...choices: string[]): Session {
  let next = session;
  for (const id of choices) next = choose(next, p39Book, demoSystem, id);
  return next;
}

function section(id: string): Section {
  const found = p39Book.sections.find((entry) => entry.id === id);
  if (!found) throw new Error(`no section ${id}`);
  return found;
}

function fresh(): { sections: Record<string, unknown>[] } & Record<string, unknown> {
  return structuredClone(rawP39) as unknown as { sections: Record<string, unknown>[] } & Record<string, unknown>;
}

function rawSection(raw: { sections: Record<string, unknown>[] }, id: string): Record<string, unknown> {
  const found = raw.sections.find((entry) => entry.id === id);
  if (!found) throw new Error(`no section ${id}`);
  return found;
}

describe("P39 Manual: Adjust your sheet", () => {
  it("every option is open, and the first change on a visit is one undo step that later changes edit", () => {
    const start = walk(marsh(), "pump-tower");
    expect(visibleChoices(section("210"), start.state).map((choice) => choice.to)).toEqual(["211", "212", "213"]);
    expect(start.state.edits).toBeNull();
    const undoBefore = start.undo.length;
    const once = adjustSheet(start, p39Book, demoSystem, "talent", -1);
    expect(once.state.stats.talent).toBe(8);
    expect(once.state.edits).toEqual({ sectionId: "210", from: { talent: 9, vitality: 3, gold: 10 } });
    expect(once.undo.length).toBe(undoBefore + 1);
    const twice = adjustSheet(adjustSheet(once, p39Book, demoSystem, "vitality", -1), p39Book, demoSystem, "gold", 1);
    expect(twice.undo.length).toBe(undoBefore + 1);
    expect(twice.state).toMatchObject({ gold: 11, stats: { talent: 8, vitality: 2 } });
    // Undo turn takes back every change made here and stays on the section; a second goes back a section.
    const back = undo(twice);
    expect(back.state).toMatchObject({ sectionId: "210", gold: 10, stats: { talent: 9, vitality: 3 }, edits: null });
    expect(undo(back).state.sectionId).toBe("200");
  });

  it("keeps values inside their limits: Talent at its maximum, no gold below 0, and Gold has no ceiling", () => {
    const start = walk(marsh(), "pump-tower");
    expect(sheetBounds(demoSystem, start.state, "talent")).toEqual({ min: 1, max: 9 });
    expect(sheetBounds(demoSystem, start.state, "vitality")).toEqual({ min: 0, max: 3 });
    expect(adjustSheet(start, p39Book, demoSystem, "talent", 1)).toBe(start);
    let poor = start;
    for (let step = 0; step < 12; step += 1) poor = adjustSheet(poor, p39Book, demoSystem, "gold", -1);
    expect(poor.state.gold).toBe(0);
    let low = start;
    for (let step = 0; step < 12; step += 1) low = adjustSheet(low, p39Book, demoSystem, "talent", -1);
    expect(low.state.stats.talent).toBe(1);
    expect(lowerWhy("talent", "Talent")).toBe("Talent cannot go lower.");
    expect(lowerWhy("gold", "Gold")).toBe("You have no gold.");
    expect(raiseWhy("Talent", 9)).toBe("Talent is at its maximum, 9.");
    expect(raiseWhy("Vitality", 3)).toBe("Vitality is at its maximum, 3.");
  });

  it("is only on a Manual section", () => {
    expect(() => adjustSheet(marsh(), p39Book, demoSystem, "talent", -1)).toThrow(/Manual/);
  });

  it("Vitality 0 by hand is game over, and Undo turn brings the section back", () => {
    let session = walk(marsh(), "rope-bridge");
    for (let step = 0; step < 3; step += 1) session = adjustSheet(session, p39Book, demoSystem, "vitality", -1);
    expect(adventureOver(p39Book, session.state)).toBe(true);
    expect(endedBy(p39Book, session.state)).toBe("manual");
    expect(visibleChoices(section("230"), session.state)).toEqual([]);
    expect(() => adjustSheet(session, p39Book, demoSystem, "vitality", 1)).toThrow(/over/);
    const back = undo(session);
    expect(adventureOver(p39Book, back.state)).toBe(false);
    expect(back.state.stats.vitality).toBe(3);
  });

  it("Changed here clears when the player leaves, and the next visit starts fresh", () => {
    const changed = adjustSheet(walk(marsh(), "pump-tower"), p39Book, demoSystem, "talent", -1);
    const left = choose(changed, p39Book, demoSystem, "m1");
    expect(left.state.edits).toBeNull();
    expect(left.state.stats.talent).toBe(8);
    const again = walk(left, "back", "pump-tower");
    const first = adjustSheet(again, p39Book, demoSystem, "talent", -1);
    expect(first.undo.length).toBe(again.undo.length + 1);
    expect(first.state.edits?.from.talent).toBe(8);
  });

  it("words the lines as approved", () => {
    expect(changedTerms([{ label: "Talent", by: -1 }])).toBe("Talent −1");
    expect(changedTerms([{ label: "Talent", by: -1 }, { label: "Vitality", by: -2 }, { label: "Gold", by: 0 }])).toBe("Talent −1, Vitality −2");
    expect(changedTerms([{ label: "Gold", by: 3 }])).toBe("Gold +3");
    expect(askLine("Reed-mark", true)).toEqual({ lead: "The text asks for the keyword ", name: "Reed-mark", tail: ". You have it." });
    expect(askLine("Reed-mark", false).tail).toBe(". You do not have it.");
    expect(wonLine("260")).toBe("You completed the adventure at §260.");
  });
});

describe("P39 fight win to choices", () => {
  it("keeps the choices closed until the fight is won, then opens them with the fight marked won", () => {
    const start = walk(marsh(), "fen-path");
    const fen = section("240");
    expect(fen.combat?.then).toBeUndefined();
    expect(choicesOpen(fen, start.state)).toBe(false);
    expect(visibleChoices(fen, start.state)).toEqual([]);
    expect(() => choose(start, p39Book, demoSystem, "east")).toThrow();
    const won = rollCombatRound(start, p39Book, demoSystem, dice(3, 4));
    expect(won.state.sectionId).toBe("240");
    expect(won.state.fight).toEqual({ sectionId: "240", ticked: [], won: true });
    expect(fightWon(fen, won.state)).toBe(true);
    expect(visibleChoices(fen, won.state).map((choice) => choice.to)).toEqual(["241", "242", "243"]);
    expect(() => rollCombatRound(won, p39Book, demoSystem, dice(1, 1))).toThrow(/over/);
    // Undo turn after taking the win goes back to before the last round.
    expect(undo(won).state.fight).toBeNull();
    expect(walk(won, "south").state.sectionId).toBe("242");
    expect(walk(won, "south").state.fight).toBeNull();
  });

  it("a held final round can be re-rolled into a loss, which is game over with no losing section", () => {
    const start = walk(marsh(), "fen-path");
    const hurt: Session = { ...start, state: { ...start.state, stats: { ...start.state.stats, vitality: 1 } } };
    const won = rollCombatRound(hurt, p39Book, demoSystem, dice(3, 4));
    expect(fightWon(section("240"), won.state)).toBe(true);
    // Fortune re-rolls the 3 into a 6: 6 + 4 = 10 misses, and the last Vitality goes.
    const lost = rerollFinalRound(won, hurt.state, p39Book, demoSystem, 0, dice(6), 6);
    expect(fightWon(section("240"), lost.state)).toBe(false);
    expect(lost.state.stats).toMatchObject({ vitality: 0, fortune: 2 });
    expect(adventureOver(p39Book, lost.state)).toBe(true);
    expect(endedBy(p39Book, lost.state)).toBe("fight");
  });

  it("words the win line and the fight's keyword line", () => {
    expect(noLosingNote({})).toBe("Win → choose a way on. This fight has no losing section.");
    expect(noLosingNote({ then: "39" })).toBe("Win → §39. This fight has no losing section.");
    expect(fightKeywordLine(-3, 1, "Salt-friend", true)).toEqual({ lead: "The penalty is −2 with the keyword ", name: "Salt-friend", tail: ", which you have." });
    expect(fightKeywordLine(-3, 1, "Salt-friend", false).tail).toBe(". You do not have it.");
    expect(fightKeywordLine(0, 1, "Salt-friend", true).lead).toBe("+1 for the keyword ");
  });
});

describe("P39 fight keyword bonuses", () => {
  it("counts a held keyword when a round is rolled: 8 holds at −2 with Salt-friend, misses at −3 without", () => {
    const without = rollCombatRound(walk(marsh(), "wardens"), p39Book, demoSystem, dice(4, 4));
    expect(without.state.rolls.at(-1)?.success).toBe(false);
    const holding = rollCombatRound(walk(marsh(), "wardens-dog"), p39Book, demoSystem, dice(3, 4));
    expect(holding.state.rolls.at(-1)?.success).toBe(true);
    const seven = rollCombatRound(walk(marsh(), "wardens"), p39Book, demoSystem, dice(3, 3));
    expect(seven.state.rolls.at(-1)?.success).toBe(true);
  });
});

describe("P39 You won and back matter", () => {
  it("an ending is won and stays won; back matter is never a destination", () => {
    const end = walk(marsh(), "beacon");
    expect(adventureWon(p39Book, end.state)).toBe(true);
    expect(adventureOver(p39Book, end.state)).toBe(false);
    expect(visibleChoices(section("260"), end.state)).toEqual([]);
    expect(p39Book.sections.some((entry) => (entry.choices ?? []).some((choice) => choice.to === "270"))).toBe(false);
    expect(section("270").backMatter).toBe(true);
  });
});

describe("P39 validation", () => {
  it("rejects back matter as a destination or the start, and exits on an ending", () => {
    const toBack = fresh();
    (rawSection(toBack, "211").choices as { to: string }[])[0]!.to = "270";
    expect(() => validateBook(toBack, demoSystem)).toThrow(/back matter/);
    const start = fresh();
    start.start = "270";
    expect(() => validateBook(start, demoSystem)).toThrow(/back matter/);
    const exits = fresh();
    rawSection(exits, "260").choices = [{ id: "a", label: "On", to: "200" }];
    expect(() => validateBook(exits, demoSystem)).toThrow(/no exit/);
  });

  it("keeps Manual options plain and asks and source on Manual sections only", () => {
    const gated = fresh();
    (rawSection(gated, "210").choices as Record<string, unknown>[])[0]!.when = { op: "keyword", id: "reed-mark" };
    expect(() => validateBook(gated, demoSystem)).toThrow(/plain turn/);
    const fight = fresh();
    rawSection(fight, "210").combat = rawSection(fight, "240").combat;
    expect(() => validateBook(fight, demoSystem)).toThrow(/Manual section/);
    const asks = fresh();
    (rawSection(asks, "200").choices as Record<string, unknown>[])[0]!.asks = { keyword: "reed-mark", label: "Reed-mark" };
    expect(() => validateBook(asks, demoSystem)).toThrow(/only on a Manual section/);
  });

  it("needs choices beside a fight with no win section, and no test before it", () => {
    const bare = fresh();
    delete rawSection(bare, "240").choices;
    expect(() => validateBook(bare, demoSystem)).toThrow(/needs choices/);
    const tested = fresh();
    rawSection(tested, "240").test = { id: "t", label: "Test Talent", dice: "2d6", stat: "talent", success: { to: "241" } };
    (rawSection(tested, "240").combat as Record<string, unknown>).afterTest = true;
    expect(() => validateBook(tested, demoSystem)).toThrow(/needs a section to turn to if you win/);
    const both = fresh();
    (rawSection(both, "240").combat as Record<string, unknown>).then = "241";
    expect(() => validateBook(both, demoSystem)).toThrow(/cannot share/);
  });
});

describe("P39 saves", () => {
  it("restores hand changes and a won fight, and rejects a won fight that still has a round to play", () => {
    const changed = adjustSheet(walk(marsh(), "pump-tower"), p39Book, demoSystem, "talent", -1);
    expect(canRestore(structuredClone(changed), p39Book, demoSystem)).toBe(true);
    const wrongSection = structuredClone(changed);
    wrongSection.state.edits = { sectionId: "200", from: { talent: 9, vitality: 3, gold: 10 } };
    expect(canRestore(wrongSection, p39Book, demoSystem)).toBe(false);
    const won = rollCombatRound(walk(marsh(), "fen-path"), p39Book, demoSystem, dice(3, 4));
    expect(canRestore(structuredClone(won), p39Book, demoSystem)).toBe(true);
    const pending = structuredClone(won);
    pending.state.pending = { kind: "combat", sectionId: "240", round: 1 };
    expect(canRestore(pending, p39Book, demoSystem)).toBe(false);
    const onThen = structuredClone(walk(marsh(), "wardens"));
    onThen.state.fight = { sectionId: "250", ticked: [], won: true };
    expect(canRestore(onThen, p39Book, demoSystem)).toBe(true);
  });

  it("migrates a version 8 save: every state gains edits: null", () => {
    const session = walk(marsh(), "pump-tower");
    const older = structuredClone(session) as unknown as { state: Record<string, unknown>; undo: Record<string, unknown>[] };
    delete older.state.edits;
    for (const entry of older.undo) delete entry.edits;
    const saved = migrateSave({ version: 8, savedAt: "2026-12-01T00:00:00.000Z", session: older, bookmarks: ["210"] }, demoSystem, p39Book);
    expect(SAVE_VERSION).toBe(10);
    expect(saved?.version).toBe(10);
    expect(saved?.bookmarks).toEqual(["210"]);
    expect(saved?.session.state.edits).toBeNull();
    expect(saved?.session.undo.every((entry) => entry.edits === null)).toBe(true);
    expect(canRestore(saved?.session, p39Book, demoSystem)).toBe(true);
    // A version 8 save keeps its P38 fields as they were.
    expect(saved?.session.state.launched).toBeNull();
  });
});
