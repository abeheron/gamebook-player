import { describe, expect, it } from "vitest";
import { canRestore } from "../../src/engine/restore";
import { p42Character } from "../../src/engine/creation";
import {
  acceptTest,
  adjustSheet,
  adventureOver,
  choose,
  combatRoundStart,
  holdTestRoll,
  rerollCombatDie,
  rollCombatRound,
  startSession,
  undo,
  visibleChoices,
} from "../../src/engine/rules";
import { applyTracked } from "../../src/engine/state";
import { demoSystem, p42Book } from "../../src/format/demo";
import { validateBook } from "../../src/format/validate";
import { arrivalSteps, byHandStep } from "../../src/format/read-gold";
import { draftToBook, routeDraft, sectionsToCheck, structurePages, type DraftBook } from "../../src/format/structure-book";
import type { Book, Session } from "../../src/format/types";
import { migrateSave } from "../../src/storage/migrate";
import { SAVE_VERSION } from "../../src/storage/types";
import {
  byHandLine,
  changedLine,
  firstWoundLine,
  firstWoundStakes,
  liveChangeLine,
  moveOnStakesLine,
  reasonString,
  stakesLine,
} from "../../src/ui/wording";

const fixed = (...faces: number[]) => {
  const queue = faces.map((face) => (face - 0.5) / 6);
  return () => queue.shift() ?? 0.5;
};

function marsh(): Session {
  return startSession(p42Book, demoSystem, p42Character(demoSystem));
}

function walk(session: Session, ...choices: string[]): Session {
  let next = session;
  for (const id of choices) next = choose(next, p42Book, demoSystem, id);
  return next;
}

const FLOOR = 2;
const line = (session: Session, max = 9) =>
  session.state.changed ? reasonString(changedLine(session.state.changed, FLOOR, max, 3) ?? { lead: "", name: "", tail: "" }) : "";
/** One fight round with fixed faces: 1+1 holds, 6+6 is a Wound. */
const round = (session: Session, a: number, b: number) => rollCombatRound(session, p42Book, demoSystem, fixed(a, b));

describe("P42 Talent on arrival (original sample: The Salt Marsh)", () => {
  it("§380 takes 2 Talent and 1 Vitality in printed order", () => {
    const at = walk(marsh(), "thorn-hedge");
    expect(at.state.stats).toMatchObject({ talent: 7, vitality: 2 });
    expect(line(at)).toBe("Talent −2, Vitality −1.");
  });

  it("at Talent 3 the floor cuts the loss short and says what the text asked for", () => {
    const pools = walk(marsh(), "fever-pools");
    expect(line(pools)).toBe("Talent −6.");
    const at = walk(pools, "to-hedge");
    expect(at.state.stats).toMatchObject({ talent: 2, vitality: 2 });
    expect(at.state.changed).toMatchObject({ talent: -1, talentAsked: 2, vitality: -1 });
    expect(line(at)).toBe("Talent −1 (the text asked for 2, Talent stops at 2), Vitality −1.");
  });

  it("coming back takes it again; at the floor Talent stays at 2 and says so", () => {
    const again = walk(marsh(), "fever-pools", "to-hedge", "lane", "back", "thorn-hedge");
    expect(again.state.stats).toMatchObject({ talent: 2, vitality: 1 });
    expect(line(again)).toBe("Talent stays at 2, the lowest it can go, Vitality −1.");
  });

  it("Undo takes back the whole arrival, including a restore", () => {
    const loft = walk(marsh(), "bramble-slope", "ladder");
    expect(loft.state.stats).toMatchObject({ talent: 9, vitality: 3 });
    expect(line(loft)).toBe("Talent stays at 9, its maximum, Vitality +1.");
    const back = undo(loft);
    expect(back.state.sectionId).toBe("394");
    expect(back.state.stats.vitality).toBe(2);
    expect(line(back)).toBe("Vitality −1.");
  });

  it("a restore below the maximum reads Talent +1; one at both maxima names both, Talent first", () => {
    const low = walk(marsh(), "thorn-hedge", "lane", "back", "reed-loft");
    expect(low.state.stats).toMatchObject({ talent: 8, vitality: 3 });
    expect(line(low)).toBe("Talent +1, Vitality +1.");
    const full = walk(marsh(), "reed-loft");
    expect(line(full)).toBe("Talent stays at 9, its maximum, Vitality stays at 3, its maximum.");
  });

  it("a restore stops at a lowered maximum and names it", () => {
    const traded = startSession(p42Book, demoSystem, { ...p42Character(demoSystem), stats: { ...p42Character(demoSystem).stats, talent: 8 }, maxima: { talent: 8 } });
    const loft = walk(traded, "reed-loft");
    expect(loft.state.stats.talent).toBe(8);
    expect(line(loft, 8)).toBe("Talent stays at 8, its maximum, Vitality stays at 3, its maximum.");
  });
});

