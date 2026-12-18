import { expect, test, type Page } from "@playwright/test";
import { assertDemoCursor, demoClick, demoHold, installDemoCursor } from "./support/demo-cursor";
import { P47_FIXTURE_URL } from "./support/fixture";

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

test("records P47: Roll one die, a Fortune re-roll, Apply, the way on opens, then Undo turn", async ({ page }) => {
  test.setTimeout(240_000);
  await installDemoCursor(page);
  await page.goto(P47_FIXTURE_URL);
  await assertDemoCursor(page);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await demoClick(page.getByTestId("choice-ditch"));
  await demoClick(page.getByTestId("choice-back-wall"));
  await demoClick(page.getByTestId("choice-brambles"));

  // Before the roll: both Apply disabled, the way on muted.
  await page.getByTestId("die-roll").hover();
  await demoHold(page, 2200);
  await page.getByTestId("choice-why-dyke").hover();
  await demoHold(page, 1600);

  // Roll a 2: the 1–3 Apply opens.
  await nextFaces(page, 2);
  await demoClick(page.getByTestId("die-roll-btn"));
  await expect(page.getByTestId("die-rolled")).toHaveText("Rolled 2.");
  await demoHold(page, 1800);

  // Select the die and spend 1 Fortune: a 5 moves the open Apply to 4–6.
  await demoClick(page.getByTestId("die-1"));
  await nextFaces(page, 5);
  await demoClick(page.getByTestId("die-roll-reroll"));
  await expect(page.getByTestId("die-rolled")).toHaveText("Rolled 5.");
  await demoHold(page, 2000);

  // Apply: the live line, and the way on opens.
  await demoClick(page.getByTestId("die-apply-1"));
  await expect(page.getByTestId("die-case-1-live")).toBeVisible();
  await page.getByTestId("die-case-1-live").hover();
  await demoHold(page, 2400);
  await page.getByTestId("choice-dyke").hover();
  await demoHold(page, 1600);

  // Undo turn rewinds Apply, then the re-roll.
  await demoClick(page.getByTestId("undo"));
  await expect(page.getByTestId("die-case-1-live")).toHaveCount(0);
  await demoHold(page, 1600);
  await demoClick(page.getByTestId("undo"));
  await expect(page.getByTestId("die-rolled")).toHaveText("Rolled 2.");
  await demoHold(page, 2000);
});
