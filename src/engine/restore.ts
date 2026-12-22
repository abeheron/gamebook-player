import type { Book, GameState, RollRecord, Session, SheetBase, SpellKind, SystemDef, WeaponType } from "../format/types";
import { WEAPONS } from "./creation";
import { sectionMap } from "../format/validate";
import { parseDice } from "./dice";
import { skillTestSuccess } from "./test-result";
import { testTarget } from "./target";
import { choiceTests, heldTestDef } from "./launched";
import { ARMOUR_RATING, fromBase, isArmourKind } from "./armour";
import { SPELL_KINDS } from "./spells";
import { CHECKERS_ROLL } from "./checkers";

const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;

/** Rejects saves that do not match the book currently in memory. */
export function canRestore(value: unknown, book: Book, system: SystemDef): value is Session {
  if (!isRecord(value)) return false;
  if (value.bookId !== book.id) return false;
  const history = value.undo;
  if (!Array.isArray(history) || history.length > 50) return false;
  if (!isState(value.state, book, system)) return false;
  return history.every((entry) => isState(entry, book, system));
}

function isState(value: unknown, book: Book, system: SystemDef): value is GameState {
  if (!isRecord(value)) return false;
  if (typeof value.sectionId !== "string" || !sectionMap(book).has(value.sectionId)) return false;
  if (!isRecord(value.stats)) return false;
  if (Object.keys(value.stats).length !== system.stats.length) return false;
  for (const stat of system.stats) {
    const current = value.stats[stat.id];
    if (typeof current !== "number" || !Number.isInteger(current)) return false;
    if (current < stat.min || current > stat.max) return false;
  }
  if (!maximaFit(value.maxima, value.stats, system)) return false;
  // P44: None, or a type; a bow is ranged. The weapon in use may be a named item on the sheet.
  if (value.weapon !== null && (typeof value.weapon !== "string" || ![...WEAPONS, "ranged"].includes(value.weapon as WeaponType))) return false;
  if (typeof value.shield !== "boolean") return false;
  if (value.wielding !== null && !(typeof value.wielding === "string" && Array.isArray(value.items) && value.items.some((item) => isRecord(item) && item.id === value.wielding && item.weapon === value.weapon))) return false;
  if (!Array.isArray(value.skills) || !skillsFit(value.skills, system)) return false;
  if (typeof value.gold !== "number" || !Number.isSafeInteger(value.gold) || value.gold < 0) return false;
  if (!Array.isArray(value.items) || value.items.length > 80 || !value.items.every(isItem)) return false;
  if (!Array.isArray(value.keywords) || !value.keywords.every(isNamed)) return false;
  // P44: drops with their sections, and this visit's takes.
  if (!Array.isArray(value.drops) || value.drops.length > 40 || !value.drops.every((drop) => isDrop(drop, book))) return false;
  if (!isHere(value.here, value.sectionId as string, book)) return false;
  if (!isRecord(value.ticks)) return false;
  for (const tick of Object.values(value.ticks)) {
    if (!isRecord(tick)) return false;
    if (typeof tick.label !== "string" || tick.label.length === 0 || tick.label.length > 80) return false;
    if (typeof tick.count !== "number" || !Number.isInteger(tick.count) || tick.count < 1 || tick.count > 99) {
      return false;
    }
  }
  if (!Array.isArray(value.rolls) || value.rolls.length > 40 || !value.rolls.every(isRoll)) return false;
  if (!isFight(value.fight, value.sectionId as string, book)) return false;
  if (!isForced(value.forced, value.sectionId as string, book)) return false;
  if (!isSkipped(value.skipped, value.sectionId as string, book)) return false;
  if (!isLaunched(value.launched, value.sectionId as string, book)) return false;
  if (!isEdits(value.edits, value.sectionId as string, book)) return false;
  if (!isChanged(value.changed, value.sectionId as string)) return false;
  // P43: armour, lasting changes, payments, spell boxes and a series test.
  if (!isArmour(value.armour)) return false;
  if (!Array.isArray(value.lasting) || value.lasting.length > 12 || !value.lasting.every((entry) => isLasting(entry, book, system))) return false;
  if (!isPaid(value.paid, value.sectionId as string, book, system)) return false;
  if (!isCast(value.cast, value.sectionId as string)) return false;
  if (!isSeries(value.series, value.sectionId as string, book, system)) return false;
  // P49: this visit's spell casts, and the buy-once rows already bought.
  if (!isSpellCast(value.spellCast, value.sectionId as string)) return false;
  if (!isBoughtOnce(value.boughtOnce, book)) return false;
  // P50: the assault value, the gross wins at checkers, and this visit's checkers game.
  if (!(value.assaultValue === null || Number.isSafeInteger(value.assaultValue))) return false;
  if (!isCount(value.checkersWon)) return false;
  if (!isCheckers(value, book)) return false;
  // P39: a won fight has no round left to play.
  if (isRecord(value.fight) && value.fight.won === true && value.pending !== null) return false;
  // A settled test before a fight cannot also be held as a roll.
  if (isRecord(value.fight) && value.fight.test !== undefined && isRecord(value.pending) && value.pending.kind === "test") return false;
  if (value.pending === null) return true;
  const pending = value.pending;
  if (!isRecord(pending) || pending.sectionId !== value.sectionId) return false;
  if (pending.kind === "combat") {
    const combat = sectionMap(book).get(value.sectionId)?.combat;
    if (!combat) return false;
    // A fight that waits for its test cannot have rounds yet.
    if (combat.afterTest && !(isRecord(value.fight) && value.fight.test !== undefined)) return false;
    const round = pending.round;
    // P43: after the last round, the fight may wait for the Wound's test.
    const due = isRecord(value.fight) && value.fight.hookDue === round;
    return typeof round === "number" && Number.isInteger(round) && round >= 1 && (round < combat.rounds || (due && round === combat.rounds));
  }
  if (pending.kind !== "test") return false;
  // P38: a held choice test cannot also be listed as settled.
  if (isRecord(value.launched) && Array.isArray(value.launched.failed) && value.launched.failed.includes(pending.choiceId)) return false;
  return isHeldTest(pending, value as unknown as GameState, book, system);
}