describe("P42 a test whose result moves on", () => {
  const causeway = () => walk(marsh(), "causeway");

  it("names the stakes before the roll; P43: a fail takes Talent live on §382, and §383 does not repeat it", () => {
    const fail = causeway().state;
    const test = p42Book.sections.find((entry) => entry.id === "382")!.test!;
    const pass = test.success?.effects ?? [];
    const lose = test.failure?.effects ?? [];
    expect(moveOnStakesLine(pass, lose, null, { at: false, value: FLOOR })).toBe("Pass: nothing changes. Fail: you lose 1 Talent. Then take the turn below.");
    // P43: after the roll, the card says what the result did, live.
    expect(reasonString(liveChangeLine({ stat: "talent", label: "Talent", from: 9, to: 8, asked: -1 }, FLOOR, 12))).toBe("You lose 1 Talent: Talent 9 → 8.");
    expect(reasonString(liveChangeLine({ stat: "talent", label: "Talent", from: 2, to: 2, asked: -1 }, FLOOR, 12))).toBe("Talent stays at 2, the lowest it can go.");
    expect(reasonString(liveChangeLine({ stat: "talent", label: "Talent", from: 3, to: 2, asked: -2 }, FLOOR, 12))).toBe("You lose 1 Talent: Talent 3 → 2 (the text asked for 2, Talent stops at 2).");
    // A test with no stated effect keeps the earlier lines.
    expect(moveOnStakesLine([], [], null, { at: false, value: FLOOR })).toBe("");
    expect(fail.stats.talent).toBe(9);
    const held = holdTestRoll(causeway(), p42Book, demoSystem, Math.random, [6, 6]);
    // P43: held, the result is final, so the Talent is taken now; Changed here stays for arrivals.
    expect(held.state.stats.talent).toBe(8);
    expect(held.state.changed).toBeNull();
    const taken = acceptTest(held, p42Book, demoSystem);
    expect(taken.state.sectionId).toBe("383");
    expect(taken.state.stats.talent).toBe(8);
    expect(line(taken)).toBe("");
    // Undo takes back the turn, then the roll and its Talent.
    const back = undo(taken);
    expect(back.state.sectionId).toBe("382");
    expect(back.state.stats.talent).toBe(8);
    expect(undo(back).state.stats.talent).toBe(9);
  });

  it("a pass reaches §383 with no Changed here line", () => {
    const taken = acceptTest(holdTestRoll(causeway(), p42Book, demoSystem, Math.random, [1, 2]), p42Book, demoSystem);
    expect(taken.state.sectionId).toBe("383");
    expect(taken.state.changed).toBeNull();
  });

  it("at the floor a failed test changes nothing, and §383 does not repeat it (P43)", () => {
    const low = walk(marsh(), "fever-pools", "to-hedge", "hedge-east", "back", "causeway");
    expect(low.state.stats.talent).toBe(2);
    const taken = acceptTest(holdTestRoll(low, p42Book, demoSystem, Math.random, [6, 6]), p42Book, demoSystem);
    expect(taken.state.stats.talent).toBe(2);
    expect(line(taken)).toBe("");
  });

  it("a stay-here result keeps P41's lines", () => {
    const drain = [{ op: "adjustStat" as const, stat: "talent", by: -1 }];
    expect(stakesLine([], drain, null, { held: false, value: FLOOR })).toBe("Pass: nothing changes. Fail: you lose 1 Talent. Then choose below.");
  });
});

