import { expect, test, type Page } from "@playwright/test";
import { assertDemoCursor, demoClick, demoHold, installDemoCursor } from "./support/demo-cursor";
import { P41_FIXTURE_URL } from "./support/fixture";
import { saltMarshP41Pdf } from "./support/sample-import";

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

test("records P41: gold paid and charged, a price you cannot pay yet, lost Talent, and the armour check in import review", async ({ page }) => {
  test.setTimeout(240_000);
  await installDemoCursor(page);
  await page.goto(P41_FIXTURE_URL);
  await assertDemoCursor(page);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await demoHold(page, 1200);

  // §360: paid on arrival, then a haggle that passes.
  await demoClick(page.getByTestId("choice-reed-cutter"));
  await expect(page.getByTestId("changed-here-line")).toHaveText("Changed here: Gold +12.");
  await page.getByTestId("changed-here-line").hover();
  await demoHold(page, 2200);
  await page.getByTestId("test-hint").hover();
  await demoHold(page, 1800);
  await nextFaces(page, 2, 3);
  await demoClick(page.getByTestId("roll-test"));
  await expect(page.getByTestId("test-live")).toHaveText("The test passed. You gain 3 gold: Gold 22 → 25. Then choose below.");
  await page.getByTestId("test-live").hover();
  await demoHold(page, 2200);
  // Undo takes back the roll, then the arrival.
  await demoClick(page.getByTestId("undo"));
  await demoClick(page.getByTestId("undo"));

  // §362 with 12 gold: the hire is muted with the reason.
  await demoClick(page.getByTestId("choice-gut-fish"));
  await demoHold(page, 1200);
  await demoClick(page.getByTestId("choice-back"));
  await demoClick(page.getByTestId("choice-punt-yard"));
  await expect(page.getByTestId("choice-why-hire")).toHaveText("You have 12 gold and need 20.");
  await page.getByTestId("choice-why-hire").hover();
  await demoHold(page, 2400);
  await demoClick(page.getByTestId("choice-leave"));
  await demoClick(page.getByTestId("choice-back"));

  // §358: a charge bigger than the pouch.
  await demoClick(page.getByTestId("choice-toll-bridge"));
  await expect(page.getByTestId("changed-here-line")).toContainText("the text asked for 20, you had 12");
  await page.getByTestId("changed-here-line").hover();
  await demoHold(page, 2400);
  // Six turns since the landing: gut-fish, back, punt-yard, leave, back, toll-bridge.
  for (let turn = 0; turn < 6; turn += 1) await demoClick(page.getByTestId("undo"));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The reed-cutters' landing");

  // §366 at Talent 2: a failed Occult test leaves Talent at 2.
  await demoClick(page.getByTestId("choice-smokehouse-fever"));
  await nextFaces(page, 6, 6);
  await demoClick(page.getByTestId("roll-test"));
  await expect(page.getByTestId("test-live")).toHaveText("The test failed. Talent stays at 2, the lowest it can go. Then choose below.");
  await page.getByTestId("test-live").hover();
  await demoHold(page, 2600);
  await demoClick(page.getByTestId("undo"));
  await demoClick(page.getByTestId("undo"));

  // §370: Gold +35, the Storm-cutlass and the Advantage note.
  await demoClick(page.getByTestId("choice-storm-boat"));
  await expect(page.getByTestId("changed-here-note")).toBeVisible();
  await page.getByTestId("changed-here").hover();
  await demoHold(page, 2800);

  // Import review: §372's armour step waits for a check; marking it checked opens Add to library.
  await demoClick(page.getByTestId("side-library"));
  await page.getByTestId("import-input").setInputFiles(saltMarshP41Pdf);
  await expect(page.getByTestId("review-still")).toHaveText("1 to check");
  await demoHold(page, 1500);
  await demoClick(page.getByTestId("review-flagged").locator(".section-row").first());
  await page.getByTestId("review-steps").scrollIntoViewIfNeeded();
  await page.getByTestId("review-step-reason-3").hover();
  await demoHold(page, 2800);
  await demoClick(page.getByTestId("review-mark"));
  await expect(page.getByTestId("review-still")).toHaveText("0 to check");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByTestId("review-add").hover();
  await demoHold(page, 2200);
});
