import { describe, expect, it } from "vitest";
import { demoSystem } from "../../src/format/demo";
import {
  countDraft,
  draftToBook,
  enterDoubts,
  enterDoubtNotice,
  FLAG,
  isManual,
  manualMentions,
  placeFlags,
  routeDraft,
  sectionsToCheck,
  structurePages,
} from "../../src/format/structure-book";

/** Original sample wording, shaped like a gamebook's routing sentences. */
function draftOf(...lines: string[]) {
  return structurePages([{ ref: "Page 1", text: lines.join("\n") }], { title: "Sample", author: "Original sample", source: "pdf" }, demoSystem);
}

function section(draft: ReturnType<typeof draftOf>, number: string) {
  const found = draft.sections.find((entry) => entry.number === number);
  if (!found) throw new Error(`missing §${number}`);
  return found;
}

const STUBS = ["2.", "A lantern glows.", "Turn to 1.", "3.", "The stall is shut.", "Turn to 1.", "4.", "Rope for sale.", "Turn to 1.", "5.", "The yard.", "Gain the keyword Lantern-bearer.", "Turn to 1."];

describe("P40 converter: ordered enter checks", () => {
  it("reads a keyword check, then a box check, then a tick-and-read-on, as two checks and a tick", () => {
    const draft = draftOf(
      "1.",
      "If you have the keyword Lantern-bearer, turn to 2.",
      "If not, but the box above is ticked, turn to 3.",
      "Otherwise, put a tick there now and read on.",
      "The net-mender looks up from his cord.",
      "If you want to buy rope, turn to 4.",
      "If you would rather go back, turn to 5.",
      ...STUBS,
    );
    const stall = section(draft, "1");
    expect(stall).toMatchObject({
      flags: [],
      enterChecks: [
        { when: "keyword", keyword: "Lantern-bearer", to: "2" },
        { when: "box", keyword: "", to: "3" },
      ],
      enterTick: true,
      boxName: "§1 box",
    });
    expect(stall.passage.startsWith("If you have the keyword Lantern-bearer, turn to 2. If not, but the box above is ticked, turn to 3. Otherwise,")).toBe(true);
    expect(draft.keywords).toEqual(["Lantern-bearer"]);
    expect(enterDoubts(stall, draft)).toEqual({ checks: [[], []], order: [] });
    expect(routeDraft(draft, demoSystem).enterJumps).toEqual(["1"]);
    expect(countDraft(draft).flagged).toBe(0);
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    expect(built.book.sections[0]?.enter).toEqual({
      jumps: [
        { when: { op: "keyword", id: "lantern-bearer", label: "Lantern-bearer" }, to: "2" },
        { when: { op: "ticked", id: "box-1" }, to: "3" },
      ],
      effects: [{ op: "tick", id: "box-1", label: "§1 box" }],
    });
  });

  it("reads a box name printed beside the box, and uses it for every tick of that box", () => {
    const draft = draftOf(
      "1.",
      "[ ] Net-mender",
      "If you have the keyword Lantern-bearer, turn to 2.",
      "If not, but the box above is ticked, turn to 3.",
      "Otherwise, read on.",
      "The net-mender holds out a hand.",
      "If you want to help him, tick the box above and turn to 4.",
      "If you would rather go back, turn to 5.",
      ...STUBS,
    );
    const stall = section(draft, "1");
    expect(stall).toMatchObject({ boxName: "Net-mender", enterTick: false, flags: [] });
    expect(stall.passage).not.toContain("[ ]");
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    const first = built.book.sections[0];
    expect(first?.enter?.effects).toBeUndefined();
    expect(first?.choices?.[0]?.effects).toEqual([{ op: "tick", id: "box-1", label: "Net-mender" }]);
  });

  it("reads the box-first shape as two combined checks, and keeps a fight's win tick", () => {
    const draft = draftOf(
      "1.",
      "If the box above is ticked and you have the keyword Lantern-bearer, turn to 2.",
      "If the box above is ticked, but you do not have it, turn to 3.",
      "Otherwise, read on.",
      "A carved sentinel steps off the wall.",
      "Sentinel Fight one round at -1",
      "If you win, tick the box above and turn to 4.",
      ...STUBS,
    );
    const hall = section(draft, "1");
    expect(hall).toMatchObject({
      flags: [],
      enterChecks: [
        { when: "boxKeyword", keyword: "Lantern-bearer", to: "2" },
        { when: "boxNoKeyword", keyword: "Lantern-bearer", to: "3" },
      ],
      enterTick: false,
      winTo: "4",
    });
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    const keyword = { op: "keyword", id: "lantern-bearer", label: "Lantern-bearer" };
    expect(built.book.sections[0]?.enter).toEqual({
      jumps: [
        { when: { op: "all", conditions: [{ op: "ticked", id: "box-1" }, keyword] }, to: "2" },
        { when: { op: "all", conditions: [{ op: "ticked", id: "box-1" }, { op: "not", condition: keyword }] }, to: "3" },
      ],
    });
    expect(built.book.sections[0]?.combat?.win?.effects).toEqual([{ op: "tick", id: "box-1", label: "§1 box" }]);
  });

  it("flags only when unsure: a keyword the book never gives waits for a check, and fixing it clears the reason", () => {
    const draft = draftOf(
      "1.",
      "If you have the keyword Lanternbearer, turn to 2.",
      "If not, but the box above is ticked, turn to 3.",
      "Otherwise, put a tick there now and read on.",
      "The net-mender looks up from his cord.",
      "If you want to buy rope, turn to 4.",
      ...STUBS,
    );
    const stall = section(draft, "1");
    expect(stall.flags).toEqual([]);
    expect(isManual(stall)).toBe(false);
    expect(enterDoubts(stall, draft).checks[0]).toEqual(["Keyword 'Lanternbearer' isn't in this book's keyword list."]);
    expect(sectionsToCheck(draft, demoSystem)).toEqual(["1"]);
    expect(routeDraft(draft, demoSystem)).toMatchObject({ manual: [], blocksImport: ["1"], enterJumps: ["1"] });
    expect(countDraft(draft).flagged).toBe(1);
    expect(enterDoubtNotice(1, true)).toBe("1 section needs a check because the app isn't sure of a keyword. Correct it, or mark it as checked to keep the wiring.");
    // Corrected in review: the reason goes, and the section is wired.
    const fixed = { ...stall, enterChecks: stall.enterChecks.map((check, index) => (index === 0 ? { ...check, keyword: "Lantern-bearer" } : check)) };
    const corrected = { ...draft, sections: draft.sections.map((entry) => (entry === stall ? fixed : entry)) };
    expect(enterDoubts(fixed, corrected).checks[0]).toEqual([]);
    expect(sectionsToCheck(corrected, demoSystem)).toEqual([]);
    // Or marked as checked: the drafted wiring is kept.
    const checked = { ...draft, sections: draft.sections.map((entry) => (entry === stall ? { ...stall, checked: true } : entry)) };
    expect(sectionsToCheck(checked, demoSystem)).toEqual([]);
  });

  it("flags a target that is missing, or the section itself, under that check", () => {
    const draft = draftOf(
      "1.",
      "If you have the keyword Lantern-bearer, turn to 2.",
      "If not, but the box above is ticked, turn to 9.",
      "Otherwise, read on.",
      "The net-mender looks up from his cord.",
      "If you want to buy rope, put a tick in the box above and turn to 4.",
      ...STUBS,
    );
    const stall = section(draft, "1");
    expect(placeFlags(stall).enter).toEqual([[], ["Destination §9 does not exist."]]);
    expect(enterDoubts(stall, draft).checks[1]).toEqual(["§9 isn't a section in this book."]);
    const self = { ...stall, enterChecks: stall.enterChecks.map((check, index) => (index === 1 ? { ...check, to: "1" } : check)) };
    expect(enterDoubts(self, draft).checks[1]).toEqual(["A check cannot send you back to this section."]);
  });

  it("wires a box check with no \"If not\" in the printed order, and asks for a look", () => {
    const draft = draftOf(
      "1.",
      "If you have the keyword Lantern-bearer, turn to 2.",
      "If the box above is ticked, turn to 3.",
      "Otherwise, put a tick there now and read on.",
      "The net-mender looks up from his cord.",
      "If you want to buy rope, turn to 4.",
      ...STUBS,
    );
    const stall = section(draft, "1");
    expect(stall).toMatchObject({ enterOrderUnsure: true, flags: [] });
    expect(enterDoubts(stall, draft).order).toHaveLength(1);
    expect(sectionsToCheck(draft, demoSystem)).toEqual(["1"]);
  });

  it("keeps any other mix flagged, so it plays as Manual: three checks before the passage", () => {
    const draft = draftOf(
      "1.",
      "If you have the keyword Lantern-bearer, turn to 2.",
      "If you have the keyword Net-mender, turn to 4.",
      "If not, but the box above is ticked, turn to 3.",
      "Otherwise, read on.",
      "The net-mender looks up from his cord.",
      "If you want to buy rope, put a tick in the box above and turn to 4.",
      ...STUBS,
    );
    const stall = section(draft, "1");
    expect(stall.enterChecks).toEqual([]);
    expect(stall.flags).toContain(FLAG.tickCondition);
    expect(isManual(stall)).toBe(true);
    expect(routeDraft(draft, demoSystem).manual).toEqual(["1"]);
    // The Manual section still lists every section the text mentions.
    expect(manualMentions(stall).map((entry) => entry.to)).toEqual(["2", "4", "3"]);
  });
});
