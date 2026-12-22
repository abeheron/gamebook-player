import { describe, expect, it } from "vitest";
import { p43Character } from "../../src/engine/creation";
import { edgeNow } from "../../src/engine/fight-edge";
import { countOf } from "../../src/engine/items";
import { canRestore } from "../../src/engine/restore";
import {
  choicesOpen,
  choose,
  combatRoundStart,
  holdTestRoll,
  obstacleCleared,
  offerBlocks,
  payOffer,
  retryRepeatableTest,
  rollCombatRound,
  rollSeries,
  rollTest,
  seriesRollsNeeded,
  startSession,
  undo,
  visibleChoices,
} from "../../src/engine/rules";
import {
  ALREADY_TRIED,
  NO_MAGIC,
  castSpell,
  castWhy,
  featherRingCharges,
  featherRingOpen,
  hasSpell,
  invulnerableRound,
  isNoMagicCombat,
  isSpellItem,
  keepBlocked,
  pendingCast,
  rerollCastDie,
  resolveFailedCast,
  selectCastDie,
  spellKindOf,
  spellSucceededHere,
  spellTriedHere,
  useFeatherRing,
} from "../../src/engine/spells";
import { conditionHolds } from "../../src/engine/state";
import { takeRow } from "../../src/engine/items";
import { demoSystem, p43Book, p44Book, p49Book } from "../../src/format/demo";
import { readItems } from "../../src/format/read-items";
import { draftToBook, isManual, structurePages, type DraftBook } from "../../src/format/structure-book";
import type { Section, Session } from "../../src/format/types";
import { validateBook } from "../../src/format/validate";
import { migrateSave } from "../../src/storage/migrate";
import { SAVE_VERSION } from "../../src/storage/types";
import { blockedBecause } from "../../src/ui/wording";

// P49: spells, the Feather ring and casting against 10. Original Salt Marsh text only (§490 to §500).

const never = () => {
  throw new Error("The test names every face.");
};

/** The next d6 faces the engine rolls, in order. */
function dice(...faces: number[]): () => number {
  const queue = faces.map((face) => (face - 0.5) / 6);
  return () => queue.shift() ?? 0.5;
}

function hero(): Session {
  return startSession(p49Book, demoSystem, p43Character(demoSystem));
}

function walk(session: Session, ...choices: string[]): Session {
  let next = session;
  for (const id of choices) next = choose(next, p49Book, demoSystem, id);
  return next;
}

function section(id: string): Section {
  return p49Book.sections.find((entry) => entry.id === id)!;
}

/** Every spell and the charged ring, taken from §491 and §492, plus Invulnerability bought at §493. */
function armed(): Session {
  let session = walk(hero(), "chapel");
  session = takeRow(takeRow(session, p49Book, demoSystem, "heal"), p49Book, demoSystem, "ring");
  session = walk(session, "back", "chest");
  session = takeRow(takeRow(session, p49Book, demoSystem, "flight"), p49Book, demoSystem, "fireball");
  session = walk(session, "back", "stall");
  session = payOffer(session, p49Book, demoSystem, "invulnerability");
  return walk(session, "back");
}

function setVitality(session: Session, vitality: number): Session {
  return { ...session, state: { ...session.state, stats: { ...session.state.stats, vitality } } };
}

function open(session: Session, id: string): string[] {
  return visibleChoices(section(id), session.state, demoSystem).map((choice) => choice.id);
}

describe("P49 spells on the sheet", () => {
  it("takes spells as non-heavy items and the Feather ring with one charge", () => {
    const session = armed();
    for (const kind of ["heal", "flight", "fireball", "invulnerability"] as const) expect(hasSpell(session.state, kind)).toBe(true);
    expect(hasSpell(session.state, "dispel")).toBe(false);
    expect(session.state.items.filter(isSpellItem).every((item) => item.heavy === undefined)).toBe(true);
    expect(featherRingCharges(session.state)).toBe(1);
    expect(spellKindOf("swim-spell")).toBe("swim");
    expect(spellKindOf("feather-ring")).toBeNull();
    expect(session.state.gold).toBe(5);
  });

  it("sells a buy-once spell only once, even on a later visit", () => {
    let session = armed();
    const offer = section("493").offers![0]!;
    expect(session.state.boughtOnce).toEqual(["493:invulnerability"]);
    session = walk(session, "stall");
    expect(offerBlocks(demoSystem, session.state, offer, 0)).toEqual([{ kind: "bought" }]);
    expect(() => payOffer(session, p49Book, demoSystem, "invulnerability")).toThrow();
  });

  it("casts Heal from the sheet: not at full Vitality, +1 Vitality when it works", () => {
    let session = armed();
    expect(castWhy(p49Book, demoSystem, session.state, "heal", "sheet-heal")).toBe("Vitality is already full.");
    expect(() => castSpell(session, p49Book, demoSystem, "heal", "sheet-heal", never, [2, 3])).toThrow("Vitality is already full.");
    session = castSpell(setVitality(session, 2), p49Book, demoSystem, "heal", "sheet-heal", never, [2, 3]);
    expect(session.state.stats.vitality).toBe(3);
    expect(hasSpell(session.state, "heal")).toBe(false);
  });
});

