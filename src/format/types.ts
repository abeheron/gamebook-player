/** Plain data for a book. Imported books are untrusted and must pass validation. */

export interface StatDef {
  id: string;
  label: string;
  initial: number;
  min: number;
  max: number;
}

export interface SkillDef {
  id: string;
  label: string;
}

/** A skill the character has. Basic skills use `basicSkillBonus`. An advanced skill stores a higher bonus. */
export interface SkillRank {
  id: string;
  bonus: number;
}

/** Incomplete GNAT-shaped configuration. Not the full GNAT rules. */
export interface SystemDef {
  id: string;
  name: string;
  attribution: string;
  stats: StatDef[];
  skills: SkillDef[];
  /** Added to the target when a test names a basic skill the character has. */
  basicSkillBonus: number;
  /** Added to the target when a test names a skill the character does not have. */
  absentSkillPenalty: number;
  startingSkills: SkillRank[];
  startingGold: number;
  startingItems: NamedValue[];
  /** Stat spent to reroll one die. */
  fortuneStat: string;
  /** Fortune points spent to reroll one selected die. */
  fortuneRerollCost: number;
}

export type Effect =
  /**
   * P41: `advantage` marks an item the book says grants Advantage in a fight. The app does not apply
   * that yet, so taking it adds a second sentence to Changed here.
   */
  | ({ op: "addItem"; advantage?: true } & ItemSpec)
  /**
   * P44: `amount` takes that many (or "all"); without it the item goes. `why` is the book's reason, for Changed
   * here: "Rations −2 (ruined)".
   */
  | { op: "removeItem"; id: string; amount?: number | "all"; why?: string }
  | { op: "gainKeyword"; id: string; label: string }
  /**
   * P40: `max` is how many times the box can be ticked, when more than once. A box without it is
   * single-use: it shows as the box and its label, with no count.
   */
  | { op: "tick"; id: string; label: string; max?: number }
  | { op: "adjustStat"; stat: string; by: number }
  /** Coins in or out of the pouch. The pouch never goes below 0. */
  | { op: "adjustGold"; by: number }
  /**
   * P43: `count` Wounds, each its own step of 1 Vitality. Worn armour with protection left may ignore each
   * one, unless `ignoresArmour` ("which ignores armour"). `ignoreWithArmour` is never stored in a book: the
   * engine sets it on a copy when the player has turned on Ignore this Wound with armour for that Wound.
   */
  | { op: "wound"; count: number; ignoresArmour?: true; ignoreWithArmour?: boolean }
  /** P43: worn armour has no protection left until it is repaired. With no armour nothing changes. */
  | { op: "armourDamage" }
  /** P43: worn armour goes back to its full protection. `only` limits it to these kinds. */
  | { op: "armourRepair"; only?: ArmourKind[] }
  /** P43: a stat goes back to its maximum ("restore your Talent and Vitality to their maximum"). */
  | { op: "restoreMax"; stat: string }
  /**
   * P43: a change that lasts, kept as a modifier on the stat, never stored in it. It ends on arriving at one
   * of `endsAt`, or (`"manual"`) when the player puts the `item` away. The same `id` never stacks.
   * `label` finishes "until …" or "while …", as "until you leave by the yard door".
   */
  | { op: "lasting"; id: string; stat: string; by: number; endsAt: string[] | "manual"; label: string; item?: string }
  /** P44: the weapon in use is lost ("cross it off"). Weapon becomes None; a shield stays. */
  | { op: "loseWeapon" }
  /** P44: armour bought or taken: worn armour becomes this kind at full protection. */
  | { op: "wear"; kind: ArmourKind }
  /** P44: a shield bought or taken. Only with a one-handed weapon (P31). */
  | { op: "addShield" }
  /** P44: a maximum moves, as "lose one from your maximum Vitality". The stat never stays above it. */
  | { op: "adjustMax"; stat: string; by: number }
  /**
   * P44: a meal on arrival: one `item` is eaten if held; with none, `stat` moves by `by` instead (§490's shape,
   * "if you have no rations, lose one Talent").
   */
  | { op: "meal"; item: string; stat: string; by: number }
  /** P50: the assault value is set, on arrival. */
  | { op: "setAssault"; value: number }
  /** P50: the assault value moves, on arrival or as a fight is won. */
  | { op: "adjustAssault"; by: number };

/** P49: the six spells. Each is a non-heavy item on the sheet with the id `<kind>-spell`. */
export type SpellKind = "dispel" | "fireball" | "flight" | "heal" | "invulnerability" | "swim";

/** P49: where a cast happens: a section's card, a fight's box, a fight's anytime spell, or Heal on the sheet. */
export type SpellCastContext = "section" | "fight-unless" | "fight-fireball" | "fight-invulnerability" | "sheet-heal";

