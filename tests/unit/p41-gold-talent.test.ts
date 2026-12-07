import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canRestore } from "../../src/engine/restore";
import { marshCharacter, p41Character } from "../../src/engine/creation";
import {
  acceptTest,
  adventureOver,
  choose,
  holdTestRoll,
  rerollTestDie,
  skipTest,
  startSession,
  takeJump,
  undo,
  visibleChoices,
  withSkips,
} from "../../src/engine/rules";
import { demoSystem, p41Book } from "../../src/format/demo";
import { amountValue, arrivalSteps, goldGate, itemId } from "../../src/format/read-gold";
import {
  draftToBook,
  isManual,
  routeDraft,
  sectionsToCheck,
  stepAmount,
  stepDoubtNotice,
  stepDoubts,
  structurePages,
  type DraftBook,
} from "../../src/format/structure-book";
import { validateBook } from "../../src/format/validate";
import type { Book, Section, Session } from "../../src/format/types";
import { migrateSave } from "../../src/storage/migrate";
import { SAVE_VERSION } from "../../src/storage/types";
import { blockedBecause, changedLine, goldReason, reasonString, stakesLine } from "../../src/ui/wording";

const fixed = (...faces: number[]) => {
  const queue = faces.map((face) => (face - 0.5) / 6);
  return () => queue.shift() ?? 0.5;
};

function marsh(book: Book = p41Book): Session {
  return startSession(book, demoSystem, p41Character(demoSystem));
}

function walk(session: Session, ...choices: string[]): Session {
  let next = session;
  for (const id of choices) next = choose(next, p41Book, demoSystem, id);
  return next;
}

function section(id: string, book: Book = p41Book): Section {
  const found = book.sections.find((entry) => entry.id === id);
  if (!found) throw new Error(`missing §${id}`);
  return found;
}

const FLOOR = 2;
const line = (session: Session) => (session.state.changed ? reasonString(changedLine(session.state.changed, FLOOR) ?? { lead: "", name: "", tail: "" }) : "");