describe("P49 casting against 10", () => {
  it("passes on 10 or less and on a double 1, fails on 11, 12 and a double 6", () => {
    const at = walk(armed(), "tower");
    const outcome = (faces: number[]) => castSpell(at, p49Book, demoSystem, "flight", "section", never, faces).state.spellCast?.active?.outcome;
    expect(outcome([4, 6])).toBe("cast");
    expect(outcome([1, 1])).toBe("cast");
    expect(outcome([5, 6])).toBe("pending");
    expect(outcome([6, 6])).toBe("pending");
  });

  it("§494's shape: a cast opens the way up, uses the spell up, and Undo turn gives both back", () => {
    let session = walk(armed(), "tower");
    expect(open(session, "494")).toEqual(["down"]);
    expect(blockedBecause(section("494").choices![0]!.when!)).toBe("Pass the test or cast a Flight spell first.");
    session = castSpell(session, p49Book, demoSystem, "flight", "section", never, [4, 5]);
    expect(spellSucceededHere(session.state, "flight")).toBe(true);
    expect(hasSpell(session.state, "flight")).toBe(false);
    expect(open(session, "494")).toEqual(["up", "down"]);
    session = undo(session);
    expect(hasSpell(session.state, "flight")).toBe(true);
    expect(open(session, "494")).toEqual(["down"]);
  });

  it("a failed cast holds the choices and the roll, until Fortune turns it or Destroy / Keep settles it", () => {
    const failed = castSpell(walk(armed(), "tower"), p49Book, demoSystem, "flight", "section", never, [5, 6]);
    expect(pendingCast(failed.state)?.roll.total).toBe(11);
    expect(choicesOpen(section("494"), failed.state)).toBe(false);
    expect(() => rollTest(failed, p49Book, demoSystem, never, [2, 2])).toThrow("Finish the spell cast above first.");
    expect(() => castSpell(failed, p49Book, demoSystem, "flight", "section", never, [2, 2])).toThrow("Finish the spell cast above first.");

    // Fortune: re-roll the 6 into a 2, and the spell is cast (5 + 2 = 7).
    const picked = selectCastDie(failed, 1);
    expect(picked.undo.length).toBe(failed.undo.length);
    const turned = rerollCastDie(picked, p49Book, demoSystem, never, 2);
    expect(turned.state.stats.fortune).toBe(2);
    expect(turned.state.spellCast?.active?.roll.faces).toEqual([5, 2]);
    expect(open(turned, "494")).toEqual(["up", "down"]);
    expect(hasSpell(turned.state, "flight")).toBe(false);
    // Undo turn gives the Fortune back and the cast waits again.
    expect(undo(turned).state.stats.fortune).toBe(3);
    expect(pendingCast(undo(turned).state)?.roll.faces).toEqual([5, 6]);

    // Destroy: the spell goes, nothing else changes.
    const destroyed = resolveFailedCast(failed, p49Book, demoSystem, "destroy");
    expect(hasSpell(destroyed.state, "flight")).toBe(false);
    expect(destroyed.state.stats.vitality).toBe(3);
    expect(destroyed.state.spellCast?.active?.outcome).toBe("destroyed");
    expect(open(destroyed, "494")).toEqual(["down"]);

    // Keep: 1 Wound ignoring armour, the spell stays, and this visit's cast is locked.
    const armoured = { ...failed, state: { ...failed.state, armour: { kind: "light" as const, left: 1 } } };
    const kept = resolveFailedCast(armoured, p49Book, demoSystem, "keep");
    expect(kept.state.stats.vitality).toBe(2);
    expect(kept.state.armour).toEqual({ kind: "light", left: 1 });
    expect(hasSpell(kept.state, "flight")).toBe(true);
    expect(spellTriedHere(kept.state, "flight")).toBe(true);
    expect(castWhy(p49Book, demoSystem, kept.state, "flight", "section")).toBe(ALREADY_TRIED);
    expect(() => castSpell(kept, p49Book, demoSystem, "flight", "section", never, [2, 2])).toThrow(ALREADY_TRIED);
    expect(choicesOpen(section("494"), kept.state)).toBe(true);
    // The Feather ring has no test, so it still works after a kept cast.
    expect(featherRingOpen(p49Book, demoSystem, kept.state, "section")).toBe(true);
    // The climb is still there, and a new visit may cast again.
    expect(holdTestRoll(kept, p49Book, demoSystem, never, [3, 4]).state.pending).toMatchObject({ kind: "test" });
    const again = walk(kept, "down", "tower");
    expect(spellTriedHere(again.state, "flight")).toBe(false);
    expect(castWhy(p49Book, demoSystem, again.state, "flight", "section")).toBeNull();
    // Undo turn gives the Wound back and the cast waits again.
    expect(undo(kept).state.stats.vitality).toBe(3);
    expect(pendingCast(undo(kept).state)).not.toBeNull();
  });

  it("refuses Keep at 1 Vitality; Destroy still works", () => {
    const failed = castSpell(setVitality(walk(armed(), "tower"), 1), p49Book, demoSystem, "flight", "section", never, [5, 6]);
    expect(keepBlocked(failed.state)).toBe(true);
    expect(resolveFailedCast(failed, p49Book, demoSystem, "keep")).toBe(failed);
    const destroyed = resolveFailedCast(failed, p49Book, demoSystem, "destroy");
    expect(hasSpell(destroyed.state, "flight")).toBe(false);
    expect(destroyed.state.stats.vitality).toBe(1);
  });

  it("names the missing spell", () => {
    const bare = walk(hero(), "tower");
    expect(castWhy(p49Book, demoSystem, bare.state, "flight", "section")).toBe("You don't have a Flight spell.");
    expect(() => castSpell(bare, p49Book, demoSystem, "flight", "section", never, [2, 2])).toThrow("You don't have a Flight spell.");
  });
});