/** P49: this visit's latest cast: its roll, the die picked for Fortune, and how it ended. */
export interface SpellCastActive {
  spell: SpellKind;
  context: SpellCastContext;
  roll: RollRecord;
  selected: number | null;
  outcome: "pending" | "cast" | "destroyed" | "kept";
}

/**
 * P49: spell casting on this visit. `succeeded` spells count as cast here; `tried` spells were kept after a failed
 * cast, so they cannot be tried again on this visit; `ringUsed` marks the Feather ring used here.
 */
export interface SpellCastState {
  sectionId: string;
  active: SpellCastActive | null;
  succeeded: SpellKind[];
  tried: SpellKind[];
  ringUsed?: true;
}

/**
 * P44: an item as the book gives it. `count` is how many (default 1); `heavy` is the weight of one (the stuffed
 * jaguar counts as two); `treasure` is its value in gold; `weapon` makes it a weapon of that type; `held` marks a
 * use effect the app does not apply yet; `drag` names an item that lets it be dragged along, so it does not count
 * towards the heavy limit while that item is held (the rope in §107's shape). `armour` and `shield` are worn, not
 * listed as items.
 */
export interface ItemSpec {
  id: string;
  label: string;
  count?: number;
  heavy?: number;
  treasure?: number;
  weapon?: WeaponType;
  held?: true;
  drag?: string;
  armour?: ArmourKind;
  shield?: true;
  /** P49: charges left on a magic item such as the Feather ring. */
  charges?: number;
}

/** P43: armour as the player wears it. Protection (and the skill penalty) is 1, 2 or 3. */
export type ArmourKind = "light" | "medium" | "heavy";

/** P43: worn armour. `left` is the protection left; 0 means it needs repair. */
export interface Armour {
  kind: ArmourKind;
  left: number;
}

/** P43: a lasting change in effect now. `from` is the section that started it. `off` means the item is put away. */
export interface LastingNow {
  id: string;
  stat: string;
  by: number;
  endsAt: string[] | "manual";
  label: string;
  item?: string;
  from: string;
  off?: true;
}

export type Condition =
  /**
   * P44: `label` names the item in a reason ("you don't have the glass of marsh-oil"); `count` asks for at least
   * that many.
   */
  | { op: "hasItem"; id: string; label?: string; count?: number }
  /** P44: "If you have either item": at least one holds. */
  | { op: "any"; conditions: Condition[] }
  /** P44: a weapon is in use ("a weapon to work on"). */
  | { op: "hasWeapon" }
  /** `label` is the keyword as the book prints it, for reasons such as "You do not have the keyword Reed-mark". */
  | { op: "keyword"; id: string; label?: string }
  | { op: "ticked"; id: string }
  | { op: "statAtLeast"; stat: string; value: number }
  /**
   * P41: the pouch holds at least `value` gold (1 to 9999), as in "if you have 20 gold pieces". The choice
   * stays visible and muted with "You have 12 gold and need 20." until it holds.
   */
  | { op: "goldAtLeast"; value: number }
  /** P45: `chain` marks a later route of a chain of item routes, worded as the chain's checks. */
  | { op: "not"; condition: Condition; chain?: true }
  | { op: "all"; conditions: Condition[]; chain?: true }
  /** Only on a choice beside a test: true while this section's held test roll has failed. */
  | { op: "testFailed" }
  /** P49: true once this section's stay-here test has passed this visit (e.g. §225/§342/§572 Climbing). */
  | { op: "testPassed" }
  /**
   * P38: only on a plain choice beside choice tests: true once every choice test on the section has
   * a failed roll this visit, as in "If none of these work, turn to N".
   */
  | { op: "allTestsFailed" }
  /**
   * P43: the player can cast this spell. Today it is true while the section's stand-in box ("I can cast a
   * swim spell.") is ticked; later the box goes and the sheet is checked.
   */
  | { op: "canCast"; spell: string };

/**
 * A choice turns to `to`, or (P38) starts its own `test`, never both. A choice test has its own pass
 * and fail results: a pass turns to a section, and a fail with no destination leaves the player on the
 * section with that option closed for this visit.
 */
export interface Choice {
  id: string;
  label: string;
  to?: string;
  test?: TestDef;
  when?: Condition;
  effects?: Effect[];
  /**
   * P39, only on a Manual section: the keyword this option's line asks for. The option stays open
   * either way; a line under it says whether the player has it.
   */
  asks?: { keyword: string; label: string };
  /**
   * P39, only on a Manual section: the option is a destination the importer held only in a field, not
   * in the passage text, such as "the way on after the fight". Shown as a muted second line.
   */
  source?: string;
}

