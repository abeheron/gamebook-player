import { isSampleArtId } from "./sample-art";
import type {
  ArmourKind,
  Book,
  ByHand,
  DieCase,
  DieRoll,
  Choice,
  CombatDef,
  Condition,
  Effect,
  FightCondition,
  FightEdge,
  Illustration,
  ItemSpec,
  Obstacle,
  Take,
  WeaponType,
  KeywordBonus,
  NamedValue,
  Offer,
  Section,
  SeriesTest,
  SectionEnter,
  SkillDef,
  SkillRank,
  StatDef,
  SystemDef,
  TestBranch,
  TestDef,
  WoundHook,
} from "./types";

export class BookValidationError extends Error {
  readonly path: string;

  constructor(path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = "BookValidationError";
    this.path = path;
  }
}

const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
const SECTION_ID = /^[0-9]{1,6}$/;
const DICE = /^(\d+)d(\d+)([+-]\d+)?$/;
const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);

const EFFECT_OPS = new Set(["addItem", "removeItem", "gainKeyword", "tick", "adjustStat", "adjustGold", "wound", "armourDamage", "armourRepair", "restoreMax", "lasting", "loseWeapon", "wear", "addShield", "adjustMax", "meal", "setAssault", "adjustAssault"]);
const WEAPON_TYPES = new Set<string>(["one-handed", "long", "two-handed", "ranged"]);
const ARMOUR_KIND_SET = new Set<string>(["light", "medium", "heavy"]);
const EDGES = new Set<string>(["advantage", "disadvantage"]);
const CONDITION_OPS = new Set(["hasItem", "keyword", "ticked", "statAtLeast", "goldAtLeast", "not", "all", "testFailed", "testPassed", "allTestsFailed", "canCast", "any", "hasWeapon"]);
const SPELL_KINDS = new Set(["dispel", "fireball", "flight", "heal", "invulnerability", "swim"]);

export function validateSystem(input: unknown): SystemDef {
  const root = record(input, "system");
  requireKeys(
    root,
    [
      "id",
      "name",
      "attribution",
      "stats",
      "skills",
      "basicSkillBonus",
      "absentSkillPenalty",
      "startingSkills",
      "startingGold",
      "startingItems",
      "fortuneStat",
      "fortuneRerollCost",
    ],
    "system",
  );
  const stats = arrayOf(root.stats, "system.stats", 1, 12).map((entry, index) =>
    validateStat(entry, `system.stats[${index}]`),
  );
  const statIds = new Set<string>();
  for (const stat of stats) {
    if (statIds.has(stat.id)) fail(`system.stats`, `duplicate stat ${stat.id}`);
    statIds.add(stat.id);
  }
  const skills = arrayOf(root.skills, "system.skills", 1, 24).map((entry, index) =>
    validateSkill(entry, `system.skills[${index}]`),
  );
  const skillIds = new Set<string>();
  for (const skill of skills) {
    if (skillIds.has(skill.id)) fail("system.skills", `duplicate skill ${skill.id}`);
    skillIds.add(skill.id);
  }
  const basicSkillBonus = integer(root.basicSkillBonus, "system.basicSkillBonus", 0, 20);
  const absentSkillPenalty = integer(root.absentSkillPenalty, "system.absentSkillPenalty", -20, 20);
  const startingSkills = arrayOf(root.startingSkills, "system.startingSkills", 0, 12).map((entry, index) =>
    validateSkillRank(entry, `system.startingSkills[${index}]`, skills, basicSkillBonus),
  );
  const owned = new Set<string>();
  for (const skill of startingSkills) {
    if (owned.has(skill.id)) fail("system.startingSkills", `duplicate skill ${skill.id}`);
    owned.add(skill.id);
  }
  const startingItems = arrayOf(root.startingItems, "system.startingItems", 0, 24).map((entry, index) =>
    validateNamed(entry, `system.startingItems[${index}]`),
  );
  const itemIds = new Set<string>();
  for (const item of startingItems) {
    if (itemIds.has(item.id)) fail("system.startingItems", `duplicate item ${item.id}`);
    itemIds.add(item.id);
  }
  return {
    id: identifier(root.id, "system.id"),
    name: text(root.name, "system.name", 1, 80),
    attribution: text(root.attribution, "system.attribution", 1, 800),
    stats,
    skills,
    basicSkillBonus,
    absentSkillPenalty,
    startingSkills,
    startingGold: integer(root.startingGold, "system.startingGold", 0, 1_000_000),
    startingItems,
    fortuneStat: knownStatId(root.fortuneStat, stats),
    fortuneRerollCost: fortuneCost(root.fortuneRerollCost, stats, knownStatId(root.fortuneStat, stats)),
  };
}

function knownStatId(value: unknown, stats: readonly StatDef[]): string {
  const id = identifier(value, "system.fortuneStat");
  if (!stats.some((stat) => stat.id === id)) fail("system.fortuneStat", `unknown stat ${id}`);
  return id;
}

function fortuneCost(value: unknown, stats: readonly StatDef[], statId: string): number {
  const stat = stats.find((entry) => entry.id === statId);
  const max = stat?.max ?? 1;
  return integer(value, "system.fortuneRerollCost", 1, Math.max(1, max));
}

export function validateBook(input: unknown, system: SystemDef): Book {
  const root = record(input, "book");
  requireKeys(root, ["id", "title", "author", "rights", "system", "start", "sections"], "book");
  const systemId = identifier(root.system, "book.system");
  if (systemId !== system.id) {
    fail("book.system", `expected ${system.id}`);
  }
  const sections = arrayOf(root.sections, "book.sections", 1, 2000).map((entry, index) =>
    validateSection(entry, `book.sections[${index}]`, system),
  );
  const ids = new Set<string>();
  for (const section of sections) {
    if (ids.has(section.id)) fail("book.sections", `duplicate section ${section.id}`);
    ids.add(section.id);
  }
  const start = sectionId(root.start, "book.start");
  if (!ids.has(start)) fail("book.start", "unknown section");
  if (sections.some((section) => section.id === start && section.backMatter)) fail("book.start", "the start cannot be back matter");
  for (const section of sections) {
    for (const choice of section.choices ?? []) {
      if (choice.to !== undefined && !ids.has(choice.to)) fail(`book.sections.${section.id}`, `choice ${choice.id} leaves the book`);
      for (const branch of [choice.test?.success, choice.test?.failure]) {
        if (branch?.to !== undefined && !ids.has(branch.to)) fail(`book.sections.${section.id}.choices`, `choice ${choice.id} test has an unknown destination`);
      }
    }
    if (section.test) {
      for (const branch of [section.test.success, section.test.failure]) {
        if (branch?.to !== undefined && !ids.has(branch.to)) fail(`book.sections.${section.id}.test`, "unknown destination");
      }
    }
    if (section.combat) {
      const defeat = section.combat.defeatSection;
      const then = section.combat.then;
      if ((defeat !== undefined && !ids.has(defeat)) || (then !== undefined && !ids.has(then))) {
        fail(`book.sections.${section.id}.combat`, "unknown destination");
      }
    }
    const turnTo = section.combat?.onWound?.turnTo;
    if (turnTo !== undefined && !(section.choices ?? []).some((choice) => choice.to === turnTo)) {
      fail(`book.sections.${section.id}.combat.onWound.turnTo`, "the Wound's way on must be one of the section's choices");
    }
    for (const [index, jump] of (section.enter?.jumps ?? []).entries()) {
      if (!ids.has(jump.to) || jump.to === section.id) fail(`book.sections.${section.id}.enter.jumps[${index}]`, "unknown destination");
    }
  }
  // P39: back matter is never offered as a choice and never played.
  const back = new Set(sections.filter((section) => section.backMatter).map((section) => section.id));
  if (back.size > 0) {
    for (const section of sections) {
      for (const to of sectionDestinations(section)) {
        if (back.has(to)) fail(`book.sections.${section.id}`, `§${to} is back matter and cannot be a destination`);
      }
    }
  }
  return {
    id: identifier(root.id, "book.id"),
    title: text(root.title, "book.title", 1, 120),
    author: text(root.author, "book.author", 1, 120),
    rights: text(root.rights, "book.rights", 1, 600),
    system: systemId,
    start,
    sections,
  };
}

