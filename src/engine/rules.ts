import { rollDice, rollDie, rollFaces, parseDice, type Rng } from "./dice";
import { skillTestSuccess } from "./test-result";
import { keywordTerms, testTarget as targetFor, usedSkill } from "./target";
import { choiceTests, failedChoiceTests, heldTestDef } from "./launched";
import { applyEffects, applyTracked, cloneState, conditionHolds, emptyChanged, initialSession, recordRoll } from "./state";
import { advantageUsed, edgeNow, fightFor, fightLocked, fightTestResult } from "./fight-edge";
import { sectionMap } from "../format/validate";
import type {
  Book,
  ChangedHere,
  Character,
  Choice,
  CombatDef,
  Condition,
  DieReroll,
  Effect,
  EnterJump,
  GameState,
  JumpReason,
  PendingAction,
  PendingCombat,
  RerollCause,
  RollRecord,
  Section,
  Session,
  SystemDef,
  TestBranch,
  TestDef,
} from "../format/types";

const UNDO_LIMIT = 50;

/** P37, the Skipped sections setting: jump with a note, or hold the player with Continue (the default). */
export type SkipMode = "note" | "never";

/** Starts a book at its start section with a character from creation, then runs that section's hook. */
export function startSession(book: Book, system: SystemDef, character: Character): Session {
  const session = initialSession(book.id, book.start, character);
  return { ...session, state: arrive(book, system, session.state) };
}

/**
 * Runs the enter hook of the section the player has just reached. The jump is checked first,
 * so a box ticked on this visit cannot open its own jump. There are no silent skips (P37): a jump
 * that applies holds the player here with `forced` set, and Continue (`takeJump`) is the only way
 * on. With Skip with note, `skipAhead` takes the jump at once and leaves a note on the landing section.
 */
export function arrive(book: Book, system: SystemDef, state: GameState, carried: ChangedHere | null = null): GameState {
  const next = cloneState(state);
  next.skipped = [];
  return enterSection(book, system, next, carried);
}

/**
 * P42: the steps of a turn that moves the player on, such as a failed test's lost Talent or a choice's
 * price, applied and noted on a fresh record, then the arrival. The landing section's Changed here joins
 * what that turn took with its own arrival steps.
 */
function moveOn(book: Book, system: SystemDef, state: GameState, effects: readonly Effect[], to: string): GameState {
  const fresh = cloneState(state);
  fresh.changed = null;
  const taken = applyTracked(fresh, system, effects);
  const carried = taken.changed;
  taken.changed = state.changed;
  taken.sectionId = to;
  taken.pending = null;
  return arrive(book, system, taken, carried);
}

/** The enter hook on a state this module owns. Earlier skip notes are kept. */
function enterSection(book: Book, system: SystemDef, state: GameState, carried: ChangedHere | null = null): GameState {
  // A fight set-up belongs to the section it was made on.
  if (state.fight && state.fight.sectionId !== state.sectionId) state.fight = null;
  // P38: failed choice tests belong to the visit. Arriving is a fresh attempt at every test.
  state.launched = null;
  // P39: "Changed here" belongs to the visit on a Manual section.
  if (state.edits && state.edits.sectionId !== state.sectionId) state.edits = null;
  // P41: "Changed here" is rebuilt for every visit, so coming back pays or charges again. P42: it starts
  // with what the turn that arrived took, such as a failed test's lost Talent.
  state.changed = carried ? { ...structuredClone(carried), sectionId: state.sectionId } : null;
  state.forced = null;
  const enter = sectionMap(book).get(state.sectionId)?.enter;
  if (!enter) return state;
  // P40: the checks are read in order against the state as the visit starts; the first that holds wins.
  const jumps = enter.jumps ?? [];
  const at = jumps.findIndex((jump) => conditionHolds(jump.when, state));
  const jump = jumps[at];
  if (jump) {
    state.forced = { from: state.sectionId, to: jump.to, because: jumpReasons(book, state, jumps.slice(0, at + 1)) };
    return state;
  }
  // P41: on arrival the steps apply in printed order, only when no jump holds; a held visit pays nothing.
  return enter.effects ? applyTracked(state, system, enter.effects) : state;
}

/**
 * P37, Skip with note: takes every enter jump that holds the player, in order, and notes each one
 * on the landing section. It is part of the turn that arrived, so Undo turn rewinds the skip too.
 * A loop of jumps stops on the section that would repeat, held as with Never skip.
 */
export function skipAhead(book: Book, system: SystemDef, state: GameState): GameState {
  let next = state;
  const seen = new Set<string>();
  while (next.forced && next.forced.from === next.sectionId && !seen.has(next.forced.to)) {
    const note = next.forced;
    seen.add(note.from);
    next = cloneState(next);
    next.skipped = [...next.skipped, note];
    next.sectionId = note.to;
    next.pending = null;
    // P42: a held visit took nothing, so what the arriving turn took lands with the player.
    next = enterSection(book, system, next, next.changed);
  }
  return next;
}

/** P37: the session with any held enter jump taken now, when the player chose Skip with note. */
export function withSkips(session: Session, book: Book, system: SystemDef, mode: SkipMode): Session {
  if (mode !== "note" || !session.state.forced) return session;
  return { bookId: session.bookId, state: skipAhead(book, system, session.state), undo: session.undo };
}

/** P37, Never skip: Continue → §N on a section whose enter jump applies. One undo step. */
export function takeJump(session: Session, book: Book, system: SystemDef): Session {
  const forced = session.state.forced;
  if (!forced || forced.from !== session.state.sectionId) throw new Error("There is no jump to take.");
  const state = cloneState(session.state);
  state.sectionId = forced.to;
  state.pending = null;
  return commit(session, arrive(book, system, state));
}

/**
 * P40: the checks named in an enter jump's reason, in order: what made each earlier check fail, then
 * the deciding check. A miss the deciding check already names is not named twice (§46's shape: "the box
 * is ticked and you don't have X"). A first-check hit names only that check.
 */