/** P38: "+1 if you have the keyword X". Counted when the dice are rolled, from the keywords held then. */
export interface KeywordBonus {
  /** The keyword id, as `gainKeyword` stores it. */
  keyword: string;
  /** The keyword as the book prints it, for "+1 for the keyword Reed-mark, which you have." */
  label: string;
  amount: number;
}

/**
 * One result of a test. With `to`, the result turns there. Without it, the player stays on the
 * section and picks one of its choices; any effects apply as soon as the roll settles.
 */
export interface TestBranch {
  to?: string;
  effects?: Effect[];
  /**
   * Only on a test before a fight (P35). The fight that follows is fought with this. A result with
   * `to` turns there instead, and the fight never opens.
   */
  edge?: FightEdge;
  /**
   * P43, only before a fight: this result removes the fight's own Advantage or Disadvantage, as "you fight
   * with Disadvantage unless you … successfully Test Occult".
   */
  clearsEdge?: true;
}

/** Advantage or Disadvantage in a fight (pp.10–11). If both apply, they cancel. */
export type FightEdge = "advantage" | "disadvantage";

/** P50: see CombatDef.assaultEdge. */
export type AssaultEdge = "below" | "signed" | "above";

/** A box the player ticks before a fight, such as "I can cast a flight spell". Not read from the sheet yet. */
export interface FightCondition {
  id: string;
  label: string;
  /** P49: real spell cast instead of a player-ticked box (e.g. flight). */
  spell?: SpellKind;
}

/** One roll-under check. Crits, fumbles, and re-rolls are not part of this step. */
export interface TestDef {
  id: string;
  label: string;
  dice: string;
  stat: string;
  modifier?: number;
  /** When set, the character's bonus for this skill, or the absent-skill penalty, adjusts the target before the roll is judged. */
  skill?: string;
  /**
   * P38: "Test Larceny or Search": two skills, in the book's order, instead of `skill`. The player picks
   * one before the roll (the better one is pre-selected, a tie takes the first) and the pick is fixed
   * once the dice are rolled.
   */
  skills?: [string, string];
  /** P38: bonuses for keywords the player holds when the dice are rolled. They add together. */
  keywordBonuses?: KeywordBonus[];
  /** Absent when a pass stays on the section with nothing to apply. The section then needs choices. */
  success?: TestBranch;
  /** Absent when a fail stays on the section with nothing to apply. The section then needs choices. */
  failure?: TestBranch;
  /**
   * Only before a fight: the section offers the test ("you can try"). The player may skip it, which
   * takes the fail result without a roll, so the fight has no success modifier.
   */
  optional?: boolean;
  /** P44: a modifier for each heavy item carried, as −1 (§489's shape). */
  perHeavy?: number;
  /** P44: a fail costs one of this stat for each number the roll is above the target. */
  marginLoss?: string;
  /** P49: §572 Climbing — player may retry the test as many times as they like after a fail. */
  repeatable?: true;
}

export interface CombatDef {
  id: string;
  label: string;
  rounds: number;
  dice: string;
  stat: string;
  modifier?: number;
  wound: { stat: string; amount: number; defeatAtOrBelow: number };
  /** Where a defeat sends the player. Absent means defeat ends the adventure. */
  defeatSection?: string;
  /**
   * Where a win turns. P39: absent means a win stays on the section and opens its choices ("If you win,
   * the way is clear. To wade the ford, turn to N …"); the section then needs choices.
   */
  then?: string;
  /** P39: bonuses for keywords the player holds when a round is rolled, the same shape as on a test. */
  keywordBonuses?: KeywordBonus[];
  /**
   * The fight waits until the section's test is settled (P35). Set exactly when the section also has
   * a test: the test comes first, and its results say how the fight is fought, or skip it.
   */
  afterTest?: true;
  /** Advantage or Disadvantage the section gives this fight directly. */
  edge?: FightEdge;
  /** Boxes the player may tick before round 1. Any one ticked removes `edge`. Only with `edge`. */
  unless?: FightCondition[];
  /**
   * P37: steps a win takes, such as "put a tick in the box above". They apply as soon as the fight is
   * won, before the player continues to `then`, and Undo turn takes them back with the win.
   */
  win?: { effects: Effect[] };
  /**
   * P42: steps the first Wound in this fight also takes, as in "If you Take a Wound, then … lose one Talent".
   * The Wound comes first; a Wound that takes Vitality to 0 takes nothing more. Later Wounds in the same
   * fight take nothing more. Only Talent losses.
   */
  onFirstWound?: { effects: Effect[] };
  /**
   * P43: what a Wound taken in this fight also does (a Wound armour ignores is not taken). `once`: only the
   * first Wound. `step`: steps it takes, as P42's poison. `test`: a test for each Wound, whose fail takes its
   * steps now; the next round waits for it. `turnTo`: the first Wound ends the fight and opens the section's
   * choice to this section (the win choice is muted). A Wound that takes Vitality to 0 does none of these.
   */
  onWound?: WoundHook;
  /** P44: the fight's own penalty already counts having no weapon (§421, §361), so no weapon adds nothing. */
  unarmed?: true;
  /** P49: a fight against a group: a Fireball spell wins a round. */
  group?: true;
  /**
   * P50: the assault value gives the fight its edge. "below": Disadvantage under 0; "above": Advantage over 0;
   * "signed": both.
   */
  assaultEdge?: AssaultEdge;
  /** P49, §361's shape: no spell can be cast while this fight is on. */
  noMagic?: true;
}