/** Every section a section can send the player to: choices, test results, fight results and its enter jump. */
export function sectionDestinations(section: Section): string[] {
  const list: (string | undefined)[] = [];
  for (const choice of section.choices ?? []) list.push(choice.to, choice.test?.success?.to, choice.test?.failure?.to);
  list.push(section.test?.success?.to, section.test?.failure?.to, section.combat?.then, section.combat?.defeatSection);
  for (const jump of section.enter?.jumps ?? []) list.push(jump.to);
  return list.filter((to): to is string => to !== undefined);
}

export function sectionMap(book: Book): Map<string, Section> {
  return new Map(book.sections.map((section) => [section.id, section]));
}

function validateStat(input: unknown, path: string): StatDef {
  const root = record(input, path);
  requireKeys(root, ["id", "label", "initial", "min", "max"], path);
  const min = integer(root.min, `${path}.min`, -100, 100);
  const max = integer(root.max, `${path}.max`, -100, 100);
  const initial = integer(root.initial, `${path}.initial`, min, max);
  if (max < min) fail(path, "max is below min");
  return {
    id: identifier(root.id, `${path}.id`),
    label: text(root.label, `${path}.label`, 1, 40),
    initial,
    min,
    max,
  };
}

function validateSection(input: unknown, path: string, system: SystemDef): Section {
  const root = record(input, path);
  requireKeys(root, ["id", "title", "body", "enter", "choices", "test", "combat", "illustration", "manual", "dieTable", "ending", "backMatter", "byHand", "offers", "seriesTest", "castInstead", "takes", "sells", "eat", "pickUp", "loseOne", "obstacle", "dieRoll", "dieTableRoll", "spellOffer", "checkers"], path, [
    "checkers",
    "dieRoll",
    "dieTableRoll",
    "spellOffer",
    "takes",
    "sells",
    "eat",
    "pickUp",
    "loseOne",
    "obstacle",
    "byHand",
    "offers",
    "seriesTest",
    "castInstead",
    "enter",
    "choices",
    "test",
    "combat",
    "illustration",
    "manual",
    "dieTable",
    "ending",
    "backMatter",
  ]);
  const section: Section = {
    id: sectionId(root.id, `${path}.id`),
    title: text(root.title, `${path}.title`, 0, 120),
    body: arrayOf(root.body, `${path}.body`, 1, 12).map((paragraph, index) =>
      text(paragraph, `${path}.body[${index}]`, 1, 2000),
    ),
  };
  if ("manual" in root) {
    if (root.manual !== true) fail(`${path}.manual`, "expected true");
    section.manual = true;
  }
  if ("dieTable" in root) {
    if (root.dieTable !== true) fail(`${path}.dieTable`, "expected true");
    section.dieTable = true;
  }
  if ("ending" in root) {
    if (root.ending !== "won") fail(`${path}.ending`, "expected won");
    section.ending = "won";
  }
  if ("backMatter" in root) {
    if (root.backMatter !== true) fail(`${path}.backMatter`, "expected true");
    section.backMatter = true;
  }
  if ("byHand" in root) section.byHand = validateByHand(root.byHand, `${path}.byHand`, system);
  if ("dieRoll" in root) section.dieRoll = validateDieRoll(root.dieRoll, `${path}.dieRoll`, system);
  if ("enter" in root) section.enter = validateEnter(root.enter, `${path}.enter`, system);
  // P35: a test beside a combat comes before the fight, and may change it or skip it.
  if ("test" in root) section.test = validateTest(root.test, `${path}.test`, system, "combat" in root);
  if ("choices" in root) {
    const besideTest = section.test !== undefined;
    const entries = arrayOf(root.choices, `${path}.choices`, 1, 12);
    // P38: `allTestsFailed` needs choice tests beside it on the same section.
    const besideChoiceTests = entries.some((entry) => entry !== null && typeof entry === "object" && "test" in entry);
    section.choices = entries.map((entry, index) =>
      validateChoice(entry, `${path}.choices[${index}]`, system, besideTest, besideChoiceTests, section.manual === true),
    );
  }
  if ("spellOffer" in root) {
    if (typeof root.spellOffer !== "string" || !SPELL_KINDS.has(root.spellOffer)) fail(`${path}.spellOffer`, "unknown spell");
    section.spellOffer = root.spellOffer as Section["spellOffer"];
  }
  if ("dieTableRoll" in root) {
    // P48: a die table that picks the way on.
    const at = `${path}.dieTableRoll`;
    const table = record(root.dieTableRoll, at);
    requireKeys(table, ["dice", "bands"], at);
    if (table.dice !== 1 && table.dice !== 2) fail(`${at}.dice`, "expected 1 or 2");
    const ids = new Set((section.choices ?? []).map((choice) => choice.id));
    const bands = arrayOf(table.bands, `${at}.bands`, 1, 6).map((entry, index) => {
      const where = `${at}.bands[${index}]`;
      const band = record(entry, where);
      requireKeys(band, ["from", "to", "choices"], where);
      const named = arrayOf(band.choices, `${where}.choices`, 1, 12).map((id) => text(id, `${where}.choices`, 1, 20));
      if (named.some((id) => !ids.has(id))) fail(`${where}.choices`, "names a choice this section does not have");
      return { from: integer(band.from, `${where}.from`, 1, 12), to: integer(band.to, `${where}.to`, 1, 12), choices: named };
    });
    section.dieTableRoll = { dice: table.dice, bands };
  }
  if ("combat" in root) section.combat = validateCombat(root.combat, `${path}.combat`, system);
  if ("illustration" in root) section.illustration = validateIllustration(root.illustration, `${path}.illustration`);
  if ("offers" in root) {
    // P43: Pay here.
    const offers = arrayOf(root.offers, `${path}.offers`, 1, 12).map((entry, index) => validateOffer(entry, `${path}.offers[${index}]`, system));
    if (new Set(offers.map((offer) => offer.id)).size !== offers.length) fail(`${path}.offers`, "duplicate offer id");
    section.offers = offers;
  }
  if ("seriesTest" in root) section.seriesTest = validateSeries(root.seriesTest, `${path}.seriesTest`, system);
  if ("castInstead" in root) {
    // P43: a spell box that counts as a pass, so only on a test whose pass stays here.
    const cast = record(root.castInstead, `${path}.castInstead`);
    requireKeys(cast, ["spell", "label"], `${path}.castInstead`);
    if (!section.test || section.test.success?.to !== undefined || (section.combat && !section.combat.afterTest)) fail(`${path}.castInstead`, "a spell box needs a test whose pass stays here");
    section.castInstead = { spell: identifier(cast.spell, `${path}.castInstead.spell`), label: text(cast.label, `${path}.castInstead.label`, 1, 80) };
  }
  // P44: Items here, Buy and sell here, Eat here, Pick up again, an either-or loss and §563's obstacle.
  if ("takes" in root) {
    const takes = arrayOf(root.takes, `${path}.takes`, 1, 12).map((entry, index) => validateTake(entry, `${path}.takes[${index}]`, system));
    if (new Set(takes.map((take) => take.id)).size !== takes.length) fail(`${path}.takes`, "duplicate take id");
    section.takes = takes;
  }
  for (const key of ["sells", "eat"] as const) {
    if (key in root) {
      if (root[key] !== true) fail(`${path}.${key}`, "expected true");
      section[key] = true;
    }
  }
  if ("pickUp" in root) section.pickUp = arrayOf(root.pickUp, `${path}.pickUp`, 1, 4).map((entry, index) => sectionId(entry, `${path}.pickUp[${index}]`));
  if ("loseOne" in root) {
    const lose = record(root.loseOne, `${path}.loseOne`);
    requireKeys(lose, ["options"], `${path}.loseOne`);
    const options = arrayOf(lose.options, `${path}.loseOne.options`, 2, 4).map((entry, index) => {
      const at = `${path}.loseOne.options[${index}]`;
      const option = record(entry, at);
      requireKeys(option, ["id", "label", "effect"], at);
      const effect = validateEffect(option.effect, `${at}.effect`, system);
      if (effect.op !== "removeItem" && effect.op !== "adjustGold") fail(`${at}.effect`, "expected an item or gold to lose");
      return { id: identifier(option.id, `${at}.id`), label: text(option.label, `${at}.label`, 1, 80), effect };
    });
    section.loseOne = { options };
  }
  if ("obstacle" in root) {
    section.obstacle = validateObstacle(root.obstacle, `${path}.obstacle`, system);
    if (!section.combat || section.combat.then !== undefined || !section.choices) fail(`${path}.obstacle`, "an obstacle needs a fight whose win opens the choices");
  }
  if ("checkers" in root) {
    // P50: the game is the section's only card, with a choice to decline and a choice to leave when finished.
    const at = `${path}.checkers`;
    const game = record(root.checkers, at);
    requireKeys(game, ["stake", "cap", "playTo", "leaveTo"], at);
    section.checkers = {
      stake: integer(game.stake, `${at}.stake`, 0, 9999),
      cap: integer(game.cap, `${at}.cap`, 1, 9999),
      playTo: sectionId(game.playTo, `${at}.playTo`),
      leaveTo: sectionId(game.leaveTo, `${at}.leaveTo`),
    };
    const others = ["manual", "dieTable", "ending", "backMatter", "byHand", "test", "combat", "offers", "seriesTest", "castInstead", "takes", "sells", "eat", "pickUp", "loseOne", "obstacle", "dieRoll", "dieTableRoll", "spellOffer"];
    if (others.some((key) => key in root)) fail(at, "a checkers game is the only thing to do on its section");
    const [decline, finished, ...more] = section.choices ?? [];
    if (!decline || !finished || more.length > 0 || decline.id === finished.id || decline.to !== section.checkers.playTo || finished.to !== section.checkers.leaveTo) {
      fail(at, "expected two choices: one to decline (playTo), then one to leave (leaveTo)");
    }
    if ([decline, finished].some((choice) => choice.when || choice.test || choice.effects)) fail(at, "a checkers game's choices are plain turns");
  }
  checkAssaultSteps(section, path);
  validateExits(section, path);
  if ((section.manual || section.backMatter) && (section.offers || section.seriesTest || section.takes)) fail(path, "Pay here, Items here and a series test are not on a Manual section or an ending");
  // Follow-up 1: a won ending may keep its shop (Buy rows only), its sale and its gifts (§573's shape).
  if (section.ending && (section.seriesTest || (section.offers ?? []).some((offer) => !offer.buy))) fail(path, "Pay here, Items here and a series test are not on a Manual section or an ending");
  if (section.seriesTest && (section.test || section.combat || !section.choices || section.choices.some((choice) => choice.test))) {
    fail(`${path}.seriesTest`, "a series test needs plain choices beside it and no other test or fight");
  }
  return section;
}

