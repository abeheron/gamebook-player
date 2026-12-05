import { expect, test, type Page } from "@playwright/test";
import { assertDemoCursor, demoClick, demoHold, installDemoCursor } from "./support/demo-cursor";
import { P37_FIXTURE_URL } from "./support/fixture";

test.use({
  viewport: { width: 1280, height: 800 },
  video: { mode: "on", size: { width: 1280, height: 800 } },
});

/** The next d6 faces the app rolls, so the recording is the same every time. */
async function nextFaces(page: Page, ...faces: number[]): Promise<void> {
  await page.evaluate((list) => {
    const queue = list.map((face) => (face - 0.5) / 6);
    Math.random = () => queue.shift() ?? 0.5;
  }, faces);
}

test("records P37: a win tick, a keyword check, both Skipped sections settings, and game over from a test Wound", async ({ page }) => {
  test.setTimeout(240_000);
  await installDemoCursor(page);
  await page.goto(P37_FIXTURE_URL);
  await assertDemoCursor(page);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await demoHold(page, 1500);

  // §12: win the fight; the Eel-path tick shows before Fight over.
  await demoClick(page.getByTestId("choice-mud-bank"));
  await expect(page.getByTestId("section-title")).toHaveText("The mud bank");
  await nextFaces(page, 1, 2);
  await demoClick(page.getByTestId("roll-combat"));
  await nextFaces(page, 2, 1);
  await demoClick(page.getByTestId("roll-combat"));
  await expect(page.getByTestId("tickrow-eel-path")).toContainText("Eel-path: 1");
  await page.getByTestId("tickrow-eel-path").hover();
  await demoHold(page, 2500);
  await demoClick(page.getByTestId("fight-continue"));
  await expect(page.getByTestId("section-title")).toHaveText("The reed path");
  await demoClick(page.getByTestId("choice-path-on"));
  await demoClick(page.getByTestId("choice-back"));

  // §20: the inner path needs Reed-mark, so it is muted with the reason.
  await demoClick(page.getByTestId("choice-carved-post"));
  await page.getByTestId("choice-inner-path").hover();
  await demoHold(page, 2500);
  await demoClick(page.getByTestId("choice-outer-channel"));
  await demoClick(page.getByTestId("choice-back"));

  // Take the Reed-mark; the ferryman option goes.
  await demoClick(page.getByTestId("choice-reed-hut"));
  await demoClick(page.getByTestId("choice-take-mark"));
  await expect(page.getByTestId("choice-ferryman")).toHaveCount(0);
  await demoHold(page, 1500);

  // Never skip (the default): §30 shows Continue → §90, the rest disabled.
  await demoClick(page.getByTestId("choice-inner-crossing"));
  await expect(page.getByTestId("jump-continue")).toBeVisible();
  await page.getByTestId("choice-pick-along").hover();
  await demoHold(page, 2500);
  await demoClick(page.getByTestId("jump-continue"));
  await demoClick(page.getByTestId("undo"));
  await demoClick(page.getByTestId("undo"));

  // Switch to Skip with note, then take the crossing again.
  await demoClick(page.getByTestId("side-test"));
  await page.getByTestId("skip-setting").hover();
  await demoHold(page, 1200);
  await demoClick(page.getByTestId("skip-mode-note"));
  await demoClick(page.getByTestId("side-read"));
  await demoClick(page.getByTestId("choice-inner-crossing"));
  await expect(page.getByTestId("skip-note")).toHaveText("Skipped §30 because you have the keyword Reed-mark.");
  await page.getByTestId("skip-note").hover();
  await demoHold(page, 2500);
  await demoClick(page.getByTestId("undo"));

  // §40: a failed test whose Wound takes Vitality to 0 ends the adventure.
  await demoClick(page.getByTestId("choice-mire"));
  await demoClick(page.getByTestId("open-test"));
  await nextFaces(page, 6, 6);
  await demoClick(page.getByTestId("roll-test"));
  await demoHold(page, 1200);
  await demoClick(page.getByTestId("destination-fail"));
  await expect(page.getByTestId("game-over-happened")).toHaveText("You fell at §40.");
  await page.getByTestId("game-over-why").hover();
  await demoHold(page, 3000);
});
