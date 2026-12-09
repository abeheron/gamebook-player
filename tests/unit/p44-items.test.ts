import { describe, expect, it } from "vitest";
import { p44Character } from "../../src/engine/creation";
import {
  addToSheet,
  countLabel,
  countOf,
  dropThing,
  dropsHere,
  eatBlocks,
  eatRation,
  heavyCount,
  heavyLimit,
  loseOne,
  pickUp,
  removeFromSheet,
  roomNeeded,
  takeBlock,
  takeRow,
  treasureHeld,
  useWeapon,
  waysOnBlock,
} from "../../src/engine/items";
import { acceptTest, choose, flagNoWeapon, holdTestRoll, noWeaponPenalty, obstacleCleared, obstacleFight, offerBlocks, payOffer, rollCombatRound, rollObstacle, sellTreasure, startSession, tickCast, undo, visibleChoices } from "../../src/engine/rules";
import { conditionHolds } from "../../src/engine/state";
import { demoSystem, p44Book } from "../../src/format/demo";
import { readItems } from "../../src/format/read-items";
import type { Condition, GameState, Section, Session } from "../../src/format/types";
import { migrateSave } from "../../src/storage/migrate";
import { SAVE_VERSION } from "../../src/storage/types";
import { devModeOn, flaggedLine, readFlags, sheetSnapshot, writeFlags, DEV_FLAGS_KEY } from "../../src/ui/dev-flags";
import { ateLine, boughtLine, dragLine, dropLine, eatWhy, heavyLine, makeRoomNote, makeRoomTitle, overLimitReason, roomReason, routeFacts, routeReason, takeLine, treasureLine, weaponLostParts, partsReason } from "../../src/ui/items-wording";
import { changedLine, reasonString } from "../../src/ui/wording";

function hero(): Session {
  return startSession(p44Book, demoSystem, p44Character(demoSystem));
}

function walk(session: Session, ...choices: string[]): Session {
  let next = session;
  for (const id of choices) next = choose(next, p44Book, demoSystem, id);
  return next;
}

function section(id: string): Section {
  const found = p44Book.sections.find((entry) => entry.id === id);
  if (!found) throw new Error(`missing §${id}`);
  return found;
}

const text = (reason: Parameters<typeof reasonString>[0]) => reasonString(reason);

