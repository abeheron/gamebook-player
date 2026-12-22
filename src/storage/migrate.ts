import type { Book, GameState, NamedValue, Session, SystemDef } from "../format/types";
import { TALENT } from "../engine/creation";
import { SAVE_VERSION, type SaveRecord } from "./types";

/**
 * Turns a version 1 to 17 save into version 18. A version 18 save is returned unchanged.
 * Saves before version 5 were the ready-made demo character: no trades and no chosen weapon.
 * They gain a Talent maximum at the starting Talent, a one-handed weapon, and no shield.
 * Saves before version 6 had no fight set-up (P35): every state gains `fight: null`. Their fight
 * rolls have no re-roll notes, which is still a valid roll.
 * Saves before version 7 had no held or noted enter jumps (P37): every state gains `forced: null`
 * and `skipped: []`. An older save that was moved straight through a ticked-box jump stays where it is.
 * Saves before version 8 had no choice tests (P38): every state gains `launched: null`. A held section
 * test keeps its shape; it has no `choiceId` and no picked skill.
 * Saves before version 9 had no hand changes on a Manual section (P39): every state gains `edits: null`.
 * A fight set-up keeps its shape; it was never marked won.
 * Saves before version 10 named one check in a held or noted enter jump (P37). P40 names every check up
 * to the deciding one, as a list: a keyword or box becomes a one-item list of a check that held, and a
 * check with no name becomes an empty list, which reads "You must go to §N." as before.
 * Saves before version 11 had no Changed here record (P41): every state gains `changed: null`, so an older
 * save shows no Changed here line until the next arrival, and a stat below the system's floor (Talent 1 from a
 * P39 hand change) is raised to it.
 * Saves before version 12 had no Vitality on the Changed here record (P42): a record gains `vitality: 0`, so it
 * reads as before. A fight set-up keeps its shape; its first Wound has not been marked, so a poison fight in
 * progress can still take its Talent once.
 * Saves before version 13 had no armour, lasting changes, Pay here, spell boxes or series tests (P43): every
 * state gains `armour: null`, `lasting: []`, `paid: null`, `cast: null` and `series: null`. A held test roll
 * keeps its shape with no `base`, so a result that moves on still takes its steps with the turn, as it did.
 * Saves before version 14 had no item counts, drops or Items here record (P44): every state gains
 * `wielding: null` (the weapon in use is the one from creation), `drops: []` and `here: null`. Items keep their
 * shape: an item with no count is one.
 * Saves before version 15 had no die roll record (P47): every state gains `dieRoll: null`, so a section with a
 * die roll shows it unrolled.
 * Saves before version 16 had no die-table roll (P48): every state gains `dieTableRoll: null`, so a die-table
 * section shows unrolled.
 * Saves before version 17 had no spells (P49): every state gains `spellCast: null` (nothing cast on this visit) and
 * `boughtOnce: []` (no buy-once row bought yet).
 * Saves before version 18 had no assault value or checkers game (P50): every state gains `assaultValue: null`
 * (not set yet), `checkersWon: 0` (nothing won at checkers) and `checkers: null`.
 */
export function migrateSave(value: unknown, system: SystemDef, book: Book): SaveRecord | null {
  if (!isRecord(value) || typeof value.savedAt !== "string") return null;
  const version = value.version;
  if (version === SAVE_VERSION) {
    if (!isSession(value.session)) return null;
    const bookmarks = parseBookmarks(value.bookmarks, book);
    if (!bookmarks) return null;
    return { version: SAVE_VERSION, savedAt: value.savedAt, session: value.session, bookmarks };
  }
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1 || version > 17) return null;
  if (!isSession(value.session)) return null;
  const bookmarks = version >= 3 ? parseBookmarks(value.bookmarks, book) : [];
  if (!bookmarks) return null;
  const earlier = version === 1 ? migrateSession(value.session, system) : value.session;
  if (!earlier) return null;
  const equipped = version >= 5 ? earlier : equipSession(earlier, system);
  if (!equipped) return null;
  const fought = version >= 6 ? equipped : eachState(equipped, (state) => (state.fight = null));
  if (!fought) return null;
  const held = version >= 7
    ? fought
    : eachState(fought, (state) => {
        state.forced = null;
        state.skipped = [];
      });
  if (!held) return null;
  const launched = version >= 8
    ? held
    : eachState(held, (state) => {
        state.launched = null;
      });
  if (!launched) return null;
  const edited = version >= 9
    ? launched
    : eachState(launched, (state) => {
        state.edits = null;
      });
  if (!edited) return null;
  const listed = version >= 10
    ? edited
    : eachState(edited, (state) => {
        const raw = state as unknown as Record<string, unknown>;
        raw.forced = isRecord(raw.forced) ? listReason(raw.forced) : raw.forced;
        raw.skipped = Array.isArray(raw.skipped) ? raw.skipped.map((note: unknown) => (isRecord(note) ? listReason(note) : note)) : raw.skipped;
      });
  if (!listed) return null;
  const tracked = version >= 11
    ? listed
    : eachState(listed, (state) => {
        state.changed = null;
        // P41: Talent never goes below the system's floor (2); a hand change in P39 could leave it at 1.
        for (const stat of system.stats) {
          const value = state.stats?.[stat.id];
          if (typeof value === "number" && value < stat.min) state.stats[stat.id] = stat.min;
        }
      });
  if (!tracked) return null;
  const vital = version >= 12
    ? tracked
    : eachState(tracked, (state) => {
        const changed = state.changed as unknown;
        if (isRecord(changed) && typeof changed.vitality !== "number") changed.vitality = 0;
      });
  if (!vital) return null;
  const armoured = version >= 13
    ? vital
    : eachState(vital, (state) => {
        state.armour = null;
        state.lasting = [];
        state.paid = null;
        state.cast = null;
        state.series = null;
      });
  if (!armoured) return null;
  const itemised = version >= 14
    ? armoured
    : eachState(armoured, (state) => {
        state.wielding = null;
        state.drops = [];
        state.here = null;
      });
  if (!itemised) return null;
  const rolled = version >= 15
    ? itemised
    : eachState(itemised, (state) => {
        state.dieRoll = null;
      });
  if (!rolled) return null;
  const tabled = version >= 16
    ? rolled
    : eachState(rolled, (state) => {
        state.dieTableRoll = null;
      });
  if (!tabled) return null;
  const spelled = version >= 17
    ? tabled
    : eachState(tabled, (state) => {
        state.spellCast = null;
        state.boughtOnce = [];
      });
  if (!spelled) return null;
  const session = eachState(spelled, (state) => {
    state.assaultValue = null;
    state.checkersWon = 0;
    state.checkers = null;
  });
  if (!session) return null;
  return { version: SAVE_VERSION, savedAt: value.savedAt, session, bookmarks };
}

