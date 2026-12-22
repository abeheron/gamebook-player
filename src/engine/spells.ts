import type {
  Book,
  GameState,
  NamedValue,
  RollRecord,
  Section,
  Session,
  SpellCastActive,
  SpellCastContext,
  SpellCastState,
  SpellKind,
  SystemDef,
} from "../format/types";
import { parseDice, rollDie, rollDice, type Rng } from "./dice";
import { fightFor, fightLocked, fightTestResult } from "./fight-edge";
import { countOf, removeFromSheet } from "./items";
import { adventureOver, fightWon, obstacleCleared, winRoundBySpell } from "./rules";
import { applyEffects, applyLive, cloneState, spellCastPending } from "./state";
import { withIgnored } from "./armour";

/**
 * P49: spells. Each spell is a non-heavy item on the sheet. Casting is 2d6 against 10 (double 1 passes, double 6
 * fails); a success uses the spell up and applies its effect. A fail waits for a Fortune re-roll of one die, then
 * for Destroy (the spell goes, no effect) or Keep (1 Wound ignoring armour, the spell stays, and this visit's cast
 * is locked). The Feather ring's charge works as a Flight spell with no test.
 */

export const SPELL_KINDS: readonly SpellKind[] = ["dispel", "fireball", "flight", "heal", "invulnerability", "swim"];

export const SPELL_LABELS: Record<SpellKind, string> = {
  dispel: "Dispel spell",
  fireball: "Fireball spell",
  flight: "Flight spell",
  heal: "Heal spell",
  invulnerability: "Invulnerability spell",
  swim: "Swim spell",
};

export const SPELL_CAST_TARGET = 10;
const UNDO_LIMIT = 50;
export const FEATHER_RING_ID = "feather-ring";
export const NO_MAGIC = "You cannot cast magic during this combat.";
export const ALREADY_TRIED = "Already tried casting here.";

export function spellItemId(spell: SpellKind): string {
  return `${spell}-spell`;
}

export function spellKindOf(id: string): SpellKind | null {
  return SPELL_KINDS.find((kind) => id === spellItemId(kind)) ?? null;
}

export function isSpellItem(item: Pick<NamedValue, "id">): boolean {
  return spellKindOf(item.id) !== null;
}

export function hasSpell(state: Pick<GameState, "items">, spell: SpellKind): boolean {
  return countOf(state as GameState, spellItemId(spell)) > 0;
}

export function featherRingCharges(state: Pick<GameState, "items">): number {
  return state.items.find((item) => item.id === FEATHER_RING_ID)?.charges ?? 0;
}

export function spellCastHere(state: GameState): SpellCastState | null {
  return state.spellCast?.sectionId === state.sectionId ? state.spellCast : null;
}

export function spellSucceededHere(state: GameState, spell: SpellKind): boolean {
  return spellCastHere(state)?.succeeded.includes(spell) ?? false;
}

export function spellTriedHere(state: GameState, spell: SpellKind): boolean {
  return spellCastHere(state)?.tried.includes(spell) ?? false;
}

/** P49, §361's shape: no spell can be cast on this section while its fight is on. */
export function isNoMagicCombat(section: Section, state: GameState): boolean {
  if (!section.combat?.noMagic || section.id !== state.sectionId) return false;
  return !fightWon(section, state);
}

/** P49: the Vitality maximum, for Heal. */
function vitalityMax(state: GameState, system: SystemDef): number {
  return state.maxima.vitality ?? system.stats.find((stat) => stat.id === "vitality")?.max ?? 0;
}

/** P49: the round an Invulnerability spell can give back: the last round lost on this visit, while the fight goes on. */
export function invulnerableRound(section: Section, state: GameState): number | null {
  const combat = section.combat;
  const pending = state.pending;
  if (!combat || pending?.kind !== "combat" || pending.sectionId !== section.id) return null;
  const last = [...state.rolls].reverse().find((roll) => roll.id === combat.id);
  // A round won, or whose Wound armour ignored, took nothing to give back.
  if (!last || last.success || last.armour) return null;
  const fight = fightFor(state, section.id);
  if (fight?.invulnerableRounds?.includes(pending.round)) return null;
  // A Wound with its own test or ending (P43) is settled by those, not by a spell.
  if (fight?.hookDue === pending.round || (fight?.hooks ?? []).some((entry) => entry.round === pending.round)) return null;
  return pending.round;
}

