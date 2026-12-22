export type RuleStatus = "in-app" | "not-yet";

export interface RuleLine {
  text: string;
  /** Rules-chapter page, not a book section. */
  page: string;
  status: RuleStatus;
}

export interface RuleSection {
  id: string;
  title: string;
  lines: RuleLine[];
}

export const rulesCredit = "GNAT core rules by David M. Donachie, CC BY-SA 4.0";

/**
 * Short summary in this app's words. Pages are the rules chapter cited by the audit.
 * Book prose is not included.
 */
export const rulesSummary: readonly RuleSection[] = [
  {
    id: "stats",
    title: "Stats",
    lines: [
      {
        text: "The stats are Talent, Vitality, and Fortune. A new character starts at Talent 9, Vitality 3, and Fortune 3.",
        page: "p. 6",
        status: "in-app",
      },
      {
        text: "Creation also includes a weapon, a shield only with a one-handed weapon, and up to three trades of one Talent for one extra basic skill.",
        page: "p. 6",
        status: "in-app",
      },
    ],
  },
  {
    id: "skills",
    title: "Skills",
    lines: [
      {
        text: "The ten skills are Climbing, Diplomacy, Larceny, Linguistics, Naturalist, Occult, Search, Stealth, Swimming, and Tracking.",
        page: "pp. 7–8",
        status: "in-app",
      },
      {
        text: "On a test that names a skill, a basic skill you have is +2. A skill you lack is −2.",
        page: "pp. 7–8",
        status: "in-app",
      },
      {
        text: "An advanced skill can have a larger bonus. Lacking that skill is still −2.",
        page: "pp. 7–8",
        status: "not-yet",
      },
    ],
  },
  {
    id: "tests",
    title: "Tests",
    lines: [
      {
        text: "Roll 2d6. The roll succeeds when the total is at or under Talent after modifiers. Modifiers change the target, not the dice.",
        page: "p. 7",
        status: "in-app",
      },
      {
        text: "A natural double 1 always succeeds. A natural double 6 always fails.",
        page: "p. 7",
        status: "in-app",
      },
      {
        text: "Restored Talent cannot pass its maximum. Talent does not go below 2.",
        page: "p. 7",
        // P41: lost Talent stops at 2, and nothing raises Talent past its maximum. P42: a restore on arrival
        // stops at the maximum and says so on Changed here.
        status: "in-app",
      },
      {
        // P49: Cast <Spell> (2d6 ≤ 10), with a Fortune re-roll; Keep is disabled at 1 Vitality.
        text: "Casting a spell is a roll against 10, not Talent. Success uses the spell up. On a fail, destroy the spell without effect, or take one Wound that ignores armour and keep it.",
        page: "p. 9",
        status: "in-app",
      },
      {
        // P49: Heal on the Character sheet; Invulnerability after a lost round; Fireball on group fights.
        text: "Heal restores one Vitality. Invulnerability takes back the Wound of a lost fight round. Fireball wins a round against a group.",
        page: "p. 9",
        status: "in-app",
      },
    ],
  },
  {
    id: "fortune",
    title: "Fortune",
    lines: [
      {
        text: "Spend 1 Fortune after a roll to reroll one die. You may spend again, and Fortune comes after other rerolls.",
        page: "pp. 8–9",
        // P47: also on a Roll one die card, before its result is applied. P48: and on a die-table card, until a way on is taken.
        status: "in-app",
      },
      {
        text: "Fortune does not return by itself. An award of one or more XP gives one Fortune, not one per point. The cap is 3.",
        page: "pp. 8–9",
        status: "not-yet",
      },
    ],
  },
  {
    id: "combat",
    title: "Combat and wounds",
    lines: [
      {
        text: "A Wound reduces Vitality by one. Vitality at zero ends the adventure, unless that passage says otherwise.",
        page: "p. 8",
        status: "in-app",
      },
      {
        text: "Each fight round is a Talent test at the stated penalty. A failed round is one Wound. Finish the rounds and still be standing to win.",
        page: "p. 10",
        status: "in-app",
      },
      {
        text: "Win the fight and the way on opens, with any tick the section gives you. A section the app cannot run is played by hand, and you change your sheet yourself.",
        page: "p. 10",
        status: "in-app",
      },
      {
        text: "With Advantage you may re-roll any one die once per round, after any other re-rolls, and must take the second result.",
        page: "pp. 10–11",
        status: "in-app",
      },
      {
        text: "With Disadvantage you must re-roll the first 1 or 2 you roll each round when fighting, and take the second result. Having both Advantage and Disadvantage cancels them.",
        page: "pp. 10–11",
        status: "in-app",
      },
      {
        text: "A two-handed weapon re-rolls the first 6 you roll each fight round, and you must take the second result.",
        page: "pp. 10–11",
        status: "in-app",
      },
      {
        text: "A fumble adds one Wound only when that round already causes one.",
        page: "p. 10",
        status: "not-yet",
      },
      {
        // P44: Weapon None shows −1 on every fight round until a weapon is on the sheet.
        text: "Fighting unarmed is an extra −1.",
        page: "pp. 10–11",
        status: "in-app",
      },
      {
        text: "A shield lowers the combat penalty by 1, or by 2 against more than one opponent.",
        page: "pp. 10–11",
        status: "not-yet",
      },
      {
        text: "Light, Medium, and Heavy armour have protection 1, 2, and 3. You may ignore that many individual wounds in an adventure. It is not subtracted every round.",
        page: "p. 11",
        // P43: set on the Full sheet; each Wound armour can ignore has Ignore this Wound with armour, and a
        // repair restores the protection.
        status: "in-app",
      },
    ],
  },
  {
    id: "equipment",
    title: "Equipment",
    lines: [
      {
        text: "The sheet can list ordinary items, and gold is a number in the coin pouch.",
        page: "p. 12",
        status: "in-app",
      },
      {
        // P44: Items here and Make room enforce the limit on every Take, Pick up and purchase. Follow-up 1: a Buy
        // over the limit has its own Make room button, as Take and Pick up do.
        text: "Ordinary items are not counted against a limit. The coin pouch has no capacity. Heavy items, including every weapon, shield, and armour, are limited to twice maximum Vitality.",
        page: "p. 12",
        status: "in-app",
      },
      {
        // P44: Buy and sell here sells treasure at its stated value; treasure is its own list on the sheet.
        // Follow-up 1: an ending's shop and sale are kept, so they play too.
        text: "Treasure is sold where the book allows and is not spent as coins.",
        page: "p. 12",
        status: "in-app",
      },
      {
        text: "When several items give a bonus to one skill, only the highest counts.",
        page: "p. 12",
        status: "not-yet",
      },
    ],
  },
  {
    id: "xp",
    title: "XP",
    lines: [
      {
        text: "One Talent costs your current Talent in XP. One Vitality costs twice your current Vitality. A new basic skill costs 2 XP. Raising a skill costs its current bonus in XP.",
        page: "p. 13",
        status: "not-yet",
      },
      {
        text: "You spend XP between adventures or at a Rest. Raising a damaged stat raises the maximum only. No overall Talent or Vitality cap is stated.",
        page: "p. 13",
        status: "not-yet",
      },
    ],
  },
];
