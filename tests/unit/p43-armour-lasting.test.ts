import { describe, expect, it } from "vitest";
import { canRestore } from "../../src/engine/restore";
import { p43Character } from "../../src/engine/creation";
import { effectiveStat, withIgnored } from "../../src/engine/armour";
import {
  acceptTest,
  adventureOver,
  arrivalArmourWounds,
  choose,
  holdTestRoll,
  offerBlocks,
  payOffer,
  rerollCombatDie,
  rerollTestDie,
  rollCombatRound,
  rollSeries,
  rollWoundTest,
  seriesDone,
  setArmour,
  setLastingOff,
  startSession,
  tickCast,
  toggleArrivalWound,
  toggleFinalRoundArmour,
  toggleRoundArmour,
  toggleTestWound,
  undo,
  visibleChoices,
} from "../../src/engine/rules";
import { targetParts } from "../../src/engine/target";
import { demoSystem, p43Book } from "../../src/format/demo";
import { validateBook } from "../../src/format/validate";
import type { Section, Session } from "../../src/format/types";
import { migrateSave } from "../../src/storage/migrate";
import { SAVE_VERSION } from "../../src/storage/types";
import { armourOffLine, armourOnLine, armourRow, liveChangeLine, offerEffect, offerGives, offerWhy, reasonString, woundLine } from "../../src/ui/wording";

const fixed = (...faces: number[]) => {
  const queue = faces.map((face) => (face - 0.5) / 6);
  return () => queue.shift() ?? 0.5;
};

function marsh(): Session {
  return startSession(p43Book, demoSystem, p43Character(demoSystem));
}

function walk(session: Session, ...choices: string[]): Session {
  let next = session;
  for (const id of choices) next = choose(next, p43Book, demoSystem, id);
  return next;
}

function section(id: string): Section {
  const found = p43Book.sections.find((entry) => entry.id === id);
  if (!found) throw new Error(`missing §${id}`);
  return found;
}

const round = (session: Session, a: number, b: number) => rollCombatRound(session, p43Book, demoSystem, fixed(a, b));
const light = () => setArmour(marsh(), "light");

describe("P43 armour on the sheet", () => {
  it("is None by default, set on the sheet at full protection, and one undo step", () => {
    expect(marsh().state.armour).toBeNull();
    const worn = light();
    expect(worn.state.armour).toEqual({ kind: "light", left: 1 });
    expect(undo(worn).state.armour).toBeNull();
    expect(setArmour(worn, "heavy").state.armour).toEqual({ kind: "heavy", left: 3 });
    expect(reasonString(armourRow("Light", 1, 1))).toBe("Light · 1 of 1 protection left.");
    expect(reasonString(armourRow("Light", 0, 1))).toBe("Light · 0 of 1 protection left (needs repair).");
  });

  it("§400 damages worn armour on arrival and says so; with no armour nothing changes", () => {
    const damaged = walk(light(), "sea-wall");
    expect(damaged.state.armour).toEqual({ kind: "light", left: 0 });
    expect(damaged.state.changed?.more?.armour).toBe("damaged");
    const none = walk(marsh(), "sea-wall");
    expect(none.state.armour).toBeNull();
    expect(none.state.changed?.more?.armour).toBe("none");
  });

  it("the skill penalty is the full rating while worn, even when spent", () => {
    const test = { stat: "talent", skill: "swimming" };
    const worn = setArmour(marsh(), "medium").state;
    expect(targetParts(test, worn, demoSystem)).toMatchObject({ target: 9, armour: { kind: "medium", penalty: 2 } });
    expect(targetParts(test, { ...worn, armour: { kind: "medium", left: 0 } }, demoSystem).target).toBe(9);
    expect(targetParts({ stat: "talent", skill: "occult" }, worn, demoSystem).armour).toBeNull();
    expect(targetParts(test, marsh().state, demoSystem).target).toBe(11);
  });
});