export function jumpReasons(book: Book, state: GameState, checks: readonly EnterJump[]): JumpReason[] {
  const last = checks[checks.length - 1];
  if (!last) return [];
  const deciding = conditionFacts(book, state, last.when, true);
  const same = (a: JumpReason, b: JumpReason) => a.kind === b.kind && a.id === b.id;
  const misses: JumpReason[] = [];
  for (const check of checks.slice(0, -1)) {
    for (const fact of conditionFacts(book, state, check.when, false)) {
      if (!deciding.some((entry) => same(entry, fact)) && !misses.some((entry) => same(entry, fact))) misses.push(fact);
    }
  }
  return [...misses, ...deciding];
}

/**
 * The keywords and boxes that make a condition come out as `value`, named as the book names them,
 * each with whether it is held now.
 */
function conditionFacts(book: Book, state: GameState, when: Condition, value: boolean): JumpReason[] {
  switch (when.op) {
    case "keyword":
      return [{ kind: "keyword", id: when.id, label: when.label ?? keywordLabel(book, when.id), held: conditionHolds(when, state) }];
    case "ticked":
      return [{ kind: "ticked", id: when.id, label: tickLabel(book, when.id), held: conditionHolds(when, state) }];
    case "not":
      return conditionFacts(book, state, when.condition, !value);
    case "all": {
      const parts = value ? when.conditions : when.conditions.filter((entry) => !conditionHolds(entry, state));
      return parts.flatMap((entry) => conditionFacts(book, state, entry, value));
    }
    default:
      return [{ kind: "other", id: "", label: "", held: value }];
  }
}

/** A keyword's printed name: from a condition or a step that gives it, else its id. */
export function keywordLabel(book: Book, id: string): string {
  for (const section of book.sections) {
    for (const condition of sectionConditions(section)) {
      const found = findKeyword(condition, id);
      if (found) return found;
    }
    for (const effect of sectionEffects(section)) {
      if (effect.op === "gainKeyword" && effect.id === id) return effect.label;
    }
  }
  return id;
}

/** A box's name from the step that ticks it, else its id. */
export function tickLabel(book: Book, id: string): string {
  for (const section of book.sections) {
    for (const effect of sectionEffects(section)) {
      if (effect.op === "tick" && effect.id === id) return effect.label;
    }
  }
  return id;
}

/**
 * P40: the boxes that can be ticked more than once (a tick step with `max` above 1). Every other box is
 * single-use and shows with no count.
 */
export function multiTicks(book: Book): Set<string> {
  const ids = new Set<string>();
  for (const section of book.sections) {
    for (const effect of sectionEffects(section)) if (effect.op === "tick" && (effect.max ?? 1) > 1) ids.add(effect.id);
  }
  return ids;
}

function findKeyword(condition: Condition, id: string): string {
  if (condition.op === "keyword") return condition.id === id && condition.label ? condition.label : "";
  if (condition.op === "not") return findKeyword(condition.condition, id);
  if (condition.op === "all") {
    for (const entry of condition.conditions) {
      const found = findKeyword(entry, id);
      if (found) return found;
    }
  }
  return "";
}

function sectionConditions(section: Section): Condition[] {
  const list: Condition[] = [];
  for (const jump of section.enter?.jumps ?? []) list.push(jump.when);
  for (const choice of section.choices ?? []) if (choice.when) list.push(choice.when);
  return list;
}

function sectionEffects(section: Section): Effect[] {
  return [
    ...(section.enter?.effects ?? []),
    ...(section.choices ?? []).flatMap((choice) => [
      ...(choice.effects ?? []),
      ...(choice.test?.success?.effects ?? []),
      ...(choice.test?.failure?.effects ?? []),
    ]),
    ...(section.test?.success?.effects ?? []),
    ...(section.test?.failure?.effects ?? []),
    ...(section.combat?.win?.effects ?? []),
  ];
}

/**
 * The adventure is over here (P33): a fight with no defeat section was lost, (P37) a test's Wound
 * took Vitality to 0, or (P39) the player took Vitality to 0 by hand on a Manual section.
 */
export function adventureOver(book: Book, state: GameState): boolean {
  const section = sectionMap(book).get(state.sectionId);
  return section !== undefined && (lostHere(section, state) || woundedOut(section, state) || fellByHand(section, state));
}

/** How the adventure ended on this section, for the game-over card. Null while it goes on. */
export function endedBy(book: Book, state: GameState): "fight" | "test-wound" | "manual" | null {
  const section = sectionMap(book).get(state.sectionId);
  if (!section) return null;
  if (lostHere(section, state)) return "fight";
  if (woundedOut(section, state)) return "test-wound";
  return fellByHand(section, state) ? "manual" : null;
}

/** P39: the adventure is won here. The section is an ending, so a reload shows the card again. */
export function adventureWon(book: Book, state: GameState): boolean {
  return sectionMap(book).get(state.sectionId)?.ending === "won";
}

/**
 * P39: Vitality at 0 on a Manual section, from a change the player made by hand. P41: or from a step on
 * arrival that lowers Vitality, such as "reduce your Talent and Vitality by N".
 */
function fellByHand(section: Section, state: GameState): boolean {
  const vitality = state.stats[VITALITY];
  if (vitality === undefined || vitality > 0) return false;
  return section.manual === true || section.byHand !== undefined || (!state.forced && arrivalWounds(section));
}

function arrivalWounds(section: Section): boolean {
  return (section.enter?.effects ?? []).some((effect) => effect.op === "adjustStat" && effect.stat === VITALITY && effect.by < 0);
}

/** P39: this section's fight has no single win destination and has been won here. */
export function fightWon(section: Section, state: GameState): boolean {
  return section.combat !== undefined && section.combat.then === undefined && fightFor(state, section.id)?.won === true;
}

function lostHere(section: Section, state: GameState): boolean {
  const combat = section.combat;
  if (!combat || combat.defeatSection !== undefined || state.pending) return false;
  const wound = state.stats[combat.wound.stat];
  return wound !== undefined && wound <= combat.wound.defeatAtOrBelow;
}

/** GNAT: Vitality at 0 ends the adventure (p. 8). */
const VITALITY = "vitality";

/**
 * P37: a test result's Wound took Vitality to 0 on this section. A test before a fight is left to
 * the fight, as in P35. While the roll is still held it is not over yet (see `woundHeld`).
 */
function woundedOut(section: Section, state: GameState): boolean {
  return woundAtZero(section, state) && !testHeldHere(section, state);
}