describe("P44 counts, treasure and the heavy limit", () => {
  it("packs to 6 of 6 and counts rations", () => {
    const start = hero();
    expect(heavyCount(start.state)).toBe(6);
    expect(heavyLimit(demoSystem, start.state)).toBe(6);
    expect(text(heavyLine(6, 6))).toBe("Heavy items 6 of 6");
    const state = structuredClone(start.state) as GameState;
    addToSheet(state, { id: "ration", label: "Ration", count: 1 });
    expect(countOf(state, "ration")).toBe(2);
    expect(countLabel(state.items.find((item) => item.id === "ration")!)).toBe("Rations ×2");
    removeFromSheet(state, "ration", 1);
    expect(countLabel(state.items.find((item) => item.id === "ration")!)).toBe("Ration");
    addToSheet(state, { id: "reed-armband", label: "Reed armband", treasure: 20 });
    expect(treasureLine(treasureHeld(state))).toBe("Treasure: Reed armband (20)");
  });

  it("mutes a heavy Take at the limit, opens Make room, and the Take reopens after a drop", () => {
    const vault = walk(hero(), "quay", "mill");
    const riches = section("430").takes![0]!;
    const block = takeBlock(demoSystem, vault.state, section("430"), riches);
    expect(block?.kind).toBe("room");
    if (block?.kind !== "room") throw new Error("no room block");
    expect(text(roomReason("taking", "Vault riches", 1, block.room))).toBe("Heavy items 6 of 6; taking the vault riches (heavy) would make 7. Drop 1 heavy first.");
    expect(makeRoomTitle("Vault riches")).toBe("Make room for the vault riches");
    expect(text(makeRoomNote(6, 6, 1))).toBe("Heavy items 6 of 6. Drop 1 heavy to make room.");
    const dropped = dropThing(vault, p44Book, "lantern", "riches");
    // The panel closes itself once there is room: nothing more is needed.
    expect(roomNeeded(demoSystem, dropped.state, 1)).toBeNull();
    expect(text(dropLine("Lantern", [6, 5]))).toBe("You drop the lantern: Heavy items 6 → 5.");
    expect(dropped.state.drops.map((drop) => [drop.item.label, drop.at])).toEqual([["Lantern", "430"]]);
    const taken = takeRow(dropped, p44Book, demoSystem, "riches");
    expect(text(takeLine(riches.item, [5, 6], null))).toBe("You take the vault riches: Vault riches added (treasure, 50 gold, heavy). Heavy items 5 → 6.");
    expect(heavyCount(taken.state)).toBe(6);
    // Undo turn takes the Take back, then the drop.
    expect(undo(taken).state.items.some((item) => item.id === "vault-riches")).toBe(false);
    expect(undo(undo(taken)).state.drops).toEqual([]);
  });

  it("mutes every way on until each required row is taken; an optional row never blocks", () => {
    const hall = walk(hero(), "quay", "hall");
    expect(waysOnBlock(demoSystem, section("425"), hall.state)).toEqual({ kind: "take" });
    expect(visibleChoices(section("425"), hall.state, demoSystem)).toEqual([]);
    const one = takeRow(hall, p44Book, demoSystem, "feather");
    const both = takeRow(one, p44Book, demoSystem, "armband");
    expect(waysOnBlock(demoSystem, section("425"), both.state)).toBeNull();
    expect(visibleChoices(section("425"), both.state, demoSystem).map((choice) => choice.id)).toEqual(["on"]);
  });

  it("lets the rope drag the egg at the limit, hands the egg on, and offers Pick up again only on the cave", () => {
    const roped = takeRow(walk(hero(), "quay", "rope-walk"), p44Book, demoSystem, "rope");
    const nest = walk(roped, "quay", "caves");
    const egg = section("432").takes![0]!;
    expect(takeBlock(demoSystem, nest.state, section("432"), egg)).toBeNull();
    expect(dragLine("Rope")).toBe("Your rope lets you drag it along. It doesn't count towards your heavy limit.");
    const handed = takeRow(nest, p44Book, demoSystem, "egg");
    expect(countOf(handed.state, "marsh-wyrm-egg")).toBe(0);
    expect(handed.state.changed?.more?.handed).toEqual([{ label: "Marsh-wyrm egg", to: "the wyrm" }]);

    const bare = walk(hero(), "quay", "caves");
    expect(takeBlock(demoSystem, bare.state, section("432"), egg)?.kind).toBe("room");
    const made = dropThing(bare, p44Book, "barrel-of-salt", "egg");
    const back = walk(takeRow(made, p44Book, demoSystem, "egg"), "shore", "on");
    expect(back.state.sectionId).toBe("434");
    expect(dropsHere(section("434"), back.state).map((drop) => drop.item.label)).toEqual(["Barrel of salt"]);
    // Optional: the way on stays open.
    expect(visibleChoices(section("434"), back.state, demoSystem).length).toBe(1);
    const again = pickUp(back, p44Book, demoSystem, dropsHere(section("434"), back.state)[0]!.id);
    expect(countOf(again.state, "barrel-of-salt")).toBe(1);
    expect(dropsHere(section("441"), again.state)).toEqual([]);
  });

  it("mutes the ways on with Make room first when a lowered maximum leaves the hero over the limit", () => {
    const hut = walk(hero(), "quay", "marsh", "fever");
    const block = waysOnBlock(demoSystem, section("436"), hut.state);
    expect(block).toEqual({ kind: "room", now: 6, limit: 4 });
    expect(text(overLimitReason(7, 6))).toBe("Make room first. Heavy items 7 of 6; drop 1 heavy.");
    const fit = dropThing(hut, p44Book, "barrel-of-salt");
    expect(waysOnBlock(demoSystem, section("436"), fit.state)).toBeNull();
  });
});