/** P43: see `CombatDef.onWound`. */
export interface WoundHook {
  once?: true;
  step?: Effect[];
  test?: { label: string; stat: string; skill?: string; dice: string; modifier?: number; failure: Effect[] };
  turnTo?: string;
}

/**
 * P43: one test taken `times` times ("Test Swimming twice"). The Wounds follow how many failed:
 * `woundsByFails[fails]`. `canCast` is a spell that counts as one passed test (the stand-in box).
 */
export interface SeriesTest {
  id: string;
  label: string;
  stat: string;
  skill?: string;
  dice: string;
  times: number;
  woundsByFails: number[];
  ignoresArmour?: true;
  canCast?: { spell: string; label: string };
}

/**
 * P43: something the player can pay for here, as often as gold, a maximum or `limit` allows. `effects` are
 * what one payment gives.
 */
export interface Offer {
  id: string;
  label: string;
  price: number;
  effects: Effect[];
  limit?: number;
  /**
   * P44: a shop row ("Buy"): its first step is the item or armour bought. `repeat` keeps it open after a
   * purchase (rations).
   */
  buy?: true;
  repeat?: true;
  /** P49: shop item that can only be bought once across the whole adventure (§13, §122 Invulnerability). */
  once?: true;
}

/**
 * P44: one row of the Items here card. `required` rows are gifts: every way on waits until they are taken.
 * Rows sharing a `group` are an either-or (one only). `needs` is an item the row uses up (the empty bottle that
 * becomes a potion). `handTo` hands the item on as soon as it is taken (§107's egg, "handed to the dragon").
 */
export interface Take {
  id: string;
  item: ItemSpec;
  required?: true;
  group?: string;
  needs?: { id: string; label: string };
  handTo?: string;
  /** Follow-up 1: the book says the item grants Advantage in a fight; taking it shows the Not applied yet note. */
  advantage?: true;
  /**
   * Follow-up 2: a change that starts when the item is taken and lasts while it is used (§85's shape, P43's
   * lasting with `endsAt: "manual"`). Taking the row starts it once; the arrival does not.
   */
  lasting?: Extract<Effect, { op: "lasting" }>;
}

/** P44: an either-or loss on arrival (§178's shape): the player picks one row; every way on waits for it. */
export interface LoseOne {
  options: { id: string; label: string; effect: Effect }[];
}

/**
 * P44: §563's shape. A spell box clears the obstacle; else a test with an item (a bow) can; the section's fight is
 * fought only when neither worked. The way on waits until it is cleared or the fight is won.
 */
export interface Obstacle {
  label: string;
  spell: { spell: string; label: string };
  item: { id: string; label: string };
  test: { label: string; stat: string; skill?: string; dice: string; modifier?: number };
}

/** A section picture. The id names a bundled sample drawing. */
export interface Illustration {
  id: string;
  label: string;
  title: string;
  alt: string;
}

/** P40: one enter check. If `when` holds as the visit starts, the player must go to `to`. */
export interface EnterJump {
  when: Condition;
  to: string;
}

/**
 * Runs when the player arrives at a section. P41: `effects` may pay or charge gold, give or take items and
 * change a stat, in the order the book prints them, as well as tick a box. `jumps` are read in order against the state as the visit
 * starts, and the first that holds sends the player on (P40), so a tick made on this visit cannot open
 * a jump. If none holds, `effects` apply and the player stays. A box the book asks you to tick ("If the
 * box above is ticked, turn to N. If not, tick it now") uses this, and so does a keyword skip ("If you
 * have the keyword X, turn to N. If not, read on") (P37), and a keyword check followed by a box check
 * (P40). There are no silent skips: the Skipped sections setting either holds the player on the section
 * with only Continue open, or jumps with a note on the landing section. A stored book's single `jump`
 * is read as a one-item `jumps` list by validation.
 */
export interface SectionEnter {
  jumps?: EnterJump[];
  effects?: Effect[];
}

/**
 * A section's exit is choices, a test, a test with choices beside it, a combat, a test before a combat,
 * or (P39) a combat whose win opens the section's choices. P39: a Manual section has only choices; an
 * ending and back matter have no exit at all.
 */