/**
 * P37: a stay-here Wound has taken Vitality to 0 but the roll is still held. The test card and
 * Fortune stay as on any held test; a re-roll that turns the fail into a pass takes the Wound back.
 * The choices wait, and taking the result (`acceptTest`) ends the adventure.
 */
export function woundHeld(book: Book, state: GameState): boolean {
  const section = sectionMap(book).get(state.sectionId);
  return section !== undefined && woundAtZero(section, state) && testHeldHere(section, state);
}

/**
 * A test on this section can Wound, and Vitality is at 0. The section's own test counts, and (P38) a
 * test started from one of its options, so a launched test's Wound ends the adventure the same way.
 */
function woundAtZero(section: Section, state: GameState): boolean {
  if (section.combat) return false;
  const tests = [section.test, ...choiceTests(section).map((choice) => choice.test)];
  const wounds = tests.some((test) =>
    [test?.success, test?.failure].some((branch) =>
      (branch?.effects ?? []).some((effect) => effect.op === "adjustStat" && effect.stat === VITALITY && effect.by < 0),
    ),
  );
  const vitality = state.stats[VITALITY];
  return wounds && vitality !== undefined && vitality <= 0;
}

function testHeldHere(section: Section, state: GameState): boolean {
  return state.pending?.kind === "test" && state.pending.sectionId === section.id;
}

export function undo(session: Session): Session {
  const previous = session.undo[session.undo.length - 1];
  if (!previous) return session;
  return {
    bookId: session.bookId,
    state: cloneState(previous),
    undo: session.undo.slice(0, -1),
  };
}

export function visibleChoices(section: Section, state: GameState): Choice[] {
  if (lostHere(section, state) || woundAtZero(section, state) || fellByHand(section, state) || state.forced || !choicesOpen(section, state)) return [];
  // P39: on a Manual section every option is open.
  if (section.manual) return [...(section.choices ?? [])];
  return (section.choices ?? []).filter((choice) => !choice.when || conditionHolds(choice.when, state, section));
}

/**
 * Choices beside a test stay open before the roll and after a result that stays here. A pass
 * that turns to a section must be taken, as a test pass always is. Any other held action closes them.
 */
export function choicesOpen(section: Section, state: GameState): boolean {
  const pending = state.pending;
  // P39: a fight whose win opens the choices keeps them closed until it is won.
  if (section.combat && section.combat.then === undefined) return !pending && fightWon(section, state);
  if (!pending) return true;
  // P37: while a Wound to 0 is held, the choices wait for the result to be taken or re-rolled.
  if (woundAtZero(section, state)) return false;
  if (pending.kind !== "test" || pending.sectionId !== section.id) return false;
  // P38: a held choice test leaves the options open only after a fail that stays here.
  const test = heldTestDef(section, pending);
  if (!test) return false;
  return resultBranch(test, pending.roll.success)?.to === undefined;
}

export function choose(session: Session, book: Book, system: SystemDef, choiceId: string): Session {
  const section = requireSection(book, session.state.sectionId);
  if (session.state.forced) throw new Error("This section's jump must be taken.");
  if (!choicesOpen(section, session.state)) throw new Error("Finish the current action before choosing.");
  const choice = visibleChoices(section, session.state).find((entry) => entry.id === choiceId);
  if (!choice) throw new Error("That choice is not available.");
  const to = choice.to;
  if (to === undefined) throw new Error("That option starts a test. Roll it instead.");
  const held = session.state.pending?.kind === "test" ? session.state.pending.roll : null;
  const state = cloneState(session.state);
  // A held test roll was settled here: its result effects are already on the sheet. Log the roll as it leaves.
  if (held) state.rolls = recordRoll(state, held);
  // P42: a choice's steps, such as an all-failed exit's lost Talent, are noted for the next Changed here.
  return commit(session, moveOn(book, system, state, choice.effects ?? [], to));
}

/** The branch a test result takes. Absent means it stays here with nothing to apply. */
export function resultBranch(test: TestDef, success: boolean): TestBranch | undefined {
  return success ? test.success : test.failure;
}

/**
 * Effects of a result that stays on the section. They apply when the roll settles. Before a fight
 * (P35) they wait until the player takes the result, which is when the fight opens.
 */
function stayEffects(section: Section, test: TestDef, success: boolean): Effect[] {
  if (section.combat) return [];
  const branch = resultBranch(test, success);
  return branch && branch.to === undefined ? (branch.effects ?? []) : [];
}

export function rollTest(session: Session, book: Book, system: SystemDef, rng: Rng, faces?: readonly number[]): Session {
  const section = requireSection(book, session.state.sectionId);
  const test = section.test;
  if (!test) throw new Error("This section has no test.");
  if (session.state.forced) throw new Error("This section's jump must be taken.");
  if (session.state.pending) throw new Error("Finish the current combat before rolling.");
  if (section.combat) {
    // A test before a fight: roll it, then take the result at once, as one turn.
    const taken = acceptTest(holdTestRoll(session, book, system, rng, faces), book, system);
    return { ...taken, undo: [...session.undo, cloneState(session.state)].slice(-UNDO_LIMIT) };
  }
  const parsed = parseDice(test.dice);
  const target = targetFor(test, session.state, system);
  const rolled = faces ? rollFaces(parsed, faces) : rollDice(parsed, rng);
  const success = skillTestSuccess(rolled.faces, rolled.total, target);
  const branch = resultBranch(test, success);
  const roll: RollRecord = {
    id: test.id,
    label: test.label,
    dice: test.dice,
    faces: rolled.faces,
    total: rolled.total,
    success,
  };
  if (branch?.to === undefined) {
    // The result stays here: hold the roll so a fail-only choice can open.
    const state = applyTracked(session.state, system, branch?.effects ?? []);
    state.pending = { kind: "test", sectionId: section.id, roll, selected: null };
    return commit(session, state);
  }
  return commit(session, takeResult(book, system, section, session.state, roll, branch.effects ?? [], branch.to));
}

/**
 * Rolls a skill test and keeps it on this section until the player takes the result. `skill` is the
 * player's pick on a two-skill test (P38); without it, the better skill is used.
 */