/** P38: settled failed choice tests on this section, each listed once. Older saves have none. */
function isLaunched(value: unknown, sectionId: string, book: Book): boolean {
  if (value === null) return true;
  if (!isRecord(value) || Object.keys(value).length !== 2 || value.sectionId !== sectionId) return false;
  const section = sectionMap(book).get(sectionId);
  if (!section) return false;
  const ids = new Set(choiceTests(section).map((choice) => choice.id));
  const failed = value.failed;
  if (!Array.isArray(failed) || failed.length === 0 || new Set(failed).size !== failed.length) return false;
  return failed.every((id) => typeof id === "string" && ids.has(id));
}

/**
 * A held roll matches its test: the section's, or (P38) a choice's own test, named by `choiceId`. A
 * two-skill test stores the picked skill, and the target is worked out as the roll did.
 */
function isHeldTest(pending: Record<string, unknown>, state: GameState, book: Book, system: SystemDef): boolean {
  const section = sectionMap(book).get(state.sectionId);
  if (!section) return false;
  for (const key of Object.keys(pending)) if (!["kind", "sectionId", "roll", "selected", "choiceId", "skill", "base", "ignored"].includes(key)) return false;
  // P43: the sheet before the result's steps, and the Wounds ignored with armour.
  if (pending.base !== undefined && !isBase(pending.base, book, system)) return false;
  if (pending.ignored !== undefined && !(Array.isArray(pending.ignored) && pending.ignored.length <= 9 && pending.ignored.every((entry) => typeof entry === "number" && Number.isInteger(entry) && entry >= 0 && entry < 9))) return false;
  if (pending.choiceId !== undefined && (typeof pending.choiceId !== "string" || !choiceTests(section).some((choice) => choice.id === pending.choiceId))) {
    return false;
  }
  const test = heldTestDef(section, { ...(typeof pending.choiceId === "string" ? { choiceId: pending.choiceId } : {}) });
  if (!test || !isRoll(pending.roll) || pending.roll.id !== test.id || pending.roll.dice !== test.dice) return false;
  // Only a two-skill test stores its pick, and the pick is one of its two skills.
  if (test.skills ? typeof pending.skill !== "string" || !test.skills.includes(pending.skill) : pending.skill !== undefined) return false;
  let parsed;
  try {
    parsed = parseDice(test.dice);
  } catch {
    return false;
  }
  if (pending.roll.faces.length !== parsed.count) return false;
  if (pending.roll.faces.some((face) => face < 1 || face > parsed.sides)) return false;
  const total = pending.roll.faces.reduce((sum, face) => sum + face, parsed.modifier);
  if (pending.roll.total !== total) return false;
  if (state.stats[test.stat] === undefined) return false;
  // P43: the roll was judged on the sheet before its steps.
  const judged = isRecord(pending.base) ? fromBase(state, pending.base as unknown as SheetBase, system.fortuneStat) : state;
  const target = testTarget(test, judged, system, typeof pending.skill === "string" ? pending.skill : undefined);
  if (pending.roll.success !== skillTestSuccess(pending.roll.faces, total, target)) return false;
  if (pending.selected === null) return true;
  return typeof pending.selected === "number" && Number.isInteger(pending.selected) && pending.selected >= 0 && pending.selected < pending.roll.faces.length;
}

