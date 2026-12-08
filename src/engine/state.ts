import type { ChangedArmour, ChangedHere, Character, Condition, Effect, GameState, Section, Session, SystemDef } from "../format/types";
import { allChoiceTestsFailed } from "./launched";
import { ARMOUR_RATING, canIgnore } from "./armour";

const ROLL_LIMIT = 40;

export function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

export function initialState(sectionId: string, character: Character): GameState {
  return {
    sectionId,
    stats: { ...character.stats },
    maxima: { ...character.maxima },
    skills: character.skills.map((skill) => ({ id: skill.id, bonus: skill.bonus })),
    gold: character.gold,
    items: character.items.map((item) => ({ id: item.id, label: item.label })),
    weapon: character.weapon,
    shield: character.shield,
    keywords: [],
    ticks: {},
    rolls: [],
    pending: null,
    fight: null,
    forced: null,
    skipped: [],
    launched: null,
    edits: null,
    changed: null,
    armour: null,
    lasting: [],
    paid: null,
    cast: null,
    series: null,
  };
}

export function initialSession(bookId: string, sectionId: string, character: Character): Session {
  return { bookId, state: initialState(sectionId, character), undo: [] };
}

/**
 * `section` is the section the condition sits on. Only `allTestsFailed` (P38) needs it; without it
 * that condition is false.
 */
export function conditionHolds(condition: Condition, state: GameState, section?: Section): boolean {
  switch (condition.op) {
    case "hasItem":
      return state.items.some((item) => item.id === condition.id);
    case "keyword":
      return state.keywords.some((keyword) => keyword.id === condition.id);
    case "ticked": {
      const tick = state.ticks[condition.id];
      return tick !== undefined && tick.count > 0;
    }
    case "statAtLeast": {
      const value = state.stats[condition.stat];
      return value !== undefined && value >= condition.value;
    }
    case "goldAtLeast":
      return state.gold >= condition.value;
    case "not":
      return !conditionHolds(condition.condition, state, section);
    case "all":
      return condition.conditions.every((entry) => conditionHolds(entry, state, section));
    case "testFailed": {
      // Only a held roll on this section counts. No roll yet, or a pass, keeps the choice locked.
      const pending = state.pending;
      return pending?.kind === "test" && pending.sectionId === state.sectionId && pending.choiceId === undefined && !pending.roll.success;
    }
    case "allTestsFailed":
      return section !== undefined && section.id === state.sectionId && allChoiceTestsFailed(section, state);
    case "canCast":
      // P43: the stand-in box on this section, until spells are on the sheet.
      return state.cast?.sectionId === state.sectionId && state.cast.spells.includes(condition.spell);
    default: {
      const unreachable: never = condition;
      throw new Error(`Unknown condition ${JSON.stringify(unreachable)}`);
    }
  }
}

export function applyEffects(state: GameState, system: SystemDef, effects: readonly Effect[]): GameState {
  const next = cloneState(state);
  for (const effect of effects) applyEffect(next, system, effect);
  return next;
}

/** GNAT: Vitality at 0 ends the adventure (p. 8). */
const VITALITY = "vitality";
const TALENT = "talent";

/**
 * P43: applies steps without noting them on Changed here, as a test result's or a fight's steps are: the
 * card says what they did. Once Vitality reaches 0 the later steps do not apply.
 */
export function applyLive(state: GameState, system: SystemDef, effects: readonly Effect[]): GameState {
  const next = cloneState(state);
  for (const effect of effects) {
    if ((next.stats[VITALITY] ?? 1) <= 0) break;
    applyEffect(next, system, effect);
  }
  return next;
}

/**
 * P41: applies a visit's steps and notes on `changed` what the app did, for the Changed here line. A
 * charge bigger than the pouch takes what is held and says so; a Talent drain at the floor changes
 * nothing and says so. Once Vitality reaches 0 the later steps do not apply ("if you survive"). The
 * Fortune a re-roll spends is not a step and never goes through here. P42: Vitality is noted too; a loss
 * the floor cuts short notes what the text asked for, and a restore the maximum stops says what the text gave
 * or that the stat stays at its maximum.
 */
