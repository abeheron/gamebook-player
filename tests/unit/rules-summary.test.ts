import { describe, expect, it } from "vitest";
import { rulesCredit, rulesSummary } from "../../src/ui/rules-summary";

describe("rules summary", () => {
  it("credits the GNAT core rules and keeps the seven groups", () => {
    expect(rulesCredit).toBe("GNAT core rules by David M. Donachie, CC BY-SA 4.0");
    expect(rulesSummary.map((section) => section.id)).toEqual([
      "stats",
      "skills",
      "tests",
      "fortune",
      "combat",
      "equipment",
      "xp",
    ]);
  });

  it("cites a rules-chapter page on every line and marks Fortune, combat, and XP as not yet", () => {
    for (const section of rulesSummary) {
      expect(section.lines.length).toBeGreaterThan(0);
      for (const line of section.lines) {
        expect(line.page).toMatch(/^pp?\. /);
        expect(line.text).not.toMatch(/Temple|Skull God/);
      }
    }
    for (const id of ["xp"]) {
      const section = rulesSummary.find((entry) => entry.id === id);
      expect(section?.lines.every((line) => line.status === "not-yet")).toBe(true);
    }
    const fortune = rulesSummary.find((section) => section.id === "fortune");
    expect(fortune?.lines[0]).toMatchObject({ status: "in-app", page: "pp. 8–9" });
    expect(fortune?.lines[0]?.text).toContain("Spend 1 Fortune");
    expect(fortune?.lines[1]?.status).toBe("not-yet");
    const combat = rulesSummary.find((section) => section.id === "combat");
    expect(combat?.lines.filter((line) => line.status === "in-app").map((line) => line.page)).toEqual([
      "p. 8",
      "p. 10",
      "p. 10",
      "pp. 10–11",
      "pp. 10–11",
      "pp. 10–11",
      "pp. 10–11",
      "p. 11",
    ]);
    expect(combat?.lines.some((line) => line.text.startsWith("A fumble") && line.status === "not-yet")).toBe(true);
    // P43: armour protection is in the app.
    expect(combat?.lines.find((line) => line.text.startsWith("Light, Medium, and Heavy armour"))?.status).toBe("in-app");
  });

  it("lists the ten skills and the basic bonus as rules this build uses", () => {
    const skills = rulesSummary.find((section) => section.id === "skills");
    const names = skills?.lines[0];
    expect(names?.status).toBe("in-app");
    expect(names?.text).toContain("Climbing");
    expect(names?.text).toContain("Tracking");
    expect(names?.page).toBe("pp. 7–8");
    expect(skills?.lines[1]).toMatchObject({ status: "in-app", page: "pp. 7–8" });
    expect(skills?.lines[1]?.text).toContain("+2");
    expect(skills?.lines[1]?.text).toContain("−2");
  });

  it("marks the creation weapon, shield, and Talent trades as in the app, but not shield fight modifiers", () => {
    const stats = rulesSummary.find((section) => section.id === "stats");
    expect(stats?.lines[1]).toMatchObject({ status: "in-app", page: "p. 6" });
    expect(stats?.lines[1]?.text).toContain("up to three trades of one Talent");
    const combat = rulesSummary.find((section) => section.id === "combat");
    expect(combat?.lines.find((line) => line.text.includes("A shield lowers"))?.status).toBe("not-yet");
  });

  it("marks the Talent floor of 2 as in the app (P41)", () => {
    const tests = rulesSummary.find((section) => section.id === "tests");
    expect(tests?.lines.find((line) => line.text.includes("Talent does not go below 2"))).toMatchObject({ status: "in-app", page: "p. 7" });
  });

  it("keeps restored Talent at its maximum in the app (P42)", () => {
    const tests = rulesSummary.find((section) => section.id === "tests");
    expect(tests?.lines.find((line) => line.text.startsWith("Restored Talent cannot pass its maximum."))).toMatchObject({ status: "in-app" });
  });

  it("marks Advantage, Disadvantage, and the two-handed weapon's re-roll as in the app (P35), and leaves the rest not yet", () => {
    const combat = rulesSummary.find((section) => section.id === "combat");
    const line = (start: string) => combat?.lines.find((entry) => entry.text.startsWith(start));
    expect(line("With Advantage")).toMatchObject({ status: "in-app", page: "pp. 10–11" });
    expect(line("With Advantage")?.text).toContain("once per round, after any other re-rolls");
    expect(line("With Disadvantage")).toMatchObject({ status: "in-app", page: "pp. 10–11" });
    expect(line("With Disadvantage")?.text).toContain("first 1 or 2");
    expect(line("With Disadvantage")?.text).toContain("cancels them");
    expect(line("A two-handed weapon")).toMatchObject({ status: "in-app", page: "pp. 10–11" });
    expect(line("A two-handed weapon")?.text).toContain("first 6");
    for (const start of ["A fumble", "A shield lowers"]) {
      expect(line(start)?.status).toBe("not-yet");
    }
    // P44: the unarmed −1 is in the app.
    expect(line("Fighting unarmed")).toMatchObject({ status: "in-app", page: "pp. 10–11" });
  });
});

describe("P44 equipment lines", () => {
  it("marks the heavy limit and treasure sales in the app, and skill bonuses not yet", () => {
    const equipment = rulesSummary.find((section) => section.id === "equipment");
    const line = (start: string) => equipment?.lines.find((entry) => entry.text.startsWith(start));
    expect(line("Ordinary items")?.status).toBe("in-app");
    expect(line("Treasure is sold")?.status).toBe("in-app");
    expect(line("When several items")?.status).toBe("not-yet");
  });

  it("P49: lists casting against 10 and the spell effects as in the app", () => {
    const tests = rulesSummary.find((section) => section.id === "tests");
    const magic = tests?.lines.filter((line) => line.page === "p. 9") ?? [];
    expect(magic.map((line) => line.status)).toEqual(["in-app", "in-app"]);
    expect(magic[0]?.text).toContain("roll against 10");
    expect(magic[1]?.text).toContain("Fireball");
  });
});
