import { describe, expect, it } from "vitest";
import type { Offer } from "../../src/format/types";
import { buyGives, offerButton, withPrice } from "../../src/ui/items-wording";

// P45: the button names the action; the price follows a middot in the row text, with no full stop.
// Original Salt Marsh example data only.

const offer = (fields: Partial<Offer>): Offer => ({ id: "row", label: "Row", price: 5, effects: [], ...fields });

describe("P45 row buttons", () => {
  it("names the action: Buy, Repair (paid or free), Restore", () => {
    expect(offerButton(offer({ buy: true, effects: [{ op: "addItem", id: "ration", label: "Ration", count: 1 }] }))).toBe("Buy");
    expect(offerButton(offer({ price: 30, effects: [{ op: "armourRepair", only: ["light", "medium"] }] }))).toBe("Repair");
    expect(offerButton(offer({ price: 0, effects: [{ op: "armourRepair" }] }))).toBe("Repair");
    expect(offerButton(offer({ effects: [{ op: "adjustStat", stat: "vitality", by: 1 }] }))).toBe("Restore");
  });

  it("puts the price after a middot, with no trailing full stop", () => {
    expect(withPrice("Restores 1 Vitality.", 5)).toBe("Restores 1 Vitality · 5 gold");
    expect(withPrice("Light or Medium armour goes back to full protection.", 30)).toBe("Light or Medium armour goes back to full protection · 30 gold");
    expect(withPrice("Your armour goes back to full protection.", 0)).toBe("Your armour goes back to full protection · free");
    expect(buyGives(offer({ buy: true, effects: [{ op: "addItem", id: "ration", label: "Ration", count: 1 }] }))).toBe("Adds 1 ration · 5 gold");
    expect(buyGives(offer({ buy: true, price: 25, effects: [{ op: "addShield" }] }))).toBe("Adds a shield · 25 gold");
  });
});
