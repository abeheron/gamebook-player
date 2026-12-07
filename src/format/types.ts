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
  | { op: "addItem"; id: string; label: string; advantage?: true }
  | { op: "removeItem"; id: string }
  | { op: "gainKeyword"; id: string; label: string }
  /**
   * P40: `max` is how many times the box can be ticked, when more than once. A box without it is
   * single-use: it shows as the box and its label, with no count.
   */
  | { op: "tick"; id: string; label: string; max?: number }
  | { op: "adjustStat"; stat: string; by: number }
  /** Coins in or out of the pouch. The pouch never goes below 0. */
  | { op: "adjustGold"; by: number };

export type Condition =
  | { op: "hasItem"; id: string }
  /** `label` is the keyword as the book prints it, for reasons such as "You do not have the keyword Reed-mark". */
  | { op: "keyword"; id: string; label?: string }
  | { op: "ticked"; id: string }
  | { op: "statAtLeast"; stat: string; value: number }
  /**
   * P41: the pouch holds at least `value` gold (1 to 9999), as in "if you have 20 gold pieces". The choice
   * stays visible and muted with "You have 12 gold and need 20." until it holds.
   */
  | { op: "goldAtLeast"; value: number }
  | { op: "not"; condition: Condition }
  | { op: "all"; conditions: Condition[] }
  /** Only on a choice beside a test: true while this section's held test roll has failed. */
  | { op: "testFailed" }
  /**
   * P38: only on a plain choice beside choice tests: true once every choice test on the section has
   * a failed roll this visit, as in "If none of these work, turn to N".
   */
  | { op: "allTestsFailed" };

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
}

/** Advantage or Disadvantage in a fight (pp.10–11). If both apply, they cancel. */
export type FightEdge = "advantage" | "disadvantage";

/** A box the player ticks before a fight, such as "I can cast a flight spell". Not read from the sheet yet. */
export interface FightCondition {
  id: string;
  label: string;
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

export interface NamedValue {
  id: string;
  label: string;
}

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
  items: { label: string; added: boolean }[];
  /**
   * "advantageNotApplied": an item that grants Advantage in a fight was added, and that is not applied yet.
   * P42, "poisonedByFirstWound": a fight's first Wound took its Talent too.
   */
  notes: ChangedNote[];
}

export type ChangedNote = "advantageNotApplied" | "poisonedByFirstWound";

/** The starting weapon is stored by type only. It has no name or bonus. */
export type WeaponType = "one-handed" | "long" | "two-handed";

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
  weapon: WeaponType;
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
}

export interface Session {
  bookId: string;
  state: GameState;
  undo: GameState[];
}