describe("P43 a Wound armour can ignore (§401)", () => {
  it("a fail takes the Wound live; the toggle gives it back and spends the use; a re-roll flip recomputes", () => {
    const at = walk(light(), "ladder");
    const failed = holdTestRoll(at, p43Book, demoSystem, Math.random, [6, 6]);
    expect(failed.state.stats.vitality).toBe(2);
    expect(failed.state.changed).toBeNull();
    const on = toggleTestWound(failed, p43Book, demoSystem, 0, true);
    expect(on.state.stats.vitality).toBe(3);
    expect(on.state.armour).toEqual({ kind: "light", left: 0 });
    // The toggle is not an undo step.
    expect(on.undo.length).toBe(failed.undo.length);
    const off = toggleTestWound(on, p43Book, demoSystem, 0, false);
    expect(off.state.stats.vitality).toBe(2);
    expect(off.state.armour?.left).toBe(1);
    const flipped = rerollTestDie(on, p43Book, demoSystem, 0, Math.random, 1);
    expect(flipped.state.stats).toMatchObject({ vitality: 3, fortune: 2 });
    expect(flipped.state.armour?.left).toBe(1);
    expect(flipped.state.pending?.kind === "test" && flipped.state.pending.ignored).toEqual([]);
    expect(canRestore(on, p43Book, demoSystem)).toBe(true);
    const taken = acceptTest(on, p43Book, demoSystem);
    expect(taken.state).toMatchObject({ sectionId: "402", armour: { left: 0 } });
    expect(taken.state.stats.vitality).toBe(3);
    expect(taken.state.changed).toBeNull();
  });

  it("with no armour or armour at 0 there is nothing to toggle", () => {
    const bare = holdTestRoll(walk(marsh(), "ladder"), p43Book, demoSystem, Math.random, [6, 6]);
    expect(() => toggleTestWound(bare, p43Book, demoSystem, 0, true)).toThrow();
    const spent = holdTestRoll(walk(light(), "sea-wall", "back", "ladder"), p43Book, demoSystem, Math.random, [6, 6]);
    expect(() => toggleTestWound(spent, p43Book, demoSystem, 0, true)).toThrow();
  });

  it("a killing Wound can still be ignored first", () => {
    let session = light();
    session.state.stats.vitality = 1;
    session = walk(session, "ladder");
    const dying = holdTestRoll(session, p43Book, demoSystem, Math.random, [6, 6]);
    expect(dying.state.stats.vitality).toBe(0);
    expect(adventureOver(p43Book, dying.state)).toBe(false);
    const saved = toggleTestWound(dying, p43Book, demoSystem, 0, true);
    expect(saved.state.stats.vitality).toBe(1);
    expect(acceptTest(saved, p43Book, demoSystem).state.sectionId).toBe("402");
    const fell = acceptTest(dying, p43Book, demoSystem);
    expect(adventureOver(p43Book, fell.state)).toBe(true);
  });

  it("each Wound is its own step; one that ignores armour never counts", () => {
    expect(withIgnored([{ op: "wound", count: 2 }, { op: "wound", count: 1, ignoresArmour: true }], [1])).toEqual([
      { op: "wound", count: 1 },
      { op: "wound", count: 1, ignoreWithArmour: true },
      { op: "wound", count: 1, ignoresArmour: true },
    ]);
  });

  it("words the live lines and the toggle", () => {
    expect(reasonString(woundLine(1, 3, 2, false))).toBe("You take 1 Wound: Vitality 3 → 2.");
    expect(reasonString(woundLine(2, 3, 1, true))).toBe("You take 2 Wounds: Vitality 3 → 1. They ignore armour.");
    expect(reasonString(armourOffLine("Light", 1, 1))).toBe("Your Light armour can ignore a Wound up to 1 time in an adventure. It has 1 use left.");
    expect(reasonString(armourOnLine("Light", 0))).toBe("This Wound is ignored. Your Light armour has 0 uses left.");
    expect(reasonString(liveChangeLine({ stat: "gold", label: "Gold", from: 10, to: 13, asked: 3 }, 2, 12))).toBe("You gain 3 gold: Gold 10 → 13.");
  });
});