function isRoll(value: unknown): value is RollRecord {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || !ID.test(value.id)) return false;
  if (typeof value.label !== "string" || value.label.length === 0 || value.label.length > 160) return false;
  if (typeof value.dice !== "string") return false;
  if (typeof value.total !== "number" || !Number.isInteger(value.total)) return false;
  if (typeof value.success !== "boolean") return false;
  if (value.rerolls !== undefined && !isRerolls(value.rerolls)) return false;
  if (value.armour !== undefined && value.armour !== true) return false;
  return Array.isArray(value.faces) && value.faces.every((face) => typeof face === "number" && Number.isInteger(face));
}

const CAUSES = new Set(["disadvantage", "two-handed", "fortune", "advantage"]);

function isRerolls(value: unknown): boolean {
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) return false;
  return value.every(
    (entry) =>
      isRecord(entry) &&
      Object.keys(entry).length === 4 &&
      [entry.index, entry.from, entry.to].every((number) => typeof number === "number" && Number.isInteger(number) && number >= 0 && number <= 100) &&
      typeof entry.by === "string" &&
      CAUSES.has(entry.by),
  );
}

/** P35: a fight set-up on this section's combat. Older saves have none. */
function isFight(value: unknown, sectionId: string, book: Book): boolean {
  if (value === null) return true;
  if (!isRecord(value) || value.sectionId !== sectionId) return false;
  const section = sectionMap(book).get(sectionId);
  const combat = section?.combat;
  if (!section || !combat) return false;
  for (const key of Object.keys(value)) if (!["sectionId", "test", "roll", "ticked", "won", "firstWound", "hookDue", "hooks", "woundEnded", "devArmed", "invulnerableRounds", "fireballRounds"].includes(key)) return false;
  if (value.devArmed !== undefined && value.devArmed !== true) return false;
  // P43: a Wound hook's test due or taken, and a first Wound that ended the fight.
  const round = (entry: unknown) => typeof entry === "number" && Number.isInteger(entry) && entry >= 1 && entry <= combat.rounds;
  // P49: rounds an Invulnerability spell gave back, and rounds a Fireball won (group fights only).
  const rounds = (entry: unknown) => Array.isArray(entry) && entry.length >= 1 && new Set(entry).size === entry.length && entry.every(round);
  if (value.invulnerableRounds !== undefined && !rounds(value.invulnerableRounds)) return false;
  if (value.fireballRounds !== undefined && !(combat.group && rounds(value.fireballRounds))) return false;
  if (value.hookDue !== undefined && !(combat.onWound?.test && round(value.hookDue))) return false;
  if (value.woundEnded !== undefined && !(combat.onWound?.turnTo !== undefined && round(value.woundEnded))) return false;
  if (value.hooks !== undefined) {
    if (!combat.onWound?.test || !Array.isArray(value.hooks) || value.hooks.length > combat.rounds) return false;
    if (!value.hooks.every((entry) => isRecord(entry) && round(entry.round) && isRoll(entry.roll) && Number.isInteger(entry.before) && Number.isInteger(entry.after))) return false;
  }
  // P42: only a fight with first-Wound steps marks its first Wound.
  if (value.firstWound !== undefined && !(combat.onFirstWound && isFirstWound(value.firstWound, sectionId, combat.rounds))) return false;
  // P39: only a fight with no single win destination stays here, marked won.
  if (value.won !== undefined && (value.won !== true || combat.then !== undefined)) return false;
  const ticked = value.ticked;
  if (!Array.isArray(ticked) || new Set(ticked).size !== ticked.length) return false;
  if (!ticked.every((id) => typeof id === "string" && (combat.unless ?? []).some((box) => box.id === id))) return false;
  if (value.test === undefined) return value.roll === undefined;
  const test = section.test;
  if (!test || !combat.afterTest) return false;
  if (value.test === "skipped") return test.optional === true && value.roll === undefined;
  if (value.test !== "pass" && value.test !== "fail") return false;
  return isRoll(value.roll) && value.roll.id === test.id && value.roll.success === (value.test === "pass");
}

