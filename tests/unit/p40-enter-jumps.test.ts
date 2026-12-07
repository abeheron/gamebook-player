import { describe, expect, it } from "vitest";
import rawP40 from "../fixtures/p40-marsh.json";
import { canRestore } from "../../src/engine/restore";
import { marshCharacter } from "../../src/engine/creation";
import { choose, multiTicks, rollCombatRound, startSession, takeJump, undo, visibleChoices, withSkips } from "../../src/engine/rules";
import { demoSystem, p40Book } from "../../src/format/demo";
import { validateBook } from "../../src/format/validate";
import type { Book, Section, Session } from "../../src/format/types";
import { migrateSave } from "../../src/storage/migrate";
import { SAVE_VERSION } from "../../src/storage/types";
import { mustGoReason, reasonString, skippedNote, tickDetail, tickText } from "../../src/ui/wording";

function marsh(book: Book = p40Book): Session {
  return startSession(book, demoSystem, marshCharacter(demoSystem));
}

function walk(session: Session, ...choices: string[]): Session {
  let next = session;
  for (const id of choices) next = choose(next, p40Book, demoSystem, id);
  return next;
}

function section(id: string): Section {
  const found = p40Book.sections.find((entry) => entry.id === id);
  if (!found) throw new Error(`missing §${id}`);
  return found;
}

/** §280 visited once (the box is ticked on arrival), then left and reached again. */
function heldAt280(): Session {
  return walk(marsh(), "stall", "rope", "back", "stall");
}

describe("P40 ordered enter checks (original sample: The Salt Marsh)", () => {
  it("applies the arrival tick when no check holds, and the section is ordinary", () => {
    const first = walk(marsh(), "stall");
    expect(first.state.sectionId).toBe("280");
    expect(first.state.forced).toBeNull();
    expect(first.state.ticks["net-mender"]).toEqual({ label: "Net-mender", count: 1 });
    expect(visibleChoices(section("280"), first.state).map((choice) => choice.id)).toEqual(["float", "rope"]);
  });

  it("Undo turn takes back the whole arrival, including the tick made on arrival", () => {
    const first = walk(marsh(), "stall");
    const back = undo(first);
    expect(back.state.sectionId).toBe("300");
    expect(back.state.ticks["net-mender"]).toBeUndefined();
  });

  it("names the failed keyword check and the deciding box when the second check sends you on", () => {
    const held = heldAt280();
    expect(held.state.forced).toEqual({
      from: "280",
      to: "291",
      because: [
        { kind: "keyword", id: "lantern-bearer", label: "Lantern-bearer", held: false },
        { kind: "ticked", id: "net-mender", label: "Net-mender", held: true },
      ],
    });
    // The box is not ticked again on a visit that jumps.
    expect(held.state.ticks["net-mender"]?.count).toBe(1);
    expect(visibleChoices(section("280"), held.state)).toEqual([]);
    expect(() => choose(held, p40Book, demoSystem, "float")).toThrow(/jump must be taken/);
    const reason = mustGoReason(held.state.forced?.because ?? [], "291");
    expect(reasonString(reason)).toBe("You don't have Lantern-bearer and the Net-mender box is ticked, so you must go to §291.");
    expect([reason.name, ...(reason.more ?? []).map((part) => part.name)]).toEqual(["Lantern-bearer", "Net-mender"]);
    expect(takeJump(held, p40Book, demoSystem).state.sectionId).toBe("291");
    expect(canRestore(held, p40Book, demoSystem)).toBe(true);
  });

  it("a first-check hit names only the keyword, even with the box ticked", () => {
    const held = walk(marsh(), "stall", "rope", "back", "stall-lantern");
    expect(held.state.forced?.to).toBe("290");
    expect(held.state.forced?.because).toEqual([{ kind: "keyword", id: "lantern-bearer", label: "Lantern-bearer", held: true }]);
    expect(reasonString(mustGoReason(held.state.forced?.because ?? [], "290"))).toBe("You have the keyword Lantern-bearer, so you must go to §290.");
  });

  it("Skip with note jumps at once and names the same checks after a colon", () => {
    const before = walk(marsh(), "stall", "rope", "back");
    const skipped = withSkips(choose(before, p40Book, demoSystem, "stall"), p40Book, demoSystem, "note");
    expect(skipped.state.sectionId).toBe("291");
    expect(skipped.state.skipped).toHaveLength(1);
    const note = skipped.state.skipped[0];
    if (!note) throw new Error("no note");
    expect(reasonString(skippedNote(note))).toBe("Skipped §280: you don't have Lantern-bearer and the Net-mender box is ticked.");
    expect(canRestore(skipped, p40Book, demoSystem)).toBe(true);
    expect(undo(skipped).state.sectionId).toBe("300");
  });

  it("keeps a choice to the same section as the box check muted while the jump is held", () => {
    const held = walk(marsh(), "shrine", "back", "back", "shrine");
    expect(held.state.forced).toMatchObject({ from: "320", to: "331" });
    expect(visibleChoices(section("320"), held.state)).toEqual([]);
    expect(() => choose(held, p40Book, demoSystem, "bowl")).toThrow(/jump must be taken/);
  });

  it("holds a fight section: the fight cannot start on a visit that jumps, and a win ticks the box", () => {
    const held = walk(marsh(), "chamber-chalked");
    expect(held.state.forced).toMatchObject({ from: "340", to: "351" });
    expect(() => rollCombatRound(held, p40Book, demoSystem, () => 0)).toThrow(/jump must be taken/);
    const open = walk(marsh(), "chamber");
    expect(open.state.forced).toBeNull();
    // Disadvantage re-rolls the higher die; low dice win the round.
    const won = rollCombatRound(open, p40Book, demoSystem, () => 0);
    expect(won.state.ticks.sentinel?.count).toBe(1);
  });

  it("rejects a held jump to a section that is not one of the section's checks", () => {
    const held = heldAt280();
    const wrong = structuredClone(held);
    if (wrong.state.forced) wrong.state.forced.to = "281";
    expect(canRestore(wrong, p40Book, demoSystem)).toBe(false);
    // Either check's target is accepted.
    const other = structuredClone(held);
    if (other.state.forced) other.state.forced.to = "290";
    expect(canRestore(other, p40Book, demoSystem)).toBe(true);
  });
});