/** Applies one change to a copy of every state in an older session: the current state and each undo entry. */
function eachState(session: Session, change: (state: GameState) => void): Session | null {
  const add = (value: unknown): GameState | null => {
    if (!isRecord(value)) return null;
    const next = structuredClone(value) as unknown as GameState;
    change(next);
    return next;
  };
  const state = add(session.state);
  if (!state) return null;
  const undo: GameState[] = [];
  for (const entry of session.undo) {
    const next = add(entry);
    if (!next) return null;
    undo.push(next);
  }
  return { bookId: session.bookId, state, undo };
}

/** P40: a version 7 to 9 skip note's single reason as a list. */
function listReason(note: Record<string, unknown>): Record<string, unknown> {
  const because = note.because;
  if (!isRecord(because)) return note;
  const named = (because.kind === "keyword" || because.kind === "ticked") && typeof because.label === "string" && because.label !== "";
  return { ...note, because: named ? [{ kind: because.kind, id: because.id, label: because.label, held: true }] : [] };
}

function parseBookmarks(value: unknown, book: Book): string[] | null {
  if (!Array.isArray(value) || value.length > 200) return null;
  const ids = new Set(book.sections.map((section) => section.id));
  const seen = new Set<string>();
  const bookmarks: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || !ids.has(entry) || seen.has(entry)) return null;
    seen.add(entry);
    bookmarks.push(entry);
  }
  return bookmarks;
}

function migrateSession(session: Session, system: SystemDef): Session | null {
  const state = migrateState(session.state, system);
  if (!state) return null;
  const undo: GameState[] = [];
  for (const entry of session.undo) {
    const next = migrateState(entry, system);
    if (!next) return null;
    undo.push(next);
  }
  return { bookId: session.bookId, state, undo };
}

/** Adds the version 5 character fields to every state in a version 1 to 4 session. */
function equipSession(session: Session, system: SystemDef): Session | null {
  const state = equipState(session.state, system);
  if (!state) return null;
  const undo: GameState[] = [];
  for (const entry of session.undo) {
    const next = equipState(entry, system);
    if (!next) return null;
    undo.push(next);
  }
  return { bookId: session.bookId, state, undo };
}

function equipState(value: unknown, system: SystemDef): GameState | null {
  if (!isRecord(value)) return null;
  const next = structuredClone(value) as unknown as GameState;
  const talent = system.stats.find((stat) => stat.id === TALENT);
  // Every older save started at Talent 9 with no trades. A Talent already above that keeps its value as the ceiling.
  const current = isRecord(next.stats) ? next.stats[TALENT] : undefined;
  next.maxima = talent ? { [TALENT]: Math.max(talent.initial, typeof current === "number" ? current : 0) } : {};
  next.weapon = "one-handed";
  next.shield = false;
  return next;
}

function migrateState(value: unknown, system: SystemDef): GameState | null {
  if (!isRecord(value) || !Array.isArray(value.items)) return null;
  const next = structuredClone(value) as unknown as GameState;
  const items: NamedValue[] = next.items;
  for (const item of [...system.startingItems].reverse()) {
    if (!items.some((entry) => entry?.id === item.id)) {
      items.unshift({ id: item.id, label: item.label });
    }
  }
  next.skills = system.startingSkills.map((skill) => ({ id: skill.id, bonus: skill.bonus }));
  next.gold = system.startingGold;
  return next;
}

function isSession(value: unknown): value is Session {
  if (!isRecord(value) || typeof value.bookId !== "string") return false;
  return isRecord(value.state) && Array.isArray(value.undo);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