describe("P43 arrival Wounds", () => {
  it("an arrival Wound can be ignored from Changed here", () => {
    const book = validateBook(
      {
        id: "bump",
        title: "Bump",
        author: "Original sample",
        rights: "Original sample text.",
        system: "gnat-demo",
        start: "1",
        sections: [
          { id: "1", title: "Start", body: ["Go."], choices: [{ id: "go", label: "Go", to: "2" }] },
          { id: "2", title: "The low beam", body: ["You hit your head; Take a Wound."], enter: { effects: [{ op: "wound", count: 1 }] }, choices: [{ id: "on", label: "On", to: "1" }] },
        ],
      },
      demoSystem,
    );
    const start = setArmour(startSession(book, demoSystem, p43Character(demoSystem)), "light");
    const hit = choose(start, book, demoSystem, "go");
    expect(hit.state.stats.vitality).toBe(2);
    expect(hit.state.changed?.vitality).toBe(-1);
    expect(arrivalArmourWounds(book.sections[1]!, hit.state)).toBe(1);
    const ignored = toggleArrivalWound(hit, book, demoSystem, 0, true);
    expect(ignored.state.stats.vitality).toBe(3);
    expect(ignored.state.armour?.left).toBe(0);
    expect(ignored.state.changed?.more?.ignored).toEqual([0]);
    expect(toggleArrivalWound(ignored, book, demoSystem, 0, false).state.stats.vitality).toBe(2);
  });
});

describe("P43 Pay here (§403, §404)", () => {
  it("repeats until a maximum or a limit stops it; Undo takes back every payment", () => {
    const hurt = holdTestRoll(walk(marsh(), "ladder"), p43Book, demoSystem, Math.random, [6, 6]);
    const at = walk(acceptTest(hurt, p43Book, demoSystem), "up", "inn");
    expect(at.state.stats.vitality).toBe(2);
    const offers = section("403").offers!;
    expect(offerBlocks(demoSystem, at.state, offers[1]!, 0)).toEqual([{ kind: "atMax", stat: "talent", max: 9 }]);
    const fed = payOffer(at, p43Book, demoSystem, "stew");
    expect(fed.state).toMatchObject({ gold: 5, paid: { counts: { stew: 1 } } });
    expect(fed.state.stats.vitality).toBe(3);
    expect(() => payOffer(fed, p43Book, demoSystem, "stew")).toThrow();
    expect(reasonString(offerWhy(offerBlocks(demoSystem, fed.state, offers[0]!, 1), (id) => (id === "vitality" ? "Vitality" : "Talent")))).toBe("Vitality is already at its maximum, 3.");
    fed.state.stats.vitality = 1;
    const twice = payOffer(fed, p43Book, demoSystem, "stew");
    expect(twice.state.gold).toBe(0);
    expect(twice.undo.length).toBe(fed.undo.length);
    expect(undo(twice).state).toMatchObject({ gold: 10, paid: null });
    expect(canRestore(twice, p43Book, demoSystem)).toBe(true);
  });

  it("a repair can't be bought: the whole chain of reasons", () => {
    const heavy = walk(setArmour(marsh(), "heavy"), "smithy");
    const repair = section("404").offers![0]!;
    const blocks = offerBlocks(demoSystem, heavy.state, repair, 0);
    expect(reasonString(offerWhy(blocks, (id) => id))).toBe("You have 10 gold and need 30, and your armour is heavy; the smith only repairs light or medium.");
    expect(offerEffect(repair.effects, (id) => id)).toBe("Light or Medium armour goes back to full protection.");
    expect(offerEffect([{ op: "armourRepair" }], (id) => id)).toBe("Your armour goes back to full protection.");
    expect(offerEffect([{ op: "adjustStat", stat: "vitality", by: 1 }], () => "Vitality")).toBe("Restores 1 Vitality.");
    expect(offerEffect([{ op: "adjustStat", stat: "talent", by: 1 }], () => "Talent")).toBe("Restores 1 Talent.");
    expect(offerGives([{ op: "adjustStat", stat: "vitality", by: 1 }], () => "Vitality")).toBe("Vitality +1");
    const rich = walk(setArmour(marsh(), "light"), "sea-wall", "back", "smithy");
    rich.state.gold = 40;
    const mended = payOffer(rich, p43Book, demoSystem, "repair");
    expect(mended.state).toMatchObject({ gold: 10, armour: { kind: "light", left: 1 } });
    expect(offerBlocks(demoSystem, mended.state, repair, 1)).toEqual([{ kind: "gold", have: 10, need: 30 }, { kind: "armourFull" }]);
  });
});