describe("P49 climbing or Flight", () => {
  it("§494's shape: a passed climb opens the way up; after a failed climb Flight can still be cast", () => {
    const at = walk(armed(), "tower");
    expect(open(rollTest(at, p49Book, demoSystem, never, [3, 4]), "494")).toEqual(["up", "down"]);
    const slipped = rollTest(at, p49Book, demoSystem, never, [6, 6]);
    expect(open(slipped, "494")).toEqual(["down"]);
    // One climb only on §494.
    expect(retryRepeatableTest(slipped, p49Book)).toBe(slipped);
    const flown = castSpell(slipped, p49Book, demoSystem, "flight", "section", never, [3, 3]);
    expect(open(flown, "494")).toEqual(["up", "down"]);
  });

  it("§496's shape: a failed climb costs 1 Talent and may be tried again, as one undo step", () => {
    let session = walk(armed(), "wall");
    session = rollTest(session, p49Book, demoSystem, never, [6, 6]);
    expect(session.state.stats.talent).toBe(8);
    const again = retryRepeatableTest(session, p49Book);
    expect(again.state.pending).toBeNull();
    expect(again.state.rolls.at(-1)?.faces).toEqual([6, 6]);
    expect(again.undo.length).toBe(session.undo.length + 1);
    const up = rollTest(again, p49Book, demoSystem, never, [2, 3]);
    expect(open(up, "496")).toEqual(["over", "away"]);
    expect(up.state.stats.talent).toBe(8);
    expect(undo(again).state.pending).toMatchObject({ kind: "test" });
  });

  it("the converter builds the shape from original text, and leaves it off Manual", () => {
    const draft = draftOf(
      "1.",
      "The rungs up the bell tower hang loose. To reach the loft you must Test Climbing, or else cast a flight spell instead.",
      "If you can do either one, turn to 2.",
      "If you would rather not try, turn to 3.",
      "2.",
      "The loft is cold and full of wind. Turn to 3.",
      "3.",
      "You stand in the reeds again. Turn to 1.",
    );
    expect(isManual(draft.sections.find((entry) => entry.number.trim() === "1")!)).toBe(false);
    const tower = built(draft).find((entry) => entry.id === "1")!;
    expect(tower.test).toMatchObject({ label: "Test Climbing", skill: "climbing" });
    expect(tower.test?.repeatable).toBeUndefined();
    expect(tower.castInstead?.spell).toBe("flight");
    expect(tower.choices?.map((choice) => [choice.to, choice.when?.op ?? null])).toEqual([
      ["2", "any"],
      ["3", null],
    ]);
  });

  it("the converter reads a climb tried again with a Talent lost on each fail", () => {
    const wall = built(
      draftOf(
        "1.",
        "Weed coats the sea wall. Test Climbing, or use a flight spell. You may climb as many times as you wish, but each time you fail, lose one Talent.",
        "If you can do either one, turn to 2.",
        "If you would rather not, walk back along the dyke; turn to 3.",
        "2.",
        "Gulls cry over the flats. Turn to 3.",
        "3.",
        "The dyke is quiet. Turn to 1.",
      ),
    ).find((entry) => entry.id === "1")!;
    expect(wall.test?.repeatable).toBe(true);
    expect(wall.test?.failure?.effects).toEqual([{ op: "adjustStat", stat: "talent", by: -1 }]);
    expect(wall.choices?.map((choice) => choice.when?.op ?? null)).toEqual(["any", null]);
  });
});

