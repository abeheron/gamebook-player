import rawBook from "../../tests/fixtures/lantern-stair.json";
import rawGlade from "../../tests/fixtures/p32-glade.json";
import rawRavine from "../../tests/fixtures/p33-ravine.json";
import rawMarsh from "../../tests/fixtures/p35-marsh.json";
import rawP37 from "../../tests/fixtures/p37-marsh.json";
import rawP38 from "../../tests/fixtures/p38-marsh.json";
import rawP39 from "../../tests/fixtures/p39-marsh.json";
import rawP40 from "../../tests/fixtures/p40-marsh.json";
import rawP41 from "../../tests/fixtures/p41-marsh.json";
import rawP42 from "../../tests/fixtures/p42-marsh.json";
import rawP43 from "../../tests/fixtures/p43-marsh.json";
import rawP44 from "../../tests/fixtures/p44-marsh.json";
import rawP47 from "../../tests/fixtures/p47-marsh.json";
import rawP48 from "../../tests/fixtures/p48-marsh.json";
import rawP49 from "../../tests/fixtures/p49-marsh.json";
import rawP50 from "../../tests/fixtures/p50-marsh.json";
import { gnatDemoSystem } from "../systems/gnat";
import { validateBook } from "./validate";

export const demoSystem = gnatDemoSystem;
export const demoBook = validateBook(rawBook, demoSystem);
/** Hidden P32 test fixture: original sample text, a Naturalist test with plain choices beside it. */
export const gladeBook = validateBook(rawGlade, demoSystem);
/** Hidden P33 test fixture: original sample text, a fight with no losing section, so a loss is game over. */
export const ravineBook = validateBook(rawRavine, demoSystem);
/**
 * Hidden P35 test fixture: original sample text, tests before fights, Advantage, Disadvantage with
 * boxes to tick, a skippable test, a bargain, a pass that skips the fight, and a cancel.
 */
export const marshBook = validateBook(rawMarsh, demoSystem);
/**
 * Hidden P37 test fixture: original sample text (The Salt Marsh, P37 edition). A fight win that ticks a
 * box, a keyword-gated choice, a keyword skip and a ticked-box enter jump, an option hidden once a keyword
 * is set, and a test Wound that takes Vitality to 0.
 */
export const p37Book = validateBook(rawP37, demoSystem);
/**
 * Hidden P38 test fixture: original sample text (The Salt Marsh, P38 edition). Tests started from a
 * choice (§110, §115, §150), a way out once every test has failed (§115), a test with two skills to pick
 * from (§120, §150), keyword bonuses (§130, §140, §150), and a choice test whose stay-here fail takes 3
 * Vitality, so the hero's Vitality 3 goes to 0 (§160, Jump the gap). The landing (§100) links to each, and
 * to the cottages that give Reed-mark (§101) and Ferry-pass (§102). Salt-friend cannot be gained here.
 */
export const p38Book = validateBook(rawP38, demoSystem);
/**
 * Hidden P39 test fixture: original sample text (The Salt Marsh, P39 edition). Manual sections (§210,
 * §220 with a keyword line, §230), fights whose win opens the choices (§240, and §250 with a keyword
 * bonus), an ending (§260) and back matter (§270). The landing (§200) links to each; two of its options
 * give Reed-mark and Salt-friend on the way.
 */
export const p39Book = validateBook(rawP39, demoSystem);
/**
 * Hidden P40 test fixture: original sample text (The Salt Marsh, P40 edition). Ordered enter checks: §280
 * (Lantern-bearer, then the Net-mender box, else tick it and read on), §320 (Spring-tide, then the
 * Well-keeper box, with a choice to the same section as the box check) and §340 (Crypt-sign, then the
 * Sentinel box, on a fight section whose win ticks the box). The landing (§300) links to each, with options
 * that give each keyword or tick the Sentinel box on the way, and a multi-use Eel-trap box.
 */
export const p40Book = validateBook(rawP40, demoSystem);
/**
 * Hidden P41 test fixture: original sample text (The Salt Marsh, P41 edition). Gold paid on arrival with an
 * offered haggle (§360, §370 with the Storm-cutlass), a price the player cannot pay yet (§362), a Talent drain
 * on a failed test (§366), a charge bigger than the pouch (§358), a ferry fare skipped by a keyword check
 * (§365) and a small wage (§356). The landing (§355) links to each.
 */