/** P42: the round that took a fight's first-Wound steps, the Talent it moved and the record before it. */
function isFirstWound(value: unknown, sectionId: string, rounds: number): boolean {
  if (!isRecord(value) || Object.keys(value).length !== 3) return false;
  const round = value.round;
  if (typeof round !== "number" || !Number.isInteger(round) || round < 1 || round > rounds) return false;
  const talent = value.talent;
  if (typeof talent !== "number" || !Number.isInteger(talent) || talent > 0 || talent < -20) return false;
  return isChanged(value.before, sectionId);
}

/** P39: hand changes on this Manual section. Older saves have none. */
function isEdits(value: unknown, sectionId: string, book: Book): boolean {
  if (value === null) return true;
  if (!isRecord(value) || Object.keys(value).length !== 2 || value.sectionId !== sectionId) return false;
  // P42: or on a section whose change is Not applied yet.
  const section = sectionMap(book).get(sectionId);
  if (section?.manual !== true && section?.byHand === undefined) return false;
  const from = value.from;
  if (!isRecord(from) || Object.keys(from).length !== 3) return false;
  return ["talent", "vitality", "gold"].every((key) => typeof from[key] === "number" && Number.isSafeInteger(from[key]) && (from[key] as number) >= 0);
}

/** P41: what the app changed on this visit. Older saves have none. */
function isChanged(value: unknown, sectionId: string): boolean {
  if (value === null) return true;
  if (!isRecord(value) || value.sectionId !== sectionId) return false;
  const allowed = new Set(["sectionId", "gold", "short", "talent", "talentFloor", "talentAsked", "talentCeiling", "talentGiven", "vitality", "vitalityCeiling", "vitalityGiven", "items", "notes", "more"]);
  if ("more" in value && !(isRecord(value.more) && isAssaultNote(value.more.assault))) return false;
  if (Object.keys(value).some((key) => !allowed.has(key))) return false;
  const whole = (entry: unknown) => typeof entry === "number" && Number.isSafeInteger(entry);
  if (!whole(value.gold) || !whole(value.talent) || !whole(value.vitality)) return false;
  if ("talentAsked" in value && !(whole(value.talentAsked) && (value.talentAsked as number) > 0)) return false;
  if ("talentCeiling" in value && value.talentCeiling !== true) return false;
  if ("vitalityCeiling" in value && value.vitalityCeiling !== true) return false;
  for (const key of ["talentGiven", "vitalityGiven"]) if (key in value && !(whole(value[key]) && (value[key] as number) > 0)) return false;
  if ("short" in value && !(isRecord(value.short) && whole(value.short.asked) && whole(value.short.had))) return false;
  if ("talentFloor" in value && value.talentFloor !== true) return false;
  if (!Array.isArray(value.items) || value.items.length > 40) return false;
  if (!value.items.every((item) => isRecord(item) && typeof item.label === "string" && item.label.length <= 80 && typeof item.added === "boolean")) return false;
  return Array.isArray(value.notes) && value.notes.length <= 2 && value.notes.every((note) => note === "advantageNotApplied" || note === "poisonedByFirstWound");
}

