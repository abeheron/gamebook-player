import { expect, test, type Page } from "@playwright/test";
import { assertDemoCursor, demoClick, demoHold, installDemoCursor } from "./support/demo-cursor";
import { P43_FIXTURE_URL } from "./support/fixture";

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

test("records P43: the armour toggle, Pay here, and a lasting penalty starting and ending", async ({ page }) => {
  test.setTimeout(240_000);
  await installDemoCursor(page);
  await page.goto(P43_FIXTURE_URL);
  await assertDemoCursor(page);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await demoHold(page, 1200);

  // Light armour, set on the Full sheet.
  await demoClick(page.getByTestId("open-sheet"));
  await demoClick(page.getByTestId("armour-light"));
  await expect(page.getByTestId("sheet-armour")).toHaveText("Light · 1 of 1 protection left.");
  await demoHold(page, 1600);
  await demoClick(page.getByTestId("view-back"));

  // §401: a failed test, the Wound live on the card, then Ignore this Wound with armour.
  await demoClick(page.getByTestId("choice-ladder"));
  if (await page.getByTestId("open-test").isVisible()) await demoClick(page.getByTestId("open-test"));
  await nextFaces(page, 6, 6);
  await demoClick(page.getByTestId("roll-test"));
  await expect(page.getByTestId("test-live-armour-1")).toHaveText("Your Light armour can ignore a Wound up to 1 time in an adventure. It has 1 use left.");
  await page.getByTestId("test-live").hover();
  await demoHold(page, 2400);
  await demoClick(page.getByTestId("ignore-wound-1"));
  await expect(page.getByTestId("test-live-armour-1")).toHaveText("This Wound is ignored. Your Light armour has 0 uses left.");
  await page.getByTestId("sheet-armour").hover();
  await demoHold(page, 2400);
  // Off again: the Wound is back. Then on, and the turn commits it.
  await demoClick(page.getByTestId("ignore-wound-1"));
  await expect(page.getByTestId("sheet-stat-vitality")).toHaveText("2");
  await demoHold(page, 1600);
  await demoClick(page.getByTestId("destination-fail"));
  await expect(page.getByTestId("section-title")).toHaveText("The flooded cellar");
  await demoHold(page, 1200);
  await demoClick(page.getByTestId("choice-up"));

  // §403 Pay here: the stew is open, the bed is muted with its reason; pay once.
  await demoClick(page.getByTestId("choice-inn"));
  await expect(page.getByTestId("offer-bed-why")).toHaveText("Talent is already at its maximum, 9.");
  await page.getByTestId("pay-here").hover();
  await demoHold(page, 2400);
  await demoClick(page.getByTestId("pay-stew"));
  await expect(page.getByTestId("offer-stew-paid")).toHaveText("Paid 5 gold: Vitality +1.");
  await page.getByTestId("offer-stew-paid").hover();
  await demoHold(page, 2400);
  await demoClick(page.getByTestId("choice-finished"));
  await expect(page.getByTestId("section-title")).toHaveText("The smith at the Salt Gate");
  await demoHold(page, 1200);
  await demoClick(page.getByTestId("choice-finished"));
  await expect(page.getByTestId("section-title")).toHaveText("Supper with the net-menders");
  await demoClick(page.getByTestId("choice-back"));

  // §406: the lasting penalty starts on arrival and is In effect; it ends at the yard (§407).
  await demoClick(page.getByTestId("choice-pump-house"));
  await expect(page.getByTestId("changed-here-line")).toHaveText("Changed here: Talent −1 until you leave by the yard door (§407).");
  await page.getByTestId("changed-here-line").hover();
  await demoHold(page, 2400);
  await page.getByTestId("in-effect-pump-house").hover();
  await demoHold(page, 2400);
  await demoClick(page.getByTestId("choice-yard"));
  await expect(page.getByTestId("changed-here-line")).toHaveText("Changed here: Ended: Talent back to 9.");
  await page.getByTestId("changed-here-line").hover();
  await demoHold(page, 2600);
});