describe("P40 box-first checks (§46's shape, original sample)", () => {
  const raw = structuredClone(rawP40) as unknown as { sections: Record<string, unknown>[] };
  const gate = raw.sections.find((entry) => entry.id === "280") as Record<string, unknown>;
  gate.enter = {
    jumps: [
      {
        when: { op: "all", conditions: [{ op: "ticked", id: "net-mender" }, { op: "keyword", id: "lantern-bearer", label: "Lantern-bearer" }] },
        to: "290",
      },
      {
        when: { op: "all", conditions: [{ op: "ticked", id: "net-mender" }, { op: "not", condition: { op: "keyword", id: "lantern-bearer", label: "Lantern-bearer" } }] },
        to: "291",
      },
    ],
  };
  const float = (gate.choices as Record<string, unknown>[])[0] as Record<string, unknown>;
  float.effects = [{ op: "tick", id: "net-mender", label: "Net-mender" }];
  const book = validateBook(raw, demoSystem);
  const go = (session: Session, ...ids: string[]) => ids.reduce((next, id) => choose(next, book, demoSystem, id), session);

  it("never looks at the keyword while the box is unticked", () => {
    const first = go(marsh(book), "stall-lantern");
    expect(first.state.forced).toBeNull();
  });

  it("names the box and the keyword when both hold, and the box and the missing keyword after", () => {
    const ticked = go(marsh(book), "stall", "float", "back");
    const plain = go(ticked, "stall");
    expect(reasonString(mustGoReason(plain.state.forced?.because ?? [], "291"))).toBe(
      "The Net-mender box is ticked and you don't have Lantern-bearer, so you must go to §291.",
    );
    const keyed = go(ticked, "stall-lantern");
    expect(reasonString(mustGoReason(keyed.state.forced?.because ?? [], "290"))).toBe(
      "The Net-mender box is ticked and you have the keyword Lantern-bearer, so you must go to §290.",
    );
    expect(reasonString(skippedNote({ from: "280", to: "291", because: plain.state.forced?.because ?? [] }))).toBe(
      "Skipped §280: the Net-mender box is ticked and you don't have Lantern-bearer.",
    );
  });
});