export function holdTestRoll(
  session: Session,
  book: Book,
  system: SystemDef,
  rng: Rng,
  faces?: readonly number[],
  skill?: string,
): Session {
  const section = requireSection(book, session.state.sectionId);
  const test = section.test;
  if (!test) throw new Error("This section has no test.");
  if (session.state.forced) throw new Error("This section's jump must be taken.");
  if (session.state.pending) throw new Error("Finish the current action before rolling.");
  if (fightTestResult(section, session.state) !== null) throw new Error("This test is already settled.");
  const picked = pickFor(test, session.state, system, skill);
  const roll = judgeTest(session, test, system, rng, faces, picked);
  // A result that stays here applies its effects now, so the sheet shows them while the player chooses.
  const state = applyTracked(session.state, system, stayEffects(section, test, roll.success));
  state.pending = { kind: "test", sectionId: section.id, roll, selected: null, ...(picked ? { skill: picked } : {}) };
  return commit(session, state);
}

/** The skill stored with a held roll: only a two-skill test stores its pick. */
function pickFor(test: TestDef, state: GameState, system: SystemDef, skill?: string): string | undefined {
  if (!test.skills) return undefined;
  return usedSkill(system, state.skills, test, skill);
}

/**
 * P38: the player picks a choice test. A held failed roll on another choice test settles now, so
 * Fortune on it ends: its roll is logged and its option stays closed for this visit. With nothing to
 * settle, the session is returned unchanged (opening a card is not a turn).
 */
export function startChoiceTest(session: Session, book: Book, choiceId: string): Session {
  const section = requireSection(book, session.state.sectionId);
  const choice = choiceTests(section).find((entry) => entry.id === choiceId);
  if (!choice) throw new Error("That option has no test.");
  const held = session.state.pending;
  if (!held || held.kind !== "test" || held.sectionId !== section.id || held.choiceId === choiceId) return session;
  if (held.choiceId === undefined || held.roll.success || woundAtZero(section, session.state)) throw new Error("Finish the current action before starting another test.");
  return commit(session, settleChoiceTest(session.state, section));
}

/** A held failed choice test, settled: logged, listed as failed, and no longer held. */
function settleChoiceTest(state: GameState, section: Section): GameState {
  const held = state.pending;
  const next = cloneState(state);
  if (!held || held.kind !== "test" || held.choiceId === undefined) return next;
  const failed = next.launched?.sectionId === section.id ? next.launched.failed : [];
  next.launched = { sectionId: section.id, failed: failed.includes(held.choiceId) ? failed : [...failed, held.choiceId] };
  next.rolls = recordRoll(next, held.roll);
  next.pending = null;
  return next;
}

/**
 * P38: rolls a choice's own test and holds it, as a section test is held. A pass, or a fail that names
 * a section, is taken with `acceptTest`. A fail with no section leaves the player here: that option is
 * closed for this visit and the others stay open. A held failed roll on another choice test settles first.
 */
export function rollChoiceTest(
  session: Session,
  book: Book,
  system: SystemDef,
  choiceId: string,
  rng: Rng,
  faces?: readonly number[],
  skill?: string,
): Session {
  const section = requireSection(book, session.state.sectionId);
  if (session.state.forced) throw new Error("This section's jump must be taken.");
  const choice = visibleChoices(section, session.state).find((entry) => entry.id === choiceId);
  const test = choice?.test;
  if (!choice || !test) throw new Error("That option has no test.");
  const started = startChoiceTest(session, book, choiceId);
  let state = started.state;
  if (state.pending) throw new Error("Finish the current action before rolling.");
  if (failedChoiceTests(section, state).has(choiceId)) throw new Error("This test has already failed. Choose another option.");
  const picked = pickFor(test, state, system, skill);
  const roll = judgeTest(started, test, system, rng, faces, picked);
  state = applyTracked(state, system, stayEffects(section, test, roll.success));
  state.pending = { kind: "test", sectionId: section.id, roll, selected: null, choiceId, ...(picked ? { skill: picked } : {}) };
  // Settling the earlier roll and this roll are one turn.
  return { bookId: session.bookId, state, undo: [...session.undo, cloneState(session.state)].slice(-UNDO_LIMIT) };
}

/** Chooses one die for the next Fortune spend. Choosing it again clears the choice. This is not an undo step. */
export function selectTestDie(session: Session, index: number): Session {
  const pending = session.state.pending;
  if (!pending || pending.kind !== "test") return session;
  if (!Number.isInteger(index) || index < 0 || index >= pending.roll.faces.length) return session;
  const selected = pending.selected === index ? null : index;
  const state = cloneState(session.state);
  state.pending = { ...pending, selected };
  return { bookId: session.bookId, state, undo: session.undo };
}

/** Spends the system's Fortune cost to replace one die on the held test. */
export function rerollTestDie(
  session: Session,
  book: Book,
  system: SystemDef,
  index: number,
  rng: Rng,
  face?: number,
): Session {
  const pending = session.state.pending;
  if (!pending || pending.kind !== "test" || pending.sectionId !== session.state.sectionId) {
    throw new Error("There is no test to reroll.");
  }
  const section = requireSection(book, pending.sectionId);
  const test = heldTestDef(section, pending);
  if (!test) throw new Error("This section has no test.");
  if (!Number.isInteger(index) || index < 0 || index >= pending.roll.faces.length) {
    throw new Error("That die is not in this roll.");
  }
  const fortune = session.state.stats[system.fortuneStat];
  if (fortune === undefined || fortune < system.fortuneRerollCost) throw new Error("Not enough Fortune.");
  const parsed = parseDice(test.dice);
  const nextFace = face === undefined ? rollDie(parsed.sides, rng) : face;
  const faces = pending.roll.faces.slice();
  faces[index] = nextFace;
  const rolled = rollFaces(parsed, faces);
  // P38: a re-roll keeps the skill picked for the roll.
  const success = skillTestSuccess(rolled.faces, rolled.total, targetFor(test, session.state, system, pending.skill));
  const spend: Effect = { op: "adjustStat", stat: system.fortuneStat, by: -system.fortuneRerollCost };
  let state =
    success === pending.roll.success
      ? applyEffects(session.state, system, [spend])
      : resettle(session, system, section, test, pending.roll.success, success);
  state.pending = {
    ...pending,
    selected: null,
    roll: { ...pending.roll, faces: rolled.faces, total: rolled.total, success },
  };
  return commit(session, state);
}

