import { expect, test, type Page } from "@playwright/test";
import { assertDemoCursor, demoClick, demoHold, installDemoCursor } from "./support/demo-cursor";
import { P38_FIXTURE_URL } from "./support/fixture";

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

test("records P38: tests started from options, a way out after both fail, Test with, and keyword bonuses", async ({ page }) => {
  test.setTimeout(240_000);
  await installDemoCursor(page);
  await page.goto(P38_FIXTURE_URL);
  await assertDemoCursor(page);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await demoHold(page, 1200);

  // §110: each test option says which test it starts. Climbing fails, so that option closes.
  await demoClick(page.getByTestId("choice-drowned-gate"));
  await page.getByTestId("choice-to-climb-chain").hover();
  await demoHold(page, 1800);
  await demoClick(page.getByTestId("choice-climb-chain"));
  await demoHold(page, 1000);
  await nextFaces(page, 5, 6);
  await demoClick(page.getByTestId("roll-test"));
  await expect(page.getByTestId("choice-why-climb-chain")).toHaveText("You failed this test.");
  await page.getByTestId("choice-why-climb-chain").hover();
  await demoHold(page, 2200);
  // Fortune still works on the held die.
  await demoClick(page.getByTestId("die-2"));
  await nextFaces(page, 1);
  await demoClick(page.getByTestId("fortune-reroll"));
  await expect(page.getByTestId("test-result")).toHaveText("5 + 1 = 6. Climbing −2. Pass.");
  await demoHold(page, 1500);
  await demoClick(page.getByTestId("destination-pass"));
  await demoClick(page.getByTestId("choice-back"));

  // §115: the way out opens only after both tests have failed.
  await demoClick(page.getByTestId("choice-pilot-hut"));
  await page.getByTestId("choice-why-ferry-rope").hover();
  await demoHold(page, 1800);
  await demoClick(page.getByTestId("choice-follow-footprints"));
  await nextFaces(page, 4, 5);
  await demoClick(page.getByTestId("roll-test"));
  await demoHold(page, 1000);
  await demoClick(page.getByTestId("choice-search-locker"));
  await nextFaces(page, 6, 6);
  await demoClick(page.getByTestId("roll-test"));
  await expect(page.getByTestId("choice-ferry-rope")).toBeEnabled();
  await page.getByTestId("choice-ferry-rope").hover();
  await demoHold(page, 1800);
  await demoClick(page.getByTestId("choice-ferry-rope"));
  await demoClick(page.getByTestId("choice-back"));

  // §120: Test with pre-selects Search; switch to Larceny, roll, and the pick is fixed.
  await demoClick(page.getByTestId("choice-warded-chest"));
  await page.getByTestId("test-with").hover();
  await demoHold(page, 1500);
  await demoClick(page.getByTestId("test-with-larceny"));
  await demoHold(page, 1200);
  await nextFaces(page, 4, 5);
  await demoClick(page.getByTestId("roll-test"));
  await expect(page.getByTestId("test-rolled-with")).toHaveText("Rolled with Larceny. The skill is fixed once the dice are rolled.");
  await page.getByTestId("test-rolled-with").hover();
  await demoHold(page, 2200);
  await demoClick(page.getByTestId("destination-fail"));
  await demoClick(page.getByTestId("choice-back"));

  // §130 without, then with, Reed-mark.
  await demoClick(page.getByTestId("choice-glyph-wall"));
  await page.getByTestId("test-keyword-line").hover();
  await demoHold(page, 2000);
  await demoClick(page.getByTestId("choice-follow-bank"));
  await demoClick(page.getByTestId("choice-back"));
  await demoClick(page.getByTestId("choice-reed-cutter"));
  await demoClick(page.getByTestId("choice-take-mark"));
  await demoClick(page.getByTestId("choice-glyph-wall"));
  await expect(page.getByTestId("test-formula")).toHaveText("2d6 ≤ Talent 9 + 2 Linguistics + 1 Reed-mark = 12");
  await page.getByTestId("test-formula").hover();
  await demoHold(page, 2200);
  await demoClick(page.getByTestId("choice-follow-bank"));
  await demoClick(page.getByTestId("choice-back"));

  // §140: two of three keyword bonuses stack.
  await demoClick(page.getByTestId("choice-ferry-keeper"));
  await demoClick(page.getByTestId("choice-take-pass"));
  await demoClick(page.getByTestId("choice-ferry-folk"));
  await demoClick(page.getByTestId("open-test"));
  await expect(page.getByTestId("test-keyword-line")).toHaveCount(3);
  await page.getByTestId("test-formula").hover();
  await demoHold(page, 2500);
  await demoClick(page.getByTestId("close-test"));
  await demoHold(page, 600);
});