describe("P49 Feather ring", () => {
  it("opens the way up with no test, spends the charge, stays on the sheet, and Undo turn gives the charge back", () => {
    let session = walk(armed(), "tower");
    expect(featherRingOpen(p49Book, demoSystem, session.state, "section")).toBe(true);
    session = useFeatherRing(session, p49Book, demoSystem, "section");
    expect(featherRingCharges(session.state)).toBe(0);
    expect(countOf(session.state, "feather-ring")).toBe(1);
    expect(conditionHolds({ op: "hasItem", id: "feather-ring" }, session.state)).toBe(true);
    expect(session.state.spellCast?.ringUsed).toBe(true);
    expect(hasSpell(session.state, "flight")).toBe(true);
    expect(open(session, "494")).toEqual(["up", "down"]);
    expect(undo(session).state.items.find((item) => item.id === "feather-ring")?.charges).toBe(1);
    // With no charge left, it does nothing more.
    const later = walk(session, "up", "back", "sluice");
    expect(featherRingOpen(p49Book, demoSystem, later.state, "section")).toBe(false);
    expect(() => useFeatherRing(later, p49Book, demoSystem, "section")).toThrow();
  });

  it("§497's shape: Flight or the ring opens the choice that needs it", () => {
    let session = walk(armed(), "sluice");
    expect(open(session, "497")).toEqual(["back"]);
    session = useFeatherRing(session, p49Book, demoSystem, "section");
    expect(open(session, "497")).toEqual(["fly", "back"]);
    const cast = castSpell(walk(armed(), "sluice"), p49Book, demoSystem, "flight", "section", never, [1, 2]);
    expect(open(cast, "497")).toEqual(["fly", "back"]);
  });

  it("the reader keeps a found ring's charge, and the sheet item has it", () => {
    const reading = readItems("On the altar lies a feather ring woven from grey quills. Add the feather ring to your Equipment List. It has one charge left in it.", []);
    expect(reading.takes.map((row) => [row.item.id, row.item.charges, row.item.held])).toEqual([["feather-ring", 1, undefined]]);
  });
});