describe("P40 format", () => {
  const withEnter = (enter: unknown) => {
    const raw = structuredClone(rawP40) as unknown as { sections: Record<string, unknown>[] };
    (raw.sections.find((entry) => entry.id === "280") as Record<string, unknown>).enter = enter;
    return () => validateBook(raw, demoSystem);
  };
  const jump = (to: string) => ({ when: { op: "ticked", id: "net-mender" }, to });

  it("reads a stored single jump as a one-item list", () => {
    const book = withEnter({ jump: jump("291") })();
    expect(book.sections.find((entry) => entry.id === "280")?.enter).toEqual({ jumps: [jump("291")] });
  });

  it("rejects an empty list, more than four checks, a check back to the section, a missing section, and both shapes at once", () => {
    expect(withEnter({ jumps: [] })).toThrow(/expected 1 to 4 entries/);
    expect(withEnter({ jumps: [jump("290"), jump("291"), jump("281"), jump("282"), jump("300")] })).toThrow(/expected 1 to 4 entries/);
    expect(withEnter({ jumps: [jump("280")] })).toThrow(/enter.jumps\[0\]: unknown destination/);
    expect(withEnter({ jumps: [jump("290"), jump("999")] })).toThrow(/enter.jumps\[1\]: unknown destination/);
    expect(withEnter({ jump: jump("290"), jumps: [jump("291")] })).toThrow(/not both/);
  });

  it("stores how many times a box can be ticked only when it is more than once", () => {
    expect([...multiTicks(p40Book)]).toEqual(["eel-trap"]);
    const raw = structuredClone(rawP40) as unknown as { sections: Record<string, unknown>[] };
    const landing = raw.sections.find((entry) => entry.id === "300") as { choices: { effects?: Record<string, unknown>[] }[] };
    const trap = landing.choices.find((choice) => choice.effects?.some((effect) => effect.id === "eel-trap"));
    const step = trap?.effects?.[0];
    if (step) step.max = 1;
    expect(() => validateBook(raw, demoSystem)).toThrow(/max/);
  });
});

describe("P40 tick display", () => {
  it("shows a single-use box as its label alone, and a multi-use box with its count", () => {
    expect(tickText("Net-mender", 1, false)).toBe("Net-mender");
    expect(tickText("Eel-trap", 2, true)).toBe("Eel-trap: 2");
    expect(tickText("Eel-trap", 0, true)).toBe("Eel-trap");
    expect(tickDetail(1, false)).toBe("ticked");
    expect(tickDetail(0, false)).toBe("not ticked");
    expect(tickDetail(2, true)).toBe("Tick count 2");
  });
});

describe("P40 saves", () => {
  it("migrates a version 9 save: a held or noted jump's one reason becomes a list", () => {
    const held = heldAt280();
    const older = structuredClone(held) as unknown as { state: Record<string, unknown>; undo: Record<string, unknown>[] };
    older.state.forced = { from: "280", to: "291", because: { kind: "ticked", id: "net-mender", label: "Net-mender" } };
    older.state.skipped = [];
    const saved = migrateSave({ version: 9, savedAt: "2026-12-06T00:00:00.000Z", session: older, bookmarks: ["280"] }, demoSystem, p40Book);
    expect(SAVE_VERSION).toBe(11);
    expect(saved?.version).toBe(11);
    expect(saved?.session.state.forced?.because).toEqual([{ kind: "ticked", id: "net-mender", label: "Net-mender", held: true }]);
    expect(saved?.session.state.edits).toBeNull();
    expect(canRestore(saved?.session, p40Book, demoSystem)).toBe(true);
    expect(reasonString(mustGoReason(saved?.session.state.forced?.because ?? [], "291"))).toBe("The Net-mender box is ticked, so you must go to §291.");
  });

  it("migrates a nameless reason to an empty list, which reads as a plain must-go line", () => {
    const held = heldAt280();
    const older = structuredClone(held) as unknown as { state: Record<string, unknown>; undo: Record<string, unknown>[] };
    const note = { from: "280", to: "291", because: { kind: "other", id: "", label: "" } };
    older.state.forced = null;
    older.state.sectionId = "291";
    older.state.skipped = [note];
    const saved = migrateSave({ version: 9, savedAt: "2026-12-06T00:00:00.000Z", session: older, bookmarks: [] }, demoSystem, p40Book);
    expect(saved?.session.state.skipped).toEqual([{ from: "280", to: "291", because: [] }]);
    expect(reasonString(skippedNote({ from: "280", to: "291", because: [] }))).toBe("Skipped §280.");
    expect(reasonString(mustGoReason([], "291"))).toBe("You must go to §291.");
  });
});