/** P37: a held enter jump is one of this section's own enter checks. */
function isForced(value: unknown, sectionId: string, book: Book): boolean {
  if (value === null) return true;
  return isSkipNote(value, book) && isRecord(value) && value.from === sectionId;
}

/** P37: the jumps that led here, in order, each one a section's own jump, ending on this section. */
function isSkipped(value: unknown, sectionId: string, book: Book): boolean {
  if (!Array.isArray(value) || value.length > 20) return false;
  if (!value.every((entry) => isSkipNote(entry, book))) return false;
  const notes = value as { from: string; to: string }[];
  for (let index = 1; index < notes.length; index += 1) {
    if (notes[index]?.from !== notes[index - 1]?.to) return false;
  }
  const last = notes[notes.length - 1];
  return !last || last.to === sectionId;
}

function isSkipNote(value: unknown, book: Book): boolean {
  if (!isRecord(value) || Object.keys(value).length !== 3) return false;
  if (typeof value.from !== "string" || typeof value.to !== "string") return false;
  // P40: any of the section's enter checks that goes to `to`, not only a single jump.
  const jumps = sectionMap(book).get(value.from)?.enter?.jumps ?? [];
  if (!jumps.some((jump) => jump.to === value.to)) return false;
  const because = value.because;
  return Array.isArray(because) && because.length <= 12 && because.every((entry) => isJumpReason(entry));
}

/** P40: one check named in a jump's reason. */
function isJumpReason(value: unknown): boolean {
  if (!isRecord(value) || Object.keys(value).length !== 4) return false;
  if (value.kind !== "keyword" && value.kind !== "ticked" && value.kind !== "other") return false;
  if (typeof value.held !== "boolean") return false;
  return typeof value.id === "string" && typeof value.label === "string" && value.label.length <= 80;
}

/** Each stored ceiling names a known stat, stays inside the system bounds, and is not below the current value. */
function maximaFit(value: unknown, stats: Record<string, unknown>, system: SystemDef): boolean {
  if (!isRecord(value)) return false;
  for (const [id, max] of Object.entries(value)) {
    const def = system.stats.find((stat) => stat.id === id);
    if (!def || typeof max !== "number" || !Number.isInteger(max)) return false;
    if (max < def.min || max > def.max) return false;
    const current = stats[id];
    if (typeof current !== "number" || current > max) return false;
  }
  return true;
}

function skillsFit(value: unknown[], system: SystemDef): boolean {
  const seen = new Set<string>();
  for (const entry of value) {
    if (!isRecord(entry) || Object.keys(entry).length !== 2) return false;
    if (typeof entry.id !== "string" || !ID.test(entry.id) || seen.has(entry.id)) return false;
    if (!system.skills.some((skill) => skill.id === entry.id)) return false;
    if (typeof entry.bonus !== "number" || !Number.isInteger(entry.bonus)) return false;
    if (entry.bonus < system.basicSkillBonus || entry.bonus > 99) return false;
    seen.add(entry.id);
  }
  return true;
}

