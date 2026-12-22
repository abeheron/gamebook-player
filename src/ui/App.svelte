<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { demoBook, demoSystem, gladeBook, marshBook, p37Book, p38Book, p39Book, p40Book, p41Book, p42Book, p43Book, p44Book, p47Book, p48Book, p49Book, p50Book, ravineBook } from "../format/demo";
  import { exploredSections } from "../format/import-book";
  import type { ArmourKind, Book, Character, Condition, Effect, GameState, Illustration, RollRecord, SheetBase, Session, TestDef } from "../format/types";
  import { fixtureCharacter, gladeCharacter, marshCharacter, p38Character, p41Character, p42Character, p43Character, p44Character, p50Character } from "../engine/creation";
  import { ARMOUR_LABEL, effectiveStat } from "../engine/armour";
  import { applyDieRoll, dieRollApplied, dieRollCase, dieRollHere, rerollDieRollDie, rollDieRollDie, selectDieRollDie } from "../engine/rules";
  import { dieTableBand, dieTableChoiceOpen, dieTableHere, dieTableReady, dieTableTotal, rerollDieTableDie, rollDieTable, selectDieTableDie } from "../engine/rules";
  import { dieTableWhy } from "./wording";
  import { dieCaseFaces, dieCaseGives, dieCaseLine, dieRollTopic, dieRollWhy } from "./wording";
  import { retryRepeatableTest, arrivalArmourWounds, armourLocked, fightWoundEnded, liveEffects, offerBlocks, payOffer, rerollSeriesDie, resultBranch, rollSeries, rollWoundTest, selectSeriesDie, seriesDone, seriesRollsNeeded, setArmour, setLastingOff, tickCast, toggleArrivalWound, toggleFinalRoundArmour, toggleRoundArmour, toggleTestWound, woundChoiceOpen } from "../engine/rules";
  import { armourToggles, liveReported, resultBlocks, type LiveBlock, type LiveSheet } from "./live-result";
  import LiveResult from "./LiveResult.svelte";
  import PayHere from "./PayHere.svelte";
  import ItemsHere from "./ItemsHere.svelte";
  import DieRollCard from "./DieRollCard.svelte";
  import DieTableCard from "./DieTableCard.svelte";
  import SpellCast from "./SpellCast.svelte";
  import type { SpellCastView } from "./spell-view";
  import type { SpellCastContext, SpellKind } from "../format/types";
  import {
    ALREADY_TRIED,
    NO_MAGIC,
    SPELL_LABELS,
    castSpell,
    castWhy,
    featherRingCharges,
    featherRingOpen,
    hasSpell,
    invulnerableRound,
    isNoMagicCombat,
    rerollCastDie,
    resolveFailedCast,
    selectCastDie,
    spellCastHere,
    spellKindOf,
    spellSucceededHere,
    spellTriedHere,
    useFeatherRing,
  } from "../engine/spells";
  import { spellCastPending } from "../engine/state";
  import { missingSpell } from "./spell-view";
  import MakeRoom from "./MakeRoom.svelte";
  import DealWith from "./DealWith.svelte";
  import { countOf, dropsHere, dropThing, dropWeight, eatBlocks, eatRation, heavyCarried, loseOne, loseOpen, pickUp, roomNeeded, takeBlock, takeRow, treasureHeld, useWeapon, waysOnBlock, addedWeight } from "../engine/items";
  import { flagNoWeapon, noWeaponPenalty, obstacleCleared, obstacleFight, offerItem, rollObstacle, sellTreasure } from "../engine/rules";
  import { ateLine, boughtLine, buyGives, sellGives, dragLine, offerButton, withPrice, dropLine, EAT_BUTTON, EAT_TITLE, EATEN_BUTTON, eatWhy, droppedAtLine, heldSummary, isItemGate, ITEMS_HERE_NOTE, ITEMS_HERE_TITLE, lastingTakeText, LOSE_FIRST, LOSE_NOTE, LOSE_TITLE, loseLine, makeRoomNote, makeRoomTitle, needsSummary, overLimitReason, partsReason, PICK_UP_TITLE, roomReason, routeFacts, routeReason, shopNote, shopTitle, soldLine, TAKE_FIRST, takeGives, takeLine, takeName, weightTag } from "./items-wording";
  import { DEV_BAR_TAIL, devModeOn, flaggedLine, readFlags, sheetSnapshot, writeFlags, type DevFlag } from "./dev-flags";
  import SeriesCard from "./SeriesCard.svelte";
  import CheckersCard from "./CheckersCard.svelte";
  import { CHECKERS_ROLL, checkersCanPlay, checkersChoiceOpen, checkersHere, checkersRefused, playCheckers, rerollCheckersDie, selectCheckersDie } from "../engine/checkers";
  import { assaultNote, checkersResultLine, refusalLine } from "./checkers-wording";
  import { choiceTests, failedChoiceTests } from "../engine/launched";
  import { keywordTerms, targetParts, usedSkill } from "../engine/target";
  import { autoRerolledDie, edgeNow, fightFor, fightLocked, fightTestResult } from "../engine/fight-edge";
  import { canRestore } from "../engine/restore";
  import { applyEffects, conditionHolds, initialSession } from "../engine/state";
  import { tickLabel, acceptTest, adjustSheet, adventureOver, adventureWon, choicesOpen, fightWon, sheetBounds, sheetValue, type SheetValue, choose, combatRoundStart, currentSection, endedBy, holdTestRoll, keywordLabel, multiTicks, rerollCombatDie, rerollFinalRound, rerollTestDie, rollChoiceTest, rollCombatRound, selectTestDie, skipTest, startChoiceTest, startSession, takeJump, tickFightBox, undo, withSkips, woundHeld, type SkipMode } from "../engine/rules";
  import { BEFORE_WIN_WHY, fightKeywordLine, outcomeLabel, rerollOrder, skippedLine, stake, waitingLine, WON_LEAD } from "./fight-wording";
  import { skillAdjustment } from "../engine/skills";
  import { playDiceSound, stopDiceSound } from "./dice-audio";
  import { DICE_PREFS_KEY, parseStoredPrefs, resolveDicePrefs, withIllustration, withPref, withSkipMode, type IllustrationMode, type StoredDicePrefs } from "./dice-prefs";
  import { canStartRoll, stayHint } from "./skill-test";
  import { detectRuntime } from "../platform/runtime";
  import { createIndexedDbStore } from "../storage/indexeddb";
  import { migrateSave } from "../storage/migrate";
  import { SAVE_VERSION, type SaveRecord } from "../storage/types";
  import Choices from "./Choices.svelte";
  import Reason from "./Reason.svelte";
  import Combat from "./Combat.svelte";
  import Creation from "./Creation.svelte";
  import GameOver from "./GameOver.svelte";
  import Manual from "./Manual.svelte";
  import YouWon from "./YouWon.svelte";
  import IllustrationViewer from "./IllustrationViewer.svelte";
  import Reader from "./Reader.svelte";
  import Library from "./Library.svelte";
  import Log from "./Log.svelte";
  import Rules from "./Rules.svelte";
  import Sheet from "./Sheet.svelte";
  import SkillTest from "./SkillTest.svelte";
  import { formatSaveClock, noteKind, readSaveHook, SAVING_DELAY_MS, type SettledSave } from "./save-status";
  import { assaultChange, formulaText, liveChangeLine, offerEffect, offerGives, offerWhy, paidLine, thenLine, woundLine, WON_UNHURT_WHY, WOUND_ENDED_WHY, type ChangedContext } from "./wording";
  import { allFailedReason, blockedBecause, FAILED_TEST_WHY, FIGHT_OVER_WHY, formulaTerms, gameOverLine, keywordBonusLine, missingKeywordReason, mustGoReason, PICK_TEST_HINT, plainReason, resultTerms, rolledWithLine, sectionTitle, skippedNote, statLabel, testName, testOptionLabel, ticksOnSection, woundHeldHint, woundOverLine, WOUND_HELD_STAKE, WOUND_OVER_WHY, askLine, ADVANTAGE_NOT_APPLIED, changedLine, changedTerms, DIE_TABLE_LINE, goldReason, stakesLine, moveOnStakesLine, byHandLine, firstWoundStakes, firstWoundLine, lowerWhy, MANUAL_OVER_WHY, raiseWhy, wonLine, type ReasonText } from "./wording";

  type ViewName = "read" | "sheet" | "test" | "log" | "rules" | "library" | "flags";
  type ViewMark = { view: ViewName; scroll: number };
  /** A fight round that ends the fight, held until the player continues. `base` is the state before that round. */
  type Arrival = { kind: "combat"; session: Session; base: GameState };
  /**
   * Loading reads the save. None means no book is in play, so only the Library and Rules open.
   * Create is the new-character screen, where nothing is saved. Play has a session from Begin or a save.
   */
  type Phase = "loading" | "none" | "create" | "play";
  const store = createIndexedDbStore();
  const runtime = detectRuntime();

  let book = $state(demoBook);
  let imported = $state<Book[]>([]);
  let otherSaves = $state<Record<string, SaveRecord | null>>({});
  let switching = $state(false);
  let session = $state(placeholder(demoBook));
  let phase = $state<Phase>("loading");
  const creating = $derived(phase === "create");
  const noBook = $derived(phase === "loading" || phase === "none");
  const bookLine = $derived(noBook ? "No book in play" : book.title);
  const UNLOCK_HINT = "Import or open a book to unlock";
  const CREATION_NOTE = "Other screens open after you begin.";
  const navItems: { view: ViewName; label: string; id: string; needsBook: boolean }[] = [
    { view: "read", label: "Read", id: "read", needsBook: true },
    { view: "sheet", label: "Character", id: "character", needsBook: true },
    { view: "test", label: "Test & fight", id: "test", needsBook: true },
    { view: "log", label: "Keywords & ticks", id: "keywords", needsBook: true },
    { view: "library", label: "Library", id: "library", needsBook: false },
    { view: "rules", label: "Rules", id: "rules", needsBook: false },
  ];
  let lockToast = $state("");
  let lockToastTimer = 0;

  /** Library and Rules lock only during creation; the rest also lock with no book in play. */
  function isLocked(item: { needsBook: boolean }): boolean {
    return creating || (item.needsBook && noBook);
  }

  /** A locked item never opens its screen. On the phone bar a tap shows why. */
  function onNav(item: (typeof navItems)[number], phone: boolean): void {
    if (!isLocked(item)) {
      show(item.view);
      return;
    }
    if (!phone) return;
    lockToast = creating ? CREATION_NOTE : UNLOCK_HINT;
    window.clearTimeout(lockToastTimer);
    lockToastTimer = window.setTimeout(() => (lockToast = ""), 4000);
  }
  let ready = $state(false);
  let saveError = $state("");
  let writes = Promise.resolve();
  let settled = $state<SettledSave>("idle");
  let writing = $state(false);
  let saveElapsed = $state(0);
  let saveClock = $state("");
  let saveCount = $state(0);
  let saveGeneration = 0;
  let savingTimer = 0;
  const saveKind = $derived(noteKind(settled, writing, saveElapsed));
  let view = $state<ViewName>("read");
  let history = $state<ViewMark[]>([]);
  let arrival = $state<Arrival | null>(null);
  let panelOpen = $state(false);
  let rollingIndexes = $state<number[]>([]);
  let combatSelected = $state<number | null>(null);
  let mainEl = $state<HTMLElement | null>(null);

  /**
   * P45: every row action button on the page (Items here, Lose one, Pick up again, Pay here / Buy here and Sell
   * rows, Make room Drop) shares one width: the widest visible label at its natural size, rounded up to a whole
   * pixel (at least 64px, from the CSS). Stored as --row-action-w on <html>; re-measured when the page changes.
   */
  $effect(() => {
    const selector = ".take-row > .btn, .pay-row .btn, .room-row .btn";
    const root = document.documentElement;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const buttons = [...document.querySelectorAll<HTMLElement>(selector)].filter((button) => button.getClientRects().length > 0);
        root.style.setProperty("--row-action-w", "max-content");
        let widest = 0;
        for (const button of buttons) widest = Math.max(widest, button.getBoundingClientRect().width);
        if (widest > 0) root.style.setProperty("--row-action-w", `${Math.ceil(widest)}px`);
        else root.style.removeProperty("--row-action-w");
      });
    };
    const observer = new MutationObserver(fit);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["disabled", "class"] });
    window.addEventListener("resize", fit);
    void document.fonts?.ready.then(fit);
    fit();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
      cancelAnimationFrame(frame);
      root.style.removeProperty("--row-action-w");
    };
  });
  let rollBusy = false;
  let commitBusy = false;
  let bookmarks = $state<string[]>([]);
  let diceRolling = $state(false);
  /** P47: the Roll one die card's die is the one moving. */
  let dieRolling = $state(false);
  /** Which card's dice are moving. A test before a fight and the fight are on screen together (P35). */
  let rollTarget = $state<"test" | "combat">("test");
  let dicePreview = $state<number[]>([]);
  let motionFrame = 0;
  let motionTimer = 0;

  /**
   * Hidden test fixtures, not linked anywhere: ?fixture=demo puts The Lantern Stair in play with the ready-made
   * hero (or its existing save), so automated tests can jump into a section. ?fixture=p32 does the same with
   * The Mist Glade, a test with plain choices beside it, and a hero with Naturalist. ?fixture=p33 opens The Ash
   * Ravine with the ready-made hero: a fight with no losing section (game over), a fight with one, and a test
   * whose fail wounds. ?fixture=p35 opens The Salt Marsh with a hero who has Swimming: tests before fights,
   * Advantage and Disadvantage (P35). ?fixture=p37 opens The Salt Marsh (P37 edition): a fight win that ticks,
   * a keyword-gated choice, a keyword skip and a ticked-box jump, and a test Wound that ends the adventure.
   * ?fixture=p38 opens The Salt Marsh (P38 edition) on its landing: tests started from options, a way out
   * after every test fails, a test with two skills to pick from, keyword bonuses, and a choice test whose
   * Wound ends the adventure (§160). ?fixture=p39 opens The Salt Marsh (P39 edition) on its landing (§200):
   * Manual sections, fights whose win opens the choices, a keyword bonus on a fight, and a You won ending.
   * ?fixture=p40 opens The Salt Marsh (P40 edition) on its landing (§300): ordered enter checks (§280, §320, §340).
   * ?fixture=p41 opens The Salt Marsh (P41 edition) on its landing (§355): gold paid and charged, a price the
   * player cannot pay yet, and lost Talent. ?fixture=p42 opens The Salt Marsh (P42 edition) on its causeway post
   * (§384): Talent lost on arrival, on a test that moves on and to a fight's first Wound, a loss Not applied yet,
   * and a restore at the maximum. ?fixture=p43 opens The Salt Marsh (P43 edition) on its tide-post (§414):
   * armour, Pay here, lasting changes, Wound hooks in fights and a test taken twice. ?fixture=p44 opens The Salt
   * Marsh (P44 edition) on its packing section (§440): items, shops, the heavy limit, item gates and the weapon.
   * ?fixture=p47 opens The Salt Marsh (P47 edition) on its orchard wall (§470): a die roll whose cases change a stat.
   * ?fixture=p48 opens The Salt Marsh (P48 edition) on its fork in the dyke (§480): die tables, keywords gained.
   * ?fixture=p49 opens The Salt Marsh (P49 edition) on its heron shrine (§490): spells, the Feather ring and casting.
   * ?fixture=p50 opens The Salt Marsh (P50 edition) on its shingle bank (§501): the assault value and checkers.
   * Players never see these books: they are not Library cards, and a plain first launch has no book in play.
   */
  const fixtureName = typeof location !== "undefined" ? new URLSearchParams(location.search).get("fixture") : null;
  const testFixture =
    fixtureName === "demo" || fixtureName === "p32" || fixtureName === "p33" || fixtureName === "p35" || fixtureName === "p37" || fixtureName === "p38" || fixtureName === "p39" || fixtureName === "p40" || fixtureName === "p41" || fixtureName === "p42" || fixtureName === "p43" || fixtureName === "p44" || fixtureName === "p47" || fixtureName === "p48" || fixtureName === "p49" || fixtureName === "p50";
  const fixtureBook =
    fixtureName === "p32"
      ? gladeBook
      : fixtureName === "p33"
        ? ravineBook
        : fixtureName === "p35"
          ? marshBook
          : fixtureName === "p37"
            ? p37Book
            : fixtureName === "p38"
              ? p38Book
              : fixtureName === "p39"
                ? p39Book
                : fixtureName === "p40"
                  ? p40Book
                  : fixtureName === "p41"
                    ? p41Book
                    : fixtureName === "p42"
                      ? p42Book
                      : fixtureName === "p43"
                        ? p43Book
                        : fixtureName === "p44"
                          ? p44Book
                          : fixtureName === "p47"
                            ? p47Book
                            : fixtureName === "p48"
                              ? p48Book
                              : fixtureName === "p49"
                                ? p49Book
                                : fixtureName === "p50"
                                  ? p50Book
                                  : demoBook;
  const fixtureHero =
    fixtureName === "p32"
      ? gladeCharacter
      : fixtureName === "p35"
        ? marshCharacter
        : fixtureName === "p37"
          ? gladeCharacter
          : fixtureName === "p38"
            ? p38Character
            : fixtureName === "p39" || fixtureName === "p40"
              ? marshCharacter
              : fixtureName === "p41"
                ? p41Character
                : fixtureName === "p42"
                  ? p42Character
                  : fixtureName === "p43"
                    ? p43Character
                    : fixtureName === "p44"
                      ? p44Character
                      : fixtureName === "p47" || fixtureName === "p48" || fixtureName === "p49"
                        ? p43Character
                        : fixtureName === "p50"
                          ? p50Character
                          : fixtureCharacter;

  /** Keeps the derived views valid while no game is running. It is never shown or saved. */
  function placeholder(target: Book): Session {
    return initialSession(target.id, target.start, fixtureCharacter(demoSystem));
  }

  const ROLL_MS = 750;
  const FRAME_MS = 70;

  function reducedMotionNow(): boolean {
    return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function readStoredPrefs(): StoredDicePrefs {
    try {
      return parseStoredPrefs(localStorage.getItem(DICE_PREFS_KEY));
    } catch {
      return {};
    }
  }

  const initialStored = readStoredPrefs();
  let storedPrefs = $state(initialStored);
  let prefs = $state(resolveDicePrefs(initialStored, reducedMotionNow()));
  let soundNote = $state("");

  let viewer = $state<Illustration | null>(null);
  let viewerOpener = $state<HTMLElement | null>(null);

  function saveIllustration(mode: IllustrationMode): void {
    prefs = { ...prefs, illus: mode };
    storedPrefs = withIllustration(storedPrefs, mode);
    try {
      localStorage.setItem(DICE_PREFS_KEY, JSON.stringify(storedPrefs));
    } catch {
      // The picture still changes if this browser will not store settings.
    }
  }

  /** P37: Skipped sections. A jump already held stays held; the next one follows the new choice. */
  function saveSkipMode(mode: SkipMode): void {
    prefs = { ...prefs, skip: mode };
    storedPrefs = withSkipMode(storedPrefs, mode);
    try {
      localStorage.setItem(DICE_PREFS_KEY, JSON.stringify(storedPrefs));
    } catch {
      // The setting still applies for this session if this browser will not store settings.
    }
  }

  /** P37: every turn that moves the player goes through here, so Skip with note can take a held jump in the same turn. */
  function land(next: Session): Session {
    return withSkips(next, book, demoSystem, prefs.skip);
  }

  function openViewer(): void {
    const art = section.illustration;
    if (!art) return;
    viewerOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    viewer = art;
  }

  function closeViewer(): void {
    const opener = viewerOpener;
    viewer = null;
    viewerOpener = null;
    queueMicrotask(() => {
      if (opener?.isConnected) opener.focus();
    });
  }

  function savePref(key: "anim" | "sound", value: boolean): void {
    prefs = { ...prefs, [key]: value };
    storedPrefs = withPref(storedPrefs, key, value);
    try {
      localStorage.setItem(DICE_PREFS_KEY, JSON.stringify(storedPrefs));
    } catch {
      // The roll still works if this browser will not store settings.
    }
    if (key === "sound" && !value) stopDiceSound();
  }

  function clearMotion(): void {
    window.clearInterval(motionFrame);
    window.clearTimeout(motionTimer);
    motionFrame = 0;
    motionTimer = 0;
    diceRolling = false;
    dieRolling = false;
    dicePreview = [];
    rollingIndexes = [];
  }

  function playRollSound(): void {
    if (!prefs.sound) return;
    soundNote = "";
    playDiceSound().catch(() => {
      soundNote = "Sound unavailable in this browser.";
    });
  }

  function startRoll(faces: number[], commit: () => void, flickerAt?: number[], target: "test" | "combat" = "test"): void {
    clearMotion();
    rollTarget = target;
    playRollSound();
    const moving = flickerAt ?? faces.map((_, index) => index);
    if (!prefs.anim) {
      commit();
      return;
    }
    diceRolling = true;
    rollingIndexes = moving;
    const flicker = () => {
      dicePreview = faces.map((face, index) => (moving.includes(index) ? 1 + Math.floor(Math.random() * 6) : face));
    };
    flicker();
    motionFrame = window.setInterval(flicker, FRAME_MS);
    motionTimer = window.setTimeout(() => {
      clearMotion();
      commit();
    }, ROLL_MS);
  }

  const section = $derived(currentSection(book, session));
  /**
   * P37: while a won fight is held before Fight over → §N, its win steps (a ticked box or count) show
   * on the tick row, the sheet and Keywords & ticks. Taking the turn keeps them; Undo turn takes them back.
   */
  const shownState = $derived.by<GameState>(() => {
    const effects = section.combat?.win?.effects;
    if (!effects || arrival?.kind !== "combat") return session.state;
    // P39: a win with no single destination stays here, marked won, while it is held.
    const winning = section.combat?.then === undefined ? fightWon(section, arrival.session.state) : arrival.session.state.sectionId === section.combat?.then;
    if (!winning) return session.state;
    return applyEffects($state.snapshot(session.state) as GameState, demoSystem, effects);
  });
  /** P40: boxes this book lets you tick more than once. Only these show a count. */
  const tickMulti = $derived(multiTicks(book));
  const mentionedTicks = $derived(
    ticksOnSection(section).map((tick) => ({
      ...tick,
      count: shownState.ticks[tick.id]?.count ?? 0,
    })),
  );
  /** P37, Never skip: this section's enter jump applies, so Continue is the only way on. */
  const forced = $derived(session.state.forced?.from === section.id ? session.state.forced : null);
  /**
   * P37: a stay-here Wound took Vitality to 0 while the roll is held. The test card and Fortune stay;
   * "Fail · The adventure ends" takes the result, and the choices wait.
   */
  const heldWound = $derived(!arrival && woundHeld(book, session.state));
  /** P37, Never skip: the reason the muted test and fight cards give on Test & fight. */
  const forcedBecause = $derived(forced ? mustGoReason(forced.because, forced.to) : null);
  const skipNotes = $derived<ReasonText[]>(session.state.skipped.map((note) => skippedNote(note)));
  /** P32: a test with choices beside it is a standing card, always shown, with no Close. P35: so is a test before a fight. */
  const standingTest = $derived(Boolean(section.test && (section.choices || section.combat)));
  /** P35: the section's test comes before its fight. */
  const preFight = $derived(Boolean(section.test && section.combat?.afterTest));
  const fightResult = $derived(fightTestResult(section, session.state));
  const combatLocked = $derived(fightLocked(section, session.state));
  const combatEdge = $derived(edgeNow(section, session.state));
  const combatOrder = $derived(section.combat ? rerollOrder(combatEdge, session.state.weapon === "two-handed") : "");
  const passStakeWords = $derived(preFight ? stake(section, session.state, demoSystem, "pass") : "");
  const failStakeWords = $derived(preFight ? stake(section, session.state, demoSystem, "fail") : "");
  const combatWaiting = $derived(
    preFight && section.test
      ? waitingLine(testName(demoSystem, section.test), passStakeWords, failStakeWords, section.test.optional === true)
      : "",
  );
  /** Outcome buttons for results that open the fight. A result that turns away keeps the "Pass → §N" form. */
  const passStake = $derived(preFight && !section.test?.success?.to ? outcomeLabel("Pass", passStakeWords) : "");
  const failStake = $derived(
    preFight && !section.test?.failure?.to ? outcomeLabel("Fail", failStakeWords) : heldWound ? outcomeLabel("Fail", WOUND_HELD_STAKE) : "",
  );
  /** An optional test takes the fail result on a skip: "Skip · Fight without Advantage". */
  const skipLabel = $derived(preFight && section.test?.optional ? outcomeLabel("Skip", failStakeWords) : "");
  const combatBoxes = $derived(
    (section.combat?.unless ?? []).filter((box) => !box.spell).map((box) => ({
      ...box,
      checked: fightFor(session.state, section.id)?.ticked.includes(box.id) ?? false,
    })),
  );
  /** Boxes are set before round 1, and not once the fight is over. */
  const boxesOpen = $derived(!arrival && session.state.pending === null && !adventureOver(book, session.state) && !fightWon(section, session.state));
  const heldTest = $derived(
    session.state.pending?.kind === "test" && session.state.pending.sectionId === section.id ? session.state.pending : null,
  );
  /** P38: the section's options that start their own tests. */
  const launchedTests = $derived(choiceTests(section));
  const failedTests = $derived(failedChoiceTests(section, session.state));
  /** P38: the option whose test card is open, before the roll. A held roll on an option keeps its card open. */
  let openChoice = $state<{ sectionId: string; id: string } | null>(null);
  const activeChoice = $derived.by(() => {
    const held = session.state.pending;
    if (held?.kind === "test" && held.sectionId === section.id && held.choiceId) return launchedTests.find((choice) => choice.id === held.choiceId) ?? null;
    if (!openChoice || openChoice.sectionId !== section.id || forced) return null;
    const id = openChoice.id;
    // A settled failed test is closed for this visit, so its card does not open again.
    if (failedTests.has(id)) return null;
    return launchedTests.find((choice) => choice.id === id) ?? null;
  });
  /** The test on the card: the open option's own test (P38), or the section's. */
  const activeTest = $derived<TestDef | undefined>(activeChoice?.test ?? section.test);
  /** P38: the skill picked before the roll on a two-skill test. Null means the pre-selected one. */
  let skillPick = $state<{ key: string; skill: string } | null>(null);
  const pickKey = $derived(`${section.id}:${activeChoice?.id ?? "section"}`);

  /** P38: why a "none of these work" exit is muted: "Only after both tests have failed." */
  function needsAllFailed(condition: Condition | undefined): boolean {
    if (!condition) return false;
    if (condition.op === "allTestsFailed") return true;
    return condition.op === "all" && condition.conditions.some((entry) => needsAllFailed(entry));
  }

  /** P41: the gold a choice's condition asks for, alone or beside other checks. Null when it asks for none. */
  function goldNeed(condition: Condition | undefined): number | null {
    if (!condition) return null;
    if (condition.op === "goldAtLeast") return condition.value;
    if (condition.op === "all") {
      for (const entry of condition.conditions) {
        const need = goldNeed(entry);
        if (need !== null) return need;
      }
    }
    return null;
  }

  const choiceRows = $derived(
    (section.choices ?? [])
      // P50: one way on beside a checkers game: decline before a game on this visit, leave after one or when refused.
      .filter((choice) => checkersChoiceOpen(section, session.state, choice))
      // P37: an option removed because a keyword is set stays hidden, with no muted control.
      .filter((choice) => !(choice.when?.op === "not" && choice.when.condition.op === "keyword" && !conditionHolds(choice.when, session.state, section)))
      .map((choice) => {
        const meets = !choice.when || conditionHolds(choice.when, session.state, section);
        // A pass that turns to a section is taken as a pass always is, so the choices wait.
        const open = choicesOpen(section, session.state);
        // P38: an option whose test failed is closed for this visit.
        const failed = choice.test !== undefined && failedTests.has(choice.id);
        // P38: the picked option stays as it is while its card holds a result to take.
        const picked = choice.test !== undefined && activeChoice?.id === choice.id;
        // P43: on a fight whose first Wound ends it, the Wound's choice opens only after a Wound, the win's after a win.
        const turnTo = section.combat?.onWound?.turnTo;
        const woundShut = turnTo !== undefined && !woundChoiceOpen(section, session.state, choice);
        // P44, dev mode: Flag this opened every choice in this section for the visit.
        const unlocked = devOpen === section.id && !choice.test;
        // P48: a die-table choice opens only when the roll falls in its band.
        const tableShut = section.dieTableRoll !== undefined && !dieTableChoiceOpen(section, session.state, choice.id);
        const available = !arrival && !forced && !waysBlock && (open || picked) && (meets || unlocked) && !failed && !woundShut && !tableShut;
        let because: ReasonText | null = null;
        let sheetCheck = false;
        if (forced) because = mustGoReason(forced.because, forced.to);
        else if (arrival) because = plainReason("Take the turn from this roll first.");
        // P44: a required Take, an either-or loss or a lowered limit mutes every way on.
        else if (waysBlock?.kind === "take") because = plainReason(TAKE_FIRST);
        else if (waysBlock?.kind === "lose") because = plainReason(LOSE_FIRST);
        else if (waysBlock?.kind === "room") because = overLimitReason(waysBlock.now, waysBlock.limit);
        // P44, §563's shape: the way on waits until the obstacle is gone.
        else if (section.obstacle && !open) because = plainReason(obstacleWhy(section.obstacle.label));
        // P47: the way on waits until the die roll's result is applied.
        else if (section.dieRoll && !dieRollApplied(section, session.state)) because = plainReason(dieRollWhy(dieRollTopic(section.dieRoll.cases.map((entry) => entry.name)), dieRollHere(section, session.state) !== null));
        else if (failed) because = plainReason(FAILED_TEST_WHY);
        else if (woundShut && fightWoundEnded(section, session.state)) because = plainReason(WOUND_ENDED_WHY);
        else if (woundShut && fightWon(section, session.state)) because = plainReason(WON_UNHURT_WHY);
        // P39: a fight whose win opens the choices keeps them muted until it is won.
        else if (section.combat && section.combat.then === undefined && !fightWon(section, session.state)) because = plainReason(BEFORE_WIN_WHY);
        // P48: a die-table choice waits for the roll, then for a roll in its band.
        else if (tableShut && open && !dieTableReady(section, session.state) && section.test) because = plainReason("Test your Talent first.");
        else if (tableShut && open) because = plainReason(dieTableWhy(section.dieTableRoll!.dice, dieTableTotal(section, session.state), dieTableBand(section, choice.id)));
        // A held result that names a section must be taken first (P37: a muted control gives a reason).
        // P49: a failed spell cast waiting for Destroy / Keep mutes the choices until it is settled.
        else if (!open && !picked && castWaiting) because = plainReason("Finish the spell cast above first.");
        else if (!open && !picked) because = plainReason("Take the turn from this roll first.");
        else if (unlocked) because = null;
        // P44: an item route names every failing check.
        else if (!meets && isItemGate(choice.when) && choice.when) {
          because = routeReason(routeFacts(choice.when, session.state, (id) => keywordLabel(book, id), (id) => tickLabel(book, id)), choice.when);
          sheetCheck = true;
        } else if (!meets && choice.when?.op === "keyword") because = missingKeywordReason(choice.when.label ?? keywordLabel(book, choice.when.id));
        // P41: a price the player cannot pay yet: "You have 12 gold and need 20."
        else if (!meets && goldNeed(choice.when) !== null && session.state.gold < (goldNeed(choice.when) ?? 0)) because = goldReason(session.state.gold, goldNeed(choice.when) ?? 0);
        else if (!meets && needsAllFailed(choice.when)) because = plainReason(allFailedReason(launchedTests.length));
        else if (!meets && choice.when) because = plainReason(blockedBecause(choice.when, section.test ? testName(demoSystem, section.test) : undefined));
        if (!meets && !available && choice.when && because && !sheetCheck && (choice.when.op === "keyword" || choice.when.op === "ticked" || goldNeed(choice.when) !== null) && open && !arrival && !forced && !waysBlock) sheetCheck = true;
        return {
          id: choice.id,
          label: choice.label,
          to: choice.to ?? "",
          available,
          because,
          ...(devMode && sheetCheck && !available ? { flag: true } : {}),
          ...(choice.test ? { test: testOptionLabel(demoSystem, choice.test), picked } : {}),
        };
      }),
  );

  /** P37, Never skip: a held section's test or fight is listed, disabled, with the same reason as its choices. */
  const forcedRows = $derived.by(() => {
    if (!forced || !forcedBecause) return choiceRows;
    const because = forcedBecause;
    const extra: typeof choiceRows = [];
    if (section.test) extra.push({ id: "held-test", label: section.test.label, to: "", available: false, because });
    // P40: the fight is not a row; its card is shown under the choices, muted, with the same reason.
    return [...extra, ...choiceRows];
  });
  function skillLabel(id: string): string {
    return demoSystem.skills.find((skill) => skill.id === id)?.label ?? id;
  }
  /** P38: the skill this card uses: the held roll's, else the player's pick, else the better one. */
  const testSkillId = $derived.by(() => {
    const test = activeTest;
    if (!test) return undefined;
    if (heldTest?.skill) return heldTest.skill;
    const pick = skillPick?.key === pickKey ? skillPick.skill : undefined;
    return usedSkill(demoSystem, session.state.skills, test, pick);
  });
  const testSkill = $derived(
    testSkillId ? { label: skillLabel(testSkillId), bonus: skillAdjustment(demoSystem, session.state.skills, testSkillId) } : null,
  );
  /** P38: every term of the target, from the one shared rule. */
  const testParts = $derived(activeTest ? targetParts(activeTest, session.state, demoSystem, testSkillId) : null);
  const testFormula = $derived.by(() => {
    const test = activeTest;
    if (!test || !testParts) return [];
    const armour = testParts.armour ? { label: ARMOUR_LABEL[testParts.armour.kind], penalty: testParts.armour.penalty } : null;
    return formulaTerms(test.dice, statLabel(demoSystem, test.stat), testParts.stat, testParts.modifier, testSkill ?? undefined, testParts.keywords, armour);
  });
  const testAdjustment = $derived(resultTerms(testSkill, testParts?.keywords ?? []));
  /** P38: one line per keyword bonus, held (ok colour) or not (muted). */
  const testKeywordLines = $derived(
    activeTest ? keywordTerms(activeTest, session.state.keywords).map((term) => ({ ...keywordBonusLine(term.label, term.amount, term.held), held: term.held })) : [],
  );
  /** P38: "Test with" segments for a two-skill test, in the book's order. */
  const testSkillOptions = $derived(
    (activeTest?.skills ?? []).map((id) => {
      const bonus = skillAdjustment(demoSystem, session.state.skills, id);
      return { id, label: skillLabel(id), bonus: bonus > 0 ? `+${bonus}` : bonus < 0 ? `−${Math.abs(bonus)}` : "0" };
    }),
  );
  const testRolledWith = $derived(activeTest?.skills && heldTest?.skill ? rolledWithLine(skillLabel(heldTest.skill)) : "");
  /** P39: the fight's formula as terms; a keyword bonus the player holds is a bold term, as on a test (P38). */
  const combatFormula = $derived.by(() => {
    const combat = section.combat;
    if (!combat) return [];
    // P43: a lasting change counts in a fight too.
    const value = effectiveStat(demoSystem, session.state, combat.stat);
    const held = keywordTerms(combat, session.state.keywords).filter((term) => term.held);
    // P44: −1 on every round while Weapon is None.
    const terms = formulaTerms(combat.dice, statLabel(demoSystem, combat.stat), value ?? 0, (combat.modifier ?? 0) + noWeaponPenalty(section, session.state), undefined, held);
    // P44, dev mode: a fight flagged for No weapon reads "2d6 ≤ Talent 9 = 9", without the −1.
    if (terms.length === 1 && fightFor(session.state, section.id)?.devArmed) terms.push([{ text: `= ${value ?? 0}` }]);
    return terms;
  });
  /** P39: one line per keyword bonus on the fight, held (ok colour) or not (muted). */
  const combatKeywordLines = $derived.by(() => {
    const combat = section.combat;
    if (!combat) return [];
    return keywordTerms(combat, session.state.keywords).map((term) => ({
      ...fightKeywordLine(combat.modifier ?? 0, term.amount, term.label, term.held),
      held: term.held,
    }));
  });
  /** P39: a fight with no single win destination, won and taken. Its card stays as a record. */
  const wonFight = $derived(!arrival && fightWon(section, session.state));
  /** P39: the fight's win opens these choices. */
  const winOpensChoices = $derived(Boolean(section.combat && section.combat.then === undefined && section.choices));
  /** P39: the die-table line under a die table's choices. */
  const dieLine = $derived(section.dieTable && !section.dieTableRoll ? DIE_TABLE_LINE : "");
  /** P39: the section is played by hand. */
  const manual = $derived(section.manual === true);
  /** P39: every option on a Manual section is open; a line that asks for a keyword says whether the player has it. */
  const manualRows = $derived(
    (section.manual ? (section.choices ?? []) : []).map((choice) => {
      const asks = choice.asks;
      const held = asks ? session.state.keywords.some((keyword) => keyword.id === asks.keyword) : false;
      return {
        id: choice.id,
        label: choice.label,
        to: choice.to ?? "",
        available: true,
        because: null,
        ...(choice.source ? { source: choice.source } : {}),
        ...(asks ? { hint: { ...askLine(asks.label, held), held } } : {}),
      };
    }),
  );
  /** P39, Adjust your sheet: Talent, Vitality and Gold, each with a reason when a control is muted. */
  const adjustRows = $derived.by(() => {
    if (!section.manual && !section.byHand) return [];
    const state = session.state;
    return (["talent", "vitality", "gold"] as const).map((id) => {
      const bounds = sheetBounds(demoSystem, state, id);
      const value = sheetValue(state, id);
      const label = id === "gold" ? "Gold" : statLabel(demoSystem, id);
      const canLower = value > bounds.min;
      const canRaise = value < bounds.max;
      const why = !canLower ? lowerWhy(id, label) : !canRaise ? raiseWhy(label, bounds.max) : "";
      return { id, label, value, canLower, canRaise, why };
    });
  });
  /** P39: "Talent −1, Vitality −2", rebuilt from the saved state, so it survives a reload. */
  const changedHere = $derived.by(() => {
    const edits = session.state.edits;
    if (!edits || edits.sectionId !== section.id) return "";
    return changedTerms(
      (["talent", "vitality", "gold"] as const).map((id) => ({
        label: id === "gold" ? "Gold" : statLabel(demoSystem, id),
        by: sheetValue(session.state, id) - edits.from[id],
      })),
    );
  });
  /** P39: the adventure is won on this section. Derived, so a reload shows the card again. */
  const wonGame = $derived(phase === "play" && adventureWon(book, session.state));
  const heldRoll = $derived<RollRecord | null>(heldTest?.roll ?? null);
  /** The roll the test card shows: the held roll, or the settled roll of a test before a fight. */
  const shownTestRoll = $derived<RollRecord | null>(heldRoll ?? (preFight ? (fightFor(session.state, section.id)?.roll ?? null) : null));
  const fortuneStat = $derived(demoSystem.stats.find((stat) => stat.id === demoSystem.fortuneStat));
  const fortuneNow = $derived(session.state.stats[demoSystem.fortuneStat] ?? 0);
  /** Fortune left for a fight re-roll: while a finished round is held, its own spends count. */
  const combatFortune = $derived(
    arrival?.kind === "combat" ? (arrival.session.state.stats[demoSystem.fortuneStat] ?? 0) : fortuneNow,
  );
  const passTo = $derived(activeTest?.success?.to ?? "");
  const failTo = $derived(activeTest?.failure?.to ?? "");
  const passTitle = $derived(passTo ? sectionTitle(book.sections, passTo) : "");
  const failTitle = $derived(failTo ? sectionTitle(book.sections, failTo) : "");
  /** P41: the Talent floor, from the system: "Talent stays at 2, the lowest it can go." */
  const talentFloor = $derived(demoSystem.stats.find((stat) => stat.id === "talent")?.min ?? 0);
  /** P42: the Talent ceiling now: "Talent stays at 9, its maximum." */
  const talentMax = $derived(sheetBounds(demoSystem, session.state, "talent").max);
  const vitalityMax = $derived(sheetBounds(demoSystem, session.state, "vitality").max);
  /** P42: a change the text makes that the app does not apply yet. Adjust your sheet sits under the line. */
  const byHand = $derived(section.byHand && !section.manual ? byHandLine(section.byHand, statLabel(demoSystem, section.byHand.stat)) : "");
  /**
   * P42: the line on a poison fight's card: the stakes before any Wound, then what the first Wound took.
   * A held last round that moved the player on is read from what that turn took.
   */
  const poisonLine = $derived.by((): ReasonText | null => {
    const hook = section.combat?.onFirstWound?.effects ?? [];
    if (hook.length === 0) return null;
    const source = arrival?.kind === "combat" ? arrival.session.state : session.state;
    const fired = fightFor(source, section.id)?.firstWound;
    if (fired) return firstWoundLine(fired.talent, talentFloor);
    const carried = source.sectionId !== section.id ? source.changed : null;
    if (carried?.notes.includes("poisonedByFirstWound")) return firstWoundLine(carried.talent, talentFloor);
    return plainReason(firstWoundStakes(hook.reduce((sum, effect) => sum + (effect.op === "adjustStat" ? effect.by : 0), 0)));
  });
  /**
   * P41: the stakes line for a section's test whose results both stay here and change gold or Talent.
   * Empty for any other test, which keeps the P32 lines.
   */
  const testStakes = $derived.by(() => {
    const test = activeTest;
    if (!test || activeChoice || section.combat) return "";
    if (test.success?.to !== undefined && test.failure?.to !== undefined) {
      // P42: both results move on. P43: after the roll the card says what the result did, live.
      if (heldRoll && heldTest?.base) return moveOnStakesLine(test.success.effects ?? [], test.failure.effects ?? [], null, { at: false, value: talentFloor }) ? `The test ${heldRoll.success ? "passed" : "failed"}. Nothing changes. ${thenLine(true)}` : "";
      const atFloor = (session.state.stats.talent ?? 0) <= talentFloor;
      return moveOnStakesLine(test.success.effects ?? [], test.failure.effects ?? [], heldRoll, { at: atFloor, value: talentFloor });
    }
    if (test.success?.to !== undefined || test.failure?.to !== undefined) return "";
    if (heldRoll && heldTest?.base) return stakesLine(test.success?.effects ?? [], test.failure?.effects ?? [], null, { held: false, value: talentFloor }) ? `The test ${heldRoll.success ? "passed" : "failed"}. Nothing changes. ${thenLine(false)}` : "";
    const changed = session.state.changed;
    // P42: a drain the floor stopped reads the same whether or not Talent moved earlier on the visit.
    const floored = Boolean(changed && changed.sectionId === section.id && (changed.talentFloor || changed.talentAsked !== undefined));
    return stakesLine(test.success?.effects ?? [], test.failure?.effects ?? [], heldRoll, { held: floored, value: talentFloor });
  });
  /** P43: the names Changed here uses for armour, lasting changes and restores. */
  const changedContext = $derived<ChangedContext>({
    statName: (id) => statLabel(demoSystem, id),
    lasting: (id) => session.state.lasting.find((entry) => entry.id === id) ?? lastingEffect(id),
    effective: (stat) => effectiveStat(demoSystem, session.state, stat),
  });
  /** P43: a lasting step on this section, for its words once it has ended or never started. */
  function lastingEffect(id: string) {
    const step = (section.enter?.effects ?? []).find((effect) => effect.op === "lasting" && effect.id === id);
    return step?.op === "lasting" ? step : undefined;
  }
  /** P41: what the app changed on this visit, as a plain line under the passage. */
  const changedNow = $derived.by(() => {
    const changed = session.state.changed;
    if (!changed || changed.sectionId !== section.id) return null;
    return { line: changedLine(changed, talentFloor, talentMax, vitalityMax, changedContext), advantage: changed.notes.includes("advantageNotApplied") };
  });
  /** P43: the words a live line needs. */
  const liveContext = $derived({ floor: talentFloor, talentMax, vitalityMax, statName: (id: string) => statLabel(demoSystem, id) });
  function sheetOf(source: { stats: Record<string, number>; gold: number; armour: GameState["armour"] }): LiveSheet {
    return { talent: source.stats.talent ?? 0, vitality: source.stats.vitality ?? 0, gold: source.gold, armour: source.armour };
  }
  /**
   * P43: what the held result did, live on the test card: the change, a toggle for each Wound armour could
   * ignore, and what to do next. Empty for a result whose steps the line does not report.
   */
  const testLive = $derived.by((): LiveBlock[] => {
    const held = heldTest;
    const test = activeTest;
    if (!held?.base || !test || section.combat) return [];
    const effects = liveEffects(section, test, held.roll.success);
    if (!liveReported(effects)) return [];
    const moves = resultBranch(test, held.roll.success)?.to !== undefined;
    // P37: a Wound to 0 keeps its own hint line under the card (no "Then …").
    const then = heldWound ? "" : activeChoice && !moves ? "Then choose another option." : thenLine(moves);
    return resultBlocks(`The test ${held.roll.success ? "passed" : "failed"}.`, effects, sheetOf(held.base as SheetBase), sheetOf(session.state), held.ignored ?? [], liveContext, then, Boolean(arrival));
  });
  /** P35: the settled card keeps its result and buttons; only a skip adds a muted line. */
  const testHint = $derived(
    preFight
      ? fightResult === "skipped" ? skippedLine(failStakeWords) : ""
      : testLive.length > 0 && !heldWound ? ""
      : heldWound ? woundHeldHint(fortuneNow >= demoSystem.fortuneRerollCost)
      : activeTest ? testStakes || stayHint(activeTest, heldRoll, Boolean(activeChoice)) : "",
  );
  /** P43: the state the fight card shows: a held last round's, or the session's. */
  const combatSource = $derived<GameState>(arrival?.kind === "combat" ? arrival.session.state : session.state);
  /** P43: rounds counted in this fight so far. */
  const roundsDone = $derived.by(() => {
    const combat = section.combat;
    if (!combat) return 0;
    const pending = combatSource.pending;
    if (pending?.kind === "combat") return pending.round;
    const fight = fightFor(combatSource, section.id);
    return fight?.woundEnded ?? (combatRolls.length > 0 ? Math.min(combat.rounds, combatRolls.length) : 0);
  });
  /** P43: the Wound's test is taken for the current round, so the round is settled. */
  const roundSettled = $derived((fightFor(combatSource, section.id)?.hooks ?? []).some((entry) => entry.round === roundsDone));
  /** P43: the current round's Wound, live, with Ignore this Wound with armour. */
  const combatLive = $derived.by((): LiveBlock[] => {
    const combat = section.combat;
    const last = combatRolls[combatRolls.length - 1];
    if (!combat || !last || last.success || wonFight || roundsDone === 0) return [];
    // P49: an Invulnerability spell gave this round's Wound back; its own line says so.
    if (fightFor(combatSource, section.id)?.invulnerableRounds?.includes(roundsDone)) return [];
    const src = combatSource;
    const open = arrival?.kind === "combat" || src.pending?.kind === "combat";
    const locked = !open || roundSettled;
    const blocks: LiveBlock[] = [];
    const now = src.stats[combat.wound.stat] ?? 0;
    if (last.armour && src.armour) {
      armourToggles(blocks, 1, { kind: src.armour.kind, left: src.armour.left + 1 }, src.armour, [0], locked);
    } else {
      blocks.push({ kind: "text", parts: [woundLine(1, now + combat.wound.amount, now, false)] });
      armourToggles(blocks, 1, src.armour, src.armour, [], locked);
    }
    return blocks;
  });
  /** P43: the test a Wound asks for in this fight, due now or taken for the current round. */
  const woundTestView = $derived.by(() => {
    const hook = section.combat?.onWound?.test;
    if (!hook) return null;
    const fight = fightFor(combatSource, section.id);
    const due = fight?.hookDue !== undefined;
    const done = (fight?.hooks ?? []).find((entry) => entry.round === roundsDone) ?? null;
    if (!due && !done) return null;
    // Once rolled, the formula is the one the roll was judged against, before its fail took Talent.
    const judged = done ? { ...combatSource, stats: { ...combatSource.stats, [hook.stat]: done.before } } : combatSource;
    const parts = targetParts({ stat: hook.stat, ...(hook.skill ? { skill: hook.skill } : {}), ...(hook.modifier ? { modifier: hook.modifier } : {}) }, judged, demoSystem);
    const skill = parts.skill ? { label: skillLabel(parts.skill), bonus: parts.skillBonus } : undefined;
    const formula = formulaText(formulaTerms(hook.dice, statLabel(demoSystem, hook.stat), parts.stat, parts.modifier, skill));
    const asked = hook.failure.reduce((sum, effect) => sum + (effect.op === "adjustStat" ? effect.by : 0), 0);
    const line = done && !done.roll.success ? liveChangeLine({ stat: "talent", label: statLabel(demoSystem, "talent"), from: done.before, to: done.after, asked }, talentFloor, talentMax) : null;
    return { label: hook.label, formula, roll: done?.roll ?? null, due: due && !done, line, stakes: `A fail takes ${Math.abs(asked)} ${statLabel(demoSystem, "talent")} now.` };
  });
  /** P43: Wounds taken on arrival here that armour could ignore, with their toggles, under Changed here. */
  const arrivalLive = $derived.by((): LiveBlock[] => {
    const count = arrivalArmourWounds(section, session.state);
    if (count === 0 || !session.state.armour && (session.state.changed?.more?.ignored ?? []).length === 0) return [];
    const ignored = session.state.changed?.more?.ignored ?? [];
    const now = session.state.armour;
    const before = now ? { kind: now.kind, left: now.left + ignored.length } : null;
    const blocks: LiveBlock[] = [];
    armourToggles(blocks, count, before, now, ignored, Boolean(arrival) || gameOver);
    return blocks;
  });
  /** P43, Pay here: the rows, each with what it gives, its price, and why it can't be paid for now. */
  const payRows = $derived.by(() => {
    const offers = section.offers ?? [];
    const paid = session.state.paid?.sectionId === section.id ? session.state.paid : null;
    const name = (id: string) => statLabel(demoSystem, id);
    return offers.map((offer) => {
      const count = paid?.counts[offer.id] ?? 0;
      const blocks = offerBlocks(demoSystem, session.state, offer, count);
      const held = Boolean(forced) || Boolean(arrival) || gameOver;
      const total = offerGives(offer.effects.map((effect) => (effect.op === "adjustStat" ? { ...effect, by: effect.by * count } : effect)), name);
      return {
        id: offer.id,
        label: offer.label,
        // P45: the button names the action; the price follows a middot in the row text.
        gives: offer.buy ? buyGives(offer) : withPrice(offerEffect(offer.effects, name), offer.price),
        button: offerButton(offer),
        available: !held && blocks.length === 0,
        why: held ? null : offerWhy(blocks.map((block) => (block.kind === "armourKind" ? { ...block, worn: ARMOUR_LABEL[block.worn], only: block.only.map((kind) => ARMOUR_LABEL[kind]) } : block)), name),
        paid: count > 0 ? (offer.buy && paid?.last?.[offer.id] ? boughtLine(offer, paid.last[offer.id]!) : paidLine(offer.price * count, total)) : null,
        // Follow-up 1: a Buy over the heavy limit has Make room, as Take does, and the same live line after a drop.
        room: !held && Boolean(offer.buy) && blocks.some((block) => block.kind === "heavy"),
        live: (here?.events ?? []).flatMap((event) => (event.kind === "drop" && event.row === offer.id ? [dropLine(event.label, event.heavy)] : [])),
      };
    });
  });
  /** P44: the shop card's title and note, its Sell rows and this visit's sales. */
  const shopHead = $derived({ title: shopTitle(section.offers ?? [], Boolean(section.sells)), note: shopNote(section.offers ?? [], Boolean(section.sells)) });
  const sellRows = $derived(
    section.sells && !forced && !arrival ? treasureHeld(session.state).map((item) => ({ id: item.id, label: takeName(item), gives: sellGives(item) })) : [],
  );
  const soldLines = $derived(
    session.state.paid?.sectionId === section.id ? (session.state.paid.sold ?? []).map((entry) => soldLine(entry.label, entry.value, entry.gold)) : [],
  );

  /** P44: why every way on is muted now (a required Take, an either-or loss, a lowered limit). */
  const waysBlock = $derived(phase === "play" && !manual ? waysOnBlock(demoSystem, section, session.state) : null);
  const here = $derived(session.state.here?.sectionId === section.id ? session.state.here : null);
  /** P44, Items here: one row per item the section gives, printed order. */
  const takeRows = $derived.by(() => {
    const rows = section.takes ?? [];
    const events = here?.events ?? [];
    return rows.map((row) => {
      const block = takeBlock(demoSystem, session.state, section, row);
      const take = events.find((event) => event.kind === "take" && event.row === row.id);
      const live: ReasonText[] = [];
      for (const event of events) {
        if (event.kind === "drop" && event.row === row.id) live.push(dropLine(event.label, event.heavy));
        if (event === take && take.kind === "take") live.push(takeLine(row.item, take.heavy, take.weapon ? (row.item.weapon ?? null) : null, "take", row.lasting && take.lasting ? { statName: statLabel(demoSystem, row.lasting.stat), by: row.lasting.by, label: row.lasting.label, now: take.lasting } : undefined));
      }
      const dragged = row.item.drag && countOf(session.state, row.item.drag) > 0;
      const weight = row.item.heavy ?? 0;
      let why: ReasonText | null = null;
      if (block?.kind === "room") why = roomReason("taking", row.item.label, block.weight, block.room);
      else if (block?.kind === "needs") why = partsReason(["You need the ", { b: block.label }, " for this."]);
      else if (block?.kind === "other") why = partsReason(["You took the ", { b: block.label }, "; this is one or the other."]);
      return {
        id: row.id,
        name: takeName(row.item),
        // Follow-up 1: the heavy tag stays with a rope; the rope line says it doesn't count.
        tag: weightTag(weight),
        gives: takeGives(row.item),
        ...(row.item.drag && dragged ? { extra: dragLine(labelOf(row.item.drag)) } : row.lasting ? { extra: lastingTakeText({ statName: statLabel(demoSystem, row.lasting.stat), by: row.lasting.by, label: row.lasting.label }) } : {}),
        // P45: a used Take keeps its label, greyed and disabled; the live line says what happened.
        button: "Take",
        available: block === null,
        why,
        room: block?.kind === "room",
        live,
      };
    });
  });
  function labelOf(id: string): string {
    return session.state.items.find((item) => item.id === id)?.label ?? id;
  }
  /** Card-level drop lines: drops made from the Make room button on a section over its lowered limit. */
  const hereDropLines = $derived((here?.events ?? []).flatMap((event) => (event.kind === "drop" && !event.row ? [dropLine(event.label, event.heavy)] : [])));
  /** P44, Pick up again: what was dropped on the sections this one names. */
  const pickRows = $derived.by(() => {
    const drops = dropsHere(section, session.state);
    const events = here?.events ?? [];
    const picked = events.filter((event) => event.kind === "pickUp");
    const shown = [...drops.map((drop) => ({ drop, done: false })), ...picked.map((event) => ({ drop: null, done: true, event }))];
    return shown.map((entry) => {
      if (entry.drop) {
        const weight = dropWeight(session.state, entry.drop);
        const room = roomNeeded(demoSystem, session.state, weight);
        const live: ReasonText[] = [];
        for (const event of events) if (event.kind === "drop" && event.row === entry.drop.id) live.push(dropLine(event.label, event.heavy));
        return {
          id: entry.drop.id,
          name: takeName(entry.drop.item),
          tag: weightTag(entry.drop.item.heavy ?? 0),
          gives: "",
          button: "Pick up",
          available: room === null,
          why: room ? roomReason("picking up", entry.drop.item.label, weight, room) : null,
          room: room !== null,
          live,
        };
      }
      const event = "event" in entry ? entry.event : undefined;
      return {
        id: event?.kind === "pickUp" ? event.row : "picked",
        name: event?.kind === "pickUp" ? event.label : "",
        tag: "",
        gives: "",
        button: "Picked up",
        available: false,
        why: null,
        room: false,
        live: event?.kind === "pickUp" ? [partsReason([`You pick up the ${event.label.toLowerCase()}: Heavy items `, { b: `${event.heavy[0]} → ${event.heavy[1]}` }, "."])] : [],
      };
    });
  });
  const pickNote = $derived(droppedAtLine(section.pickUp ?? []));
  /** Follow-up 1: what is left after losing one (the live line shows one more before it). */
  function givenAfter(effect: Effect): number {
    return effect.op === "adjustGold" ? session.state.gold : effect.op === "removeItem" ? countOf(session.state, effect.id) : 0;
  }
  /** Follow-up 1: the Lose one note goes once the player has chosen (follow-up 2: or when there is none to lose). */
  const loseNote = $derived.by(() => {
    const options = section.loseOne?.options ?? [];
    const chosen = options.some((option) => (here?.taken ?? []).includes(option.id));
    return chosen || !options.some((option) => loseOpen(session.state, option.effect)) ? "" : LOSE_NOTE;
  });
  /** P44: an either-or loss on arrival (§178's shape). */
  const loseRows = $derived.by(() => {
    const options = section.loseOne?.options ?? [];
    const taken = here?.taken ?? [];
    const chosen = options.find((option) => taken.includes(option.id));
    return options.map((option) => ({
      id: option.id,
      name: option.label,
      tag: "",
      gives: "",
      // P45: a used Lose keeps its label, greyed and disabled.
      button: "Lose",
      available: !chosen && loseOpen(session.state, option.effect),
      why: !chosen && !loseOpen(session.state, option.effect) ? plainReason("You have none to lose.") : null,
      room: false,
      live: chosen?.id === option.id ? [loseLine(option.label, option.effect.op === "adjustGold", givenAfter(option.effect) + 1, givenAfter(option.effect))] : [],
    }));
  });
  /** P44, Eat here: one row, Eat a ration. */
  const eatRows = $derived.by(() => {
    if (!section.eat) return [];
    const blocks = eatBlocks(demoSystem, session.state);
    const ate = here?.ate;
    return [
      {
        id: "ration",
        // Follow-up 1: as the reference: "Eat a ration / Restores 1 Vitality".
        name: EAT_BUTTON,
        tag: "",
        gives: "Restores 1 Vitality",
        button: ate ? EATEN_BUTTON : EAT_BUTTON,
        available: blocks.length === 0,
        why: ate ? null : eatWhy(blocks, vitalityMax),
        room: false,
        live: ate ? [ateLine(ate.rations, ate.vitality)] : [],
      },
    ];
  });
  const cardsReady = $derived.by(() => ready && !forced && !arrival && !adventureOver(book, session.state) && !diceRolling);

  /** P44, Make room (Option A): what it makes room for. Null when closed. */
  let roomFor = $state<{ row: string; label: string; weight: number } | null>(null);
  const roomNeed = $derived.by(() => {
    if (!roomFor) return null;
    if (roomFor.row === "@section") return waysBlock?.kind === "room" ? { now: waysBlock.now, limit: waysBlock.limit, after: waysBlock.now, drop: waysBlock.now - waysBlock.limit } : null;
    return roomNeeded(demoSystem, session.state, roomFor.weight);
  });
  // The panel closes itself once there is room.
  $effect(() => {
    if (roomFor && !roomNeed) roomFor = null;
  });
  const roomRows = $derived(heavyCarried(session.state).map((entry) => ({ key: entry.key, label: entry.label, tag: weightTag(entry.weight) })));
  function onRoom(kind: "take" | "pickup" | "buy" | "section", id: string): void {
    if (kind === "take") {
      const row = section.takes?.find((entry) => entry.id === id);
      if (row) roomFor = { row: id, label: row.item.label, weight: addedWeight(session.state, row.item) };
    } else if (kind === "pickup") {
      const drop = dropsHere(section, session.state).find((entry) => entry.id === id);
      if (drop) roomFor = { row: id, label: drop.item.label, weight: dropWeight(session.state, drop) };
    } else if (kind === "buy") {
      const offer = section.offers?.find((entry) => entry.id === id);
      const item = offer ? offerItem(offer) : null;
      if (offer) roomFor = { row: id, label: item?.label ?? offer.label, weight: item ? addedWeight(session.state, item) : 1 };
    } else roomFor = { row: "@section", label: "", weight: 0 };
  }
  function onDrop(key: string): void {
    if (!cardsReady || !roomFor) return;
    session = dropThing(plainSession(), book, key, roomFor.row === "@section" ? undefined : roomFor.row);
  }
  function onTake(id: string): void {
    if (!cardsReady) return;
    try {
      session = takeRow(plainSession(), book, demoSystem, id);
    } catch {
      /* the row can't be taken now */
    }
  }
  function onPickUp(id: string): void {
    if (!cardsReady) return;
    try {
      session = pickUp(plainSession(), book, demoSystem, id);
    } catch {
      /* no room */
    }
  }
  function onLose(id: string): void {
    if (!cardsReady) return;
    try {
      session = loseOne(plainSession(), book, demoSystem, id);
    } catch {
      /* already given up */
    }
  }
  function onEat(): void {
    if (!cardsReady) return;
    try {
      session = eatRation(plainSession(), book, demoSystem);
    } catch {
      /* can't eat now */
    }
  }
  function onSell(id: string): void {
    if (!cardsReady) return;
    session = sellTreasure(plainSession(), book, demoSystem, id);
  }
  function onUseWeapon(id: string): void {
    if (!ready || diceRolling) return;
    session = useWeapon(plainSession(), id);
  }

  /** P44, §563's shape: "The guards are still there. Clear them with the spell, the bow or the fight." */
  function obstacleWhy(label: string): string {
    const who = label.replace(/^Deal with\s+/i, "");
    const item = section.obstacle?.item.label ?? "item";
    return `${who.charAt(0).toUpperCase()}${who.slice(1)} ${/s$/i.test(who) ? "are" : "is"} still there. Clear them with the spell, the ${item} or the fight.`;
  }
  const dealView = $derived.by(() => {
    const obstacle = section.obstacle;
    if (!obstacle) return null;
    const rolled = here?.obstacle ?? null;
    const hasItem = countOf(session.state, obstacle.item.id) > 0;
    const castOn = conditionHolds({ op: "canCast", spell: obstacle.spell.spell }, session.state);
    const fightStarted = Boolean(fightFor(session.state, section.id)) || session.state.pending?.kind === "combat";
    const cleared = obstacleCleared(section, session.state);
    const parts = targetParts({ stat: obstacle.test.stat, ...(obstacle.test.skill ? { skill: obstacle.test.skill } : {}), ...(obstacle.test.modifier ? { modifier: obstacle.test.modifier } : {}) }, session.state, demoSystem);
    const formula = formulaText(formulaTerms(obstacle.test.dice, statLabel(demoSystem, obstacle.test.stat), parts.stat, parts.modifier));
    // P49: a real spell names who is gone ("Deal with the guards": "The guards are gone.").
    const spellGone = spellSucceededHere(session.state, obstacle.spell.spell as SpellKind) ? `The ${obstacle.label.replace(/^Deal with (?:the )?/i, "")} are gone. There is no fight.` : "";
    const line = castOn
      ? spellGone || "The spell clears the way. There is no fight."
      : rolled?.success
        ? `Your ${obstacle.item.label} clears the way. There is no fight.`
        : obstacleFight(section, session.state)
          ? rolled
            ? `The ${obstacle.item.label} failed, so you fight.`
            : `With no spell and no ${obstacle.item.label}, you fight.`
          : "";
    return {
      title: obstacle.label,
      spell: { label: obstacle.spell.label, checked: castOn, locked: rolled !== null || fightStarted },
      test: {
        label: obstacle.test.label,
        formula,
        available: hasItem && !rolled && !castOn && !fightStarted && !cleared && !spellCastPending(session.state),
        why: hasItem ? null : partsReason(["You don't have a ", { b: obstacle.item.label }, "."]),
        roll: rolled,
      },
      line,
    };
  });
  function onRollObstacle(): void {
    if (!cardsReady || rollBusy) return;
    const next = rollObstacle(plainSession(), book, demoSystem, Math.random);
    const roll = next.state.here?.obstacle;
    if (!roll) return;
    startRoll(roll.faces, () => {
      session = next;
    });
  }

  /** P44, dev mode: ?dev=1, remembered for this browser tab. Regular players never see any of it. */
  const devMode = typeof location !== "undefined" && devModeOn(location.search, typeof sessionStorage === "undefined" ? null : sessionStorage);
  let devFlags = $state<DevFlag[]>(devMode && typeof localStorage !== "undefined" ? readFlags(localStorage) : []);
  /** The section every choice is open on, after Flag this, until the player leaves it. */
  let devOpen = $state<string | null>(null);
  let devNeeds = $state("");
  $effect(() => {
    if (devOpen !== null && devOpen !== section.id) {
      devOpen = null;
      devNeeds = "";
    }
  });
  const BUILD = `gamebook-player 0.1.0 (${runtime})`;
  function saveFlags(next: DevFlag[]): void {
    devFlags = next;
    writeFlags(typeof localStorage === "undefined" ? null : localStorage, next);
  }
  function onFlag(choiceId: string): void {
    const choice = section.choices?.find((entry) => entry.id === choiceId);
    if (!devMode || !choice?.when) return;
    const facts = routeFacts(choice.when, session.state, (id) => keywordLabel(book, id), (id) => tickLabel(book, id));
    const reasonText = (reason: ReasonText | null) => (reason ? `${reason.lead}${reason.name}${reason.tail}${(reason.more ?? []).map((part) => part.name + part.tail).join("")}` : "");
    const flag: DevFlag = {
      section: section.id,
      kind: "choice",
      choice: { id: choice.id, label: choice.label, to: choice.to ?? "" },
      reason: heldSummary(facts),
      otherMuted: choiceRows.filter((row) => row.id !== choiceId && !row.available).map((row) => ({ label: row.label, to: row.to, reason: reasonText(row.because) })),
      sheet: sheetSnapshot(session.state),
      time: new Date().toISOString(),
      book: book.title,
      build: BUILD,
    };
    saveFlags([...devFlags, flag]);
    devOpen = section.id;
    devNeeds = needsSummary(facts);
  }
  function onFlagWeapon(): void {
    if (!devMode || !section.combat) return;
    saveFlags([
      ...devFlags,
      { section: section.id, kind: "fight", fight: section.combat.label, reason: "no weapon on sheet", sheet: sheetSnapshot(session.state), time: new Date().toISOString(), book: book.title, build: BUILD },
    ]);
    session = flagNoWeapon(plainSession(), book);
  }
  const devLine = $derived(devOpen === section.id && devNeeds ? flaggedLine(section.id, devNeeds) : "");
  function downloadFlags(): void {
    const blob = new Blob([JSON.stringify(devFlags, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "flags.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  /** P44: the fight card's No weapon line, while Weapon is None and the fight does not already count it. */
  const noWeaponView = $derived.by(() => {
    const combat = section.combat;
    if (!combat || session.state.weapon !== null || combat.unarmed) return null;
    return { flagged: Boolean(fightFor(session.state, section.id)?.devArmed) };
  });
  /** P50: the checkers game's dice are the ones moving. */
  let checkersRolling = $state(false);
  const checkersView = $derived.by(() => {
    const game = section.checkers;
    if (!game) return null;
    const here = checkersHere(section, session.state);
    return {
      formula: formulaText(formulaTerms(CHECKERS_ROLL.dice, statLabel(demoSystem, "talent"), effectiveStat(demoSystem, session.state, "talent"), 0)),
      roll: here?.roll ?? null,
      selected: here?.selected ?? null,
      refusal: checkersRefused(section, session.state) ? refusalLine(section) : "",
      stake: game.stake,
      cap: game.cap,
      won: session.state.checkersWon,
      gold: session.state.gold,
      resultLine: checkersResultLine(section, session.state),
    };
  });

  /** Gold and gross wins move as the dice land, not before. */
  function landCheckers(next: Session, flickerAt?: number[]): void {
    startRoll(next.state.checkers?.roll.faces ?? [], () => {
      checkersRolling = false;
      session = next;
    }, flickerAt);
    checkersRolling = diceRolling;
  }

  function onPlayCheckers(): void {
    if (!cardsReady || rollBusy || !checkersCanPlay(section, session.state)) return;
    landCheckers(playCheckers(plainSession(), book, demoSystem, Math.random));
  }

  function onSelectCheckersDie(index: number): void {
    if (!cardsReady) return;
    session = selectCheckersDie(plainSession(), book, index);
  }

  function onRerollCheckers(): void {
    const selected = checkersHere(section, session.state)?.selected ?? null;
    if (!cardsReady || rollBusy || selected === null || fortuneNow < demoSystem.fortuneRerollCost) return;
    landCheckers(rerollCheckersDie(plainSession(), book, demoSystem, Math.random), [selected]);
  }

  /** P50: a won fort fight's change to the assault value, under the card while the win is held. */
  const assaultWinLine = $derived.by(() => {
    const now = shownState.assaultValue;
    const before = session.state.assaultValue;
    if (arrival?.kind !== "combat" || now === null || now === before) return "";
    const line = assaultChange(now - (before ?? 0), now);
    return line.name + line.tail;
  });

  /** P43: the series test card's parts. */
  const seriesView = $derived.by(() => {
    const series = section.seriesTest;
    if (!series) return null;
    const here = session.state.series?.sectionId === section.id ? session.state.series : null;
    const rolls = here?.rolls ?? [];
    const castOn = series.canCast ? conditionHolds({ op: "canCast", spell: series.canCast.spell }, session.state) : false;
    const judged = here ? { ...session.state, ...here.base, stats: { ...here.base.stats } } : session.state;
    const parts = targetParts({ stat: series.stat, ...(series.skill ? { skill: series.skill } : {}) }, judged, demoSystem);
    const skill = parts.skill ? { label: skillLabel(parts.skill), bonus: parts.skillBonus } : undefined;
    const armour = parts.armour ? { label: ARMOUR_LABEL[parts.armour.kind], penalty: parts.armour.penalty } : null;
    const formula = formulaText(formulaTerms(series.dice, statLabel(demoSystem, series.stat), parts.stat, parts.modifier, skill, [], armour));
    const failWords = ["No fail", "One fail", "Two fails", "Three fails"];
    const ways = series.woundsByFails.map((count, fails) => `${failWords[fails] ?? `${fails} fails`}: ${count} ${count === 1 ? "Wound" : "Wounds"}`).join(" · ");
    const rule = `${ways}.${series.ignoresArmour ? " These Wounds ignore armour." : ""} Double 1 always passes · double 6 always fails.`;
    const needed = seriesRollsNeeded(section, session.state);
    const done = seriesDone(section, session.state);
    const count = series.woundsByFails.length;
    void count;
    const live: LiveBlock[] = done && here
      ? resultBlocks("", [{ op: "wound", count: Math.max(0, (here.base.stats.vitality ?? 0) - (session.state.stats.vitality ?? 0)) || 0, ...(series.ignoresArmour ? { ignoresArmour: true as const } : {}) }], sheetOf(here.base), sheetOf(session.state), [], liveContext, adventureOver(book, session.state) ? "" : thenLine(true))
      : [];
    return {
      label: series.label,
      formula,
      rule,
      rolls,
      needed,
      cast: series.canCast ? { label: series.canCast.label, checked: castOn, locked: rolls.length > 0 || Boolean(forced) } : null,
      selected: here?.selected ?? null,
      live,
    };
  });
  /** P43: a stand-in spell box on the section's test, which counts as a pass. */
  const castBox = $derived.by(() => {
    const cast = section.castInstead;
    if (!cast) return null;
    const checked = conditionHolds({ op: "canCast", spell: cast.spell }, session.state);
    return { label: cast.label, checked, line: checked ? "The spell counts as a pass, so there is nothing to roll. Choose below." : "" };
  });
  /** P43: armour can't change while something is held on this section. */
  const armourWhy = $derived(armourLocked(session.state) || Boolean(arrival) ? "Finish the current test, fight or payment, or take the turn, before you change armour." : "");
  /** P32: after a pass that turns to a section, Pass is the only way on, so the choices go. */
  const passWaiting = $derived(Boolean(heldRoll?.success && passTo));
  const combatRolls = $derived.by(() => {
    const combat = section.combat;
    if (!combat) return [];
    if (arrival?.kind === "combat") return rollsFor(arrival.session, combat.id);
    return rollsFor(session, combat.id);
  });
  const combatVitality = $derived.by(() => {
    const combat = section.combat;
    if (!combat) return { current: 0, max: 0 };
    const source = arrival?.kind === "combat" ? arrival.session : session;
    const max = demoSystem.stats.find((stat) => stat.id === combat.wound.stat)?.max ?? 0;
    return { current: source.state.stats[combat.wound.stat] ?? 0, max };
  });
  const continueTo = $derived(arrival?.kind === "combat" ? arrival.session.state.sectionId : "");
  const continueTitle = $derived(
    arrival?.kind === "combat" ? sectionTitle(book.sections, arrival.session.state.sectionId) : "",
  );
  /**
   * P33: a fight with no losing section was lost. P37: or a test's Wound took Vitality to 0. The card
   * replaces the passage, and the fight or the settled test.
   */
  const gameOver = $derived(phase === "play" && !arrival && adventureOver(book, session.state));
  const overLines = $derived.by(() => {
    const ended = endedBy(book, session.state);
    if (ended === "test-wound") return { happened: woundOverLine(section.id), why: WOUND_OVER_WHY };
    // P39: Vitality to 0 by hand on a Manual section.
    if (ended === "manual") return { happened: woundOverLine(section.id), why: MANUAL_OVER_WHY };
    return { happened: gameOverLine(section.id, section.combat?.label ?? ""), why: FIGHT_OVER_WHY };
  });
  const defeated = $derived(
    arrival?.kind === "combat" && section.combat !== undefined && arrival.session.state.sectionId === section.combat.defeatSection,
  );

  onMount(() => {
    let ignore = false;
    const onKey = (event: KeyboardEvent) => {
      if ((event.key === "r" || event.key === "R") && !event.ctrlKey && !event.metaKey && !event.altKey) {
        // R rolls the test card on screen, as its Roll button says. Typing in a field never rolls.
        const target = event.target;
        if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return;
        if (phase !== "play" || (view !== "read" && view !== "test")) return;
        // P47: or the Roll one die card's button, while it is enabled.
        const button = [...document.querySelectorAll<HTMLButtonElement>('[data-testid="roll-test"], [data-testid="die-roll-btn"], [data-testid="die-table-btn"]')].find((entry) => !entry.disabled);
        if (!button || button.disabled) return;
        event.preventDefault();
        button.click();
        return;
      }
      if (event.key !== "Escape") return;
      const target = event.target;
      const leavingSearch = target instanceof HTMLInputElement && target.dataset.navEsc === "back";
      if ((target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && !leavingSearch) return;
      if (view === "test") {
        event.preventDefault();
        backView();
        return;
      }
      if (panelOpen && view === "read") {
        event.preventDefault();
        closePanel();
        return;
      }
      if (history.length === 0) return;
      event.preventDefault();
      backView();
    };
    window.addEventListener("keydown", onKey);
    void (async () => {
      try {
        const record = testFixture ? await store.load(saveSlot(fixtureBook.id)) : null;
        imported = (await store.listBooks()).map((entry) => entry.book);
        const next: Record<string, SaveRecord | null> = {};
        for (const entry of imported) next[entry.id] = await store.load(saveSlot(entry.id));
        otherSaves = next;
        if (ignore) return;
        if (testFixture) {
          const migrated = migrateSave(record, demoSystem, fixtureBook);
          book = fixtureBook;
          if (migrated && canRestore(migrated.session, fixtureBook, demoSystem)) {
            session = migrated.session;
            bookmarks = migrated.bookmarks;
            if (migrated.session.state.pending?.kind === "test") panelOpen = true;
          } else {
            session = land(startSession(fixtureBook, demoSystem, fixtureHero(demoSystem)));
          }
          phase = "play";
        } else {
          // The most recently saved imported book comes back in play. With no save there is no book in play.
          let latest: { target: Book; migrated: NonNullable<ReturnType<typeof migrateSave>>; at: string } | null = null;
          for (const entry of imported) {
            const migrated = migrateSave(next[entry.id] ?? null, demoSystem, entry);
            if (!migrated || !canRestore(migrated.session, entry, demoSystem)) continue;
            const at = next[entry.id]?.savedAt ?? "";
            if (!latest || at > latest.at) latest = { target: entry, migrated, at };
          }
          if (latest) {
            book = latest.target;
            session = latest.migrated.session;
            bookmarks = latest.migrated.bookmarks;
            if (latest.migrated.session.state.pending?.kind === "test") panelOpen = true;
            phase = "play";
          }
        }
      } catch (error) {
        saveError = error instanceof Error ? error.message : "Could not read the save.";
      } finally {
        if (!ignore) {
          if (phase === "loading") {
            phase = "none";
            view = "library";
          }
          ready = true;
        }
      }
    })();
    return () => {
      ignore = true;
      window.removeEventListener("keydown", onKey);
    };
  });

  onDestroy(() => {
    clearMotion();
    stopDiceSound();
    window.clearTimeout(savingTimer);
    window.clearTimeout(lockToastTimer);
  });

  function currentRecord(): SaveRecord {
    return {
      version: SAVE_VERSION,
      savedAt: new Date().toISOString(),
      session: $state.snapshot(session),
      bookmarks: $state.snapshot(bookmarks),
    };
  }

  function queueSave(record: SaveRecord): void {
    const generation = ++saveGeneration;
    writing = true;
    saveElapsed = 0;
    window.clearTimeout(savingTimer);
    savingTimer = window.setTimeout(() => {
      if (saveGeneration === generation && writing) saveElapsed = SAVING_DELAY_MS;
    }, SAVING_DELAY_MS);
    writes = writes
      .catch(() => undefined)
      .then(async () => {
        const hook = readSaveHook(typeof sessionStorage === "undefined" ? null : sessionStorage);
        if (hook.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, hook.delayMs));
        if (hook.fail) throw new Error("storage refused");
        await store.save(saveSlot(book.id), record);
      })
      .then(() => {
        if (generation !== saveGeneration) return;
        window.clearTimeout(savingTimer);
        writing = false;
        saveElapsed = 0;
        saveClock = formatSaveClock(new Date());
        settled = "saved";
        saveCount += 1;
        saveError = "";
      })
      .catch(() => {
        if (generation !== saveGeneration) return;
        window.clearTimeout(savingTimer);
        writing = false;
        saveElapsed = 0;
        settled = "failed";
      });
  }

  $effect(() => {
    // Nothing is written during creation. The first write comes after Begin.
    if (!ready || switching || phase !== "play") return;
    queueSave(currentRecord());
  });

  function retrySave(): void {
    queueSave(currentRecord());
  }

  function plainSession() {
    return $state.snapshot(session);
  }

  function show(next: ViewName): void {
    if (next === view) return;
    if (view === "test" && next === "read") {
      backView();
      return;
    }
    history = [...history, { view, scroll: window.scrollY }].slice(-10);
    view = next;
    queueMicrotask(() => {
      window.scrollTo(0, 0);
      mainEl?.focus();
    });
  }

  function backView(): void {
    const previous = history[history.length - 1];
    if (!previous) return;
    history = history.slice(0, -1);
    view = previous.view;
    const scroll = previous.scroll;
    queueMicrotask(() => {
      mainEl?.focus({ preventScroll: true });
      window.scrollTo(0, scroll);
    });
  }

  function openPanel(): void {
    panelOpen = true;
  }

  function closePanel(): void {
    const scroll = window.scrollY;
    panelOpen = false;
    queueMicrotask(() => {
      document.getElementById("open-test")?.focus({ preventScroll: true });
      window.scrollTo(0, scroll);
    });
  }

  function openFullTest(): void {
    if (view === "read") show("test");
  }

  function onChoose(choiceId: string): void {
    clearMotion();
    arrival = null;
    panelOpen = false;
    openChoice = null;
    session = land(choose(plainSession(), book, demoSystem, choiceId, devOpen === section.id));
  }

  /**
   * P38: picking an option that starts a test opens its compact card under it. A held failed roll on
   * another option settles now, so Fortune on it ends. One card is open at a time.
   */
  function onPickTest(choiceId: string): void {
    if (diceRolling || commitBusy) return;
    if (activeChoice?.id === choiceId) return;
    const next = startChoiceTest(plainSession(), book, choiceId);
    if (next !== session) session = next;
    openChoice = { sectionId: section.id, id: choiceId };
    skillPick = null;
  }

  /** P38: Close backs out of an option's test before the dice are rolled. */
  function onCloseTest(): void {
    if (activeChoice) {
      if (heldTest) return;
      const id = activeChoice.id;
      openChoice = null;
      queueMicrotask(() => document.querySelector<HTMLElement>(`[data-testid="choice-${id}"]`)?.focus());
      return;
    }
    closePanel();
  }

  /** P38: the "Test with" pick, until the dice are rolled. */
  function onPickSkill(id: string): void {
    if (heldTest || diceRolling) return;
    skillPick = { key: pickKey, skill: id };
  }

  /** P37, Never skip: Continue → §N, the only way on from a section whose enter jump applies. */
  function onTakeJump(): void {
    if (commitBusy || !forced) return;
    clearMotion();
    arrival = null;
    panelOpen = false;
    session = land(takeJump(plainSession(), book, demoSystem));
    queueMicrotask(() => window.scrollTo(0, 0));
  }

  function onRollTest(faces?: number[]): void {
    if (diceRolling || !canStartRoll(heldTest !== null, rollBusy)) return;
    const test = activeTest;
    if (!test) return;
    rollBusy = true;
    try {
      // P38: an option's own test, or the section's; a two-skill test rolls with the picked skill.
      const choice = activeChoice;
      const next = choice
        ? rollChoiceTest(plainSession(), book, demoSystem, choice.id, Math.random, faces, testSkillId)
        : holdTestRoll(plainSession(), book, demoSystem, Math.random, faces, testSkillId);
      const pending = next.state.pending;
      if (!pending || pending.kind !== "test") return;
      startRoll(pending.roll.faces, () => {
        session = next;
      });
    } finally {
      rollBusy = false;
    }
  }

  function onSelectDie(index: number): void {
    if (diceRolling || testLockedByDieTable) return;
    session = selectTestDie(plainSession(), index);
  }

  function onRerollDie(): void {
    if (diceRolling || testLockedByDieTable || !heldTest || heldTest.selected === null) return;
    if (fortuneNow < demoSystem.fortuneRerollCost) return;
    const index = heldTest.selected;
    const face = 1 + Math.floor(Math.random() * 6);
    const next = rerollTestDie(plainSession(), book, demoSystem, index, Math.random, face);
    startRoll(heldTest.roll.faces, () => {
      session = next;
    }, [index]);
  }

  function onRollCombat(): void {
    if (diceRolling || arrival || adventureOver(book, session.state)) return;
    combatSelected = null;
    const before = plainSession();
    const next = rollCombatRound(before, book, demoSystem, Math.random);
    const roll = next.state.rolls[next.state.rolls.length - 1];
    startRoll(roll?.faces ?? [], () => {
      // P35: after an automatic re-roll (Disadvantage, a two-handed first 6), the new die is selected.
      combatSelected = autoRerolledDie(roll);
      // P39: a win that stays here to open the choices is held too, so Fortune can still re-roll it.
      if (next.state.sectionId !== session.state.sectionId || fightWon(section, next.state)) arrival = { kind: "combat", session: next, base: before.state };
      else session = next;
    }, undefined, "combat");
  }

  function onSelectCombatDie(index: number): void {
    if (diceRolling) return;
    combatSelected = combatSelected === index ? null : index;
  }

  /**
   * Re-rolls the selected fight die with Fortune or, once a round, with Advantage. A round that has
   * just ended the fight can still be re-rolled before the player continues.
   */
  function onRerollCombat(by: "fortune" | "advantage" = "fortune"): void {
    if (diceRolling || combatSelected === null || adventureOver(book, session.state)) return;
    if (by === "fortune" && combatFortune < demoSystem.fortuneRerollCost) return;
    const last = combatRolls[combatRolls.length - 1];
    if (!last) return;
    const index = combatSelected;
    const face = 1 + Math.floor(Math.random() * 6);
    const held = arrival?.kind === "combat" ? arrival : null;
    let next: Session;
    let base: GameState;
    try {
      if (held) {
        base = held.base;
        next = rerollFinalRound($state.snapshot(held.session) as Session, $state.snapshot(held.base) as GameState, book, demoSystem, index, Math.random, face, by);
      } else {
        const before = plainSession();
        base = combatRoundStart(before, book, demoSystem);
        next = rerollCombatDie(before, book, demoSystem, index, Math.random, face, by);
      }
    } catch {
      return;
    }
    startRoll(last.faces, () => {
      combatSelected = null;
      if (next.state.sectionId !== session.state.sectionId || fightWon(section, next.state)) {
        arrival = { kind: "combat", session: next, base };
      } else {
        arrival = null;
        session = next;
      }
    }, [index], "combat");
  }

  /** P35: skips a test the section offers. The fight opens without the success modifier. */
  function onSkipTest(): void {
    if (diceRolling || commitBusy || heldTest) return;
    commitBusy = true;
    session = land(skipTest(plainSession(), book, demoSystem));
    commitBusy = false;
  }

  function onFightBox(id: string, checked: boolean): void {
    if (diceRolling || arrival) return;
    session = tickFightBox(plainSession(), book, id, checked);
  }

  function onArriveTest(): void {
    if (commitBusy || !heldTest) return;
    commitBusy = true;
    const next = acceptTest(plainSession(), book, demoSystem);
    panelOpen = false;
    // P35: a result that opens the fight here keeps the player on this screen, with the fight below.
    if (view === "test" && next.state.sectionId !== session.state.sectionId) {
      const previous = history[history.length - 1];
      if (previous?.view === "read") history = history.slice(0, -1);
      view = "read";
    }
    session = land(next);
    commitBusy = false;
  }

  function onArriveCombat(): void {
    if (commitBusy || !arrival) return;
    commitBusy = true;
    session = land(arrival.session);
    arrival = null;
    commitBusy = false;
  }

  /** P39, Adjust your sheet: one step by hand. The first change on a visit is the turn Undo takes back. */
  function onAdjust(what: SheetValue, by: 1 | -1): void {
    if (!ready || commitBusy || diceRolling) return;
    session = adjustSheet(plainSession(), book, demoSystem, what, by);
  }

  /** P43: Ignore this Wound with armour on a test result held here. */
  function onTestWound(index: number, on: boolean): void {
    if (!ready || commitBusy || diceRolling) return;
    try {
      session = toggleTestWound(plainSession(), book, demoSystem, index, on);
    } catch {
      /* the toggle is no longer offered */
    }
  }

  /** P43: the same toggle on a Wound taken on arrival. */
  function onArrivalWound(index: number, on: boolean): void {
    if (!ready || commitBusy || diceRolling) return;
    try {
      session = toggleArrivalWound(plainSession(), book, demoSystem, index, on);
    } catch {
      /* the toggle is no longer offered */
    }
  }

  /** P43: the toggle on the current fight round's Wound, held before the turn or not. */
  function onRoundWound(_index: number, on: boolean): void {
    if (!ready || commitBusy || diceRolling) return;
    try {
      const held = arrival?.kind === "combat" ? arrival : null;
      if (held) {
        const next = toggleFinalRoundArmour($state.snapshot(held.session) as Session, $state.snapshot(held.base) as GameState, book, demoSystem, on);
        if (next.state.sectionId !== session.state.sectionId || fightWon(section, next.state)) arrival = { kind: "combat", session: next, base: held.base };
        else {
          arrival = null;
          session = next;
        }
        return;
      }
      const before = plainSession();
      const next = toggleRoundArmour(before, book, demoSystem, on);
      if (next.state.sectionId !== session.state.sectionId) arrival = { kind: "combat", session: next, base: combatRoundStart(before, book, demoSystem) };
      else session = next;
    } catch {
      /* the toggle is no longer offered */
    }
  }

  /** P43: the test a Wound asks for in a fight. */
  function onWoundTest(): void {
    if (diceRolling || rollBusy) return;
    const next = rollWoundTest(plainSession(), book, demoSystem, Math.random);
    const roll = next.state.rolls[next.state.rolls.length - 1];
    startRoll(roll?.faces ?? [], () => {
      session = next;
    }, undefined, "combat");
  }

  /** P43, Pay here: one payment, saved as it is made. */
  function onPay(id: string): void {
    if (!ready || commitBusy || diceRolling) return;
    try {
      session = payOffer(plainSession(), book, demoSystem, id);
    } catch {
      /* the row can't be paid for now */
    }
  }


  /** P49: whether the spell's Cast is open here now (the engine decides), with the handoff's reason when not. */
  function castState(spell: SpellKind, context: SpellCastContext): { why: string; locked: boolean } {
    const state = session.state;
    if (isNoMagicCombat(section, state)) return { why: NO_MAGIC, locked: true };
    if (spellTriedHere(state, spell)) return { why: ALREADY_TRIED, locked: true };
    if (!hasSpell(state, spell)) {
      const ring = spell === "flight" && featherRingCharges(state) > 0;
      return { why: ring ? "" : missingSpell(spell, SPELL_LABELS[spell]), locked: true };
    }
    return { why: "", locked: castWhy(book, demoSystem, state, spell, context) !== null };
  }

  /** P49: one place a spell can be cast on this section. */
  function makeSpellView(spell: SpellKind, context: SpellCastContext, opts: { buttonLabel?: string; successNote?: string; succeeded?: boolean } = {}): SpellCastView {
    const here = spellCastHere(session.state);
    const active = here?.active?.spell === spell && here.active.context === context ? here.active : null;
    const flight = spell === "flight";
    return {
      spell,
      hasSpell: hasSpell(session.state, spell),
      ringCharges: flight ? featherRingCharges(session.state) : 0,
      ringOpen: flight && (context === "section" || context === "fight-unless") ? featherRingOpen(book, demoSystem, session.state, context) : false,
      succeeded: opts.succeeded ?? spellSucceededHere(session.state, spell),
      ringUsed: flight && Boolean(here?.ringUsed),
      active,
      ...castState(spell, context),
      fortune: fortuneNow,
      fortuneMax: fortuneStat?.max ?? 0,
      fortuneCost: demoSystem.fortuneRerollCost,
      vitality: session.state.stats.vitality ?? 0,
      buttonLabel: opts.buttonLabel ?? "",
      successNote: opts.successNote ?? "",
      onCast: () => onCastSpell(spell, context),
      onUseRing: flight ? () => onUseFeatherRing(context) : undefined,
      onSelectDie: onSelectSpellDie,
      onRerollDie: onRerollSpellDie,
      onResolveFail: onResolveSpellFail,
    };
  }

  /** P49: a failed cast waits for Fortune or Destroy / Keep: the section's own roll waits too. */
  const castWaiting = $derived(spellCastPending(session.state));

  /** P49: the Dispel (§28, §354) or Flight (§225, §342, §572) cast on the section's test. */
  const testSpellView = $derived.by(() => {
    const spell = section.castInstead?.spell as SpellKind | undefined;
    if (!spell || !spellKindOf(`${spell}-spell`)) return null;
    return makeSpellView(spell, "section", { successNote: spell === "flight" ? "The way to the top is open." : "It counts as a pass." });
  });

  /** P49: the Swim cast on a series test (§388). */
  const seriesSpellView = $derived.by(() => {
    const spell = section.seriesTest?.canCast?.spell as SpellKind | undefined;
    if (!spell || !spellKindOf(`${spell}-spell`)) return null;
    return makeSpellView(spell, "section", { successNote: "It counts as one passed test." });
  });

  /** P49: the Fireball cast on Deal with the guards (§563). */
  const dealSpellView = $derived.by(() => {
    const spell = section.obstacle?.spell.spell as SpellKind | undefined;
    if (!spell || !spellKindOf(`${spell}-spell`)) return null;
    return makeSpellView(spell, "section");
  });

  /** P49: a choice that needs a cast (§462's Flight). */
  const sectionSpellOfferView = $derived(section.spellOffer ? makeSpellView(section.spellOffer, "section") : null);

  /** P49: the Flight cast (or Feather ring) that removes a flight fight's Disadvantage. */
  const combatFlightView = $derived(
    section.combat?.unless?.some((box) => box.spell === "flight")
      ? makeSpellView("flight", "fight-unless", { successNote: "Disadvantage removed for this fight." })
      : null,
  );

  /** P49: rounds counted on this visit's fight, and the fight's spell records. */
  const fightRound = $derived(combatSource.pending?.kind === "combat" && combatSource.pending.sectionId === section.id ? combatSource.pending.round : 0);
  const fightHere = $derived(fightFor(combatSource, section.id));

  /** P49: Fireball on a group fight, while the player holds one (or its cast is shown). */
  const combatFireballView = $derived.by(() => {
    const combat = section.combat;
    if (!combat?.group || combat.noMagic || wonFight || defeated || arrival) return null;
    const here = spellCastHere(session.state);
    const shown = here?.active?.spell === "fireball" && here.active.context === "fight-fireball";
    if (!hasSpell(session.state, "fireball") && !shown && !spellTriedHere(session.state, "fireball")) return null;
    // The success line stays while the round it won is the latest.
    const justWon = fightRound > 0 && (fightHere?.fireballRounds ?? []).includes(fightRound);
    return makeSpellView("fireball", "fight-fireball", { buttonLabel: `Cast Fireball spell (win round ${fightRound + 1})`, succeeded: justWon });
  });

  /** P49: Invulnerability after a lost round, while the player holds one (or its cast is shown). */
  const combatInvulnerabilityView = $derived.by(() => {
    const combat = section.combat;
    if (!combat || combat.noMagic || wonFight || arrival) return null;
    const here = spellCastHere(session.state);
    const shown = here?.active?.spell === "invulnerability" && here.active.context === "fight-invulnerability";
    const justCast = fightRound > 0 && (fightHere?.invulnerableRounds ?? []).includes(fightRound);
    const open = invulnerableRound(section, session.state) !== null;
    if (!open && !justCast && !(shown && here?.active?.outcome === "pending")) return null;
    if (!hasSpell(session.state, "invulnerability") && !shown && !spellTriedHere(session.state, "invulnerability")) return null;
    return makeSpellView("invulnerability", "fight-invulnerability", {
      buttonLabel: "Cast Invulnerability spell (ignore Wound)",
      successNote: "The Wound from this round is ignored.",
      succeeded: justCast,
    });
  });

  /** P49: the Heal spell's Cast on the Character sheet, with the reason when it is disabled. */
  const healCast = $derived.by((): SpellCastView => {
    const state = session.state;
    const max = state.maxima.vitality ?? demoSystem.stats.find((stat) => stat.id === "vitality")?.max ?? 0;
    const why = isNoMagicCombat(section, state)
      ? NO_MAGIC
      : spellTriedHere(state, "heal")
        ? ALREADY_TRIED
        : (state.stats.vitality ?? 0) >= max
          ? "Vitality is already full."
          : "";
    const locked = Boolean(arrival) || Boolean(forced) || diceRolling || castWhy(book, demoSystem, state, "heal", "sheet-heal") !== null;
    return { ...makeSpellView("heal", "sheet-heal"), why, locked };
  });

  /** P49: every cast is one undo step; a Fireball that wins the last round may move the player on. */
  function onCastSpell(spell: SpellKind, context: SpellCastContext): void {
    if (!ready || diceRolling || forced || arrival) return;
    try {
      session = land(castSpell(plainSession(), book, demoSystem, spell, context, Math.random));
    } catch {
      // The control was disabled for this reason; nothing changes.
    }
  }

  function onUseFeatherRing(context: SpellCastContext): void {
    if (!ready || diceRolling || forced || arrival) return;
    try {
      session = useFeatherRing(plainSession(), book, demoSystem, context);
    } catch {
      // As above.
    }
  }

  function onSelectSpellDie(index: number): void {
    if (!ready || diceRolling) return;
    session = selectCastDie(plainSession(), index);
  }

  function onRerollSpellDie(): void {
    if (!ready || diceRolling) return;
    session = land(rerollCastDie(plainSession(), book, demoSystem, Math.random));
  }

  function onResolveSpellFail(choice: "destroy" | "keep"): void {
    if (!ready || diceRolling) return;
    session = resolveFailedCast(plainSession(), book, demoSystem, choice);
  }

  /** P49, §572's shape: Try Climbing again after a failed climb. */
  function onRetryTest(): void {
    if (!ready || diceRolling) return;
    session = retryRepeatableTest(plainSession(), book);
  }

  /** P43: a stand-in spell box. */
  function onCast(spell: string, checked: boolean): void {
    if (diceRolling) return;
    session = tickCast(plainSession(), book, spell, checked, demoSystem);
  }

  /** P47: Roll one die, select it, re-roll it with Fortune, then Apply the matching case. */
  const dieRollView = $derived.by(() => {
    const roll = section.dieRoll;
    if (!roll) return null;
    const here = dieRollHere(section, session.state);
    const face = here?.face ?? null;
    const match = face === null ? null : dieRollCase(section, face);
    const applied = here?.applied ?? null;
    const rows = roll.cases.map((entry) => {
      const stat = demoSystem.stats.find((def) => def.id === entry.stat);
      const label = statLabel(demoSystem, entry.stat);
      const mine = match === entry;
      const live = applied && mine && (entry.stat === "talent" || entry.stat === "vitality")
        ? dieCaseLine(entry.line, { stat: entry.stat, label, from: applied.from, to: applied.to, asked: entry.by }, stat?.min ?? 0, Math.min(stat?.max ?? applied.to, session.state.maxima[entry.stat] ?? stat?.max ?? applied.to))
        : null;
      return { name: dieCaseFaces(entry.from, entry.to), gives: dieCaseGives(entry.name, label, entry.by), open: mine && !applied, live };
    });
    const preview = dieRolling ? (dicePreview[0] ?? null) : null;
    return { face, preview, rows, selected: here?.selected ?? false, applied: applied !== null };
  });

  function onRollDie(): void {
    if (diceRolling || rollBusy || !section.dieRoll || dieRollHere(section, session.state)) return;
    const next = rollDieRollDie(plainSession(), book, Math.random);
    dieRolling = true;
    startRoll([next.state.dieRoll?.face ?? 1], () => {
      dieRolling = false;
      session = next;
    });
  }

  function onSelectRolledDie(): void {
    if (diceRolling) return;
    session = selectDieRollDie(plainSession(), book);
  }

  function onRerollRolledDie(): void {
    const here = dieRollHere(section, session.state);
    if (diceRolling || !here || !here.selected || here.applied || fortuneNow < demoSystem.fortuneRerollCost) return;
    const next = rerollDieRollDie(plainSession(), book, demoSystem, Math.random);
    dieRolling = true;
    startRoll([next.state.dieRoll?.face ?? here.face], () => {
      dieRolling = false;
      session = next;
    });
  }

  function onApplyDie(index: number): void {
    const here = dieRollHere(section, session.state);
    const entry = section.dieRoll?.cases[index];
    if (diceRolling || !here || here.applied || !entry || dieRollCase(section, here.face) !== entry) return;
    session = applyDieRoll(plainSession(), book, demoSystem);
  }

  /** P48, §24: once the destination die is rolled, the Talent test's dice and Fortune re-roll lock. */
  const testLockedByDieTable = $derived(Boolean(section.dieTableRoll && section.test && dieTableHere(section, session.state)));

  /** P48: a die table that picks the way on. */
  let tableRolling = $state(false);
  const dieTableView = $derived.by(() => {
    const table = section.dieTableRoll;
    if (!table || !dieTableReady(section, session.state)) return null;
    const here = dieTableHere(section, session.state);
    return {
      dice: table.dice,
      faces: here?.faces ?? null,
      preview: tableRolling && diceRolling ? dicePreview.slice(0, table.dice) : null,
      selected: here?.selected ?? null,
    };
  });

  function onRollTable(): void {
    if (diceRolling || rollBusy || !section.dieTableRoll || dieTableHere(section, session.state) || !dieTableReady(section, session.state)) return;
    const next = rollDieTable(plainSession(), book, Math.random);
    tableRolling = true;
    startRoll(next.state.dieTableRoll?.faces ?? [], () => {
      tableRolling = false;
      session = next;
    });
  }

  function onSelectTableDie(index: number): void {
    if (diceRolling) return;
    session = selectDieTableDie(plainSession(), book, index);
  }

  function onRerollTableDie(): void {
    const here = dieTableHere(section, session.state);
    if (diceRolling || !here || here.selected === null || fortuneNow < demoSystem.fortuneRerollCost) return;
    const next = rerollDieTableDie(plainSession(), book, demoSystem, Math.random);
    tableRolling = true;
    startRoll(next.state.dieTableRoll?.faces ?? here.faces, () => {
      tableRolling = false;
      session = next;
    });
  }

  /** P43: test taken more than once. */
  function onRollSeries(): void {
    if (diceRolling || rollBusy) return;
    const next = rollSeries(plainSession(), book, demoSystem, Math.random);
    const roll = next.state.series?.rolls[next.state.series.rolls.length - 1];
    startRoll(roll?.faces ?? [], () => {
      session = next;
    });
  }

  function onSelectSeriesDie(index: number): void {
    if (diceRolling) return;
    session = selectSeriesDie(plainSession(), index);
  }

  function onRerollSeries(): void {
    const series = session.state.series;
    if (diceRolling || !series || series.selected === null || fortuneNow < demoSystem.fortuneRerollCost) return;
    const index = series.selected;
    const last = series.rolls[series.rolls.length - 1];
    const next = rerollSeriesDie(plainSession(), book, demoSystem, Math.random, 1 + Math.floor(Math.random() * 6));
    startRoll(last?.faces ?? [], () => {
      session = next;
    }, [index]);
  }

  /** P43, Full sheet: the armour worn. */
  function onArmour(kind: ArmourKind | null): void {
    if (!ready || armourWhy) return;
    session = setArmour(plainSession(), kind);
  }

  /** P43: Put the orb away / Use the orb again. */
  function onLasting(id: string, off: boolean): void {
    if (!ready) return;
    session = setLastingOff(plainSession(), id, off);
  }

  function onUndo(): void {
    clearMotion();
    arrival = null;
    panelOpen = false;
    openChoice = null;
    session = undo(plainSession());
  }

  /** Opens character creation. The current save stays until Begin replaces it. */
  function openCreation(): void {
    clearMotion();
    arrival = null;
    panelOpen = false;
    combatSelected = null;
    phase = "create";
    view = "read";
    history = [];
    queueMicrotask(() => {
      window.scrollTo(0, 0);
      mainEl?.focus();
    });
  }

  function onNewGame(): void {
    openCreation();
  }

  function onBegin(character: Character): void {
    session = land(startSession(book, demoSystem, character));
    bookmarks = [];
    phase = "play";
    view = "read";
    history = [];
    queueMicrotask(() => {
      window.scrollTo(0, 0);
      mainEl?.focus();
    });
  }

  function rollsFor(source: Session, id: string | undefined): RollRecord[] {
    if (!id) return [];
    return source.state.rolls.filter((roll) => roll.id === id);
  }

  function toggleBookmark(): void {
    const id = session.state.sectionId;
    bookmarks = bookmarks.includes(id) ? bookmarks.filter((entry) => entry !== id) : [...bookmarks, id];
  }

  const bookmarked = $derived(bookmarks.includes(session.state.sectionId));

  function saveSlot(id: string): string {
    return id === demoBook.id ? "demo" : id;
  }

  function sectionFor(record: SaveRecord | null, fallback: string): string {
    return record?.session.state.sectionId ?? fallback;
  }

  function exploredFor(record: SaveRecord | null): number {
    if (!record) return 0;
    return exploredSections(record.session.state.sectionId, record.session.undo);
  }

  async function openLibraryBook(id: string): Promise<void> {
    const target = imported.find((entry) => entry.id === id);
    if (!target || !ready) return;
    if (target.id !== book.id || phase !== "play") {
      switching = true;
      if (phase === "play") {
        const leavingId = book.id;
        const leavingRecord = currentRecord();
        await store.save(saveSlot(leavingId), leavingRecord);
        otherSaves = { ...otherSaves, [leavingId]: leavingRecord };
      }
      const record = await store.load(saveSlot(target.id));
      const migrated = migrateSave(record, demoSystem, target);
      book = target;
      arrival = null;
      if (migrated && canRestore(migrated.session, target, demoSystem)) {
        session = migrated.session;
        bookmarks = migrated.bookmarks;
        panelOpen = migrated.session.state.pending?.kind === "test";
        phase = "play";
        switching = false;
      } else {
        session = placeholder(target);
        bookmarks = [];
        switching = false;
        openCreation();
        return;
      }
    }
    show("read");
  }

  async function addImportedBook(next: Book): Promise<void> {
    await store.putBook({ id: next.id, book: next, addedAt: new Date().toISOString() });
    imported = [...imported.filter((entry) => entry.id !== next.id), next];
  }

  async function removeImportedBook(id: string): Promise<void> {
    if (id === demoBook.id) return;
    switching = true;
    try {
      await writes.catch(() => undefined);
      await store.clear(saveSlot(id));
      await store.deleteBook(id);
      imported = imported.filter((entry) => entry.id !== id);
      const rest = { ...otherSaves };
      delete rest[id];
      otherSaves = rest;
      if (book.id === id) {
        // The book in play is gone, so no book is in play. The Library stays open.
        clearMotion();
        book = demoBook;
        session = placeholder(demoBook);
        bookmarks = [];
        arrival = null;
        panelOpen = false;
        combatSelected = null;
        phase = "none";
        view = "library";
        history = [];
      }
    } finally {
      switching = false;
    }
  }

  const libraryCards = $derived.by(() => {
    // The Lantern Stair is a hidden test fixture, never a Library card.
    const entries = imported.filter((entry) => entry.id !== demoBook.id);
    return entries.map((entry) => {
      const record = entry.id === book.id ? currentRecord() : (otherSaves[entry.id] ?? null);
      return {
        id: entry.id,
        title: entry.title,
        author: entry.author,
        system: demoSystem.name,
        sections: entry.sections.length,
        explored: exploredFor(record),
        sectionId: sectionFor(record, entry.start),
        altCover: true,
        removable: true,
      };
    });
  });

  function screenName(name: ViewName): string {
    if (name === "sheet") return "character";
    if (name === "log") return "keywords and ticks";
    if (name === "rules") return "rules";
    if (name === "test") return "test and fight";
    if (name === "library") return "library";
    if (name === "flags") return "flagged problems";
    return "reading";
  }
</script>

<div class="app">
  <nav class="side" aria-label="Screens" data-testid="side-nav">
    <p class="brand">Gamebook Player<small>sample reader</small></p>
    <p class="book-tag" data-testid="book-title">{bookLine}</p>
    {#if creating}
      <span class="nav-step" aria-current="step" data-testid="side-new-character">New character</span>
    {/if}
    {#each navItems as item, i (item.id)}
      {@const locked = isLocked(item)}
      {#if i === 4 && noBook && !creating}
        <p class="unlock-hint" id="side-unlock" data-testid="side-unlock-hint">{UNLOCK_HINT}</p>
      {/if}
      <button
        type="button"
        class:locked
        aria-disabled={locked ? "true" : undefined}
        aria-describedby={locked ? (creating ? "side-locked-note" : "side-unlock") : undefined}
        data-testid="side-{item.id}"
        aria-current={!locked && view === item.view ? "page" : undefined}
        onclick={() => onNav(item, false)}
      >
        {#if locked}{@render padlock()}{/if}{item.label}{#if locked}<span class="sr">, locked</span>{/if}
      </button>
    {/each}
    <div class="foot">
      {#if creating}
        <p id="side-locked-note" data-testid="side-locked-note">{CREATION_NOTE}</p>
      {:else}
        <p>Back returns to the previous screen and keeps its scroll. It does not rewind the story.</p>
      {/if}
      <p class="runtime" data-testid="runtime">{runtime === "tauri" ? "Linux desktop shell" : "Web"}</p>
    </div>
  </nav>
  <main id="main" tabindex="-1" class:creating bind:this={mainEl}>
    <p class="mobile-book" data-testid="mobile-book">{bookLine}</p>
    <div class="backbar">
      {#if history.length > 0}
        {@const previous = history[history.length - 1]}
        {#if previous}
          <button type="button" class="back" data-testid="view-back" onclick={backView}>
            ← Back to {screenName(previous.view)}
          </button>
        {/if}
      {/if}
    </div>
    {#if view !== "library" && phase === "play"}
      <div class="toolbar">
        <button type="button" class="btn ghost" data-testid="undo" disabled={!ready || session.undo.length === 0} onclick={onUndo}>
          Undo turn
        </button>
        <button type="button" class="btn ghost" data-testid="new-game" disabled={!ready} onclick={onNewGame}>New game</button>
      </div>
    {/if}
    {#if saveError}
      <p class="error" data-testid="save-error">{saveError}</p>
    {/if}
    {#if phase === "loading"}
      <!-- The save is still being read. -->
    {:else if creating}
      <Creation system={demoSystem} startSection={book.start} {onBegin} />
    {:else if view === "read"}
      {#if devMode}
        <!-- P44, dev mode: test runs only. -->
        <p class="dev-bar" data-testid="dev-bar">Dev mode · <button type="button" class="illus-link dev-open" data-testid="dev-open-flags" onclick={() => show("flags")}>Flagged problems ({devFlags.length})</button> · {DEV_BAR_TAIL}</p>
      {/if}
      <div class="layout">
        {#if gameOver}
          {@render gameOverCard()}
        {:else}
          <div>
            <Reader
              {section}
              notes={skipNotes}
              ticks={mentionedTicks}
              {panelOpen}
              onOpenTest={openPanel}
              {bookmarked}
              onBookmark={toggleBookmark}
              illustrations={prefs.illus}
              onIllustrations={saveIllustration}
              onOpenArt={openViewer}
              testOpen={!forced}
              {manual}
            />
            {#if changedNow?.line}
              <!-- P41: what the app did here. Plain text, not a control. -->
              <div class="changed-here" data-testid="changed-here">
                <p data-testid="changed-here-line">Changed here: <Reason reason={changedNow.line} /></p>
                {#if changedNow.advantage}
                  <p data-testid="changed-here-note">{ADVANTAGE_NOT_APPLIED}</p>
                {/if}
              </div>
            {/if}
            {#if arrivalLive.length > 0}
              <!-- P43: a Wound taken on arrival, with Ignore this Wound with armour. -->
              <LiveResult blocks={arrivalLive} {ready} onToggle={onArrivalWound} testid="arrival-live" />
            {/if}
            {#if (section.offers?.length || section.sells) && !manual && !gameOver}
              <PayHere rows={payRows} ready={ready && !forced} {onPay} title={shopHead.title} note={shopHead.note} sells={sellRows} sold={soldLines} {onSell} onRoom={(id) => onRoom("buy", id)} />
            {/if}
            {#if takeRows.length > 0 && !manual && !gameOver}
              <!-- P44: Items here, between the passage and the choices. -->
              <ItemsHere title={ITEMS_HERE_TITLE} note={ITEMS_HERE_NOTE} rows={takeRows} lines={hereDropLines} ready={cardsReady} onTake={onTake} onRoom={(id) => onRoom("take", id)} />
            {/if}
            {#if pickRows.length > 0 && !manual && !gameOver}
              <ItemsHere kind="pickup" dashed title={PICK_UP_TITLE} note={pickNote} rows={pickRows} ready={cardsReady} onTake={onPickUp} onRoom={(id) => onRoom("pickup", id)} />
            {/if}
            {#if loseRows.length > 0 && !manual && !gameOver}
              <ItemsHere kind="lose" dashed title={LOSE_TITLE} note={loseNote} rows={loseRows} ready={cardsReady} onTake={onLose} onRoom={() => {}} />
            {/if}
            {#if eatRows.length > 0 && !manual && !gameOver}
              <ItemsHere kind="eat" title={EAT_TITLE} note="One ration here. Saved as you go. Undo turn takes it back." rows={eatRows} ready={cardsReady} onTake={onEat} onRoom={() => {}} />
            {/if}
            {#if waysBlock?.kind === "room" || (section.enter?.effects ?? []).some((effect) => effect.op === "adjustMax" && effect.by < 0) && hereDropLines.length > 0}
              <!-- P44: a lowered maximum left the hero over the heavy limit: Make room on the section. -->
              <div class="card section-room" data-testid="section-room">
                {#if waysBlock?.kind === "room"}
                  <p><Reason reason={overLimitReason(waysBlock.now, waysBlock.limit)} /></p>
                  <button type="button" class="btn" data-testid="section-make-room" disabled={!cardsReady} onclick={() => onRoom("section", "")}>Make room</button>
                {/if}
                {#each hereDropLines as line, index (index)}
                  <p class="ok-line" data-testid="section-room-live"><Reason reason={line} /></p>
                {/each}
              </div>
            {/if}
            {#if dealView && !manual && !gameOver && !forced}
              <DealWith {...dealView} spellCast={dealSpellView} ready={cardsReady} onCast={(checked) => section.obstacle && onCast(section.obstacle.spell.spell, checked)} onRoll={onRollObstacle} />
            {/if}
            {#if dieRollView && !manual && !forced}
              <DieRollCard
                {...dieRollView}
                fortune={fortuneNow}
                fortuneMax={fortuneStat?.max ?? 0}
                fortuneCost={demoSystem.fortuneRerollCost}
                ready={cardsReady || dieRolling}
                rolling={diceRolling}
                onRoll={onRollDie}
                onSelect={onSelectRolledDie}
                onReroll={onRerollRolledDie}
                onApply={onApplyDie}
              />
            {/if}
            {#if byHand}
              <!-- P42: a change the app does not apply yet. Plain text, not a control; the card below makes the edit. -->
              <p class="not-applied" data-testid="not-applied">{byHand}</p>
              <Manual rows={adjustRows} changed={changedHere} {ready} {onAdjust} note={false} />
            {/if}
            {#if forced}
              <!-- P37, Never skip: Continue is the only way on; the test, fight and choices are listed, disabled. -->
              <Choices rows={forcedRows} {ready} {onChoose} forcedTo={forced.to} onContinue={onTakeJump} />
              {#if section.combat}
                <!-- P40: the fight stays visible, muted, with the reason and no Roll control. -->
                <div class="held-fight" data-testid="held-fight">{@render fightCard()}</div>
              {/if}
            {:else if manual}
              <!-- P39: played by hand: a note, Adjust your sheet, and every section the text mentions, open. -->
              <Manual rows={adjustRows} changed={changedHere} {ready} {onAdjust} />
              <Choices rows={manualRows} {ready} {onChoose} lead="Choose:" footnote={dieLine} />
            {:else if wonGame}
              <!-- P39: the closing text stays; the You won card sits under it. -->
              <YouWon happened={wonLine(section.id)} {ready} onNewGame={onNewGame} onLibrary={() => show("library")} />
            {:else}
              {#if (panelOpen || standingTest) && section.test}
                {@render testCard(true)}
              {/if}
              {#if section.combat}
                {#if !section.obstacle || obstacleFight(section, session.state)}
                  {@render fightCard()}
                {/if}
                {#if winOpensChoices}
                  <!-- P39: a won fight opens these; before the win they are muted with a reason. -->
                  {@render dieTableCard()}
                  <Choices rows={choiceRows} {ready} {onChoose} {onFlag} {devLine} lead={section.dieTableRoll && dieTableReady(section, session.state) ? "" : fightWoundEnded(section, session.state) ? "Choose:" : WON_LEAD} footnote={dieLine} />
                {/if}
              {:else if launchedTests.length > 0}
                <!-- P38: options that start their own tests; the picked one's card opens under it. -->
                <Choices rows={choiceRows} {ready} {onChoose} {onFlag} {devLine} lead="Choose:" onPick={onPickTest} card={launchedCard} />
              {:else if checkersView}
                <CheckersCard
                  {...checkersView}
                  fortune={fortuneNow}
                  fortuneMax={fortuneStat?.max ?? 0}
                  fortuneCost={demoSystem.fortuneRerollCost}
                  ready={cardsReady}
                  rolling={checkersRolling && diceRolling}
                  previewFaces={dicePreview}
                  {rollingIndexes}
                  onPlay={onPlayCheckers}
                  onSelect={onSelectCheckersDie}
                  onReroll={onRerollCheckers}
                />
                <Choices rows={choiceRows} {ready} {onChoose} {onFlag} {devLine} />
              {:else if seriesView}
                <SeriesCard
                  {...seriesView}
                  spellCast={seriesSpellView}
                  {castWaiting}
                  fortune={fortuneNow}
                  fortuneMax={fortuneStat?.max ?? 0}
                  fortuneCost={demoSystem.fortuneRerollCost}
                  ready={ready && !forced}
                  rolling={diceRolling}
                  onCast={(checked) => section.seriesTest?.canCast && onCast(section.seriesTest.canCast.spell, checked)}
                  onRoll={onRollSeries}
                  onSelect={onSelectSeriesDie}
                  onReroll={onRerollSeries}
                />
                <Choices rows={choiceRows} {ready} {onChoose} {onFlag} {devLine} lead="" />
              {:else if !section.test || (standingTest && !passWaiting && !heldWound)}
                {#if sectionSpellOfferView}
                  <SpellCast {...sectionSpellOfferView} standalone ready={cardsReady} />
                {/if}
                {@render dieTableCard()}
                <Choices rows={choiceRows} {ready} {onChoose} {onFlag} {devLine} lead={section.dieTableRoll && dieTableReady(section, session.state) ? "" : standingTest ? "Or choose:" : ""} />
              {/if}
            {/if}
          </div>
        {/if}
        <aside aria-label="Quick adventure sheet">
          <Sheet system={demoSystem} state={shownState} brief multi={tickMulti} {onLasting} heal={phase === "play" ? healCast : null} {ready} />
          <button type="button" class="btn ghost" data-testid="open-sheet" onclick={() => show("sheet")}>Full sheet</button>
          {#if saveKind === "saving"}
            <p class="save busy" role="status" aria-live="polite" data-testid="autosave" data-phase="writing" data-saved-count={saveCount}>
              <span class="dot" aria-hidden="true"></span>
              <span>Saving…</span>
            </p>
          {:else if saveKind === "failed"}
            <p class="save fail" role="alert" aria-live="assertive" data-testid="autosave" data-phase="failed" data-saved-count={saveCount}>
              <span class="fail-copy"><span class="mark" aria-hidden="true">✗</span> Not saved — this device's storage refused the save</span>
              <button type="button" class="retry" data-testid="save-retry" onclick={retrySave}>Try again</button>
            </p>
          {:else if saveKind === "saved"}
            <p class="save ok" role="status" aria-live="polite" data-testid="autosave" data-phase={writing ? "writing" : "saved"} data-saved-count={saveCount}>
              <span class="mark" aria-hidden="true">✓</span>
              <span>Autosaved on this device · {saveClock}</span>
            </p>
          {:else}
            <p class="save" data-testid="autosave" data-phase={writing ? "writing" : "idle"} data-saved-count={saveCount}></p>
          {/if}
        </aside>
      </div>
    {:else if view === "flags"}
      <section class="card flags-screen" data-testid="flags-screen" aria-label="Flagged problems">
        <h2>Flagged problems ({devFlags.length})</h2>
        <p class="note">Dev mode only. Kept in this browser until cleared.</p>
        {#if devFlags.length === 0}
          <p data-testid="flags-empty">Nothing flagged.</p>
        {:else}
          <ol class="flagged-list" data-testid="flagged-list">
            {#each devFlags as flag, index (index)}
              <li data-testid="flag-entry">
                <p><strong>§{flag.section}</strong> · {flag.kind === "fight" ? `Fight: ${flag.fight}` : `${flag.choice?.label} → §${flag.choice?.to}`}</p>
                <p>{flag.reason}</p>
                <p class="note">Sheet: Talent {flag.sheet.stats.talent ?? "–"}, Vitality {flag.sheet.stats.vitality ?? "–"}, gold {flag.sheet.gold}; weapon {flag.sheet.weapon || "None"}; items {flag.sheet.items.map((item) => (item.count > 1 ? `${item.label} ×${item.count}` : item.label)).join(", ") || "none"}{flag.sheet.treasure.length ? `; treasure ${flag.sheet.treasure.map((item) => `${item.label} (${item.value})`).join(", ")}` : ""}.</p>
                {#if flag.otherMuted?.length}
                  <p class="note">Also muted: {flag.otherMuted.map((row) => `${row.label} (§${row.to})`).join("; ")}</p>
                {/if}
                <p class="note">{new Date(flag.time).toLocaleString()} · {flag.book} · {flag.build}</p>
              </li>
            {/each}
          </ol>
        {/if}
        <div class="flag-actions">
          <button type="button" class="btn" data-testid="flags-download" disabled={devFlags.length === 0} onclick={downloadFlags}>Download flags.json</button>
          <button type="button" class="btn ghost" data-testid="flags-clear" disabled={devFlags.length === 0} onclick={() => saveFlags([])}>Clear the list</button>
        </div>
      </section>
    {:else if view === "log"}
      <Log game={shownState} multi={tickMulti} />
    {:else if view === "rules"}
      <Rules />
    {:else if view === "test"}
      <h1>Test &amp; fight</h1>
      <div class="toggles" role="group" aria-label="Dice settings" data-testid="dice-settings">
        <label>
          <input
            type="checkbox"
            data-testid="dice-anim"
            checked={prefs.anim}
            onchange={(event) => savePref("anim", event.currentTarget.checked)}
          />
          Animate rolls
        </label>
        <label>
          <input
            type="checkbox"
            data-testid="dice-sound"
            checked={prefs.sound}
            onchange={(event) => savePref("sound", event.currentTarget.checked)}
          />
          Rolling sound
        </label>
        <span class="note" data-testid="dice-credit">
          Sound: “Wooden dice on wooden table roll” by Wuzzy,
          <a href="https://opengameart.org/content/wooden-dice-on-wodden-table-roll">OpenGameArt</a>, CC0 (trimmed).
        </span>
        {#if soundNote}
          <span class="note" data-testid="dice-sound-note">{soundNote}</span>
        {/if}
      </div>
      <div class="prefrow" data-testid="skip-setting">
        <span>Skipped sections:</span>
        <div class="seg sm" role="group" aria-label="Skipped sections">
          <button type="button" data-testid="skip-mode-note" aria-pressed={prefs.skip === "note"} onclick={() => saveSkipMode("note")}>Skip with note</button>
          <button type="button" data-testid="skip-mode-never" aria-pressed={prefs.skip === "never"} onclick={() => saveSkipMode("never")}>Never skip</button>
        </div>
      </div>
      <div data-testid="test-view">
        {#if gameOver}
          {@render gameOverCard()}
        {:else if launchedTests.length > 0}
          <!-- P38: Test & fight shows the open option's test, or says where to pick one. -->
          {#if activeChoice && !forced}
            {@render testCard(false)}
          {:else}
            <p class="pick-test" data-testid="test-pick-hint">{PICK_TEST_HINT}</p>
          {/if}
        {:else if section.test || section.combat}
          {#if section.test}
            {@render testCard(false)}
          {/if}
          {#if section.combat}
            {@render fightCard()}
          {/if}
        {:else}
          <p data-testid="test-empty">This section has no test or fight.</p>
        {/if}
      </div>
    {:else if view === "library"}
      <Library
        cards={libraryCards}
        system={demoSystem}
        existingIds={libraryCards.map((card) => card.id)}
        onAdded={addImportedBook}
        onContinue={openLibraryBook}
        onRemove={removeImportedBook}
      />
    {:else}
      <h1>Character</h1>
      <div data-testid="sheet-view">
        <Sheet system={demoSystem} state={{ ...session.state, assaultValue: shownState.assaultValue }} multi={tickMulti} {onArmour} armourLocked={armourWhy} {onLasting} {onUseWeapon} heal={phase === "play" ? healCast : null} {ready} />
      </div>
    {/if}
    {#if phase === "play"}
      <p class="rights">{book.rights}</p>
    {/if}
  </main>
</div>
<div class="mobile-dock">
  {#if lockToast && (creating || noBook)}
    <div class="lock-toast" role="status" data-testid="lock-toast">{@render padlock()}{lockToast}</div>
  {/if}
  <nav class="mobilebar" aria-label="Screens" data-testid="mobile-nav">
    {#each navItems as item (item.id)}
      {@const locked = isLocked(item)}
      <button
        type="button"
        class:locked
        aria-disabled={locked ? "true" : undefined}
        data-testid="mobile-{item.id}"
        aria-current={!locked && view === item.view ? "page" : undefined}
        onclick={() => onNav(item, true)}
      >
        {#if locked}{@render padlock()}<span class="lab">{item.label}</span><span class="sr">, locked</span>{:else}{item.label}{/if}
      </button>
    {/each}
  </nav>
</div>
{#snippet launchedCard()}
  {@render testCard(true)}
{/snippet}
{#snippet testCard(compact: boolean)}
  {#if activeTest}
    <SkillTest
      {compact}
      standing={standingTest && !activeChoice}
      closeUntilRoll={Boolean(activeChoice)}
      hint={testHint}
      label={activeTest.label}
      dice={activeTest.dice}
      formula={testFormula}
      keywordLines={testKeywordLines}
      skillOptions={testSkillOptions}
      skillPicked={testSkillId ?? ""}
      rolledWith={testRolledWith}
      {onPickSkill}
      adjustment={testAdjustment}
      ready={ready && !forced}
      roll={shownTestRoll}
      rolling={diceRolling && rollTarget === "test"}
      {rollingIndexes}
      previewFaces={dicePreview}
      {passTo}
      {passTitle}
      {failTo}
      {failTitle}
      {passStake}
      {failStake}
      settled={fightResult}
      rerollLocked={testLockedByDieTable}
      onSkip={activeTest.optional && !heldTest && !fightResult ? onSkipTest : undefined}
      {skipLabel}
      plainResult={preFight}
      heldBecause={forcedBecause}
      fortune={fortuneNow}
      fortuneMax={fortuneStat?.max ?? 0}
      fortuneCost={demoSystem.fortuneRerollCost}
      selected={heldTest?.selected ?? null}
      onSelect={onSelectDie}
      onReroll={onRerollDie}
      onRoll={onRollTest}
      onArrive={onArriveTest}
      onClose={onCloseTest}
      onFull={openFullTest}
      live={testLive}
      onLiveToggle={onTestWound}
      cast={castBox}
      spellCast={testSpellView}
      onRetry={activeTest.repeatable ? onRetryTest : null}
      {castWaiting}
      onCast={(checked) => section.castInstead && onCast(section.castInstead.spell, checked)}
    />
  {/if}
{/snippet}
{#snippet fightCard()}
  {#if section.combat}
    {#if section.combat.assaultEdge}
      <!-- P50: what the assault value does in this fight. Plain text, matching the card's badge. -->
      <p class="note assault-note" data-testid="assault-note">{assaultNote(section, session.state)}</p>
    {/if}
    <Combat
      combat={section.combat}
      formula={combatFormula}
      keywordLines={combatKeywordLines}
      poison={poisonLine}
      won={wonFight}
      round={(session.state.pending?.kind === "combat" ? session.state.pending.round : 0) + 1}
      rounds={section.combat.rounds}
      rolls={combatRolls}
      rolling={diceRolling && rollTarget === "combat"}
      previewFaces={dicePreview}
      vitality={combatVitality.current}
      vitalityMax={combatVitality.max}
      ready={ready && !forced}
      held={arrival?.kind === "combat"}
      {continueTo}
      {continueTitle}
      {defeated}
      selected={combatSelected}
      fortune={combatFortune}
      fortuneMax={fortuneStat?.max ?? 0}
      fortuneCost={demoSystem.fortuneRerollCost}
      {rollingIndexes}
      locked={combatLocked}
      waiting={combatWaiting}
      heldBecause={forcedBecause}
      edge={combatEdge}
      order={combatOrder}
      boxes={combatBoxes}
      {boxesOpen}
      flightCast={combatFlightView}
      fireballCast={combatFireballView}
      invulnerabilityCast={combatInvulnerabilityView}
      {castWaiting}
      woundsIgnored={fightHere?.invulnerableRounds?.length ?? 0}
      onBox={onFightBox}
      onSelect={onSelectCombatDie}
      onReroll={() => onRerollCombat("fortune")}
      onAdvantage={() => onRerollCombat("advantage")}
      onRoll={onRollCombat}
      onContinue={onArriveCombat}
      live={combatLive}
      onLiveToggle={onRoundWound}
      woundTest={woundTestView}
      {onWoundTest}
      woundEnded={fightWoundEnded(section, combatSource)}
      woundTurnTo={section.combat?.onWound?.turnTo ?? ""}
      noWeapon={noWeaponView}
      {devMode}
      {onFlagWeapon}
    />
    {#if assaultWinLine}
      <p class="note assault-win" data-testid="assault-win">{assaultWinLine}</p>
    {/if}
  {/if}
{/snippet}
{#snippet gameOverCard()}
  <GameOver happened={overLines.happened} why={overLines.why} {ready} onNewGame={onNewGame} onLibrary={() => show("library")} />
{/snippet}
{#snippet padlock()}
  <svg class="lock" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><rect x="2.25" y="5.25" width="7.5" height="5.5" rx="1.1" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M4 5.25V3.7a2 2 0 0 1 4 0v1.55" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><circle cx="6" cy="8.1" r="0.7" fill="currentColor"/></svg>
{/snippet}
{#if roomFor && roomNeed && view === "read"}
  <MakeRoom
    title={makeRoomTitle(roomFor.label)}
    note={makeRoomNote(roomNeed.now, roomNeed.limit, roomNeed.drop)}
    rows={roomRows}
    ready={cardsReady}
    onDrop={onDrop}
    onClose={() => (roomFor = null)}
  />
{/if}
{#if viewer}
  <IllustrationViewer art={viewer} onClose={closeViewer} />
{/if}

{#snippet dieTableCard()}
  {#if dieTableView && !manual && !forced}
    <!-- P48: the die table card, under the test or fight that comes before it and above the choices. -->
    <DieTableCard
      {...dieTableView}
      fortune={fortuneNow}
      fortuneMax={fortuneStat?.max ?? 0}
      fortuneCost={demoSystem.fortuneRerollCost}
      ready={cardsReady || tableRolling}
      rolling={diceRolling}
      onRoll={onRollTable}
      onSelect={onSelectTableDie}
      onReroll={onRerollTableDie}
    />
  {/if}
{/snippet}