describe("P41 gold and Talent in play (original sample: The Salt Marsh)", () => {
  it("pays on arrival, notes Gold +12, and a pass adds 3 to the same line", () => {
    const at = walk(marsh(), "reed-cutter");
    expect(at.state.gold).toBe(22);
    expect(line(at)).toBe("Gold +12.");
    const passed = holdTestRoll(at, p41Book, demoSystem, Math.random, [2, 3]);
    expect(passed.state.gold).toBe(25);
    expect(line(passed)).toBe("Gold +15.");
    // A roll is its own turn; a second Undo takes back the arrival.
    expect(line(undo(passed))).toBe("Gold +12.");
    expect(undo(undo(passed)).state).toMatchObject({ sectionId: "355", gold: 10, changed: null });
  });

  it("a Fortune re-roll that flips the result swaps the change", () => {
    const failed = holdTestRoll(walk(marsh(), "reed-cutter"), p41Book, demoSystem, Math.random, [6, 6]);
    expect(failed.state.gold).toBe(22);
    const passed = rerollTestDie(failed, p41Book, demoSystem, 0, fixed(1), 1);
    expect(passed.state.gold).toBe(25);
    expect(line(passed)).toBe("Gold +15.");
    expect(passed.state.stats.fortune).toBe(2);
    const back = rerollTestDie(passed, p41Book, demoSystem, 1, fixed(6), 6);
    expect(back.state.pending?.kind === "test" && back.state.pending.roll.success).toBe(true);
    const failedAgain = rerollTestDie(passed, p41Book, demoSystem, 0, fixed(6), 6);
    expect(failedAgain.state.gold).toBe(22);
    expect(line(failedAgain)).toBe("Gold +12.");
  });

  it("coming back pays again, and leaving clears the record", () => {
    const left = walk(marsh(), "reed-cutter", "take-pay");
    expect(left.state.changed).toBeNull();
    const again = walk(left, "back", "reed-cutter");
    expect(again.state.gold).toBe(34);
    expect(line(again)).toBe("Gold +12.");
  });

  it("goldAtLeast keeps the hire hidden from play until the pouch holds 20; the hire pays as the turn is made", () => {
    const poor = walk(marsh(), "gut-fish", "back", "punt-yard");
    expect(poor.state.gold).toBe(12);
    expect(visibleChoices(section("362"), poor.state).map((choice) => choice.id)).toEqual(["leave"]);
    expect(() => choose(poor, p41Book, demoSystem, "hire")).toThrow();
    expect(reasonString(goldReason(12, 20))).toBe("You have 12 gold and need 20.");
    expect(goldReason(12, 20)).toMatchObject({ name: "12", more: [{ name: "20" }] });
    expect(blockedBecause({ op: "goldAtLeast", value: 20 })).toBe("You need 20 gold.");
    const rich = walk(marsh(), "reed-cutter", "take-pay", "back", "punt-yard");
    expect(visibleChoices(section("362"), rich.state).map((choice) => choice.id)).toEqual(["hire", "leave"]);
    const hired = walk(rich, "hire");
    // P42: the price the turn paid is reported on the section it lands on.
    expect(hired.state).toMatchObject({ sectionId: "363", gold: 2, changed: { sectionId: "363", gold: -20 } });
  });

  it("a drain above the floor reads Talent −1; at 2 it stays at 2 and says so", () => {
    const drained = holdTestRoll(walk(marsh(), "smokehouse"), p41Book, demoSystem, Math.random, [6, 6]);
    expect(drained.state.stats.talent).toBe(8);
    expect(line(drained)).toBe("Talent −1.");
    const floored = holdTestRoll(walk(marsh(), "smokehouse-fever"), p41Book, demoSystem, Math.random, [6, 6]);
    expect(floored.state.stats.talent).toBe(2);
    // P42: the choice's −7 is reported on arrival, so the drain at the floor reads as what the text asked for.
    expect(floored.state.changed).toMatchObject({ talent: -7, talentAsked: 8 });
    expect(line(floored)).toBe("Talent −7 (the text asked for 8, Talent stops at 2).");
    expect(adventureOver(p41Book, floored.state)).toBe(false);
    expect(demoSystem.stats.find((stat) => stat.id === "talent")?.min).toBe(2);
  });

  it("§370: Gold +35, the Storm-cutlass added, and the Advantage note", () => {
    const at = walk(marsh(), "storm-boat");
    expect(at.state.gold).toBe(45);
    expect(at.state.items.map((item) => item.id)).toContain("storm-cutlass");
    expect(at.state.changed).toMatchObject({ gold: 35, items: [{ label: "Storm-cutlass", added: true }], notes: ["advantageNotApplied"] });
    expect(line(at)).toBe("Gold +35, Storm-cutlass added.");
    expect(changedLine(at.state.changed!, FLOOR)).toMatchObject({ name: "Gold +35", tail: ", ", more: [{ name: "Storm-cutlass", tail: " added." }] });
  });

  it("a charge bigger than the pouch takes what is held and says what was asked", () => {
    const short = walk(marsh(), "gut-fish", "back", "toll-bridge");
    expect(short.state.gold).toBe(0);
    expect(short.state.changed).toMatchObject({ gold: -12, short: { asked: 20, had: 12 } });
    expect(line(short)).toBe("Gold −12 (the text asked for 20, you had 12).");
    expect(adventureOver(p41Book, short.state)).toBe(false);
  });

  it("a held Never skip visit pays nothing; Skip with note pays nothing either; without the keyword the fare is paid", () => {
    expect(walk(marsh(), "ferry-stage").state).toMatchObject({ gold: 7 });
    const paid = walk(marsh(), "reed-cutter", "take-pay", "back");
    const held = walk(paid, "ferry-stage");
    expect(held.state.forced?.to).toBe("361");
    expect(held.state.gold).toBe(paid.state.gold);
    expect(held.state.changed).toBeNull();
    expect(takeJump(held, p41Book, demoSystem).state.gold).toBe(paid.state.gold);
    expect(withSkips(held, p41Book, demoSystem, "note").state.gold).toBe(paid.state.gold);
  });

  it("removing an item names it; steps after Vitality reaches 0 do not apply and the adventure ends", () => {
    const book = validateBook(
      {
        id: "errand",
        title: "Errand",
        author: "Original sample",
        rights: "Original sample text.",
        system: "gnat-demo",
        start: "1",
        sections: [
          { id: "1", title: "Start", body: ["Go."], choices: [{ id: "go", label: "Go", to: "2" }] },
          {
            id: "2",
            title: "The errand",
            body: ["A hard road."],
            enter: {
              effects: [
                { op: "adjustStat", stat: "talent", by: -2 },
                { op: "adjustStat", stat: "vitality", by: -3 },
                { op: "removeItem", id: "ration" },
                { op: "adjustGold", by: 50 },
              ],
            },
            choices: [{ id: "on", label: "On", to: "1" }],
          },
        ],
      },
      demoSystem,
    );
    const at = choose(startSession(book, demoSystem, marshCharacter(demoSystem)), book, demoSystem, "go");
    expect(at.state.stats.vitality).toBe(0);
    expect(at.state.gold).toBe(10);
    expect(at.state.items.map((item) => item.id)).toContain("ration");
    // P42: Vitality is on the line too.
    expect(line(at)).toBe("Talent −2, Vitality −3.");
    expect(adventureOver(book, at.state)).toBe(true);
    expect(visibleChoices(book.sections[1]!, at.state)).toEqual([]);
  });

  it("P35: a bargain before a fight charges the lower price on a pass and the full price on a skip", () => {
    const book = validateBook(
      {
        id: "raft",
        title: "Raft",
        author: "Original sample",
        rights: "Original sample text.",
        system: "gnat-demo",
        start: "1",
        sections: [
          {
            id: "1",
            title: "The raft",
            body: ["The raftsman wants twenty."],
            test: {
              id: "test",
              label: "Test Diplomacy",
              dice: "2d6",
              stat: "talent",
              skill: "diplomacy",
              optional: true,
              success: { effects: [{ op: "adjustGold", by: -15 }] },
              failure: { effects: [{ op: "adjustGold", by: -20 }] },
            },
            combat: { id: "pike", label: "Marsh pike", rounds: 1, dice: "2d6", stat: "talent", wound: { stat: "vitality", amount: 1, defeatAtOrBelow: 0 }, then: "2", afterTest: true },
          },
          { id: "2", title: "Downstream", body: ["On."], choices: [{ id: "back", label: "Back", to: "1" }] },
        ],
      },
      demoSystem,
    );
    const rich = (session: Session): Session => ({ ...session, state: { ...session.state, gold: 30 } });
    const start = rich(startSession(book, demoSystem, p41Character(demoSystem)));
    const held = holdTestRoll(start, book, demoSystem, Math.random, [2, 2]);
    expect(held.state.gold).toBe(30);
    const taken = acceptTest(held, book, demoSystem);
    expect(taken.state.gold).toBe(15);
    expect(line(taken)).toBe("Gold −15.");
    const skipped = skipTest(start, book, demoSystem);
    expect(skipped.state.gold).toBe(10);
    expect(line(skipped)).toBe("Gold −20.");
  });

  it("validates goldAtLeast from 1 to 9999 and an addItem advantage flag", () => {
    const base = JSON.parse(JSON.stringify(p41Book)) as { sections: { id: string; choices?: { when?: unknown }[]; enter?: { effects?: Record<string, unknown>[] } }[] };
    const yard = base.sections.find((entry) => entry.id === "362")!;
    yard.choices![0]!.when = { op: "goldAtLeast", value: 0 };
    expect(() => validateBook(base, demoSystem)).toThrow();
    yard.choices![0]!.when = { op: "goldAtLeast", value: 10000 };
    expect(() => validateBook(base, demoSystem)).toThrow();
    yard.choices![0]!.when = { op: "goldAtLeast", value: 20 };
    const share = base.sections.find((entry) => entry.id === "370")!;
    share.enter!.effects![1]!.advantage = false;
    expect(() => validateBook(base, demoSystem)).toThrow();
  });
});