/** P44: an item with its count, weight, value and kind. A dropped thing may be worn armour or the shield. */
function isItem(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const { count, heavy, treasure, weapon, held, drag, armour, shield, charges, ...named } = value;
  if (!isNamed(named)) return false;
  const whole = (entry: unknown, min: number, max: number) => entry === undefined || (typeof entry === "number" && Number.isInteger(entry) && entry >= min && entry <= max);
  if (!whole(count, 2, 999) || !whole(heavy, 0, 9) || !whole(treasure, 0, 9999) || !whole(charges, 0, 99)) return false;
  if (weapon !== undefined && ![...WEAPONS, "ranged"].includes(weapon as WeaponType)) return false;
  if (held !== undefined && held !== true) return false;
  if (shield !== undefined && shield !== true) return false;
  if (drag !== undefined && !(typeof drag === "string" && ID.test(drag))) return false;
  return armour === undefined || (armour !== null && isArmour(armour));
}

function isDrop(value: unknown, book: Book): boolean {
  if (!isRecord(value) || Object.keys(value).length !== 3) return false;
  return typeof value.id === "string" && /^d\d{1,4}$/.test(value.id) && typeof value.at === "string" && sectionMap(book).has(value.at) && isItem(value.item);
}

/** P44: this visit's Items here record. */
function isHere(value: unknown, sectionId: string, book: Book): boolean {
  if (value === null) return true;
  if (!isRecord(value) || value.sectionId !== sectionId || !sectionMap(book).has(sectionId)) return false;
  for (const key of Object.keys(value)) if (!["sectionId", "taken", "events", "ate", "obstacle"].includes(key)) return false;
  if (!Array.isArray(value.taken) || value.taken.length > 40 || !value.taken.every((id) => typeof id === "string" && id.length <= 41)) return false;
  if (!Array.isArray(value.events) || value.events.length > 80 || !value.events.every((event) => isRecord(event) && ["take", "drop", "pickUp", "lose"].includes(event.kind as string))) return false;
  if (value.obstacle !== undefined && !isRoll(value.obstacle)) return false;
  if (value.ate !== undefined && !(isRecord(value.ate) && Array.isArray(value.ate.rations) && Array.isArray(value.ate.vitality))) return false;
  return true;
}

