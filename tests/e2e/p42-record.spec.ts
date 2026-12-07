import { expect, test, type Page } from "@playwright/test";
import { assertDemoCursor, demoClick, demoHold, installDemoCursor } from "./support/demo-cursor";
import { P42_FIXTURE_URL } from "./support/fixture";
import { saltMarshP42Pdf } from "./support/sample-import";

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

test("records P42: Talent lost on arrival, on a test that moves on, to a fight's first Wound, Not applied yet, and a restore at the maximum", async ({ page }) => {
  test.setTimeout(240_000);
  await installDemoCursor(page);
  await page.goto(P42_FIXTURE_URL);
  await assertDemoCursor(page);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await demoHold(page, 1200);
  const changed = page.getByTestId("changed-here-line");

  // §380 after the fever-pools: the floor cuts the loss short.
  await demoClick(page.getByTestId("choice-fever-pools"));
  await expect(changed).toHaveText("Changed here: Talent −6.");
  await demoHold(page, 1200);
  await demoClick(page.getByTestId("choice-to-hedge"));
  await expect(changed).toHaveText("Changed here: Talent −1 (the text asked for 2, Talent stops at 2), Vitality −1.");
  await changed.hover();
  await demoHold(page, 2800);
  await demoClick(page.getByTestId("undo"));
  await demoClick(page.getByTestId("undo"));

  // §382: the stakes line, a failed roll with Talent −1 live on the card, then Fail → §383.
  await demoClick(page.getByTestId("choice-causeway"));
  await demoClick(page.getByTestId("open-test"));
  await page.getByTestId("test-hint").hover();
  await demoHold(page, 2200);
  await nextFaces(page, 4, 6);
  await demoClick(page.getByTestId("roll-test"));
  await expect(page.getByTestId("test-live")).toHaveText("The test failed. You lose 1 Talent: Talent 9 → 8. Then take the turn below.");
  await page.getByTestId("test-live").hover();
  await demoHold(page, 2400);
  await demoClick(page.getByTestId("destination-fail"));
  // P43: the far bank does not repeat the loss.
  await expect(page.getByTestId("changed-here")).toHaveCount(0);
  await demoHold(page, 1600);
  // Back to the post with Talent 9: the turn, the roll, the arrival.
  for (let turn = 0; turn < 3; turn += 1) await demoClick(page.getByTestId("undo"));
  await expect(page.getByTestId("section-title")).toHaveText("The causeway post");

  // §385: before any Wound, the first Wound fires, Fortune takes it back, Undo puts it back.
  await demoClick(page.getByTestId("choice-viper-root"));
  await page.getByTestId("combat-first-wound").hover();
  await demoHold(page, 2200);
  await nextFaces(page, 6, 6);
  await demoClick(page.getByTestId("roll-combat"));
  await expect(page.getByTestId("combat-first-wound")).toHaveText("Poisoned by the first Wound: Talent −1.");
  await page.getByTestId("combat-first-wound").hover();
  await demoHold(page, 1800);
  await page.getByTestId("combat-live").hover();
  await demoHold(page, 2400);
  await demoClick(page.getByTestId("die-1"));
  await nextFaces(page, 1);
  await demoClick(page.getByTestId("fortune-reroll"));
  await expect(page.getByTestId("combat-first-wound")).toHaveText("The first Wound in this fight also takes 1 Talent.");
  await demoHold(page, 2200);
  await demoClick(page.getByTestId("undo"));
  await expect(page.getByTestId("combat-first-wound")).toHaveText("Poisoned by the first Wound: Talent −1.");
  await demoHold(page, 1800);
  // Back to the post: the round, the arrival.
  await demoClick(page.getByTestId("undo"));
  await demoClick(page.getByTestId("undo"));

  // §387: Not applied yet, and Adjust your sheet.
  await demoClick(page.getByTestId("choice-low-cellar"));
  await page.getByTestId("not-applied").hover();
  await demoHold(page, 2800);
  await demoClick(page.getByTestId("adjust-talent-lower"));
  await expect(page.getByTestId("adjust-changed")).toHaveText("Changed here: Talent −1.");
  await demoHold(page, 1800);
  await demoClick(page.getByTestId("undo"));
  await demoClick(page.getByTestId("undo"));

  // §390 after the bramble slope: Talent stays at its maximum.
  await demoClick(page.getByTestId("choice-bramble-slope"));
  await demoClick(page.getByTestId("choice-ladder"));
  await expect(changed).toHaveText("Changed here: Talent stays at 9, its maximum, Vitality +1.");
  await changed.hover();
  await demoHold(page, 2600);

  // Import review: the poison line and Not applied yet, read-only, with nothing to check.
  await demoClick(page.getByTestId("side-library"));
  await page.getByTestId("import-input").setInputFiles(saltMarshP42Pdf);
  await expect(page.getByTestId("review-still")).toHaveText("0 to check");
  await demoHold(page, 1500);
  await demoClick(page.getByTestId("review-section-384"));
  await page.getByTestId("review-first-wound").scrollIntoViewIfNeeded();
  await page.getByTestId("review-first-wound").hover();
  await demoHold(page, 2400);
  await demoClick(page.getByTestId("review-section-386"));
  await page.getByTestId("review-not-applied").scrollIntoViewIfNeeded();
  await page.getByTestId("review-not-applied").hover();
  await demoHold(page, 2600);
});