describe("P42 a fight whose first Wound also takes Talent", () => {
  const viper = () => walk(marsh(), "viper-root");
  const fired = (session: Session) => session.state.fight?.firstWound;

  it("before any Wound the card names the stakes", () => {
    expect(firstWoundStakes(-1)).toBe("The first Wound in this fight also takes 1 Talent.");
    expect(viper().state.fight).toBeNull();
  });

  it("the first Wound takes Vitality, then Talent, live on the card (P43: no Changed here); a later Wound takes nothing more", () => {
    const hit = round(viper(), 6, 6);
    expect(hit.state.stats).toMatchObject({ talent: 8, vitality: 2 });
    expect(fired(hit)).toMatchObject({ round: 1, talent: -1, before: null });
    expect(line(hit)).toBe("");
    expect(reasonString(firstWoundLine(-1, FLOOR))).toBe("Poisoned by the first Wound: Talent −1.");
    expect(canRestore(hit, p42Book, demoSystem)).toBe(true);
    const lost = round(hit, 6, 6);
    // The second round ends the fight at Vitality 1, a win: on to §386. Only the first Wound took Talent.
    expect(lost.state.sectionId).toBe("386");
    expect(lost.state.stats).toMatchObject({ talent: 8, vitality: 1 });
    expect(lost.state.changed).toBeNull();
  });

  it("Undo of the poison round takes back the round, the Wound, the Talent, the lines and firstWound", () => {
    const hit = round(viper(), 6, 6);
    const back = undo(hit);
    expect(back.state.stats).toMatchObject({ talent: 9, vitality: 3 });
    expect(back.state.changed).toBeNull();
    expect(back.state.fight).toBeNull();
    expect(back.state.pending).toBeNull();
  });

  it("Fortune: a miss re-rolled into a hit takes the poison back; a hit re-rolled into a miss fires it", () => {
    const hit = round(viper(), 6, 6);
    const start = combatRoundStart(hit, p42Book, demoSystem);
    expect(start.stats).toMatchObject({ talent: 9, vitality: 3 });
    expect(start.fight?.firstWound).toBeUndefined();
    expect(start.changed).toBeNull();
    const saved = rerollCombatDie(hit, p42Book, demoSystem, 0, Math.random, 1);
    expect(saved.state.stats).toMatchObject({ talent: 9, vitality: 3, fortune: 2 });
    expect(saved.state.fight?.firstWound).toBeUndefined();
    expect(saved.state.changed).toBeNull();
    const held = round(viper(), 1, 1);
    expect(held.state.fight).toBeNull();
    // 6 + 1 = 7 is still a hold at Talent 9; a second re-roll makes it a Wound, the first, so it fires.
    const flipped = rerollCombatDie(held, p42Book, demoSystem, 0, Math.random, 6);
    expect(flipped.state.stats.vitality).toBe(3);
    const wounded = rerollCombatDie(flipped, p42Book, demoSystem, 1, Math.random, 6);
    expect(wounded.state.stats).toMatchObject({ talent: 8, vitality: 2, fortune: 1 });
    expect(wounded.state.fight?.firstWound?.talent).toBe(-1);
  });

  it("a killing Wound takes no Talent", () => {
    const worn = walk(marsh(), "thorn-hedge", "lane", "back", "thorn-hedge", "lane", "back", "viper-root");
    expect(worn.state.stats).toMatchObject({ talent: 5, vitality: 1 });
    const dead = round(worn, 6, 6);
    expect(dead.state.stats).toMatchObject({ talent: 5, vitality: 0 });
    expect(dead.state.fight).toBeNull();
    expect(dead.state.changed).toBeNull();
    expect(adventureOver(p42Book, dead.state)).toBe(true);
  });

  it("at the floor the first Wound keeps Talent at 2 and says so", () => {
    const low = walk(marsh(), "fever-pools", "to-hedge", "hedge-east", "back", "viper-root");
    const hit = round(low, 6, 6);
    expect(hit.state.stats).toMatchObject({ talent: 2, vitality: 1 });
    expect(fired(hit)?.talent).toBe(0);
    expect(line(hit)).toBe("");
    expect(reasonString(firstWoundLine(0, FLOOR))).toBe("Poisoned by the first Wound: Talent stays at 2, the lowest it can go.");
  });

  it("a first Wound in the round that wins the fight is not repeated on the next section (P43)", () => {
    const won = round(round(viper(), 1, 1), 6, 6);
    expect(won.state.sectionId).toBe("386");
    expect(won.state.stats).toMatchObject({ talent: 8, vitality: 2 });
    expect(line(won)).toBe("");
  });

  it("coming back starts a new fight, and its first Wound fires again", () => {
    const first = round(round(viper(), 6, 6), 1, 1);
    expect(first.state.sectionId).toBe("386");
    const again = round(walk(first, "back", "viper-root"), 6, 6);
    expect(again.state.stats).toMatchObject({ talent: 7, vitality: 1 });
    expect(fired(again)?.round).toBe(1);
  });
});

