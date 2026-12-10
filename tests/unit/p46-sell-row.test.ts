import { describe, expect, it } from "vitest";
import { sellGives } from "../../src/ui/items-wording";

describe("P46 Sell row text", () => {
  it("reads Sells for N gold, without a trailing full stop", () => {
    expect(sellGives({ id: "reed-armband", label: "Reed armband", treasure: 20 })).toBe("Sells for 20 gold");
    expect(sellGives({ id: "plain", label: "Plain thing" })).toBe("Sells for 0 gold");
  });
});
