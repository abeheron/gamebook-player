import { describe, expect, it } from "vitest";
import { canRestore } from "../../src/engine/restore";
import { startSession } from "../../src/engine/rules";
import { fixtureCharacter } from "../../src/engine/creation";
import { demoBook, demoSystem } from "../../src/format/demo";
import type { GameState, Session } from "../../src/format/types";
import { migrateSave } from "../../src/storage/migrate";
import { SAVE_VERSION } from "../../src/storage/types";

/** A session as versions 2 to 4 stored it, before weapon, shield, and stat maxima. */
function legacy(session: Session): Session {
  const strip = (state: GameState) => {
    const copy = structuredClone(state) as Partial<GameState>;
    delete copy.maxima;
    delete copy.weapon;
    delete copy.shield;
    return copy as GameState;
  };
  return { bookId: session.bookId, state: strip(session.state), undo: session.undo.map(strip) };
}

describe("save migration", () => {
  it("gives a version 1 save the sample skills, 10gp, and a ration", () => {
    const earlier = {
      sectionId: "1",
      stats: { talent: 9, vitality: 3, fortune: 3 },
      items: [],
      keywords: [],
      ticks: {},
      rolls: [],
      pending: null,
    };
    const saved = migrateSave(
      {
        version: 1,
        savedAt: "2026-11-08T00:00:00.000Z",
        session: {
          bookId: demoBook.id,
          state: {
            sectionId: "2",
            stats: { talent: 9, vitality: 3, fortune: 3 },
            items: [{ id: "lantern", label: "Lantern" }],
            keywords: [],
            ticks: { "landing-box": { label: "Landing box", count: 1 } },
            rolls: [],
            pending: null,
          },
          undo: [earlier],
        },
      },
      demoSystem,
      demoBook,
    );
    expect(saved?.version).toBe(SAVE_VERSION);
    expect(saved?.savedAt).toBe("2026-11-08T00:00:00.000Z");
    expect(saved?.session.state.sectionId).toBe("2");
    expect(saved?.session.state.skills).toEqual([
      { id: "climbing", bonus: 2 },
      { id: "linguistics", bonus: 2 },
    ]);
    expect(saved?.session.state.gold).toBe(10);
    expect(saved?.session.state.items.map((item) => item.id)).toEqual(["ration", "lantern"]);
    expect(saved?.session.state.ticks["landing-box"]?.count).toBe(1);
    expect(saved?.session.undo[0]?.items.map((item) => item.id)).toEqual(["ration"]);
    expect(saved?.session.undo[0]?.gold).toBe(10);
    expect(saved?.bookmarks).toEqual([]);
    expect(saved?.session.state).toMatchObject({ maxima: { talent: 9 }, weapon: "one-handed", shield: false });
    expect(saved?.session.undo[0]).toMatchObject({ maxima: { talent: 9 }, weapon: "one-handed", shield: false });
    expect(saved && canRestore(saved.session, demoBook, demoSystem)).toBe(true);
  });

  it("does not add the ration again to a version 2 save", () => {
    const session = legacy(startSession(demoBook, demoSystem, fixtureCharacter(demoSystem)));
    session.state.items = session.state.items.filter((item) => item.id !== "ration");
    const saved = migrateSave(
      { version: 2, savedAt: "2026-11-09T00:00:00.000Z", session },
      demoSystem,
      demoBook,
    );
    expect(saved?.version).toBe(SAVE_VERSION);
    expect(saved?.bookmarks).toEqual([]);
    expect(saved?.session.state.items).toEqual([]);
    expect(saved?.session.state.gold).toBe(10);
    expect(saved?.session.state.skills.map((skill) => skill.id)).toEqual(["climbing", "linguistics"]);
  });

  it("keeps version 3 bookmarks and rejects an unknown section", () => {
    const session = legacy(startSession(demoBook, demoSystem, fixtureCharacter(demoSystem)));
    const saved = migrateSave(
      { version: 3, savedAt: "2026-11-09T00:00:00.000Z", session, bookmarks: ["2"] },
      demoSystem,
      demoBook,
    );
    expect(saved?.bookmarks).toEqual(["2"]);
    expect(migrateSave({ version: 3, savedAt: "2026-11-09T00:00:00.000Z", session, bookmarks: ["99"] }, demoSystem, demoBook)).toBeNull();
    expect(migrateSave({ version: 15, savedAt: "2026-11-09T00:00:00.000Z", session, bookmarks: [] }, demoSystem, demoBook)).toBeNull();
    expect(migrateSave({ version: 1, session }, demoSystem, demoBook)).toBeNull();
  });

  it("keeps a pending test roll when a version 4 save is loaded", () => {
    const session = legacy(startSession(demoBook, demoSystem, fixtureCharacter(demoSystem)));
    session.state.sectionId = "3";
    session.state.pending = {
      kind: "test",
      sectionId: "3",
      selected: 0,
      roll: {
        id: "read-mark",
        label: "Study the mark",
        dice: "2d6",
        faces: [1, 1],
        total: 2,
        success: true,
      },
    };
    const saved = migrateSave(
      { version: 4, savedAt: "2026-11-10T00:00:00.000Z", session, bookmarks: [] },
      demoSystem,
      demoBook,
    );
    expect(saved?.session.state.pending).toEqual(session.state.pending);
    expect(saved && canRestore(saved.session, demoBook, demoSystem)).toBe(true);
    session.state.pending = {
      kind: "test",
      sectionId: "3",
      selected: null,
      roll: {
        id: "read-mark",
        label: "Study the mark",
        dice: "2d6",
        faces: [6, 6],
        total: 12,
        success: true,
      },
    };
    const lied = migrateSave(
      { version: 4, savedAt: "2026-11-10T00:00:00.000Z", session, bookmarks: [] },
      demoSystem,
      demoBook,
    );
    expect(lied && canRestore(lied.session, demoBook, demoSystem)).toBe(false);
  });
  it("gives version 2 to 4 saves a Talent maximum of 9, a one-handed weapon, and no shield", () => {
    for (const version of [2, 3, 4]) {
      const played = startSession(demoBook, demoSystem, fixtureCharacter(demoSystem));
      const earlier = structuredClone(played.state);
      played.undo = [earlier];
      played.state.sectionId = "2";
      played.state.gold = 14;
      played.state.items.push({ id: "lantern", label: "Lantern" });
      played.state.stats.vitality = 2;
      const record = { version, savedAt: "2026-11-12T00:00:00.000Z", session: legacy(played), bookmarks: ["2"] };
      const saved = migrateSave(record, demoSystem, demoBook);
      expect(saved?.version).toBe(SAVE_VERSION);
      expect(saved?.session.state.fight).toBeNull();
      expect(saved?.session.state).toMatchObject({
        sectionId: "2",
        gold: 14,
        maxima: { talent: 9 },
        weapon: "one-handed",
        shield: false,
        stats: { talent: 9, vitality: 2, fortune: 3 },
      });
      expect(saved?.session.state.skills.map((skill) => skill.id)).toEqual(["climbing", "linguistics"]);
      expect(saved?.session.state.items.map((item) => item.id)).toEqual(["ration", "lantern"]);
      expect(saved?.session.undo[0]).toMatchObject({ maxima: { talent: 9 }, weapon: "one-handed", shield: false });
      expect(saved?.bookmarks).toEqual(version === 2 ? [] : ["2"]);
      expect(saved && canRestore(saved.session, demoBook, demoSystem)).toBe(true);
    }
  });

  it("gives a version 5 save an empty fight set-up on every state (P35)", () => {
    const session = startSession(demoBook, demoSystem, fixtureCharacter(demoSystem));
    session.state.weapon = "two-handed";
    session.undo = [structuredClone(session.state)];
    const older = structuredClone(session) as unknown as { state: Record<string, unknown>; undo: Record<string, unknown>[] };
    for (const entry of [older.state, ...older.undo]) {
      delete entry.fight;
      delete entry.forced;
      delete entry.skipped;
    }
    expect(canRestore(older, demoBook, demoSystem)).toBe(false);
    const saved = migrateSave({ version: 5, savedAt: "2026-11-24T00:00:00.000Z", session: older, bookmarks: ["2"] }, demoSystem, demoBook);
    expect(saved?.version).toBe(SAVE_VERSION);
    expect(saved?.session).toEqual(session);
    expect(saved?.bookmarks).toEqual(["2"]);
    expect(saved && canRestore(saved.session, demoBook, demoSystem)).toBe(true);
  });

  it("gives a version 6 save no held jump and no skip notes on every state (P37)", () => {
    const session = startSession(demoBook, demoSystem, fixtureCharacter(demoSystem));
    session.state.weapon = "two-handed";
    session.undo = [structuredClone(session.state)];
    const older = structuredClone(session) as unknown as { state: Record<string, unknown>; undo: Record<string, unknown>[] };
    for (const entry of [older.state, ...older.undo]) {
      delete entry.forced;
      delete entry.skipped;
    }
    expect(canRestore(older, demoBook, demoSystem)).toBe(false);
    const saved = migrateSave({ version: 6, savedAt: "2026-12-01T00:00:00.000Z", session: older, bookmarks: ["2"] }, demoSystem, demoBook);
    expect(saved?.version).toBe(SAVE_VERSION);
    expect(saved?.session).toEqual(session);
    expect(saved?.session.undo[0]).toMatchObject({ forced: null, skipped: [] });
    expect(saved && canRestore(saved.session, demoBook, demoSystem)).toBe(true);
  });

  it("gives a version 7 save no failed choice tests on every state, and keeps a held section test (P38)", () => {
    const session = startSession(demoBook, demoSystem, fixtureCharacter(demoSystem));
    session.undo = [structuredClone(session.state)];
    const older = structuredClone(session) as unknown as { state: Record<string, unknown>; undo: Record<string, unknown>[] };
    for (const entry of [older.state, ...older.undo]) delete entry.launched;
    expect(canRestore(older, demoBook, demoSystem)).toBe(false);
    const saved = migrateSave({ version: 7, savedAt: "2026-12-04T00:00:00.000Z", session: older, bookmarks: [] }, demoSystem, demoBook);
    expect(saved?.version).toBe(SAVE_VERSION);
    expect(saved?.session).toEqual(session);
    expect(saved?.session.state.launched).toBeNull();
    expect(saved?.session.undo[0]?.launched).toBeNull();
    expect(saved && canRestore(saved.session, demoBook, demoSystem)).toBe(true);
  });

  it("returns a version 8 save unchanged and requires its new fields", () => {
    const session = startSession(demoBook, demoSystem, fixtureCharacter(demoSystem));
    session.state.maxima = { talent: 7 };
    session.state.stats.talent = 7;
    session.state.weapon = "two-handed";
    const saved = migrateSave({ version: 8, savedAt: "2026-11-24T00:00:00.000Z", session, bookmarks: [] }, demoSystem, demoBook);
    expect(saved?.session).toEqual(session);
    expect(saved && canRestore(saved.session, demoBook, demoSystem)).toBe(true);

    const missing = legacy(session);
    expect(canRestore(missing, demoBook, demoSystem)).toBe(false);
    // P44: a shield stays when the weapon is lost or another weapon is used, so it no longer needs a one-handed weapon.
    const shielded = structuredClone(session);
    shielded.state.shield = true;
    expect(canRestore(shielded, demoBook, demoSystem)).toBe(true);
    const unknownWielded = structuredClone(session);
    unknownWielded.state.wielding = "spear";
    expect(canRestore(unknownWielded, demoBook, demoSystem)).toBe(false);
    const oddWeapon = structuredClone(session) as unknown as { state: { weapon: string } };
    oddWeapon.state.weapon = "bow";
    expect(canRestore(oddWeapon, demoBook, demoSystem)).toBe(false);
    const overMax = structuredClone(session);
    overMax.state.stats.talent = 8;
    expect(canRestore(overMax, demoBook, demoSystem)).toBe(false);
    const unknownStat = structuredClone(session);
    unknownStat.state.maxima = { talent: 7, luck: 3 };
    expect(canRestore(unknownStat, demoBook, demoSystem)).toBe(false);
  });
});