describe("P42 Not applied yet", () => {
  it("builds both lines from kind and amount", () => {
    expect(byHandLine({ kind: "lasting", by: -1 }, "Talent")).toBe(
      "Not applied yet: the text takes 1 Talent until something in the passage ends it. Take it now with Adjust your sheet, and put it back when it ends.",
    );
    expect(byHandLine({ kind: "case", by: -1 }, "Talent")).toBe(
      "Not applied yet: the text takes 1 Talent in one case the app can't check. Use Adjust your sheet if it applies to you.",
    );
  });

  it("§387 applies nothing on arrival and allows Adjust your sheet, which one Undo takes back", () => {
    const cellar = walk(marsh(), "low-cellar");
    expect(cellar.state.stats.talent).toBe(9);
    expect(cellar.state.changed).toBeNull();
    expect(visibleChoices(p42Book.sections.find((entry) => entry.id === "387")!, cellar.state).map((choice) => choice.id)).toEqual(["stair", "bins"]);
    const taken = adjustSheet(cellar, p42Book, demoSystem, "talent", -1);
    expect(taken.state.stats.talent).toBe(8);
    expect(taken.state.edits).toMatchObject({ sectionId: "387", from: { talent: 9 } });
    expect(canRestore(taken, p42Book, demoSystem)).toBe(true);
    expect(undo(taken).state.stats.talent).toBe(9);
    // Any other wired section still refuses a hand change.
    expect(() => adjustSheet(walk(marsh(), "thorn-hedge"), p42Book, demoSystem, "talent", -1)).toThrow();
  });

  it("validation: Not applied yet is never on a Manual section; the hook takes only Talent", () => {
    const base = structuredClone(p42Book) as unknown as { sections: Record<string, unknown>[] } & Book;
    const manual = structuredClone(base);
    const cellar = manual.sections.find((entry) => entry.id === "387")!;
    cellar.manual = true;
    expect(() => validateBook(manual, demoSystem)).toThrow(/Not applied yet/);
    const gold = structuredClone(base);
    const fight = gold.sections.find((entry) => entry.id === "385")! as { combat: { onFirstWound: unknown } };
    fight.combat.onFirstWound = { effects: [{ op: "adjustGold", by: -1 }] };
    expect(() => validateBook(gold, demoSystem)).toThrow(/Talent loss/);
    const zero = structuredClone(base);
    (zero.sections.find((entry) => entry.id === "387")! as { byHand: { by: number } }).byHand.by = 0;
    expect(() => validateBook(zero, demoSystem)).toThrow(/expected a change/);
  });
});