/**
 * P50: the assault value changes only on arrival, or as a fight that moves the player on is won. Anywhere else a
 * re-roll could not take it back, or no line would say so.
 */
function checkAssaultSteps(section: Section, path: string): void {
  const { enter, combat, ...rest } = section;
  const { win, ...fight } = combat ?? {};
  if (/"op":"(?:set|adjust)Assault"/.test(JSON.stringify([rest, fight, enter?.jumps]))) fail(path, "the assault value changes only on arrival or on a fight's win");
  const steps = (win?.effects ?? []).filter((effect) => effect.op === "setAssault" || effect.op === "adjustAssault");
  if (steps.length > 1 || steps.some((effect) => effect.op === "setAssault")) fail(`${path}.combat.win`, "a win moves the assault value once");
  if (steps.length > 0 && combat?.then === undefined) fail(`${path}.combat.win`, "a win that moves the assault value needs a section to turn to");
}

/** P43: one Pay here offer. */
function validateOffer(input: unknown, path: string, system: SystemDef): Offer {
  const root = record(input, path);
  requireKeys(root, ["id", "label", "price", "effects", "limit", "buy", "repeat", "once"], path, ["limit", "buy", "repeat", "once"]);
  for (const key of ["buy", "repeat", "once"]) if (key in root && root[key] !== true) fail(`${path}.${key}`, "expected true");
  const effects = arrayOf(root.effects, `${path}.effects`, 1, 4).map((entry, index) => validateEffect(entry, `${path}.effects[${index}]`, system));
  return {
    id: identifier(root.id, `${path}.id`),
    label: text(root.label, `${path}.label`, 1, 80),
    price: integer(root.price, `${path}.price`, 0, 9999),
    effects,
    ...("limit" in root ? { limit: integer(root.limit, `${path}.limit`, 1, 99) } : {}),
    ...(root.buy === true ? { buy: true as const } : {}),
    ...(root.repeat === true ? { repeat: true as const } : {}),
    ...(root.once === true ? { once: true as const } : {}),
  };
}

/** P43: "Test Swimming twice" with Wounds by how many failed. */
function validateSeries(input: unknown, path: string, system: SystemDef): SeriesTest {
  const root = record(input, path);
  requireKeys(root, ["id", "label", "stat", "skill", "dice", "times", "woundsByFails", "ignoresArmour", "canCast"], path, ["skill", "ignoresArmour", "canCast"]);
  const times = integer(root.times, `${path}.times`, 2, 4);
  const wounds = arrayOf(root.woundsByFails, `${path}.woundsByFails`, times + 1, times + 1).map((entry, index) => integer(entry, `${path}.woundsByFails[${index}]`, 0, 9));
  const series: SeriesTest = {
    id: identifier(root.id, `${path}.id`),
    label: text(root.label, `${path}.label`, 1, 160),
    stat: knownStat(root.stat, `${path}.stat`, system),
    dice: dice(root.dice, `${path}.dice`),
    times,
    woundsByFails: wounds,
  };
  if ("skill" in root) series.skill = knownSkill(root.skill, `${path}.skill`, system);
  if ("ignoresArmour" in root) {
    if (root.ignoresArmour !== true) fail(`${path}.ignoresArmour`, "expected true");
    series.ignoresArmour = true;
  }
  if ("canCast" in root) {
    const cast = record(root.canCast, `${path}.canCast`);
    requireKeys(cast, ["spell", "label"], `${path}.canCast`);
    series.canCast = { spell: identifier(cast.spell, `${path}.canCast.spell`), label: text(cast.label, `${path}.canCast.label`, 1, 80) };
  }
  return series;
}

/**
 * A section's exit is choices, a test, a test with choices beside it, a combat, or a test before a
 * combat (P35). A combat never shares its section with choices. Beside a combat, a test result with
 * no destination opens the fight; the combat must say it waits for the test. Elsewhere a test result
 * with no destination stays on the section, so the player needs a choice to leave by: after a pass,
 * one that is not fail-only.
 */
