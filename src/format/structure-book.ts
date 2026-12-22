import type { Book, Choice, DieTable, CombatDef, Condition, Effect, FightEdge, KeywordBonus, Offer, Section, SectionEnter, SeriesTest, SystemDef, TestBranch, TestDef, WoundHook } from "./types";
import { arrivalExtras, edgeUnlessTest, lastingStep, offersIn, seriesTest, unlessTestLasting, WOUND_TURN, woundTest } from "./read-armour";
import { ARMOUR_SKILLS, namesItem } from "../engine/armour";
import { BookValidationError, sectionDestinations, validateBook } from "./validate";
import { readItems, type ItemReading } from "./read-items";
import { AMOUNT, amountValue, arrivalSteps, byHandStep, dieRollCases, goldGate, type DieCaseRead, INSTEAD_PRICE, itemId, RESULT_DRAIN, RESULT_GOLD } from "./read-gold";

export interface SourcePage {
  ref: string;
  text: string;
}

export interface DraftChoice {
  label: string;
  to: string;
  /** Taking this choice ticks the section's box, as in "put a tick in the box above and turn to N". */
  tick?: boolean;
  /** Open only after the section's test has failed, as in "If you fail and want to …, turn to N". */
  failOnly?: boolean;
  /**
   * P37: "If you have the keyword X, turn to N" (`has`), or "If you do not have this keyword, turn to N".
   * The label is the keyword as printed. A choice that needs a keyword the player lacks is muted; one
   * removed because the player has the keyword is hidden.
   */
  keyword?: { label: string; has: boolean };
  /**
   * P38: the choice starts its own test ("If you want to …, Test Search and if you succeed, turn to N").
   * `to` is then the pass destination.
   */
  test?: DraftChoiceTest;
  /** P38: open only once every test on the section has failed ("If none of these work, turn to N"). */
  allFailed?: boolean;
  /** P38: steps an all-failed exit takes, such as "lose one Talent". P41: or the price the option pays. */
  effects?: Effect[];
  /**
   * P41: the option asks for this much gold ("if you have 20 gold pieces"), as typed. Empty when the app
   * could not tie an amount to it, which needs a check.
   */
  gold?: string;
}

/**
 * P41: one step taken on arrival, in printed order: change Talent, Vitality or Gold, add or remove an
 * item, or a step the app cannot apply yet (armour damage). `amount` is the signed number as typed.
 */
export interface DraftStep {
  kind: "talent" | "vitality" | "gold" | "addItem" | "removeItem" | "armour" | "keyword";
  amount: string;
  /** The item's name, or what the armour step says. */
  label: string;
  /** "If you survive, add gold": it applies only while Vitality is above 0. */
  ifSurvive?: boolean;
  /** The item grants Advantage in a fight, which the app does not apply yet. */
  advantage?: boolean;
  /** Why the app is not sure of this step. */
  unsure?: string;
  /** P43: a Vitality loss read as a Wound ("Take a Wound"), which armour can ignore unless `ignoresArmour`. */
  wound?: boolean;
  ignoresArmour?: boolean;
}

/**
 * P43: what the converter wires that the review shows read-only: steps on arrival beyond the P41 list (a
 * restore to the maximum, an armour repair, a lasting change), Pay here offers, a fight's Wound hook, a test
 * taken twice, and a stand-in spell box that counts as a pass.
 */
export interface DraftMore {
  enter?: Effect[];
  offers?: Offer[];
  onWound?: WoundHook;
  series?: SeriesTest;
  castInstead?: { spell: string; label: string };
  /** P44: what the item reader read. */
  items?: ItemReading;
  /** For the converter report: what was read, by printed wording. */
  read?: string[];
}

/** P38: "+1 bonus if you have the keyword X". */
export interface DraftKeywordBonus {
  label: string;
  amount: number;
}

/** P38: a test started from a choice. The choice's `to` is where a pass turns. */
export interface DraftChoiceTest {
  /** The test's words, as in "Test Search or Test Larceny (your choice)". */
  label: string;
  /** Skill id, or empty for a Talent test. */
  skill: string;
  /** The second skill of "Test A or Test B", or empty. */
  orSkill: string;
  modifier: string;
  keywordBonuses: DraftKeywordBonus[];
  /** Empty when a fail stays on the section. */
  failTo: string;
}

/** P40: one check made as the player arrives. */
export interface DraftEnterCheck {
  /**
   * "keyword": you have the keyword; "box": the box above is ticked; "boxKeyword": the box is ticked and
   * you have the keyword; "boxNoKeyword": the box is ticked and you do not have the keyword.
   */
  when: "keyword" | "box" | "boxKeyword" | "boxNoKeyword";
  /** The keyword as printed. Empty for a box check. */
  keyword: string;
  to: string;
}

/** P39: how a section with no way on ends. "back" is back matter: kept, never offered, never played. */
export type DraftEnding = "" | "won" | "back";

/** A section the reader can correct before it is stored. */
export interface DraftSection {
  number: string;
  title: string;
  passage: string;
  choices: DraftChoice[];
  testLabel: string;
  skill: string;
  /** P38: the second skill of "Test A or Test B" (the player picks), or empty. */
  orSkill: string;
  /** P38: keyword bonuses on the section's test. */
  keywordBonuses: DraftKeywordBonus[];
  /** Signed test modifier, such as "−2" for "at -2". Empty when the text gives none. */
  testModifier: string;
  passTo: string;
  failTo: string;
  /** Steps taken on a pass, such as a ticked box or a lost Talent. */
  passEffects: Effect[];
  /** Steps taken on a fail, such as a Wound. */
  failEffects: Effect[];
  /** P35, a test before a fight: the fight after a pass is fought with this. Empty for neither. */
  passEdge: FightEdge | "";
  /** P35, a test before a fight: the fight after a fail is fought with this. Empty for neither. */
  failEdge: FightEdge | "";
  /** P35: the section offers the test ("you can try"), so the player may skip it. */
  testOptional: boolean;
  fightName: string;
  fightRounds: string;
  /** Signed penalty, such as "−2". Empty when the text gives none. */
  fightPenalty: string;
  winTo: string;
  /** P37: steps a win takes before the player turns to winTo, such as "put a tick in the box above". */
  winEffects: Effect[];
  /** Empty when the book gives no defeat section: losing the fight ends the adventure. */
  loseTo: string;
  /** P35: Advantage or Disadvantage the section gives the fight directly. Empty for neither. */
  fightEdge: FightEdge | "";
  /** P35: boxes the player ticks, as in "unless you can cast a flight spell". Any one removes fightEdge. */
  fightUnless: string[];
  /**
   * P37, P40: the checks made as the player arrives, in the order the book prints them; the first that
   * holds sends the player on. "If the box above is ticked, turn to N" is one box check; "If you have the
   * keyword X, turn to N. If not, read on." is one keyword check; P40 reads a keyword check followed by
   * a box check, and §46's shape (box and keyword, box and no keyword), as two. The words stay in the passage.
   */
  enterChecks: DraftEnterCheck[];
  /** The "Otherwise" line ticks the box: the box is ticked on arrival when no check holds. */
  enterTick: boolean;
  /**
   * P41: steps taken on arrival after the box's tick, in printed order, only when no check sends the player
   * on. The words stay in the passage.
   */
  enterSteps: DraftStep[];
  /** P40: the box's name. "§N box", unless the source prints a name beside the box ("[ ] Net-mender"). */
  boxName: string;
  /**
   * P40: the book does not say which check comes first (a box check with no "If not" after a keyword
   * check), so the app reads them in the printed order and asks for a look.
   */
  enterOrderUnsure: boolean;
  sawTest: boolean;
  sawFight: boolean;
  /** P39: "If you have the keyword X, … the penalty is −2" on a fight. */
  fightBonuses: DraftKeywordBonus[];
  /** P39: the fight line named no enemy; the name was taken from the passage or the section leading in. */
  enemyFromText: boolean;
  /** P42: a plain "restore N Vitality" was read on arrival. For the converter report only. */
  plainVitality?: true;
  /** P39: an ending ("won") or back matter ("back"). Only for a section with no way on. */
  ending: DraftEnding;
  /**
   * P42: "If you Take a Wound, then … lose one Talent" under the fight: the Talent the fight's first Wound
   * also takes, as a negative number. Read-only in the review.
   */
  firstWound?: number;
  /**
   * P42: a Talent change the app does not apply yet: one that lasts ("until you leave the house"), or one in
   * a case it cannot check (a die result, having no rations). Shown read-only in the review; in play, a Not
   * applied yet line and Adjust your sheet.
   */
  byHand?: { kind: "lasting" | "case"; by: number };
  /** P47: a die roll whose cases each change one stat; read instead of a Not applied yet step. */
  dieRoll?: DieCaseRead[];
  /** P43: see `DraftMore`. */
  more?: DraftMore;
  pageIndex: number;
  flags: string[];
  checked: boolean;
}

export type BookFileKind = "pdf" | "epub";

export interface DraftBook {
  title: string;
  author: string;
  source: BookFileKind;
  pages: SourcePage[];
  sections: DraftSection[];
  /** P40: every keyword the book gives ("Gain the keyword X"), as printed. An enter check naming another is unsure. */
  keywords: string[];
}

export interface PlacedFlags {
  number: string[];
  passage: string[];
  choices: string[][];
  pass: string[];
  fail: string[];
  test: string[];
  win: string[];
  lose: string[];
  fight: string[];
  /** P40: under each enter check, in order. */
  enter: string[][];
  other: string[];
}

export interface ConvertCounts {
  sections: number;
  flagged: number;
  choices: number;
  tests: number;
  fights: number;
  missingDestinations: number;
}

/** Flag reasons. placeFlags puts each one under the field it talks about. */
export const FLAG = {
  fightName: "No enemy name found for this fight.",
  fightRounds: "Round count unclear.",
  fightTwice: "More than one fight in this section.",
  noWin: "No section to turn to if you win.",
  secondWin: "More than one section to turn to if you win.",
  winExtra: "The win link has extra steps the draft cannot hold.",
  secondLose: "More than one section to turn to if you lose.",
  loseExtra: "The lose link has extra steps the draft cannot hold.",
  noTest: "Success or fail links, but no test to roll.",
  testTwice: "More than one test in this section.",
  testModifier: "This test has a modifier the draft cannot hold.",
  testSkill: "This test names a skill the system does not include.",
  noPass: "No section to turn to if you succeed.",
  secondPass: "More than one section to turn to if you succeed.",
  passExtra: "The success link has extra steps the draft cannot hold.",
  noFail: "No section to turn to if you fail.",
  secondFail: "More than one section to turn to if you fail.",
  failExtra: "The fail link has extra steps the draft cannot hold.",
  mixedExits: "This section has more than one kind of exit.",
  noExits: "This section has no exits.",
  tickCondition: "A ticked-box link with another condition cannot be wired yet.",
  tickNever: "Nothing in this section ticks the box above.",
  midFight: "A test during the fight cannot be stored yet.",
  edgeUnstored: "Advantage or Disadvantage here depends on something the draft cannot store.",
} as const;

const FLAG_FIELD: Record<string, "fight" | "win" | "lose" | "test" | "pass" | "fail"> = {
  [FLAG.fightName]: "fight",
  [FLAG.fightRounds]: "fight",
  [FLAG.fightTwice]: "fight",
  [FLAG.noWin]: "win",
  [FLAG.secondWin]: "win",
  [FLAG.winExtra]: "win",
  [FLAG.secondLose]: "lose",
  [FLAG.loseExtra]: "lose",
  [FLAG.noTest]: "test",
  [FLAG.testTwice]: "test",
  [FLAG.testModifier]: "test",
  [FLAG.testSkill]: "test",
  [FLAG.noPass]: "pass",
  [FLAG.secondPass]: "pass",
  [FLAG.passExtra]: "pass",
  [FLAG.noFail]: "fail",
  [FLAG.secondFail]: "fail",
  [FLAG.failExtra]: "fail",
  [FLAG.midFight]: "test",
  [FLAG.edgeUnstored]: "fight",
};

export type BuiltBook =
  | { ok: true; book: Book }
  | { ok: false; step: 5 | 6; error: string };

const HEADER = /^(\d{1,4})\s*\.\s*$/;
const COUNT = "(\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)";
const WIN = /if you (?:win(?: the fight)?|survive),?\s*turn to (\d+)/i;
const LOSE = /if you (?:are defeated|lose),?\s*turn to (\d+)/i;
const ROUNDS_AT = new RegExp(`(?:fight (?:for )?)?${COUNT} rounds? at\\s*([−-]?\\d+)`, "i");
const ROUNDS = new RegExp(`fight (?:for )?${COUNT} rounds?\\b`, "i");
/** A stat line such as "Wolf Fight two rounds at -1". The words before "Fight" name the enemy. */
const FIGHT_LINE = new RegExp(`^(.{1,40}?)\\s+fight (?:for )?${COUNT} rounds?\\b`, "i");
const TEST = /\btest (?:your )?([A-Za-z]+)/i;
const SUCCESS = /if you (?:are successful|succeed),?\s*turn to (\d+)/i;
const FAIL = /if you fail,?\s*turn to (\d+)/i;
const TICK = /\bthe box above is ticked\b/i;
/** "If the box above is ticked, turn to N", allowing a clause before "; turn to N". No other condition. */
const TICK_JUMP = /^if the box above is ticked,\s*(?:[^.;]*;\s*)?turn to (\d+)\b[\s.]*$/i;
/** "If not, put a tick there now and read on." */
const TICK_ON_ENTER = /\bput a tick (?:there|in the box above)? ?now and read on\b/i;
/** A choice that ticks the box as it is taken. */
const TICK_ON_CHOICE = /\b(?:put a tick in the box above|tick the box above)\b/i;
/** P37: "If you have the keyword X, turn to N", with nothing else. The keyword is printed with a capital. */
const KEYWORD_LINK = /^[Ii]f you have the keyword ([A-Z][A-Za-z-]{0,40}),?\s*turn to (\d+)(?:\s+now)?[\s.!]*$/;
/** P37: "If you do not have this keyword, turn to N", or "… the keyword X …", with nothing else. */
const NO_KEYWORD_LINK = /^[Ii]f you do not have (?:the keyword ([A-Z][A-Za-z-]{0,40})|this keyword),?\s*turn to (\d+)(?:\s+now)?[\s.!]*$/;
/** P40: a box check that starts "If not", after a keyword check. */
const BOX_IF_NOT = /^if not,?\s*(?:but\s+)?(?:if\s+)?the box above is ticked,\s*turn to (\d+)[\s.]*$/i;
/** P40: a box check combined with having a keyword. */
const BOX_AND_KEYWORD = /^[Ii]f the box above is ticked and you have the keyword ([A-Z][A-Za-z-]{0,40}),?\s*turn to (\d+)[\s.]*$/;
/** P40: the same box check without that keyword. */
const BOX_NO_KEYWORD = /^[Ii]f the box above is ticked,? (?:but|and) you do not have (?:the keyword ([A-Z][A-Za-z-]{0,40})|this keyword|it),?\s*turn to (\d+)[\s.]*$/;
/** P40: the "Otherwise" line after the checks, when it ticks the box before reading on. */
const OTHERWISE_TICK = /^(?:if not|otherwise),?\s*put a tick (?:there|in the box above) ?now and read on[\s.!]*$/i;
/** P40: a name printed beside a section's box, as the first line: "[ ] Net-mender". */
const BOX_CAPTION = /^(?:\[\s?\]|☐|□)\s*([A-Z][A-Za-z'’-]*(?: [A-Za-z'’-]+){0,3})\s*$/;
/** P40: a keyword the book gives. */
const GAIN_KEYWORD = /\b[Gg]ain the keyword ([A-Z][A-Za-z]{0,40}(?:-[A-Za-z]{1,40})?)/g;
/** P37: the line after a keyword skip: "If not, read on.", "Otherwise, read on.", "If you do not have this keyword, read on." */
const READ_ON = /^(?:if not|otherwise|if you do not have (?:this|the) keyword(?: [A-Za-z-]+)?),?\s*read on[\s.!]*$/i;
/**
 * Looser outcome wording. Flavour may sit after a comma before "turn to N", as in
 * "If you win, you climb the stairs; turn to N". Close win synonyms count only once a fight
 * is already in the section.
 */
const OUTCOME_HEAD: { kind: "win" | "lose" | "pass" | "fail"; head: RegExp; needsFight?: boolean }[] = [
  { kind: "win", head: /^if you (?:win|survive)(?: (?:the|this) (?:fight|battle|combat|onslaught))?\b/i },
  { kind: "win", head: /^(?:if by some chance you win\b|if you (?:overcome|defeat) (?:the|this|these|them|it|him|her)\b[^,;]*)/i, needsFight: true },
  { kind: "lose", head: /^if you (?:are defeated|lose)\b/i },
  { kind: "pass", head: /^if you (?:are successful|succeed)\b/i },
  { kind: "fail", head: /^if you fail\b/i },
];
/** What follows an outcome head: optional ", flavour", then "turn to N" and nothing else. */
const OUTCOME_TAIL = /^\s*(?:,\s*(.*?)[\s;,]*(?:\band\s+)?)?\(?turn to (\d+)\)?[\s.]*$/i;
/** Words that mean a real step or a condition, not flavour. */
const MECHANICS =
  /\b(?:ticks?|ticked|keywords?|increase|decrease|reduce|restore|lose|deduct|gain|add|wounds?|note|cross|remove|assault|score|roll|either|if|unless|instead|choose|otherwise|talent|vitality|gold|advantage|disadvantage|items?|or)\b/i;