export function applyTracked(state: GameState, system: SystemDef, effects: readonly Effect[]): GameState {
  const next = cloneState(state);
  for (const effect of effects) {
    if ((next.stats[VITALITY] ?? 1) <= 0) break;
    const changed = changedFor(next);
    if (effect.op === "adjustGold") {
      const had = next.gold;
      applyEffect(next, system, effect);
      changed.gold += next.gold - had;
      if (effect.by < 0 && had + effect.by < 0) {
        changed.short = { asked: (changed.short?.asked ?? 0) + -effect.by, had: changed.short?.had ?? had };
      } else if (effect.by < 0 && changed.short) changed.short = { ...changed.short, asked: changed.short.asked - effect.by };
    } else if (effect.op === "adjustStat" && effect.stat === TALENT) {
      const had = next.stats[TALENT] ?? 0;
      applyEffect(next, system, effect);
      const moved = (next.stats[TALENT] ?? 0) - had;
      const before = changed.talent;
      changed.talent += moved;
      if (effect.by < 0 && moved > effect.by) {
        // The floor cut this loss short. With no Talent moved on the visit, the line says it stays at the floor;
        // P42: otherwise it says what the text asked for, counting earlier changes on the visit as they moved.
        if (changed.talent < 0) changed.talentAsked = (changed.talentAsked ?? Math.max(0, -before)) + -effect.by;
        else changed.talentFloor = true;
      } else if (effect.by < 0 && changed.talentAsked !== undefined) changed.talentAsked += -effect.by;
      noteRestore(changed, "talent", effect.by, moved, before);
    } else if (effect.op === "adjustStat" && effect.stat === VITALITY) {
      const had = next.stats[VITALITY] ?? 0;
      applyEffect(next, system, effect);
      const moved = (next.stats[VITALITY] ?? 0) - had;
      const before = changed.vitality;
      changed.vitality += moved;
      noteRestore(changed, "vitality", effect.by, moved, before);
    } else if (effect.op === "addItem") {
      const held = next.items.some((item) => item.id === effect.id);
      applyEffect(next, system, effect);
      if (!held) changed.items.push({ label: effect.label, added: true });
      if (effect.advantage && !changed.notes.includes("advantageNotApplied")) changed.notes.push("advantageNotApplied");
    } else if (effect.op === "removeItem") {
      const item = next.items.find((entry) => entry.id === effect.id);
      applyEffect(next, system, effect);
      if (item) changed.items.push({ label: item.label, added: false });
    } else if (effect.op === "wound") {
      // P43: a Wound on arrival is noted as Vitality; one ignored with armour moves nothing.
      const had = next.stats[VITALITY] ?? 0;
      applyEffect(next, system, effect);
      changed.vitality += (next.stats[VITALITY] ?? 0) - had;
    } else if (effect.op === "restoreMax") {
      // P43: noted as the stat it raised, or that it was already at its maximum.
      const had = next.stats[effect.stat] ?? 0;
      applyEffect(next, system, effect);
      const moved = (next.stats[effect.stat] ?? 0) - had;
      const more = moreFor(changed);
      more.restored = [...(more.restored ?? []), { stat: effect.stat, from: had, to: had + moved }];
    } else if (effect.op === "armourDamage" || effect.op === "armourRepair") {
      const worn = next.armour !== null;
      applyEffect(next, system, effect);
      const more = moreFor(changed);
      if (effect.op === "armourDamage") more.armour = worn ? "damaged" : "none";
      else if (worn) more.armour = "repaired";
    } else if (effect.op === "lasting") {
      const already = next.lasting.some((entry) => entry.id === effect.id);
      applyEffect(next, system, effect);
      if (!already) {
        const more = moreFor(changed);
        more.started = [...(more.started ?? []), effect.id];
      }
    } else applyEffect(next, system, effect);
    next.changed = changed;
  }
  if (next.changed && changedNothing(next.changed)) next.changed = null;
  return next;
}

/**
 * P42: a restore the maximum stopped. With nothing raised on the visit, the line says the stat stays at its
 * maximum; otherwise it says what the text gave in all, counting earlier rises on the visit as they moved.
 */
function noteRestore(changed: ChangedHere, stat: "talent" | "vitality", by: number, moved: number, before: number): void {
  const given = stat === "talent" ? "talentGiven" : "vitalityGiven";
  if (by > 0 && moved < by) {
    if (changed[stat] > 0) changed[given] = (changed[given] ?? Math.max(0, before)) + by;
    else changed[stat === "talent" ? "talentCeiling" : "vitalityCeiling"] = true;
  } else if (by > 0 && changed[given] !== undefined) changed[given] += by;
}

/** P43: the record's armour, lasting and restore notes, made on first use. */
export function moreFor(changed: ChangedHere): ChangedArmour {
  if (!changed.more) changed.more = {};
  return changed.more;
}