function validateExits(section: Section, path: string): void {
  const { choices, test, combat } = section;
  if (section.ending || section.backMatter) {
    // P39: an ending and back matter have no way on, and are not played by hand.
    if (section.ending && section.backMatter) fail(path, "a section is an ending or back matter, not both");
    // P43: an ending may restore or repair on arrival, but jumps nowhere.
    if (choices || test || combat || section.enter?.jumps || (section.backMatter && section.enter)) fail(path, "an ending or back matter has no exit");
    if (section.manual || section.dieTable || section.byHand || section.dieRoll) fail(path, "an ending or back matter is not played by hand");
    return;
  }
  if (section.dieTable && !choices) fail(`${path}.dieTable`, "a die table needs choices");
  if (section.manual) {
    // P39: the whole section is played by hand. Every option is an open turn; it may have none.
    if (test || combat || section.enter) fail(path, "a Manual section has no test, fight or enter hook");
    // P42: a Manual section already has Adjust your sheet.
    if (section.byHand) fail(`${path}.byHand`, "a Manual section has no Not applied yet step");
    if (section.dieRoll) fail(`${path}.dieRoll`, "a Manual section has no die roll card");
    (choices ?? []).forEach((choice, index) => {
      if (choice.to === undefined || choice.when || choice.effects) fail(`${path}.choices[${index}]`, "a Manual option is a plain turn, always open");
    });
    return;
  }
  if (combat) {
    if (combat.then !== undefined && choices) fail(path, "a combat cannot share its section with choices");
    if (test && !combat.afterTest) fail(`${path}.combat`, "a combat beside a test must wait for it (afterTest)");
    if (!test && combat.afterTest) fail(`${path}.combat.afterTest`, "there is no test to wait for");
    if (combat.then !== undefined) return;
    // P39: a win stays here and opens the choices, as a test result that stays here does (P32).
    if (test) fail(`${path}.combat.then`, "a fight after a test needs a section to turn to if you win");
    if (!choices) fail(`${path}.combat.then`, "a win that stays here needs choices");
    (choices ?? []).forEach((choice, index) => {
      if (choice.test) fail(`${path}.choices[${index}].test`, "a fight's ways on cannot start tests");
    });
    return;
  }
  if (!choices && !test) fail(path, "a section needs choices, a test, or a combat");
  const launched = (choices ?? []).filter((choice) => choice.test !== undefined);
  if (launched.length > 0) {
    // P38: choice tests. Each has its own results, so the section has no test of its own.
    if (test) fail(`${path}.test`, "a section with choice tests cannot also have a section test");
    if (new Set((choices ?? []).map((choice) => choice.id)).size !== (choices ?? []).length) fail(`${path}.choices`, "duplicate choice id");
    (choices ?? []).forEach((choice, index) => {
      if (choice.test?.failure?.to !== undefined || !choice.test) return;
      // A fail that stays here needs another way on: a plain option, or another test whose fail turns away.
      const other = (choices ?? []).some((entry) => entry !== choice && (entry.test === undefined || entry.test.failure?.to !== undefined));
      if (!other) fail(`${path}.choices[${index}].test.failure`, "a fail that stays here needs another option on the section");
    });
  }
  if (!test) return;
  const open = (choices ?? []).filter((choice) => !failOnly(choice.when));
  if (test.success?.to === undefined && open.length === 0) {
    fail(`${path}.test.success`, "a pass that stays here needs a choice that is open after a pass");
  }
  if (test.failure?.to === undefined && (choices ?? []).length === 0) {
    fail(`${path}.test.failure`, "a fail that stays here needs choices");
  }
}

/** A choice that opens only after a failed test. */
export function failOnly(condition: Condition | undefined): boolean {
  if (!condition) return false;
  if (condition.op === "testFailed" || condition.op === "testPassed") return true;
  if (condition.op === "all") return condition.conditions.some((entry) => failOnly(entry));
  return false;
}

/**
 * P40: an ordered list of enter checks, at most four. A stored book's single `jump` (P37) is read as
 * `jumps: [jump]`, so books already in the library keep working.
 */
function validateEnter(input: unknown, path: string, system: SystemDef): SectionEnter {
  const root = record(input, path);
  requireKeys(root, ["jump", "jumps", "effects"], path, ["jump", "jumps", "effects"]);
  if ("jump" in root && "jumps" in root) fail(path, "expected jump or jumps, not both");
  const enter: SectionEnter = {};
  const listed = "jumps" in root ? arrayOf(root.jumps, `${path}.jumps`, 1, 4) : "jump" in root ? [root.jump] : [];
  const where = (index: number) => ("jumps" in root ? `${path}.jumps[${index}]` : `${path}.jump`);
  if (listed.length > 0) {
    enter.jumps = listed.map((entry, index) => {
      const jump = record(entry, where(index));
      requireKeys(jump, ["when", "to"], where(index));
      return {
        when: validateCondition(jump.when, `${where(index)}.when`, system, 0),
        to: sectionId(jump.to, `${where(index)}.to`),
      };
    });
  }
  if ("effects" in root) {
    enter.effects = arrayOf(root.effects, `${path}.effects`, 1, 8).map((entry, index) =>
      validateEffect(entry, `${path}.effects[${index}]`, system),
    );
  }
  if (!enter.jumps && !enter.effects) fail(path, "expected jumps or effects");
  return enter;
}

function validateIllustration(input: unknown, path: string): Illustration {
  const root = record(input, path);
  requireKeys(root, ["id", "label", "title", "alt"], path);
  const id = identifier(root.id, `${path}.id`);
  if (!isSampleArtId(id)) fail(path, `unknown illustration ${id}`);
  return {
    id,
    label: text(root.label, `${path}.label`, 1, 40),
    title: text(root.title, `${path}.title`, 1, 80),
    alt: text(root.alt, `${path}.alt`, 1, 200),
  };
}

function validateChoice(
  input: unknown,
  path: string,
  system: SystemDef,
  besideTest: boolean,
  besideChoiceTests = false,
  manual = false,
): Choice {
  const root = record(input, path);
  requireKeys(root, ["id", "label", "to", "test", "when", "effects", "asks", "source"], path, ["to", "test", "when", "effects", "asks", "source"]);
  const choice: Choice = {
    id: identifier(root.id, `${path}.id`),
    label: text(root.label, `${path}.label`, 1, 160),
  };
  if (("asks" in root || "source" in root) && !manual) fail(path, "asks and source are only on a Manual section");
  if ("asks" in root) {
    // P39: the keyword the option's line asks for. The option stays open either way.
    const asks = record(root.asks, `${path}.asks`);
    requireKeys(asks, ["keyword", "label"], `${path}.asks`);
    choice.asks = { keyword: identifier(asks.keyword, `${path}.asks.keyword`), label: text(asks.label, `${path}.asks.label`, 1, 80) };
  }
  if ("source" in root) choice.source = text(root.source, `${path}.source`, 1, 80);
  // P38: a choice turns to a section or starts its own test, never both.
  if (("to" in root) === ("test" in root)) fail(path, "a choice needs a destination or a test, not both");
  if ("to" in root) choice.to = sectionId(root.to, `${path}.to`);
  if ("test" in root) {
    if (besideTest) fail(`${path}.test`, "a section with a section test cannot also have choice tests");
    if ("effects" in root) fail(`${path}.effects`, "a choice test's steps go on its results");
    const test = validateTest(root.test, `${path}.test`, system, false);
    if (test.success?.to === undefined) fail(`${path}.test.success`, "a choice test's pass needs a destination");
    choice.test = test;
  }
  if ("when" in root) {
    // Fail-only conditions belong on plain options, not on an option that starts a test.
    const plain = choice.test === undefined;
    choice.when = validateCondition(root.when, `${path}.when`, system, 0, plain && besideTest, plain && besideChoiceTests);
  }
  if ("effects" in root) {
    choice.effects = arrayOf(root.effects, `${path}.effects`, 1, 8).map((entry, index) =>
      validateEffect(entry, `${path}.effects[${index}]`, system),
    );
  }
  return choice;
}

