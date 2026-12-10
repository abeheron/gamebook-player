import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { effectiveStat, namesItem } from "../../src/engine/armour";
import { p44Character } from "../../src/engine/creation";
import { loseOpen, takeRow, waysOnBlock } from "../../src/engine/items";
import { startSession } from "../../src/engine/rules";
import { demoSystem, p44Book } from "../../src/format/demo";
import { convertBytes, useNodePdf } from "../../src/format/extract-book";
import { deadEnds, unsourcedGates } from "../../src/format/item-checks";
import { applyItemOverrides, OverrideError, parseItemOverrides } from "../../src/format/item-overrides";
import { readItems } from "../../src/format/read-items";
import { boldRuns, draftToBook, itemLines, structurePages, type DraftBook } from "../../src/format/structure-book";
import type { Book } from "../../src/format/types";
import { lastingTakeText, LOSE_FIRST, LOSE_NOTE, LOSE_TITLE, loseLine, takeLine } from "../../src/ui/items-wording";
import { reasonString } from "../../src/ui/wording";

const require = createRequire(import.meta.url);
useNodePdf(
  pathToFileURL(require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs")).href,
  new URL("./", pathToFileURL(require.resolve("pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf"))).href,
);
const dir = new URL("../fixtures/convert/", import.meta.url);

async function boldDraft(): Promise<DraftBook> {
  const result = await convertBytes(readFileSync(new URL("salt-marsh-fu1.pdf", dir)), "salt-marsh-fu1.pdf", demoSystem);
  if (!result.ok) throw new Error(result.error);
  return result.draft;
}

function items(draft: DraftBook, number: string) {
  const reading = draft.sections.find((section) => section.number === number)?.more?.items;
  if (!reading) throw new Error(`no items on §${number}`);
  return reading;
}

function draft(lines: string[]): DraftBook {
  return structurePages([{ ref: "Page 1", text: lines.join("\n") }], { title: "Sample", author: "Original sample", source: "pdf" }, demoSystem);
}

describe("Follow-up 1: bold item names from the PDF", () => {
  it("marks bold runs and strips the marks from passages and pages", async () => {
    const book = await boldDraft();
    expect(book.pages.every((page) => !/[\u0002\u0003]/.test(page.text))).toBe(true);
    expect(book.sections.every((section) => !/[\u0002\u0003]/.test(section.passage))).toBe(true);
    expect(boldRuns("a \u0002cork float\u0003 and \u0002marsh\u0003")).toEqual({
      text: "a cork float and marsh",
      runs: [
        { text: "cork float", start: false, end: false },
        { text: "marsh", start: false, end: true },
      ],
    });
  });

  it("joins a bold name split across two lines, and one split across a page", async () => {
    const book = await boldDraft();
    expect(items(book, "443").takes.map((row) => [row.item.id, row.required ?? false, row.item.held ?? false])).toEqual([
      ["cork-float", true, false],
      ["marsh-honey", true, true],
    ]);
    expect(items(book, "448").takes.map((row) => [row.item.label, row.item.treasure])).toEqual([["Silver eel", 12]]);
    expect(items(book, "448").probable).toBe(true);
  });

  it("reads a find, a gift, and a loss after a question that gives nothing", async () => {
    const book = await boldDraft();
    expect(items(book, "444").takes.map((row) => [row.item.id, row.required ?? false])).toEqual([["gutting-knife", false]]);
    expect(items(book, "447").takes.map((row) => [row.item.id, row.required ?? false])).toEqual([["tin-whistle", true]]);
    expect(items(book, "445").takes).toEqual([]);
    expect(items(book, "445").losses).toEqual([{ op: "removeItem", id: "cork-float", amount: "all" }]);
  });

  it("reads a neither route as none of the items and a don't-want route as always open", async () => {
    const book = await boldDraft();
    const either = { op: "any", conditions: [{ op: "hasItem", id: "lantern", label: "lantern" }, { op: "hasItem", id: "glow-jar", label: "glow-jar" }] };
    expect(items(book, "446").routes).toEqual([
      { to: "447", when: { op: "not", condition: either } },
      { to: "448", when: { op: "any", conditions: [either.conditions[1], either.conditions[0]] } },
    ]);
    expect(items(book, "449").routes).toEqual([{ to: "443", when: { op: "hasItem", id: "marsh-honey", label: "marsh honey" } }]);
  });

  it("drops a plain-text thing as scenery when the section prints other words in bold", () => {
    const reading = readItems("The ferryman hands you a coil of rope. Turn to 3.", [{ label: "Turn to 3.", to: "3" }], ["3"]);
    expect(reading.takes).toEqual([]);
    expect(readItems("The ferryman hands you a coil of rope. Turn to 3.", [{ label: "Turn to 3.", to: "3" }]).takes.length).toBe(1);
  });

  it("does not read a treasure tag's price as a shop, and reads a not-ready route as always open", () => {
    const reading = readItems("Under the jetty you find a pewter cup (treasure, 8gp).", [], ["pewter cup (treasure, 8gp)"]);
    expect(reading.takes.map((row) => [row.item.id, row.item.treasure, row.required])).toEqual([["pewter-cup", 8, true]]);
    expect(reading.buys).toEqual([]);
    const routes = readItems("The path is dark.", [
      { label: "If you have a lantern and want to go on, turn to 5.", to: "5" },
      { label: "If you would rather wait, or are not ready to go on, turn to 6.", to: "6" },
    ]).routes;
    expect(routes.map((route) => route.to)).toEqual(["5"]);
  });

  it("lists a bold spell found as not read, and marks an Advantage item's row", () => {
    const spell = readItems("Inside the box you find a slate with a calm spell on it.", [], ["calm spell"]);
    expect(spell.spells).toBe(true);
    expect(spell.takes).toEqual([]);
    const blade = readItems("You have found the eel spear, which grants Advantage in a fight.", [], ["eel spear"]);
    expect(blade.takes.map((row) => [row.item.id, row.item.weapon, row.advantage])).toEqual([["eel-spear", "long", true]]);
  });
});

describe("Follow-up 1: an ending keeps its shop", () => {
  it("builds a won ending with its Buy rows, its sale and its gift", () => {
    const book = draft([
      "1.",
      "The tide turns. Turn to 2.",
      "2.",
      "The harbour-master sends you on your way with two rations and offers to sell you more: Eel pie (each) 4gp Glass float (+1 swimming, heavy) 90gp",
      "You can sell any treasure here at its stated value.",
    ]);
    const built = draftToBook(book, demoSystem);
    if (!built.ok) throw new Error(built.error);
    const ending = built.book.sections.find((section) => section.id === "2");
    expect(ending?.ending).toBe("won");
    expect(ending?.offers?.map((offer) => [offer.label, offer.price])).toEqual([
      ["Eel pie (each)", 4],
      ["Glass float (+1 swimming, heavy)", 90],
    ]);
    expect(ending?.sells).toBe(true);
  });
});

const example = {
  format: "gamebook-item-overrides",
  version: 1,
  sections: {
    "416": { takes: [{ label: "Reed flute", id: "reed-flute", treasure: 15, find: true }], probable: false },
    "417": { takes: [{ label: "Tide-chart", id: "tide-chart" }, { label: "Eel spear", heavy: 1, weapon: "long", advantage: true }] },
    "418": { routes: { "419": "tide-chart", "420": { not: { any: ["tide-chart", "glow-jar"] } } } },
    "421": { losses: ["ration", "glow-jar"] },
    "415": { addBuys: [{ label: "Glow-jar", price: 12 }] },
  },
};

describe("Follow-up 1: item override files", () => {
  it("reads a file and names the first bad field", () => {
    const parsed = parseItemOverrides(example);
    expect(parsed.sections["417"]?.takes?.map((row) => [row.item.id, row.required ?? false, row.advantage ?? false])).toEqual([
      ["tide-chart", true, false],
      ["eel-spear", true, true],
    ]);
    expect(parsed.sections["418"]?.routes?.["420"]).toEqual({
      op: "not",
      condition: { op: "any", conditions: [{ op: "hasItem", id: "tide-chart", label: "tide chart" }, { op: "hasItem", id: "glow-jar", label: "glow jar" }] },
    });
    expect(() => parseItemOverrides({ ...example, format: "other" })).toThrow(OverrideError);
    expect(() => parseItemOverrides({ ...example, sections: { "416": { takes: [{ label: "Flute", weapon: "sling" }] } } })).toThrow("overrides.sections.416.takes[0].weapon");
    expect(() => parseItemOverrides({ ...example, sections: { "416": { gifts: [] } } })).toThrow("overrides.sections.416.gifts: is not a known field");
    expect(() => parseItemOverrides({ ...example, sections: { "418": { routes: { "419": { any: ["one"] } } } } })).toThrow("expected two or more");
  });

  it("replaces what the reader read, section by section, and reports only what changed", async () => {
    const book = await convertBytes(readFileSync(new URL("salt-marsh-p44.pdf", dir)), "salt-marsh-p44.pdf", demoSystem);
    if (!book.ok) throw new Error(book.error);
    const report = applyItemOverrides(book.draft, parseItemOverrides({ ...example, sections: { ...example.sections, "999": { probable: true } } }));
    expect(report.missing).toEqual(["999"]);
    expect(Object.keys(report.changed).sort()).toEqual(["415", "416", "417", "418", "421"]);
    expect(report.changed["416"]).toEqual(["takes", "probable"]);
    expect(items(book.draft, "416").takes[0]?.required).toBeUndefined();
    expect(items(book.draft, "418").routes.find((route) => route.to === "419")?.when).toEqual({ op: "hasItem", id: "tide-chart", label: "tide chart" });
    expect(items(book.draft, "421").losses.map((loss) => (loss.op === "removeItem" ? loss.id : ""))).toEqual(["ration", "glow-jar"]);
    expect(items(book.draft, "415").buys.map((offer) => offer.id)).toContain("buy-glow-jar");
    const built = draftToBook(book.draft, demoSystem);
    expect(built.ok).toBe(true);
    // Applying the same file again changes nothing.
    expect(applyItemOverrides(book.draft, parseItemOverrides(example)).changed).toEqual({});
  });
});

describe("Follow-up 1: the built book's gates (Sue's checks 8a and 8b)", () => {
  it("(a) with an empty sheet, no section with item routes has every way on muted", async () => {
    expect(deadEnds(p44Book)).toEqual([]);
    const built = draftToBook(await boldDraft(), demoSystem);
    if (!built.ok) throw new Error(built.error);
    expect(deadEnds(built.book)).toEqual([]);
    // A gate copied onto the other way is caught.
    const copied: Pick<Book, "sections"> = {
      sections: [{ id: "1", title: "", body: ["x"], choices: [
        { id: "a", label: "a", to: "2", when: { op: "hasItem", id: "lantern" } },
        { id: "b", label: "b", to: "3", when: { op: "hasItem", id: "lantern" } },
      ] }],
    };
    expect(deadEnds(copied)).toEqual(["1"]);
  });

  it("(b) every item id a gate needs is given somewhere in the built book", async () => {
    expect(unsourcedGates(p44Book)).toEqual([]);
    const built = draftToBook(await boldDraft(), demoSystem);
    if (!built.ok) throw new Error(built.error);
    // The small bold draft sells no light: the check names the ids and the sections they gate.
    expect(unsourcedGates(built.book)).toEqual([
      { id: "glow-jar", gates: ["446"] },
      { id: "lantern", gates: ["446"] },
    ]);
  });
});

describe("Follow-up 1: wording and rows", () => {
  it("words the lose line, title, note and muted ways on (follow-up 2)", () => {
    expect(reasonString(loseLine("Ration", false, 1, 0))).toBe("You lose a ration: Rations 1 → 0.");
    expect(reasonString(loseLine("A gold piece", true, 10, 9))).toBe("You lose a gold piece: Gold 10 → 9.");
    expect(LOSE_TITLE).toBe("Lose one");
    expect(LOSE_NOTE).toBe("Pick one to lose.");
    expect(LOSE_FIRST).toBe("Pick what you lose first.");
  });

  it("shows the Advantage note when an Advantage item's row is taken", () => {
    const book: Book = {
      ...p44Book,
      sections: p44Book.sections.map((section) =>
        section.id === p44Book.start ? { ...section, takes: [{ id: "t9", item: { id: "eel-spear", label: "Eel spear", heavy: 1, weapon: "long" }, advantage: true }] } : section,
      ),
    };
    const session = startSession(book, demoSystem, p44Character(demoSystem));
    const taken = takeRow({ ...session, state: { ...session.state, items: [] } }, book, demoSystem, "t9");
    expect(taken.state.changed?.notes).toContain("advantageNotApplied");
  });

  it("lists a rope-dragged gift apart from the required Takes", () => {
    const book = draft(["1.", "Note the anchor (heavy) on your Equipment List; it is also heavy, unless you have a rope to drag it.", "Turn to 2.", "2.", "The end."]);
    const lines = Object.fromEntries(itemLines(book));
    expect(lines["items given by hand, dragged with a rope (listed apart)"]).toEqual(["1"]);
    expect(lines["items given, required Take"]).toEqual([]);
  });
});

describe("Follow-up 2: the either-or loss", () => {
  it("reads a bold either-or loss as the card alone, with no plain loss for the same sentence", () => {
    const passage = "The heron-keeper wants a fee for the punt. Cross off either one **ration** or one **net** from your pack.";
    const reading = readItems(passage.replace(/\*\*/g, ""), [], ["ration", "net"]);
    expect(reading.loseEither).toEqual(["ration", "net"]);
    expect(reading.losses).toEqual([]);
  });

  it("leaves the ways on open with an empty pack", () => {
    const start = startSession(p44Book, demoSystem, p44Character(demoSystem));
    const toll = p44Book.sections.find((entry) => entry.loseOne)!;
    const state = { ...start.state, sectionId: toll.id, gold: 0, items: start.state.items.filter((item) => item.id !== "ration") };
    expect(toll.loseOne!.options.every((option) => !loseOpen(state, option.effect))).toBe(true);
    expect(waysOnBlock(demoSystem, toll, state)).toBeNull();
    const fed = { ...state, gold: 1 };
    expect(waysOnBlock(demoSystem, toll, fed)).toEqual({ kind: "lose" });
  });
});

describe("Follow-up 2: a lasting change that starts with a Take (§85's shape)", () => {
  // Original Salt Marsh wording, not from any published book.
  const lines = [
    "1.",
    "The well is dark.",
    "If you want to climb down, turn to 2.",
    "2.",
    "In the black water your hand closes on a smooth stone, and you take it with you. You have found a \u0002marsh-glim\u0003 which glows a murky green; deduct one Talent while using it.",
    "Turn to 1.",
  ];

  it("puts the lasting step on the item's Take row, not on arrival", () => {
    const book = draftToBook(draft(lines), demoSystem);
    if (!book.ok) throw new Error(book.error);
    const section = book.book.sections.find((entry) => entry.id === "2")!;
    expect((section.enter?.effects ?? []).some((effect) => effect.op === "lasting")).toBe(false);
    const row = (section.takes ?? []).find((take) => take.lasting);
    expect(row?.required).toBe(true);
    expect(row?.lasting).toMatchObject({ op: "lasting", stat: "talent", by: -1, endsAt: "manual" });
  });

  it("applies the penalty once, from the Take, with the live line and the row's line", () => {
    const start = startSession(p44Book, demoSystem, p44Character(demoSystem));
    const well = p44Book.sections.find((entry) => entry.takes?.some((take) => take.lasting))!;
    const row = well.takes!.find((take) => take.lasting)!;
    const session = { ...start, state: { ...start.state, sectionId: well.id } };
    expect(session.state.lasting).toEqual([]);
    expect(waysOnBlock(demoSystem, well, session.state)).toEqual({ kind: "take" });
    const talent = effectiveStat(demoSystem, session.state, "talent");
    const after = takeRow(session, p44Book, demoSystem, row.id);
    expect(after.state.lasting.map((entry) => [entry.id, entry.by, entry.endsAt])).toEqual([[row.lasting!.id, -1, "manual"]]);
    expect(effectiveStat(demoSystem, after.state, "talent")).toBe(talent - 1);
    expect(waysOnBlock(demoSystem, well, after.state)).toBeNull();
    const event = after.state.here!.events.find((entry) => entry.kind === "take");
    expect(event).toMatchObject({ lasting: [talent, talent - 1] });
    const lasting = { statName: "Talent", by: -1, label: row.lasting!.label };
    expect(reasonString(takeLine(row.item, [0, 0], null, "take", { ...lasting, now: [talent, talent - 1] }))).toBe(
      `You take the marsh-glim. Talent −1 while you use the marsh-glim: Talent ${talent} → ${talent - 1}.`,
    );
    expect(lastingTakeText(lasting)).toBe("Talent −1 while you use the marsh-glim.");
    expect(namesItem("glim", "Glim of the reeds")).toBe(true);
    expect(namesItem("glim", "Glimmerwort")).toBe(false);
  });
});