/** P49: a group fight's Fireball can win the next round while the fight is on. */
function fireballOpen(book: Book, section: Section, state: GameState): boolean {
  const combat = section.combat;
  if (!combat?.group || adventureOver(book, state) || fightWon(section, state) || fightLocked(section, state)) return false;
  if (state.pending && state.pending.kind !== "combat") return false;
  if (fightFor(state, section.id)?.hookDue !== undefined || fightFor(state, section.id)?.woundEnded !== undefined) return false;
  // §563's shape: the fight is only fought when the spell or the item did not clear the way.
  return !section.obstacle || !obstacleCleared(section, state);
}

/** P49: the section's own place for this spell is still open (the cast is offered there). */
function sectionCastOpen(section: Section, state: GameState, spell: SpellKind): boolean {
  if (section.spellOffer === spell) return true;
  if (section.castInstead?.spell === spell) {
    if (section.combat?.afterTest) return fightTestResult(section, state) === null && !state.pending;
    if (!state.pending) return true;
    // §225's shape: after a failed climb that stays here, the Flight spell may still be tried.
    return climbFailedHere(section, state);
  }
  if (section.seriesTest?.canCast?.spell === spell) {
    return !(state.series?.sectionId === section.id && state.series.rolls.length > 0);
  }
  if (section.obstacle?.spell.spell === spell) {
    if (obstacleCleared(section, state) || state.pending) return false;
    return !(state.here?.sectionId === section.id && state.here.obstacle) && !fightFor(state, section.id)?.won;
  }
  return false;
}

/** P49, §225's shape: this section's stay-here test is held as a fail, and a choice opens on a pass. */
export function climbFailedHere(section: Section, state: GameState): boolean {
  const pending = state.pending;
  if (pending?.kind !== "test" || pending.sectionId !== section.id || pending.choiceId !== undefined || pending.roll.success) return false;
  return (section.choices ?? []).some((choice) => choice.when?.op === "any" && choice.when.conditions.some((entry) => entry.op === "testPassed"));
}

/** P49: the fight's Flight box can still take a cast: before round 1. */
function fightBoxOpen(book: Book, section: Section, state: GameState, spell: SpellKind): boolean {
  if (!section.combat?.unless?.some((box) => box.spell === spell)) return false;
  return state.pending === null && !adventureOver(book, state) && !fightWon(section, state);
}

/**
 * P49: why this cast cannot be made now, or null. The spell itself is checked by the caller (the Feather ring stands
 * in for Flight).
 */
function castBlock(book: Book, system: SystemDef, section: Section, state: GameState, spell: SpellKind, context: SpellCastContext, ring = false): string | null {
  if (spellCastPending(state)) return "Finish the spell cast above first.";
  if (state.forced) return "This section's jump must be taken.";
  if (isNoMagicCombat(section, state)) return NO_MAGIC;
  // A kept failed cast locks the spell's own Cast on this visit; the Feather ring has no test, so it still works.
  if (!ring && spellTriedHere(state, spell)) return ALREADY_TRIED;
  switch (context) {
    case "sheet-heal":
      if (spell !== "heal") return "Only Heal is cast from the sheet.";
      return (state.stats.vitality ?? 0) >= vitalityMax(state, system) ? "Vitality is already full." : null;
    case "section":
      if (spellSucceededHere(state, spell)) return "This spell is already cast here.";
      return sectionCastOpen(section, state, spell) ? null : "This spell is not offered here now.";
    case "fight-unless":
      if (spellSucceededHere(state, spell)) return "This spell is already cast here.";
      return fightBoxOpen(book, section, state, spell) ? null : "Cast it before round 1.";
    case "fight-fireball":
      return spell === "fireball" && fireballOpen(book, section, state) ? null : "Fireball works only on a group fight under way.";
    case "fight-invulnerability":
      return spell === "invulnerability" && invulnerableRound(section, state) !== null ? null : "Cast it after a lost round.";
    default: {
      const unreachable: never = context;
      throw new Error(`Unknown cast ${String(unreachable)}`);
    }
  }
}

/** P49: why the spell cannot be cast here now (for a disabled Cast), or null when it can. */
export function castWhy(book: Book, system: SystemDef, state: GameState, spell: SpellKind, context: SpellCastContext): string | null {
  const section = requireSection(book, state.sectionId);
  const block = castBlock(book, system, section, state, spell, context);
  if (block) return block;
  return hasSpell(state, spell) ? null : `You don't have a ${SPELL_LABELS[spell]}.`;
}