function validateTest(input: unknown, path: string, system: SystemDef, beforeFight: boolean): TestDef {
  const root = record(input, path);
  requireKeys(root, ["id", "label", "dice", "stat", "modifier", "skill", "skills", "keywordBonuses", "success", "failure", "optional", "perHeavy", "marginLoss", "repeatable"], path, [
    "modifier",
    "skill",
    "skills",
    "keywordBonuses",
    "success",
    "failure",
    "optional",
    "perHeavy",
    "marginLoss",
    "repeatable",
  ]);
  const test: TestDef = {
    id: identifier(root.id, `${path}.id`),
    label: text(root.label, `${path}.label`, 1, 160),
    dice: dice(root.dice, `${path}.dice`),
    stat: knownStat(root.stat, `${path}.stat`, system),
  };
  if ("success" in root) test.success = validateBranch(root.success, `${path}.success`, system, beforeFight);
  if ("failure" in root) test.failure = validateBranch(root.failure, `${path}.failure`, system, beforeFight);
  if ("optional" in root) {
    if (root.optional !== true) fail(`${path}.optional`, "expected true");
    if (!beforeFight) fail(`${path}.optional`, "only a test before a fight can be skipped");
    test.optional = true;
  }
  if ("modifier" in root) test.modifier = integer(root.modifier, `${path}.modifier`, -20, 20);
  if ("skill" in root) test.skill = knownSkill(root.skill, `${path}.skill`, system);
  if ("skills" in root) {
    // P38: "Test Larceny or Search": two different skills, in the book's order, instead of `skill`.
    if ("skill" in root) fail(`${path}.skills`, "use skill or skills, not both");
    const list = arrayOf(root.skills, `${path}.skills`, 2, 2).map((entry, index) => knownSkill(entry, `${path}.skills[${index}]`, system));
    const [first, second] = list;
    if (first === undefined || second === undefined || first === second) fail(`${path}.skills`, "expected two different skills");
    test.skills = [first, second];
  }
  if ("keywordBonuses" in root) test.keywordBonuses = keywordBonuses(root.keywordBonuses, `${path}.keywordBonuses`);
  // P44, §489's shape: a modifier per heavy item, and a fail that costs one of a stat per number above the target.
  if ("perHeavy" in root) {
    const per = integer(root.perHeavy, `${path}.perHeavy`, -3, 3);
    if (per === 0) fail(`${path}.perHeavy`, "expected a modifier");
    test.perHeavy = per;
  }
  if ("marginLoss" in root) test.marginLoss = knownStat(root.marginLoss, `${path}.marginLoss`, system);
  if ("repeatable" in root) {
    if (root.repeatable !== true) fail(`${path}.repeatable`, "expected true");
    test.repeatable = true;
  }
  return test;
}

/** P44: an item as the book gives it (see `ItemSpec`). */
function validateItemSpec(root: Record<string, unknown>, path: string): ItemSpec {
  requireKeys(root, ["id", "label", "count", "heavy", "treasure", "weapon", "held", "drag", "armour", "shield", "charges"], path, ["count", "heavy", "treasure", "weapon", "held", "drag", "armour", "shield", "charges"]);
  const spec: ItemSpec = { id: identifier(root.id, `${path}.id`), label: text(root.label, `${path}.label`, 1, 80) };
  if ("count" in root) spec.count = integer(root.count, `${path}.count`, 1, 99);
  if ("heavy" in root) spec.heavy = integer(root.heavy, `${path}.heavy`, 0, 9);
  if ("treasure" in root) spec.treasure = integer(root.treasure, `${path}.treasure`, 0, 9999);
  if ("weapon" in root) {
    if (typeof root.weapon !== "string" || !WEAPON_TYPES.has(root.weapon)) fail(`${path}.weapon`, "expected a weapon type");
    spec.weapon = root.weapon as WeaponType;
  }
  if ("held" in root) {
    if (root.held !== true) fail(`${path}.held`, "expected true");
    spec.held = true;
  }
  if ("charges" in root) spec.charges = integer(root.charges, `${path}.charges`, 0, 99);
  if ("drag" in root) spec.drag = identifier(root.drag, `${path}.drag`);
  if ("armour" in root) {
    if (typeof root.armour !== "string" || !ARMOUR_KIND_SET.has(root.armour)) fail(`${path}.armour`, "expected light, medium or heavy");
    spec.armour = root.armour as ArmourKind;
  }
  if ("shield" in root) {
    if (root.shield !== true) fail(`${path}.shield`, "expected true");
    spec.shield = true;
  }
  return spec;
}

/** P44: one Items here row. */
function validateTake(input: unknown, path: string, system: SystemDef): Take {
  const root = record(input, path);
  requireKeys(root, ["id", "item", "required", "group", "needs", "handTo", "advantage", "lasting"], path, ["required", "group", "needs", "handTo", "advantage", "lasting"]);
  const take: Take = { id: identifier(root.id, `${path}.id`), item: validateItemSpec(record(root.item, `${path}.item`), `${path}.item`) };
  if ("required" in root) {
    if (root.required !== true) fail(`${path}.required`, "expected true");
    take.required = true;
  }
  if ("group" in root) take.group = identifier(root.group, `${path}.group`);
  if ("needs" in root) {
    const needs = record(root.needs, `${path}.needs`);
    requireKeys(needs, ["id", "label"], `${path}.needs`);
    take.needs = { id: identifier(needs.id, `${path}.needs.id`), label: text(needs.label, `${path}.needs.label`, 1, 80) };
  }
  if ("handTo" in root) take.handTo = text(root.handTo, `${path}.handTo`, 1, 40);
  if ("advantage" in root) {
    if (root.advantage !== true) fail(`${path}.advantage`, "expected true");
    take.advantage = true;
  }
  if ("lasting" in root) {
    const lasting = validateEffect(root.lasting, `${path}.lasting`, system);
    if (lasting.op !== "lasting") fail(`${path}.lasting.op`, "expected lasting");
    take.lasting = lasting;
  }
  return take;
}

/** P44: §563's shape. */
function validateObstacle(input: unknown, path: string, system: SystemDef): Obstacle {
  const root = record(input, path);
  requireKeys(root, ["label", "spell", "item", "test"], path);
  const spell = record(root.spell, `${path}.spell`);
  requireKeys(spell, ["spell", "label"], `${path}.spell`);
  const item = record(root.item, `${path}.item`);
  requireKeys(item, ["id", "label"], `${path}.item`);
  const test = record(root.test, `${path}.test`);
  requireKeys(test, ["label", "stat", "skill", "dice", "modifier"], `${path}.test`, ["skill", "modifier"]);
  return {
    label: text(root.label, `${path}.label`, 1, 80),
    spell: { spell: identifier(spell.spell, `${path}.spell.spell`), label: text(spell.label, `${path}.spell.label`, 1, 80) },
    item: { id: identifier(item.id, `${path}.item.id`), label: text(item.label, `${path}.item.label`, 1, 40) },
    test: {
      label: text(test.label, `${path}.test.label`, 1, 80),
      stat: knownStat(test.stat, `${path}.test.stat`, system),
      dice: dice(test.dice, `${path}.test.dice`),
      ...("skill" in test ? { skill: knownSkill(test.skill, `${path}.test.skill`, system) } : {}),
      ...("modifier" in test ? { modifier: integer(test.modifier, `${path}.test.modifier`, -20, 20) } : {}),
    },
  };
}

/** P38 on a test, P39 on a fight: one to six bonuses, each keyword once. */
function keywordBonuses(input: unknown, path: string): KeywordBonus[] {
  const bonuses = arrayOf(input, path, 1, 6).map((entry, index) => validateKeywordBonus(entry, `${path}[${index}]`));
  if (new Set(bonuses.map((bonus) => bonus.keyword)).size !== bonuses.length) fail(path, "duplicate keyword");
  return bonuses;
}

/** P38: "+1 if you have the keyword Reed-mark". A keyword that makes a test harder is not supported. */
function validateKeywordBonus(input: unknown, path: string): KeywordBonus {
  const root = record(input, path);
  requireKeys(root, ["keyword", "label", "amount"], path);
  return {
    keyword: identifier(root.keyword, `${path}.keyword`),
    label: text(root.label, `${path}.label`, 1, 80),
    amount: integer(root.amount, `${path}.amount`, 1, 6),
  };
}

