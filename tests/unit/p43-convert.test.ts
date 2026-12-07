import { describe, expect, it } from "vitest";
import { demoSystem } from "../../src/format/demo";
import { draftToBook, routeDraft, sectionsToCheck, structurePages, type DraftBook } from "../../src/format/structure-book";
import type { Section } from "../../src/format/types";

/** Original sample sentences in the printed rule idioms P43 reads. Not published book text. */
function draftOf(...lines: string[]): DraftBook {
  return structurePages([{ ref: "Page 1", text: lines.join("\n") }], { title: "Sample", author: "Original sample", source: "pdf" }, demoSystem);
}

function built(draft: DraftBook): Map<string, Section> {
  const book = draftToBook(draft, demoSystem);
  if (!book.ok) throw new Error(book.error);
  return new Map(book.book.sections.map((entry) => [entry.id, entry]));
}

describe("P43 converter reads", () => {
  it("armour damaged, repaired, and repair offers; restores to the maximum", () => {
    const draft = draftOf(
      "1.",
      "The gale throws you against the parapet. Note that your armour (if any) is damaged and needs repairing.",
      "Turn to 2.",
      "2.",
      "The net-menders feed you well. Restore your Talent and Vitality to their maximum values. While you sleep, you find that your armour has been repaired.",
      "Turn to 3.",
      "3.",
      "The smith at the gate can repair Light or Medium Armour for thirty gold pieces.",
      "When you have finished here, turn to 4.",
      "4.",
      "The guild's armourer can repair any armour you have.",
      "Turn to 1.",
    );
    const routing = routeDraft(draft, demoSystem);
    expect(routing.armourDamage).toEqual(["1"]);
    expect(routing.armourRepaired).toEqual(["2"]);
    expect(routing.armourRepairOffers).toEqual(["3", "4"]);
    expect(routing.restoresToMax).toEqual(["2"]);
    expect(sectionsToCheck(draft, demoSystem)).toEqual([]);
    const sections = built(draft);
    expect(sections.get("1")?.enter?.effects).toEqual([{ op: "armourDamage" }]);
    expect(sections.get("2")?.enter?.effects).toEqual([{ op: "restoreMax", stat: "talent" }, { op: "restoreMax", stat: "vitality" }, { op: "armourRepair" }]);
    expect(sections.get("3")?.offers).toEqual([{ id: "repair-1", label: "Repair armour", price: 30, effects: [{ op: "armourRepair", only: ["light", "medium"] }] }]);
    expect(sections.get("4")?.offers).toEqual([{ id: "repair-1", label: "Repair armour", price: 0, effects: [{ op: "armourRepair" }] }]);
  });

  it("Wounds armour can ignore, and Wounds that ignore armour, on arrival and on a result", () => {
    const draft = draftOf(
      "1.",
      "A shutter slams into you; Take a Wound. You shake it off.",
      "Turn to 2.",
      "2.",
      "The eel-pit is foul. Test your Talent. If you fail, you Take a Wound which ignores armour. If you are still alive, turn to 3.",
      "If you succeed, turn to 3.",
      "3.",
      "Mist lies on the reeds.",
      "Turn to 1.",
    );
    const routing = routeDraft(draft, demoSystem);
    expect(routing.woundsArmourCanIgnore).toEqual(["1"]);
    expect(routing.woundsIgnoringArmour).toEqual(["2"]);
    const sections = built(draft);
    expect(sections.get("1")?.enter?.effects).toEqual([{ op: "wound", count: 1 }]);
    expect(sections.get("2")?.test?.failure?.effects).toEqual([{ op: "wound", count: 1, ignoresArmour: true }]);
  });

  it("Pay here: a meal and a room beside their prices; a blessing only beside a rest", () => {
    const draft = draftOf(
      "1.",
      "At the counter you can order a bowl of eel stew for five gold pieces; this restores one Vitality. Beds cost five gold pieces a night. If you take a bed, you can rest and restore one Talent. A shrine-keeper offers a blessing for twenty gold pieces, in which case restore one Fortune.",
      "When you have finished here, turn to 2.",
      "2.",
      "A wandering monk offers a blessing for twenty gold pieces, in which case restore one Fortune.",
      "Turn to 1.",
    );
    const routing = routeDraft(draft, demoSystem);
    expect(routing.payHere).toEqual(["1: 3"]);
    const sections = built(draft);
    expect(sections.get("1")?.offers?.map((offer) => [offer.label, offer.price])).toEqual([
      ["Restore 1 Vitality", 5],
      ["Restore 1 Talent", 5],
      ["Restore 1 Fortune", 20],
    ]);
    expect(sections.get("2")?.offers).toBeUndefined();
  });

  it("lasting losses: until you leave by a named way, and while using an item", () => {
    const draft = draftOf(
      "1.",
      "The pump-house reeks of brine, and you must deduct one Talent until you leave by the yard door.",
      "If you want to leave by the yard door, turn to 2.",
      "If you want to look at the cistern, turn to 3.",
      "2.",
      "Mist lies on the reeds.",
      "Turn to 1.",
      "3.",
      "You have found a marsh-lamp which gives a weak light, and you must deduct one Talent while using it.",
      "Turn to 1.",
    );
    const routing = routeDraft(draft, demoSystem);
    expect(routing.lastingUntil).toEqual(["1"]);
    expect(routing.lastingWhileUsing).toEqual(["3"]);
    expect(routing.notAppliedYet).toEqual([]);
    const sections = built(draft);
    expect(sections.get("1")?.enter?.effects).toEqual([
      { op: "lasting", id: "lasting-1", stat: "talent", by: -1, endsAt: ["2"], label: "until you leave by the yard door" },
    ]);
    expect(sections.get("3")?.enter?.effects).toEqual([
      { op: "lasting", id: "lasting-3", stat: "talent", by: -1, endsAt: "manual", label: "while you use the marsh-lamp", item: "marsh-lamp" },
    ]);
  });

  it("a test whose fail starts a lasting loss, with a spell box", () => {
    const draft = draftOf(
      "1.",
      "The idol's eyes follow you, and unless you can either successfully Test Occult or cast a dispel spell, you must deduct one Talent until you go back down the ramp.",
      "If you want to go back down the ramp, turn to 2.",
      "If you want to go on, turn to 3.",
      "2.",
      "Mist lies on the reeds.",
      "Turn to 1.",
      "3.",
      "Mist lies on the reeds.",
      "Turn to 1.",
    );
    const routing = routeDraft(draft, demoSystem);
    // "until you go back down" is not "until you leave" or "until you return": not this wording.
    expect(routing.lastingUntil).toEqual([]);
    const second = draftOf(
      "1.",
      "The idol's eyes follow you, and unless you can either successfully Test Occult or cast a dispel spell, you must deduct one Talent until you return down the ramp.",
      "If you want to go down the ramp, turn to 2.",
      "If you want to go on, turn to 3.",
      "2.",
      "Mist lies on the reeds.",
      "Turn to 1.",
      "3.",
      "Mist lies on the reeds.",
      "Turn to 1.",
    );
    expect(routeDraft(second, demoSystem).lastingUntil).toEqual(["1"]);
    expect(routeDraft(second, demoSystem).manual).toEqual([]);
    const idol = built(second).get("1");
    expect(idol?.test).toMatchObject({ label: "Test Occult", skill: "occult", failure: { effects: [{ op: "lasting", endsAt: ["2"] }] } });
    expect(idol?.test?.success).toBeUndefined();
    expect(idol?.castInstead).toEqual({ spell: "dispel", label: "I can cast dispel." });
  });

  it("fights: a test for each Wound, a Wound that ends the fight, and a test before it with a spell box", () => {
    const draft = draftOf(
      "1.",
      "A lantern-ghost drifts down.",
      "Lantern-ghost Fight two rounds",
      "If you Take a Wound, you must successfully Test Occult or also lose one Talent.",
      "If you win, turn to 2.",
      "2.",
      "The gate-keeper bars the stair.",
      "Gate-keeper Fight two rounds",
      "If you win, turn to 3.",
      "If you Take a Wound but have not been reduced to zero Vitality, turn to 4.",
      "3.",
      "The bell-ringer turns on you.",
      "Bell-ringer Fight two rounds",
      "While you are fighting, the bells drone and you fight with Disadvantage unless you can cast dispel or successfully Test Occult.",
      "If you defeat the bell-ringer, turn to 4.",
      "4.",
      "Mist lies on the reeds.",
      "Turn to 1.",
    );
    const routing = routeDraft(draft, demoSystem);
    expect(routing.woundTests).toEqual(["1"]);
    expect(routing.woundEndsFight).toEqual(["2"]);
    expect(routing.edgeTests).toEqual(["3"]);
    expect(routing.manual).toEqual([]);
    const sections = built(draft);
    expect(sections.get("1")?.combat?.onWound).toEqual({
      test: { label: "Test Occult for this Wound", stat: "talent", skill: "occult", dice: "2d6", failure: [{ op: "adjustStat", stat: "talent", by: -1 }] },
    });
    expect(sections.get("2")?.combat?.onWound).toEqual({ turnTo: "4" });
    expect(sections.get("2")?.combat?.then).toBeUndefined();
    expect(sections.get("2")?.choices?.map((choice) => choice.to)).toEqual(["3", "4"]);
    expect(sections.get("3")?.test).toMatchObject({ skill: "occult", failure: { edge: "disadvantage" } });
    expect(sections.get("3")?.combat?.afterTest).toBe(true);
    expect(sections.get("3")?.castInstead).toEqual({ spell: "dispel", label: "I can cast dispel." });
  });

  it("a test taken twice, with Wounds by how many failed", () => {
    const draft = draftOf(
      "1.",
      "The channel floods around you. Test Swimming twice. If you succeed on both tests, you only Take one Wound. If you fail one test, you Take two Wounds. If you fail both tests, you Take three Wounds. All these wounds ignore armour. If you have a swim spell and cast it, you automatically succeed on one of these tests.",
      "Turn to 2.",
      "2.",
      "Mist lies on the reeds.",
      "Turn to 1.",
    );
    const routing = routeDraft(draft, demoSystem);
    expect(routing.testTwice).toEqual(["1"]);
    expect(routing.woundsIgnoringArmour).toEqual(["1"]);
    expect(routing.armourSkillTests).toEqual(["1"]);
    expect(built(draft).get("1")?.seriesTest).toEqual({
      id: "series",
      label: "Test Swimming twice",
      stat: "talent",
      skill: "swimming",
      dice: "2d6",
      times: 2,
      woundsByFails: [1, 2, 3],
      ignoresArmour: true,
      canCast: { spell: "swim", label: "I can cast a swim spell." },
    });
  });
});