export const p41Book = validateBook(rawP41, demoSystem);
/**
 * Hidden P42 test fixture: original sample text (The Salt Marsh, P42 edition). A Talent and Vitality loss on
 * arrival that the floor cuts short (§380, after the fever-pools §392), a Talent test whose fail costs Talent
 * as the player takes the turn (§382 → §383), a fight whose first Wound also takes Talent (§385), a lasting
 * loss Not applied yet with Adjust your sheet (§387), and a restore at the maximum (§390, after the bramble
 * slope §394). The causeway post (§384) links to each.
 */
export const p42Book = validateBook(rawP42, demoSystem);
/**
 * Hidden P43 test fixture: original sample text (The Salt Marsh, P43 edition). Armour damaged on arrival
 * (§400), a test whose fail is a Wound armour can ignore (§401 → §402), Pay here with a limit (§403), a repair
 * only for Light or Medium (§404), a restore to the maximum (§405), a lasting change that ends at the yard
 * door (§406 → §407) and one that ends by hand (§412), a test for each Wound in a fight (§408), a fight whose
 * first Wound ends it (§409 → §410 or §411), and a series test with a spell box (§413). The tide-post (§414)
 * links to each.
 */
export const p43Book = validateBook(rawP43, demoSystem);
/**
 * Hidden P44 test fixture: original sample text (The Salt Marsh, P44 edition). The hero packs to the heavy limit
 * (§440), then the quay (§441) and the marsh gate (§442) link to: Eat here (§415), a meal on arrival (§416), item
 * gates (§417 → §418, §419, §420), a lost weapon (§421) and a fight with none (§422), a test with a modifier per
 * heavy item (§423), a shop that buys treasure (§424), gifts and an optional find (§425), a weapon bought (§426),
 * a bow-or-spell obstacle before a fight (§428), a heavy gift (§430), an egg the rope drags (§432 → §434, Pick up
 * again), a rope (§435), a lower maximum Vitality (§436), a loss (§437), an either-or loss (§438) and an
 * either-or find (§439).
 */
export const p44Book = validateBook(rawP44, demoSystem);
/**
 * Hidden P47 test fixture: original sample text (The Salt Marsh, P47 edition). A die roll whose cases change a
 * stat (§471: 1–3 Talent −1, 4–6 Vitality +1), with a ditch that costs 1 Vitality (§472) and reeds that take
 * Talent to its floor (§473). The orchard wall (§470) links to each.
 */
export const p47Book = validateBook(rawP47, demoSystem);
export const p48Book = validateBook(rawP48, demoSystem);
/**
 * Hidden P49 test fixture: original sample text (The Salt Marsh, P49 edition). Spells found (§491 Heal spell and the
 * Feather ring with one charge, §492 Flight and Fireball) and bought once (§493 Invulnerability); a climb or Flight
 * (§494) and a climb tried again (§496); a Flight choice (§497); a flight fight (§498), a group fight (§499) and a fight
 * with no magic (§500). The heron shrine (§490) links to each.
 */
export const p49Book = validateBook(rawP49, demoSystem);
/**
 * Hidden P50 test fixture: original sample text (The Salt Marsh, P50 edition). The assault value set (§502), lowered
 * (§503, §504), and read by four fights: below 0 (§506 +1, §508 +2), either side of 0 (§507 +1) and above 0 (§509).
 * Checkers with a stake (§511) and with none (§513, where a pouch can run dry), and a toll (§512) that costs 8 gold.
 * The shingle bank (§501) and the taproom (§510) link to each.
 */
export const p50Book = validateBook(rawP50, demoSystem);

/**
 * Opens The Salt Marsh, P37 edition (original sample text), with the P32 hero (Climbing and Naturalist +2,
 * Talent 9, Vitality 3) (P37). §12 is a fight whose win ticks Eel-path. §20 has a choice that needs the
 * keyword Reed-mark (from §5). §30 skips to §90 with Reed-mark; §18 jumps to §90 once its Boardwalk box is
 * ticked. On §1, Wait for the ferryman is hidden once you have Reed-mark. §40's fail takes 3 Vitality.
 * Not linked anywhere.
 */
export const P37_FIXTURE_URL = "/?fixture=p37";