function validateBranch(input: unknown, path: string, system: SystemDef, beforeFight: boolean): TestBranch {
  const root = record(input, path);
  requireKeys(root, ["to", "effects", "edge", "clearsEdge"], path, ["to", "effects", "edge", "clearsEdge"]);
  const branch: TestBranch = {};
  if ("to" in root) branch.to = sectionId(root.to, `${path}.to`);
  if ("effects" in root) {
    branch.effects = arrayOf(root.effects, `${path}.effects`, 1, 8).map((entry, index) =>
      validateEffect(entry, `${path}.effects[${index}]`, system),
    );
  }
  if ("edge" in root) {
    if (!beforeFight) fail(`${path}.edge`, "only a test before a fight can set Advantage or Disadvantage");
    if (branch.to !== undefined) fail(`${path}.edge`, "a result that turns away never opens the fight");
    branch.edge = edge(root.edge, `${path}.edge`);
  }
  if ("clearsEdge" in root) {
    // P43: the result removes the fight's own Advantage or Disadvantage.
    if (root.clearsEdge !== true) fail(`${path}.clearsEdge`, "expected true");
    if (!beforeFight || branch.to !== undefined) fail(`${path}.clearsEdge`, "only a result that opens the fight can remove its edge");
    branch.clearsEdge = true;
  }
  // Leave out a result that neither moves nor changes anything.
  if (branch.to === undefined && branch.effects === undefined && branch.edge === undefined && branch.clearsEdge === undefined) {
    fail(path, beforeFight ? "expected a destination, effects, or a fight edge" : "expected a destination or effects");
  }
  return branch;
}

function edge(input: unknown, path: string): FightEdge {
  if (typeof input !== "string" || !EDGES.has(input)) fail(path, "expected advantage or disadvantage");
  return input as FightEdge;
}

function validateCombat(input: unknown, path: string, system: SystemDef): CombatDef {
  const root = record(input, path);
  requireKeys(
    root,
    ["id", "label", "rounds", "dice", "stat", "modifier", "wound", "defeatSection", "then", "afterTest", "edge", "unless", "win", "keywordBonuses", "onFirstWound", "onWound", "unarmed", "group", "noMagic", "assaultEdge"],
    path,
    ["modifier", "defeatSection", "then", "afterTest", "edge", "unless", "win", "keywordBonuses", "onFirstWound", "onWound", "unarmed", "group", "noMagic", "assaultEdge"],
  );
  const wound = record(root.wound, `${path}.wound`);
  requireKeys(wound, ["stat", "amount", "defeatAtOrBelow"], `${path}.wound`);
  const combat: CombatDef = {
    id: identifier(root.id, `${path}.id`),
    label: text(root.label, `${path}.label`, 1, 80),
    rounds: integer(root.rounds, `${path}.rounds`, 1, 12),
    dice: dice(root.dice, `${path}.dice`),
    stat: knownStat(root.stat, `${path}.stat`, system),
    wound: {
      stat: knownStat(wound.stat, `${path}.wound.stat`, system),
      amount: integer(wound.amount, `${path}.wound.amount`, 1, 20),
      defeatAtOrBelow: integer(wound.defeatAtOrBelow, `${path}.wound.defeatAtOrBelow`, -100, 100),
    },
  };
  if ("then" in root) combat.then = sectionId(root.then, `${path}.then`);
  if ("keywordBonuses" in root) combat.keywordBonuses = keywordBonuses(root.keywordBonuses, `${path}.keywordBonuses`);
  if ("defeatSection" in root) combat.defeatSection = sectionId(root.defeatSection, `${path}.defeatSection`);
  if ("modifier" in root) combat.modifier = integer(root.modifier, `${path}.modifier`, -20, 20);
  if ("afterTest" in root) {
    if (root.afterTest !== true) fail(`${path}.afterTest`, "expected true");
    combat.afterTest = true;
  }
  if ("unarmed" in root) {
    if (root.unarmed !== true) fail(`${path}.unarmed`, "expected true");
    combat.unarmed = true;
  }
  if ("group" in root) {
    if (root.group !== true) fail(`${path}.group`, "expected true");
    combat.group = true;
  }
  if ("noMagic" in root) {
    if (root.noMagic !== true) fail(`${path}.noMagic`, "expected true");
    combat.noMagic = true;
  }
  if ("assaultEdge" in root) {
    if (typeof root.assaultEdge !== "string" || !["below", "signed", "above"].includes(root.assaultEdge)) fail(`${path}.assaultEdge`, "expected below, signed or above");
    combat.assaultEdge = root.assaultEdge as CombatDef["assaultEdge"];
  }
  if ("edge" in root) combat.edge = edge(root.edge, `${path}.edge`);
  if ("unless" in root) {
    if (!combat.edge) fail(`${path}.unless`, "a box can only remove the fight's own Advantage or Disadvantage");
    const boxes = arrayOf(root.unless, `${path}.unless`, 1, 4).map((entry, index) =>
      validateFightCondition(entry, `${path}.unless[${index}]`),
    );
    if (new Set(boxes.map((box) => box.id)).size !== boxes.length) fail(`${path}.unless`, "duplicate box");
    combat.unless = boxes;
  }
  if ("win" in root) {
    // P37: steps a win takes before the player continues, such as a ticked box.
    const win = record(root.win, `${path}.win`);
    requireKeys(win, ["effects"], `${path}.win`);
    combat.win = {
      effects: arrayOf(win.effects, `${path}.win.effects`, 1, 8).map((entry, index) =>
        validateEffect(entry, `${path}.win.effects[${index}]`, system),
      ),
    };
  }
  if ("onFirstWound" in root) {
    // P42: "If you Take a Wound, then … lose one Talent": only Talent losses, taken once per fight.
    const hook = record(root.onFirstWound, `${path}.onFirstWound`);
    requireKeys(hook, ["effects"], `${path}.onFirstWound`);
    combat.onFirstWound = {
      effects: arrayOf(hook.effects, `${path}.onFirstWound.effects`, 1, 2).map((entry, index) => {
        const at = `${path}.onFirstWound.effects[${index}]`;
        const effect = validateEffect(entry, at, system);
        if (effect.op !== "adjustStat" || effect.stat !== "talent" || effect.by >= 0) fail(at, "expected a Talent loss");
        return effect;
      }),
    };
  }
  if ("onWound" in root) {
    // P43: a test for each Wound, or the first Wound ending the fight.
    const hook = record(root.onWound, `${path}.onWound`);
    requireKeys(hook, ["once", "step", "test", "turnTo"], `${path}.onWound`, ["once", "step", "test", "turnTo"]);
    const onWound: WoundHook = {};
    if ("once" in hook) {
      if (hook.once !== true) fail(`${path}.onWound.once`, "expected true");
      onWound.once = true;
    }
    if ("step" in hook) {
      onWound.step = arrayOf(hook.step, `${path}.onWound.step`, 1, 2).map((entry, index) => validateEffect(entry, `${path}.onWound.step[${index}]`, system));
    }
    if ("test" in hook) {
      const test = record(hook.test, `${path}.onWound.test`);
      requireKeys(test, ["label", "stat", "skill", "dice", "modifier", "failure"], `${path}.onWound.test`, ["skill", "modifier"]);
      onWound.test = {
        label: text(test.label, `${path}.onWound.test.label`, 1, 160),
        stat: knownStat(test.stat, `${path}.onWound.test.stat`, system),
        dice: dice(test.dice, `${path}.onWound.test.dice`),
        failure: arrayOf(test.failure, `${path}.onWound.test.failure`, 1, 2).map((entry, index) => {
          const at = `${path}.onWound.test.failure[${index}]`;
          const effect = validateEffect(entry, at, system);
          if (effect.op !== "adjustStat" || effect.by >= 0) fail(at, "expected a stat loss");
          return effect;
        }),
        ...("skill" in test ? { skill: knownSkill(test.skill, `${path}.onWound.test.skill`, system) } : {}),
        ...("modifier" in test ? { modifier: integer(test.modifier, `${path}.onWound.test.modifier`, -20, 20) } : {}),
      };
    }
    if ("turnTo" in hook) {
      if (combat.then !== undefined) fail(`${path}.onWound.turnTo`, "a fight whose Wound opens a choice opens its win as a choice too");
      onWound.turnTo = sectionId(hook.turnTo, `${path}.onWound.turnTo`);
    }
    if (!onWound.step && !onWound.test && onWound.turnTo === undefined) fail(`${path}.onWound`, "expected a step, a test or a section");
    combat.onWound = onWound;
  }
  return combat;
}

