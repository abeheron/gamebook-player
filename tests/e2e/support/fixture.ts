/**
 * Opens the app with the hidden test hero (Climbing and Linguistics +2, Talent 9) on the start section.
 * The query is not linked anywhere in the app. Players always go through character creation.
 * A reload keeps the query, and an existing save still wins over the fixture.
 */
export const FIXTURE_URL = "/?fixture=demo";

/**
 * Opens The Mist Glade (original sample text) with a hidden hero who has Climbing and Naturalist +2
 * and Talent 9, on a section with a Naturalist test and plain choices beside it (P32). Not linked anywhere.
 */
export const P32_FIXTURE_URL = "/?fixture=p32";

/**
 * Opens The Ash Ravine (original sample text) with the hidden ready-made hero (Talent 9, Vitality 3) (P33).
 * §5 is a three-round fight with no losing section, so a loss is game over. §9 is a fight that does have one,
 * and §17 is a test whose fail costs 3 Vitality. Not linked anywhere.
 */
export const P33_FIXTURE_URL = "/?fixture=p33";

/**
 * Opens The Salt Marsh (original sample text) with a hidden hero who has Climbing and Swimming +2,
 * Talent 9, Vitality 3, and a one-handed weapon (P35): tests before fights, Advantage, Disadvantage
 * with boxes to tick, a skippable test, a bargain, a pass that skips the fight, and a cancel. Not linked anywhere.
 */
export const P35_FIXTURE_URL = "/?fixture=p35";

/**
 * Opens The Salt Marsh, P37 edition (original sample text), with the P32 hero (Climbing and Naturalist +2,
 * Talent 9, Vitality 3) (P37): a fight win that ticks Eel-path (§12), a choice that needs Reed-mark (§20),
 * a keyword skip (§30 → §90) and a ticked-box jump (§18 → §90), a choice hidden once Reed-mark is set (§1),
 * and a test whose fail takes 3 Vitality (§40). Not linked anywhere.
 */
export const P37_FIXTURE_URL = "/?fixture=p37";

/**
 * Opens The Salt Marsh, P38 edition (original sample text), on the landing (§100), with a hero who has
 * Search and Linguistics +2, Talent 9 and Fortune 3 (P38). From the landing: §110 and §115 (tests started
 * from a choice, §115 with a way out after both fail), §120 (Larceny or Search), §130 and §140 (keyword
 * bonuses), §150 (all three) and §160 (Take the eastern boardwalk: a choice test, Jump the gap, Test
 * Climbing at 7, whose fail stays on §160 and takes 3 Vitality, so the hero's Vitality 3 goes to 0).
 * Without any keyword by default: §101 gives Reed-mark and §102 gives Ferry-pass, each returning to the
 * landing. Not linked anywhere.
 */
export const P38_FIXTURE_URL = "/?fixture=p38";

/**
 * Opens The Salt Marsh, P39 edition (original sample text), on the landing (§200), with the P35 hero
 * (Climbing and Swimming +2, Talent 9, Vitality 3, 10 gp) (P39). From the landing: Manual sections §210,
 * §220 (a line that asks for Reed-mark) and §230; fights whose win opens the choices, §240 and §250 (−3,
 * −2 with Salt-friend); and the You won ending, §260. "Let the reed-cutter mark your hand" gives Reed-mark
 * on the way to §220, and "Share the dog-keeper's fire" gives Salt-friend on the way to §250. §270 is back
 * matter, never offered. Not linked anywhere.
 */
export const P39_FIXTURE_URL = "/?fixture=p39";

/**
 * Opens The Salt Marsh, P40 edition (original sample text), on the landing (§300), with the P35 hero
 * (Talent 9, Vitality 3) (P40). §280 checks Lantern-bearer (→ §290), then the Net-mender box (→ §291),
 * else ticks the box and reads on; §320 checks Spring-tide (→ §330), then the Well-keeper box (→ §331, also
 * the target of one of its choices); §340 checks Crypt-sign (→ §350), then the Sentinel box (→ §351), on a
 * fight section. Landing options give each keyword, tick the Sentinel box, or tick the multi-use Eel-trap.
 * Not linked anywhere.
 */
export const P40_FIXTURE_URL = "/?fixture=p40";

/**
 * Opens The Salt Marsh, P41 edition (original sample text), on the landing (§355), with a hero who has
 * Diplomacy and Occult +2, Talent 9, Fortune 3 and 10 gp (P41). §360 pays 12 on arrival with an offered
 * haggle for 3; §356 pays 2; §362 asks 20 for the punt; §366 is a Test Occult whose fail drains one Talent
 * (the fever-smoke option arrives with Talent 2); §370 pays 5 and 30 and gives the Storm-cutlass, with a
 * haggle for 5; §358 charges 20, all the pouch holds if less; §365 charges 3 unless you have Well-paid.
 * Not linked anywhere.
 */