describe("P49 fights", () => {
  it("§498's shape: Flight (or the ring) removes the Disadvantage, only before round 1", () => {
    const at = walk(armed(), "mere");
    expect(edgeNow(section("498"), at.state)).toBe("disadvantage");
    const cast = castSpell(at, p49Book, demoSystem, "flight", "fight-unless", never, [3, 4]);
    expect(edgeNow(section("498"), cast.state)).toBe("none");
    const ring = useFeatherRing(at, p49Book, demoSystem, "fight-unless");
    expect(edgeNow(section("498"), ring.state)).toBe("none");
    expect(featherRingCharges(ring.state)).toBe(0);
    const started = rollCombatRound(at, p49Book, demoSystem, dice(2, 3));
    expect(castWhy(p49Book, demoSystem, started.state, "flight", "fight-unless")).not.toBeNull();
    expect(featherRingOpen(p49Book, demoSystem, started.state, "fight-unless")).toBe(false);
  });

  it("§499's shape: Fireball wins the next round of a group fight; the last one wins the fight", () => {
    let session = walk(armed(), "eels");
    session = castSpell(session, p49Book, demoSystem, "fireball", "fight-fireball", never, [2, 3]);
    expect(session.state.fight?.fireballRounds).toEqual([1]);
    expect(session.state.pending).toEqual({ kind: "combat", sectionId: "499", round: 1 });
    expect(session.state.rolls.at(-1)).toMatchObject({ id: "eel-catchers", success: true });
    expect(hasSpell(session.state, "fireball")).toBe(false);
    // Not on a fight against one enemy.
    expect(castWhy(p49Book, demoSystem, walk(armed(), "mere").state, "fireball", "fight-fireball")).not.toBeNull();
  });

  it("Fireball on the last round wins the fight", () => {
    let session = rollCombatRound(walk(armed(), "eels"), p49Book, demoSystem, dice(1, 2));
    session = castSpell(session, p49Book, demoSystem, "fireball", "fight-fireball", never, [4, 4]);
    expect(session.state.fight?.won).toBe(true);
    expect(session.state.pending).toBeNull();
    expect(open(session, "499")).toEqual(["on"]);
  });

  it("Invulnerability after a lost round gives the Wound back and settles the round", () => {
    let session = rollCombatRound(walk(armed(), "eels"), p49Book, demoSystem, dice(6, 5));
    expect(session.state.stats.vitality).toBe(2);
    expect(invulnerableRound(section("499"), session.state)).toBe(1);
    session = castSpell(session, p49Book, demoSystem, "invulnerability", "fight-invulnerability", never, [3, 3]);
    expect(session.state.stats.vitality).toBe(3);
    expect(session.state.fight?.invulnerableRounds).toEqual([1]);
    expect(invulnerableRound(section("499"), session.state)).toBeNull();
    // The round's Fortune re-roll would give the Wound back twice, so it is closed.
    expect(() => combatRoundStart(session, p49Book, demoSystem)).toThrow();
    expect(undo(session).state.stats.vitality).toBe(2);
    // Not after a round that was won.
    const won = rollCombatRound(walk(armed(), "eels"), p49Book, demoSystem, dice(1, 2));
    expect(invulnerableRound(section("499"), won.state)).toBeNull();
  });

  it("§500's shape: no magic while the fight is on, Heal included", () => {
    const session = setVitality(walk(armed(), "temple"), 2);
    expect(isNoMagicCombat(section("500"), session.state)).toBe(true);
    expect(castWhy(p49Book, demoSystem, session.state, "heal", "sheet-heal")).toBe(NO_MAGIC);
    expect(() => castSpell(session, p49Book, demoSystem, "heal", "sheet-heal", never, [2, 2])).toThrow(NO_MAGIC);
    const lost = rollCombatRound(session, p49Book, demoSystem, dice(6, 5));
    expect(castWhy(p49Book, demoSystem, lost.state, "invulnerability", "fight-invulnerability")).toBe(NO_MAGIC);
    let won = rollCombatRound(session, p49Book, demoSystem, dice(1, 2));
    won = rollCombatRound(won, p49Book, demoSystem, dice(1, 2));
    expect(isNoMagicCombat(section("500"), won.state)).toBe(false);
    expect(castWhy(p49Book, demoSystem, won.state, "heal", "sheet-heal")).toBeNull();
  });
});

describe("P49 casts that replace the P43 and P44 stand-in boxes", () => {
  it("§413's shape: a Swim cast counts as one passed test of the series, and only before the first roll", () => {
    const book = { ...p43Book, start: "413" };
    const swimmer = { ...p43Character(demoSystem), items: [{ id: "swim-spell", label: "Swim spell" }] };
    const at = startSession(book, demoSystem, swimmer);
    const series = book.sections.find((entry) => entry.id === "413")!;
    expect(seriesRollsNeeded(series, at.state)).toBe(2);
    const cast = castSpell(at, book, demoSystem, "swim", "section", never, [3, 4]);
    expect(seriesRollsNeeded(series, cast.state)).toBe(1);
    const rolled = rollSeries(at, book, demoSystem, never, [2, 2]);
    expect(castWhy(book, demoSystem, rolled.state, "swim", "section")).not.toBeNull();
  });

  it("§563's shape: a Fireball cast clears the guards, so there is no fight", () => {
    const book = { ...p44Book, start: "428" };
    const caster = { ...p43Character(demoSystem), items: [{ id: "fireball-spell", label: "Fireball spell" }] };
    const at = startSession(book, demoSystem, caster);
    const guards = book.sections.find((entry) => entry.id === "428")!;
    expect(obstacleCleared(guards, at.state)).toBe(false);
    const cast = castSpell(at, book, demoSystem, "fireball", "section", never, [1, 1]);
    expect(obstacleCleared(guards, cast.state)).toBe(true);
    expect(hasSpell(cast.state, "fireball")).toBe(false);
  });
});