/** Takes the held test's pass or fail turn and clears the pending roll. */
export function acceptTest(session: Session, book: Book, system: SystemDef): Session {
  const pending = session.state.pending;
  if (!pending || pending.kind !== "test" || pending.sectionId !== session.state.sectionId) {
    throw new Error("There is no test to take.");
  }
  const section = requireSection(book, pending.sectionId);
  const test = heldTestDef(section, pending);
  if (!test) throw new Error("This section has no test.");
  const branch = resultBranch(test, pending.roll.success);
  if (pending.choiceId !== undefined) {
    if (branch?.to === undefined) {
      // P37 for a launched test: a stay-here Wound took Vitality to 0. Taking the result settles the
      // roll here (its effects are already on the sheet) and the adventure ends.
      if (!woundAtZero(section, session.state)) throw new Error("This result stays here. Choose another option.");
      return commit(session, settleChoiceTest(session.state, section));
    }
    // P38: a choice test's pass, or a fail that names a section, turns there.
    return commit(session, takeResult(book, system, section, session.state, pending.roll, branch.effects ?? [], branch.to));
  }
  if (section.combat?.afterTest && branch?.to === undefined) {
    // P35: the result opens the fight on this section. Its steps, such as a Wound or (P41) a price, apply
    // before round 1, when the result is taken.
    const state = applyTracked(session.state, system, branch?.effects ?? []);
    state.rolls = recordRoll(state, pending.roll);
    state.pending = null;
    state.fight = {
      sectionId: section.id,
      test: pending.roll.success ? "pass" : "fail",
      roll: pending.roll,
      ticked: fightFor(session.state, section.id)?.ticked ?? [],
    };
    return commit(session, beforeRoundOne(book, system, section, state));
  }
  if (branch?.to === undefined) {
    // P37: a stay-here Wound took Vitality to 0. Its effects are already on the sheet; taking the
    // result settles the roll here and the adventure ends.
    if (!woundAtZero(section, session.state)) throw new Error("This result stays here. Choose from the options.");
    const state = cloneState(session.state);
    state.rolls = recordRoll(state, pending.roll);
    state.pending = null;
    return commit(session, state);
  }
  return commit(session, takeResult(book, system, section, session.state, pending.roll, branch.effects ?? [], branch.to));
}

/**
 * A result that moves the player on: its steps apply, the roll is logged, and the player turns to `to`.
 * P37: a Wound that took Vitality to 0 ends the adventure here instead. P42: the steps are noted on
 * the landing section's Changed here, as "Talent −1".
 */
function takeResult(
  book: Book,
  system: SystemDef,
  section: Section,
  start: GameState,
  roll: RollRecord,
  effects: readonly Effect[],
  to: string,
): GameState {
  const state = cloneState(start);
  state.rolls = recordRoll(state, roll);
  state.pending = null;
  const wounded = applyTracked(state, system, effects);
  if (woundedOut(section, wounded)) return wounded;
  return moveOn(book, system, state, effects, to);
}

/**
 * P35: skips a test the section offers ("you can try"). It takes the fail result without a roll, so
 * the fight has no success modifier.
 */
export function skipTest(session: Session, book: Book, system: SystemDef): Session {
  const section = requireSection(book, session.state.sectionId);
  const test = section.test;
  if (!test?.optional || !section.combat?.afterTest) throw new Error("This test cannot be skipped.");
  if (session.state.forced) throw new Error("This section's jump must be taken.");
  if (session.state.pending) throw new Error("Finish the current action before skipping.");
  if (fightTestResult(section, session.state) !== null) throw new Error("This test is already settled.");
  const branch = test.failure;
  // P41: a skip takes the fail result, so its price is charged, as a fail would be.
  if (branch?.to !== undefined) return commit(session, moveOn(book, system, session.state, branch.effects ?? [], branch.to));
  const state = applyTracked(session.state, system, branch?.effects ?? []);
  state.fight = { sectionId: section.id, test: "skipped", ticked: fightFor(session.state, section.id)?.ticked ?? [] };
  return commit(session, beforeRoundOne(book, system, section, state));
}

/**
 * Ticks or clears one of the fight's own boxes, such as "I can cast a flight spell". Any one
 * ticked removes the fight's direct Advantage or Disadvantage. Boxes are set before round 1
 * only. Like choosing a die, this is not an undo step.
 */
export function tickFightBox(session: Session, book: Book, id: string, ticked: boolean): Session {
  const section = requireSection(book, session.state.sectionId);
  const box = section.combat?.unless?.find((entry) => entry.id === id);
  if (!box || session.state.pending || adventureOver(book, session.state) || fightWon(section, session.state)) return session;
  const current = fightFor(session.state, section.id);
  const list = (current?.ticked ?? []).filter((entry) => entry !== id);
  if (ticked) list.push(id);
  const state = cloneState(session.state);
  state.fight = { ...(current ?? { sectionId: section.id }), ticked: list };
  return { bookId: session.bookId, state, undo: session.undo };
}

/** A Wound taken before round 1 can end the fight before it starts. */
function beforeRoundOne(book: Book, system: SystemDef, section: Section, state: GameState): GameState {
  const combat = section.combat;
  if (!combat) return state;
  const wound = state.stats[combat.wound.stat];
  if (wound === undefined || wound > combat.wound.defeatAtOrBelow) return state;
  // With no defeat section the player stays here and the adventure is over (P33).
  if (combat.defeatSection === undefined) return state;
  state.sectionId = combat.defeatSection;
  return arrive(book, system, state);
}

/**
 * One fight round: Talent test at the passage penalty. A miss is one Wound. Vitality at the defeat
 * line ends the fight; otherwise it is won by finishing the rounds. Before the round is judged,
 * Disadvantage re-rolls the first 1 or 2, then a two-handed weapon re-rolls the first 6 (P35).
 */