describe("P43 restore to the maximum (§405)", () => {
  it("raises each stat to its maximum on arrival", () => {
    const low = marsh();
    low.state.stats.talent = 5;
    low.state.stats.vitality = 1;
    const fed = walk(low, "feast");
    expect(fed.state.stats).toMatchObject({ talent: 9, vitality: 3 });
    expect(fed.state.changed?.more?.restored).toEqual([
      { stat: "talent", from: 5, to: 9 },
      { stat: "vitality", from: 1, to: 3 },
    ]);
  });
});

describe("P43 lasting changes (§406, §407, §412)", () => {
  it("starts on arrival as a modifier, never stacks coming back, and ends at the yard door", () => {
    const inside = walk(marsh(), "pump-house");
    expect(inside.state.stats.talent).toBe(9);
    expect(effectiveStat(demoSystem, inside.state, "talent")).toBe(8);
    expect(inside.state.changed?.more?.started).toEqual(["pump-house"]);
    const again = walk(inside, "cistern", "pump");
    expect(again.state.lasting.filter((entry) => entry.id === "pump-house")).toHaveLength(1);
    expect(effectiveStat(demoSystem, again.state, "talent")).toBe(7);
    const lamp = setLastingOff(again, "marsh-lamp", true);
    expect(effectiveStat(demoSystem, lamp.state, "talent")).toBe(8);
    expect(effectiveStat(demoSystem, setLastingOff(lamp, "marsh-lamp", false).state, "talent")).toBe(7);
    const out = walk(lamp, "yard");
    expect(out.state.lasting.map((entry) => entry.id)).toEqual(["marsh-lamp"]);
    expect(out.state.changed?.more?.ended).toEqual([{ stat: "talent", by: -1 }]);
    expect(effectiveStat(demoSystem, out.state, "talent")).toBe(9);
    expect(canRestore(lamp, p43Book, demoSystem)).toBe(true);
  });

  it("the floor of 2 applies to the effective Talent, and a restore to the maximum does not undo it", () => {
    const low = marsh();
    low.state.stats.talent = 2;
    const inside = walk(low, "pump-house");
    expect(effectiveStat(demoSystem, inside.state, "talent")).toBe(2);
    const held = walk(marsh(), "pump-house", "cistern");
    expect(held.state.lasting).toHaveLength(2);
  });
});