describe("P49 saves", () => {
  it("restores a waiting cast, a kept cast, ring charges, spell rounds and buy-once rows", () => {
    const waiting = castSpell(walk(armed(), "tower"), p49Book, demoSystem, "flight", "section", never, [5, 6]);
    expect(canRestore(structuredClone(selectCastDie(waiting, 0)), p49Book, demoSystem)).toBe(true);
    const kept = resolveFailedCast(waiting, p49Book, demoSystem, "keep");
    expect(canRestore(structuredClone(kept), p49Book, demoSystem)).toBe(true);
    // A die picked for Fortune, then Keep or Destroy: the settled cast has no die picked, so it still restores.
    for (const choice of ["keep", "destroy"] as const) {
      const settled = resolveFailedCast(selectCastDie(waiting, 1), p49Book, demoSystem, choice);
      expect(settled.state.spellCast?.active?.selected).toBeNull();
      expect(canRestore(structuredClone(settled), p49Book, demoSystem)).toBe(true);
    }
    const ring = useFeatherRing(walk(armed(), "mere"), p49Book, demoSystem, "fight-unless");
    expect(canRestore(structuredClone(ring), p49Book, demoSystem)).toBe(true);
    let fight = rollCombatRound(walk(armed(), "eels"), p49Book, demoSystem, dice(6, 5));
    fight = castSpell(fight, p49Book, demoSystem, "invulnerability", "fight-invulnerability", never, [3, 3]);
    expect(canRestore(structuredClone(fight), p49Book, demoSystem)).toBe(true);
    fight = castSpell(fight, p49Book, demoSystem, "fireball", "fight-fireball", never, [2, 3]);
    expect(fight.state.fight).toMatchObject({ won: true, fireballRounds: [2], invulnerableRounds: [1] });
    expect(canRestore(structuredClone(fight), p49Book, demoSystem)).toBe(true);
  });

  it("rejects a spell state that does not fit", () => {
    const waiting = castSpell(walk(armed(), "tower"), p49Book, demoSystem, "flight", "section", never, [5, 6]);
    const bad = (change: (state: Record<string, unknown>) => void) => {
      const copy = structuredClone(waiting) as unknown as { state: Record<string, unknown> };
      change(copy.state);
      return canRestore(copy, p49Book, demoSystem);
    };
    expect(bad((state) => ((state.spellCast as Record<string, unknown>).sectionId = "490"))).toBe(false);
    expect(bad((state) => (((state.spellCast as Record<string, unknown>).active as Record<string, unknown>).outcome = "cast"))).toBe(false);
    expect(bad((state) => ((state.spellCast as Record<string, unknown>).succeeded = ["charm"]))).toBe(false);
    expect(bad((state) => (state.boughtOnce = ["493:nothing"]))).toBe(false);
    expect(bad((state) => delete state.boughtOnce)).toBe(false);
    expect(bad((state) => ((state.items as Record<string, unknown>[]).find((item) => item.id === "feather-ring")!.charges = -1))).toBe(false);
    const one = rollCombatRound(walk(armed(), "mere"), p49Book, demoSystem, dice(2, 3));
    const copy = structuredClone(one) as unknown as { state: { fight: Record<string, unknown> } };
    copy.state.fight = { sectionId: "498", ticked: [], fireballRounds: [1] };
    expect(canRestore(copy, p49Book, demoSystem)).toBe(false);
  });

  it("migrates a version 16 save: no casts here and nothing bought once; version 15 also gains the die table", () => {
    expect(SAVE_VERSION).toBe(18);
    const at = walk(armed(), "tower");
    const older = structuredClone(at) as unknown as { state: Record<string, unknown>; undo: Record<string, unknown>[] };
    for (const state of [older.state, ...older.undo]) {
      delete state.spellCast;
      delete state.boughtOnce;
    }
    const saved = migrateSave({ version: 16, savedAt: "2026-12-22T00:00:00.000Z", session: older, bookmarks: [] }, demoSystem, p49Book);
    expect(saved?.version).toBe(18);
    expect([saved!.session.state, ...saved!.session.undo].every((state) => state.spellCast === null && state.boughtOnce.length === 0)).toBe(true);
    expect(canRestore(saved!.session, p49Book, demoSystem)).toBe(true);
    // Version 16 kept its die-table roll; version 15 had none.
    const withTable = structuredClone(older);
    withTable.state.dieTableRoll = { sectionId: "494", faces: [2], selected: null };
    const kept = migrateSave({ version: 16, savedAt: "2026-12-22T00:00:00.000Z", session: withTable, bookmarks: [] }, demoSystem, p49Book);
    expect(kept?.session.state.dieTableRoll).toEqual({ sectionId: "494", faces: [2], selected: null });
    const reset = migrateSave({ version: 15, savedAt: "2026-12-22T00:00:00.000Z", session: withTable, bookmarks: [] }, demoSystem, p49Book);
    expect(reset?.session.state.dieTableRoll).toBeNull();
    expect(reset?.session.state.spellCast).toBeNull();
  });
});