describe("P42 Changed here", () => {
  it("joins a choice's steps with the arrival steps; the order is Gold, Talent, Vitality, items", () => {
    const state = applyTracked(marsh().state, demoSystem, [
      { op: "addItem", id: "rope", label: "Rope" },
      { op: "adjustStat", stat: "vitality", by: -1 },
      { op: "adjustStat", stat: "talent", by: 1 },
      { op: "adjustGold", by: 3 },
    ]);
    expect(reasonString(changedLine(state.changed!, FLOOR, 9)!)).toBe("Gold +3, Talent stays at 9, its maximum, Vitality −1, Rope added.");
    const priced = walk(marsh(), "thorn-hedge");
    expect(priced.state.changed?.sectionId).toBe("380");
  });

  it("§395: a restore the maximum stops says what the text gave, or that the stat stays at its maximum", () => {
    const full = walk(marsh(), "herb-garden");
    expect(full.state.stats).toMatchObject({ talent: 9, vitality: 3 });
    expect(reasonString(changedLine(full.state.changed!, FLOOR, 9, 3)!)).toBe("Talent stays at 9, its maximum, Vitality stays at 3, its maximum.");
    const hurt = walk(marsh(), "thorn-hedge", "hedge-east", "back", "herb-garden");
    expect(hurt.state.stats).toMatchObject({ talent: 9, vitality: 3 });
    const said = changedLine(hurt.state.changed!, FLOOR, 9, 3)!;
    expect(reasonString(said)).toBe("Talent +2, Vitality +1 (the text gave 2, Vitality stops at 3).");
    expect([said.name, ...(said.more ?? []).map((part) => part.name)]).toEqual(["Talent +2", "Vitality +1"]);
    expect(canRestore(hurt, p42Book, demoSystem)).toBe(true);
  });

  it("a Talent restore the maximum cut short says what the text gave, counting earlier rises on the visit", () => {
    const start = marsh().state;
    start.stats.talent = 8;
    const once = applyTracked(start, demoSystem, [{ op: "adjustStat", stat: "talent", by: 2 }]);
    expect(reasonString(changedLine(once.changed!, FLOOR, 9, 3)!)).toBe("Talent +1 (the text gave 2, Talent stops at 9).");
    start.stats.talent = 7;
    const twice = applyTracked(start, demoSystem, [
      { op: "adjustGold", by: 2 },
      { op: "adjustStat", stat: "talent", by: 1 },
      { op: "adjustStat", stat: "talent", by: 2 },
      { op: "addItem", id: "rope", label: "Rope" },
    ]);
    expect(reasonString(changedLine(twice.changed!, FLOOR, 9, 3)!)).toBe("Gold +2, Talent +2 (the text gave 3, Talent stops at 9), Rope added.");
  });

  it("a restore that moves nothing after one that moved still says what the text gave", () => {
    const start = marsh().state;
    start.stats.vitality = 2;
    const state = applyTracked(start, demoSystem, [
      { op: "adjustStat", stat: "vitality", by: 1 },
      { op: "adjustStat", stat: "vitality", by: 1 },
    ]);
    expect(reasonString(changedLine(state.changed!, FLOOR, 9, 3)!)).toBe("Vitality +1 (the text gave 2, Vitality stops at 3).");
  });

  it("a save with a bad restore record is not restored", () => {
    const at = walk(marsh(), "thorn-hedge", "hedge-east", "back", "herb-garden");
    const bad = structuredClone(at);
    (bad.state.changed as unknown as Record<string, unknown>).vitalityGiven = 0;
    expect(canRestore(bad, p42Book, demoSystem)).toBe(false);
    const odd = structuredClone(at);
    (odd.state.changed as unknown as Record<string, unknown>).vitalityCeiling = false;
    expect(canRestore(odd, p42Book, demoSystem)).toBe(false);
  });
});

describe("P42 saves", () => {
  it("migrates a version 11 save: a Changed here record gains Vitality 0; a version 12 save gains P43's fields", () => {
    const at = walk(marsh(), "fever-pools");
    const older = structuredClone(at) as unknown as { state: { changed: Record<string, unknown> }; undo: unknown[] };
    delete older.state.changed.vitality;
    const saved = migrateSave({ version: 11, savedAt: "2026-12-07T00:00:00.000Z", session: older, bookmarks: [] }, demoSystem, p42Book);
    expect(SAVE_VERSION).toBe(18);
    expect(saved?.version).toBe(SAVE_VERSION);
    expect(saved?.session.state.changed).toMatchObject({ talent: -6, vitality: 0 });
    expect(canRestore(saved?.session, p42Book, demoSystem)).toBe(true);
    const current = migrateSave({ version: 12, savedAt: "2026-12-07T00:00:00.000Z", session: at, bookmarks: [] }, demoSystem, p42Book);
    expect(current?.session).toEqual(at);
  });

  it("rejects a marked first Wound on a fight without the hook, or with a bad round", () => {
    const hit = round(walk(marsh(), "viper-root"), 6, 6);
    const bad = structuredClone(hit);
    bad.state.fight!.firstWound!.round = 5;
    expect(canRestore(bad, p42Book, demoSystem)).toBe(false);
    const plain = structuredClone(p42Book);
    delete plain.sections.find((entry) => entry.id === "385")!.combat!.onFirstWound;
    expect(canRestore(hit, plain, demoSystem)).toBe(false);
  });
});