describe("P41 wording", () => {
  it("names the stakes before and after the roll, and keeps today's lines for a test with no stated effect", () => {
    const gold = [{ op: "adjustGold" as const, by: 3 }];
    const drain = [{ op: "adjustStat" as const, stat: "talent", by: -1 }];
    const floor = { held: false, value: 2 };
    expect(stakesLine(gold, [], null, floor)).toBe("Pass: you gain 3 gold. Fail: nothing changes. Then choose below.");
    expect(stakesLine([], drain, null, floor)).toBe("Pass: nothing changes. Fail: you lose 1 Talent. Then choose below.");
    expect(stakesLine(gold, [], { success: true }, floor)).toBe("The test passed. You gain 3 gold. Choose below.");
    expect(stakesLine([], drain, { success: false }, floor)).toBe("The test failed. You lose 1 Talent. Choose below.");
    expect(stakesLine(gold, [], { success: false }, floor)).toBe("The test failed. Nothing changes. Choose below.");
    expect(stakesLine([], drain, { success: false }, { held: true, value: 2 })).toBe("The test failed. Talent stays at 2, the lowest it can go. Choose below.");
    expect(stakesLine([], [], null, floor)).toBe("");
    expect(stakesLine([{ op: "adjustStat", stat: "vitality", by: -1 }], [], null, floor)).toBe("");
  });

  it("joins several changes with commas, sums gold and omits the line when nothing changed", () => {
    const changed = { sectionId: "1", gold: 50, talent: -2, vitality: 0, items: [{ label: "Rations", added: false }], notes: [] as "advantageNotApplied"[] };
    expect(reasonString(changedLine(changed, 2)!)).toBe("Gold +50, Talent −2, Rations removed.");
    expect(changedLine({ sectionId: "1", gold: 0, talent: 0, vitality: 0, items: [], notes: [] }, 2)).toBeNull();
  });
});