export function rollCombatRound(session: Session, book: Book, system: SystemDef, rng: Rng): Session {
  const section = requireSection(book, session.state.sectionId);
  const combat = section.combat;
  if (!combat) throw new Error("This section has no combat.");
  if (adventureOver(book, session.state)) throw new Error("The adventure is over.");
  if (session.state.forced) throw new Error("This section's jump must be taken.");
  if (fightLocked(section, session.state)) throw new Error("Settle the test before the fight.");
  if (fightWon(section, session.state)) throw new Error("This combat is already over.");
  const completed = completedRounds(session.state.pending, section.id);
  if (completed >= combat.rounds) throw new Error("This combat is already over.");
  const parsed = parseDice(combat.dice);
  const faces = rollDice(parsed, rng).faces;
  const rerolls: DieReroll[] = [];
  if (edgeNow(section, session.state) === "disadvantage") autoReroll(faces, rerolls, (face) => face === 1 || face === 2, "disadvantage", parsed.sides, rng);
  // Scanned after Disadvantage, so a 6 that Disadvantage rolled is the first 6 too.
  if (session.state.weapon === "two-handed") autoReroll(faces, rerolls, (face) => face === 6, "two-handed", parsed.sides, rng);
  const roll = judgeRound(session.state, combat, faces, rerolls);
  const { state, carried } = resolveRound(session.state, section, combat, roll, system);
  return commit(session, state.sectionId === section.id ? state : arrive(book, system, state, carried));
}

/** Replaces the first die that `matches`, once, and notes it. The second result must be taken. */
function autoReroll(
  faces: number[],
  rerolls: DieReroll[],
  matches: (face: number) => boolean,
  by: RerollCause,
  sides: number,
  rng: Rng,
): void {
  const index = faces.findIndex(matches);
  if (index < 0) return;
  const from = faces[index] ?? 0;
  const to = rollDie(sides, rng);
  faces[index] = to;
  rerolls.push({ index, from, to, by });
}

function judgeRound(start: GameState, combat: CombatDef, faces: readonly number[], rerolls: readonly DieReroll[]): RollRecord {
  const rolled = rollFaces(parseDice(combat.dice), faces);
  const stat = start.stats[combat.stat];
  if (stat === undefined) throw new Error(`Missing stat ${combat.stat}`);
  // P39: keyword bonuses count the keywords held as the round is rolled, as on a test (P38).
  const bonus = keywordTerms(combat, start.keywords).reduce((sum, term) => sum + (term.held ? term.amount : 0), 0);
  return {
    id: combat.id,
    label: combat.label,
    dice: combat.dice,
    faces: rolled.faces,
    total: rolled.total,
    success: rolled.total <= stat + (combat.modifier ?? 0) + bonus,
    ...(rerolls.length > 0 ? { rerolls: rerolls.map((entry) => ({ ...entry })) } : {}),
  };
}

/**
 * Applies a round's roll to the state before that round. Every Fortune re-roll noted on the roll is
 * paid here, so a round can be judged again from the same start after another re-roll. P42: `carried`
 * is what the round's first-Wound steps took, when the round also moves the player on.
 */
function resolveRound(
  start: GameState,
  section: Section,
  combat: CombatDef,
  roll: RollRecord,
  system: SystemDef,
): { state: GameState; carried: ChangedHere | null } {
  const fortunes = (roll.rerolls ?? []).filter((entry) => entry.by === "fortune").length;
  let state = cloneState(start);
  if (fortunes > 0) {
    state = applyEffects(state, system, [{ op: "adjustStat", stat: system.fortuneStat, by: -system.fortuneRerollCost * fortunes }]);
  }
  state.rolls = recordRoll(state, roll);
  const nextRound = completedRounds(start.pending, section.id) + 1;
  let carried: ChangedHere | null = null;
  if (!roll.success) {
    const woundStep: Effect = { op: "adjustStat", stat: combat.wound.stat, by: -combat.wound.amount };
    const wounded = applyEffects(state, system, [woundStep]);
    const left = wounded.stats[combat.wound.stat];
    const fight = fightFor(state, section.id);
    const hook = combat.onFirstWound?.effects ?? [];
    // P42: the first Wound in a poison fight also takes its steps, after the Wound, and only if the
    // player survives it. Later Wounds in the same fight take nothing more.
    if (hook.length > 0 && !fight?.firstWound && left !== undefined && left > combat.wound.defeatAtOrBelow) {
      const fresh = cloneState(state);
      fresh.changed = null;
      const taken = applyTracked(fresh, system, [woundStep, ...hook]);
      const own = taken.changed ?? emptyChanged(section.id);
      if (!own.notes.includes("poisonedByFirstWound")) own.notes.push("poisonedByFirstWound");
      carried = own;
      const before = state.changed && state.changed.sectionId === section.id ? state.changed : null;
      taken.changed = joinChanged(before, own);
      taken.fight = {
        ...(fight ?? { sectionId: section.id, ticked: [] }),
        firstWound: { round: nextRound, talent: (taken.stats.talent ?? 0) - (state.stats.talent ?? 0), before },
      };
      state = taken;
    } else state = wounded;
  }
  const wound = state.stats[combat.wound.stat];
  if (wound !== undefined && wound <= combat.wound.defeatAtOrBelow) {
    // With no defeat section, the player stays here and the adventure is over.
    state.sectionId = combat.defeatSection ?? section.id;
    state.pending = null;
  } else if (nextRound >= combat.rounds) {
    // P37: a win's steps, such as a ticked box, apply as the fight is won, in the same turn.
    state = applyEffects(state, system, combat.win?.effects ?? []);
    state.pending = null;
    if (combat.then !== undefined) state.sectionId = combat.then;
    else {
      // P39: the win stays here, marked, and opens the section's choices.
      state.fight = { ...(fightFor(state, section.id) ?? { sectionId: section.id, ticked: [] }), won: true };
    }
  } else {
    const pending: PendingCombat = { kind: "combat", sectionId: section.id, round: nextRound };
    state.pending = pending;
  }
  return { state, carried: state.sectionId === section.id ? null : carried };
}