export interface Section {
  id: string;
  title: string;
  body: string[];
  enter?: SectionEnter;
  choices?: Choice[];
  test?: TestDef;
  combat?: CombatDef;
  illustration?: Illustration;
  /**
   * P39: the section is played by hand. The importer could not wire it, so the app runs no test, fight,
   * enter jump or win step here: every section the text mentions is an open choice, and the player may
   * adjust Talent, Vitality and Gold. Set at import, never by the player.
   */
  manual?: true;
  /** P39: the choices are a die table ("If you roll 1–3, turn to N"); the player rolls one die by hand. */
  dieTable?: true;
  /** P39: the adventure is won here. The section has no way on. */
  ending?: "won";
  /** P39: an index or acknowledgments after the story. Kept, never offered as a choice, never played. */
  backMatter?: true;
  /**
   * P42: a change the text makes that the app cannot apply yet: one that lasts ("until you leave the
   * house") or one that holds in a case the app cannot check (a die result, having no rations). The
   * section shows a Not applied yet line and Adjust your sheet. Never on a Manual section.
   */
  byHand?: ByHand;
  /** P43: Pay here: what the player can pay for on this section. */
  offers?: Offer[];
  /** P43: a test taken more than once, with Wounds by how many failed. The section's choices wait for it. */
  seriesTest?: SeriesTest;
  /**
   * P43: a stand-in box for a spell on this section's test ("I can cast dispel."). Ticked, it counts as a
   * pass, so no roll is needed.
   */
  castInstead?: { spell: string; label: string };
  /** P44: Items here: what the section gives, in printed order. */
  takes?: Take[];
  /** P44: treasure sells here at its stated value ("Buy and sell here"). */
  sells?: true;
  /** P44: Eat here: one ration may be eaten here for 1 Vitality. */
  eat?: true;
  /** P44: items dropped on these sections can be picked up again here. */
  pickUp?: string[];
  /** P44: an either-or loss on arrival. */
  loseOne?: LoseOne;
  /** P44: see `Obstacle`. Only with a fight whose win opens the choices. */
  obstacle?: Obstacle;
  /** P47: see `DieRoll`. The choices wait until its result is applied. */
  dieRoll?: DieRoll;
  /** P48: see `DieTable`. */
  dieTableRoll?: DieTable;
  /** P49: standalone spell cast offered on a section without a test (§462 Flight). */
  spellOffer?: SpellKind;
  /** P50: see Checkers. */
  checkers?: Checkers;
}

/**
 * P50: a Talent test game played again and again for gold, by the margin. `stake` is the gold needed for every
 * game, not a price. Each win adds its margin to the gross wins kept for the adventure; at `cap` the game is refused
 * for good. The section has exactly two choices: the first declines (`playTo`, before a game on this visit), the
 * second leaves when finished (`leaveTo`).
 */
export interface Checkers {
  stake: number;
  cap: number;
  playTo: string;
  leaveTo: string;
}

/**
 * P50: the checkers game held on this visit, from the first game on. Fortune may re-roll `roll`; `played` counts
 * this visit's games; `base` is the gold and gross wins before the held game, so a re-roll starts from there.
 */
export interface CheckersState {
  sectionId: string;
  played: number;
  roll: RollRecord;
  selected: number | null;
  base: { gold: number; won: number };
  /** What the roll asks for: gold won (+) or lost (−), before the pouch stops at 0, and the margin won. */
  last: { gold: number; won: number };
}

/**
 * P47: a die roll with one stat change per range of faces ("If you roll 1-2 … lose one Talent", "If you roll
 * 3-6 … restore one Vitality"). Each case covers a range of faces and changes one stat; together they cover 1 to 6 once each, in order.
 */
export interface DieRoll {
  cases: DieCase[];
}

export interface DieCase {
  from: number;
  to: number;
  stat: string;
  by: number;
  /** What the case is, in a few words ("Green reed"), when the text names it. */
  name?: string;
  /** The live line's opening sentence ("You cut a green reed."), when the text names it. */
  line?: string;
}

/** P47: this visit's die roll: the face, the die picked for Fortune, and what Apply did. */
export interface DieRollState {
  sectionId: string;
  face: number;
  selected: boolean;
  applied: { stat: string; from: number; to: number } | null;
}

/**
 * P48: a die table that picks the way on. `dice` is 1 or 2. Each band covers a range of the roll (one die, or
 * the total of two) and names the choices it opens. A choice in no band is never opened by the roll.
 */
export interface DieTable {
  dice: 1 | 2;
  bands: { from: number; to: number; choices: string[] }[];
}