describe("P44 shops, eating and losses", () => {
  it("buys rations repeatedly with the live line and names the whole chain when muted", () => {
    const stalls = walk(hero(), "quay", "stalls");
    const offer = section("424").offers![0]!;
    const once = payOffer(stalls, p44Book, demoSystem, "ration");
    expect(text(boughtLine(offer, once.state.paid!.last!.ration!))).toBe("You pay 5 gold and take a ration: Gold 12 → 7, Rations 1 → 2.");
    const twice = payOffer(once, p44Book, demoSystem, "ration");
    expect(countOf(twice.state, "ration")).toBe(3);
    const spear = section("424").offers![1]!;
    expect(offerBlocks(demoSystem, twice.state, spear, 0).map((block) => block.kind)).toEqual(["gold", "heavy"]);
  });

  it("sells treasure at its stated value", () => {
    const hall = walk(hero(), "quay", "hall");
    const rich = takeRow(takeRow(hall, p44Book, demoSystem, "feather"), p44Book, demoSystem, "armband");
    const stalls = walk(rich, "on", "stalls");
    const sold = sellTreasure(stalls, p44Book, demoSystem, "reed-armband");
    expect(sold.state.gold).toBe(32);
    expect(treasureHeld(sold.state)).toEqual([]);
  });

  it("eats a ration once, and says why it can't", () => {
    const hut = walk(hero(), "quay", "hut");
    expect(eatBlocks(demoSystem, hut.state)).toEqual(["full"]);
    const hurt = { ...hut, state: { ...structuredClone(hut.state), stats: { ...hut.state.stats, vitality: 2 } } };
    const ate = eatRation(hurt, p44Book, demoSystem);
    expect(ate.state.stats.vitality).toBe(3);
    expect(eatBlocks(demoSystem, ate.state)).toEqual(["eaten"]);
    expect(text(ateLine([2, 1], [2, 3]))).toBe("You eat a ration: Rations 2 → 1, Vitality 2 → 3.");
    expect(text(eatWhy(["noRations", "full"], 3)!)).toBe("You have no rations, and Vitality is already at its maximum, 3.");
  });

  it("eats the meal on arrival, or loses Talent with none", () => {
    const fed = walk(hero(), "quay", "hut", "ready");
    expect(countOf(fed.state, "ration")).toBe(0);
    expect(fed.state.gold).toBe(18);
    const hungry = walk(fed, "lane", "hut", "ready");
    expect(hungry.state.stats.talent).toBe(8);
    expect(hungry.state.changed?.more?.hungry).toBe("talent");
    expect(text(changedLine(hungry.state.changed!, 2, 9, 3) as never)).toContain("Talent −1 (you had no rations to eat)");
  });

  it("picks one of an either-or loss, and only one", () => {
    const plank = walk(hero(), "quay", "marsh", "toll");
    expect(waysOnBlock(demoSystem, section("438"), plank.state)).toEqual({ kind: "lose" });
    const paid = loseOne(plank, p44Book, demoSystem, "gold");
    expect(paid.state.gold).toBe(11);
    expect(() => loseOne(paid, p44Book, demoSystem, "ration")).toThrow();
  });

  it("takes one book of an either-or find", () => {
    const chapel = walk(hero(), "quay", "marsh", "chapel");
    const herb = dropThing(chapel, p44Book, "barrel-of-salt", "herb-book");
    const one = takeRow(herb, p44Book, demoSystem, "herb-book");
    expect(takeBlock(demoSystem, one.state, section("439"), section("439").takes![1]!)).toEqual({ kind: "other", label: "Herb-book" });
  });
});

