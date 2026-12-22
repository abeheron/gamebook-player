import type { ChangedArmour, ChangedHere, Character, Condition, Effect, GameState, Section, Session, SystemDef } from "../format/types";
import { allChoiceTestsFailed } from "./launched";
import { ARMOUR_RATING, canIgnore } from "./armour";
import { addToSheet, countOf, loseWeapon, plural, removeFromSheet } from "./items";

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
    items: character.items.map((item) => ({ ...item })),
    weapon: character.weapon,
    wielding: null,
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
    drops: [],
    here: null,
    dieRoll: null,
    dieTableRoll: null,
    spellCast: null,
    boughtOnce: [],
    assaultValue: null,
    checkersWon: 0,
    checkers: null,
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
      return countOf(state, condition.id) >= (condition.count ?? 1);
    case "any":
      return condition.conditions.some((entry) => conditionHolds(entry, state, section));
    case "hasWeapon":
      return state.weapon !== null;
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
    case "testPassed": {
      const pending = state.pending;
      return pending?.kind === "test" && pending.sectionId === state.sectionId && pending.choiceId === undefined && pending.roll.success;
    }
    case "allTestsFailed":
      return section !== undefined && section.id === state.sectionId && allChoiceTestsFailed(section, state);
    case "canCast":
      // P49: a spell cast (or the Feather ring used) on this visit. P43's stand-in box still counts in older saves.
      return (
        (state.spellCast?.sectionId === state.sectionId && (state.spellCast.succeeded as string[]).includes(condition.spell)) ||
        (state.cast?.sectionId === state.sectionId && state.cast.spells.includes(condition.spell))
      );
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
      // P44: a counted item says how many: "Rations +2".
      if (effect.count !== undefined && effect.count > 1) changed.items.push({ label: plural(effect.label), added: true, by: effect.count });
      else if (!held) changed.items.push({ label: effect.label, added: true });
      if (effect.advantage && !changed.notes.includes("advantageNotApplied")) changed.notes.push("advantageNotApplied");
    } else if (effect.op === "removeItem") {
      const item = next.items.find((entry) => entry.id === effect.id);
      const had = countOf(next, effect.id);
      applyEffect(next, system, effect);
      const moved = had - countOf(next, effect.id);
      // P44: an amount says how many went: "Rations −2 (ruined)". A plain removal names the item.
      if (item && effect.amount !== undefined) changed.items.push({ label: plural(item.label), added: false, by: -moved, ...(effect.why ? { why: effect.why } : {}) });
      else if (item) changed.items.push({ label: item.label, added: false, ...(effect.why ? { why: effect.why } : {}) });
    } else if (effect.op === "meal") {
      // P44, §490's shape: one ration eaten, or the stat moves when there is none.
      const had = countOf(next, effect.item);
      const label = next.items.find((entry) => entry.id === effect.item)?.label ?? "Ration";
      if (had > 0) {
        removeFromSheet(next, effect.item, 1);
        changed.items.push({ label: plural(label), added: false, by: -1 });
      } else {
        const before = next.stats[effect.stat] ?? 0;
        applyEffect(next, system, { op: "adjustStat", stat: effect.stat, by: effect.by });
        const moved = (next.stats[effect.stat] ?? 0) - before;
        if (effect.stat === TALENT) changed.talent += moved;
        else if (effect.stat === VITALITY) changed.vitality += moved;
        moreFor(changed).hungry = effect.stat;
      }
    } else if (effect.op === "loseWeapon") {
      const shield = next.shield;
      const label = loseWeapon(next);
      if (label) moreFor(changed).weaponLost = { label, shield };
    } else if (effect.op === "adjustMax") {
      applyEffect(next, system, effect);
      const def = system.stats.find((stat) => stat.id === effect.stat);
      const more = moreFor(changed);
      more.maxLowered = [...(more.maxLowered ?? []), { stat: effect.stat, to: Math.min(def?.max ?? 0, next.maxima[effect.stat] ?? def?.max ?? 0) }];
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
    } else if (effect.op === "gainKeyword") {
      // P48: a keyword gained on arrival is named on Changed here, unless it was already held.
      const held = next.keywords.some((keyword) => keyword.id === effect.id);
      applyEffect(next, system, effect);
      if (!held) {
        const more = moreFor(changed);
        more.keywords = [...(more.keywords ?? []), effect.label];
      }
    } else if (effect.op === "setAssault" || effect.op === "adjustAssault") {
      // P50: the assault value set or moved here, noted for Changed here.
      applyEffect(next, system, effect);
      const more = moreFor(changed);
      const now = next.assaultValue ?? 0;
      if (effect.op === "setAssault") more.assault = { set: true, by: 0, now };
      else more.assault = { ...more.assault, by: (more.assault?.by ?? 0) + effect.by, now };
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
    (changed.more?.restored ?? []).length === 0 &&
    !changed.more?.weaponLost &&
    !changed.more?.hungry &&
    (changed.more?.handed ?? []).length === 0 &&
    (changed.more?.maxLowered ?? []).length === 0 &&
    (changed.more?.keywords ?? []).length === 0 &&
    !(changed.more?.assault?.set || changed.more?.assault?.by)
  );
}

function applyEffect(state: GameState, system: SystemDef, effect: Effect): void {
  switch (effect.op) {
    case "addItem": {
      // P44: a held id adds to its count only when the step gives a count; older single items stay single.
      const { op: _op, advantage: _advantage, ...spec } = effect;
      if (state.items.some((item) => item.id === effect.id) && effect.count === undefined) return;
      addToSheet(state, spec);
      return;
    }
    case "removeItem":
      removeFromSheet(state, effect.id, effect.amount ?? "all");
      return;
    case "loseWeapon":
      loseWeapon(state);
      return;
    case "wear":
      state.armour = { kind: effect.kind, left: ARMOUR_RATING[effect.kind] };
      return;
    case "addShield":
      state.shield = true;
      return;
    case "adjustMax": {
      const def = system.stats.find((stat) => stat.id === effect.stat);
      if (!def) throw new Error(`Unknown stat ${effect.stat}`);
      const max = Math.max(def.min, Math.min(def.max, (state.maxima[effect.stat] ?? def.max) + effect.by));
      state.maxima[effect.stat] = max;
      const current = state.stats[effect.stat];
      if (current !== undefined && current > max) state.stats[effect.stat] = max;
      return;
    }
    case "meal":
      if (countOf(state, effect.item) > 0) removeFromSheet(state, effect.item, 1);
      else applyEffect(state, system, { op: "adjustStat", stat: effect.stat, by: effect.by });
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
    case "setAssault":
      state.assaultValue = effect.value;
      return;
    case "adjustAssault":
      state.assaultValue = (state.assaultValue ?? 0) + effect.by;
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

/** P49: a failed spell cast on this visit waits for a Fortune re-roll or Destroy / Keep. */
export function spellCastPending(state: Pick<GameState, "spellCast" | "sectionId">): boolean {
  return state.spellCast?.sectionId === state.sectionId && state.spellCast.active?.outcome === "pending";
}