/** P42: see `Section.byHand`. `by` is the change the text asks for, such as −1 Talent. */
export interface ByHand {
  kind: "lasting" | "case";
  stat: string;
  by: number;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  rights: string;
  system: string;
  start: string;
  sections: Section[];
}

/** A keyword, or (P44) an item with its count, weight, value and kind. A missing count is 1. */
export interface NamedValue {
  id: string;
  label: string;
  count?: number;
  heavy?: number;
  treasure?: number;
  weapon?: WeaponType;
  held?: true;
  drag?: string;
  /** P44, only on a dropped thing: worn armour as it was, or the shield. */
  armour?: Armour;
  shield?: true;
  /** P49: charges left on a charged magic item (Feather ring). */
  charges?: number;
}

/** P44: the newest purchase of a shop row, for its live line: gold and the count of the item, before and after. */
export interface PaidLast {
  gold: [number, number];
  count: [number, number];
  /** The weapon in use went from None to this type. */
  weapon?: WeaponType;
}

/** P44: a treasure sold on this visit, for its live line. */
export interface SoldLine {
  label: string;
  value: number;
  gold: [number, number];
}

/** P44: something dropped, with the section where it was dropped. */
export interface Drop {
  id: string;
  at: string;
  item: NamedValue;
}

/** P44: what was done on this visit's Items here, Pick up again, Eat here and either-or cards, for live lines. */
export interface HereState {
  sectionId: string;
  /** Take rows taken, and either-or loss rows picked. */
  taken: string[];
  events: HereEvent[];
  ate?: { rations: [number, number]; vitality: [number, number] };
  /** §563's shape: the item test rolled here. */
  obstacle?: RollRecord;
}

export type HereEvent =
  | { kind: "take"; row: string; heavy: [number, number]; weapon?: true; lasting?: [number, number] }
  | { kind: "drop"; label: string; heavy: [number, number]; row?: string }
  | { kind: "pickUp"; label: string; heavy: [number, number]; row: string; weapon?: true }
  | { kind: "lose"; row: string };

export interface TickMark {
  label: string;
  count: number;
}

export interface RollRecord {
  id: string;
  label: string;
  dice: string;
  faces: number[];
  total: number;
  success: boolean;
  /** Fight rounds only: each die replaced this round, in the order it happened. */
  rerolls?: DieReroll[];
  /** P43, fight rounds only: the player turned on Ignore this Wound with armour for this round's Wound. */
  armour?: true;
}

/**
 * Why a fight die was replaced. Disadvantage and a two-handed weapon's 6 are automatic, before
 * Fortune; Advantage comes last (pp.10–11).
 */
export type RerollCause = "disadvantage" | "two-handed" | "fortune" | "advantage";

export interface DieReroll {
  index: number;
  from: number;
  to: number;
  by: RerollCause;
}

/** Present only while a multi-step combat is unfinished. */
export interface PendingCombat {
  kind: "combat";
  sectionId: string;
  /** Rounds already resolved. */
  round: number;
}

/** A skill-test roll that has not been taken yet. Fortune rerolls update this roll in place. */
export interface PendingTest {
  kind: "test";
  sectionId: string;
  roll: RollRecord;
  /** Die chosen for the next Fortune spend, or null when none is chosen. */
  selected: number | null;
  /** P38: the choice whose own test this is. Absent for the section's test. */
  choiceId?: string;
  /** P38: the skill picked for a two-skill test. Re-rolls keep it; Undo turn rewinds it with the roll. */
  skill?: string;
  /**
   * P43: the sheet before the result's steps. Every result's steps apply as soon as the result is final, and
   * are worked out again from here on a re-roll or a toggle. Absent on a roll saved before P43, whose steps
   * for a result that moves on still apply with the turn.
   */
  base?: SheetBase;
  /** P43: the result's Wounds the player ignores with armour, by their order in the result. */
  ignored?: number[];
}

/** P43: the parts of the sheet a result's steps can change. */
export interface SheetBase {
  stats: Record<string, number>;
  gold: number;
  items: NamedValue[];
  keywords: NamedValue[];
  ticks: Record<string, TickMark>;
  armour: Armour | null;
  lasting: LastingNow[];
}

/**
 * P38: the current section's choice tests that have failed this visit and are settled. A held failed
 * roll is not listed here until it settles. Cleared when the player leaves, so coming back is a fresh attempt.
 */
export interface LaunchedTests {
  sectionId: string;
  failed: string[];
}

export type PendingAction = PendingCombat | PendingTest;

/** How a test before a fight was settled (P35). A skip takes the fail result without a roll. */
export type FightTestResult = "pass" | "fail" | "skipped";

/**
 * The fight on the current section, once its test before the fight is settled or a box is ticked.
 * Cleared when the player leaves the section.
 */