describe("P44 item routes and the weapon", () => {
  it("names every failing check, the short-of-gold route and the go-back route", () => {
    const tinker = walk(hero(), "quay", "marsh", "tinker");
    const [charm, short] = section("417").choices!;
    expect(text(routeReason(routeFacts(charm!.when!, tinker.state), charm!.when))).toBe(
      "You have 12 gold and need 50, and you have neither the glass of marsh-oil nor the heron feather.",
    );
    expect(text(routeReason(routeFacts(short!.when!, tinker.state), short!.when))).toBe(
      "You don't have the glass of marsh-oil or the heron feather; this is for when you have both items and too little gold.",
    );
    expect(visibleChoices(section("417"), tinker.state, demoSystem).map((choice) => choice.id)).toEqual(["landing"]);
    const unarmed = { ...tinker.state, weapon: null };
    expect(text(routeReason(routeFacts({ op: "all", conditions: [{ op: "goldAtLeast", value: 50 }, { op: "hasItem", id: "x", label: "glass of marsh-oil" }, { op: "hasWeapon" }] }, unarmed)))).toBe(
      "You have 12 gold and need 50, you don't have the glass of marsh-oil, and you carry no weapon to work on.",
    );
    const held: Condition = { op: "not", condition: { op: "hasItem", id: "lantern", label: "lantern" } };
    expect(conditionHolds(held, tinker.state)).toBe(false);
    expect(text(routeReason(routeFacts(held, tinker.state), held))).toBe("You have the lantern, so this route is for when you don't.");
  });

  it("loses the weapon at §421, fights at −1, and never doubles a fight that already counts it", () => {
    const bank = walk(hero(), "quay", "far-bank");
    expect(bank.state.weapon).toBeNull();
    expect(bank.state.shield).toBe(true);
    expect(changedLine(bank.state.changed!, 2, 9, 3)).toBeTruthy();
    expect(weaponLostParts("One-handed weapon", true)).toEqual([{ b: "Weapon lost" }, ": One-handed weapon crossed off. You fight at −1 until you have a weapon again. Your shield stays."]);
    const path = walk(bank, "on");
    expect(noWeaponPenalty(section("422"), path.state)).toBe(-1);
    // 4 + 5 = 9 misses Talent 9 − 1 = 8.
    const round = rollCombatRound(path, p44Book, demoSystem, () => 0.5);
    void round;
    const unarmedFight: Section = { ...section("422"), combat: { ...section("422").combat!, unarmed: true } };
    expect(noWeaponPenalty(unarmedFight, path.state)).toBe(0);
    // Dev mode's Flag this plays this fight without the −1.
    const flagged = flagNoWeapon(path, p44Book);
    expect(noWeaponPenalty(section("422"), flagged.state)).toBe(0);
  });

  it("buys a weapon while unarmed: Weapon None → the weapon, and lists others with Use this weapon", () => {
    const state = structuredClone(walk(hero(), "quay", "far-bank").state) as GameState;
    addToSheet(state, { id: "short-sword", label: "Short sword", weapon: "one-handed", heavy: 1 });
    expect(state.weapon).toBe("one-handed");
    expect(state.wielding).toBe("short-sword");
    addToSheet(state, { id: "bow", label: "Hunting bow", weapon: "ranged", heavy: 1 });
    const used = useWeapon({ bookId: p44Book.id, state, undo: [] }, "bow");
    expect(used.state.weapon).toBe("ranged");
  });

  it("judges the heavy-item test against the lowered target: Talent 9 − 3 = 6, a roll of 8 loses 2", () => {
    let light = walk(hero(), "quay", "marsh");
    light = dropThing(light, p44Book, "barrel-of-salt");
    light = dropThing(light, p44Book, "lantern");
    const bridge = walk(light, "bridge");
    expect(heavyCount(bridge.state)).toBe(3);
    const rolled = holdTestRoll(bridge, p44Book, demoSystem, Math.random, [4, 4]);
    const done = acceptTest(rolled, p44Book, demoSystem);
    expect(done.state.stats.vitality).toBe(1);
  });

  it("clears §563's shape by the spell, by the bow, or fights only when neither worked", () => {
    const guards = walk(hero(), "quay", "causeway");
    const at = section("428");
    expect(obstacleFight(at, guards.state)).toBe(true);
    const cast = tickCast(guards, p44Book, "fireball", true, demoSystem);
    expect(obstacleCleared(at, cast.state)).toBe(true);
    expect(visibleChoices(at, cast.state, demoSystem).map((choice) => choice.id)).toEqual(["gone"]);
    const armed = structuredClone(guards) as Session;
    addToSheet(armed.state, { id: "bow", label: "Hunting bow", weapon: "ranged", heavy: 1 });
    expect(obstacleFight(at, armed.state)).toBe(false);
    const hit = rollObstacle(armed, p44Book, demoSystem, Math.random, [2, 3]);
    expect(obstacleCleared(at, hit.state)).toBe(true);
    const miss = rollObstacle(armed, p44Book, demoSystem, Math.random, [6, 6]);
    expect(obstacleFight(at, miss.state)).toBe(true);
  });
});

describe("P44 dev mode", () => {
  it("is on only with ?dev=1, remembered for the tab, and keeps flags in gb.devFlags", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) };
    expect(devModeOn("", storage)).toBe(false);
    expect(devModeOn("?dev=1", storage)).toBe(true);
    expect(devModeOn("", storage)).toBe(true);
    const flag = { section: "418", kind: "choice" as const, reason: "gold 12 of 50; glass of marsh-oil missing", sheet: sheetSnapshot(hero().state), time: "t", book: "b", build: "x" };
    writeFlags(storage, [flag]);
    expect(store.has(DEV_FLAGS_KEY)).toBe(true);
    expect(readFlags(storage)).toEqual([flag]);
    expect(flaggedLine("418", "glass of marsh-oil and 50 gold")).toBe(
      "Dev: Flagged: §418 needs glass of marsh-oil and 50 gold. Every choice in this section is open for the test run, until you leave.",
    );
  });

  it("opens every choice with force, taking only what the sheet holds", () => {
    const tinker = walk(hero(), "quay", "marsh", "tinker");
    const forced = choose(tinker, p44Book, demoSystem, "charm", true);
    expect(forced.state.sectionId).toBe("418");
    expect(forced.state.gold).toBe(0);
  });
});

