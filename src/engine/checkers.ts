import type { Book, CheckersState, Choice, GameState, RollRecord, Section, Session, SystemDef } from "../format/types";
import { sectionMap } from "../format/validate";
import { effectiveStat } from "./armour";
import { parseDice, rollDice, rollDie, rollFaces, type Rng } from "./dice";
import { cloneState, recordRoll } from "./state";
import { skillTestSuccess } from "./test-result";

const UNDO_LIMIT = 50;
/** P50: the held game's roll as the log keeps it, always 2d6 against Talent. */
export const CHECKERS_ROLL = { id: "checkers", label: "Test your Talent", dice: "2d6" } as const;
const STAT = "talent";

function commit(session: Session, state: GameState): Session {
  return { bookId: session.bookId, state, undo: [...session.undo, cloneState(session.state)].slice(-UNDO_LIMIT) };
}

/** P50: this visit's checkers game, or null before the first game (or on another section). */
export function checkersHere(section: Section, state: GameState): CheckersState | null {
  return section.checkers && state.checkers?.sectionId === section.id ? state.checkers : null;
}

/** P50: the gross wins at checkers reached the cap, so no one here plays for the rest of the adventure. */
export function checkersRefused(section: Section, state: GameState): boolean {
  return section.checkers !== undefined && state.checkersWon >= section.checkers.cap;
}

/** P50: a game, the first or the next, may start: not refused, and the pouch holds the stake. */
export function checkersCanPlay(section: Section, state: GameState): boolean {
  return section.checkers !== undefined && !checkersRefused(section, state) && state.gold >= section.checkers.stake;
}

/**
 * P50: which of the section's two ways on is offered. The first (decline) before a game on this visit; the second
 * (finished) after a game, or when refused. Any choice on a section without a checkers game is offered.
 */
export function checkersChoiceOpen(section: Section, state: GameState, choice: Choice): boolean {
  if (!section.checkers) return true;
  const finished = checkersRefused(section, state) || checkersHere(section, state) !== null;
  return section.choices?.[finished ? 1 : 0]?.id === choice.id;
}

/**
 * P50: one game's gold. A pass wins the margin under Talent (none if equal, or if a double 1 passed above it); a
 * fail loses the margin over it. `gold` is what the roll asks for, before the pouch stops at 0. Only a win counts
 * toward the gross wins.
 */
export function checkersOutcome(roll: Pick<RollRecord, "total" | "success">, target: number): { gold: number; won: number } {
  const won = roll.success ? Math.max(0, target - roll.total) : 0;
  const lost = roll.success ? 0 : Math.max(0, roll.total - target);
  return { gold: won - lost, won };
}

/** Settles a roll on a state this module owns: gold and gross wins are worked out from before the game. */
function applyGame(state: GameState, system: SystemDef, base: { gold: number; won: number }, faces: readonly number[], played: number): void {
  const target = effectiveStat(system, state, STAT);
  const rolled = rollFaces(parseDice(CHECKERS_ROLL.dice), faces);
  const roll: RollRecord = { ...CHECKERS_ROLL, faces: rolled.faces, total: rolled.total, success: skillTestSuccess(rolled.faces, rolled.total, target) };
  const last = checkersOutcome(roll, target);
  state.gold = Math.max(0, base.gold + last.gold);
  state.checkersWon = base.won + last.won;
  state.checkers = { sectionId: state.sectionId, played, roll, selected: null, base, last };
}

function requireGame(book: Book, session: Session): Section {
  const section = sectionMap(book).get(session.state.sectionId);
  if (!section?.checkers) throw new Error("This section has no checkers game.");
  if (session.state.forced) throw new Error("This section's jump must be taken.");
  if (checkersRefused(section, session.state)) throw new Error("No one here will play any more.");
  return section;
}

/**
 * P50: plays one game: settles the held game before it (its roll is logged) and rolls 2d6 against Talent.
 * The gold and gross wins change as the roll lands; Fortune may re-roll it. One undo step.
 */
export function playCheckers(session: Session, book: Book, system: SystemDef, rng: Rng, faces?: readonly number[]): Session {
  const section = requireGame(book, session);
  if (!checkersCanPlay(section, session.state)) throw new Error("Not enough gold to play.");
  const state = cloneState(session.state);
  const played = checkersHere(section, state)?.played ?? 0;
  logCheckers(state);
  applyGame(state, system, { gold: state.gold, won: state.checkersWon }, faces ?? rollDice(parseDice(CHECKERS_ROLL.dice), rng).faces, played + 1);
  return commit(session, state);
}

/** Chooses one die for the next Fortune spend. Choosing it again clears the choice. Not an undo step. */
export function selectCheckersDie(session: Session, book: Book, index: number): Session {
  const here = checkersHere(requireGame(book, session), session.state);
  if (!here || !Number.isInteger(index) || index < 0 || index >= here.roll.faces.length) return session;
  const state = cloneState(session.state);
  state.checkers = { ...here, selected: here.selected === index ? null : index };
  return { bookId: session.bookId, state, undo: session.undo };
}

/** P50: spends Fortune to re-roll the selected die of the held game, worked out again from before that game. */
export function rerollCheckersDie(session: Session, book: Book, system: SystemDef, rng: Rng, face?: number): Session {
  const here = checkersHere(requireGame(book, session), session.state);
  if (!here) throw new Error("There is no game to re-roll.");
  if (here.selected === null) throw new Error("Select a die first.");
  const fortune = session.state.stats[system.fortuneStat] ?? 0;
  if (fortune < system.fortuneRerollCost) throw new Error("Not enough Fortune.");
  const state = cloneState(session.state);
  state.stats[system.fortuneStat] = fortune - system.fortuneRerollCost;
  const faces = here.roll.faces.slice();
  faces[here.selected] = face ?? rollDie(6, rng);
  applyGame(state, system, { ...here.base }, faces, here.played);
  return commit(session, state);
}

/** P50: the held game is settled, by the next game or by leaving: its roll goes to the log. */
export function logCheckers(state: GameState): void {
  if (state.checkers?.sectionId === state.sectionId) state.rolls = recordRoll(state, state.checkers.roll);
}