export interface FightState {
  sectionId: string;
  test?: FightTestResult;
  /** The settled roll, kept so the test card can show it. Absent after a skip. */
  roll?: RollRecord;
  /** Ids of the fight's `unless` boxes the player has ticked. */
  ticked: string[];
  /** P39: a fight with no `then` was won and the win taken. Its choices are open. */
  won?: true;
  /**
   * P42: the fight's first-Wound steps have been taken (`CombatDef.onFirstWound`). `round` is the round
   * that took them, `talent` the Talent that actually moved (0 at the floor), and `before` this visit's
   * Changed here record before them, so a Fortune re-roll of that round can take them back.
   */
  firstWound?: FirstWound;
  /** P43: a Wound hook test is due for this round's Wound; the next round waits for it. */
  hookDue?: number;
  /** P43: the Wound hook tests rolled in this fight, with the Talent each moved (0 at the floor). */
  hooks?: HookRoll[];
  /** P43: the first Wound ended the fight (`onWound.turnTo`) in this round. */
  woundEnded?: number;
  /** P44, dev mode: the No weapon line was flagged, so this fight is played without the −1. */
  devArmed?: true;
  /** P49: rounds whose Wound was negated by an Invulnerability spell. */
  invulnerableRounds?: number[];
  /** P49: rounds automatically won by a Fireball spell. */
  fireballRounds?: number[];
}

/** P43: one Wound hook test. `before` is the stat before its fail took steps. */
export interface HookRoll {
  round: number;
  roll: RollRecord;
  before: number;
  after: number;
}

/** P42: see `FightState.firstWound`. */
export interface FirstWound {
  round: number;
  talent: number;
  before: ChangedHere | null;
}

/**
 * P39: hand changes on a Manual section this visit. `from` is the sheet before the first change, so
 * "Changed here" is rebuilt from the saved state. Cleared when the player leaves the section.
 */
export interface SheetEdits {
  sectionId: string;
  from: { talent: number; vitality: number; gold: number };
}

/**
 * P41: what the app did on this visit, for the "Changed here" line: gold and Talent as they actually moved,
 * items given or taken, and notes. Rebuilt on each arrival and cleared on leaving, as `edits` is.
 */
export interface ChangedHere {
  sectionId: string;
  /** Net gold actually moved. */
  gold: number;
  /** A charge bigger than the pouch: what the text asked for in all, and what the pouch held then. */
  short?: { asked: number; had: number };
  /** Net Talent actually moved. */
  talent: number;
  /** A Talent drain met the floor and changed nothing. */
  talentFloor?: true;
  /** P42: the floor cut a Talent loss short: the Talent the text asked for in all. */
  talentAsked?: number;
  /** P42: a Talent restore met the maximum and changed nothing. */
  talentCeiling?: true;
  /** P42: the maximum cut a Talent restore short: the Talent the text gave in all. */
  talentGiven?: number;
  /** P42: net Vitality actually moved. */
  vitality: number;
  /** P42: a Vitality restore met the maximum and changed nothing. */
  vitalityCeiling?: true;
  /** P42: the maximum cut a Vitality restore short: the Vitality the text gave in all. */
  vitalityGiven?: number;
  /** Items in the order they changed. */
  items: { label: string; added: boolean; by?: number; why?: string }[];
  /**
   * "advantageNotApplied": an item that grants Advantage in a fight was added, and that is not applied yet.
   * P42, "poisonedByFirstWound": a fight's first Wound took its Talent too.
   */
  notes: ChangedNote[];
  /** P43: armour, lasting changes and restores to the maximum on arrival. */
  more?: ChangedArmour;
}

export type ChangedNote = "advantageNotApplied" | "poisonedByFirstWound";

/** P43: the arrival steps on armour and lasting changes this visit, for Changed here. */
export interface ChangedArmour {
  /** "damaged", "repaired", or "none" for a damage step with no armour worn. */
  armour?: "damaged" | "repaired" | "none";
  /** Lasting changes that started here, by id. */
  started?: string[];
  /** Lasting changes that ended on arriving here: stat and the value it is back to. */
  ended?: { stat: string; by: number }[];
  /** Restores to the maximum, by stat, with the value before and after. */
  restored?: { stat: string; from: number; to: number }[];
  /** P43: arrival Wounds the player ignores with armour, by order. */
  ignored?: number[];
  /** P44: the weapon lost here, by name, and whether a shield stays. */
  weaponLost?: { label: string; shield: boolean };
  /** P44: a meal with nothing to eat moved a stat instead: the stat. */
  hungry?: string;
  /** P44: items handed on as soon as they were taken, with who took them. */
  handed?: { label: string; to: string }[];
  /** P44: a maximum lowered here: stat and the new maximum. */
  maxLowered?: { stat: string; to: number }[];
  /** P48: keywords gained on arrival here, as the book prints them. */
  keywords?: string[];
  /** P50: the assault value changed here: whether it was set, the change, and the value now. */
  assault?: { set?: true; by: number; now: number };
}

