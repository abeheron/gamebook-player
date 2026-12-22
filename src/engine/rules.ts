import { rollDice, rollDie, rollFaces, parseDice, type Rng } from "./dice";
import { skillTestSuccess } from "./test-result";
import { keywordTerms, testTarget as targetFor, usedSkill } from "./target";
import { choiceTests, failedChoiceTests, heldTestDef } from "./launched";
import { applyEffects, applyLive, applyTracked, cloneState, conditionHolds, emptyChanged, initialSession, moreFor, recordRoll, spellCastPending } from "./state";
import { ARMOUR_RATING, armourWoundCount, canIgnore, effectiveStat, fromBase, sheetBase, withIgnored } from "./armour";
import { advantageUsed, edgeNow, fightFor, fightLocked, fightTestResult } from "./fight-edge";
import { sectionMap } from "../format/validate";
import { checkersChoiceOpen, logCheckers } from "./checkers";
import { addedWeight, countOf, removeFromSheet, roomNeeded, waysOnBlock, type RoomNeed } from "./items";
import type {
  ArmourKind,
  Book,
  ChangedHere,
  Character,
  Choice,
  CombatDef,
  Condition,
  DieCase,
  DieReroll,
  DieRollState,
  Effect,
  EnterJump,
  Offer,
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
 * P42: the steps of a turn that moves the player on, such as a choice's price, then the arrival. P43: the
 * landing section's Changed here no longer repeats them; a test result's steps are already applied, live,
 * on the section that caused them.
 */
function moveOn(book: Book, system: SystemDef, state: GameState, effects: readonly Effect[], to: string): GameState {
  const taken = applyLive(state, system, withIgnored(effects, []));
  taken.sectionId = to;
  taken.pending = null;
  return arrive(book, system, taken);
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
  // P43: Pay here, spell boxes and a series test belong to the visit.
  state.paid = null;
  state.cast = null;
  state.series = null;
  // P44: takes, drops, a meal and picks are reported on the visit that made them.
  state.here = null;
  // P47: a new visit starts unrolled.
  state.dieRoll = null;
  // P48: a new visit starts unrolled on a die table too.
  state.dieTableRoll = null;
  // P49: spell casting state belongs to the visit.
  state.spellCast = null;
  // P50: this visit's checkers game belongs to the visit; the gross wins stay for the adventure.
  state.checkers = null;
  // P43: a lasting change ends on arriving at a section it names, before anything else here.
  const ending = state.lasting.filter((entry) => Array.isArray(entry.endsAt) && entry.endsAt.includes(state.sectionId));
  if (ending.length > 0) {
    state.lasting = state.lasting.filter((entry) => !ending.includes(entry));
    const changed = state.changed ?? emptyChanged(state.sectionId);
    const more = moreFor(changed);
    more.ended = [...(more.ended ?? []), ...ending.map((entry) => ({ stat: entry.stat, by: entry.by }))];
    state.changed = changed;
  }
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
  return takesVitality(section.enter?.effects ?? []);
}

/** A step that lowers Vitality: a Wound (P43) or a plain loss. */
function takesVitality(effects: readonly Effect[]): boolean {
  return effects.some((effect) => effect.op === "wound" || (effect.op === "adjustStat" && effect.stat === VITALITY && effect.by < 0));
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
  // P43: a series test's Wounds count once every test is taken.
  const series = section.seriesTest !== undefined && seriesDone(section, state);
  const wounds = series || tests.some((test) => [test?.success, test?.failure].some((branch) => takesVitality(branch?.effects ?? [])));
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

export function visibleChoices(section: Section, state: GameState, system?: SystemDef): Choice[] {
  if (lostHere(section, state) || woundAtZero(section, state) || fellByHand(section, state) || state.forced || !choicesOpen(section, state)) return [];
  // P44: a required Take, an either-or loss or a lowered limit mutes every way on.
  if (system && waysOnBlock(system, section, state)) return [];
  // P39: on a Manual section every option is open.
  if (section.manual) return [...(section.choices ?? [])];
  return (section.choices ?? []).filter((choice) => (!choice.when || conditionHolds(choice.when, state, section)) && woundChoiceOpen(section, state, choice) && checkersChoiceOpen(section, state, choice));
}

/**
 * P43: on a fight whose first Wound ends it (`onWound.turnTo`), the Wound's choice opens only after that
 * Wound, and the win's choices only after a win.
 */
export function woundChoiceOpen(section: Section, state: GameState, choice: Choice): boolean {
  const turnTo = section.combat?.onWound?.turnTo;
  if (turnTo === undefined) return true;
  const ended = fightWoundEnded(section, state);
  return choice.to === turnTo ? ended : !ended;
}

/** P43: the first Wound ended this section's fight (`onWound.turnTo`), and the player is still alive. */
export function fightWoundEnded(section: Section, state: GameState): boolean {
  return section.combat?.onWound?.turnTo !== undefined && fightFor(state, section.id)?.woundEnded !== undefined && !state.pending;
}

/**
 * Choices beside a test stay open before the roll and after a result that stays here. A pass
 * that turns to a section must be taken, as a test pass always is. Any other held action closes them.
 */
export function choicesOpen(section: Section, state: GameState): boolean {
  const pending = state.pending;
  // P49: while a failed spell cast waits for Fortune or Destroy / Keep, the choices wait.
  if (spellCastPending(state)) return false;
  // P39: a fight whose win opens the choices keeps them closed until it is won. P43: or a Wound ends it.
  if (section.combat && section.combat.then === undefined) return !pending && (fightWon(section, state) || fightWoundEnded(section, state) || obstacleCleared(section, state));
  // P43: a series test's choices wait for every test.
  if (section.seriesTest && !seriesDone(section, state)) return false;
  // P47: a die roll's choices wait until its result is applied.
  if (section.dieRoll && !dieRollApplied(section, state)) return false;
  if (!pending) return true;
  // P37: while a Wound to 0 is held, the choices wait for the result to be taken or re-rolled.
  if (woundAtZero(section, state)) return false;
  if (pending.kind !== "test" || pending.sectionId !== section.id) return false;
  // P38: a held choice test leaves the options open only after a fail that stays here.
  const test = heldTestDef(section, pending);
  if (!test) return false;
  return resultBranch(test, pending.roll.success)?.to === undefined;
}

/**
 * `force` is dev mode's Flag this (P44): every choice in the section is open for the test run, whatever its
 * condition. Steps the choice takes take only what the sheet holds.
 */
export function choose(session: Session, book: Book, system: SystemDef, choiceId: string, force = false): Session {
  const section = requireSection(book, session.state.sectionId);
  if (session.state.forced) throw new Error("This section's jump must be taken.");
  if (!choicesOpen(section, session.state)) throw new Error("Finish the current action before choosing.");
  if (waysOnBlock(system, section, session.state)) throw new Error("Take the items first.");
  const choice = (force ? (section.choices ?? []).filter((entry) => !entry.test && woundChoiceOpen(section, session.state, entry) && checkersChoiceOpen(section, session.state, entry)) : visibleChoices(section, session.state, system)).find((entry) => entry.id === choiceId);
  if (!choice) throw new Error("That choice is not available.");
  const to = choice.to;
  if (to === undefined) throw new Error("That option starts a test. Roll it instead.");
  // P48: a die-table choice is only taken when the roll opens it.
  if (!dieTableChoiceOpen(section, session.state, choice.id)) throw new Error("The die table does not open that way.");
  const held = session.state.pending?.kind === "test" ? session.state.pending.roll : null;
  const state = cloneState(session.state);
  // A held test roll was settled here: its result effects are already on the sheet. Log the roll as it leaves.
  if (held) state.rolls = recordRoll(state, held);
  // P50: a held checkers game is settled here too.
  logCheckers(state);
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

/**
 * P43: a result's steps, applied as soon as the result is final on this section, whether it stays here or
 * moves on. Before a fight (P35) they still wait for the result to be taken.
 */
export function liveEffects(section: Section, test: TestDef, success: boolean, margin = 0): Effect[] {
  if (section.combat) return [];
  const loss: Effect[] = !success && test.marginLoss && margin > 0 ? [{ op: "adjustStat", stat: test.marginLoss, by: -Math.min(20, margin) }] : [];
  return [...loss, ...(resultBranch(test, success)?.effects ?? [])];
}

/** P44, §489's shape: how far a roll is above its target, for a fail that costs one per number. */
export function testMargin(test: TestDef, roll: Pick<RollRecord, "total" | "success">, state: GameState, system: SystemDef, skill?: string): number {
  if (!test.marginLoss || roll.success) return 0;
  return Math.max(0, roll.total - targetFor(test, state, system, skill));
}

/** P43: a result's steps on the sheet, with the Wounds the player ignores with armour. Not on Changed here. */
function applyResult(state: GameState, system: SystemDef, effects: readonly Effect[], ignored: readonly number[]): GameState {
  return applyLive(state, system, withIgnored(effects, ignored));
}

export function rollTest(session: Session, book: Book, system: SystemDef, rng: Rng, faces?: readonly number[]): Session {
  const section = requireSection(book, session.state.sectionId);
  // P49: a failed spell cast is settled before the section's own roll.
  if (spellCastPending(session.state)) throw new Error("Finish the spell cast above first.");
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
  // P49: a failed spell cast is settled before the section's own roll.
  if (spellCastPending(session.state)) throw new Error("Finish the spell cast above first.");
  const test = section.test;
  if (!test) throw new Error("This section has no test.");
  if (session.state.forced) throw new Error("This section's jump must be taken.");
  if (session.state.pending) throw new Error("Finish the current action before rolling.");
  if (fightTestResult(section, session.state) !== null) throw new Error("This test is already settled.");
  const picked = pickFor(test, session.state, system, skill);
  const roll = judgeTest(session, test, system, rng, faces, picked);
  // P43: the result's steps apply now, so the card and the sheet show them while the result is held.
  const state = applyResult(session.state, system, liveEffects(section, test, roll.success, testMargin(test, roll, session.state, system, picked)), []);
  state.pending = { kind: "test", sectionId: section.id, roll, selected: null, ...(picked ? { skill: picked } : {}), ...(section.combat ? {} : { base: sheetBase(session.state), ignored: [] }) };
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
  const base = sheetBase(state);
  state = applyResult(state, system, liveEffects(section, test, roll.success), []);
  state.pending = { kind: "test", sectionId: section.id, roll, selected: null, choiceId, ...(picked ? { skill: picked } : {}), base, ignored: [] };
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
  // P48, §24: once the die table below the test is rolled, the test's result stands.
  if (dieTableHere(section, session.state)) throw new Error("The die table is rolled; the test's result stands.");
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
  const same = success === pending.roll.success;
  let state: GameState;
  const margin = test.marginLoss ? Math.max(0, success ? 0 : rolled.total - targetFor(test, session.state, system, pending.skill)) : 0;
  const was = test.marginLoss ? Math.max(0, pending.roll.success ? 0 : pending.roll.total - targetFor(test, session.state, system, pending.skill)) : 0;
  if (pending.base) {
    // P43: a flip works the result's steps out again from the sheet before them; toggles start off. P44: so does a
    // new margin on a fail that costs one per number.
    const spent = applyEffects(session.state, system, [spend]);
    state = same && margin === was ? spent : applyResult(fromBase(spent, pending.base, system.fortuneStat), system, liveEffects(section, test, success, margin), []);
  } else state = same ? applyEffects(session.state, system, [spend]) : resettle(session, system, section, test, pending.roll.success, success);
  state.pending = {
    ...pending,
    selected: null,
    roll: { ...pending.roll, faces: rolled.faces, total: rolled.total, success },
    ...(pending.base && (!same || margin !== was) ? { ignored: [] } : {}),
  };
  return commit(session, state);
}

/**
 * P43: Ignore this Wound with armour, on or off, for one Wound of the held result (by its order among the
 * result's Wounds armour can ignore). The steps are worked out again from the sheet before them. Like
 * choosing a die, this is not an undo step: the turn commits it.
 */
export function toggleTestWound(session: Session, book: Book, system: SystemDef, index: number, on: boolean): Session {
  const pending = session.state.pending;
  if (!pending || pending.kind !== "test" || pending.sectionId !== session.state.sectionId || !pending.base) throw new Error("There is no result to change.");
  const section = requireSection(book, pending.sectionId);
  const test = heldTestDef(section, pending);
  if (!test) throw new Error("This section has no test.");
  const effects = liveEffects(section, test, pending.roll.success, testMargin(test, pending.roll, fromBase(session.state, pending.base, system.fortuneStat), system, pending.skill));
  if (!Number.isInteger(index) || index < 0 || index >= armourWoundCount(effects)) throw new Error("There is no such Wound.");
  const was = pending.ignored ?? [];
  const ignored = on ? [...new Set([...was, index])].sort((a, b) => a - b) : was.filter((entry) => entry !== index);
  if (on && ignored.length > (pending.base.armour?.left ?? 0)) throw new Error("Your armour has no protection left.");
  const state = applyResult(fromBase(session.state, pending.base, system.fortuneStat), system, effects, ignored);
  state.pending = { ...pending, ignored };
  return { bookId: session.bookId, state, undo: session.undo };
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
    // P38: a choice test's pass, or a fail that names a section, turns there. P43: its steps are already applied.
    return commit(session, takeResult(book, system, section, session.state, pending.roll, pending.base ? [] : (branch.effects ?? []), branch.to));
  }
  if (section.combat?.afterTest && branch?.to === undefined) {
    // P35: the result opens the fight on this section. Its steps, such as a Wound or (P41) a price, apply
    // before round 1, when the result is taken.
    // P43: not on Changed here; the card says what the result did.
    const state = applyLive(session.state, system, withIgnored(branch?.effects ?? [], []));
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
  return commit(session, takeResult(book, system, section, session.state, pending.roll, pending.base ? [] : (branch.effects ?? []), branch.to));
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
  const wounded = applyLive(state, system, withIgnored(effects, []));
  if (woundedOut(section, wounded)) return wounded;
  return moveOn(book, system, state, effects, to);
}

/**
 * P49, §572's shape: a failed climb that may be tried again. The held fail is logged (its lost Talent stays) and the
 * test is open again. One undo step.
 */
export function retryRepeatableTest(session: Session, book: Book): Session {
  const section = requireSection(book, session.state.sectionId);
  if (!section.test?.repeatable) return session;
  const pending = session.state.pending;
  if (pending?.kind !== "test" || pending.sectionId !== section.id || pending.choiceId !== undefined || pending.roll.success) return session;
  if (spellCastPending(session.state)) return session;
  const next = cloneState(session.state);
  next.rolls = recordRoll(next, pending.roll);
  next.pending = null;
  return commit(session, next);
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
  const state = applyLive(session.state, system, withIgnored(branch?.effects ?? [], []));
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
  // P49: a failed spell cast is settled before the section's own roll.
  if (spellCastPending(session.state)) throw new Error("Finish the spell cast above first.");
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
  if (fightFor(session.state, section.id)?.hookDue !== undefined) throw new Error("Take the test for this Wound first.");
  if (section.obstacle && !obstacleFight(section, session.state)) throw new Error("This fight is not needed now.");
  if (waysOnBlock(system, section, session.state)) throw new Error("Take the items first.");
  const roll = judgeRound(session.state, combat, faces, rerolls, system, noWeaponPenalty(section, session.state));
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

/**
 * P44: −1 on every round while Weapon is None, unless the fight's own penalty already counts it (§421, §361) or
 * dev mode flagged this fight's No weapon line.
 */
export function noWeaponPenalty(section: Section, state: GameState): number {
  const combat = section.combat;
  if (!combat || state.weapon !== null || combat.unarmed) return 0;
  return fightFor(state, section.id)?.devArmed ? 0 : -1;
}

/** P44, dev mode: Flag this on the fight card's No weapon line. This fight is played without the −1. Not an undo step. */
export function flagNoWeapon(session: Session, book: Book): Session {
  const section = requireSection(book, session.state.sectionId);
  if (!section.combat || session.state.weapon !== null) return session;
  const state = cloneState(session.state);
  state.fight = { ...(fightFor(state, section.id) ?? { sectionId: section.id, ticked: [] }), devArmed: true };
  return { bookId: session.bookId, state, undo: session.undo };
}

/** P44, §563's shape: the obstacle is cleared by the spell box or a passed item test. */
export function obstacleCleared(section: Section, state: GameState): boolean {
  const obstacle = section.obstacle;
  if (!obstacle) return false;
  if (conditionHolds({ op: "canCast", spell: obstacle.spell.spell }, state)) return true;
  return state.here?.sectionId === section.id && state.here.obstacle?.success === true;
}

/** P44: the fight is fought only when neither the spell nor the item worked: no spell, and no item or a failed test. */
export function obstacleFight(section: Section, state: GameState): boolean {
  const obstacle = section.obstacle;
  if (!obstacle) return true;
  if (obstacleCleared(section, state)) return false;
  const rolled = state.here?.sectionId === section.id ? state.here.obstacle : undefined;
  return rolled !== undefined || !conditionHolds({ op: "hasItem", id: obstacle.item.id }, state);
}

/** P44: rolls the obstacle's item test (Use your bow). One undo step. */
export function rollObstacle(session: Session, book: Book, system: SystemDef, rng: Rng, faces?: readonly number[]): Session {
  const section = requireSection(book, session.state.sectionId);
  const obstacle = section.obstacle;
  if (!obstacle) throw new Error("There is nothing to deal with here.");
  if (session.state.forced || session.state.pending) throw new Error("Finish the current action first.");
  if (!conditionHolds({ op: "hasItem", id: obstacle.item.id }, session.state)) throw new Error(`You don't have a ${obstacle.item.label}.`);
  if (obstacleCleared(section, session.state) || (session.state.here?.sectionId === section.id && session.state.here.obstacle)) throw new Error("This is already settled.");
  if (session.state.pending !== null || fightFor(session.state, section.id)?.won) throw new Error("The fight has started.");
  const test: TestDef = { id: "obstacle", label: obstacle.test.label, dice: obstacle.test.dice, stat: obstacle.test.stat, ...(obstacle.test.skill ? { skill: obstacle.test.skill } : {}), ...(obstacle.test.modifier ? { modifier: obstacle.test.modifier } : {}) };
  const roll = judgeTest(session, test, system, rng, faces);
  const state = cloneState(session.state);
  state.rolls = recordRoll(state, roll);
  const here = state.here?.sectionId === section.id ? state.here : { sectionId: section.id, taken: [], events: [] };
  state.here = { ...here, obstacle: roll };
  return commit(session, state);
}

function judgeRound(start: GameState, combat: CombatDef, faces: readonly number[], rerolls: readonly DieReroll[], system: SystemDef, unarmed = 0): RollRecord {
  const rolled = rollFaces(parseDice(combat.dice), faces);
  // P43: a lasting change counts in a fight too.
  const stat = effectiveStat(system, start, combat.stat);
  // P39: keyword bonuses count the keywords held as the round is rolled, as on a test (P38).
  const bonus = keywordTerms(combat, start.keywords).reduce((sum, term) => sum + (term.held ? term.amount : 0), 0);
  return {
    id: combat.id,
    label: combat.label,
    dice: combat.dice,
    faces: rolled.faces,
    total: rolled.total,
    success: rolled.total <= stat + (combat.modifier ?? 0) + bonus + unarmed,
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
  if (!roll.success) {
    const fight = fightFor(state, section.id);
    if (roll.armour && canIgnore(state.armour) && state.armour) {
      // P43: the player ignores this round's Wound with armour. Nothing else a Wound does happens.
      state.armour = { ...state.armour, left: state.armour.left - 1 };
    } else {
      const woundStep: Effect = { op: "adjustStat", stat: combat.wound.stat, by: -combat.wound.amount };
      const wounded = applyEffects(state, system, [woundStep]);
      const left = wounded.stats[combat.wound.stat];
      const alive = left !== undefined && left > combat.wound.defeatAtOrBelow;
      const hook = combat.onFirstWound?.effects ?? [];
      state = wounded;
      // P42: the first Wound in a poison fight also takes its steps, after the Wound, and only if the
      // player survives it. Later Wounds in the same fight take nothing more. P43: the fight card says what
      // it took; Changed here does not.
      if (hook.length > 0 && !fight?.firstWound && alive) {
        const taken = applyLive(state, system, hook);
        taken.fight = {
          ...(fight ?? { sectionId: section.id, ticked: [] }),
          firstWound: { round: nextRound, talent: (taken.stats.talent ?? 0) - (state.stats.talent ?? 0), before: state.changed },
        };
        state = taken;
      }
      const onWound = combat.onWound;
      if (onWound && alive) {
        const now = fightFor(state, section.id) ?? { sectionId: section.id, ticked: [] };
        // P43: a test for this Wound; the next round waits for it.
        if (onWound.test && !(onWound.once && (now.hooks ?? []).length > 0)) state.fight = { ...now, hookDue: nextRound };
        // P43: the first Wound ends the fight and opens its choice.
        if (onWound.turnTo !== undefined) state.fight = { ...(fightFor(state, section.id) ?? now), woundEnded: nextRound };
      }
    }
  }
  const after = fightFor(state, section.id);
  const wound = state.stats[combat.wound.stat];
  if (wound !== undefined && wound <= combat.wound.defeatAtOrBelow) {
    // With no defeat section, the player stays here and the adventure is over.
    state.sectionId = combat.defeatSection ?? section.id;
    state.pending = null;
  } else if (after?.woundEnded === nextRound) {
    // P43: the fight is over on this section; the Wound's choice is open.
    state.pending = null;
  } else if (after?.hookDue === nextRound) {
    // P43: the round is counted, and the fight waits for the Wound's test, even after the last round.
    state.pending = { kind: "combat", sectionId: section.id, round: nextRound };
  } else if (nextRound >= combat.rounds) {
    state = winFight(state, section, combat, system);
  } else {
    const pending: PendingCombat = { kind: "combat", sectionId: section.id, round: nextRound };
    state.pending = pending;
  }
  return { state, carried: assaultCarried(start, state) };
}

/** P50: a won fight's assault value change, noted on the landing section's Changed here. Null when it did not move. */
function assaultCarried(before: GameState, after: GameState): ChangedHere | null {
  if (after.sectionId === before.sectionId || after.assaultValue === null || after.assaultValue === before.assaultValue) return null;
  return { ...emptyChanged(after.sectionId), more: { assault: { by: after.assaultValue - (before.assaultValue ?? 0), now: after.assaultValue } } };
}

/**
 * P49: a Fireball spell wins the next round of a group fight. The round is logged as won with the cast's dice and
 * counts like any won round, so the last one wins the fight (and moves on where the win does).
 */
export function winRoundBySpell(book: Book, system: SystemDef, start: GameState, section: Section, faces: readonly number[]): GameState {
  const combat = section.combat;
  if (!combat) throw new Error("This section has no combat.");
  const total = faces.reduce((sum, face) => sum + face, 0);
  const roll: RollRecord = { id: combat.id, label: combat.label, dice: combat.dice, faces: [...faces], total, success: true };
  const { state, carried } = resolveRound(start, section, combat, roll, system);
  return state.sectionId === section.id ? state : arrive(book, system, state, carried);
}

/** P37: a win's steps, such as a ticked box, apply as the fight is won, in the same turn. */
function winFight(start: GameState, section: Section, combat: CombatDef, system: SystemDef): GameState {
  const state = applyEffects(start, system, combat.win?.effects ?? []);
  state.pending = null;
  if (combat.then !== undefined) state.sectionId = combat.then;
  else {
    // P39: the win stays here, marked, and opens the section's choices.
    state.fight = { ...(fightFor(state, section.id) ?? { sectionId: section.id, ticked: [] }), won: true };
  }
  return state;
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
  if (!last.success && !last.armour) giveBack.push({ op: "adjustStat", stat: combat.wound.stat, by: combat.wound.amount });
  state = applyEffects(state, system, giveBack);
  // P43: a Wound ignored with armour gives back the use of its protection.
  if (!last.success && last.armour && state.armour) state.armour = { ...state.armour, left: Math.min(ARMOUR_RATING[state.armour.kind], state.armour.left + 1) };
  // P42: the round took the fight's first-Wound steps: give back the Talent, and the record before them.
  const fight = fightFor(state, section.id);
  if (fight && (fight.hooks ?? []).some((entry) => entry.round === pending.round)) throw new Error("This Wound's test is taken, so the round is settled.");
  // P49: an Invulnerability spell already gave this round's Wound back, so the round is settled.
  if (fight?.invulnerableRounds?.includes(pending.round)) throw new Error("An Invulnerability spell settled this round.");
  const first = fight?.firstWound;
  if (fight && first && first.round === pending.round) {
    if (first.talent !== 0) state = applyEffects(state, system, [{ op: "adjustStat", stat: "talent", by: -first.talent }]);
    state.changed = first.before;
    const { firstWound: _taken, ...rest } = fight;
    state.fight = rest;
  }
  const now = fightFor(state, section.id);
  if (now && now.hookDue === pending.round) {
    const { hookDue: _due, ...rest } = now;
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

/**
 * P43: Ignore this Wound with armour, on or off, for the current round's Wound. The round is worked out again
 * from the state before it, so a Wound hook or a Wound to 0 goes with it. Not an undo step.
 */
export function toggleRoundArmour(session: Session, book: Book, system: SystemDef, on: boolean): Session {
  const section = requireSection(book, session.state.sectionId);
  const combat = section.combat;
  if (!combat) throw new Error("This section has no combat.");
  const last = session.state.rolls[lastCombatRoll(session.state.rolls, combat.id)];
  if (!last) throw new Error("There is no fight round.");
  const start = combatRoundStart(session, book, system);
  const roll = armourRoll(last, start, on);
  const { state, carried } = resolveRound(start, section, combat, roll, system);
  return { bookId: session.bookId, state: state.sectionId === section.id ? state : arrive(book, system, state, carried), undo: session.undo };
}

/** P43: the same toggle on a round that ended the fight and is held before the turn (see `rerollFinalRound`). */
export function toggleFinalRoundArmour(held: Session, start: GameState, book: Book, system: SystemDef, on: boolean): Session {
  const section = requireSection(book, start.sectionId);
  const combat = section.combat;
  if (!combat) throw new Error("This section has no combat.");
  const last = held.state.rolls[lastCombatRoll(held.state.rolls, combat.id)];
  if (!last) throw new Error("There is no fight round.");
  const roll = armourRoll(last, start, on);
  const { state, carried } = resolveRound(start, section, combat, roll, system);
  return { bookId: held.bookId, state: state.sectionId === section.id ? state : arrive(book, system, state, carried), undo: held.undo };
}

function armourRoll(last: RollRecord, start: GameState, on: boolean): RollRecord {
  if (last.success) throw new Error("This round has no Wound.");
  if (on && !canIgnore(start.armour)) throw new Error("Your armour has no protection left.");
  const { armour: _was, ...rest } = last;
  return on ? { ...rest, armour: true } : rest;
}

/**
 * P43: the test a fight asks for after a Wound (a Wound asks for a test, and a fail takes Talent). A fail
 * takes its steps now. After the last round, the fight is then won.
 */
export function rollWoundTest(session: Session, book: Book, system: SystemDef, rng: Rng, faces?: readonly number[]): Session {
  const section = requireSection(book, session.state.sectionId);
  const combat = section.combat;
  const hook = combat?.onWound?.test;
  const fight = fightFor(session.state, section.id);
  const due = fight?.hookDue;
  if (!combat || !hook || !fight || due === undefined) throw new Error("There is no test for a Wound to take.");
  const parsed = parseDice(hook.dice);
  const rolled = faces ? rollFaces(parsed, faces) : rollDice(parsed, rng);
  const target = targetFor({ stat: hook.stat, ...(hook.skill ? { skill: hook.skill } : {}), ...(hook.modifier ? { modifier: hook.modifier } : {}) }, session.state, system);
  const success = skillTestSuccess(rolled.faces, rolled.total, target);
  const roll: RollRecord = { id: `${combat.id}-wound-test`, label: hook.label, dice: hook.dice, faces: rolled.faces, total: rolled.total, success };
  let state = cloneState(session.state);
  state.rolls = recordRoll(state, roll);
  const stat = hook.failure.find((effect) => effect.op === "adjustStat")?.op === "adjustStat" ? (hook.failure.find((effect) => effect.op === "adjustStat") as { stat: string }).stat : "talent";
  const before = state.stats[stat] ?? 0;
  if (!success) state = applyLive(state, system, hook.failure);
  const { hookDue: _due, ...rest } = fight;
  state.fight = { ...rest, hooks: [...(rest.hooks ?? []), { round: due, roll, before, after: state.stats[stat] ?? 0 }] };
  if (due >= combat.rounds) state = winFight(state, section, combat, system);
  return commit(session, state.sectionId === section.id ? state : arrive(book, system, state, assaultCarried(session.state, state)));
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
  return judgeRound(start, combat, faces, [...(last.rerolls ?? []), { index, from, to: nextFace, by }], system, noWeaponPenalty(section, start));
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

/** P43: why an offer can't be paid for now, every reason in order. Empty when it can. */
export type OfferBlock =
  | { kind: "gold"; have: number; need: number }
  | { kind: "noArmour" }
  | { kind: "armourKind"; worn: ArmourKind; only: ArmourKind[] }
  | { kind: "armourFull" }
  | { kind: "atMax"; stat: string; max: number }
  | { kind: "limit"; limit: number }
  /** P44: a Buy row that is not repeated was bought here. */
  | { kind: "bought" }
  /** P44: a shield goes only with a one-handed weapon (P31). */
  | { kind: "shield" }
  /** P44: buying it would go over the heavy limit. */
  | { kind: "heavy"; room: RoomNeed; label: string; weight: number };

/** P44: the item or armour a Buy row puts on the sheet. */
export function offerItem(offer: Offer): (Effect & { op: "addItem" }) | null {
  const first = offer.effects.find((effect) => effect.op === "addItem");
  return first?.op === "addItem" ? first : null;
}

export function offerBlocks(system: SystemDef, state: GameState, offer: Offer, paidHere: number): OfferBlock[] {
  const blocks: OfferBlock[] = [];
  const onceKey = `${state.sectionId}:${offer.id}`;
  if (offer.once && state.boughtOnce.includes(onceKey)) return [{ kind: "bought" }];
  if (offer.buy && !offer.repeat && paidHere >= 1) return [{ kind: "bought" }];
  if (state.gold < offer.price) blocks.push({ kind: "gold", have: state.gold, need: offer.price });
  if (offer.effects.some((effect) => effect.op === "addShield") && state.weapon !== "one-handed") blocks.push({ kind: "shield" });
  const item = offerItem(offer);
  const weight = item ? addedWeight(state, item) : offer.effects.some((effect) => effect.op === "wear") && !state.armour ? 1 : offer.effects.some((effect) => effect.op === "addShield") && !state.shield ? 1 : 0;
  const room = roomNeeded(system, state, weight);
  if (room) blocks.push({ kind: "heavy", room, label: item?.label ?? (offer.effects.some((effect) => effect.op === "wear") ? "armour" : "shield"), weight });
  if (offer.limit !== undefined && paidHere >= offer.limit) blocks.push({ kind: "limit", limit: offer.limit });
  const repair = offer.effects.find((effect) => effect.op === "armourRepair");
  if (repair && repair.op === "armourRepair") {
    if (!state.armour) blocks.push({ kind: "noArmour" });
    else if (repair.only && !repair.only.includes(state.armour.kind)) blocks.push({ kind: "armourKind", worn: state.armour.kind, only: [...repair.only] });
    else if (state.armour.left >= ARMOUR_RATING[state.armour.kind]) blocks.push({ kind: "armourFull" });
  }
  const raises = offer.effects.filter((effect) => (effect.op === "adjustStat" && effect.by > 0) || effect.op === "restoreMax");
  if (raises.length > 0 && !repair) {
    const full = raises.every((effect) => {
      const stat = effect.op === "adjustStat" || effect.op === "restoreMax" ? effect.stat : "";
      return (state.stats[stat] ?? 0) >= sheetBounds(system, state, stat as SheetValue).max;
    });
    if (full) {
      for (const effect of raises) {
        const stat = effect.op === "adjustStat" || effect.op === "restoreMax" ? effect.stat : "";
        blocks.push({ kind: "atMax", stat, max: sheetBounds(system, state, stat as SheetValue).max });
      }
    }
  }
  return blocks;
}

/**
 * P43, Pay here: pays for one offer on this section. The first payment on a visit is a turn (one undo step);
 * later payments edit that step, so Undo turn takes back every payment made here. Offers repeat until gold,
 * a maximum or a limit stops them.
 */
export function payOffer(session: Session, book: Book, system: SystemDef, offerId: string): Session {
  const section = requireSection(book, session.state.sectionId);
  const offer = section.offers?.find((entry) => entry.id === offerId);
  if (!offer) throw new Error("That offer is not here.");
  if (session.state.forced) throw new Error("This section's jump must be taken.");
  if (adventureOver(book, session.state)) throw new Error("The adventure is over.");
  const paid = session.state.paid?.sectionId === section.id ? session.state.paid : null;
  const count = paid?.counts[offer.id] ?? 0;
  if (offerBlocks(system, session.state, offer, count).length > 0) throw new Error("This can't be paid for now.");
  const state = applyLive(session.state, system, withIgnored([{ op: "adjustGold", by: -offer.price }, ...offer.effects], []));
  if (offer.once) {
    const key = `${section.id}:${offer.id}`;
    if (!state.boughtOnce.includes(key)) state.boughtOnce = [...state.boughtOnce, key];
  }
  // P44: the newest purchase of a Buy row, for its live line.
  const item = offerItem(offer);
  const last = offer.buy
    ? {
        ...(paid?.last ?? {}),
        [offer.id]: {
          gold: [session.state.gold, state.gold] as [number, number],
          count: [item ? countOf(session.state, item.id) : 0, item ? countOf(state, item.id) : 0] as [number, number],
          ...(session.state.weapon === null && state.weapon !== null ? { weapon: state.weapon } : {}),
        },
      }
    : paid?.last;
  state.paid = {
    sectionId: section.id,
    counts: { ...(paid?.counts ?? {}), [offer.id]: count + 1 },
    from: paid?.from ?? sheetBase(session.state),
    ...(last ? { last } : {}),
    ...(paid?.sold ? { sold: paid.sold } : {}),
  };
  if (paid) return { bookId: session.bookId, state, undo: session.undo };
  return commit(session, state);
}

/**
 * P44, Sell: one treasure from the sheet for its stated value, where treasure sells. Like a payment, the first
 * sale or purchase on a visit is a turn and later ones edit it.
 */
export function sellTreasure(session: Session, book: Book, system: SystemDef, itemId: string): Session {
  const section = requireSection(book, session.state.sectionId);
  if (!section.sells) throw new Error("Nothing sells here.");
  if (session.state.forced) throw new Error("This section's jump must be taken.");
  if (adventureOver(book, session.state)) throw new Error("The adventure is over.");
  const item = session.state.items.find((entry) => entry.id === itemId);
  if (!item || item.treasure === undefined) throw new Error("That is not treasure.");
  void system;
  const paid = session.state.paid?.sectionId === section.id ? session.state.paid : null;
  const state = cloneState(session.state);
  removeFromSheet(state, itemId, 1);
  state.gold += item.treasure;
  state.paid = {
    sectionId: section.id,
    counts: { ...(paid?.counts ?? {}) },
    from: paid?.from ?? sheetBase(session.state),
    ...(paid?.last ? { last: paid.last } : {}),
    sold: [...(paid?.sold ?? []), { label: item.label, value: item.treasure, gold: [session.state.gold, state.gold] }],
  };
  if (paid) return { bookId: session.bookId, state, undo: session.undo };
  return commit(session, state);
}

/** P43: the series test's rolls so far count enough tests (a ticked spell box counts as one passed). */
export function seriesDone(section: Section, state: GameState): boolean {
  const series = section.seriesTest;
  if (!series) return true;
  const here = state.series?.sectionId === section.id ? state.series : null;
  return here !== null && here.rolls.length >= seriesRollsNeeded(section, state);
}

/** P43: how many rolls the series test needs: one fewer while the spell box is ticked. */
export function seriesRollsNeeded(section: Section, state: GameState): number {
  const series = section.seriesTest;
  if (!series) return 0;
  const cast = series.canCast ? conditionHolds({ op: "canCast", spell: series.canCast.spell }, state) : false;
  return Math.max(0, series.times - (cast ? 1 : 0));
}

/** P43: the Wounds the series test gives for these rolls. */
export function seriesWounds(section: Section, rolls: readonly RollRecord[]): number {
  const series = section.seriesTest;
  if (!series) return 0;
  const fails = rolls.filter((roll) => !roll.success).length;
  return series.woundsByFails[Math.min(fails, series.woundsByFails.length - 1)] ?? 0;
}

function seriesSettle(section: Section, system: SystemDef, state: GameState): GameState {
  const series = section.seriesTest;
  const here = state.series;
  if (!series || !here) return state;
  let next = fromBase(state, here.base, system.fortuneStat);
  if (here.rolls.length >= seriesRollsNeeded(section, state)) {
    const count = seriesWounds(section, here.rolls);
    if (count > 0) next = applyLive(next, system, withIgnored([{ op: "wound", count, ...(series.ignoresArmour ? { ignoresArmour: true as const } : {}) }], []));
  }
  next.series = here;
  return next;
}

/** P43: rolls the next test of the series. Once every test is taken, its Wounds apply. One undo step a roll. */
export function rollSeries(session: Session, book: Book, system: SystemDef, rng: Rng, faces?: readonly number[]): Session {
  const section = requireSection(book, session.state.sectionId);
  // P49: a failed spell cast is settled before the section's own roll.
  if (spellCastPending(session.state)) throw new Error("Finish the spell cast above first.");
  const series = section.seriesTest;
  if (!series) throw new Error("This section has no series test.");
  if (session.state.forced) throw new Error("This section's jump must be taken.");
  if (seriesDone(section, session.state)) throw new Error("Every test is taken.");
  const here = session.state.series?.sectionId === section.id ? session.state.series : null;
  const test: TestDef = { id: series.id, label: series.label, dice: series.dice, stat: series.stat, ...(series.skill ? { skill: series.skill } : {}) };
  const roll = judgeTest(session, test, system, rng, faces);
  const state = cloneState(session.state);
  state.series = { sectionId: section.id, rolls: [...(here?.rolls ?? []), roll], selected: null, base: here?.base ?? sheetBase(session.state) };
  state.rolls = recordRoll(state, roll);
  return commit(session, seriesSettle(section, system, state));
}

/** P43: chooses a die of the series test's last roll for Fortune. Not an undo step. */
export function selectSeriesDie(session: Session, index: number): Session {
  const here = session.state.series;
  const last = here?.rolls[here.rolls.length - 1];
  if (!here || !last || index < 0 || index >= last.faces.length) return session;
  const state = cloneState(session.state);
  state.series = { ...here, selected: here.selected === index ? null : index };
  return { bookId: session.bookId, state, undo: session.undo };
}

/** P43: spends Fortune to re-roll the selected die of the series test's last roll; the Wounds are worked out again. */
export function rerollSeriesDie(session: Session, book: Book, system: SystemDef, rng: Rng, face?: number): Session {
  const section = requireSection(book, session.state.sectionId);
  const series = section.seriesTest;
  const here = session.state.series;
  const last = here?.rolls[here.rolls.length - 1];
  if (!series || !here || !last || here.selected === null) throw new Error("There is no die to re-roll.");
  const fortune = session.state.stats[system.fortuneStat] ?? 0;
  if (fortune < system.fortuneRerollCost) throw new Error("Not enough Fortune.");
  const parsed = parseDice(series.dice);
  const faces = last.faces.slice();
  faces[here.selected] = face === undefined ? rollDie(parsed.sides, rng) : face;
  const rolled = rollFaces(parsed, faces);
  const test: TestDef = { id: series.id, label: series.label, dice: series.dice, stat: series.stat, ...(series.skill ? { skill: series.skill } : {}) };
  const success = skillTestSuccess(rolled.faces, rolled.total, targetFor(test, fromBase(session.state, here.base, system.fortuneStat), system));
  let state = applyEffects(session.state, system, [{ op: "adjustStat", stat: system.fortuneStat, by: -system.fortuneRerollCost }]);
  state.series = { ...here, selected: null, rolls: [...here.rolls.slice(0, -1), { ...last, faces: rolled.faces, total: rolled.total, success }] };
  state = seriesSettle(section, system, state);
  return commit(session, state);
}

/** P47: this visit's die roll on this section, or null before the roll. */
export function dieRollHere(section: Section, state: GameState): DieRollState | null {
  return section.dieRoll && state.dieRoll?.sectionId === section.id ? state.dieRoll : null;
}

/** P47: the die roll's result is applied, so the choices open. True on a section with no die roll. */
export function dieRollApplied(section: Section, state: GameState): boolean {
  return !section.dieRoll || dieRollHere(section, state)?.applied != null;
}

/** P47: the case a face falls in. */
export function dieRollCase(section: Section, face: number): DieCase | null {
  return section.dieRoll?.cases.find((entry) => face >= entry.from && face <= entry.to) ?? null;
}

function requireDieRoll(session: Session, book: Book): { section: Section; here: DieRollState | null } {
  const section = requireSection(book, session.state.sectionId);
  if (!section.dieRoll) throw new Error("This section has no die roll.");
  if (session.state.forced) throw new Error("This section's jump must be taken.");
  return { section, here: dieRollHere(section, session.state) };
}

/** P47: rolls the section's one die. One undo step. */
export function rollDieRollDie(session: Session, book: Book, rng: Rng, face?: number): Session {
  const { section, here } = requireDieRoll(session, book);
  if (here) throw new Error("The die is already rolled.");
  const state = cloneState(session.state);
  state.dieRoll = { sectionId: section.id, face: face ?? rollDie(6, rng), selected: false, applied: null };
  return commit(session, state);
}

/** P47: picks or drops the rolled die for Fortune. Not an undo step. */
export function selectDieRollDie(session: Session, book: Book): Session {
  const section = sectionMap(book).get(session.state.sectionId);
  const here = section ? dieRollHere(section, session.state) : null;
  if (!here || here.applied) return session;
  const state = cloneState(session.state);
  state.dieRoll = { ...here, selected: !here.selected };
  return { bookId: session.bookId, state, undo: session.undo };
}

/** P47: spends Fortune to re-roll the selected die; the new face stands. One undo step. */
export function rerollDieRollDie(session: Session, book: Book, system: SystemDef, rng: Rng, face?: number): Session {
  const { here } = requireDieRoll(session, book);
  if (!here || here.applied || !here.selected) throw new Error("There is no die to re-roll.");
  const fortune = session.state.stats[system.fortuneStat] ?? 0;
  if (fortune < system.fortuneRerollCost) throw new Error("Not enough Fortune.");
  const state = applyEffects(session.state, system, [{ op: "adjustStat", stat: system.fortuneStat, by: -system.fortuneRerollCost }]);
  state.dieRoll = { ...here, face: face ?? rollDie(6, rng), selected: false };
  return commit(session, state);
}

/** P47: applies the case the face falls in. The stat stops at its floor or maximum. One undo step. */
export function applyDieRoll(session: Session, book: Book, system: SystemDef): Session {
  const { section, here } = requireDieRoll(session, book);
  if (!here || here.applied) throw new Error("There is no roll to apply.");
  const match = dieRollCase(section, here.face);
  if (!match) throw new Error("No case covers this face.");
  const from = session.state.stats[match.stat] ?? 0;
  const state = applyEffects(session.state, system, [{ op: "adjustStat", stat: match.stat, by: match.by }]);
  state.dieRoll = { ...here, selected: false, applied: { stat: match.stat, from, to: state.stats[match.stat] ?? from } };
  return commit(session, state);
}

/** P48: this visit's die-table roll on this section, or null before the roll. */
export function dieTableHere(section: Section, state: GameState): { sectionId: string; faces: number[]; selected: number | null } | null {
  return section.dieTableRoll && state.dieTableRoll?.sectionId === section.id ? state.dieTableRoll : null;
}

/**
 * P48: the step before a die table is done: a fight whose win opens the choices is won (§149), and a test that
 * stays here has been rolled and its result taken (§24).
 */
export function dieTableReady(section: Section, state: GameState): boolean {
  if (section.combat && !fightWon(section, state)) return false;
  // A stay-here test stays held once rolled; Fortune can still re-roll it until the player leaves.
  if (section.test && !testHeldHere(section, state)) return false;
  return true;
}

/** P48: the total of this visit's die-table roll, or null before it. */
export function dieTableTotal(section: Section, state: GameState): number | null {
  const here = dieTableHere(section, state);
  return here ? here.faces.reduce((sum, face) => sum + face, 0) : null;
}

/** P48: the band this choice belongs to, or null when no band names it. */
export function dieTableBand(section: Section, choiceId: string): { from: number; to: number; choices: string[] } | null {
  return section.dieTableRoll?.bands.find((band) => band.choices.includes(choiceId)) ?? null;
}

/** P48: a choice on a die table is open once the roll falls in its band. */
export function dieTableChoiceOpen(section: Section, state: GameState, choiceId: string): boolean {
  if (!section.dieTableRoll) return true;
  const total = dieTableTotal(section, state);
  if (total === null) return false;
  const band = dieTableBand(section, choiceId);
  return band !== null && total >= band.from && total <= band.to;
}

function requireDieTable(session: Session, book: Book): { section: Section; here: ReturnType<typeof dieTableHere> } {
  const section = requireSection(book, session.state.sectionId);
  if (!section.dieTableRoll) throw new Error("This section has no die table.");
  if (session.state.forced) throw new Error("This section's jump must be taken.");
  if (!dieTableReady(section, session.state)) throw new Error("Finish what comes before the die table first.");
  return { section, here: dieTableHere(section, session.state) };
}

/** P48: rolls the die table's dice. One undo step. */
export function rollDieTable(session: Session, book: Book, rng: Rng, faces?: number[]): Session {
  const { section, here } = requireDieTable(session, book);
  if (here) throw new Error("The dice are already rolled.");
  const state = cloneState(session.state);
  const count = section.dieTableRoll!.dice;
  state.dieTableRoll = { sectionId: section.id, faces: faces ?? Array.from({ length: count }, () => rollDie(6, rng)), selected: null };
  return commit(session, state);
}

/** P48: picks or drops one rolled die for Fortune. Not an undo step. */
export function selectDieTableDie(session: Session, book: Book, index: number): Session {
  const section = sectionMap(book).get(session.state.sectionId);
  const here = section ? dieTableHere(section, session.state) : null;
  if (!here || !Number.isInteger(index) || index < 0 || index >= here.faces.length) return session;
  const state = cloneState(session.state);
  state.dieTableRoll = { ...here, selected: here.selected === index ? null : index };
  return { bookId: session.bookId, state, undo: session.undo };
}

/** P48: spends Fortune to re-roll the selected die; the new face stands. One undo step. */
export function rerollDieTableDie(session: Session, book: Book, system: SystemDef, rng: Rng, face?: number): Session {
  const { here } = requireDieTable(session, book);
  if (!here || here.selected === null) throw new Error("There is no die to re-roll.");
  const fortune = session.state.stats[system.fortuneStat] ?? 0;
  if (fortune < system.fortuneRerollCost) throw new Error("Not enough Fortune.");
  const state = applyEffects(session.state, system, [{ op: "adjustStat", stat: system.fortuneStat, by: -system.fortuneRerollCost }]);
  const faces = [...here.faces];
  faces[here.selected] = face ?? rollDie(6, rng);
  state.dieTableRoll = { ...here, faces, selected: null };
  return commit(session, state);
}

/**
 * P43: ticks or clears a stand-in spell box on this section ("I can cast a swim spell."). Only before the
 * section's series test or test is rolled. Not an undo step.
 */
export function tickCast(session: Session, book: Book, spell: string, ticked: boolean, system: SystemDef): Session {
  const section = requireSection(book, session.state.sectionId);
  const known = section.seriesTest?.canCast?.spell === spell || section.castInstead?.spell === spell || section.obstacle?.spell.spell === spell;
  if (!known || session.state.pending) return session;
  if (session.state.series?.sectionId === section.id && session.state.series.rolls.length > 0) return session;
  // P44: the obstacle's spell box is set before the item test or the fight.
  if (section.obstacle?.spell.spell === spell && ((session.state.here?.sectionId === section.id && session.state.here.obstacle) || fightFor(session.state, section.id)?.won)) return session;
  const now = session.state.cast?.sectionId === section.id ? session.state.cast.spells : [];
  const spells = now.filter((entry) => entry !== spell);
  if (ticked) spells.push(spell);
  let state = cloneState(session.state);
  state.cast = spells.length > 0 ? { sectionId: section.id, spells } : null;
  // P43, §354's shape: before a fight the box settles the test as a pass, with no roll; cleared, the test is
  // open again, until round 1 is rolled.
  const combat = section.combat;
  if (combat?.afterTest && section.test && section.castInstead?.spell === spell) {
    const fight = fightFor(session.state, section.id);
    if (ticked) {
      if (fightTestResult(section, session.state) !== null) return session;
      state = applyLive(state, system, withIgnored(section.test.success?.effects ?? [], []));
      state.fight = { sectionId: section.id, test: "pass", ticked: fight?.ticked ?? [] };
    } else {
      if (fight?.test !== "pass" || fight.roll || fight.hooks?.length || lastCombatRoll(state.rolls, combat.id) >= 0) return session;
      state.fight = { sectionId: section.id, ticked: fight.ticked };
    }
  }
  return { bookId: session.bookId, state, undo: session.undo };
}

/**
 * P43: armour, set on the Full sheet: None, Light, Medium or Heavy. New armour has its full protection.
 * Not while a test, fight or series test is under way. One undo step.
 */
export function setArmour(session: Session, kind: ArmourKind | null): Session {
  if (armourLocked(session.state)) throw new Error("Finish the current test or fight first.");
  if ((session.state.armour?.kind ?? null) === kind) return session;
  const state = cloneState(session.state);
  state.armour = kind ? { kind, left: ARMOUR_RATING[kind] } : null;
  return commit(session, state);
}

/** P43: armour can't change while a result, round, payment or series test is held on this section. */
export function armourLocked(state: GameState): boolean {
  return state.pending !== null || (state.series !== null && state.series.rolls.length > 0) || state.paid !== null || (state.changed?.more?.ignored ?? []).length > 0;
}

/** P43: puts a lasting change's item away, or uses it again ("Put the orb away"). Not an undo step. */
export function setLastingOff(session: Session, id: string, off: boolean): Session {
  const entry = session.state.lasting.find((item) => item.id === id);
  if (!entry || entry.endsAt !== "manual" || Boolean(entry.off) === off) return session;
  const state = cloneState(session.state);
  state.lasting = state.lasting.map((item) => {
    if (item.id !== id) return item;
    if (off) return { ...item, off: true as const };
    const { off: _off, ...rest } = item;
    return rest;
  });
  return { bookId: session.bookId, state, undo: session.undo };
}

/** P43: the Wounds this section's arrival steps gave that armour could ignore, in order. 0 on a held visit. */
export function arrivalArmourWounds(section: Section, state: GameState): number {
  if (state.forced || state.changed?.sectionId !== section.id) return 0;
  return armourWoundCount(section.enter?.effects ?? []);
}

/**
 * P43: Ignore this Wound with armour for one Wound taken on arrival: Vitality comes back and a use of the
 * protection is spent, or the other way. Not an undo step.
 */
export function toggleArrivalWound(session: Session, book: Book, system: SystemDef, index: number, on: boolean): Session {
  const section = requireSection(book, session.state.sectionId);
  if (index < 0 || index >= arrivalArmourWounds(section, session.state)) throw new Error("There is no such Wound.");
  const changed = session.state.changed;
  if (!changed) throw new Error("There is no such Wound.");
  const ignored = changed.more?.ignored ?? [];
  if (ignored.includes(index) === on) return session;
  const state = cloneState(session.state);
  const armour = state.armour;
  const vitality = state.stats[VITALITY] ?? 0;
  const max = sheetBounds(system, state, "vitality").max;
  const record = state.changed ?? emptyChanged(section.id);
  const more = moreFor(record);
  if (on) {
    if (!armour || !canIgnore(armour) || vitality >= max) throw new Error("Your armour has no protection left.");
    state.armour = { ...armour, left: armour.left - 1 };
    state.stats[VITALITY] = vitality + 1;
    record.vitality += 1;
    more.ignored = [...ignored, index].sort((a, b) => a - b);
  } else {
    if (!armour) throw new Error("There is no armour.");
    state.armour = { ...armour, left: armour.left + 1 };
    state.stats[VITALITY] = Math.max(0, vitality - 1);
    record.vitality -= 1;
    more.ignored = ignored.filter((entry) => entry !== index);
  }
  state.changed = record;
  return { bookId: session.bookId, state, undo: session.undo };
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