/** P42: two Changed here records on one visit, joined: amounts added, flags and lists kept in order. */
function joinChanged(first: ChangedHere | null, second: ChangedHere): ChangedHere {
  if (!first) return structuredClone(second);
  const joined = structuredClone(first);
  joined.gold += second.gold;
  joined.talent += second.talent;
  joined.vitality += second.vitality;
  if (second.short) joined.short = second.short;
  if (second.talentFloor) joined.talentFloor = true;
  if (second.talentCeiling) joined.talentCeiling = true;
  if (second.vitalityCeiling) joined.vitalityCeiling = true;
  for (const stat of ["talent", "vitality"] as const) {
    const given = stat === "talent" ? "talentGiven" : "vitalityGiven";
    const more = second[given];
    if (more !== undefined) joined[given] = Math.max(0, first[stat]) + more;
    else if (joined[given] !== undefined && second[stat] > 0) joined[given] += second[stat];
  }
  if (second.talentAsked !== undefined) joined.talentAsked = Math.max(0, -first.talent) + second.talentAsked;
  else if (joined.talentAsked !== undefined && second.talent < 0) joined.talentAsked += -second.talent;
  joined.items.push(...second.items);
  for (const note of second.notes) if (!joined.notes.includes(note)) joined.notes.push(note);
  return joined;
}

/**
 * The state before the current round, rebuilt from a state in the middle of the fight: the round's
 * roll comes off the log, its Wound and Fortune spends are given back, and the round count steps back.
 */
export function combatRoundStart(session: Session, book: Book, system: SystemDef): GameState {
  const section = requireSection(book, session.state.sectionId);
  const combat = section.combat;
  const pending = session.state.pending;
  if (!combat || !pending || pending.kind !== "combat" || pending.sectionId !== section.id) {
    throw new Error("There is no fight round to reroll.");
  }
  const lastIndex = lastCombatRoll(session.state.rolls, combat.id);
  const last = session.state.rolls[lastIndex];
  if (!last) throw new Error("There is no fight round to reroll.");
  let state = cloneState(session.state);
  state.rolls = state.rolls.filter((_, index) => index !== lastIndex);
  const fortunes = (last.rerolls ?? []).filter((entry) => entry.by === "fortune").length;
  const giveBack: Effect[] = [];
  if (fortunes > 0) giveBack.push({ op: "adjustStat", stat: system.fortuneStat, by: system.fortuneRerollCost * fortunes });
  if (!last.success) giveBack.push({ op: "adjustStat", stat: combat.wound.stat, by: combat.wound.amount });
  state = applyEffects(state, system, giveBack);
  // P42: the round took the fight's first-Wound steps: give back the Talent, and the record before them.
  const fight = fightFor(state, section.id);
  const first = fight?.firstWound;
  if (fight && first && first.round === pending.round) {
    if (first.talent !== 0) state = applyEffects(state, system, [{ op: "adjustStat", stat: "talent", by: -first.talent }]);
    state.changed = first.before;
    const { firstWound: _taken, ...rest } = fight;
    state.fight = rest;
  }
  state.pending = pending.round > 1 ? { kind: "combat", sectionId: section.id, round: pending.round - 1 } : null;
  return state;
}

/**
 * Re-rolls one die on the current fight round: with Fortune (it costs the system's Fortune cost) or
 * with Advantage (free, once per round, and after Fortune). The second result must be taken. Earlier
 * rounds stay as they were. Fortune may re-roll a die Disadvantage already replaced.
 */
export function rerollCombatDie(
  session: Session,
  book: Book,
  system: SystemDef,
  index: number,
  rng: Rng,
  face?: number,
  by: "fortune" | "advantage" = "fortune",
): Session {
  const section = requireSection(book, session.state.sectionId);
  const combat = section.combat;
  if (!combat) throw new Error("This section has no combat.");
  const pending = session.state.pending;
  if (!pending || pending.kind !== "combat" || pending.sectionId !== section.id) {
    throw new Error("There is no fight round to reroll.");
  }
  const last = session.state.rolls[lastCombatRoll(session.state.rolls, combat.id)];
  if (!last) throw new Error("There is no fight round to reroll.");
  const start = combatRoundStart(session, book, system);
  const roll = rerolledRound(section, combat, start, session.state, last, system, index, rng, face, by);
  const { state, carried } = resolveRound(start, section, combat, roll, system);
  return commit(session, state.sectionId === section.id ? state : arrive(book, system, state, carried));
}

/**
 * The same re-roll on a round that has just ended the fight, while the player has not yet taken the
 * turn it gives (the held "Fight over" step). `start` is the state before that round. The result
 * keeps the held session's undo steps, as taking the turn would.
 */
export function rerollFinalRound(
  held: Session,
  start: GameState,
  book: Book,
  system: SystemDef,
  index: number,
  rng: Rng,
  face?: number,
  by: "fortune" | "advantage" = "fortune",
): Session {
  const section = requireSection(book, start.sectionId);
  const combat = section.combat;
  if (!combat) throw new Error("This section has no combat.");
  const last = held.state.rolls[lastCombatRoll(held.state.rolls, combat.id)];
  if (!last) throw new Error("There is no fight round to reroll.");
  const roll = rerolledRound(section, combat, start, start, last, system, index, rng, face, by);
  const { state, carried } = resolveRound(start, section, combat, roll, system);
  return { bookId: held.bookId, state: state.sectionId === section.id ? state : arrive(book, system, state, carried), undo: held.undo };
}

/** Checks a Fortune or Advantage re-roll and returns the round's roll with that die replaced. */
function rerolledRound(
  section: Section,
  combat: CombatDef,
  start: GameState,
  now: GameState,
  last: RollRecord,
  system: SystemDef,
  index: number,
  rng: Rng,
  face: number | undefined,
  by: "fortune" | "advantage",
): RollRecord {
  if (!Number.isInteger(index) || index < 0 || index >= last.faces.length) throw new Error("That die is not in this round.");
  // Advantage comes after any other re-roll, so once it is spent the round is closed to Fortune too.
  if (advantageUsed(last)) throw new Error("Advantage was already used this round.");
  if (by === "advantage") {
    if (edgeNow(section, start) !== "advantage") throw new Error("This fight has no Advantage.");
  } else {
    const spentHere = (last.rerolls ?? []).filter((entry) => entry.by === "fortune").length * system.fortuneRerollCost;
    const fortune = Math.min(now.stats[system.fortuneStat] ?? 0, (start.stats[system.fortuneStat] ?? 0) - spentHere);
    if (fortune < system.fortuneRerollCost) throw new Error("Not enough Fortune.");
  }
  const parsed = parseDice(combat.dice);
  const nextFace = face === undefined ? rollDie(parsed.sides, rng) : face;
  const faces = last.faces.slice();
  const from = faces[index] ?? 0;
  faces[index] = nextFace;
  return judgeRound(start, combat, faces, [...(last.rerolls ?? []), { index, from, to: nextFace, by }]);
}