describe("P49 converter (original sample text)", () => {
  it("reads spells found as required Take rows, and a spell for sale as a buy-once row", () => {
    const found = readItems("Under a loose flagstone you find a flight spell and a scroll of swim.", []);
    expect(found.takes.map((row) => [row.item.id, row.item.label, row.required ?? false])).toEqual([
      ["flight-spell", "Flight spell", true],
      ["swim-spell", "Swim spell", true],
    ]);
    expect(found.spells).toBe(false);
    const asked = readItems("If you have a heal spell, you may use it now.", []);
    expect(asked.takes).toEqual([]);
    const shop = readItems("The stall has for sale: Lantern 20gp Invulnerability Spell 30gp (only buy this item once)", []);
    expect(shop.buys.find((offer) => offer.id === "buy-invulnerability-spell")).toMatchObject({ label: "Invulnerability spell", price: 30, once: true });
    // Another spell is still listed as not read.
    expect(readItems("The stalls sell: Lantern 20gp Charm Spell 30gp", []).spells).toBe(true);
  });

  it("reads a flight box, a group fight, a fight with no magic and a choice that needs Flight", () => {
    const sections = built(
      draftOf(
        "1.",
        "A marsh wyvern swoops at you. Unless you can cast a flight spell, you fight with Disadvantage. Marsh wyvern Fight two rounds at -2",
        "If you win, turn to 2.",
        "2.",
        "Three eel-catchers come at you together. Eel-catchers Fight two rounds at -3",
        "If you win, turn to 3.",
        "3.",
        "A masked priest raises a hand: you cannot cast magic in this combat. Hollow priest Fight two rounds at -2",
        "If you win, turn to 4.",
        "4.",
        "The sluice gate is shut fast.",
        "If you can cast a flight spell, turn to 1.",
        "Otherwise, turn to 2.",
      ),
    );
    const byId = (id: string) => sections.find((entry) => entry.id === id)!;
    expect(byId("1").combat?.unless?.map((box) => box.spell)).toEqual(["flight"]);
    expect(byId("1").combat?.group).toBeUndefined();
    expect(byId("2").combat?.group).toBe(true);
    expect(byId("3").combat?.noMagic).toBe(true);
    expect(byId("4").spellOffer).toBe("flight");
    expect(byId("4").choices?.[0]?.when).toEqual({ op: "canCast", spell: "flight" });
  });
});

describe("P49 fixture", () => {
  it("validates, and a missing spellOffer kind is rejected", () => {
    const raw = structuredClone(p49Book) as unknown as { sections: Record<string, unknown>[] };
    raw.sections.find((entry) => entry.id === "497")!.spellOffer = "charm";
    expect(() => validateBook(raw, demoSystem)).toThrow(/unknown spell/);
  });
});

function draftOf(...lines: string[]): DraftBook {
  return structurePages([{ ref: "Page 1", text: lines.join("\n") }], { title: "Sample", author: "Original sample", source: "pdf" }, demoSystem);
}

function built(draft: DraftBook): Section[] {
  const result = draftToBook(draft, demoSystem);
  if (!result.ok) throw new Error(result.error);
  return result.book.sections;
}