describe("P41 saves", () => {
  it("migrates a version 10 save: every state gains changed: null, and Talent below 2 is raised to 2", () => {
    const at = walk(marsh(), "reed-cutter");
    const older = structuredClone(at) as unknown as { state: Record<string, unknown> & { stats: Record<string, number> }; undo: Record<string, unknown>[] };
    delete older.state.changed;
    older.state.stats.talent = 1;
    for (const entry of older.undo) delete entry.changed;
    const saved = migrateSave({ version: 10, savedAt: "2026-12-07T00:00:00.000Z", session: older, bookmarks: [] }, demoSystem, p41Book);
    expect(saved?.version).toBe(SAVE_VERSION);
    expect(saved?.session.state.changed).toBeNull();
    expect(saved?.session.state.stats.talent).toBe(2);
    expect(saved?.session.undo.every((entry) => entry.changed === null)).toBe(true);
    expect(canRestore(saved?.session, p41Book, demoSystem)).toBe(true);
  });

  it("restores a save with a Changed here record, and rejects one for another section", () => {
    const at = walk(marsh(), "storm-boat");
    expect(canRestore(at, p41Book, demoSystem)).toBe(true);
    const wrong = structuredClone(at);
    wrong.state.changed = { ...wrong.state.changed!, sectionId: "360" };
    expect(canRestore(wrong, p41Book, demoSystem)).toBe(false);
  });
});

/** Original sample wording for the converter, shaped like a gamebook's rule sentences. */
function draftOf(...lines: string[]): DraftBook {
  return structurePages([{ ref: "Page 1", text: lines.join("\n") }], { title: "Sample", author: "Original sample", source: "pdf" }, demoSystem);
}

function draftSection(draft: DraftBook, number: string) {
  const found = draft.sections.find((entry) => entry.number === number);
  if (!found) throw new Error(`missing §${number}`);
  return found;
}