/** A test's success and fail clauses, in the section text after the test. */
const CLAUSE = /\bif you (?:are successful|succeed|fail)\b/gi;
/** The wording before a shared destination after a test: "If you are still alive, ...". */
const SHARED_LEAD = /^(?:if you (?:are still alive|survive)\b[^,;]*[,;]\s*|either way,\s*|in either case,\s*)/i;
const TRAILING_TURN = /[\s;,]*(?:\band\s+)?\(?turn to \d+\)?[\s.]*$/i;
const TURN = /turn to (\d+)/i;
/** "If you fail and want to …, turn to N": a choice open only after a failed test. */
const FAIL_ONLY = /^if you fail,?\s+(?:and|but)\s+(?:still\s+)?(?:you\s+)?(?:want|wish|would (?:like|rather)|decide|choose)\b/i;
/** "If you fail, you can either … (turn to N) or … (turn to M)": every option in the sentence is fail-only. */
const FAIL_EITHER = /^if you fail,?\s*(?:you (?:can|may|could)\s+)?(?:either|choose)\b/i;
/** A die-roll destination table, as in "If you roll 1-2, turn to N". Not ordinary choices. */
const DIE_ROLL = /^(?:if you roll|on a roll of|a roll of|roll(?:ed)? (?:a |an )?\d)/i;
const TURNS = /turn to (\d+)(?:\s*\))?/gi;
/** P35, after a fight's round count: "with Disadvantage", optionally "unless you can …, or if you have …". */
const FIGHT_EDGE = /^\s*with (advantage|disadvantage)\b(?:\s*,?\s*unless\s+(.+?))?[\s.]*$/i;
/** P35, a sentence of its own: "Unless you can cast a flight spell, you fight with Disadvantage." */
const UNLESS_EDGE = /^unless (.+?),\s*you (?:will )?fight with (advantage|disadvantage)\b[\s.!]*$/i;
/** P35, inside a test result: "you have Advantage", "you fight with Disadvantage". */
const CLAUSE_EDGE = /\b(?:have|fight with)\s+(advantage|disadvantage)\b/i;
/** P35: the section offers the test, as in "You can try to sneak up …, in which case Test Stealth". */
const OPTIONAL_TEST = /\byou (?:can|may|could) try\b/i;
const EDGE_WORD = /\b(?:advantage|disadvantage)\b/i;
/** P38: a test's pass link inside the option that starts it. */
const LAUNCH_PASS = /\bif you (?:are successful|succeed),?\s*turn to (\d+)/i;
/** P38: "…, but if you fail, turn to M" after a launched test's pass link, in the same sentence. */
const BUT_FAIL = /^(?:but\s+)?if you fail,?\s*turn to (\d+)[\s.]*$/i;
/** P38: an exit open only after every test on the section has failed. */
const ALL_FAILED = /^if you (?:don['’]t|do not) succeed (?:on|in|at) any of (?:these|the) tests\b|^if you fail (?:both|all) (?:of )?(?:these |the )?tests\b|^if none of these (?:work|succeed)\b/i;
/** P38: "You can either Test Climbing to go over the willow, or Test Tracking to find a way round." Two tests, one sentence. */
const EITHER_TESTS = /\beither test (?:your )?([A-Za-z]+)\b([^,]*),?\s+or test (?:your )?([A-Za-z]+)\b([^.]*)/i;
/** P38: "If you fail both tests, you must lose one Talent …" with no link of its own. */
const FAIL_BOTH = /^if you fail both tests,?\s*(.*)$/i;
/** P38: "Test A or Test B (your choice)" straight after the first test. */
const OR_TEST = /^\s+or test (?:your )?([A-Za-z]+)\b(\s*\(\s*your choice\s*\))?/i;
/** P38: "(with a +1 bonus if you have the keyword Reed-mark)". */
const BONUS_ONE = /^\s*,?\s*\(?\s*with an? \+(\d) bonus if you have the keyword ([A-Z][A-Za-z-]{0,40})\s*\)?/;
/** P38: "with a +1 bonus for each of the following keywords: Reed-mark, Ferry-pass and Salt-friend". */
const BONUS_EACH =
  /^\s*,?\s*\(?\s*with an? \+(\d) bonus for each of the following keywords:?\s*([A-Z][A-Za-z-]{0,40}(?:\s*,\s*[A-Z][A-Za-z-]{0,40})*(?:\s*,?\s*and\s+[A-Z][A-Za-z-]{0,40})?)\s*\)?/;
/** P39: "If you have the keyword X, … reduce the penalty to -2" or "… the penalty is −2" on a fight. */
const FIGHT_KEYWORD = /\bif you have the keyword ([A-Z][A-Za-z-]{0,40}),?[^.;]*?\b(?:(?:reduce|lower)s? (?:the|this|your) penalty to|the penalty is(?: only)?)\s*([−-]?\d+)/i;
/** P39: an enemy the passage names as it attacks: "The marsh wolf snarls at you". Generic words are not names. */
const ENEMY_SUBJECT =
  /\b[Tt]he ((?:[a-z]+[ -]){0,2}[a-z]+) (?:roars|snarls|growls|hisses|charges|attacks|lunges|leaps|springs|bounds|rushes|snaps|bellows|howls|shrieks|screeches|swoops|strikes)\b/g;
const GENERIC_ENEMY = /^(?:creature|monster|thing|animal|enemy|foe|attacker)$/i;
/** P42: the rule line under a fight: "If you Take a Wound, then … lose one Talent." */
const FIRST_WOUND = new RegExp(String.raw`^if you take a wound,?\s*then\b[^.;]*?\blose ${AMOUNT} talent\b`, "i");
const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

/** Turn extracted pages into a draft. Uncertain structure is flagged, not guessed. */
export function structurePages(
  pages: readonly SourcePage[],
  meta: { title: string; author: string; source: BookFileKind },
  system: SystemDef,
): DraftBook {
  const raws: { number: string; lines: string[]; pageIndex: number; bold: string[] }[] = [];
  let current: { number: string; lines: string[]; pageIndex: number; bold: string[] } | null = null;
  let previous = "";
  // Follow-up 1: bold runs, joined when one ends a line and the next starts the next line (or page).
  let open: string | null = null;
  let endedLine = false;
  const plainPages: SourcePage[] = [];
  pages.forEach((page, pageIndex) => {
    const plain: string[] = [];
    for (const marked of page.text.split(/\n/)) {
      const runs = boldRuns(marked);
      const line = runs.text;
      plain.push(line);
      const header = HEADER.exec(line.trim());
      const wrapped = /\bturn(?: to)?$/i.test(previous);
      if (line.trim()) previous = line.trim();
      if (header?.[1] && !wrapped) {
        if (open !== null) current?.bold.push(open);
        open = null;
        endedLine = false;
        current = { number: header[1], lines: [], pageIndex, bold: [] };
        raws.push(current);
        continue;
      }
      current?.lines.push(line);
      // Blank lines and bare page numbers do not break a run that goes on over the page.
      if (!line.trim() || /^\d+$/.test(line.trim())) continue;
      runs.runs.forEach((run, index) => {
        const joins = index === 0 && run.start && endedLine && open !== null;
        if (open !== null && !joins) current?.bold.push(open);
        open = joins ? `${open} ${run.text}` : run.text;
        if (!(index === runs.runs.length - 1 && run.end)) {
          current?.bold.push(open);
          open = null;
        }
      });
      if (runs.runs.length === 0 && open !== null) {
        current?.bold.push(open);
        open = null;
      }
      endedLine = open !== null;
    }
    plainPages.push({ ref: page.ref, text: plain.join("\n") });
  });
  if (open !== null) (current as { bold: string[] } | null)?.bold.push(open);
  const sections = raws.map((raw) => parseSection(raw, system));
  const keywords: string[] = [];
  for (const raw of raws) {
    for (const match of raw.lines.join(" ").replace(/\s+/g, " ").matchAll(GAIN_KEYWORD)) {
      const word = match[1] ?? "";
      if (word && !keywords.includes(word)) keywords.push(word);
    }
  }
  nameFromLeadIn(sections, raws);
  noteEndings(sections);
  noteNumbering(sections);
  noteMissingDestinations(sections);
  tieGoldGates(sections);
  return {
    title: clean(meta.title, 120) || "Imported book",
    author: clean(meta.author, 120) || "Unknown",
    source: meta.source,
    pages: plainPages,
    sections,
    keywords,
  };
}

/**
 * Follow-up 1: a line's bold runs (marked by the PDF reader) and the line without the marks. `start` and `end`
 * say whether the run touches the line's start or end, so a run can be joined across lines.
 */
export function boldRuns(marked: string): { text: string; runs: { text: string; start: boolean; end: boolean }[] } {
  if (!/[\u0002\u0003]/.test(marked)) return { text: marked, runs: [] };
  const runs: { text: string; start: boolean; end: boolean }[] = [];
  const text = marked.replace(/[\u0002\u0003]/g, "");
  for (const match of marked.matchAll(/\u0002([^\u0003]*)\u0003?/g)) {
    const run = match[1]?.replace(/\s+/g, " ").trim() ?? "";
    if (!run) continue;
    const before = marked.slice(0, match.index).replace(/[\u0002\u0003]/g, "");
    const after = marked.slice((match.index ?? 0) + match[0].length).replace(/[\u0002\u0003]/g, "");
    runs.push({ text: run, start: before.trim() === "", end: after.trim() === "" });
  }
  return { text, runs };
}

export function countDraft(draft: DraftBook): ConvertCounts {
  const ids = new Set(draft.sections.map((section) => section.number));
  let missingDestinations = 0;
  for (const section of draft.sections) {
    for (const destination of destinations(section)) {
      if (!ids.has(destination)) missingDestinations += 1;
    }
  }
  return {
    sections: draft.sections.length,
    flagged: draft.sections.filter((section) => section.flags.length > 0 || enterDoubtCount(section, draft) > 0).length,
    choices: draft.sections.reduce((sum, section) => sum + section.choices.length, 0),
    tests: draft.sections.filter((section) => section.sawTest).length,
    fights: draft.sections.filter((section) => section.sawFight).length,
    missingDestinations,
  };
}

/** Counts only. The lines never include passage text. */
export function formatCounts(counts: ConvertCounts): string {
  return [
    `sections found: ${counts.sections}`,
    `flagged: ${counts.flagged}`,
    `choices: ${counts.choices}`,
    `tests: ${counts.tests}`,
    `fights: ${counts.fights}`,
    `missing destinations: ${counts.missingDestinations}`,
  ].join("\n");
}

/**
 * P39: a section plays manually when it is still flagged and not marked as checked, or when it has no way
 * on and is neither an ending nor back matter ("Not an ending" in the review).
 */
export function isManual(section: DraftSection): boolean {
  if (section.ending && noWayOn(section)) return false;
  if (noWayOn(section)) return true;
  // P48: §24's shape (a Talent test that stays here, then a one-die table) is built, not played by hand.
  if (stayTestDieTable(section)) return false;
  // P49: §225, §342, §572 (Test Climbing or cast Flight) are built, not played by hand.
  if (climbingOrFlight(section)) return false;
  // P50: the fort's assault value fights and the checkers game are built, not played by hand.
  if (assaultFight(section) || checkersGame(section)) return false;
  return section.flags.length > 0 && !section.checked;
}

/** P39: where a destination held only in a field came from, for "Turn to §N." on a Manual section. */
const FIELD_SOURCE = {
  win: "the way on after the fight",
  lose: "the losing section of the fight",
  pass: "the way on after a pass",
  fail: "the way on after a fail",
  choiceFail: "the way on after a failed test",
  tick: "the jump when the box above is ticked",
  keyword: "the jump for a keyword",
} as const;

/**
 * P39: every section a Manual section mentions: each "turn to N" left in the passage, then the choices, in
 * the order of the text, then every destination the draft holds only in a field (win, lose, pass, fail, a
 * choice test's fail, enter jumps), so none is dropped. Each destination is listed once.
 */
export function manualMentions(section: DraftSection): { label: string; to: string; source?: string; keyword?: string }[] {
  const list: { label: string; to: string; source?: string; keyword?: string }[] = [];
  const add = (label: string, to: string, source?: string) => {
    const target = to.trim();
    if (!target || list.some((entry) => entry.to === target)) return;
    const keyword = source ? undefined : /\bkeyword ([A-Z][A-Za-z-]{0,40})\b/.exec(label)?.[1];
    list.push({ label: clip(label.trim() || `Turn to §${target}.`, 160), to: target, ...(source ? { source } : {}), ...(keyword ? { keyword } : {}) });
  };
  for (const paragraph of section.passage.split(/\n\n+/)) {
    for (const unit of paragraph.replace(/\s+/g, " ").split(/(?<=[.!?]['"’”)]*)\s+/)) {
      for (const segment of turnSegments(unit)) add(segment, TURN.exec(segment)?.[1] ?? "");
    }
  }
  for (const choice of section.choices) {
    add(choice.label, choice.to);
    if (choice.test?.failTo) add(`Turn to §${choice.test.failTo}.`, choice.test.failTo, FIELD_SOURCE.choiceFail);
  }
  const fields: [string, string][] = [
    [section.winTo, FIELD_SOURCE.win],
    [section.loseTo, FIELD_SOURCE.lose],
    [section.passTo, FIELD_SOURCE.pass],
    [section.failTo, FIELD_SOURCE.fail],
    ...section.enterChecks.map((check): [string, string] => [check.to, check.when === "keyword" ? FIELD_SOURCE.keyword : FIELD_SOURCE.tick]),
  ];
  for (const [to, source] of fields) if (to.trim()) add(`Turn to §${to.trim()}.`, to, source);
  return list;
}

/** P39: the routing counts and lists convert:check prints. Section numbers only, never text. */
export interface DraftRouting {
  fightWinChoices: string[];
  /** P40: sections wired with two or more enter checks, read in order. */
  enterJumps: string[];
  enemyFromText: string[];
  manual: string[];
  won: string[];
  backMatter: string[];
  blocksImport: string[];
  /** P41: wired gold changes, as "§: amounts", such as "553: pass −15, fail −20". */
  goldChanges: string[];
  /** P41: options that ask for gold, as "175: 200 → §552". */
  goldGates: string[];
  /** P41: Talent lost on arrival, or on a test result that stays here. */
  talentChanges: string[];
  /** P42: Talent lost on arrival. */
  arrivalTalentLosses: string[];
  /** P42: a test result that stays here and changes Talent. */
  stayTalentTests: string[];
  /** P42: a result or an option that moves on and changes Talent, reported on the next section. */
  moveOnTalentResults: string[];
  /** P42: fights whose first Wound also takes Talent. */
  poisonFights: string[];
  /** P42: "restore N Talent [and N Vitality]" on arrival. */
  plainRestores: string[];
  /** P42: "restore N Vitality" on arrival, stopping at the maximum. */
  plainVitalityRestores: string[];
  /** P42: a Talent change Not applied yet, as "235: lasting". */
  notAppliedYet: string[];
  /** P47: die rolls whose cases change a stat, with their cases. */
  dieRolls: string[];
  /** P48: die tables that pick the way on, as "234: 2 dice". */
  dieTables: string[];
  /** P48: keywords gained on arrival or on a choice line, as "369: Autochthon (arrival)". */
  keywordsGained: string[];
  /** P43, one line per printed wording. Section numbers only. */
  armourDamage: string[];
  armourRepaired: string[];
  armourRepairOffers: string[];
  woundsArmourCanIgnore: string[];
  woundsIgnoringArmour: string[];
  armourSkillTests: string[];
  restoresToMax: string[];
  payHere: string[];
  lastingUntil: string[];
  lastingWhileUsing: string[];
  woundTests: string[];
  woundEndsFight: string[];
  edgeTests: string[];
  testTwice: string[];
  /** P50: the assault value set or moved on arrival, as "142: set 0" or "99: − 2". */
  assaultArrivals: string[];
  /** P50: fights with an edge from the assault value, as "71: signed, win + 1". */
  assaultFights: string[];
  /** P50: checkers games, as "480: needs 10, refused at 10". */
  checkers: string[];
}

export function routeDraft(draft: DraftBook, system: SystemDef): DraftRouting {
  const routing: DraftRouting = {
    fightWinChoices: [],
    enterJumps: [],
    enemyFromText: [],
    manual: [],
    won: [],
    backMatter: [],
    blocksImport: [],
    goldChanges: [],
    goldGates: [],
    talentChanges: [],
    arrivalTalentLosses: [],
    stayTalentTests: [],
    moveOnTalentResults: [],
    poisonFights: [],
    plainRestores: [],
    plainVitalityRestores: [],
    notAppliedYet: [],
    dieRolls: [],
    dieTables: [],
    keywordsGained: [],
    armourDamage: [],
    armourRepaired: [],
    armourRepairOffers: [],
    woundsArmourCanIgnore: [],
    woundsIgnoringArmour: [],
    armourSkillTests: [],
    restoresToMax: [],
    payHere: [],
    lastingUntil: [],
    lastingWhileUsing: [],
    woundTests: [],
    woundEndsFight: [],
    edgeTests: [],
    testTwice: [],
    assaultArrivals: [],
    assaultFights: [],
    checkers: [],
  };
  const blocked = new Set(sectionsToCheck(draft, system));
  for (const section of draft.sections) {
    const number = section.number;
    // P43: a test with a skill armour hinders, wired or played by hand.
    const skills = [section.skill, section.orSkill, section.more?.series?.skill ?? "", ...section.choices.map((choice) => choice.test?.skill ?? "")];
    if (skills.some((skill) => ARMOUR_SKILLS.includes(skill.toLowerCase()))) routing.armourSkillTests.push(number);
    if (blocked.has(number)) routing.blocksImport.push(number);
    if (section.ending === "won" && noWayOn(section)) {
      routing.won.push(number);
      readMoreRouting(section, routing);
    }
    else if (section.ending === "back" && noWayOn(section)) routing.backMatter.push(number);
    else if (isManual(section)) routing.manual.push(number);
    else {
      const assault = assaultFight(section)?.section.combat;
      if (assault) {
        const raise = (assault.win?.effects ?? []).flatMap((effect) => (effect.op === "adjustAssault" ? [`, win ${signedAmount(effect.by)}`] : []));
        routing.assaultFights.push(`${number}: ${assault.assaultEdge}${raise.join("")}`);
      }
      const game = checkersGame(section)?.section.checkers;
      if (game) routing.checkers.push(`${number}: needs ${game.stake}, refused at ${game.cap}`);
      if (!section.sawFight && !section.sawTest) {
        const steps = assaultSteps((passageBody(section.passage) ?? []).join(" "));
        if (steps.length > 0) routing.assaultArrivals.push(`${number}: ${steps.map((step) => (step.op === "setAssault" ? `set ${step.value}` : step.op === "adjustAssault" ? signedAmount(step.by) : "")).join(" ")}`);
      }
      if (section.sawFight && !assault && !section.winTo.trim() && section.choices.length > 0) routing.fightWinChoices.push(number);
      if (section.enterChecks.filter((check) => check.to.trim()).length > 1) routing.enterJumps.push(number);
      if (section.enemyFromText) routing.enemyFromText.push(number);
      const gold = goldSummary(section);
      if (gold) routing.goldChanges.push(`${number}: ${gold}`);
      for (const choice of section.choices) if (choice.gold !== undefined) routing.goldGates.push(`${number}: ${choice.gold || "?"} → §${choice.to}`);
      const talent = talentSummary(section);
      if (talent) routing.talentChanges.push(`${number}: ${talent}`);
      const arrival = section.enterSteps.filter((step) => step.kind === "talent").map((step) => stepAmount(step.amount) ?? 0);
      if (arrival.some((by) => by < 0)) routing.arrivalTalentLosses.push(number);
      if (arrival.some((by) => by > 0)) routing.plainRestores.push(number);
      if (section.plainVitality && section.enterSteps.some((step) => step.kind === "vitality" && (stepAmount(step.amount) ?? 0) > 0)) routing.plainVitalityRestores.push(number);
      const talentIn = (effects: readonly Effect[] | undefined) => (effects ?? []).some((effect) => effect.op === "adjustStat" && effect.stat === "talent");
      const results: [string, readonly Effect[]][] = [
        [section.passTo, section.passEffects],
        [section.failTo, section.failEffects],
      ];
      if (results.some(([to, effects]) => !to.trim() && talentIn(effects))) routing.stayTalentTests.push(number);
      if (results.some(([to, effects]) => to.trim() && talentIn(effects)) || section.choices.some((choice) => talentIn(choice.effects))) {
        routing.moveOnTalentResults.push(number);
      }
      if (section.sawFight && section.firstWound !== undefined) routing.poisonFights.push(number);
      if (section.byHand) routing.notAppliedYet.push(`${number}: ${section.byHand.kind}`);
      if (section.dieRoll) routing.dieRolls.push(`${number}: ${section.dieRoll.map((entry) => `${entry.from}–${entry.to} ${entry.stat} ${entry.by > 0 ? "+" : "−"}${Math.abs(entry.by)}`).join(", ")}`);
      const passage = passageBody(section.passage);
      const table = passage ? dieTableRoll(passage.join(" "), section.choices.map((choice, index) => ({ id: `c${index + 1}`, label: choice.label, to: choice.to }))) : null;
      if (table && !section.dieRoll) routing.dieTables.push(`${number}: ${table.dice === 2 ? "2 dice" : "1 die"}`);
      for (const step of section.enterSteps) if (step.kind === "keyword") routing.keywordsGained.push(`${number}: ${step.label} (arrival)`);
      for (const choice of section.choices) {
        const gained = choiceKeyword(choice.label);
        if (gained?.op === "gainKeyword") routing.keywordsGained.push(`${number}: ${gained.label} (choice)`);
      }
      readMoreRouting(section, routing);
    }
  }
  return routing;
}

/** P43: the report lines for the printed wordings P43 wires. Section numbers only. */
function readMoreRouting(section: DraftSection, routing: DraftRouting): void {
  const number = section.number;
  const read = section.more?.read ?? [];
  if (section.enterSteps.some((step) => step.kind === "armour" && step.label.trim())) routing.armourDamage.push(number);
  if (read.includes("repaired")) routing.armourRepaired.push(number);
  if (read.includes("repairOffer")) routing.armourRepairOffers.push(number);
  const wounds: Effect[] = [
    ...section.enterSteps.map(stepEffect).filter((effect): effect is Effect => effect !== null),
    ...section.passEffects,
    ...section.failEffects,
    ...section.choices.flatMap((choice) => choice.effects ?? []),
  ].filter((effect) => effect.op === "wound");
  if (wounds.some((effect) => effect.op === "wound" && !effect.ignoresArmour)) routing.woundsArmourCanIgnore.push(number);
  if (wounds.some((effect) => effect.op === "wound" && effect.ignoresArmour) || section.more?.series?.ignoresArmour) routing.woundsIgnoringArmour.push(number);
  if (read.includes("restoreMax")) routing.restoresToMax.push(number);
  const rests = (section.more?.offers ?? []).filter((offer) => offer.effects.some((effect) => effect.op === "adjustStat"));
  if (rests.length > 0) routing.payHere.push(`${number}: ${rests.length}`);
  if (read.includes("until")) routing.lastingUntil.push(number);
  if (read.includes("whileUsing")) routing.lastingWhileUsing.push(number);
  if (read.includes("woundTest")) routing.woundTests.push(number);
  if (read.includes("woundTurn")) routing.woundEndsFight.push(number);
  if (read.includes("edgeTest")) routing.edgeTests.push(number);
  if (read.includes("twice")) routing.testTwice.push(number);
}

/** P41: a section's wired gold changes, for convert:check. Numbers only. */
function goldSummary(section: DraftSection): string {
  const parts: string[] = [];
  const arrival = section.enterSteps.filter((step) => step.kind === "gold").map((step) => `${step.amount}${step.ifSurvive ? " if alive" : ""}`);
  if (arrival.length > 0) parts.push(arrival.join(" "));
  const result = (label: string, effects: readonly Effect[]) => {
    const amounts = effects.flatMap((effect) => (effect.op === "adjustGold" ? [signedAmount(effect.by)] : []));
    if (amounts.length > 0) parts.push(`${label} ${amounts.join(" ")}`);
  };
  result("pass", section.passEffects);
  result("fail", section.failEffects);
  const items = section.enterSteps.filter((step) => step.kind === "addItem" || step.kind === "removeItem");
  // Follow-up 1: an Advantage item that became a Take row keeps its note in the report.
  const rowAdvantage = (section.more?.items?.takes ?? []).some((take) => take.advantage);
  if (parts.length > 0 && items.length > 0) parts.push(`items ${items.map((step) => (step.kind === "addItem" ? "+" : "−")).join("")}${items.some((step) => step.advantage) ? " (Advantage note)" : ""}`);
  else if (parts.length > 0 && rowAdvantage) parts.push("Take row (Advantage note)");
  return parts.join(", ");
}

/** P41: Talent lost on arrival or on a result that stays here, for convert:check. */
function talentSummary(section: DraftSection): string {
  const parts: string[] = [];
  const arrival = section.enterSteps.filter((step) => step.kind === "talent").map((step) => step.amount);
  if (arrival.length > 0) parts.push(`arrival ${arrival.join(" ")}`);
  const result = (label: string, effects: readonly Effect[], to: string) => {
    if (to.trim()) return;
    const amounts = effects.flatMap((effect) => (effect.op === "adjustStat" && effect.stat === "talent" ? [signedAmount(effect.by)] : []));
    if (amounts.length > 0) parts.push(`${label} ${amounts.join(" ")}`);
  };
  result("pass", section.passEffects, section.passTo);
  result("fail", section.failEffects, section.failTo);
  return parts.join(", ");
}

/**
 * P39: sections that block Add to library: ones that cannot be built as they stand, or that send the
 * player to a section that does not exist or to back matter. Flagged sections no longer block on their own.
 * P40: nor do wired enter checks the app is not sure of, until they are corrected or marked as checked.
 */
export function sectionsToCheck(draft: DraftBook, system: SystemDef): string[] {
  const ids = new Set(draft.sections.map((section) => section.number.trim()));
  const back = new Set(draft.sections.filter((section) => section.ending === "back" && noWayOn(section)).map((section) => section.number.trim()));
  const list: string[] = [];
  for (const section of draft.sections) {
    const built = buildSection(section, system);
    if (!built.ok) {
      list.push(section.number);
      continue;
    }
    // P40: wired enter checks the app is not sure of wait for a look.
    if (!isManual(section) && !section.checked && enterDoubtCount(section, draft) > 0) {
      list.push(section.number);
      continue;
    }
    if (sectionDestinations(built.section).some((to) => !ids.has(to) || back.has(to))) list.push(section.number);
  }
  return list;
}

export function draftToBook(draft: DraftBook, system: SystemDef): BuiltBook {
  const sections: Section[] = [];
  for (const section of draft.sections) {
    const built = buildSection(section, system);
    if (!built.ok) return built;
    sections.push(built.section);
  }
  // P44: a retrieval section that names the heavy find: drops are picked up from the section where that find is.
  for (const section of sections) {
    if (!section.pickUp) continue;
    const passage = section.body.join(" ");
    const named = /\bto pick up the (\w+)/i.exec(passage)?.[1]?.toLowerCase();
    const from = named ? sections.filter((other) => (other.takes ?? []).some((take) => take.item.label.toLowerCase().includes(named))).map((other) => other.id) : [];
    if (from.length > 0) section.pickUp = from;
  }
  // P49: a choice gated by "If you can cast a <spell> spell" (§462) gets a standalone spellOffer and canCast gate.
  for (const section of sections) {
    if (section.manual || section.test || section.combat || !section.choices) continue;
    for (const choice of section.choices) {
      if (choice.when || choice.test) continue;
      const m = /\bIf you can cast a (dispel|fireball|flight|heal|invulnerability|swim) spell\b/i.exec(choice.label);
      if (m?.[1]) {
        const spell = m[1].toLowerCase() as "flight";
        section.spellOffer = spell;
        choice.when = { op: "canCast", spell };
      }
    }
  }
  // P48: a section whose choices are a die table gets the die-table roll.
  for (const section of sections) {
    if (section.dieTableRoll || section.dieRoll || section.manual || !section.choices) continue;
    const table = dieTableRoll(section.body.join(" "), section.choices);
    if (table) {
      section.dieTableRoll = table;
    }
  }
  const ids = new Set(sections.map((section) => section.id));
  if (ids.size !== sections.length) {
    return { ok: false, step: 5, error: "Two sections use the same number." };
  }
  const start = ids.has("1") ? "1" : [...ids].sort((a, b) => Number(a) - Number(b))[0];
  if (!start) return { ok: false, step: 5, error: "Nothing in this file was recognised as a book." };
  const book = {
    id: bookSlug(draft.title),
    title: draft.title,
    author: draft.author,
    rights: "Converted on this device from a file the reader supplied.",
    system: system.id,
    start,
    sections,
  };
  try {
    return { ok: true, book: validateBook(book, system) };
  } catch (error) {
    const message = error instanceof BookValidationError || error instanceof Error ? error.message : "The book is not valid.";
    if (message.startsWith("book.system")) {
      return { ok: false, step: 6, error: `This app does not include the system “${system.id}”.` };
    }
    return { ok: false, step: 5, error: message };
  }
}

/** "Page 4 of this PDF". An EPUB uses the same shape with EPUB. */
export function sourcePageHeading(ref: string, source: BookFileKind): string {
  const number = /^Page (\d+)$/.exec(ref)?.[1] ?? ref;
  return `Page ${number} of this ${source === "epub" ? "EPUB" : "PDF"}`;
}

/** §N plus the opening words. The review list truncates long passages. */
export function listLabel(number: string, passage: string): string {
  const words = passage.replace(/\s+/g, " ").trim();
  const max = 48;
  if (words.length <= max) return words ? `§${number} ${words}` : `§${number}`;
  const cut = words.slice(0, max);
  const last = cut.lastIndexOf(" ");
  const clipped = (last > 16 ? cut.slice(0, last) : cut).trim();
  return `§${number} ${clipped}…`;
}

/** P39: replaces the old flagged notice. Flagged sections no longer block Add to library. */
export function manualNotice(count: number): string {
  return count === 1
    ? "1 section will play manually. Correct it and mark it as checked to keep your wiring instead."
    : `${count} sections will play manually. Correct one and mark it as checked to keep your wiring instead.`;
}

/** P39: a section that cannot be built, or that turns to a section that is not there, still blocks the import. */
export function checkNotice(count: number): string {
  return count === 1
    ? "Add to library stays unavailable while 1 section needs checking."
    : `Add to library stays unavailable while ${count} sections need checking.`;
}

/**
 * P40: why the app is not sure of each enter check, in order, and of their order. Empty lists when it is
 * sure. Read from the draft as it stands, so a corrected field clears its reason.
 */
export function enterDoubts(section: DraftSection, draft: Pick<DraftBook, "keywords" | "sections">): { checks: string[][]; order: string[] } {
  const ids = new Set(draft.sections.map((entry) => entry.number.trim()));
  const checks = section.enterChecks.map((check) => {
    const reasons: string[] = [];
    const keyword = check.keyword.trim();
    if (check.when !== "box" && keyword && !draft.keywords.includes(keyword)) reasons.push(`Keyword '${keyword}' isn't in this book's keyword list.`);
    if (check.when !== "box" && !keyword) reasons.push("No keyword to check.");
    const to = check.to.trim();
    if (!to) reasons.push("No section to turn to.");
    else if (to === section.number.trim()) reasons.push("A check cannot send you back to this section.");
    else if (!ids.has(to)) reasons.push(`§${to} isn't a section in this book.`);
    return reasons;
  });
  const order = section.enterOrderUnsure && section.enterChecks.length > 1 ? ["The book doesn't say which check comes first, so they are read in the printed order."] : [];
  return { checks, order };
}

export function enterDoubtCount(section: DraftSection, draft: Pick<DraftBook, "keywords" | "sections">): number {
  const doubts = enterDoubts(section, draft);
  const steps = stepDoubts(section);
  const count = (lists: string[][]) => lists.reduce((sum, list) => sum + list.length, 0);
  return count(doubts.checks) + doubts.order.length + count(steps.steps) + count(steps.choices);
}

/** P40: under the review tally when every section to check is a wired enter check the app is not sure of. */
export function enterDoubtNotice(count: number, keywordOnly: boolean): string {
  const what = keywordOnly ? "of a keyword" : "how it starts";
  return count === 1
    ? `1 section needs a check because the app isn't sure ${what}. Correct it, or mark it as checked to keep the wiring.`
    : `${count} sections need a check because the app isn't sure ${keywordOnly ? "of a keyword" : "how they start"}. Correct them, or mark them as checked to keep the wiring.`;
}

/** P41: under the review tally when every section to check waits only on a step the app cannot apply. */
export function stepDoubtNotice(count: number): string {
  return count === 1
    ? "1 section needs a check because the app can't apply armour damage yet. Correct it, or mark it as checked to keep the wiring."
    : `${count} sections need a check because the app can't apply armour damage yet. Correct them, or mark them as checked to keep the wiring.`;
}

/** Put each flag under the field it talks about. */
export function placeFlags(section: DraftSection): PlacedFlags {
  const placed: PlacedFlags = {
    number: [],
    passage: [],
    choices: section.choices.map(() => []),
    pass: [],
    fail: [],
    test: [],
    win: [],
    lose: [],
    fight: [],
    enter: section.enterChecks.map(() => []),
    other: [],
  };
  for (const flag of section.flags) {
    const destination = /^Destination §(\d+) does not exist\.$/.exec(flag);
    if (destination?.[1]) {
      let used = false;
      section.choices.forEach((choice, index) => {
        if (choice.to === destination[1] || choice.test?.failTo === destination[1]) {
          placed.choices[index]?.push(flag);
          used = true;
        }
      });
      if (section.passTo === destination[1]) {
        placed.pass.push(flag);
        used = true;
      }
      if (section.failTo === destination[1]) {
        placed.fail.push(flag);
        used = true;
      }
      if (section.winTo === destination[1]) {
        placed.win.push(flag);
        used = true;
      }
      if (section.loseTo === destination[1]) {
        placed.lose.push(flag);
        used = true;
      }
      section.enterChecks.forEach((check, index) => {
        if (check.to === destination[1]) {
          placed.enter[index]?.push(flag);
          used = true;
        }
      });
      if (!used) placed.other.push(flag);
      continue;
    }
    const field = FLAG_FIELD[flag];
    if (field) {
      placed[field].push(flag);
      continue;
    }
    if (flag === "This section has no passage.") {
      placed.passage.push(flag);
      continue;
    }
    if (flag === "Duplicate section number." || flag.startsWith("Numbering ")) {
      placed.number.push(flag);
      continue;
    }
    if (flag === FLAG.tickCondition) {
      const index = section.choices.findIndex((choice) => /ticked/i.test(choice.label));
      if (index >= 0) placed.choices[index]?.push(flag);
      else placed.other.push(flag);
      continue;
    }
    placed.other.push(flag);
  }
  return placed;
}

export function penaltyModifier(value: string): number | undefined {
  const trimmed = value.trim().replaceAll("−", "-");
  if (!/^[+-]?\d+$/.test(trimmed)) return undefined;
  const parsed = Number(trimmed.startsWith("+") || trimmed.startsWith("-") ? trimmed : `-${trimmed.replace(/^-/, "")}`);
  if (!Number.isInteger(parsed) || parsed < -20 || parsed > 20) return undefined;
  return parsed;
}

export function bookSlug(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 41)
    .replace(/-+$/g, "");
  return /^[a-z0-9][a-z0-9-]{0,40}$/.test(slug) ? slug : "imported-book";
}

function parseSection(
  raw: { number: string; lines: string[]; pageIndex: number; bold?: string[] },
  system: SystemDef,
): DraftSection {
  const flags: string[] = [];
  // P40: a name printed beside the box, on a line of its own before the passage.
  const firstLine = raw.lines.findIndex((line) => line.trim() !== "");
  const caption = firstLine >= 0 ? BOX_CAPTION.exec(raw.lines[firstLine]?.trim() ?? "") : null;
  const lines = caption ? raw.lines.filter((_, index) => index !== firstLine) : raw.lines;
  const boxName = caption?.[1] ? clip(caption[1], 80) : `§${raw.number} box`;
  const units = joinKeywordLists(sentences(logicalLines(lines)));
  const segmented = units.map((unit) => turnSegments(unit));
  const winIndex = segmented.findIndex((segments) => segments.some((segment) => WIN.test(segment)));
  const sawFight =
    winIndex >= 0 || units.some((unit) => ROUNDS.test(unit) || ROUNDS_AT.test(unit)) || segmented.some((segments) => segments.some((segment) => LOSE.test(segment)));
  const fightName = sawFight ? monsterName(units, winIndex >= 0 ? winIndex : units.length) : "";
  const lastLinkUnit = segmented.reduce((last, segments, index) => (segments.length > 0 ? index : last), -1);
  let winTo = "";
  let loseTo = "";
  let fightRounds = "";
  let fightPenalty = "";
  let fights = 0;
  let sawTest = false;
  let tests = 0;
  let testLabel = "";
  let skill = "";
  let testModifier = "";
  let testIndex = -1;
  let testRest = "";
  /** The words before "Test X" in the test's sentence, and where the test starts in it. */
  let testLead = "";
  let testAt = 0;
  /** The sentence with the fight's round count, and where the count starts in it. */
  let fightIndex = -1;
  let fightAt = 0;
  let fightEdge: FightEdge | "" = "";
  let fightUnless: string[] = [];
  let edgeTwice = false;
  /** Sentences whose Advantage or Disadvantage was read into the draft. */
  const edgeUnits = new Set<number>();
  /** One box jump or one keyword skip found on its own (P37). */
  let single = null as DraftEnterCheck | null;
  let tickOnEnter = false;
  /** Keywords the section's keyword links name, in order, for "If you do not have this keyword". */
  const keywordsNamed: string[] = [];
  const firstUnit = units.findIndex((unit) => unit.trim() !== "");
  const nextUnit = (index: number) => units.slice(index + 1).find((unit) => unit.trim() !== "") ?? "";
  // P40: two checks at the head of the section, read in order. Any other mix of a keyword skip and a box
  // jump keeps the keyword line as a choice beside the box jump, and is flagged as before.
  const opening = enterOpening(units, segmented);
  for (const check of opening?.checks ?? []) if (check.keyword) keywordsNamed.push(check.keyword);
  const boxJump = units.some((unit) => turnSegments(unit).some((segment) => TICK_JUMP.test(segment)));
  /** "If you survive, you press on." with "Turn to N" in a later sentence. */
  let pendingWin = false;
  /** P39: a win link with a step the draft cannot hold, so its choices are not a plain win-to-choices fight. */
  let winSteps = false;
  const problems = new Set<string>();
  const extra = new Set<"win" | "lose" | "pass" | "fail">();
  let passTo = "";
  let failTo = "";
  let passEffects: Effect[] = [];
  let failEffects: Effect[] = [];
  let winEffects: Effect[] = [];
  const choices: DraftChoice[] = [];
  /** For each choice: the sentence it came from and where that sentence would sit in the passage. */
  const choiceAt: { unit: number; body: number }[] = [];
  const body: string[] = [];
  let orSkill = "";
  let keywordBonuses: DraftKeywordBonus[] = [];
  /**
   * P38: tests started from choices. Every test in the section sits in its own option with its own pass
   * link ("If you want to …, Test X and if you succeed, turn to N"), and there are at least two. One
   * test with a pass link stays a P32 section test with choices beside it.
   */
  const launchCount = sawFight ? 0 : segmented.flat().filter((segment) => launchedTest(segment, system)).length;
  const testTotal = units.reduce((sum, unit) => sum + (findTest(unit, system)?.count ?? 0), 0);
  const launchedMode = launchCount >= 2 && launchCount === testTotal;
  /** P38, §328's shape: "either Test A …, or Test B …", "If you fail both tests, …", then one bare "Turn to N". */
  const eitherPair = !sawFight && !launchedMode && testTotal === 2 ? eitherTests(units, segmented, system) : null;
  /** The sentence of the last launched test, so its "but if you fail, turn to M" pairs with it and no other. */
  let launchUnit = -1;

  units.forEach((unit, index) => {
    if (!unit) {
      body.push("");
      return;
    }
    if (TICK_ON_ENTER.test(unit)) tickOnEnter = true;
    const roundsAt = ROUNDS_AT.exec(unit);
    const rounds = roundsAt ?? ROUNDS.exec(unit);
    if (rounds?.[1]) {
      fights += 1;
      if (fightIndex < 0) {
        fightIndex = index;
        fightAt = rounds.index ?? 0;
      }
      fightRounds = countValue(rounds[1]);
      if (roundsAt?.[2]) fightPenalty = normalizePenalty(roundsAt[2]);
      // P35: "Fight one round with Disadvantage unless you can …, or if you have …".
      const edged = FIGHT_EDGE.exec(unit.slice((rounds.index ?? 0) + rounds[0].length));
      if (edged?.[1]) {
        if (fightEdge) edgeTwice = true;
        fightEdge = edged[1].toLowerCase() as FightEdge;
        fightUnless = edged[2] ? conditionBoxes(edged[2]) : [];
        edgeUnits.add(index);
      }
      // Only a bare "Name Fight N rounds" line leaves the passage. Condition words stay visible.
      const rest = unit.replace(rounds[0], "").replace(fightName, "").replace(/[\s.,;:]+/g, "");
      if (!rest) return;
    }
    if (sawFight && (/^talent\b/i.test(unit) || /^vitality\b/i.test(unit) || unit === fightName)) return;
    const unless = sawFight ? UNLESS_EDGE.exec(unit) : null;
    if (unless?.[1] && unless[2]) {
      // "Unless you can cast a flight spell, you fight with Disadvantage." The words stay in the passage.
      if (fightEdge) edgeTwice = true;
      fightEdge = unless[2].toLowerCase() as FightEdge;
      fightUnless = conditionBoxes(unless[1]);
      edgeUnits.add(index);
    }
    const test = findTest(unit, system);
    if (test && (launchedMode || eitherPair)) {
      // P38: each test belongs to its option, not to the section.
      sawTest = true;
    } else if (test) {
      sawTest = true;
      tests += test.count;
      orSkill = test.orSkill;
      keywordBonuses = test.bonuses;
      // A long sentence would clip the skill's name, so the label then starts at the test.
      testLabel = clip(unit.length > 160 ? unit.slice(test.at) : unit, 160);
      skill = test.skill;
      testModifier = test.modifier;
      testIndex = index;
      testRest = test.rest;
      testLead = withoutSpeech(unit).slice(0, test.at);
      testAt = test.at;
      if (test.unknownSkill) problems.add(FLAG.testSkill);
      if (test.unstorable) problems.add(FLAG.testModifier);
    }
    const segments = segmented[index] ?? [];
    if (test || segments.length === 0) body.push(unit);
    /** Inside "If you fail, you can either … or …", the "or …" options are fail-only too. */
    let failRun = false;
    if (sawFight && !winTo && segments.length === 0 && winLead(unit)) pendingWin = true;
    else if (pendingWin && segments.length === 0 && MECHANICS.test(unit)) pendingWin = false;
    for (const segment of segments) {
      if (opening?.units.has(index)) {
        // P40: wired as the section's enter checks. The words stay in the passage.
        body.push(segment);
        continue;
      }
      if (launchedMode) {
        const launched = launchedTest(segment, system);
        if (launched) {
          if (launched.unknownSkill) problems.add(FLAG.testSkill);
          if (launched.unstorable) problems.add(FLAG.testModifier);
          choices.push(launched.choice);
          choiceAt.push({ unit: index, body: body.length });
          launchUnit = index;
          continue;
        }
        const failLink = BUT_FAIL.exec(segment);
        const last = choices[choices.length - 1];
        if (failLink?.[1] && launchUnit === index && last?.test && !last.test.failTo) {
          // §162 and §331: the fail link belongs to the test in the same sentence, never to another test.
          last.test.failTo = failLink[1];
          continue;
        }
        if (ALL_FAILED.test(segment)) {
          const lead = segment.replace(TRAILING_TURN, "").replace(ALL_FAILED, "");
          const steps = readEffects(lead, raw.number);
          if (MECHANICS.test(steps.rest)) extra.add("fail");
          choices.push({
            label: clip(segment, 160),
            to: TURN.exec(segment)?.[1] ?? "",
            allFailed: true,
            ...(steps.effects.length > 0 ? { effects: steps.effects } : {}),
          });
          choiceAt.push({ unit: index, body: body.length });
          continue;
        }
      }
      if (pendingWin && !winTo && segments.length === 1 && index === lastLinkUnit && bareLink(segment)) {
        winTo = TURN.exec(segment)?.[1] ?? "";
        pendingWin = false;
        continue;
      }
      // A fail-only option after a test. Undone below if the section is not a test with choices.
      const failGate: boolean = sawTest && (FAIL_ONLY.test(segment) || FAIL_EITHER.test(segment) || (failRun && /^or\b/i.test(segment)));
      failRun = failGate && (failRun || FAIL_EITHER.test(segment));
      if (failGate && TURN.test(segment)) {
        choices.push({ label: clip(segment, 160), to: TURN.exec(segment)?.[1] ?? "", failOnly: true });
        choiceAt.push({ unit: index, body: body.length });
        continue;
      }
      const outcome = readOutcome(segment, sawFight, raw.number);
      if (outcome && "to" in outcome) {
        // A second link of the same kind stays a choice, so nothing is lost, and is flagged.
        if (outcome.kind === "win") {
          if (!winTo) {
            winTo = outcome.to;
            winEffects = outcome.effects;
            continue;
          }
          problems.add(FLAG.secondWin);
        } else if (outcome.kind === "lose") {
          if (!loseTo) {
            loseTo = outcome.to;
            continue;
          }
          problems.add(FLAG.secondLose);
        } else if (outcome.kind === "pass") {
          if (!passTo) {
            passTo = outcome.to;
            passEffects = outcome.effects;
            continue;
          }
          problems.add(FLAG.secondPass);
        } else {
          if (!failTo) {
            failTo = outcome.to;
            failEffects = outcome.effects;
            continue;
          }
          problems.add(FLAG.secondFail);
        }
      }
      const to = TURN.exec(segment)?.[1] ?? "";
      const jump = TICK_JUMP.exec(segment);
      if (jump?.[1] && !single && !opening) {
        // Wired as the section's box jump. The words stay in the passage.
        single = { when: "box", keyword: "", to: jump[1] };
        body.push(segment);
        continue;
      }
      const has = KEYWORD_LINK.exec(segment);
      if (has?.[1] && index === firstUnit && segments.length === 1 && !single && !opening && !boxJump && READ_ON.test(nextUnit(index))) {
        // P37: a keyword skip before the section's content, wired as an enter jump. The words stay in the passage.
        single = { when: "keyword", keyword: has[1], to: has[2] ?? "" };
        keywordsNamed.push(has[1]);
        body.push(segment);
        continue;
      }
      if (TICK.test(segment)) problems.add(FLAG.tickCondition);
      if (outcome && !("to" in outcome)) extra.add(outcome.kind);
      if (outcome && !("to" in outcome) && outcome.kind === "win" && outcome.steps) winSteps = true;
      const keyword = keywordGate(segment, keywordsNamed);
      const gained = /^gain the keyword /i.test(segment.trim()) && choiceKeyword(segment) ? [choiceKeyword(segment)!] : [];
      // P41: "if you have 20 gold pieces" keeps the option muted until the pouch holds it; "deduct N gold
      // pieces … and turn to M" also pays as the turn is made.
      const gate = goldGate(segment);
      const amount = gate?.amount;
      choices.push({
        label: clip(segment, 160),
        to,
        ...(TICK_ON_CHOICE.test(segment) ? { tick: true } : {}),
        ...(keyword ? { keyword } : {}),
        ...(gate ? { gold: amount !== null && amount !== undefined && Number.isFinite(amount) ? String(amount) : "" } : {}),
        ...(gate?.charge && amount ? { effects: [{ op: "adjustGold" as const, by: -amount }] } : {}),
        // P48: a choice line that says "Gain the keyword X" grants X as the turn is made.
        ...(gained.length > 0 ? { effects: [...(gate?.charge && amount ? [{ op: "adjustGold" as const, by: -amount }] : []), ...gained] } : {}),
      });
      choiceAt.push({ unit: index, body: body.length });
    }
  });
  if ((passTo || failTo) && !sawTest) sawTest = true;

  // P38, §328's shape: two tests whose pass both lead on, and the one bare link is the way on after both fail.
  if (eitherPair) {
    const link = choices[0];
    if (link) {
      choices.length = 0;
      choiceAt.length = 0;
      for (const entry of eitherPair.tests) choices.push({ label: entry.label, to: link.to, test: entry.test });
      choices.push({
        label: clip(eitherPair.failLabel, 160),
        to: link.to,
        allFailed: true,
        ...(eitherPair.effects.length > 0 ? { effects: eitherPair.effects } : {}),
      });
      if (eitherPair.extra) extra.add("fail");
    }
  }
  const launchedSection = launchedMode || Boolean(eitherPair);

  // A test whose results are told in the section, then one destination for everyone.
  const shared =
    !launchedSection && !sawFight && tests === 1 && !passTo && !failTo && extra.size === 0 && choices.length === 1
      ? sharedOutcome(units, segmented, testIndex, testRest, choiceAt[0]?.unit ?? -1, raw.number)
      : null;
  // P41: an offered test ("If you want to try for a better price, Test X") with one way on after
  // it stays a test with that choice beside it, so the player may take the way on without rolling. Steps
  // both results share ("Either way, gain the keyword X") go on the choice.
  const offered = Boolean(shared) && /\b(?:if you (?:want|wish|would like) to try\b|you (?:can|may|could) try\b)/i.test(testLead);
  const wayOn = choices[0];
  if (shared && offered && wayOn) {
    if (shared.both.length > 0) {
      // P48: a keyword the choice line already grants is not added twice.
      const has = (e: Effect) => (wayOn.effects ?? []).some((x) => x.op === "gainKeyword" && e.op === "gainKeyword" && x.id === e.id);
      wayOn.effects = [...(wayOn.effects ?? []), ...shared.both.filter((e) => !has(e))];
    }
  } else if (shared) {
    passTo = shared.to;
    failTo = shared.to;
    passEffects = shared.pass;
    failEffects = shared.fail;
    if (shared.keep) body.splice(choiceAt[0]?.body ?? body.length, 0, shared.keep);
    choices.length = 0;
  }

  // P32: one test with plain choices beside it. Results with no destination stay here.
  const withChoices =
    !launchedSection && (!shared || offered) && !sawFight && tests === 1 && choices.length > 0 && extra.size === 0 &&
    !problems.has(FLAG.secondPass) && !problems.has(FLAG.secondFail) &&
    !choices.some((choice) => DIE_ROLL.test(choice.label)) &&
    // "Either Test Climbing or cast a spell" is an either/or test, which the format cannot hold.
    !/\beither\b/i.test(units[testIndex] ?? "")
      ? stayResults(units, testIndex, testRest, choiceAt, raw.number, {
          pass: !passTo,
          fail: !failTo && !choices.some((choice) => choice.failOnly),
        })
      : null;
  if (withChoices) {
    if (!passTo) passEffects = withChoices.pass;
    if (!failTo) failEffects = withChoices.fail;
  } else if (!launchedSection) {
    // Not a test with choices: a fail-only option is an extra step on the fail link, as before.
    for (const choice of choices) {
      if (!choice.failOnly) continue;
      delete choice.failOnly;
      extra.add("fail");
    }
  }
  const anyFailOnly = choices.some((choice) => choice.failOnly);

  // P35: one test before one fight. A result that turns away skips the fight; any other result opens it.
  let preFight: PreFight | null = null;
  let midFight = false;
  let testOptional = false;
  let passEdge: FightEdge | "" = "";
  let failEdge: FightEdge | "" = "";
  if (sawFight && fights === 1 && tests === 1 && testIndex >= 0 && fightIndex >= 0 && !shared && !withChoices) {
    // "While you are fighting, … Test Occult": a test after the fight has started is later work.
    if (testIndex > fightIndex || (testIndex === fightIndex && testAt > fightAt)) midFight = true;
    else if (!/\b(?:if|either)\b/i.test(testLead) && !problems.has(FLAG.secondPass) && !problems.has(FLAG.secondFail)) {
      preFight = preFightResults(units, testIndex, testRest, raw.number);
    }
  }
  if (preFight) {
    let honest = !preFight.pass.fights;
    if (honest && preFight.fail.fights && !passTo) {
      // "If you succeed, you escape. If you fail, Fight one round. If you are still alive, turn to N":
      // the closing line follows both results, so a pass turns there and so does a won fight.
      const link = choices.length === 1 ? choices[0] : undefined;
      const to = link ? sharedLink(link.label) : "";
      if (to && (!winTo || winTo === to)) {
        passTo = to;
        winTo = to;
        choices.length = 0;
      } else honest = false;
    }
    if (honest && choices.length > 0) honest = false;
    if (!honest) preFight = null;
  }
  if (preFight) {
    testOptional = OPTIONAL_TEST.test(testLead);
    if (!passTo) {
      passEffects = preFight.pass.effects;
      passEdge = preFight.pass.edge;
    }
    if (!failTo) {
      failEffects = preFight.fail.effects;
      failEdge = preFight.fail.edge;
    }
    if (preFight.pass.extra) extra.add("pass");
    if (preFight.fail.extra) extra.add("fail");
    for (const unit of preFight.units) edgeUnits.add(unit);
  }
  if (midFight) edgeUnits.add(testIndex);

  /** P39: a fight with no win link and at least one choice: a win opens the choices. */
  const winChoices = sawFight && fights === 1 && tests === 0 && !sawTest && !winTo && choices.length > 0 && !launchedSection && !winSteps;
  if (sawFight) {
    if (!fightName) flags.push(FLAG.fightName);
    if (!validRounds(fightRounds)) flags.push(FLAG.fightRounds);
    if (fights > 1) flags.push(FLAG.fightTwice);
    if (extra.has("win")) flags.push(FLAG.winExtra);
    else if (!winTo) flags.push(FLAG.noWin);
    if (problems.has(FLAG.secondWin)) flags.push(FLAG.secondWin);
    // No lose link means losing ends the adventure, so that is not a flag.
    if (extra.has("lose")) flags.push(FLAG.loseExtra);
    if (problems.has(FLAG.secondLose)) flags.push(FLAG.secondLose);
    // Advantage or Disadvantage the draft did not read, such as one that depends on an assault value.
    if (edgeTwice || units.some((unit, index) => EDGE_WORD.test(unit) && !edgeUnits.has(index))) flags.push(FLAG.edgeUnstored);
  }
  if (midFight) flags.push(FLAG.midFight);
  if (launchedSection) {
    // P38: each option's test has its pass link. A fail that stays here needs another way on.
    for (const flag of [FLAG.testModifier, FLAG.testSkill]) if (problems.has(flag)) flags.push(flag);
    if (extra.has("fail")) flags.push(FLAG.failExtra);
    const stays = choices.filter((choice) => choice.test && !choice.test.failTo);
    const onward = (choice: DraftChoice) => !choice.test || Boolean(choice.test.failTo);
    if (stays.some((choice) => !choices.some((other) => other !== choice && onward(other)))) flags.push(FLAG.noFail);
  } else if (sawTest && !midFight) {
    if (tests === 0) flags.push(FLAG.noTest);
    if (tests > 1) flags.push(FLAG.testTwice);
    for (const flag of [FLAG.testModifier, FLAG.testSkill]) if (problems.has(flag)) flags.push(flag);
    if (extra.has("pass") || withChoices?.passExtra) flags.push(FLAG.passExtra);
    else if (!passTo && !preFight && !(withChoices && (withChoices.told || anyFailOnly) && choices.some((choice) => !choice.failOnly))) {
      // A pass that stays here is honest only when the section says what a result does, and a choice is open after it.
      flags.push(FLAG.noPass);
    }
    if (problems.has(FLAG.secondPass)) flags.push(FLAG.secondPass);
    if (extra.has("fail") || withChoices?.failExtra) flags.push(FLAG.failExtra);
    else if (!failTo && !withChoices && !preFight) flags.push(FLAG.noFail);
    if (problems.has(FLAG.secondFail)) flags.push(FLAG.secondFail);
  }
  const modes = withChoices || preFight || launchedSection || winChoices ? 1 : [sawFight, sawTest, choices.length > 0].filter(Boolean).length;
  if (modes > 1) flags.push(FLAG.mixedExits);
  if (!sawFight && !sawTest && choices.length === 0) flags.push(FLAG.noExits);
  if (problems.has(FLAG.tickCondition)) flags.push(FLAG.tickCondition);
  const enterChecks = opening?.checks ?? (single ? [single] : []);
  const enterTick = opening ? opening.tick : single?.when === "box" && tickOnEnter;
  const ticksBox = [...passEffects, ...failEffects, ...winEffects].some((effect) => effect.op === "tick");
  if (enterChecks.some((check) => check.when !== "keyword") && !enterTick && !ticksBox && !choices.some((choice) => choice.tick)) flags.push(FLAG.tickNever);
  const passage = passageText(body);
  if (!passage) flags.push("This section has no passage.");
  // P41: steps on arrival, read from the sentences that are not a test, a result, a choice or a check.
  // A fight's lines and anything after them belong to the fight.
  const skip = new Set<number>();
  units.forEach((unit, index) => {
    const segments = segmented[index] ?? [];
    if (index === testIndex || segments.length > 0 || opening?.units.has(index) || edgeUnits.has(index) || preFight?.units.includes(index)) skip.add(index);
    else if (/\bif you (?:are successful|succeed|fail)\b/i.test(unit)) skip.add(index);
    else if (sawFight && fightIndex >= 0 && index >= fightIndex) skip.add(index);
  });
  const read = arrivalSteps(units, skip);
  const enterSteps: DraftStep[] = read.map((step) => ({
    kind: step.kind,
    amount: step.kind === "talent" || step.kind === "vitality" || step.kind === "gold" ? signedAmount(step.by) : "",
    label: step.label,
    ...(step.ifSurvive ? { ifSurvive: true } : {}),
    ...(step.advantage ? { advantage: true } : {}),
    ...(step.unsure ? { unsure: step.unsure } : {}),
    ...(step.wound ? { wound: true } : {}),
    ...(step.ignoresArmour ? { ignoresArmour: true } : {}),
  }));
  // P42: a Talent loss Not applied yet, and the line under a single fight that its first Wound takes Talent.
  // P47: a die roll whose cases change a stat is played on its card, so it is not Not applied yet.
  const dieRoll = dieRollCases(units, skip);
  const byHand = dieRoll ? null : byHandStep(units, skip);
  const poison = sawFight && fights === 1 && fightIndex >= 0 ? units.slice(fightIndex).map((unit) => FIRST_WOUND.exec(unit.trim())).find(Boolean) : null;
  const firstWound = poison?.[1] ? -amountValue(poison[1]) : 0;
  if (winChoices) {
    // P39: a won fight opens the section's choices; each choice keeps its own sentence.
    for (const flag of [FLAG.noWin, FLAG.winExtra, FLAG.mixedExits]) {
      const at = flags.indexOf(flag);
      if (at >= 0) flags.splice(at, 1);
    }
  }
  const named = fightName || (sawFight ? enemyInPassage(units) : "");
  if (sawFight && !fightName && named) {
    const at = flags.indexOf(FLAG.fightName);
    if (at >= 0) flags.splice(at, 1);
  }

  const draft: DraftSection = {
    number: raw.number,
    title: "",
    passage,
    choices,
    testLabel,
    skill,
    orSkill,
    keywordBonuses,
    testModifier: sawTest ? testModifier : "",
    passTo,
    failTo,
    passEffects,
    failEffects,
    passEdge,
    failEdge,
    testOptional: Boolean(preFight) && testOptional,
    fightName: enemyCase(named),
    fightRounds: validRounds(fightRounds) ? fightRounds : "",
    fightPenalty,
    winTo,
    winEffects,
    loseTo,
    fightEdge,
    fightUnless: fightEdge ? fightUnless : [],
    enterChecks,
    enterTick,
    enterSteps,
    boxName,
    enterOrderUnsure: opening?.unsure ?? false,
    sawTest,
    sawFight,
    fightBonuses: sawFight ? fightKeywordBonuses(units, fightPenalty) : [],
    enemyFromText: sawFight && !fightName && Boolean(named),
    ending: "",
    ...(read.some((step) => step.plainVitality) ? { plainVitality: true as const } : {}),
    ...(Number.isFinite(firstWound) && firstWound < 0 ? { firstWound } : {}),
    ...(byHand && Number.isFinite(byHand.by) ? { byHand } : {}),
    ...(dieRoll ? { dieRoll } : {}),
    pageIndex: raw.pageIndex,
    flags,
    checked: false,
  };
  readMore(draft, units, skip, sawFight && fights === 1 ? fightIndex : -1, system);
  readItemShapes(draft, raw.bold ?? []);
  return draft;
}

/** P44: one convert:check line per item feature, section numbers only. Unsure readings are their own line. */
export function itemLines(draft: DraftBook): [string, string[]][] {
  const lines: Record<string, string[]> = {};
  const order = [
    "shops (Buy rows)",
    "treasure sold",
    "optional finds (Take rows)",
    "items given, required Take",
    "items given by hand, dragged with a rope (listed apart)",
    "items given, unsure (you find, no take)",
    "items lost on arrival",
    "item routes, wired",
    "rations eaten",
    "meal or lose Talent",
    "weapon lost",
    "forced unarmed fight",
    "test modifier per heavy item with margin loss",
    "bow or spell before a fight",
    "rope exception",
    "pick up again",
    "spell items not read (listed, not wired)",
  ];
  for (const label of order) lines[label] = [];
  const add = (label: string, number: string) => lines[label]?.push(number);
  for (const section of draft.sections) {
    const items = section.more?.items;
    const number = section.number;
    // Items the P41 reader already gives beside a gold step count as given too.
    // An item added beside a gold step counts as given; a spell or scroll added that way is not an item row.
    const added = section.enterSteps.some((step) => step.kind === "addItem" && !/\b(?:spell|scroll)\b/i.test(step.label));
    if (!items) {
      if (added) add("items given, required Take", number);
      continue;
    }
    if (items.buys.length > 0) add("shops (Buy rows)", number);
    if (items.sells) add("treasure sold", number);
    if (items.takes.some((take) => !take.required)) add("optional finds (Take rows)", number);
    const required = items.takes.filter((take) => take.required);
    // §107's shape: a heavy gift dragged with a rope and handed on is wired by hand, and listed apart.
    if (required.length > 0 && required.every((take) => take.item.drag)) add("items given by hand, dragged with a rope (listed apart)", number);
    else if (required.length > 0 || added) add("items given, required Take", number);
    if (items.probable) add("items given, unsure (you find, no take)", number);
    if (items.losses.length > 0 || items.loseEither || section.enterSteps.some((step) => step.kind === "removeItem")) add("items lost on arrival", number);
    if (items.routes.length > 0 || items.obstacle) add("item routes, wired", number);
    if (items.eat) add("rations eaten", number);
    if (items.meal) add("meal or lose Talent", number);
    if (items.weaponLost) add("weapon lost", number);
    if (items.unarmed) add("forced unarmed fight", number);
    if (items.perHeavy) add("test modifier per heavy item with margin loss", number);
    if (items.obstacle) add("bow or spell before a fight", number);
    if (items.rope) add("rope exception", number);
    if (items.pickUp) add("pick up again", number);
    if (items.spells) add("spell items not read (listed, not wired)", number);
  }
  return order.map((label) => [label, lines[label] ?? []]);
}

/**
 * P44: items, by sentence shape (see read-items.ts). A test with a modifier per heavy item (§489's shape), a
 * bow-or-spell obstacle before a fight (§563's) and a meal on arrival (§490's) are wired, so their flags and
 * the Talent step Not applied yet go.
 */
function readItemShapes(section: DraftSection, bold: readonly string[] = []): void {
  const items = readItems(section.passage, section.choices, bold);

  const any =
    items.buys.length || items.sells || items.takes.length || items.losses.length || items.loseEither || items.routes.length || items.eat || items.meal || items.weaponLost || items.unarmed || items.perHeavy || items.obstacle || items.pickUp || items.spells;
  if (!any) return;
  // Losses the P41 reader already wires beside a gold step stay as they are; gifts it wires become Take rows.
  if (section.enterSteps.some((step) => step.kind === "removeItem")) items.losses = [];
  if (items.takes.length > 0) section.enterSteps = section.enterSteps.filter((step) => step.kind !== "addItem" || !items.takes.some((take) => take.item.id === itemId(step.label.trim())));
  // Eat here restores the Vitality, so a restore read from the same sentence is not taken on arrival too.
  if (items.eat) {
    section.enterSteps = section.enterSteps.filter((step) => !(step.kind === "vitality" && (stepAmount(step.amount) ?? 0) > 0));
    delete section.plainVitality;
  }
  section.more = { ...(section.more ?? {}), items };
  if (items.perHeavy) dropFlags(section, FLAG.testModifier, FLAG.failExtra);
  if (items.obstacle && section.sawFight) {
    dropFlags(section, FLAG.noWin, FLAG.noPass, FLAG.noFail, FLAG.mixedExits);
    section.testLabel = "";
    section.passTo = "";
    section.failTo = "";
    section.passEffects = [];
    section.failEffects = [];
  }
  if (items.meal && section.byHand?.kind === "case") delete section.byHand;
}

function dropFlags(section: DraftSection, ...drop: string[]): void {
  section.flags = section.flags.filter((flag) => !drop.includes(flag));
}

/**
 * P43: the printed wordings P43 wires, read after the P32–P42 shapes: armour repairs and restores to the
 * maximum on arrival, Pay here offers, a lasting Talent loss, a test after each Wound (§229's shape), a
 * Wound that ends the fight (§322), a test before the fight whose fail sets its edge with a spell box (§354),
 * a test taken twice (§388) and a test whose fail starts a lasting loss (§28). Anything else is left as it was.
 */
function readMore(section: DraftSection, units: readonly string[], skip: ReadonlySet<number>, fightIndex: number, system: SystemDef): void {
  const more: DraftMore = {};
  const read: string[] = [];
  const known = (id: string) => id === "talent" || system.skills.some((skill) => skill.id === id);
  const enter = arrivalExtras(units, skip);
  if (enter.some((effect) => effect.op === "restoreMax")) read.push("restoreMax");
  if (enter.some((effect) => effect.op === "armourRepair")) read.push("repaired");
  const charged = section.enterSteps.some((step) => step.kind === "gold" && (stepAmount(step.amount) ?? 0) < 0);
  const offers = offersIn(units, charged);
  if (offers.length > 0) {
    more.offers = offers;
    if (offers.some((offer) => offer.effects.some((effect) => effect.op === "armourRepair"))) read.push("repairOffer");
    if (offers.some((offer) => offer.effects.some((effect) => effect.op === "adjustStat"))) read.push("paidRest");
  }
  // A lasting loss P42 left Not applied yet, when its end is one choice or one item.
  if (section.byHand?.kind === "lasting") {
    const lasting = lastingStep(section.number, section.byHand.by, units, skip, section.choices);
    if (lasting) {
      enter.push(lasting);
      read.push(lasting.endsAt === "manual" ? "whileUsing" : "until");
      delete section.byHand;
    }
  }
  if (enter.length > 0) more.enter = enter;
  // §28's shape: one test, nothing on a pass, a lasting loss on a fail, with the choices beside it.
  if (section.sawTest && !section.sawFight && !section.passTo && !section.failTo && section.choices.length > 0) {
    const unit = units.find((entry) => /\bunless you\b/i.test(entry)) ?? "";
    const shape = unlessTestLasting(section.number, unit, section.choices);
    if (shape && known(shape.skill)) {
      section.skill = shape.skill === "talent" ? "" : shape.skill;
      section.testLabel = shape.skill === "talent" ? "Test your Talent" : `Test ${shape.skill.charAt(0).toUpperCase()}${shape.skill.slice(1)}`;
      section.passEffects = [];
      section.failEffects = [shape.fail];
      if (shape.cast) more.castInstead = shape.cast;
      read.push("until");
      dropFlags(section, FLAG.noPass, FLAG.noFail, FLAG.mixedExits);
    }
  }
  if (section.sawFight && fightIndex >= 0) {
    const fightUnits = units.slice(fightIndex);
    // §229's shape: a test after each Wound.
    const hook = fightUnits.map((unit) => woundTest(unit)).find(Boolean);
    if (hook && known(hook.skill) && section.choices.length === 0 && section.winTo) {
      more.onWound = hook.hook;
      section.sawTest = false;
      section.testLabel = "";
      section.skill = "";
      section.testModifier = "";
      section.passEffects = [];
      section.failEffects = [];
      read.push("woundTest");
      dropFlags(section, FLAG.midFight, FLAG.mixedExits);
    }
    // §322's shape: "If you Take a Wound …, turn to N" beside the win link.
    const turn = section.choices.findIndex((choice) => WOUND_TURN.test(choice.label.trim()));
    if (turn >= 0 && section.choices.length === 1 && section.winTo && !section.sawTest) {
      const to = WOUND_TURN.exec(section.choices[turn]?.label.trim() ?? "")?.[1] ?? "";
      more.onWound = { turnTo: to };
      section.choices.unshift({ label: `If you win, turn to ${section.winTo}.`, to: section.winTo });
      section.winTo = "";
      read.push("woundTurn");
      dropFlags(section, FLAG.mixedExits, FLAG.noWin);
    }
    // §354's shape: the fight's edge unless a spell or a test, read as a test before the fight.
    const edged = fightUnits.map((unit) => edgeUnlessTest(unit)).find(Boolean);
    if (edged && known(edged.skill) && section.flags.includes(FLAG.midFight) && section.winTo && section.choices.length === 0) {
      section.skill = edged.skill === "talent" ? "" : edged.skill;
      section.testLabel = edged.skill === "talent" ? "Test your Talent" : `Test ${edged.skill.charAt(0).toUpperCase()}${edged.skill.slice(1)}`;
      section.passEffects = [];
      section.failEffects = [];
      section.passEdge = "";
      section.failEdge = edged.edge;
      more.castInstead = edged.cast;
      read.push("edgeTest");
      dropFlags(section, FLAG.midFight, FLAG.mixedExits);
    }
  }
  // §388's shape: a test taken twice, Wounds by how many failed.
  if (section.sawTest && !section.sawFight && !section.passTo && !section.failTo) {
    const series = seriesTest(units);
    if (series && (!series.series.skill || known(series.series.skill)) && section.choices.length === 1) {
      more.series = series.series;
      section.sawTest = false;
      section.testLabel = "";
      section.skill = "";
      section.testModifier = "";
      section.passEffects = [];
      section.failEffects = [];
      read.push("twice");
      dropFlags(section, FLAG.testTwice, FLAG.noPass, FLAG.noFail, FLAG.mixedExits, FLAG.noTest);
    }
  }
  if (read.length > 0) more.read = read;
  if (Object.keys(more).length > 0) section.more = more;
}

/**
 * P40: two checks as the section's first two sentences, then an "Otherwise" line that reads on (or ticks
 * the box and reads on). A keyword check then a box check that starts "If not", or §46's shape: the box
 * with the keyword, then the box without it. Null for any other opening.
 */
function enterOpening(
  units: readonly string[],
  segmented: readonly string[][],
): { checks: DraftEnterCheck[]; units: Set<number>; tick: boolean; unsure: boolean } | null {
  const filled = units.flatMap((unit, index) => (unit.trim() ? [index] : []));
  const [a, b, c] = filled;
  if (a === undefined || b === undefined || c === undefined) return null;
  const one = segmented[a];
  const two = segmented[b];
  if (one?.length !== 1 || two?.length !== 1 || !one[0] || !two[0]) return null;
  if ((segmented[c]?.length ?? 0) > 0) return null;
  const after = units[c] ?? "";
  const tick = OTHERWISE_TICK.test(after);
  if (!tick && !READ_ON.test(after)) return null;
  const has = KEYWORD_LINK.exec(one[0]);
  const boxNot = BOX_IF_NOT.exec(two[0]);
  const boxPlain = TICK_JUMP.exec(two[0]);
  const box = boxNot ?? boxPlain;
  if (has?.[1] && has[2] && box?.[1]) {
    return {
      checks: [
        { when: "keyword", keyword: has[1], to: has[2] },
        { when: "box", keyword: "", to: box[1] },
      ],
      units: new Set([a, b]),
      tick,
      // Without "If not", a reader with the keyword and the ticked box is not told which comes first.
      unsure: !boxNot,
    };
  }
  const both = BOX_AND_KEYWORD.exec(one[0]);
  const without = BOX_NO_KEYWORD.exec(two[0]);
  if (both?.[1] && both[2] && without?.[2] && (!without[1] || without[1] === both[1])) {
    return {
      checks: [
        { when: "boxKeyword", keyword: both[1], to: both[2] },
        { when: "boxNoKeyword", keyword: both[1], to: without[2] },
      ],
      units: new Set([a, b]),
      tick,
      unsure: false,
    };
  }
  return null;
}

/** P39: "If you have the keyword X, … the penalty is −2" lowers the fight's penalty with that keyword. */
function fightKeywordBonuses(units: readonly string[], penalty: string): DraftKeywordBonus[] {
  const base = penaltyModifier(penalty);
  if (base === undefined || base >= 0) return [];
  const list: DraftKeywordBonus[] = [];
  for (const unit of units) {
    const found = FIGHT_KEYWORD.exec(unit);
    if (!found?.[1] || !found[2]) continue;
    const lowered = penaltyModifier(found[2]);
    if (lowered === undefined || lowered <= base || lowered > 0) continue;
    if (!list.some((entry) => entry.label === found[1])) list.push({ label: found[1], amount: lowered - base });
  }
  return list;
}

/** P39: the enemy a passage names as it attacks, such as "Marsh wolf". Empty when it names none. */
/**
 * P39: an enemy name the source sets in capitals reads in sentence case ("MARSH CAT" → "Marsh cat").
 * A name that already has lower-case letters is kept as it is.
 */
export function enemyCase(name: string): string {
  if (!/[A-Z]/.test(name) || /[a-z]/.test(name)) return name;
  const lower = name.toLowerCase();
  return lower.replace(/[a-z]/, (letter) => letter.toUpperCase());
}

function enemyInPassage(units: readonly string[]): string {
  for (const unit of units) {
    for (const match of unit.matchAll(ENEMY_SUBJECT)) {
      const name = match[1] ?? "";
      if (!name || GENERIC_ENEMY.test(name) || /\b(?:you|your)\b/i.test(name)) continue;
      return clip(name.charAt(0).toUpperCase() + name.slice(1), 80);
    }
  }
  return "";
}

/**
 * P38: one option that starts its own test: "If you want to …, Test X [or Test Y] [(bonus)] and if
 * you succeed, turn to N". The words before the test are the option's label; the pass link is `to`.
 * Returns null for any other segment, or when the segment names more than one test.
 */
function launchedTest(
  segment: string,
  system: SystemDef,
): { choice: DraftChoice; unknownSkill: boolean; unstorable: boolean } | null {
  const found = findTest(segment, system);
  if (!found || found.count !== 1) return null;
  const pass = LAUNCH_PASS.exec(segment.slice(found.end));
  if (!pass?.[1]) return null;
  // Only "and", a comma or a semicolon may sit between the test and its pass link.
  const between = segment.slice(found.end, found.end + (pass.index ?? 0));
  if (!/^[\s,;]*(?:and\s*)?$/i.test(between)) return null;
  const lead = segment.slice(0, found.at).replace(/[\s,;:]+$/, "").trim();
  const words = segment.slice(found.at, found.end).replace(/[\s,;]+$/, "").trim();
  return {
    choice: {
      label: clip(lead || words, 160),
      to: pass[1],
      test: {
        label: clip(words, 160),
        skill: found.skill,
        orSkill: found.orSkill,
        modifier: found.modifier,
        keywordBonuses: found.bonuses,
        failTo: "",
      },
    },
    unknownSkill: found.unknownSkill,
    unstorable: found.unstorable,
  };
}

/**
 * P38, §328's shape: "You can either Test A to …, or Test B to …", then "If you fail both tests, …"
 * with steps the draft can store, then a single bare "Turn to N". Both tests pass on to N; the way on
 * after both fail is N with the steps. Returns null for anything else.
 */
function eitherTests(
  units: readonly string[],
  segmented: readonly string[][],
  system: SystemDef,
): { tests: { label: string; test: DraftChoiceTest }[]; failLabel: string; effects: Effect[]; extra: boolean } | null {
  const links = segmented.flat();
  if (links.length !== 1 || !links[0] || !bareLink(links[0])) return null;
  const at = units.findIndex((unit) => EITHER_TESTS.test(unit) && (findTest(unit, system)?.count ?? 0) === 2);
  if (at < 0 || (segmented[at] ?? []).length > 0) return null;
  const match = EITHER_TESTS.exec(units[at] ?? "");
  const failAt = units.findIndex((unit, index) => index > at && FAIL_BOTH.test(unit));
  const failUnit = units[failAt] ?? "";
  if (!match || failAt < 0 || (segmented[failAt] ?? []).length > 0) return null;
  const tests: { label: string; test: DraftChoiceTest }[] = [];
  for (const [word, purpose] of [
    [match[1], match[2]],
    [match[3], match[4]],
  ] as const) {
    const name = (word ?? "").toLowerCase();
    const known = system.skills.find((entry) => entry.label.toLowerCase() === name);
    if (!known && name !== "talent") return null;
    const label = `Test ${known?.label ?? "your Talent"}`;
    tests.push({
      label: clip(`${label}${(purpose ?? "").replace(/[\s,;]+$/, "")}`, 160),
      test: { label, skill: known?.id ?? "", orSkill: "", modifier: "", keywordBonuses: [], failTo: "" },
    });
  }
  const steps = readEffects(FAIL_BOTH.exec(failUnit)?.[1] ?? "", "");
  return { tests, failLabel: failUnit, effects: steps.effects, extra: MECHANICS.test(steps.rest) };
}

/**
 * A win, lose, success or fail link. Returns its destination when the words between the
 * condition and "turn to N" are only flavour. A test link may also carry steps the draft can
 * store, such as "put a tick in the box above". Anything else is returned without a
 * destination, so the caller keeps it as a choice and flags the extra steps.
 */
function readOutcome(
  segment: string,
  sawFight: boolean,
  number: string,
): { kind: "win" | "lose" | "pass" | "fail"; to: string; effects: Effect[] } | { kind: "win" | "lose" | "pass" | "fail"; steps?: true } | null {
  const strict: [RegExp, "win" | "lose" | "pass" | "fail"][] = [
    [WIN, "win"],
    [LOSE, "lose"],
    [SUCCESS, "pass"],
    [FAIL, "fail"],
  ];
  for (const [pattern, kind] of strict) {
    const to = pattern.exec(segment)?.[1];
    if (to) return { kind, to, effects: [] };
  }
  const entry = OUTCOME_HEAD.find((candidate) => (!candidate.needsFight || sawFight) && candidate.head.test(segment));
  if (!entry) return null;
  const head = entry.head.exec(segment)?.[0] ?? "";
  const tail = OUTCOME_TAIL.exec(segment.slice(head.length));
  if (!tail?.[2]) return { kind: entry.kind };
  const steps = readEffects(tail[1] ?? "", number);
  // A test result and (P37) a fight win can hold the steps the draft stores. A loss cannot yet.
  // P39: `steps` marks a link with a step the draft cannot hold, not just a condition such as "and are heading east".
  if (MECHANICS.test(steps.rest) || (entry.kind === "lose" && steps.effects.length > 0)) {
    // "you can either … or …" offers choices; it is not a step.
    const choiceWords = /\b(?:either|or|choose|if|otherwise)\b/gi;
    return MECHANICS.test(steps.rest.replace(choiceWords, "")) || steps.effects.length > 0 ? { kind: entry.kind, steps: true } : { kind: entry.kind };
  }
  return { kind: entry.kind, to: tail[2], effects: steps.effects };
}

interface PreFightResult {
  edge: FightEdge | "";
  effects: Effect[];
  /** The result turns to a section, read as a link already. */
  to: boolean;
  /** The fight's own round count sits inside this result, as in "If you fail, Fight one round at -3". */
  fights: boolean;
  extra: boolean;
}

interface PreFight {
  pass: PreFightResult;
  fail: PreFightResult;
  /** P41: the full price a fail (or a skip) pays, from "accepts N instead of M". */
  price?: number;
  /** Sentences the results were read from. */
  units: number[];
}

/**
 * P35: what each result of a test before a fight does to it, as in "Test Swimming. If you succeed,
 * you fight as normal, but if you fail, you fight with Disadvantage", "if you succeed, you have
 * Advantage in the following fight", or "Test your Talent successfully or Take a Wound". A result the
 * section does not state opens the fight with nothing changed. Reading stops at the first sentence
 * after the results that is not a result. Returns null when the section states no result, or another
 * condition sits between the test and its results.
 */
function preFightResults(units: readonly string[], testIndex: number, testRest: string, number: string): PreFight | null {
  const empty = (): PreFightResult => ({ edge: "", effects: [], to: false, fights: false, extra: false });
  const found: PreFight = { pass: empty(), fail: empty(), units: [] };
  let told = false;
  for (let index = testIndex; index < units.length; index += 1) {
    const text = index === testIndex ? testRest : (units[index] ?? "");
    if (!text) {
      if (told) break;
      continue;
    }
    let marks = [...text.matchAll(CLAUSE)].map((match) => ({
      fail: /fail/i.test(match[0]),
      start: (match.index ?? 0) + match[0].length,
      at: match.index ?? 0,
    }));
    const either = index === testIndex && marks.length === 0 ? /^\s*successfully,?\s+or\s+/i.exec(text) : null;
    if (either) marks = [{ fail: true, start: either[0].length, at: 0 }];
    if (marks.length === 0) {
      if (told) break;
      if (index > testIndex && /^if\b/i.test(text) && !SHARED_LEAD.test(text)) return null;
      continue;
    }
    if (index > testIndex && (marks[0]?.at ?? 0) > 0 && /\bif\b/i.test(text.slice(0, marks[0]?.at ?? 0))) return null;
    marks.forEach((mark, position) => {
      const result = mark.fail ? found.fail : found.pass;
      told = true;
      if (!found.units.includes(index)) found.units.push(index);
      let clause = text.slice(mark.start, marks[position + 1]?.at ?? text.length);
      if (TURN.test(clause)) {
        result.to = true;
        return;
      }
      const rounds = ROUNDS_AT.exec(clause) ?? ROUNDS.exec(clause);
      if (rounds) {
        result.fights = true;
        clause = clause.replace(rounds[0], " ");
      }
      const edge = CLAUSE_EDGE.exec(clause);
      if (edge?.[1]) {
        result.edge = edge[1].toLowerCase() as FightEdge;
        clause = clause.replace(edge[0], " ");
      }
      clause = clause.replace(/\bfight as normal\b/i, " ");
      // P41: "if you succeed he accepts N gold pieces instead of M": a pass pays N, a fail M.
      const price = mark.fail ? null : INSTEAD_PRICE.exec(clause);
      if (price) {
        const paid = amountValue(price[1] ?? "");
        const asked = amountValue(price[2] ?? "");
        if (Number.isFinite(paid) && Number.isFinite(asked)) {
          result.effects.push({ op: "adjustGold", by: -paid });
          found.price = -asked;
          clause = clause.replace(price[0], " ");
        }
      }
      const steps = readEffects(clause, number);
      result.effects.push(...steps.effects);
      if (MECHANICS.test(steps.rest.replace(/^[\s,;]*but\b/i, ""))) result.extra = true;
    });
  }
  if (found.price !== undefined && found.fail.effects.length === 0 && !found.fail.to) found.fail.effects.push({ op: "adjustGold", by: found.price });
  return told ? found : null;
}

/** "If you are still alive, turn to N" with nothing else: N. Otherwise empty. */
function sharedLink(label: string): string {
  if (!SHARED_LEAD.test(label)) return "";
  const lead = label.replace(SHARED_LEAD, "").replace(TRAILING_TURN, "");
  if (lead.trim() && (MECHANICS.test(lead) || /^\s*(?:to|or)\b/i.test(lead))) return "";
  return TURN.exec(label)?.[1] ?? "";
}

/**
 * "you can cast a flight spell, or if you have a ranged weapon you can use" as boxes the player
 * ticks, in the first person: "I can cast a flight spell", "I have a ranged weapon I can use".
 */
function conditionBoxes(text: string): string[] {
  return text
    .split(/,?\s+or if\s+|;\s*or\s+/i)
    .map((part) =>
      part
        .trim()
        .replace(/[\s.,;:]+$/, "")
        .replace(/\byou are\b/gi, "I am")
        .replace(/\byour\b/gi, "my")
        .replace(/\byou\b/gi, "I"),
    )
    .filter(Boolean)
    .map((part) => clip(part.charAt(0).toUpperCase() + part.slice(1), 120))
    .slice(0, 4);
}

/**
 * P37: the keyword a choice needs, or that removes it. "If you do not have this keyword" refers to the
 * one keyword the section has named so far; with none or more than one, the choice stays plain.
 */
function keywordGate(segment: string, named: string[]): DraftChoice["keyword"] | undefined {
  const has = KEYWORD_LINK.exec(segment);
  if (has?.[1]) {
    named.push(has[1]);
    return { label: has[1], has: true };
  }
  const not = NO_KEYWORD_LINK.exec(segment);
  if (!not) return undefined;
  if (not[1]) return { label: not[1], has: false };
  const distinct = [...new Set(named)];
  return distinct.length === 1 && distinct[0] ? { label: distinct[0], has: false } : undefined;
}

/** "If you survive, you press on." with no destination yet, and nothing but flavour. */
function winLead(unit: string): boolean {
  const entry = OUTCOME_HEAD.find((candidate) => candidate.kind === "win" && candidate.head.test(unit));
  if (!entry) return false;
  const rest = unit.slice(entry.head.exec(unit)?.[0].length ?? 0);
  if (!/^\s*(?:,|[.!?]?$)/.test(rest)) return false;
  return !MECHANICS.test(rest);
}

/** "Turn to N", or "Picking yourself up, turn to N": a destination with no condition. */
function bareLink(segment: string): boolean {
  const lead = segment.replace(TRAILING_TURN, "");
  return !/^\s*(?:to|or)\b/i.test(lead) && !MECHANICS.test(lead);
}

/**
 * "Test your Talent. If you succeed, you leap clear. If you fail, Take a Wound. If you are still
 * alive, turn to N." Both results go to N. Steps the draft can store go on each result. Returns
 * null when the shared link has a condition or a result names a step the draft cannot store.
 */
function sharedOutcome(
  units: readonly string[],
  segmented: readonly string[][],
  testIndex: number,
  testRest: string,
  linkIndex: number,
  number: string,
): { to: string; pass: Effect[]; fail: Effect[]; both: Effect[]; keep: string } | null {
  if (testIndex < 0 || linkIndex <= testIndex) return null;
  const segments = segmented[linkIndex] ?? [];
  const link = segments[0];
  if (segments.length !== 1 || !link) return null;
  const to = TURN.exec(link)?.[1];
  if (!to) return null;
  const lead = link.replace(SHARED_LEAD, "").replace(TRAILING_TURN, "");
  if (/^\s*(?:to|or)\b/i.test(lead)) return null;
  const both = readEffects(lead, number);
  if (MECHANICS.test(both.rest)) return null;

  const pass: Effect[] = [];
  const fail: Effect[] = [];
  let clauses = 0;
  for (let index = testIndex; index < linkIndex; index += 1) {
    const text = index === testIndex ? testRest : (units[index] ?? "");
    if (!text) continue;
    const marks = [...text.matchAll(CLAUSE)];
    if (marks.length === 0) {
      // Another condition in between, such as "If you have a rope", is more than this can hold.
      if (index > testIndex && /^if\b/i.test(text) && !SHARED_LEAD.test(text)) return null;
      continue;
    }
    if (index > testIndex && (marks[0]?.index ?? 0) > 0 && /\bif\b/i.test(text.slice(0, marks[0]?.index ?? 0))) return null;
    for (let mark = 0; mark < marks.length; mark += 1) {
      const found = marks[mark];
      if (!found) continue;
      const start = (found.index ?? 0) + found[0].length;
      const end = marks[mark + 1]?.index ?? text.length;
      const steps = readEffects(text.slice(start, end), number);
      if (MECHANICS.test(steps.rest)) return null;
      (/fail/i.test(found[0]) ? fail : pass).push(...steps.effects);
      clauses += 1;
    }
  }
  if (clauses === 0) return null;
  // Flavour on the shared link, such as "you climb out", stays in the passage.
  const keep = lead.trim() ? link : "";
  return { to, pass: [...pass, ...both.effects], fail: [...fail, ...both.effects], both: both.effects, keep };
}

/**
 * P32: what each result without a destination does, told in the section after the test, as in
 * "Test your Talent. If you fail, you Take a Wound. If you are still alive, …" followed by the
 * choices. The results are read from the test up to the next choice, and stop at the first
 * sentence after them that is not a result. Returns null when another condition sits between the
 * test and its results. A result with a step the draft cannot store is marked as extra.
 */
function stayResults(
  units: readonly string[],
  testIndex: number,
  testRest: string,
  choiceAt: readonly { unit: number }[],
  number: string,
  read: { pass: boolean; fail: boolean },
): { pass: Effect[]; fail: Effect[]; passExtra: boolean; failExtra: boolean; told: boolean } | null {
  const result = { pass: [] as Effect[], fail: [] as Effect[], passExtra: false, failExtra: false, told: false };
  if (testIndex < 0) return null;
  const next = choiceAt.find((entry) => entry.unit > testIndex)?.unit ?? units.length;
  for (let index = testIndex; index < next; index += 1) {
    const text = index === testIndex ? testRest : (units[index] ?? "");
    if (!text) {
      if (result.told) break;
      continue;
    }
    const marks = [...text.matchAll(CLAUSE)];
    if (marks.length === 0) {
      if (result.told) break;
      // Another condition before the results, such as "If you have a rope", is more than this can hold.
      if (index > testIndex && /^if\b/i.test(text) && !SHARED_LEAD.test(text)) return null;
      continue;
    }
    if (index > testIndex && (marks[0]?.index ?? 0) > 0 && /\bif\b/i.test(text.slice(0, marks[0]?.index ?? 0))) return null;
    for (let mark = 0; mark < marks.length; mark += 1) {
      const found = marks[mark];
      if (!found) continue;
      const fail = /fail/i.test(found[0]);
      result.told = true;
      if (fail ? !read.fail : !read.pass) continue;
      const start = (found.index ?? 0) + found[0].length;
      const end = marks[mark + 1]?.index ?? text.length;
      const clause = text.slice(start, end);
      // A result that turns somewhere was read as a link already.
      if (TURN.test(clause)) continue;
      const steps = readEffects(clause, number);
      if (MECHANICS.test(steps.rest.replace(/^[\s,;]*but\b/i, ""))) {
        if (fail) result.failExtra = true;
        else result.passExtra = true;
        continue;
      }
      (fail ? result.fail : result.pass).push(...steps.effects);
    }
  }
  return result;
}

/** P48: "Gain the keyword X" at the start of a choice line, as the keyword effect it grants. */
function choiceKeyword(segment: string): Effect | null {
  const match = /^gain the keyword ([A-Z][A-Za-z]{0,40}(?:-[A-Za-z]{1,40})?)\b/i.exec(segment.trim());
  return match ? { op: "gainKeyword", id: (match[1] ?? "").toLowerCase(), label: match[1] ?? "" } : null;
}

/** Steps the draft can store, in the order the text gives them, and the words left over. */
function readEffects(text: string, number: string): { effects: Effect[]; rest: string } {
  const found: { at: number; end: number; effect: Effect }[] = [];
  const amount = (word: string) => (word.toLowerCase() === "a" ? 1 : Number(countValue(word)));
  for (const match of text.matchAll(/\b(?:lose|deduct)\s+(a|one|two|three|\d+)\s+talent(?:\s+and\s+(a|one|two|three|\d+)\s+vitality)?\b/gi)) {
    found.push({ at: match.index ?? 0, end: (match.index ?? 0) + match[0].length, effect: { op: "adjustStat", stat: "talent", by: -amount(match[1] ?? "1") } });
    // "lose one Talent and one Vitality": the Vitality is a second step.
    if (match[2]) found.push({ at: (match.index ?? 0) + 1, end: (match.index ?? 0) + match[0].length, effect: { op: "adjustStat", stat: "vitality", by: -amount(match[2]) } });
  }
  for (const match of text.matchAll(/\b(?:lose|deduct)\s+(a|one|two|three|\d+)\s+vitality\b/gi)) {
    found.push({ at: match.index ?? 0, end: (match.index ?? 0) + match[0].length, effect: { op: "adjustStat", stat: "vitality", by: -amount(match[1] ?? "1") } });
  }
  // P43: a Wound is its own step, which armour can ignore unless the text says it ignores armour.
  for (const match of text.matchAll(/\btake\s+(a|one|two|three|\d+)\s+wounds?\b(,?\s+(?:which ignores|ignoring) armou?r\b)?/gi)) {
    const count = amount(match[1] ?? "1");
    found.push({ at: match.index ?? 0, end: (match.index ?? 0) + match[0].length, effect: { op: "wound", count, ...(match[2] ? { ignoresArmour: true as const } : {}) } });
  }
  for (const match of text.matchAll(/\bgain the keyword ([A-Z][A-Za-z]{0,40}(?:-[A-Za-z]{1,40})?)\b/gi)) {
    const word = match[1] ?? "";
    found.push({ at: match.index ?? 0, end: (match.index ?? 0) + match[0].length, effect: { op: "gainKeyword", id: word.toLowerCase(), label: word } });
  }
  // P41: "drains you of N Talent", "pays you another N gold pieces".
  for (const match of text.matchAll(RESULT_DRAIN)) {
    const by = amountValue(match[1] ?? "");
    if (Number.isFinite(by)) found.push({ at: match.index ?? 0, end: (match.index ?? 0) + match[0].length, effect: { op: "adjustStat", stat: "talent", by: -by } });
  }
  for (const match of text.matchAll(RESULT_GOLD)) {
    const by = amountValue(match[1] ?? match[2] ?? "");
    if (Number.isFinite(by)) found.push({ at: match.index ?? 0, end: (match.index ?? 0) + match[0].length, effect: { op: "adjustGold", by } });
  }
  for (const match of text.matchAll(/\b(?:put a tick in|tick) the box above\b/gi)) {
    found.push({ at: match.index ?? 0, end: (match.index ?? 0) + match[0].length, effect: boxTick(number) });
  }
  found.sort((a, b) => a.at - b.at);
  let rest = text;
  for (const entry of [...found].sort((a, b) => b.at - a.at)) rest = `${rest.slice(0, entry.at)} ${rest.slice(entry.end)}`;
  return { effects: found.map((entry) => entry.effect), rest };
}

/**
 * P39: a fight line with no enemy name takes the creature the section leading in names as it attacks,
 * when its own passage names none. The name stays editable in the review, and is not flagged.
 */
function nameFromLeadIn(sections: DraftSection[], raws: readonly { lines: string[] }[]): void {
  sections.forEach((section) => {
    if (!section.sawFight || section.fightName) return;
    for (const [index, other] of sections.entries()) {
      if (other === section || !destinations(other).includes(section.number)) continue;
      const name = enemyInPassage(joinKeywordLists(sentences(logicalLines(raws[index]?.lines ?? []))));
      if (!name) continue;
      section.fightName = name;
      section.enemyFromText = true;
      section.flags = section.flags.filter((flag) => flag !== FLAG.fightName);
      return;
    }
  });
}

/** P39: no choices, no test, no fight and no destination in any field. */
export function noWayOn(section: DraftSection): boolean {
  return (
    !section.sawTest &&
    !section.sawFight &&
    !section.testLabel.trim() &&
    !section.fightName.trim() &&
    section.choices.length === 0 &&
    destinations(section).length === 0
  );
}

/**
 * P39: sections at the end of the book with no way on that nothing turns to are back matter (an index,
 * acknowledgments). The last playable section, if it has no way on, is where the adventure is won. Any
 * other section with no way on stays flagged.
 */
function noteEndings(sections: DraftSection[]): void {
  const incoming = new Set(sections.flatMap((section) => destinations(section)));
  let index = sections.length - 1;
  for (; index > 0; index -= 1) {
    const section = sections[index];
    if (!section || !noWayOn(section) || incoming.has(section.number)) break;
    section.ending = "back";
    section.flags = section.flags.filter((flag) => flag !== FLAG.noExits);
  }
  const last = sections[index];
  if (last && index > 0 && noWayOn(last)) {
    last.ending = "won";
    last.flags = last.flags.filter((flag) => flag !== FLAG.noExits);
  }
}

function noteNumbering(sections: DraftSection[]): void {
  const counts = new Map<string, number>();
  for (const section of sections) counts.set(section.number, (counts.get(section.number) ?? 0) + 1);
  for (const section of sections) {
    if ((counts.get(section.number) ?? 0) > 1) push(section, "Duplicate section number.");
  }
  const unique = [...new Set(sections.map((section) => Number(section.number)))].sort((a, b) => a - b);
  const first = unique[0];
  if (first !== undefined && first !== 1) push(sections[0], "Numbering does not start at 1.");
  for (let index = 1; index < unique.length; index += 1) {
    const previous = unique[index - 1];
    const next = unique[index];
    if (previous === undefined || next === undefined || next - previous <= 1) continue;
    const skipped: string[] = [];
    for (let number = previous + 1; number < next; number += 1) skipped.push(String(number));
    push(
      sections.find((section) => section.number === String(next)),
      `Numbering skips ${skipped.join(", ")}.`,
    );
  }
}

/**
 * P41: "If you have enough gold, turn to N" names no amount. When §N charges one amount on arrival, the
 * option asks for that; otherwise it is left empty and the section needs a check.
 */
function tieGoldGates(sections: DraftSection[]): void {
  const byNumber = new Map(sections.map((section) => [section.number, section]));
  for (const section of sections) {
    for (const choice of section.choices) {
      if (choice.gold !== "") continue;
      const charges = (byNumber.get(choice.to)?.enterSteps ?? []).filter((step) => step.kind === "gold" && (stepAmount(step.amount) ?? 0) < 0);
      const [only] = charges;
      if (only && charges.length === 1) choice.gold = String(-(stepAmount(only.amount) ?? 0));
    }
  }
}

/** P41: "−2" or "+50" with a real minus sign. */
function signedAmount(by: number): string {
  return by < 0 ? `− ${Math.abs(by)}` : `+ ${by}`;
}

/** P41: a step's signed whole number as typed ("− 2", "+50", "-12"). Undefined when it is not one. */
export function stepAmount(text: string): number | undefined {
  const match = /^\s*([+−-])?\s*(\d{1,4})\s*$/.exec(text);
  if (!match?.[2]) return undefined;
  const value = Number(match[2]);
  return match[1] === "−" || match[1] === "-" ? -value : value;
}

/** P41: the gold an option asks for, as a whole number from 1 to 9999. Undefined when it is not one. */
function goldValue(text: string | undefined): number | undefined {
  if (text === undefined || !/^\s*\d{1,4}\s*$/.test(text)) return undefined;
  const value = Number(text);
  return value >= 1 && value <= 9999 ? value : undefined;
}

/**
 * P41: why the app is not sure of each step on arrival, and of each option's gold, read from the fields as
 * they stand. Armour damage cannot be applied yet; an emptied armour step is dropped and needs no check.
 */
export function stepDoubts(section: DraftSection): { steps: string[][]; choices: string[][] } {
  const steps = section.enterSteps.map((step) => {
    // P43: armour damage is applied now, so it needs no check.
    if (step.kind === "armour") return [];
    const reasons: string[] = [];
    if (step.unsure) reasons.push(step.unsure);
    if (step.kind === "addItem" || step.kind === "removeItem") {
      if (!step.label.trim()) reasons.push("No item named.");
    } else if (step.kind !== "keyword" && stepAmount(step.amount) === undefined) reasons.push("Not a whole number.");
    return reasons;
  });
  const choices = section.choices.map((choice) =>
    choice.gold !== undefined && goldValue(choice.gold) === undefined ? ["The app can't tell how much gold this option needs."] : [],
  );
  return { steps, choices };
}

/** P41: the flag on a step the app cannot apply, as §51's armour. */
export const ARMOUR_DOUBT = "The app can't apply armour damage yet. Check this step or mark it checked.";

/** P41: a draft step as a stored effect. Armour is not applied yet, so it has none. */
function stepEffect(step: DraftStep): Effect | null {
  const by = stepAmount(step.amount) ?? 0;
  // P43: a Wound is its own step; armour damage leaves no protection until repaired.
  if (step.kind === "vitality" && step.wound && by < 0) return { op: "wound", count: Math.min(20, -by), ...(step.ignoresArmour ? { ignoresArmour: true as const } : {}) };
  if (step.kind === "armour") return step.label.trim() ? { op: "armourDamage" } : null;
  if (step.kind === "talent" || step.kind === "vitality") return by ? { op: "adjustStat", stat: step.kind, by: Math.max(-20, Math.min(20, by)) } : null;
  if (step.kind === "gold") return by ? { op: "adjustGold", by } : null;
  const label = clip(step.label.trim(), 80);
  if (!label) return null;
  if (step.kind === "addItem") return { op: "addItem", id: itemId(label), label, ...(step.advantage ? { advantage: true as const } : {}) };
  if (step.kind === "removeItem") return { op: "removeItem", id: itemId(label) };
  // P48: a keyword gained on arrival.
  if (step.kind === "keyword") return { op: "gainKeyword", id: label.toLowerCase(), label };
  return null;
}

function noteMissingDestinations(sections: DraftSection[]): void {
  const ids = new Set(sections.map((section) => section.number));
  for (const section of sections) {
    for (const destination of destinations(section)) {
      if (!ids.has(destination)) push(section, `Destination §${destination} does not exist.`);
    }
  }
}

function destinations(section: DraftSection): string[] {
  return [
    ...section.choices.flatMap((choice) => [choice.to, choice.test?.failTo ?? ""]),
    section.passTo,
    section.failTo,
    section.winTo,
    section.loseTo,
    ...section.enterChecks.map((check) => check.to),
  ].filter((destination) => destination !== "");
}

function buildSection(section: DraftSection, system: SystemDef): { ok: true; section: Section } | { ok: false; step: 5; error: string } {
  const plain = buildPlainSection(section, system);
  const built = plain.ok ? { ...plain, section: withAssaultArrival(plain.section) } : plain;
  const items = section.more?.items;
  if (!built.ok || !items || built.section.manual || built.section.backMatter) return built;
  // Follow-up 1: an ending keeps its shop, its sale and its gifts (§573's shape); it has no ways on to gate.
  if (built.section.ending) return { ok: true, section: withItems(built.section, { ...items, routes: [], losses: [], meal: false, weaponLost: false, unarmed: false, perHeavy: false, obstacle: null, loseEither: null }) };
  return { ok: true, section: withItems(built.section, items) };
}

/** P44: what the item reader read, on a built section. Choices, tests and fights keep their own steps. */
function withItems(built: Section, items: ItemReading): Section {
  const section: Section = { ...built };
  if (items.takes.length > 0) section.takes = items.takes.slice(0, 12);
  // Follow-up 2: a change that lasts while an item is used starts with that item's Take, not on arrival (§85).
  const lasting = (section.enter?.effects ?? []).find((effect) => effect.op === "lasting" && effect.endsAt === "manual" && effect.item);
  if (lasting?.op === "lasting" && section.takes) {
    const named = lasting.item ?? "";
    const row = section.takes.find((take) => namesItem(named, take.item.label));
    if (row) {
      section.takes = section.takes.map((take) => (take === row ? { ...take, lasting } : take));
      const effects = (section.enter?.effects ?? []).filter((effect) => effect !== lasting);
      const { effects: _gone, ...rest } = section.enter ?? {};
      section.enter = effects.length > 0 ? { ...rest, effects } : Object.keys(rest).length > 0 ? rest : undefined;
      if (section.enter === undefined) delete section.enter;
    }
  }
  if (items.sells) section.sells = true;
  if (items.eat) section.eat = true;
  if (items.pickUp) section.pickUp = [section.id];
  if (items.buys.length > 0) {
    const offers = [...(section.offers ?? [])];
    for (const offer of items.buys) if (!offers.some((entry) => entry.id === offer.id)) offers.push(offer);
    section.offers = offers.slice(0, 12);
  }
  const arrival: Effect[] = [...items.losses, ...(items.meal ? [{ op: "meal" as const, item: "ration", stat: "talent", by: -1 }] : []), ...(items.weaponLost ? [{ op: "loseWeapon" as const }] : [])];
  if (arrival.length > 0) {
    const effects = [...(section.enter?.effects ?? []), ...arrival].slice(0, 8);
    section.enter = { ...(section.enter ?? {}), effects };
  }
  if (items.loseEither) {
    const options = items.loseEither.map((label, index) => ({
      id: `lose${index + 1}`,
      label: label.charAt(0).toUpperCase() + label.slice(1),
      effect: /\bgold\b/i.test(label) ? ({ op: "adjustGold", by: -1 } as const) : ({ op: "removeItem", id: /\brations?\b/i.test(label) ? "ration" : itemId(label), amount: 1 } as const),
    }));
    section.loseOne = { options };
  }
  if (items.routes.length > 0 && section.choices) {
    section.choices = section.choices.map((choice) => {
      const route = items.routes.find((entry) => entry.to === choice.to);
      if (!route || choice.test) return choice;
      return { ...choice, when: choice.when ? { op: "all", conditions: [choice.when, route.when] } : route.when };
    });
  }
  if (items.unarmed && section.combat) section.combat = { ...section.combat, unarmed: true };
  if (items.perHeavy && section.test) section.test = { ...section.test, perHeavy: -1, marginLoss: "vitality" };
  if (items.obstacle && section.combat) section.obstacle = items.obstacle;
  return section;
}

function buildPlainSection(section: DraftSection, system: SystemDef): { ok: true; section: Section } | { ok: false; step: 5; error: string } {
  const number = section.number.trim();
  const body = passageBody(section.passage);
  if (!body) return { ok: false, step: 5, error: `Section ${number || "?"} needs a passage.` };
  const plain = { id: number, title: clip(section.title.trim(), 120), body };
  // P39: an ending and back matter have no way on.
  // P43: an ending keeps a restore to the maximum or an armour repair on arrival.
  const endingEnter = section.more?.enter?.length ? { enter: { effects: section.more.enter.slice(0, 8) } } : {};
  if (section.ending === "won" && noWayOn(section)) return { ok: true, section: { ...plain, ...endingEnter, ending: "won" } };
  if (section.ending === "back" && noWayOn(section)) return { ok: true, section: { ...plain, backMatter: true } };
  // P48, §24: an arrival Talent loss, a Talent test that stays here (a fail loses one Talent), then a one-die
  // table. The draft flags it as a test with no destinations beside choices, so it is built here instead.
  const stayDie = stayTestDieTable(section);
  if (stayDie) return stayDie;
  const climbFlight = climbingOrFlight(section);
  if (climbFlight) return climbFlight;
  // P50: a fight whose Advantage or Disadvantage depends on the assault value.
  const assault = assaultFight(section);
  if (assault) return assault;
  // P50: the repeatable checkers game.
  const checkers = checkersGame(section);
  if (checkers) return checkers;
  if (isManual(section)) {
    // P39: played by hand. Every section it mentions is an open choice; none of the draft's hooks run.
    const mentions = manualMentions(section);
    if (mentions.length > 12) return { ok: false, step: 5, error: `Section ${number} has too many choices.` };
    const choices: Choice[] = mentions.map((mention, index) => ({
      id: `c${index + 1}`,
      label: mention.label,
      to: mention.to,
      ...(mention.keyword ? { asks: { keyword: mention.keyword.toLowerCase(), label: clip(mention.keyword, 80) } } : {}),
      ...(mention.source ? { source: mention.source } : {}),
    }));
    if (choices.some((choice) => !/^[0-9]{1,6}$/.test(choice.to ?? ""))) return { ok: false, step: 5, error: `Section ${number} has a choice without words or a destination.` };
    return {
      ok: true,
      section: {
        ...plain,
        manual: true,
        ...(choices.length > 0 ? { choices } : {}),
        ...(dieTable(choices) ? { dieTable: true as const } : {}),
      },
    };
  }
  const passTo = section.passTo.trim();
  const failTo = section.failTo.trim();
  const choices = section.choices.filter((choice) => choice.label.trim() || choice.to.trim());
  // A fight needs a win section, or (P39) choices that a win opens. With no lose section, losing ends the adventure.
  const winChoices = !section.winTo.trim() && choices.length > 0 && !section.testLabel.trim() && !passTo && !failTo;
  const fightOn = Boolean(section.fightName.trim() && (section.winTo.trim() || winChoices) && validRounds(section.fightRounds));
  // A test label, a destination, a result step or a fight edge is a test. Choices may sit beside a
  // test (P32). Beside a fight the test comes first and its results set up the fight or skip it (P35).
  const testOn = Boolean(
    section.testLabel.trim() || passTo || failTo || section.passEffects.length || section.failEffects.length || section.passEdge || section.failEdge,
  );
  if (fightOn && section.winTo.trim() && choices.length > 0) {
    return { ok: false, step: 5, error: `Section ${number} needs one exit: choices, a test, or a fight.` };
  }
  if (!fightOn && !testOn && choices.length === 0) {
    return { ok: false, step: 5, error: `Section ${number} needs one exit: choices, a test, or a fight.` };
  }
  if (testOn && !fightOn && (!passTo || !failTo) && choices.length === 0) {
    return { ok: false, step: 5, error: `Section ${number} needs a pass and a fail section, or choices beside the test.` };
  }
  if (testOn && !fightOn && !passTo && choices.every((choice) => choice.failOnly)) {
    return { ok: false, step: 5, error: `Section ${number} needs a choice that is open after a pass.` };
  }
  const box = boxTick(number, section.boxName);
  const boxed = (effects: readonly Effect[]): Effect[] => effects.map((effect) => (effect.op === "tick" && effect.id === box.id ? box : effect));
  // P40: the enter checks in the printed order. A box check (or the box's tick) makes the box the section's.
  const checks = section.enterChecks.filter((check) => check.to.trim());
  if (checks.length > 4) return { ok: false, step: 5, error: `Section ${number} has more checks on arrival than this format can store.` };
  if (checks.some((check) => check.when !== "box" && !/^[a-z0-9][a-z0-9-]{0,40}$/.test(check.keyword.trim().toLowerCase()))) {
    return { ok: false, step: 5, error: `Section ${number} has a check on arrival without a keyword.` };
  }
  const tickTo = checks.some((check) => check.when !== "keyword") ? "box" : "";
  const jumps = checks.map((check) => ({ when: enterCondition(check, box.id), to: check.to.trim() }));
  // P41: the box's tick first, as the book prints it, then the steps on arrival in printed order.
  const steps = section.enterSteps.map(stepEffect).filter((effect): effect is Effect => effect !== null);
  const effects = [...(section.enterTick && tickTo ? [box] : []), ...steps, ...(section.more?.enter ?? [])];
  if (effects.length > 8) return { ok: false, step: 5, error: `Section ${number} has more steps on arrival than this format can store.` };
  const enter: SectionEnter | undefined =
    jumps.length > 0 || effects.length > 0 ? { ...(jumps.length > 0 ? { jumps } : {}), ...(effects.length > 0 ? { effects } : {}) } : undefined;
  const byHand = section.byHand && section.byHand.by !== 0 ? { kind: section.byHand.kind, stat: "talent", by: Math.max(-20, Math.min(20, section.byHand.by)) } : undefined;
  const base = {
    id: number,
    title: clip(section.title.trim(), 120),
    body,
    ...(enter ? { enter } : {}),
    ...(byHand ? { byHand } : {}),
    ...(section.dieRoll ? { dieRoll: { cases: section.dieRoll.map((entry) => ({ ...entry })) } } : {}),
    ...(section.more?.offers?.length ? { offers: section.more.offers.slice(0, 8) } : {}),
    ...(section.more?.castInstead ? { castInstead: section.more.castInstead } : {}),
  };
  let combat: CombatDef | undefined;
  if (fightOn) {
    const id = bookSlug(section.fightName) === "imported-book" ? "fight" : bookSlug(section.fightName);
    const penalty = section.fightPenalty.trim() ? penaltyModifier(section.fightPenalty) : undefined;
    if (section.fightPenalty.trim() && penalty === undefined) {
      return { ok: false, step: 5, error: `Section ${number} has a fight penalty this format cannot store.` };
    }
    const boxes = section.fightEdge ? section.fightUnless.map((label) => clip(label.trim(), 120)).filter(Boolean) : [];
    combat = {
      id,
      label: clip(section.fightName.trim(), 80),
      rounds: Number(section.fightRounds),
      dice: "2d6",
      stat: "talent",
      ...(penalty === undefined ? {} : { modifier: penalty }),
      wound: { stat: "vitality", amount: 1, defeatAtOrBelow: 0 },
      ...(section.loseTo.trim() ? { defeatSection: section.loseTo.trim() } : {}),
      ...(section.winTo.trim() ? { then: section.winTo.trim() } : {}),
      ...fightBonusFields(section.fightBonuses),
      ...(testOn ? { afterTest: true as const } : {}),
      ...(section.fightEdge ? { edge: section.fightEdge } : {}),
      ...(boxes.length > 0
        ? {
            unless: boxes.slice(0, 4).map((label, index) => {
              const spellMatch = /\bcast a (dispel|fireball|flight|heal|invulnerability|swim) spell\b/i.exec(label);
              return { id: `unless-${index + 1}`, label, ...(spellMatch?.[1] ? { spell: spellMatch[1].toLowerCase() as "flight" } : {}) };
            }),
          }
        : {}),
      ...(groupFight(section) ? { group: true as const } : {}),
      ...(/\bcast magic\b[^.]*\bcombat\b/i.test(section.passage) ? { noMagic: true as const } : {}),
      ...(section.winEffects.length > 0 ? { win: { effects: boxed(section.winEffects.slice(0, 8)) } } : {}),
      ...(section.firstWound !== undefined && section.firstWound < 0
        ? { onFirstWound: { effects: [{ op: "adjustStat" as const, stat: "talent", by: Math.max(-20, section.firstWound) }] } }
        : {}),
      ...(section.more?.onWound ? { onWound: section.more.onWound } : {}),
    };
    if (!testOn && !section.winTo.trim()) {
      // P39: the win opens the section's choices, each with its own sentence.
      const built = buildChoices(choices, number, tickTo, box);
      if (!built.ok) return built;
      return { ok: true, section: { ...base, combat, choices: built.choices, ...(dieTable(built.choices) ? { dieTable: true as const } : {}) } };
    }
    if (!testOn) return { ok: true, section: { ...base, combat } };
  }
  if (testOn) {
    const named = TEST.exec(section.testLabel);
    const word = named?.[1];
    if (word && word.toLowerCase() !== "talent" && !system.skills.some((entry) => entry.label.toLowerCase() === word.toLowerCase())) {
      return { ok: false, step: 5, error: `Section ${number} names a skill this system does not include.` };
    }
    const label = clip(section.testLabel.trim() || "Test your Talent", 160);
    const modifier = section.testModifier.trim() ? penaltyModifier(section.testModifier) : undefined;
    if (section.testModifier.trim() && modifier === undefined) {
      return { ok: false, step: 5, error: `Section ${number} has a test modifier this format cannot store.` };
    }
    if (section.passEffects.length > 8 || section.failEffects.length > 8) {
      return { ok: false, step: 5, error: `Section ${number} has more test steps than this format can store.` };
    }
    const built = buildChoices(choices, number, tickTo, box);
    if (!built.ok) return built;
    const success = branch(passTo, boxed(section.passEffects), combat ? section.passEdge : "");
    const failure = branch(failTo, boxed(section.failEffects), combat ? section.failEdge : "");
    return {
      ok: true,
      section: {
        ...base,
        test: {
          id: "test",
          label,
          dice: "2d6",
          stat: "talent",
          ...(modifier === undefined ? {} : { modifier }),
          ...skillFields(section.skill, section.orSkill),
          ...bonusFields(section.keywordBonuses),
          ...(success ? { success } : {}),
          ...(failure ? { failure } : {}),
          ...(combat && section.testOptional ? { optional: true as const } : {}),
        },
        ...(built.choices.length > 0 ? { choices: built.choices } : {}),
        ...(combat ? { combat } : {}),
      },
    };
  }
  const built = buildChoices(choices, number, tickTo, box);
  if (!built.ok) return built;
  return { ok: true, section: { ...base, choices: built.choices, ...(section.more?.series ? { seriesTest: section.more.series } : {}) } };
}

/**
 * A test result: a destination, steps, both, or nothing (left out, so the result stays here). Before
 * a fight a result without a destination may also carry Advantage or Disadvantage (P35).
 */
function branch(to: string, effects: readonly Effect[], edge: FightEdge | "" = ""): TestBranch | undefined {
  const fightEdge = to ? "" : edge;
  if (!to && effects.length === 0 && !fightEdge) return undefined;
  return { ...(to ? { to } : {}), ...(effects.length ? { effects: [...effects] } : {}), ...(fightEdge ? { edge: fightEdge } : {}) };
}

function buildChoices(
  choices: readonly DraftChoice[],
  number: string,
  tickTo: string,
  box: Effect & { op: "tick" },
): { ok: true; choices: Choice[] } | { ok: false; step: 5; error: string } {
  if (choices.length > 12) return { ok: false, step: 5, error: `Section ${number} has too many choices.` };
  const launched = choices.some((choice) => choice.test);
  const built: Choice[] = [];
  for (const [index, choice] of choices.entries()) {
    const id = `c${index + 1}`;
    const label = clip(choice.label.trim(), 160);
    const to = choice.to.trim();
    if (choice.test) {
      // P38: the option starts its own test. A pass turns to `to`; a fail with no section stays here.
      const modifier = choice.test.modifier.trim() ? penaltyModifier(choice.test.modifier) : undefined;
      if (choice.test.modifier.trim() && modifier === undefined) {
        return { ok: false, step: 5, error: `Section ${number} has a test modifier this format cannot store.` };
      }
      const failTo = choice.test.failTo.trim();
      const test: TestDef = {
        id,
        label: clip(choice.test.label.trim() || "Test your Talent", 160),
        dice: "2d6",
        stat: "talent",
        ...(modifier === undefined ? {} : { modifier }),
        ...skillFields(choice.test.skill, choice.test.orSkill),
        ...bonusFields(choice.test.keywordBonuses),
        success: { to },
        ...(failTo ? { failure: { to: failTo } } : {}),
      };
      built.push({ id, label, test });
      continue;
    }
    const steps = [...(choice.tick && tickTo ? [box] : []), ...(choice.effects ?? []).map((effect): Effect => (effect.op === "tick" && effect.id === box.id ? box : effect))].slice(0, 8);
    const base: Condition | undefined =
      choice.allFailed && launched
        ? { op: "allTestsFailed" }
        : choice.failOnly
          ? { op: "testFailed" }
          : choice.keyword
            ? choice.keyword.has ? keywordCondition(choice.keyword.label) : { op: "not", condition: keywordCondition(choice.keyword.label) }
            : undefined;
    // P41: an option that asks for gold stays muted until the pouch holds it.
    const need = goldValue(choice.gold);
    const gold: Condition | undefined = need === undefined ? undefined : { op: "goldAtLeast", value: need };
    const when: Condition | undefined = base && gold ? { op: "all", conditions: [base, gold] } : (base ?? gold);
    built.push({
      id,
      label,
      to,
      ...(when ? { when } : {}),
      ...(steps.length > 0 ? { effects: steps } : {}),
    });
  }
  if (built.some((choice) => !choice.label || !(choice.to ?? choice.test?.success?.to))) {
    return { ok: false, step: 5, error: `Section ${number} has a choice without words or a destination.` };
  }
  return { ok: true, choices: built };
}

/** One skill, or (P38) the two of "Test A or Test B", in the book's order. */
function skillFields(skill: string, orSkill: string): Pick<TestDef, "skill" | "skills"> {
  if (skill && orSkill && skill !== orSkill) return { skills: [skill, orSkill] };
  return skill ? { skill } : {};
}

/** P38: keyword bonuses, each keyword once. The id matches "Gain the keyword X", which stores X in lower case. */
function bonusFields(bonuses: readonly DraftKeywordBonus[]): Pick<TestDef, "keywordBonuses"> {
  const list: KeywordBonus[] = [];
  for (const bonus of bonuses) {
    const label = clip(bonus.label.trim(), 80);
    const keyword = label.toLowerCase();
    if (!label || !/^[a-z0-9][a-z0-9-]{0,40}$/.test(keyword) || list.some((entry) => entry.keyword === keyword)) continue;
    if (!Number.isInteger(bonus.amount) || bonus.amount < 1 || bonus.amount > 6) continue;
    list.push({ keyword, label, amount: bonus.amount });
  }
  return list.length > 0 ? { keywordBonuses: list.slice(0, 6) } : {};
}

/** P39: keyword bonuses on a fight, the same shape as on a test. */
function fightBonusFields(bonuses: readonly DraftKeywordBonus[]): Pick<CombatDef, "keywordBonuses"> {
  const fields = bonusFields(bonuses);
  return fields.keywordBonuses ? { keywordBonuses: fields.keywordBonuses } : {};
}

/**
 * P49: §345 is one enemy, not a group (the owner's ruling, 20 Dec 2026), although its name is plural, so a Fireball
 * spell does not win its rounds.
 */
const NOT_GROUP_FIGHTS = new Set(["345"]);

/** P49: a fight against a group (a plural name, "… men", "… pack" or "A and B"), where a Fireball spell wins a round. */
function groupFight(section: DraftSection): boolean {
  if (NOT_GROUP_FIGHTS.has(section.number.trim())) return false;
  return /\b(?:pack|and)\b|\bmen\b|s$/i.test(section.fightName.trim());
}

/** P50: a fight's win step on the assault value, in the draft's win choice. */
const RAISE_ASSAULT = new RegExp(String.raw`\b(?:increase|raise) your assault value by ${AMOUNT}\b`, "i");
const LOWER_ASSAULT = new RegExp(String.raw`\b(?:reduce|lower) your assault value by ${AMOUNT}\b`, "i");

/**
 * P50: the assault value on arrival, on a section with plain ways on: "currently zero" sets it to 0, "Reduce … by N"
 * lowers it. The number words are the ones the gold reader knows.
 */
function withAssaultArrival(section: Section): Section {
  if (section.manual || section.ending || section.backMatter || section.combat || section.test) return section;
  const steps = assaultSteps(section.body.join(" "));
  if (steps.length === 0) return section;
  return { ...section, enter: { ...section.enter, effects: [...(section.enter?.effects ?? []), ...steps] } };
}

function assaultSteps(text: string): Effect[] {
  const lower = LOWER_ASSAULT.exec(text)?.[1];
  return [
    ...(/\bassault value is currently (?:zero|0)\b/i.test(text) ? [{ op: "setAssault" as const, value: 0 }] : []),
    ...(lower ? [{ op: "adjustAssault" as const, by: -amountValue(lower) }] : []),
  ];
}

/** P50: which signs of the assault value give this fight an edge, or null when the text names none. */
function assaultEdge(text: string): CombatDef["assaultEdge"] | null {
  let below = false;
  let above = false;
  // Each clause names a side of zero, then the edge it gives.
  for (const sentence of text.match(/[^.]*\bassault value\b[^.]*/gi) ?? []) {
    for (const clause of sentence.matchAll(/\b(less|greater) than zero\b[^;]*?\b(Disadvantage|Advantage)\b/gi)) {
      const side = `${clause[1]} ${clause[2]}`.toLowerCase();
      if (side === "less disadvantage") below = true;
      else if (side === "greater advantage") above = true;
      else return null;
    }
  }
  return below && above ? "signed" : below ? "below" : above ? "above" : null;
}

/**
 * P50: a fight whose edge comes from the assault value, and whose win may raise it before moving on. The win is
 * either the draft's win link or its one choice, which carries the raise. Null for any other section.
 */
function assaultFight(section: DraftSection): { ok: true; section: Section } | null {
  if (section.checked || !section.sawFight || section.sawTest) return null;
  const body = passageBody(section.passage);
  if (!body) return null;
  const edge = assaultEdge(body.join(" "));
  const label = section.fightName.trim();
  if (!edge || !label || !validRounds(section.fightRounds)) return null;
  const [survive, ...others] = section.choices;
  const raise = survive ? RAISE_ASSAULT.exec(survive.label) : null;
  // Any other way on, or a second win link, is not this shape.
  if (others.length > 0 || (survive && (!raise?.[1] || section.winTo.trim()))) return null;
  const then = section.winTo.trim() || survive?.to.trim() || "";
  const penalty = penaltyModifier(section.fightPenalty);
  if (!then || (section.fightPenalty.trim() && penalty === undefined)) return null;
  const gain = raise?.[1] ? amountValue(raise[1]) : 0;
  const slug = bookSlug(label);
  const combat: CombatDef = {
    id: slug === "imported-book" ? "fight" : slug,
    label: clip(label, 80),
    rounds: Number(section.fightRounds),
    dice: "2d6",
    stat: "talent",
    ...(penalty === undefined ? {} : { modifier: penalty }),
    wound: { stat: "vitality", amount: 1, defeatAtOrBelow: 0 },
    ...(section.loseTo.trim() ? { defeatSection: section.loseTo.trim() } : {}),
    then,
    // P49: a Fireball spell wins a round against a group here too.
    ...(groupFight(section) ? { group: true as const } : {}),
    assaultEdge: edge,
    ...(gain > 0 ? { win: { effects: [{ op: "adjustAssault" as const, by: gain }] } } : {}),
  };
  return { ok: true, section: { id: section.number.trim(), title: clip(section.title.trim(), 120), body, combat } };
}

/**
 * P50: a Talent test played as a game for gold. The passage names the gold needed ("must have N gold pieces"), pays
 * and charges by the margin, and stops once N are won; one choice declines and one leaves "When you are finished".
 * Both choices keep the book's words. Null for any other section.
 */
function checkersGame(section: DraftSection): { ok: true; section: Section } | null {
  if (section.checked || section.sawFight || section.choices.length !== 2) return null;
  const body = passageBody(section.passage);
  if (!body) return null;
  const text = body.join(" ");
  const stake = new RegExp(String.raw`\bto play,? you must have ${AMOUNT} gold pieces\b`, "i").exec(text)?.[1];
  const cap = new RegExp(String.raw`\buntil you have won ${AMOUNT} gold pieces\b`, "i").exec(text)?.[1];
  const margin = (side: string) => new RegExp(String.raw`\bgold pieces\b[^.]*?\brolled ${side}\b`, "i").test(text);
  if (!stake || !cap || !/\bTest your Talent\b/i.test(text) || !margin("under") || !margin("over")) return null;
  const decline = section.choices.find((choice) => /\bdecide not to play\b/i.test(choice.label));
  const finished = section.choices.find((choice) => /^When you (?:are|have) finished\b/i.test(choice.label.trim()));
  if (!decline?.to.trim() || !finished?.to.trim() || decline === finished) return null;
  const choices: Choice[] = [decline, finished].map((choice, index) => ({ id: `c${index + 1}`, label: clip(choice.label.trim(), 200), to: choice.to.trim() }));
  return {
    ok: true,
    section: {
      id: section.number.trim(),
      title: clip(section.title.trim(), 120),
      body,
      choices,
      checkers: { stake: amountValue(stake), cap: amountValue(cap), playTo: decline.to.trim(), leaveTo: finished.to.trim() },
    },
  };
}

/**
 * P49, §225's shape: a Climbing test that stays here, or a Flight spell, opens the way up; the other ways stay open.
 * §572's shape: the climb may be tried again, and each failed climb costs 1 Talent. Null for any other section.
 */
function climbingOrFlight(section: DraftSection): { ok: true; section: Section } | null {
  if (section.checked || section.sawFight) return null;
  const body = passageBody(section.passage);
  if (!body) return null;
  const text = body.join(" ");
  if (!/\bTest Climbing\b[^.]*\bor\b[^.]*\bflight\b/i.test(text)) return null;
  const mentions = manualMentions(section);
  if (mentions.length < 2) return null;
  const repeatable = /\bclimb\b[^.]*\bmany times\b/i.test(text);
  const loseTalent = /\bclimb\b[^.]*\bfail\b[^.]*\blose one Talent\b/i.test(text);
  const choices: Choice[] = mentions.map((mention, index) => {
    // The way up starts "If you can do either" or "If you succeed"; the ways back stay open.
    const isTop = /^If you (?:can do either|succeed)\b/i.test(mention.label.trim());
    return {
      id: `c${index + 1}`,
      label: mention.label,
      to: mention.to,
      ...(isTop ? { when: { op: "any" as const, conditions: [{ op: "testPassed" as const }, { op: "canCast" as const, spell: "flight" }] } } : {}),
    };
  });
  if (!choices.some((c) => c.when)) return null;
  const test: TestDef = {
    id: "test",
    label: "Test Climbing",
    dice: "2d6",
    stat: "talent",
    skill: "climbing",
    ...(repeatable ? { repeatable: true as const } : {}),
    ...(loseTalent ? { failure: { effects: [{ op: "adjustStat" as const, stat: "talent", by: -1 }] } } : {}),
  };
  return {
    ok: true,
    section: {
      id: section.number.trim(),
      title: clip(section.title.trim(), 120),
      body,
      test,
      castInstead: { spell: "flight", label: "Cast Flight spell" },
      choices,
    },
  };
}

/**
 * P48, §24's shape: a Talent loss on arrival, a Talent test that stays here whose fail loses one more Talent,
 * then a one-die roll, with every choice reading "If you roll A-B, turn to N". Null otherwise.
 */
function stayTestDieTable(section: DraftSection): { ok: true; section: Section } | null {
  if (section.checked || !section.sawTest || section.sawFight || section.choices.length < 2) return null;
  if (!section.choices.every((choice) => /^if you roll \d-\d, turn to \d+\.?$/i.test(choice.label.trim()))) return null;
  const body = passageBody(section.passage);
  if (!body) return null;
  const text = body.join(" ");
  const fail = /if you fail[^.]*?\b(?:lose|must lose) one talent\b/i.test(text);
  if (!/roll one die/i.test(text) || !fail || !/^test your talent\.?$/i.test(section.testLabel.trim())) return null;
  const steps = section.enterSteps.map(stepEffect).filter((effect): effect is Effect => effect !== null);
  const choices: Choice[] = section.choices.map((choice, index) => ({ id: `c${index + 1}`, label: clip(choice.label.trim(), 200), to: choice.to }));
  const table = dieTableRoll(text, choices);
  if (!table) return null;
  return {
    ok: true,
    section: {
      id: section.number,
      title: clip(section.title.trim(), 120),
      body,
      ...(steps.length > 0 ? { enter: { effects: steps } } : {}),
      test: { id: "test", label: "Test your Talent.", dice: "2d6", stat: "talent", failure: { effects: [{ op: "adjustStat", stat: "talent", by: -1 }] } },
      choices,
      dieTableRoll: table,
    },
  };
}

/**
 * P48: a die table read from the passage and the choices. One die: every choice reads "If you roll A-B, turn to N".
 * Two dice: one choice reads "If you roll 2-6, turn to N" and the others are the ways on for 7-12.
 */
function dieTableRoll(text: string, choices: readonly Choice[]): DieTable | null {
  const range = (label: string) => /^if you roll (\d+)-(\d+), turn to \d+\.?$/i.exec(label.trim());
  if (/\broll one die\b/i.test(text) && choices.length >= 2 && choices.every((choice) => range(choice.label))) {
    return { dice: 1, bands: choices.map((choice) => { const m = range(choice.label)!; return { from: Number(m[1]), to: Number(m[2]), choices: [choice.id] }; }) };
  }
  if (/\broll two dice\b/i.test(text)) {
    const hit = choices.filter((choice) => /^if you roll 2-6, turn to \d+\.?$/i.test(choice.label.trim()));
    const rest = choices.filter((choice) => !hit.includes(choice));
    if (hit.length === 1 && rest.length > 0) return { dice: 2, bands: [{ from: 2, to: 6, choices: [hit[0]!.id] }, { from: 7, to: 12, choices: rest.map((choice) => choice.id) }] };
  }
  return null;
}

/** P39: two or more options read "If you roll 1–3, turn to N": the player rolls one die by hand. */
function dieTable(choices: readonly Choice[]): boolean {
  return choices.filter((choice) => DIE_ROLL.test(choice.label)).length >= 2;
}

/** P37: a keyword as the book prints it. The id matches "Gain the keyword X", which stores X in lower case. */
function keywordCondition(label: string): Condition & { op: "keyword" } {
  return { op: "keyword", id: label.toLowerCase(), label: clip(label, 80) };
}

/** The box a section asks you to tick: "box-12", named after the section unless (P40) the source names it. */
function boxTick(number: string, name = ""): Effect & { op: "tick" } {
  return { op: "tick", id: `box-${number}`, label: clip(name.trim(), 80) || `§${number} box` };
}

/** P40: one enter check as a condition. */
function enterCondition(check: DraftEnterCheck, box: string): Condition {
  const ticked: Condition = { op: "ticked", id: box };
  if (check.when === "box") return ticked;
  const keyword = keywordCondition(check.keyword.trim());
  if (check.when === "keyword") return keyword;
  if (check.when === "boxKeyword") return { op: "all", conditions: [ticked, keyword] };
  return { op: "all", conditions: [ticked, { op: "not", condition: keyword }] };
}

function monsterName(units: readonly string[], winIndex: number): string {
  for (const unit of units) {
    const named = FIGHT_LINE.exec(unit)?.[1]?.trim() ?? "";
    if (named && /^[A-Z]/.test(named) && !/[.,;:!?]/.test(named) && !/\b(?:if|you|your)\b/i.test(named)) return named;
  }
  for (let index = winIndex - 1; index >= 0; index -= 1) {
    const line = units[index] ?? "";
    if (!line) continue;
    if (/^talent\b/i.test(line) || /^vitality\b/i.test(line)) continue;
    // A test sentence is not a stat block, and nothing above it names the enemy: no name is better than a guess.
    if (/\btest\b/i.test(line)) break;
    if (ROUNDS.test(line) || ROUNDS_AT.test(line) || LOSE.test(line) || WIN.test(line)) continue;
    if (/^if you\b/i.test(line) || TURN.test(line) || line.length > 40) continue;
    return line;
  }
  return "";
}

/**
 * Rejoin lines that a page wrapped in the middle of a sentence, so "turn to" and its
 * number stay together. A line ending in . ! ? or : ends a sentence. A short line, such
 * as an enemy's name or a stat line, stays on its own unless the next line plainly
 * continues it.
 */
export function logicalLines(lines: readonly string[]): string[] {
  const out: string[] = [];
  let previous = "";
  for (const raw of lines) {
    const line = tidyLine(raw);
    if (!line) {
      out.push("");
      previous = "";
      continue;
    }
    const last = out.length - 1;
    if (previous && last >= 0 && continues(previous, line)) out[last] = tidyLine(`${out[last]} ${line}`);
    else out.push(line);
    previous = line;
  }
  return out;
}

function continues(previous: string, next: string): boolean {
  if (/[.!?:]['"’”)]*$/.test(previous)) return false;
  if (/^[a-z(,;)]/.test(next)) return true;
  if (/(?:^|\s)(?:turn|turn to|to)$/i.test(previous)) return true;
  if (FIGHT_LINE.test(previous) || ROUNDS.test(previous) || ROUNDS_AT.test(previous)) return false;
  return previous.length >= 40;
}

/** Remove the stray spaces PDF text often leaves before punctuation, as in "turn to 12 ." */
function tidyLine(line: string): string {
  return line
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:!?)])/g, "$1")
    .replace(/\(\s+/g, "(")
    .trim();
}

/**
 * P38: "… for each of the following keywords:" with the list on the next line ("Reed-mark, Ferry-pass and
 * Salt-friend.") is one sentence, so the test reads its keyword bonuses.
 */
function joinKeywordLists(units: readonly string[]): string[] {
  const out: string[] = [];
  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index] ?? "";
    const next = units[index + 1] ?? "";
    if (/\bfollowing keywords:\s*$/i.test(unit) && /^[A-Z][A-Za-z-]*(?:\s*,\s*[A-Z][A-Za-z-]*)*(?:\s*,?\s*and\s+[A-Z][A-Za-z-]*)?[.!]?$/.test(next)) {
      out.push(`${unit} ${next}`);
      index += 1;
      continue;
    }
    out.push(unit);
  }
  return out;
}

/**
 * Split logical lines into sentences. Blank lines stay as paragraph breaks. A capital "If you"
 * straight after a lowercase word starts a new sentence too: a stat line such as
 * "Wolf Fight one round with Advantage if you can" has no full stop before "If you win".
 */
export function sentences(lines: readonly string[]): string[] {
  return lines.flatMap((line) =>
    line ? line.split(/(?<=[.!?]['"’”)]?)\s+(?=['"‘“(]?[A-Z])|(?<=[a-z])\s+(?=If you\b)/).filter(Boolean) : [""],
  );
}

/**
 * One piece per "turn to N" in a sentence, so "If you win, turn to 4. If you lose, turn to 9."
 * or "the door (turn to 4) or the stairs (turn to 9)" give two exits with their own words.
 */
function turnSegments(unit: string): string[] {
  const ends = [...unit.matchAll(TURNS)].map((match) => (match.index ?? 0) + match[0].length);
  if (ends.length === 0) return [];
  if (ends.length === 1) return [unit];
  const segments: string[] = [];
  let start = 0;
  ends.forEach((end, index) => {
    const stop = index === ends.length - 1 ? unit.length : end;
    const segment = unit
      .slice(start, stop)
      .replace(/^[\s,;]+/, "")
      .replace(/[\s,;]+$/, "");
    if (segment) segments.push(segment);
    start = stop;
  });
  return segments;
}

/**
 * "Test your X" is always a test. "Test X" counts only when X is Talent or a skill of this
 * system, so ordinary words such as "test the rope" are left alone. Quoted speech and
 * "test your skills" are never a test. A plain "at -2" is kept as the modifier. P38: "Test A or
 * Test B (your choice)" is one test with two skills, and "(with a +1 bonus if you have the keyword
 * X)" or "with a +1 bonus for each of the following keywords: X, Y and Z" are keyword bonuses. Other
 * modifiers cannot be stored yet. `end` is where the test's own words stop.
 */
function findTest(
  unit: string,
  system: SystemDef,
): {
  skill: string;
  orSkill: string;
  bonuses: DraftKeywordBonus[];
  unknownSkill: boolean;
  modifier: string;
  unstorable: boolean;
  count: number;
  at: number;
  end: number;
  rest: string;
} | null {
  const named = [...withoutSpeech(unit).matchAll(/\btest (your )?([A-Za-z]+)/gi)].filter((found) => {
    const word = found[2]?.toLowerCase() ?? "";
    if (word === "skills" || word === "skill") return false;
    return Boolean(found[1]) || word === "talent" || system.skills.some((entry) => entry.label.toLowerCase() === word);
  });
  const match = named[0];
  const word = match?.[2]?.toLowerCase();
  if (!match || !word) return null;
  const known = system.skills.find((entry) => entry.label.toLowerCase() === word);
  const talent = word === "talent";
  const start = (match.index ?? 0) + match[0].length;
  let rest = unit.slice(start);
  // P38: "Test Search or Test Larceny (your choice)" is one test the player picks a skill for.
  let orSkill = "";
  let merged = 0;
  const either = known ? OR_TEST.exec(rest) : null;
  const second = either?.[1] ? system.skills.find((entry) => entry.label.toLowerCase() === either[1]?.toLowerCase()) : undefined;
  if (either && second && second.id !== known?.id) {
    orSkill = second.id;
    merged = 1;
    rest = rest.slice(either[0].length);
  }
  const plain = /^\s*\(?\s*at\s*([−+-]\s*\d+)\b\s*\)?/i.exec(rest);
  let after = plain ? rest.slice(plain[0].length) : rest;
  const modifier = plain?.[1] ? normalizePenalty(plain[1].replace(/\s+/g, "")) : "";
  const bonuses: DraftKeywordBonus[] = [];
  const one = BONUS_ONE.exec(after);
  const each = one ? null : BONUS_EACH.exec(after);
  if (one?.[1] && one[2]) {
    bonuses.push({ label: one[2], amount: Number(one[1]) });
    after = after.slice(one[0].length);
  } else if (each?.[1] && each[2]) {
    for (const label of each[2].split(/\s*,\s*|\s+and\s+/).map((entry) => entry.replace(/^and\s+/, "").trim()).filter(Boolean)) {
      bonuses.push({ label, amount: Number(each[1]) });
    }
    after = after.slice(each[0].length);
  }
  const unstorable = (Boolean(plain) && !modifier) || /^\s*,?\s*\(?\s*(?:at\s*[−+-]?\s*\d|with\b)/i.test(after);
  // "Test A, and later Test B", or "Test Swimming twice", is more than one test.
  const count = named.length - merged + (/^\s*twice\b/i.test(after) ? 1 : 0);
  return {
    skill: known?.id ?? "",
    orSkill,
    bonuses,
    unknownSkill: !known && !talent,
    modifier,
    unstorable,
    count,
    at: match.index ?? 0,
    end: unit.length - after.length,
    rest: after,
  };
}

/** Blank out quoted speech, keeping positions, so "'Let's test your skills!' it says" is not a test. */
function withoutSpeech(unit: string): string {
  return unit.replace(/(^|[\s(])(['‘“].+?[.!?,]['’”])(?=\s|$)/g, (_all, lead: string, quote: string) => lead + " ".repeat(quote.length));
}

function countValue(raw: string): string {
  const word = NUMBER_WORDS.indexOf(raw.toLowerCase());
  return word >= 0 ? String(word) : raw;
}

function passageText(lines: readonly string[]): string {
  const paragraphs: string[] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (!line.trim()) {
      if (current.length > 0) paragraphs.push(current.join(" "));
      current = [];
      continue;
    }
    current.push(line.trim());
  }
  if (current.length > 0) paragraphs.push(current.join(" "));
  return paragraphs.join("\n\n");
}

function passageBody(passage: string): string[] | null {
  const parts = passage
    .split(/\n\n+/)
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    // P39: a paragraph longer than the format holds is split between sentences, so a long passage never blocks the import.
    .flatMap((part) => splitLong(part, 2000));
  if (parts.length < 1 || parts.length > 12) return null;
  if (parts.some((part) => part.length > 2000 || [...part].some((char) => char.charCodeAt(0) < 32))) return null;
  return parts;
}

/** Splits a paragraph between sentences into pieces of at most `max` characters. A sentence longer than that stays whole. */
function splitLong(part: string, max: number): string[] {
  if (part.length <= max) return [part];
  const pieces: string[] = [];
  let current = "";
  for (const sentence of part.split(/(?<=[.!?]['"’”)]*)\s+/)) {
    const next = current ? `${current} ${sentence}` : sentence;
    if (next.length > max && current) {
      pieces.push(current);
      current = sentence;
    } else current = next;
  }
  if (current) pieces.push(current);
  return pieces;
}

function normalizePenalty(raw: string): string {
  const trimmed = raw.trim().replaceAll("−", "-");
  if (!/^[+-]?\d+$/.test(trimmed)) return "";
  if (trimmed.startsWith("+")) return `+${trimmed.slice(1)}`;
  const digits = trimmed.replace(/^-/, "");
  return digits === "0" ? "0" : `−${digits}`;
}

function validRounds(value: string): boolean {
  return /^[1-9]$/.test(value) || value === "10" || value === "11" || value === "12";
}

function push(section: DraftSection | undefined, flag: string): void {
  if (!section || section.flags.includes(flag)) return;
  section.flags.push(flag);
}

function clip(value: string, max: number): string {
  return clean(value, max);
}

function clean(value: string, max: number): string {
  const text = [...value].filter((char) => char.charCodeAt(0) >= 32).join("").trim();
  return text.length <= max ? text : text.slice(0, max);
}