/** P42: a change Not applied yet. The amount is a whole number other than 0, as on a step. */
function validateByHand(input: unknown, path: string, system: SystemDef): ByHand {
  const root = record(input, path);
  requireKeys(root, ["kind", "stat", "by"], path);
  if (root.kind !== "lasting" && root.kind !== "case") fail(`${path}.kind`, "expected lasting or case");
  const by = integer(root.by, `${path}.by`, -20, 20);
  if (by === 0) fail(`${path}.by`, "expected a change");
  return { kind: root.kind, stat: knownStat(root.stat, `${path}.stat`, system), by };
}

/** P47: one die; the cases cover 1 to 6 once each, in order, and each changes one stat. */
function validateDieRoll(input: unknown, path: string, system: SystemDef): DieRoll {
  const root = record(input, path);
  requireKeys(root, ["cases"], path);
  const cases = arrayOf(root.cases, `${path}.cases`, 2, 6).map((entry, index): DieCase => {
    const at = `${path}.cases[${index}]`;
    const item = record(entry, at);
    requireKeys(item, ["from", "to", "stat", "by", "name", "line"], at, ["name", "line"]);
    const by = integer(item.by, `${at}.by`, -20, 20);
    if (by === 0) fail(`${at}.by`, "expected a change");
    return {
      from: integer(item.from, `${at}.from`, 1, 6),
      to: integer(item.to, `${at}.to`, 1, 6),
      stat: knownStat(item.stat, `${at}.stat`, system),
      by,
      ...("name" in item ? { name: text(item.name, `${at}.name`, 1, 40) } : {}),
      ...("line" in item ? { line: text(item.line, `${at}.line`, 1, 120) } : {}),
    };
  });
  let next = 1;
  for (const [index, entry] of cases.entries()) {
    if (entry.from !== next || entry.to < entry.from) fail(`${path}.cases[${index}]`, "the cases cover 1 to 6 once each, in order");
    next = entry.to + 1;
  }
  if (next !== 7) fail(`${path}.cases`, "the cases cover 1 to 6 once each, in order");
  return { cases };
}

function validateFightCondition(input: unknown, path: string): FightCondition {
  const root = record(input, path);
  requireKeys(root, ["id", "label", "spell"], path, ["spell"]);
  const out: FightCondition = { id: identifier(root.id, `${path}.id`), label: text(root.label, `${path}.label`, 1, 120) };
  if ("spell" in root) {
    if (typeof root.spell !== "string" || !SPELL_KINDS.has(root.spell)) fail(`${path}.spell`, "unknown spell");
    out.spell = root.spell as FightCondition["spell"];
  }
  return out;
}

function validateEffect(input: unknown, path: string, system: SystemDef): Effect {
  const root = record(input, path);
  const op = root.op;
  if (typeof op !== "string" || !EFFECT_OPS.has(op)) fail(path, "effect is not allowed");
  if (op === "addItem") {
    // P41: `advantage` marks an item that grants Advantage in a fight, which the app does not apply yet.
    const { op: _op, advantage, ...spec } = root;
    if (advantage !== undefined && advantage !== true) fail(`${path}.advantage`, "expected true");
    return { op, ...validateItemSpec(spec, path), ...(advantage === true ? { advantage: true as const } : {}) };
  }
  if (op === "removeItem") {
    // P44: an amount ("lose two rations") or "all", and the book's reason for Changed here.
    requireKeys(root, ["op", "id", "amount", "why"], path, ["amount", "why"]);
    const amount = !("amount" in root) ? undefined : root.amount === "all" ? ("all" as const) : integer(root.amount, `${path}.amount`, 1, 99);
    return {
      op,
      id: identifier(root.id, `${path}.id`),
      ...(amount === undefined ? {} : { amount }),
      ...("why" in root ? { why: text(root.why, `${path}.why`, 1, 40) } : {}),
    };
  }
  if (op === "loseWeapon" || op === "addShield") {
    requireKeys(root, ["op"], path);
    return { op };
  }
  if (op === "wear") {
    requireKeys(root, ["op", "kind"], path);
    if (typeof root.kind !== "string" || !ARMOUR_KIND_SET.has(root.kind)) fail(`${path}.kind`, "expected light, medium or heavy");
    return { op, kind: root.kind as ArmourKind };
  }
  if (op === "adjustMax") {
    requireKeys(root, ["op", "stat", "by"], path);
    const by = integer(root.by, `${path}.by`, -20, 20);
    if (by === 0) fail(`${path}.by`, "expected a change");
    return { op, stat: knownStat(root.stat, `${path}.stat`, system), by };
  }
  if (op === "meal") {
    requireKeys(root, ["op", "item", "stat", "by"], path);
    return { op, item: identifier(root.item, `${path}.item`), stat: knownStat(root.stat, `${path}.stat`, system), by: integer(root.by, `${path}.by`, -20, 20) };
  }
  if (op === "setAssault") {
    requireKeys(root, ["op", "value"], path);
    return { op, value: integer(root.value, `${path}.value`, -99, 99) };
  }
  if (op === "adjustAssault") {
    requireKeys(root, ["op", "by"], path);
    const by = integer(root.by, `${path}.by`, -20, 20);
    if (by === 0) fail(`${path}.by`, "expected a change");
    return { op, by };
  }
  if (op === "gainKeyword") {
    requireKeys(root, ["op", "id", "label"], path);
    return { op, id: identifier(root.id, `${path}.id`), label: text(root.label, `${path}.label`, 1, 80) };
  }
  if (op === "tick") {
    // P40: `max` only for a box that can be ticked more than once.
    requireKeys(root, ["op", "id", "label", "max"], path, ["max"]);
    const max = "max" in root ? integer(root.max, `${path}.max`, 2, 99) : undefined;
    return { op, id: identifier(root.id, `${path}.id`), label: text(root.label, `${path}.label`, 1, 80), ...(max === undefined ? {} : { max }) };
  }
  if (op === "adjustGold") {
    requireKeys(root, ["op", "by"], path);
    return { op, by: integer(root.by, `${path}.by`, -10_000, 10_000) };
  }
  if (op === "wound") {
    // P43: `ignoreWithArmour` is the player's toggle, never stored in a book.
    requireKeys(root, ["op", "count", "ignoresArmour"], path, ["ignoresArmour"]);
    if ("ignoresArmour" in root && root.ignoresArmour !== true) fail(`${path}.ignoresArmour`, "expected true");
    return { op, count: integer(root.count, `${path}.count`, 1, 9), ...("ignoresArmour" in root ? { ignoresArmour: true as const } : {}) };
  }
  if (op === "armourDamage") {
    requireKeys(root, ["op"], path);
    return { op };
  }
  if (op === "armourRepair") {
    requireKeys(root, ["op", "only"], path, ["only"]);
    if (!("only" in root)) return { op };
    const only = arrayOf(root.only, `${path}.only`, 1, 2).map((entry, index) => {
      if (typeof entry !== "string" || !ARMOUR_KIND_SET.has(entry)) fail(`${path}.only[${index}]`, "expected light, medium or heavy");
      return entry as ArmourKind;
    });
    return { op, only };
  }
  if (op === "restoreMax") {
    requireKeys(root, ["op", "stat"], path);
    return { op, stat: knownStat(root.stat, `${path}.stat`, system) };
  }
  if (op === "lasting") {
    requireKeys(root, ["op", "id", "stat", "by", "endsAt", "label", "item"], path, ["item"]);
    const by = integer(root.by, `${path}.by`, -20, 20);
    if (by === 0) fail(`${path}.by`, "expected a change");
    const endsAt = root.endsAt === "manual" ? ("manual" as const) : arrayOf(root.endsAt, `${path}.endsAt`, 1, 6).map((entry, index) => sectionId(entry, `${path}.endsAt[${index}]`));
    if (endsAt === "manual" && !("item" in root)) fail(`${path}.item`, "a change that ends by hand needs the item that is put away");
    return {
      op,
      id: identifier(root.id, `${path}.id`),
      stat: knownStat(root.stat, `${path}.stat`, system),
      by,
      endsAt,
      label: text(root.label, `${path}.label`, 1, 120),
      ...("item" in root ? { item: text(root.item, `${path}.item`, 1, 40) } : {}),
    };
  }
  requireKeys(root, ["op", "stat", "by"], path);
  return {
    op: "adjustStat",
    stat: knownStat(root.stat, `${path}.stat`, system),
    by: integer(root.by, `${path}.by`, -20, 20),
  };
}