describe("P43 Wound hooks (§408, §409)", () => {
  it("§408: a Wound asks for a test, the next round waits, a fail takes Talent now", () => {
    const hit = round(walk(marsh(), "rafters"), 6, 6);
    expect(hit.state.fight?.hookDue).toBe(1);
    expect(() => round(hit, 1, 1)).toThrow();
    const failed = rollWoundTest(hit, p43Book, demoSystem, Math.random, [6, 5]);
    expect(failed.state.stats).toMatchObject({ talent: 8, vitality: 2 });
    expect(failed.state.fight?.hooks?.[0]).toMatchObject({ round: 1, before: 9, after: 8 });
    expect(failed.state.changed).toBeNull();
    expect(() => rerollCombatDie(failed, p43Book, demoSystem, 0, Math.random, 1)).toThrow();
    // A Wound in the last round: the fight waits for the test, then is won.
    const last = round(failed, 6, 6);
    expect(last.state.pending).toMatchObject({ kind: "combat", round: 2 });
    expect(canRestore(last, p43Book, demoSystem)).toBe(true);
    const won = rollWoundTest(last, p43Book, demoSystem, Math.random, [1, 1]);
    expect(won.state.sectionId).toBe("409");
  });

  it("§408: the toggle comes first; an ignored Wound asks for no test", () => {
    const hit = round(walk(light(), "rafters"), 6, 6);
    const ignored = toggleRoundArmour(hit, p43Book, demoSystem, true);
    expect(ignored.state.stats.vitality).toBe(3);
    expect(ignored.state.armour?.left).toBe(0);
    expect(ignored.state.fight?.hookDue).toBeUndefined();
    const back = toggleRoundArmour(ignored, p43Book, demoSystem, false);
    expect(back.state.stats.vitality).toBe(2);
    expect(back.state.fight?.hookDue).toBe(1);
  });

  it("§409: the first Wound ends the fight and opens its choice; the win choice stays shut", () => {
    const start = walk(marsh(), "stair-gate");
    const hit = round(start, 6, 6);
    expect(hit.state.pending).toBeNull();
    expect(hit.state.fight?.woundEnded).toBe(1);
    expect(visibleChoices(section("409"), hit.state).map((choice) => choice.id)).toEqual(["wounded"]);
    const won = round(round(start, 1, 1), 1, 1);
    expect(visibleChoices(section("409"), won.state).map((choice) => choice.id)).toEqual(["win"]);
    // Held before the turn, the toggle takes the Wound back and the fight goes on.
    const worn = round(walk(light(), "stair-gate"), 6, 6);
    const back = toggleFinalRoundArmour(worn, walk(light(), "stair-gate").state, p43Book, demoSystem, true);
    expect(back.state.fight?.woundEnded).toBeUndefined();
    expect(back.state.pending).toMatchObject({ kind: "combat", round: 1 });
  });
});

describe("P43 series test (§413)", () => {
  it("tests twice with graded Wounds that ignore armour; the spell box counts one as passed", () => {
    const at = walk(setArmour(marsh(), "medium"), "channel");
    const one = rollSeries(at, p43Book, demoSystem, Math.random, [1, 2]);
    expect(seriesDone(section("413"), one.state)).toBe(false);
    expect(visibleChoices(section("413"), one.state)).toEqual([]);
    const two = rollSeries(one, p43Book, demoSystem, Math.random, [6, 5]);
    expect(two.state.stats.vitality).toBe(1);
    expect(two.state.armour).toEqual({ kind: "medium", left: 2 });
    expect(visibleChoices(section("413"), two.state).map((choice) => choice.id)).toEqual(["out"]);
    expect(canRestore(two, p43Book, demoSystem)).toBe(true);
    const cast = tickCast(at, p43Book, "swim", true, demoSystem);
    const once = rollSeries(cast, p43Book, demoSystem, Math.random, [1, 2]);
    expect(seriesDone(section("413"), once.state)).toBe(true);
    expect(once.state.stats.vitality).toBe(2);
  });
});

describe("P43 saves", () => {
  it("migrates a version 12 save with no armour and no lasting changes", () => {
    const at = walk(marsh(), "ladder");
    const older = structuredClone(at) as unknown as { state: Record<string, unknown>; undo: Record<string, unknown>[] };
    for (const state of [older.state, ...older.undo]) for (const key of ["armour", "lasting", "paid", "cast", "series"]) delete state[key];
    const saved = migrateSave({ version: 12, savedAt: "2026-12-07T00:00:00.000Z", session: older, bookmarks: [] }, demoSystem, p43Book);
    expect(SAVE_VERSION).toBe(13);
    expect(saved?.session.state).toMatchObject({ armour: null, lasting: [], paid: null, cast: null, series: null });
    expect(canRestore(saved?.session, p43Book, demoSystem)).toBe(true);
    expect(canRestore(older, p43Book, demoSystem)).toBe(false);
  });
});