/** Original sample wording for the converter, shaped like a gamebook's rule sentences. */
function draftOf(...lines: string[]): DraftBook {
  return structurePages([{ ref: "Page 1", text: lines.join("\n") }], { title: "Sample", author: "Original sample", source: "pdf" }, demoSystem);
}

describe("P42 converter reads", () => {
  const steps = (text: string) => arrivalSteps([text], new Set()).map((step) => [step.kind, step.by]);
  const byHand = (text: string) => byHandStep([text], new Set());

  it("reads Talent losses on arrival in printed order", () => {
    expect(steps("The marsh-damp gets into your bones. Lose one Talent.")).toEqual([["talent", -1]]);
    expect(steps("You are soaked through by the time you reach the hut (lose one Talent).")).toEqual([["talent", -1]]);
    expect(steps("The gulls mob you, and you must lose one Talent before you drive them off.")).toEqual([["talent", -1]]);
    expect(steps("You land hard in the ditch; deduct two Talent and two Vitality.")).toEqual([["talent", -2], ["vitality", -2]]);
    expect(steps("Lose one Talent and one Vitality.")).toEqual([["talent", -1], ["vitality", -1]]);
    expect(steps("A spike springs from the lid. You must Take a Wound, and also lose one Talent.")).toEqual([["vitality", -1], ["talent", -1]]);
    // The rest of the sentence is still read once.
    expect(steps("Deduct one Talent.")).toEqual([["talent", -1]]);
  });

  it("reads plain restores and leaves paid rests, rations and items alone", () => {
    expect(steps("You sleep well in the cutters' hut; restore one Talent and one Vitality.")).toEqual([["talent", 1], ["vitality", 1]]);
    expect(steps("In the morning (restore one Talent if necessary) you set off.")).toEqual([["talent", 1]]);
    expect(steps("For ten gold pieces the healer will restore two Talent and one Vitality.")).toEqual([]);
    expect(steps("Eat a ration now (if you have any) and feel better: restore one Talent.")).toEqual([]);
    expect(steps("The salve restores one Talent when used.")).toEqual([]);
    expect(steps("Restore your Talent to its maximum.")).toEqual([]);
    expect(steps("If you take a bed for the night, restore one Talent.")).toEqual([]);
  });

  it("reads a plain Vitality restore, in digits or words, and leaves paid, ration, die, item and full heals alone", () => {
    expect(steps("The broth is hot and salty. Restore one Vitality.")).toEqual([["vitality", 1]]);
    expect(steps("The ferryman's wife binds your scrapes if you took any hurt; restore two Vitality.")).toEqual([["vitality", 2]]);
    expect(steps("You doze in the punt (restore 3 Vitality if necessary) until the tide turns.")).toEqual([["vitality", 3]]);
    expect(steps("You rest by the fire; restore one Talent. At dawn the cutters share their bread. Restore one Vitality.")).toEqual([["talent", 1], ["vitality", 1]]);
    expect(steps("For five gold pieces the cook serves you stew; restore one Vitality.")).toEqual([]);
    expect(steps("Eat a ration now (if you have any), then restore one Vitality.")).toEqual([]);
    expect(steps("On a roll of 5-6, the berries are sweet; restore one Vitality.")).toEqual([]);
    expect(steps("The willow salve restores one Vitality when used.")).toEqual([]);
    expect(steps("Restore your Vitality to its maximum.")).toEqual([]);
    expect(steps("If you drink from the flask, restore one Vitality.")).toEqual([]);
  });

  it("reports a plain Vitality restore on its own line and builds it as an arrival step", () => {
    const draft = draftOf(
      "1.",
      "The ferryman's wife binds your scrapes if you took any hurt; restore two Vitality. Her willow salve restores one Vitality when used.",
      "Turn to 2.",
      "2.",
      "You sleep well in the cutters' hut; restore one Talent and one Vitality.",
      "Turn to 1.",
    );
    const routing = routeDraft(draft, demoSystem);
    expect(routing.plainVitalityRestores).toEqual(["1"]);
    expect(routing.plainRestores).toEqual(["2"]);
    expect(sectionsToCheck(draft, demoSystem)).toEqual([]);
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    expect(built.book.sections.find((entry) => entry.id === "1")?.enter?.effects).toEqual([{ op: "adjustStat", stat: "vitality", by: 2 }]);
  });

  it("a loss that lasts or holds in one case is Not applied yet, never a step", () => {
    const lasting = "The fog is so thick that you reduce your Talent by one until it lifts.";
    expect(steps(lasting)).toEqual([]);
    expect(byHand(lasting)).toEqual({ kind: "lasting", by: -1 });
    expect(byHand("The lamp is dim; deduct one Talent while you carry it lit.")).toEqual({ kind: "lasting", by: -1 });
    const die = "On a roll of 1-2, the eel bites you; deduct one Talent.";
    expect(steps(die)).toEqual([]);
    expect(byHand(die)).toEqual({ kind: "case", by: -1 });
    const rations = "The cook wants a ration for the pot (if you hold no rations, you lose one Talent).";
    expect(steps(rations)).toEqual([]);
    expect(byHand(rations)).toEqual({ kind: "case", by: -1 });
    // "deduct three from your Talent" is not one of the idioms: quiet, no step and no flag.
    expect(steps("Deduct three from your Talent.")).toEqual([]);
    expect(byHand("Deduct three from your Talent.")).toBeNull();
    expect(byHand("The marsh-damp gets into your bones. Lose one Talent.")).toBeNull();
  });

  it("wires a poison fight, a move-on result, a lasting loss (P43) and a Not applied yet section, with no CHECK", () => {
    const draft = draftOf(
      "1.",
      "A marsh-viper rises from the reeds.",
      "Marsh-viper",
      "Fight two rounds",
      "If you Take a Wound, then the venom is in you and you lose one Talent as well.",
      "If you win, turn to 2.",
      "2.",
      "The causeway is slick. Test your Talent. If you succeed, the planks hold, but if you fail, you slip and lose one Talent. Turn to 3.",
      "3.",
      "The cellar is cramped, and you must lose one Talent until you leave by the stair.",
      "If you want to climb the stair, turn to 4.",
      "4.",
      "You come out into the air, and the wind is cold. Lose one Talent.",
      "If you want to go on, turn to 5.",
      "5.",
      "The fog is thick, and you must lose one Talent until you leave the marsh.",
      "Turn to 1.",
    );
    const routing = routeDraft(draft, demoSystem);
    expect(routing.poisonFights).toEqual(["1"]);
    expect(routing.moveOnTalentResults).toEqual(["2"]);
    // P43: "until you leave by the stair" ends at the choice that climbs the stair. With no choice that
    // leaves the marsh, §5 stays Not applied yet.
    expect(routing.lastingUntil).toEqual(["3"]);
    expect(routing.notAppliedYet).toEqual(["5: lasting"]);
    expect(routing.arrivalTalentLosses).toEqual(["4"]);
    expect(routing.manual).toEqual([]);
    expect(sectionsToCheck(draft, demoSystem)).toEqual([]);
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    const sections = new Map(built.book.sections.map((entry) => [entry.id, entry]));
    expect(sections.get("1")?.combat?.onFirstWound).toEqual({ effects: [{ op: "adjustStat", stat: "talent", by: -1 }] });
    expect(sections.get("2")?.test?.failure).toEqual({ to: "3", effects: [{ op: "adjustStat", stat: "talent", by: -1 }] });
    expect(sections.get("3")?.byHand).toBeUndefined();
    expect(sections.get("3")?.enter?.effects).toEqual([
      { op: "lasting", id: "lasting-3", stat: "talent", by: -1, endsAt: ["4"], label: "until you leave by the stair" },
    ]);
    expect(sections.get("5")?.byHand).toEqual({ kind: "lasting", stat: "talent", by: -1 });
    expect(sections.get("4")?.enter?.effects).toEqual([{ op: "adjustStat", stat: "talent", by: -1 }]);
  });
});