/**
 * `testFailed` is allowed only on a choice beside a test, and (P38) `allTestsFailed` only on a plain
 * choice beside choice tests. Neither is allowed under `not`.
 */
function validateCondition(
  input: unknown,
  path: string,
  system: SystemDef,
  depth: number,
  besideTest = false,
  besideChoiceTests = false,
): Condition {
  if (depth > 6) fail(path, "condition is nested too deeply");
  const root = record(input, path);
  const op = root.op;
  if (typeof op !== "string" || !CONDITION_OPS.has(op)) fail(path, "condition is not allowed");
  if (op === "testFailed" || op === "testPassed") {
    if (!besideTest) fail(path, `${op} needs a test on the same section`);
    requireKeys(root, ["op"], path);
    return { op };
  }
  if (op === "allTestsFailed") {
    if (!besideChoiceTests) fail(path, "allTestsFailed needs choice tests on the same section");
    requireKeys(root, ["op"], path);
    return { op };
  }
  if (op === "keyword") {
    // P37: the label is the keyword as the book prints it, for the reason under a muted choice.
    requireKeys(root, ["op", "id", "label"], path, ["label"]);
    const id = identifier(root.id, `${path}.id`);
    return "label" in root ? { op, id, label: text(root.label, `${path}.label`, 1, 80) } : { op, id };
  }
  if (op === "hasItem") {
    // P44: the item's name for the reason, and a count ("if you have two rations").
    requireKeys(root, ["op", "id", "label", "count"], path, ["label", "count"]);
    return {
      op,
      id: identifier(root.id, `${path}.id`),
      ...("label" in root ? { label: text(root.label, `${path}.label`, 1, 80) } : {}),
      ...("count" in root ? { count: integer(root.count, `${path}.count`, 1, 99) } : {}),
    };
  }
  if (op === "hasWeapon") {
    requireKeys(root, ["op"], path);
    return { op };
  }
  if (op === "any") {
    requireKeys(root, ["op", "conditions"], path);
    return {
      op,
      conditions: arrayOf(root.conditions, `${path}.conditions`, 2, 8).map((entry, index) => validateCondition(entry, `${path}.conditions[${index}]`, system, depth + 1, besideTest, besideChoiceTests)),
    };
  }
  if (op === "ticked") {
    requireKeys(root, ["op", "id"], path);
    return { op, id: identifier(root.id, `${path}.id`) };
  }
  if (op === "statAtLeast") {
    requireKeys(root, ["op", "stat", "value"], path);
    return {
      op,
      stat: knownStat(root.stat, `${path}.stat`, system),
      value: integer(root.value, `${path}.value`, -100, 100),
    };
  }
  if (op === "canCast") {
    requireKeys(root, ["op", "spell"], path);
    return { op, spell: identifier(root.spell, `${path}.spell`) };
  }
  if (op === "goldAtLeast") {
    // P41: a price the book gates with "if you have N gold".
    requireKeys(root, ["op", "value"], path);
    return { op, value: integer(root.value, `${path}.value`, 1, 9999) };
  }
  if (op === "not") {
    requireKeys(root, ["op", "condition", "chain"], path, ["chain"]);
    if ("chain" in root && root.chain !== true) fail(`${path}.chain`, "must be true");
    return { op, condition: validateCondition(root.condition, `${path}.condition`, system, depth + 1), ...(root.chain === true ? { chain: true as const } : {}) };
  }
  requireKeys(root, ["op", "conditions", "chain"], path, ["chain"]);
  if ("chain" in root && root.chain !== true) fail(`${path}.chain`, "must be true");
  return {
    op: "all",
    ...(root.chain === true ? { chain: true as const } : {}),
    conditions: arrayOf(root.conditions, `${path}.conditions`, 1, 8).map((entry, index) =>
      validateCondition(entry, `${path}.conditions[${index}]`, system, depth + 1, besideTest, besideChoiceTests),
    ),
  };
}

function validateSkill(input: unknown, path: string): SkillDef {
  const root = record(input, path);
  requireKeys(root, ["id", "label"], path);
  return {
    id: identifier(root.id, `${path}.id`),
    label: text(root.label, `${path}.label`, 1, 40),
  };
}

function validateSkillRank(input: unknown, path: string, skills: readonly SkillDef[], basicSkillBonus: number): SkillRank {
  const root = record(input, path);
  requireKeys(root, ["id", "bonus"], path);
  const id = identifier(root.id, `${path}.id`);
  if (!skills.some((skill) => skill.id === id)) fail(path, "unknown skill");
  return {
    id,
    bonus: integer(root.bonus, `${path}.bonus`, basicSkillBonus, 99),
  };
}

function validateNamed(input: unknown, path: string): NamedValue {
  const root = record(input, path);
  requireKeys(root, ["id", "label"], path);
  return {
    id: identifier(root.id, `${path}.id`),
    label: text(root.label, `${path}.label`, 1, 80),
  };
}

function knownStat(input: unknown, path: string, system: SystemDef): string {
  const id = identifier(input, path);
  if (!system.stats.some((stat) => stat.id === id)) fail(path, "unknown stat");
  return id;
}

function knownSkill(input: unknown, path: string, system: SystemDef): string {
  const id = identifier(input, path);
  if (!system.skills.some((skill) => skill.id === id)) fail(path, "unknown skill");
  return id;
}

function dice(input: unknown, path: string): string {
  const value = text(input, path, 3, 12);
  const match = DICE.exec(value);
  if (!match) fail(path, "use a dice expression such as 2d6 or 2d6+1");
  const count = Number(match[1]);
  const sides = Number(match[2]);
  const modifier = match[3] === undefined ? 0 : Number(match[3]);
  if (count < 1 || count > 20 || sides < 2 || sides > 100 || modifier < -20 || modifier > 20) {
    fail(path, "dice expression is out of range");
  }
  return value;
}

function record(input: unknown, path: string): Record<string, unknown> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail(path, "expected an object");
  }
  const root = input as Record<string, unknown>;
  for (const key of Object.keys(root)) {
    if (FORBIDDEN_KEYS.has(key)) fail(path, "forbidden key");
  }
  return root;
}

function requireKeys(
  root: Record<string, unknown>,
  allowed: string[],
  path: string,
  optional: string[] = [],
): void {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(root)) {
    if (!allowedSet.has(key)) fail(path, `unknown field ${key}`);
  }
  for (const key of allowed) {
    if (!optional.includes(key) && !Object.prototype.hasOwnProperty.call(root, key)) fail(path, `missing ${key}`);
  }
}

function arrayOf(input: unknown, path: string, min: number, max: number): unknown[] {
  if (!Array.isArray(input)) fail(path, "expected a list");
  if (input.length < min || input.length > max) fail(path, `expected ${min} to ${max} entries`);
  return input;
}

function identifier(input: unknown, path: string): string {
  const value = text(input, path, 1, 41);
  if (!ID.test(value)) fail(path, "use a short lowercase id");
  return value;
}

function sectionId(input: unknown, path: string): string {
  const value = text(input, path, 1, 6);
  if (!SECTION_ID.test(value)) fail(path, "section ids are numbers, as in a printed book");
  return value;
}

function text(input: unknown, path: string, min: number, max: number): string {
  if (typeof input !== "string") fail(path, "expected text");
  if ([...input].some((char) => char.charCodeAt(0) < 32)) fail(path, "control characters are not allowed");
  if (input.length < min || input.length > max) fail(path, `expected ${min} to ${max} characters`);
  return input;
}

function integer(input: unknown, path: string, min: number, max: number): number {
  if (typeof input !== "number" || !Number.isInteger(input)) fail(path, "expected an integer");
  if (input < min || input > max) fail(path, `expected ${min} to ${max}`);
  return input;
}

function fail(path: string, message: string): never {
  throw new BookValidationError(path, message);
}
