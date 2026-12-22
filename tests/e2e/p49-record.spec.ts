import { expect, test, type Page } from "@playwright/test";
import { assertDemoCursor, demoClick, demoHold, installDemoCursor } from "./support/demo-cursor";
import { P49_FIXTURE_URL } from "./support/fixture";

test.use({
  viewport: { width: 1280, height: 800 },
  video: { mode: "on", size: { width: 1280, height: 800 } },
});

/** The next d6 faces the app rolls, in order. */
async function nextFaces(page: Page, ...faces: number[]): Promise<void> {
  await page.evaluate((list) => {
    const queue = list.map((face) => (face - 0.5) / 6);
    Math.random = () => queue.shift() ?? 0.5;
  }, faces);
}

async function go(page: Page, choice: string, title: string): Promise<void> {
  await page.getByTestId(`choice-${choice}`).click();
  await expect(page.getByTestId("section-title")).toHaveText(title);
}

test("records P49: a failed cast, a Fortune re-roll, Keep, the Vitality 1 guard, the Feather ring, then Undo turn", async ({ page }) => {
  test.setTimeout(240_000);
  await installDemoCursor(page);
  await page.goto(P49_FIXTURE_URL);
  await assertDemoCursor(page);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");

  // Set-up, not shown slowly: take the Heal spell, the Feather ring, Flight and Fireball.
  await go(page, "chapel", "The drowned chapel");
  await page.getByTestId("take-btn-heal").click();
  await page.getByTestId("take-btn-ring").click();
  await go(page, "back", "The heron shrine");
  await go(page, "chest", "The reed-cutter's chest");
  await page.getByTestId("take-btn-flight").click();
  await page.getByTestId("take-btn-fireball").click();
  await go(page, "back", "The heron shrine");

  // The bell tower: Test Climbing, or cast Flight, or use the ring. The way up is muted.
  await demoClick(page.getByTestId("choice-tower"));
  await page.getByTestId("choice-why-up").hover();
  await demoHold(page, 1800);

  // Cast Flight: 5 + 6 = 11 fails. The choices wait.
  await nextFaces(page, 5, 6);
  await demoClick(page.getByTestId("spell-cast-btn-flight"));
  await expect(page.getByTestId("spell-cast-roll-flight")).toHaveText("Rolled 5 + 6 = 11 — failed (need 10 or less).");
  await demoHold(page, 2000);

  // Spend Fortune on the 6: another 6, still 11.
  await demoClick(page.getByTestId("spell-cast-pending-flight").getByTestId("die-2"));
  await nextFaces(page, 6);
  await demoClick(page.getByTestId("spell-fortune-reroll-flight"));
  await expect(page.getByTestId("spell-fortune-count-flight")).toHaveText("Fortune 2 / 3");
  await demoHold(page, 1600);

  // Keep: 1 Wound ignoring armour, Vitality 3 → 2, and Cast is locked here.
  await demoClick(page.getByTestId("spell-fail-keep-flight"));
  await expect(page.getByTestId("spell-cast-kept-flight")).toBeVisible();
  await demoHold(page, 2200);

  // Another visit, another kept fail: Vitality 1.
  await demoClick(page.getByTestId("choice-down"));
  await demoClick(page.getByTestId("choice-tower"));
  await nextFaces(page, 6, 6);
  await demoClick(page.getByTestId("spell-cast-btn-flight"));
  await demoClick(page.getByTestId("spell-fail-keep-flight"));
  await demoClick(page.getByTestId("choice-down"));
  await demoClick(page.getByTestId("choice-tower"));

  // At Vitality 1 a failed cast cannot be kept: Take 1 Wound is disabled, with its note.
  await nextFaces(page, 5, 6);
  await demoClick(page.getByTestId("spell-cast-btn-flight"));
  await expect(page.getByTestId("spell-fail-keep-note-flight")).toHaveText("Disabled at 1 Vitality — taking a Wound would end the adventure.");
  await page.getByTestId("spell-fail-keep-flight").hover();
  await demoHold(page, 2400);
  await demoClick(page.getByTestId("spell-fail-destroy-flight"));
  await demoHold(page, 1400);

  // The Feather ring: no test, the charge is spent, and the way up opens.
  await demoClick(page.getByTestId("feather-ring-btn"));
  await expect(page.getByTestId("spell-cast-success-flight")).toHaveText("Feather ring used (no test · 0 charges left). The way to the top is open.");
  await page.getByTestId("sheet-item-feather-ring").first().hover();
  await demoHold(page, 2200);

  // Undo turn gives the charge back, then the spell destroyed.
  await demoClick(page.getByTestId("undo"));
  await expect(page.getByTestId("sheet-item-feather-ring").first()).toHaveText("Feather ring (1 charge)");
  await demoHold(page, 1600);
  await demoClick(page.getByTestId("undo"));
  await expect(page.getByTestId("spell-fail-destroy-flight")).toBeVisible();
  await demoHold(page, 2000);
});