describe("P41 converter reads", () => {
  it("reads whole numbers as digits or words up to two hundred", () => {
    expect(amountValue("12")).toBe(12);
    expect(amountValue("twelve")).toBe(12);
    expect(amountValue("thirty-five")).toBe(35);
    expect(amountValue("fifty")).toBe(50);
    expect(amountValue("two hundred")).toBe(200);
    expect(amountValue("one hundred and twenty")).toBe(120);
    expect(Number.isNaN(amountValue("several"))).toBe(true);
    expect(itemId("Rations")).toBe("ration");
    expect(itemId("Storm-cutlass")).toBe("storm-cutlass");
    expect(stepAmount("− 2")).toBe(-2);
    expect(stepAmount("+50")).toBe(50);
    expect(stepAmount("lots")).toBeUndefined();
  });

  it("reads arrival steps in printed order and leaves bets, stakes and conditions alone", () => {
    const steps = (text: string) => arrivalSteps([text], new Set());
    expect(steps("The eel-man hands you a purse of coins worth seven gold pieces (add this to your Coin Purse).").map((step) => step.by)).toEqual([7]);
    expect(steps("Stake up to 6gp on the eel race (deduct 6gp from your Coin Pouch).")).toEqual([]);
    expect(steps("If you have no lamp, you lose one Talent.")).toEqual([]);
    expect(steps("You squint in the glare (deduct one Talent).")).toEqual([{ kind: "talent", by: -1, label: "" }]);
    expect(steps("The smoke stings: reduce your Talent by 1 while you stay in the hut.")).toEqual([]);
    expect(steps("Cross the reed whistle off your Equipment List.")).toEqual([]);
    expect(steps("Add the reed whistle to your Equipment List and six gold pieces to your Coin Pouch.").map((step) => step.kind)).toEqual(["addItem", "gold"]);
    expect(steps("Deduct 8 gold pieces from your Coin Pouch; the eel-man takes them all when you hold fewer than 8 gold pieces.")).toEqual([{ kind: "gold", by: -8, label: "" }]);
    expect(steps("Deduct 8 gold pieces from your Coin Pouch, or 9 gold pieces after dark.")[0]?.unsure).toBe("Two gold amounts in this sentence disagree.");
    expect(arrivalSteps(["The bridge-keeper will not take less than eleven gold pieces.", "Remove the coins from your Coin Pouch."], new Set()).map((step) => step.by)).toEqual([-11]);
  });

  it("keeps an item crossed off beside a payment, and Talent lost on a stated test result", () => {
    // A trade: the item handed over is crossed off before the coins arrive, in printed order.
    expect(
      arrivalSteps(["The eel-man takes the heron charm. Cross the heron charm off your Equipment List. He gives you six gold pieces (add this to your Coin Pouch)."], new Set()).map(
        (step) => [step.kind, step.kind === "gold" ? step.by : step.label],
      ),
    ).toEqual([
      ["removeItem", "Heron charm"],
      ["gold", 6],
    ]);
    // A test whose results each name the Talent lost: both stay here and are reported.
    const draft = draftOf(
      "1.",
      "The jetty planks are rotten. Test your Talent. If you succeed, you hop clear but jar your knee; deduct one Talent. If you fail, you go through into the mud; lose one Talent and one Vitality. Either way, you climb onto the bank.",
      "If you want to follow the bank, turn to 2.",
      "If you want to wade the channel, turn to 3.",
      "2.",
      "Damp spores drift from the reeds. Test your Talent. If you succeed, they do you no harm, but if you fail they catch in your throat; Take a Wound and deduct one Talent. Either way the path forks here.",
      "If you want to go north, turn to 3.",
      "If you want to go back, turn to 1.",
      "3.",
      "The end of the jetty.",
    );
    expect(routeDraft(draft, demoSystem).talentChanges).toEqual(["1: pass − 1, fail − 1", "2: fail − 1"]);
  });

  it("reads gold checks on options and leaves 'not enough gold' alone", () => {
    expect(goldGate("If you want to feed the gulls (you must have at least fifteen gold pieces), turn to 4.")).toEqual({ amount: 15, charge: false });
    expect(goldGate("If you want the eel-boat and you have nine gold pieces, turn to 4.")).toEqual({ amount: 9, charge: false });
    expect(goldGate("If you want the heron charm, pay one hundred and twenty gold pieces and turn to 4.")).toEqual({ amount: 120, charge: true });
    expect(goldGate("If you have the reeds and enough gold pieces, turn to 4.")).toEqual({ amount: null, charge: false });
    expect(goldGate("If you have the reeds but not enough gold, turn to 5.")).toBeNull();
    expect(goldGate("If you want to go north, turn to 6.")).toBeNull();
  });

  it("ties 'enough gold' to the destination's charge, and flags it when it cannot", () => {
    const draft = draftOf(
      "1.",
      "A ferry waits.",
      "If you have enough gold pieces, turn to 2.",
      "Otherwise, turn to 3.",
      "2.",
      "The ferryman takes nine gold pieces (deduct these from your Coin Pouch).",
      "Turn to 3.",
      "3.",
      "The far bank.",
      "If you have enough gold pieces, turn to 1.",
      "Otherwise, turn to 2.",
    );
    expect(draftSection(draft, "1").choices[0]?.gold).toBe("9");
    expect(draftSection(draft, "3").choices[0]?.gold).toBe("");
    expect(stepDoubts(draftSection(draft, "3")).choices[0]).toEqual(["The app can't tell how much gold this option needs."]);
    expect(sectionsToCheck(draft, demoSystem)).toEqual(["3"]);
    expect(routeDraft(draft, demoSystem).goldGates).toEqual(["1: 9 → §2", "3: ? → §1"]);
  });

  it("the original §372 draft: steps in printed order, a CHECK only on armour, cleared by marking it checked", () => {
    const text = readFileSync(new URL("../fixtures/convert/salt-marsh-p41.txt", import.meta.url), "utf8");
    // Padded as the fixture build pads it: every other number up to §373 is a one-line stub.
    const present = new Set([...text.matchAll(/^\f?(\d+)\.$/gm)].map((match) => Number(match[1])));
    const stubs: string[] = [];
    for (let number = 1; number <= 373; number += 1) if (!present.has(number)) stubs.push(`${number}.\nMist lies on the reeds.\nTurn to 360.`);
    const pages = [stubs.filter((stub) => Number(stub.split(".")[0]) < 360).join("\n"), ...text.split("\f"), stubs.filter((stub) => Number(stub.split(".")[0]) > 360).join("\n")];
    const draft = structurePages(pages.map((page, index) => ({ ref: `Page ${index + 1}`, text: page })), { title: "Draft", author: "Original sample", source: "pdf" }, demoSystem);
    const errand = draftSection(draft, "372");
    expect(errand.flags).toEqual([]);
    expect(isManual(errand)).toBe(false);
    expect(errand.flags).toEqual([]);
    expect(errand.enterSteps.map((step) => [step.kind, step.amount || step.label])).toEqual([
      ["talent", "− 2"],
      ["vitality", "− 2"],
      ["removeItem", "Rations"],
      ["armour", "Damaged, needs repair"],
      ["gold", "+ 50"],
    ]);
    expect(errand.enterSteps[4]?.ifSurvive).toBe(true);
    expect(stepDoubts(errand).steps).toEqual([[], [], [], ["The app can't apply armour damage yet. Check this step or mark it checked."], []]);
    expect(stepDoubtNotice(1)).toBe("1 section needs a check because the app can't apply armour damage yet. Correct it, or mark it as checked to keep the wiring.");
    expect(errand.passage).toContain("Reduce your Talent and Vitality by two.");
    // The other sections are wired with no flag.
    expect(sectionsToCheck(draft, demoSystem)).toEqual(["372"]);
    expect(draftSection(draft, "362").choices[0]).toMatchObject({ gold: "20", effects: [{ op: "adjustGold", by: -20 }] });
    expect(draftSection(draft, "366").failEffects).toEqual([{ op: "adjustStat", stat: "talent", by: -1 }]);
    expect(draftSection(draft, "370").enterSteps.map((step) => step.kind)).toEqual(["gold", "addItem", "gold"]);
    expect(draftSection(draft, "370").enterSteps[1]?.advantage).toBe(true);
    // The offered haggle keeps its way on as a choice, with the keyword on it.
    expect(draftSection(draft, "360")).toMatchObject({ passTo: "", failTo: "", passEffects: [{ op: "adjustGold", by: 3 }], failEffects: [] });
    expect(draftSection(draft, "360").choices[0]?.effects).toEqual([{ op: "gainKeyword", id: "well-paid", label: "Well-paid" }]);
    // Marked as checked, the book builds: the armour step is not applied, the rest are, in order.
    errand.checked = true;
    expect(sectionsToCheck(draft, demoSystem)).toEqual([]);
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    const get = (id: string) => built.book.sections.find((entry) => entry.id === id);
    expect(get("372")?.enter?.effects).toEqual([
      { op: "adjustStat", stat: "talent", by: -2 },
      { op: "adjustStat", stat: "vitality", by: -2 },
      { op: "removeItem", id: "ration" },
      { op: "adjustGold", by: 50 },
    ]);
    expect(get("362")?.choices?.[0]).toMatchObject({ when: { op: "goldAtLeast", value: 20 }, effects: [{ op: "adjustGold", by: -20 }] });
    expect(get("370")?.enter?.effects?.[1]).toEqual({ op: "addItem", id: "storm-cutlass", label: "Storm-cutlass", advantage: true });
    expect(get("360")?.test).toMatchObject({ success: { effects: [{ op: "adjustGold", by: 3 }] } });
    expect(get("360")?.test?.failure).toBeUndefined();
    // Emptying the armour step corrects the section instead.
    errand.checked = false;
    errand.enterSteps[3]!.label = "";
    expect(sectionsToCheck(draft, demoSystem)).toEqual([]);
  });
});
