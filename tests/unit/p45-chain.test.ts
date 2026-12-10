import { describe, expect, it } from "vitest";
import { conditionHolds } from "../../src/engine/state";
import { readItems } from "../../src/format/read-items";
import type { GameState } from "../../src/format/types";
import { routeFacts, routeReason } from "../../src/ui/items-wording";
import { reasonString } from "../../src/ui/wording";

// P45: a chain of item routes, in Salt Marsh words: the heron charm first, else the tide chart, else neither.
const passage = "The lock-keeper eyes your pack before lifting the gate.";
const choices = [
  { label: "If you have a heron charm, turn to 12.", to: "12" },
  { label: "If not, but you have a tide chart, turn to 13.", to: "13" },
  { label: "If you don't have either item, turn to 14.", to: "14" },
];

function sheet(charm: boolean, chart: boolean): GameState {
  const items = [...(charm ? [{ id: "heron-charm", label: "Heron charm" }] : []), ...(chart ? [{ id: "tide-chart", label: "Tide chart" }] : [])];
  return { items } as unknown as GameState;
}

describe("P45 chained item routes", () => {
  const routes = readItems(passage, choices).routes;
  const when = (to: string) => routes.find((route) => route.to === to)!.when;
  const reason = (to: string, state: GameState) => reasonString(routeReason(routeFacts(when(to), state), when(to)));

  it("gates all three routes", () => {
    expect(routes.map((route) => route.to)).toEqual(["12", "13", "14"]);
  });

  it.each([
    [false, false, "14"],
    [false, true, "13"],
    [true, false, "12"],
    [true, true, "12"],
  ])("charm %s, chart %s: only §%s is open", (charm, chart, open) => {
    const state = sheet(charm, chart);
    expect(routes.filter((route) => conditionHolds(route.when, state)).map((route) => route.to)).toEqual([open]);
  });

  it("names the check that mutes each closed route", () => {
    expect(reason("13", sheet(true, false))).toBe("You have the heron charm, so this route is for when you don't.");
    expect(reason("13", sheet(true, true))).toBe("You have the heron charm, so this route is for when you don't.");
    expect(reason("13", sheet(false, false))).toBe("You don't have the tide chart.");
    expect(reason("14", sheet(false, true))).toBe("You have the tide chart, so this route is for when you don't.");
    expect(reason("14", sheet(true, false))).toBe("You have the heron charm, so this route is for when you don't.");
    expect(reason("12", sheet(false, true))).toBe("You don't have the heron charm.");
  });
});