export const P41_FIXTURE_URL = "/?fixture=p41";

/**
 * Opens The Salt Marsh, P42 edition (original sample text), on the causeway post (§384), with a hero who has
 * Climbing and Diplomacy +2, Talent 9, Vitality 3, Fortune 3 and 10 gp (P42). §380 takes 2 Talent and 1
 * Vitality on arrival (after the fever-pools, §392, Talent 3 meets the floor); §382 is a Talent test whose
 * fail takes 1 Talent as the player turns to §383; §385 is a two-round fight whose first Wound also takes 1
 * Talent (win → §386); §387 takes 1 Talent until you leave by the stair, Not applied yet; §390 restores 1
 * Talent and 1 Vitality (after the bramble slope, §394, Vitality is 2). Not linked anywhere.
 */
export const P42_FIXTURE_URL = "/?fixture=p42";

/**
 * Opens The Salt Marsh, P43 edition (original sample text), on the tide-post (§414), with a hero who has
 * Climbing and Swimming, Talent 9, Vitality 3, Fortune 3, 10 gp and no armour (set it on the Full sheet). §400
 * damages armour on arrival; §401 is a Talent test whose fail is a Wound armour can ignore; §403 is Pay here;
 * §404 repairs Light or Medium armour for 30 gold; §405 restores to the maximum; §406 takes 1 Talent until you
 * leave by the yard door (§407); §408 is a fight with a test for each Wound; §409's first Wound ends the fight;
 * §413 is Test Swimming twice. Not linked anywhere.
 */
export const P43_FIXTURE_URL = "/?fixture=p43";

/**
 * Opens The Salt Marsh, P44 edition (original sample text), on its packing section (§440), with the P43 hero
 * plus a shield and 12 gold (P44). Packing adds light armour, a lantern and a barrel of salt, so the hero carries
 * 6 of 6 heavy items. The quay (§441) and the marsh gate (§442) link to every P44 shape. Not linked anywhere.
 */
export const P44_FIXTURE_URL = "/?fixture=p44";

/**
 * Opens The Salt Marsh, P47 edition (original sample text), on its orchard wall (§470), with the P43 hero (Talent 9,
 * Vitality 3, Fortune 3) (P47). §471 is a die roll: 1–3 Talent −1, 4–6 Vitality +1. §472 costs 1 Vitality and §473
 * takes Talent to its floor of 2; both lead back to the wall. Not linked anywhere.
 */
export const P47_FIXTURE_URL = "/?fixture=p47";

/**
 * Opens The Salt Marsh, P48 edition (original sample text), with the P43 hero on its fork in the dyke (§480) (P48):
 * a two-dice table (§481), a one-die table after an arrival keyword (§482), a Talent test then a die table (§483),
 * a fight then a die table (§484), and a choice line that grants a keyword (§485). Not linked anywhere.
 */
export const P48_FIXTURE_URL = "/?fixture=p48";

/**
 * Opens The Salt Marsh, P49 edition (original sample text), with the P43 hero (Climbing and Swimming +2, Talent 9,
 * Vitality 3, Fortune 3, 10 gp, no spells) on its heron shrine (§490) (P49). §491 gives a Heal spell and a Feather
 * ring with one charge; §492 a Flight spell and a Fireball spell; §493 sells an Invulnerability spell once for 5 gp.
 * §494 is Test Climbing or cast Flight (one climb); §496 a climb tried again, −1 Talent each fail; §497 a choice that
 * needs Flight; §498 a flight fight with Disadvantage; §499 a two-round group fight at −3; §500 a fight with no
 * magic. Not linked anywhere.
 */
export const P49_FIXTURE_URL = "/?fixture=p49";

/**
 * Opens The Salt Marsh, P50 edition (original sample text), with the P43 hero and 20 gp on its shingle bank (§501)
 * (P50). §502 sets the assault value to 0; §503 and §504 lower it by 2. §506 (below, +1), §507 (signed, +1), §508
 * (below, +2) and §509 (above, two rounds) are the fights. §510 is the taproom: checkers for a stake of 10 (§511), a
 * toll of 8 gold (§512), and checkers with no stake (§513). Not linked anywhere.
 */
export const P50_FIXTURE_URL = "/?fixture=p50";