/**
 * A Fortune re-roll turned a pass into a fail or back. Takes off the effects the old result put
 * on the sheet and puts on the new result's, then spends the Fortune. The sheet as it was before
 * the roll is the newest undo step with no held action; the Fortune spent on earlier re-rolls is
 * carried over. Without that step, only stat changes can be reversed, as a fight re-roll does.
 */
function resettle(session: Session, system: SystemDef, section: Section, test: TestDef, was: boolean, now: boolean): GameState {
  const before = stayEffects(section, test, was);
  const after = stayEffects(section, test, now);
  const fortune = system.fortuneStat;
  const cost = system.fortuneRerollCost;
  // P41: the new result's steps are noted on Changed here, so a flip swaps the change.
  if (before.length === 0) {
    return applyTracked(applyEffects(session.state, system, [{ op: "adjustStat", stat: fortune, by: -cost }]), system, after);
  }
  let rerolls = 0;
  for (let index = session.undo.length - 1; index >= 0; index -= 1) {
    const earlier = session.undo[index];
    if (!earlier) break;
    if (earlier.pending === null && earlier.sectionId === session.state.sectionId) {
      const base = cloneState(earlier);
      const spent = cost * (rerolls + 1);
      return applyTracked(applyEffects(base, system, [{ op: "adjustStat", stat: fortune, by: -spent }]), system, after);
    }
    // Only re-rolls of this same roll count. A settled roll on another choice test (P38) ends the run.
    const current = session.state.pending;
    if (earlier.pending?.kind !== "test" || current?.kind !== "test" || earlier.pending.choiceId !== current.choiceId) break;
    rerolls += 1;
  }
  const undoStats: Effect[] = before.flatMap((effect) =>
    effect.op === "adjustStat" || effect.op === "adjustGold" ? [{ ...effect, by: -effect.by }] : [],
  );
  const reversed = applyEffects(session.state, system, [...undoStats, { op: "adjustStat", stat: fortune, by: -cost }]);
  reversed.changed = null;
  return applyTracked(reversed, system, after);
}

function lastCombatRoll(rolls: readonly RollRecord[], combatId: string): number {
  for (let index = rolls.length - 1; index >= 0; index -= 1) {
    if (rolls[index]?.id === combatId) return index;
  }
  return -1;
}

/** P39: the stats and pouch a player may change by hand on a Manual section. */
export type SheetValue = "talent" | "vitality" | "gold";

/** P39: the lowest and highest a hand change may take a value to. Gold has no ceiling. */
export function sheetBounds(system: SystemDef, state: GameState, what: SheetValue): { min: number; max: number } {
  if (what === "gold") return { min: 0, max: Number.MAX_SAFE_INTEGER };
  const def = system.stats.find((stat) => stat.id === what);
  if (!def) throw new Error(`Unknown stat ${what}`);
  return { min: def.min, max: Math.min(def.max, state.maxima[what] ?? def.max) };
}

export function sheetValue(state: GameState, what: SheetValue): number {
  return what === "gold" ? state.gold : (state.stats[what] ?? 0);
}

/**
 * P39, Adjust your sheet: one step of Talent, Vitality or Gold, by hand, on a Manual section. The first
 * change on a visit is a turn (one undo step); later changes on the same visit edit that step, so
 * Undo turn takes back every change made here. Vitality at 0 ends the adventure (`adventureOver`).
 */
export function adjustSheet(session: Session, book: Book, system: SystemDef, what: SheetValue, by: 1 | -1): Session {
  const section = requireSection(book, session.state.sectionId);
  // P42: so does a section whose change is Not applied yet.
  if (!section.manual && !section.byHand) throw new Error("Only a Manual section changes the sheet by hand.");
  if (adventureOver(book, session.state)) throw new Error("The adventure is over.");
  const bounds = sheetBounds(system, session.state, what);
  const now = sheetValue(session.state, what);
  const next = Math.min(bounds.max, Math.max(bounds.min, now + by));
  if (next === now) return session;
  const state = cloneState(session.state);
  if (what === "gold") state.gold = next;
  else state.stats[what] = next;
  const editing = session.state.edits?.sectionId === section.id;
  if (editing) return { bookId: session.bookId, state, undo: session.undo };
  const from = session.state;
  state.edits = { sectionId: section.id, from: { talent: sheetValue(from, "talent"), vitality: sheetValue(from, "vitality"), gold: from.gold } };
  return commit(session, state);
}

export function currentSection(book: Book, session: Session): Section {
  return requireSection(book, session.state.sectionId);
}

function judgeTest(
  session: Session,
  test: TestDef,
  system: SystemDef,
  rng: Rng,
  faces?: readonly number[],
  skill?: string,
): RollRecord {
  const parsed = parseDice(test.dice);
  const rolled = faces ? rollFaces(parsed, faces) : rollDice(parsed, rng);
  return {
    id: test.id,
    label: test.label,
    dice: test.dice,
    faces: rolled.faces,
    total: rolled.total,
    // The target counts the keywords held now, as the dice are rolled (P38).
    success: skillTestSuccess(rolled.faces, rolled.total, targetFor(test, session.state, system, skill)),
  };
}

function completedRounds(pending: PendingAction | null, sectionId: string): number {
  if (!pending) return 0;
  if (pending.kind !== "combat" || pending.sectionId !== sectionId) {
    throw new Error("A different action is still in progress.");
  }
  return pending.round;
}

function commit(session: Session, state: GameState): Session {
  return {
    bookId: session.bookId,
    state,
    undo: [...session.undo, cloneState(session.state)].slice(-UNDO_LIMIT),
  };
}

function requireSection(book: Book, sectionId: string): Section {
  const section = sectionMap(book).get(sectionId);
  if (!section) throw new Error(`Unknown section ${sectionId}`);
  return section;
}