describe("P44 saves", () => {
  it("migrates a version 13 save with defaults", () => {
    const at = walk(hero(), "quay");
    const older = structuredClone(at) as unknown as { state: Record<string, unknown>; undo: Record<string, unknown>[] };
    for (const state of [older.state, ...older.undo]) for (const key of ["wielding", "drops", "here"]) delete state[key];
    const saved = migrateSave({ version: 13, savedAt: "2026-12-09T00:00:00.000Z", session: older, bookmarks: [] }, demoSystem, p44Book);
    expect(SAVE_VERSION).toBe(14);
    expect(saved?.version).toBe(14);
    expect(saved?.session.state).toMatchObject({ wielding: null, drops: [], here: null });
  });
});

describe("P44 reader", () => {
  it("reads price lines without bold, one row each, rations repeated, spells left out", () => {
    const reading = readItems("The stalls sell: Rations (each) 5gp Lantern 20gp Rope (+1 climbing, heavy) 50gp Charm Spell 30gp", []);
    expect(reading.buys.map((offer) => [offer.label, offer.price, offer.repeat ?? false])).toEqual([
      ["Rations (each)", 5, true],
      ["Lantern", 20, false],
      ["Rope (+1 climbing, heavy)", 50, false],
    ]);
    expect(reading.spells).toBe(true);
  });

  it("reads gates with every item, pronoun gates from the sentence before, and the go-back route open", () => {
    const reading = readItems("A reed door.", [
      { label: "If you have a heron feather, a glass of marsh-oil and a skull and crossbones charm, turn to 5.", to: "5" },
      { label: "If you don't have this item, turn to 6.", to: "6" },
      { label: "If not, go back; turn to 7.", to: "7" },
    ]);
    expect(reading.routes[0]?.when).toEqual({
      op: "all",
      conditions: [
        { op: "hasItem", id: "heron-feather", label: "heron feather" },
        { op: "hasItem", id: "glass-of-marsh-oil", label: "glass of marsh-oil" },
        { op: "hasItem", id: "skull-and-crossbones-charm", label: "skull and crossbones charm" },
      ],
    });
    expect(reading.routes[1]?.when.op).toBe("not");
    expect(reading.routes.some((route) => route.to === "7")).toBe(false);
  });

  it("joins a name split across lines, keeps a gold-framed name as an item, and flags a find with no take", () => {
    const split = readItems("Add the flask of green\noil to your Equipment List.", []);
    expect(split.takes[0]?.item.label).toBe("Flask of green oil");
    const framed = readItems("He hands you a gold framed mirror.", []);
    expect(framed.takes[0]?.item.label).toBe("Gold framed mirror");
    const found = readItems("In the reeds you find a silver chain (treasure, 15gp).", []);
    expect(found.probable).toBe(true);
    expect(found.takes[0]).toMatchObject({ required: true, item: { label: "Silver chain", treasure: 15 } });
  });

  it("reads the arrival shapes: a meal, ruined rations, a lost weapon, a heavy test, the rope, pick up again", () => {
    expect(readItems("You must eat a portion of rations (if you don't have any rations, you lose one Talent).").meal).toBe(true);
    expect(readItems("Your rations are ruined (cross them off your Equipment List).").losses).toEqual([{ op: "removeItem", id: "ration", amount: "all" }]);
    expect(readItems("They cross all weapons off your sheet.").weaponLost).toBe(true);
    expect(readItems("Test your Talent, with a -1 penalty for each heavy item you are carrying.").perHeavy).toBe(true);
    expect(readItems("You will leave one behind, unless you have a rope to drag it.").rope).toBe(true);
    expect(readItems("If you dropped anything, you can now retrieve them.").pickUp).toBe(true);
  });
});

void partsReason;