function judgeSpellRoll(spell: SpellKind, faces: number[]): RollRecord {
  const total = faces.reduce((sum, face) => sum + face, 0);
  const doubleOne = faces.length === 2 && faces[0] === 1 && faces[1] === 1;
  const doubleSix = faces.length === 2 && faces[0] === 6 && faces[1] === 6;
  const success = doubleOne || (!doubleSix && total <= SPELL_CAST_TARGET);
  return { id: `spell-${spell}`, label: `Cast ${SPELL_LABELS[spell]}`, dice: "2d6", faces, total, success };
}

function ensureSpellCast(state: GameState): SpellCastState {
  if (state.spellCast?.sectionId === state.sectionId) return state.spellCast;
  const fresh: SpellCastState = { sectionId: state.sectionId, active: null, succeeded: [], tried: [] };
  state.spellCast = fresh;
  return fresh;
}

function commitSpell(session: Session, next: GameState): Session {
  return { ...session, state: next, undo: [...session.undo, session.state].slice(-UNDO_LIMIT) };
}

function requireSection(book: Book, id: string): Section {
  const section = book.sections.find((entry) => entry.id === id);
  if (!section) throw new Error(`Unknown section ${id}.`);
  return section;
}

/** P49: what a cast spell (or the Feather ring) does where it was cast. */
function applyCastSuccess(book: Book, system: SystemDef, start: GameState, section: Section, spell: SpellKind, context: SpellCastContext, faces: readonly number[]): GameState {
  let next = start;
  const here = ensureSpellCast(next);
  if (!here.succeeded.includes(spell)) here.succeeded.push(spell);
  switch (context) {
    case "sheet-heal":
      // A Heal spell gives back 1 Vitality, never above the maximum.
      return applyLive(next, system, [{ op: "adjustStat", stat: "vitality", by: 1 }]);
    case "section": {
      const combat = section.combat;
      // §354's shape: before a fight the spell settles its test as a pass, with no roll (as P43's box did).
      if (combat?.afterTest && section.test && section.castInstead?.spell === spell) {
        next = applyLive(next, system, withIgnored(section.test.success?.effects ?? [], []));
        next.fight = { sectionId: section.id, test: "pass", ticked: fightFor(next, section.id)?.ticked ?? [] };
      }
      return next;
    }
    case "fight-unless": {
      const box = section.combat?.unless?.find((entry) => entry.spell === spell);
      if (!box) return next;
      const fight = fightFor(next, section.id) ?? { sectionId: section.id, ticked: [] };
      next.fight = { ...fight, ticked: fight.ticked.includes(box.id) ? fight.ticked : [...fight.ticked, box.id] };
      return next;
    }
    case "fight-fireball": {
      const round = (next.pending?.kind === "combat" ? next.pending.round : 0) + 1;
      const fight = fightFor(next, section.id) ?? { sectionId: section.id, ticked: [] };
      next.fight = { ...fight, fireballRounds: [...(fight.fireballRounds ?? []), round] };
      return winRoundBySpell(book, system, next, section, faces);
    }
    case "fight-invulnerability": {
      const combat = section.combat;
      const round = invulnerableRound(section, next);
      if (!combat || round === null) return next;
      // The round's Wound is given back; the round still counts as lost.
      next = applyEffects(next, system, [{ op: "adjustStat", stat: combat.wound.stat, by: combat.wound.amount }]);
      const fight = fightFor(next, section.id) ?? { sectionId: section.id, ticked: [] };
      next.fight = { ...fight, invulnerableRounds: [...(fight.invulnerableRounds ?? []), round] };
      return next;
    }
    default:
      return next;
  }
}

/**
 * P49: rolls 2d6 against 10 to cast a spell. A success uses the spell up and applies its effect at once. A fail
 * waits for a Fortune re-roll or Destroy / Keep. One undo step.
 */
export function castSpell(
  session: Session,
  book: Book,
  system: SystemDef,
  spell: SpellKind,
  context: SpellCastContext,
  rng: Rng,
  fixedFaces?: readonly number[],
): Session {
  const section = requireSection(book, session.state.sectionId);
  const block = castBlock(book, system, section, session.state, spell, context);
  if (block) throw new Error(block);
  if (!hasSpell(session.state, spell)) throw new Error(`You don't have a ${SPELL_LABELS[spell]}.`);
  const faces = fixedFaces ? [...fixedFaces] : rollDice(parseDice("2d6"), rng).faces;
  const roll = judgeSpellRoll(spell, faces);
  let next = cloneState(session.state);
  const here = ensureSpellCast(next);
  if (roll.success) {
    removeFromSheet(next, spellItemId(spell), 1);
    here.active = { spell, context, roll, selected: null, outcome: "cast" };
    next = applyCastSuccess(book, system, next, section, spell, context, roll.faces);
  } else {
    here.active = { spell, context, roll, selected: null, outcome: "pending" };
  }
  return commitSpell(session, next);
}

