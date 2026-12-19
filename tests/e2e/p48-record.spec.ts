import { expect, test, type Page } from "@playwright/test";
import { assertDemoCursor, demoClick, demoHold, installDemoCursor } from "./support/demo-cursor";
import { P48_FIXTURE_URL } from "./support/fixture";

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

test("records P48: Roll two dice, a Fortune re-roll opens the other ways, Undo turn, then a keyword gained", async ({ page }) => {
  test.setTimeout(240_000);
  await installDemoCursor(page);
  await page.goto(P48_FIXTURE_URL);
  await assertDemoCursor(page);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await demoClick(page.getByTestId("choice-tide"));

  // Before the roll: every way muted.
  await page.getByTestId("choice-why-t-traps").hover();
  await demoHold(page, 1800);

  // Roll 2 + 3 = 5: only 2–6 opens.
  await nextFaces(page, 2, 3);
  await demoClick(page.getByTestId("die-table-btn"));
  await expect(page.getByTestId("die-table-rolled")).toHaveText("Rolled 2 + 3 = 5.");
  await page.getByTestId("choice-why-t-traps").hover();
  await demoHold(page, 2000);

  // Select the 3 and spend 1 Fortune: a 6 makes 8, and the 7–12 ways open.
  await demoClick(page.getByTestId("die-table").getByTestId("die-2"));
  await nextFaces(page, 6);
  await demoClick(page.getByTestId("die-table-reroll"));
  await expect(page.getByTestId("die-table-rolled")).toHaveText("Rolled 2 + 6 = 8.");
  await page.getByTestId("choice-t-traps").hover();
  await demoHold(page, 2200);

  // Undo turn takes the re-roll back: 5 again, Fortune 3 / 3.
  await demoClick(page.getByTestId("undo"));
  await expect(page.getByTestId("die-table-rolled")).toHaveText("Rolled 2 + 3 = 5.");
  await demoHold(page, 1800);
  await demoClick(page.getByTestId("choice-t-low"));
  await demoClick(page.getByTestId("choice-w-back"));

  // A choice line that grants a keyword: the Keywords list gains Heron.
  await demoClick(page.getByTestId("choice-heron"));
  await demoClick(page.getByTestId("choice-h-learn"));
  await expect(page.getByTestId("sheet-keyword-heron")).toHaveText("Heron");
  await page.getByTestId("sheet-keyword-heron").hover();
  await demoHold(page, 2400);
});