/** The starting weapon is stored by type only. It has no name or bonus. P44: a bow is ranged. */
export type WeaponType = "one-handed" | "long" | "two-handed" | "ranged";

/** Everything a new game needs from character creation, before the start section's hook runs. */
export interface Character {
  stats: Record<string, number>;
  /** Current ceilings for stats this character tracks, such as Talent after trades. */
  maxima: Record<string, number>;
  skills: SkillRank[];
  gold: number;
  items: NamedValue[];
  weapon: WeaponType;
  /** Only with a one-handed weapon. */
  shield: boolean;
}

/**
 * P37, P40: one check named in an enter jump's reason. `label` is the keyword or the box as the player
 * sees it; `held` says whether it was true ("you have the keyword X") or not ("you don't have X"). Any
 * other condition is "other", with no name to give.
 */
export interface JumpReason {
  kind: "keyword" | "ticked" | "other";
  id: string;
  label: string;
  held: boolean;
}

/**
 * P37: an enter jump from `from` to `to`, held on `from` (Never skip) or taken with a note (Skip with
 * note). P40: `because` names every check in order up to and including the one that decided, so the
 * reason is rebuilt from the saved state.
 */
export interface SkipNote {
  from: string;
  to: string;
  because: JumpReason[];
}

export interface GameState {
  sectionId: string;
  stats: Record<string, number>;
  /** Current ceilings, such as Talent after trades at creation. A stat not listed here uses the system maximum. */
  maxima: Record<string, number>;
  skills: SkillRank[];
  /** Coin pouch. The rules give it no capacity. */
  gold: number;
  items: NamedValue[];
  /** P44: the weapon in use. Null is None: every fight round is at −1 until a weapon is on the sheet. */
  weapon: WeaponType | null;
  /** P44: the item in use as the weapon; null is the unnamed weapon from creation (or none). */
  wielding: string | null;
  shield: boolean;
  keywords: NamedValue[];
  ticks: Record<string, TickMark>;
  rolls: RollRecord[];
  pending: PendingAction | null;
  /** P35: the current section's fight set-up. Null when there is none. */
  fight: FightState | null;
  /** P37, Never skip: this section's enter jump applies, so Continue is the only way on. */
  forced: SkipNote | null;
  /** P37, Skip with note: the jumps taken to reach this section, oldest first, shown under its title. */
  skipped: SkipNote[];
  /** P38: this section's settled failed choice tests. Null when there are none. */
  launched: LaunchedTests | null;
  /** P39: hand changes made on this Manual section. Null when there are none. */
  edits: SheetEdits | null;
  /** P41: what the app changed on this visit. Null when nothing changed. */
  changed: ChangedHere | null;
  /** P43: worn armour, set on the Full sheet. Null for none. */
  armour: Armour | null;
  /** P43: lasting changes in effect, oldest first. */
  lasting: LastingNow[];
  /** P43: Pay here payments on this visit, by offer id. Null when none. */
  paid: { sectionId: string; counts: Record<string, number>; from: SheetBase; last?: Record<string, PaidLast>; sold?: SoldLine[] } | null;
  /** P43: stand-in spell boxes ticked on this visit. Null when none. */
  cast: { sectionId: string; spells: string[] } | null;
  /** P43: the series test on this section: rolls so far (the last may be re-rolled with Fortune). */
  series: { sectionId: string; rolls: RollRecord[]; selected: number | null; base: SheetBase } | null;
  /** P44: everything dropped, oldest first, each with its section. */
  drops: Drop[];
  /** P44: this visit's takes, drops, meal and picks. Null when none. */
  here: HereState | null;
  /** P47: this visit's die roll. Null before the roll. */
  dieRoll: DieRollState | null;
  /** P48: this visit's die-table roll: the faces and the die picked for Fortune (an index, or null). */
  dieTableRoll: { sectionId: string; faces: number[]; selected: number | null } | null;
  /** P49: spell casting state for this visit (active roll, succeeded spells, tried-and-kept spells). */
  spellCast: SpellCastState | null;
  /** P49: buy-once shop rows already bought, as "<section>:<offer>"; they stay sold for the whole adventure. */
  boughtOnce: string[];
  /** P50: the assault value, once the assault sets it. Null before that. */
  assaultValue: number | null;
  /** P50: gross gold won at checkers over the adventure. */
  checkersWon: number;
  /** P50: this visit's checkers game. Null before the first game, and on every arrival. */
  checkers: CheckersState | null;
}

export interface Session {
  bookId: string;
  state: GameState;
  undo: GameState[];
}