/** P49: the failed cast waiting on this visit, or null. */
export function pendingCast(state: GameState): SpellCastActive | null {
  const active = spellCastHere(state)?.active ?? null;
  return active?.outcome === "pending" ? active : null;
}

/** P49: picks one die of a failed cast for a Fortune re-roll (again, to clear it). Not an undo step. */
export function selectCastDie(session: Session, index: number): Session {
  const active = pendingCast(session.state);
  if (!active || index < 0 || index >= active.roll.faces.length) return session;
  const next = cloneState(session.state);
  const picked = next.spellCast!.active!;
  picked.selected = picked.selected === index ? null : index;
  return { ...session, state: next };
}

/** P49: spends Fortune to re-roll the picked die of a failed cast. A pass casts the spell. One undo step. */
export function rerollCastDie(session: Session, book: Book, system: SystemDef, rng: Rng, fixedFace?: number): Session {
  const section = requireSection(book, session.state.sectionId);
  const active = pendingCast(session.state);
  if (!active || active.selected === null) return session;
  if ((session.state.stats[system.fortuneStat] ?? 0) < system.fortuneRerollCost) return session;
  let next = applyEffects(session.state, system, [{ op: "adjustStat", stat: system.fortuneStat, by: -system.fortuneRerollCost }]);
  const now = next.spellCast!.active!;
  const faces = [...now.roll.faces];
  faces[now.selected!] = fixedFace ?? rollDie(6, rng);
  now.roll = judgeSpellRoll(now.spell, faces);
  now.selected = null;
  if (now.roll.success) {
    removeFromSheet(next, spellItemId(now.spell), 1);
    now.outcome = "cast";
    next = applyCastSuccess(book, system, next, section, now.spell, now.context, now.roll.faces);
  }
  return commitSpell(session, next);
}

/** P49: Keep would take the last Vitality, so it is refused at 1 or below. */
export function keepBlocked(state: GameState): boolean {
  return (state.stats.vitality ?? 0) <= 1;
}

/**
 * P49: settles a failed cast. Destroy: the spell goes with no effect. Keep: 1 Wound ignoring armour, the spell
 * stays, and it cannot be tried again on this visit. Keep is refused at 1 Vitality. One undo step.
 */
export function resolveFailedCast(session: Session, book: Book, system: SystemDef, choice: "destroy" | "keep"): Session {
  requireSection(book, session.state.sectionId);
  if (!pendingCast(session.state)) return session;
  if (choice === "keep" && keepBlocked(session.state)) return session;
  let next = cloneState(session.state);
  const spell = next.spellCast!.active!.spell;
  // A settled cast has no die picked for Fortune.
  next.spellCast!.active!.selected = null;
  if (choice === "destroy") {
    removeFromSheet(next, spellItemId(spell), 1);
    next.spellCast!.active!.outcome = "destroyed";
  } else {
    next = applyLive(next, system, [{ op: "wound", count: 1, ignoresArmour: true }]);
    const here = ensureSpellCast(next);
    if (!here.tried.includes(spell)) here.tried.push(spell);
    here.active!.outcome = "kept";
  }
  return commitSpell(session, next);
}

/** P49: the Feather ring can stand in for Flight here now. */
export function featherRingOpen(book: Book, system: SystemDef, state: GameState, context: SpellCastContext): boolean {
  if (featherRingCharges(state) < 1 || (context !== "section" && context !== "fight-unless")) return false;
  const section = requireSection(book, state.sectionId);
  return castBlock(book, system, section, state, "flight", context, true) === null;
}

/**
 * P49: uses the Feather ring's charge as a Flight spell, with no test. The ring stays on the sheet (with no charge),
 * so a later check for the ring still passes. One undo step.
 */
export function useFeatherRing(session: Session, book: Book, system: SystemDef, context: SpellCastContext): Session {
  const section = requireSection(book, session.state.sectionId);
  if (featherRingCharges(session.state) < 1) throw new Error("The Feather ring has no charges left.");
  if (!featherRingOpen(book, system, session.state, context)) throw new Error("The Feather ring cannot be used here now.");
  let next = cloneState(session.state);
  const ring = next.items.find((item) => item.id === FEATHER_RING_ID)!;
  ring.charges = (ring.charges ?? 1) - 1;
  const here = ensureSpellCast(next);
  here.ringUsed = true;
  here.active = null;
  next = applyCastSuccess(book, system, next, section, "flight", context, []);
  return commitSpell(session, next);
}