function isNamed(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    ID.test(value.id) &&
    typeof value.label === "string" &&
    value.label.length > 0 &&
    value.label.length <= 80 &&
    Object.keys(value).length === 2
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** P43: worn armour, or none. */
function isArmour(value: unknown): boolean {
  if (value === null) return true;
  if (!isRecord(value) || Object.keys(value).length !== 2 || !isArmourKind(value.kind)) return false;
  const left = value.left;
  return typeof left === "number" && Number.isInteger(left) && left >= 0 && left <= ARMOUR_RATING[value.kind];
}

/** P43: a lasting change in effect, on a known stat, ending at sections of this book or by hand. */
function isLasting(value: unknown, book: Book, system: SystemDef): boolean {
  if (!isRecord(value)) return false;
  for (const key of Object.keys(value)) if (!["id", "stat", "by", "endsAt", "label", "item", "from", "off"].includes(key)) return false;
  if (typeof value.id !== "string" || !ID.test(value.id) || !system.stats.some((stat) => stat.id === value.stat)) return false;
  if (typeof value.by !== "number" || !Number.isInteger(value.by) || value.by === 0 || Math.abs(value.by) > 20) return false;
  if (typeof value.label !== "string" || value.label.length === 0 || value.label.length > 120) return false;
  if (typeof value.from !== "string" || !sectionMap(book).has(value.from)) return false;
  if (value.off !== undefined && value.off !== true) return false;
  if (value.item !== undefined && (typeof value.item !== "string" || value.item.length > 40)) return false;
  if (value.endsAt === "manual") return typeof value.item === "string";
  return Array.isArray(value.endsAt) && value.endsAt.length > 0 && value.endsAt.length <= 6 && value.endsAt.every((id) => typeof id === "string" && sectionMap(book).has(id));
}

/** P43: the sheet before a result's steps, a payment or a series test. */
function isBase(value: unknown, book: Book, system: SystemDef): boolean {
  if (!isRecord(value) || Object.keys(value).length !== 7) return false;
  if (!isRecord(value.stats) || !system.stats.every((stat) => typeof (value.stats as Record<string, unknown>)[stat.id] === "number")) return false;
  if (typeof value.gold !== "number" || !Number.isSafeInteger(value.gold) || value.gold < 0) return false;
  if (!Array.isArray(value.items) || !value.items.every(isItem) || !Array.isArray(value.keywords) || !value.keywords.every(isNamed)) return false;
  if (!isRecord(value.ticks) || !isArmour(value.armour)) return false;
  return Array.isArray(value.lasting) && value.lasting.length <= 12 && value.lasting.every((entry) => isLasting(entry, book, system));
}

/** P43: payments on this visit, by offer id on this section. */
function isPaid(value: unknown, sectionId: string, book: Book, system: SystemDef): boolean {
  if (value === null) return true;
  if (!isRecord(value) || value.sectionId !== sectionId || !isRecord(value.counts)) return false;
  for (const key of Object.keys(value)) if (!["sectionId", "counts", "from", "last", "sold"].includes(key)) return false;
  // P44: the newest purchase of each row and the treasure sold, for the live lines.
  if (value.last !== undefined && !isRecord(value.last)) return false;
  if (value.sold !== undefined && !(Array.isArray(value.sold) && value.sold.length <= 40)) return false;
  const offers = sectionMap(book).get(sectionId)?.offers ?? [];
  const counts = Object.entries(value.counts);
  if (counts.length === 0 && !(Array.isArray(value.sold) && value.sold.length > 0)) return false;
  if (!counts.every(([id, count]) => offers.some((offer) => offer.id === id) && typeof count === "number" && Number.isInteger(count) && count >= 1 && count <= 99)) return false;
  return isBase(value.from, book, system);
}

/** P43: stand-in spell boxes ticked on this section. */
function isCast(value: unknown, sectionId: string): boolean {
  if (value === null) return true;
  if (!isRecord(value) || Object.keys(value).length !== 2 || value.sectionId !== sectionId) return false;
  return Array.isArray(value.spells) && value.spells.length >= 1 && value.spells.length <= 4 && value.spells.every((spell) => typeof spell === "string" && ID.test(spell));
}

/** P49: this visit's spell casts: the latest cast, the spells cast here and the spells kept after a fail. */
function isSpellCast(value: unknown, sectionId: string): boolean {
  if (value === null) return true;
  if (!isRecord(value) || value.sectionId !== sectionId) return false;
  for (const key of Object.keys(value)) if (!["sectionId", "active", "succeeded", "tried", "ringUsed"].includes(key)) return false;
  if (value.ringUsed !== undefined && value.ringUsed !== true) return false;
  const kinds = (entry: unknown) => Array.isArray(entry) && entry.length <= SPELL_KINDS.length && new Set(entry).size === entry.length && entry.every((kind) => SPELL_KINDS.includes(kind as SpellKind));
  if (!kinds(value.succeeded) || !kinds(value.tried)) return false;
  const active = value.active;
  if (active === null) return true;
  if (!isRecord(active) || Object.keys(active).length !== 5) return false;
  if (!SPELL_KINDS.includes(active.spell as SpellKind) || !CAST_CONTEXTS.includes(active.context as string)) return false;
  if (!["pending", "cast", "destroyed", "kept"].includes(active.outcome as string)) return false;
  if (!isRoll(active.roll) || active.roll.faces.length !== 2) return false;
  if (active.selected !== null && !(active.outcome === "pending" && (active.selected === 0 || active.selected === 1))) return false;
  // A pending or failed cast has a failed roll; a cast one passed.
  return active.roll.success === (active.outcome === "cast");
}

const CAST_CONTEXTS = ["section", "fight-unless", "fight-fireball", "fight-invulnerability", "sheet-heal"];

/** P49: buy-once rows bought, as "<section>:<offer>", each a buy-once row in this book. */
function isBoughtOnce(value: unknown, book: Book): boolean {
  if (!Array.isArray(value) || value.length > 40 || new Set(value).size !== value.length) return false;
  return value.every((entry) => {
    if (typeof entry !== "string") return false;
    const [sectionId, offerId, ...rest] = entry.split(":");
    if (rest.length > 0 || !sectionId || !offerId) return false;
    return (sectionMap(book).get(sectionId)?.offers ?? []).some((offer) => offer.id === offerId && offer.once === true);
  });
}

/** P43: the series test's rolls on this section. */
function isSeries(value: unknown, sectionId: string, book: Book, system: SystemDef): boolean {
  if (value === null) return true;
  const series = sectionMap(book).get(sectionId)?.seriesTest;
  if (!series || !isRecord(value) || Object.keys(value).length !== 4 || value.sectionId !== sectionId) return false;
  if (!Array.isArray(value.rolls) || value.rolls.length === 0 || value.rolls.length > series.times || !value.rolls.every((roll) => isRoll(roll) && roll.id === series.id)) return false;
  const last = value.rolls[value.rolls.length - 1] as RollRecord;
  if (value.selected !== null && !(typeof value.selected === "number" && Number.isInteger(value.selected) && value.selected >= 0 && value.selected < last.faces.length)) return false;
  return isBase(value.base, book, system);
}

/** P50: the assault value on Changed here: set, or moved, and the value after it. */
function isAssaultNote(value: unknown): boolean {
  if (value === undefined) return true;
  if (!isRecord(value) || !Object.keys(value).every((key) => ["set", "by", "now"].includes(key))) return false;
  return (value.set === undefined || value.set === true) && Number.isSafeInteger(value.by) && Number.isSafeInteger(value.now);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/**
 * P50: the checkers game held on this visit. Its roll is 2d6 and was allowed to start, and the pouch and the gross
 * wins are what the roll made of the ones before it. The Talent it was judged on is not stored (a lasting change may
 * have been put away since), so the margin is checked against the pass or fail only.
 */
function isCheckers(state: Record<string, unknown>, book: Book): boolean {
  const value = state.checkers;
  if (value === null) return true;
  const game = sectionMap(book).get(state.sectionId as string)?.checkers;
  if (!game || !isRecord(value) || value.sectionId !== state.sectionId || Object.keys(value).length !== 6) return false;
  if (!isCount(value.played) || value.played < 1) return false;
  if (value.selected !== null && value.selected !== 0 && value.selected !== 1) return false;
  const { roll, base, last } = value;
  if (!isRoll(roll) || roll.id !== CHECKERS_ROLL.id || roll.dice !== CHECKERS_ROLL.dice) return false;
  const [first, second] = roll.faces;
  if (roll.faces.length !== 2 || first === undefined || second === undefined || roll.faces.some((face) => face < 1 || face > 6)) return false;
  if (roll.total !== first + second) return false;
  // Double 1 always passes and double 6 always fails.
  if ((roll.total === 2 && !roll.success) || (roll.total === 12 && roll.success)) return false;
  if (!isRecord(base) || !isCount(base.gold) || !isCount(base.won) || base.gold < game.stake || base.won >= game.cap) return false;
  if (!isRecord(last) || !Number.isSafeInteger(last.gold) || !isCount(last.won)) return false;
  const gold = last.gold as number;
  if (roll.success ? gold !== last.won : gold > 0 || last.won !== 0) return false;
  return state.gold === Math.max(0, base.gold + gold) && state.checkersWon === base.won + last.won;
}