/** This visit's record, or a fresh one. */
function changedFor(state: GameState): ChangedHere {
  const current = state.changed;
  if (current && current.sectionId === state.sectionId) return current;
  return emptyChanged(state.sectionId);
}

/** P42: a record with nothing changed yet. */
export function emptyChanged(sectionId: string): ChangedHere {
  return { sectionId, gold: 0, talent: 0, vitality: 0, items: [], notes: [] };
}

export function changedNothing(changed: ChangedHere): boolean {
  return (
    changed.gold === 0 &&
    !changed.short &&
    changed.talent === 0 &&
    !changed.talentFloor &&
    !changed.talentCeiling &&
    !changed.vitalityCeiling &&
    changed.vitality === 0 &&
    changed.items.length === 0 &&
    changed.notes.length === 0 &&
    !changed.more?.armour &&
    (changed.more?.started ?? []).length === 0 &&
    (changed.more?.ended ?? []).length === 0 &&
    (changed.more?.restored ?? []).length === 0
  );
}

function applyEffect(state: GameState, system: SystemDef, effect: Effect): void {
  switch (effect.op) {
    case "addItem":
      if (!state.items.some((item) => item.id === effect.id)) {
        state.items.push({ id: effect.id, label: effect.label });
      }
      return;
    case "removeItem":
      state.items = state.items.filter((item) => item.id !== effect.id);
      return;
    case "gainKeyword":
      if (!state.keywords.some((keyword) => keyword.id === effect.id)) {
        state.keywords.push({ id: effect.id, label: effect.label });
      }
      return;
    case "tick": {
      const current = state.ticks[effect.id];
      state.ticks[effect.id] = {
        label: effect.label,
        count: (current?.count ?? 0) + 1,
      };
      return;
    }
    case "adjustStat": {
      const def = system.stats.find((stat) => stat.id === effect.stat);
      const current = state.stats[effect.stat];
      if (!def || current === undefined) throw new Error(`Unknown stat ${effect.stat}`);
      const ceiling = Math.min(def.max, state.maxima[effect.stat] ?? def.max);
      state.stats[effect.stat] = Math.min(ceiling, Math.max(def.min, current + effect.by));
      return;
    }
    case "adjustGold":
      state.gold = Math.max(0, state.gold + effect.by);
      return;
    case "wound": {
      // P43: each Wound is its own step. One the player ignores with armour spends a use of its protection.
      const def = system.stats.find((stat) => stat.id === VITALITY);
      for (let at = 0; at < effect.count; at += 1) {
        if (effect.ignoreWithArmour && !effect.ignoresArmour && state.armour && canIgnore(state.armour)) {
          state.armour = { ...state.armour, left: state.armour.left - 1 };
          continue;
        }
        const current = state.stats[VITALITY];
        if (current === undefined) throw new Error(`Unknown stat ${VITALITY}`);
        state.stats[VITALITY] = Math.max(def?.min ?? 0, current - 1);
      }
      return;
    }
    case "armourDamage":
      if (state.armour) state.armour = { ...state.armour, left: 0 };
      return;
    case "armourRepair":
      if (state.armour && (!effect.only || effect.only.includes(state.armour.kind))) state.armour = { ...state.armour, left: ARMOUR_RATING[state.armour.kind] };
      return;
    case "restoreMax": {
      const def = system.stats.find((stat) => stat.id === effect.stat);
      if (!def || state.stats[effect.stat] === undefined) throw new Error(`Unknown stat ${effect.stat}`);
      state.stats[effect.stat] = Math.min(def.max, state.maxima[effect.stat] ?? def.max);
      return;
    }
    case "lasting":
      // P43: the same source never stacks, even coming back.
      if (!state.lasting.some((entry) => entry.id === effect.id)) {
        state.lasting = [
          ...state.lasting,
          {
            id: effect.id,
            stat: effect.stat,
            by: effect.by,
            endsAt: Array.isArray(effect.endsAt) ? [...effect.endsAt] : "manual",
            label: effect.label,
            ...(effect.item ? { item: effect.item } : {}),
            from: state.sectionId,
          },
        ];
      }
      return;
    default: {
      const unreachable: never = effect;
      throw new Error(`Unknown effect ${JSON.stringify(unreachable)}`);
    }
  }
}

export function recordRoll(state: GameState, roll: GameState["rolls"][number]): GameState["rolls"] {
  return [...state.rolls, roll].slice(-ROLL_LIMIT);
}
