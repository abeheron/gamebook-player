import { expect, test, type Page } from "@playwright/test";
import { P43_FIXTURE_URL } from "./support/fixture";
import { saltMarshP43Pdf } from "./support/sample-import";

/** The next d6 faces the app rolls, in order. Set just before the click that rolls. */
async function nextFaces(page: Page, ...faces: number[]): Promise<void> {
  await page.evaluate((list) => {
    const queue = list.map((face) => (face - 0.5) / 6);
    Math.random = () => queue.shift() ?? 0.5;
  }, faces);
}

async function openMarsh(page: Page): Promise<void> {
  await page.goto(P43_FIXTURE_URL);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await expect(page.getByTestId("section-title")).toHaveText("The tide-post");
}

/** Sets the armour worn on the Full sheet, then goes back to the passage. */
async function wear(page: Page, kind: "light" | "medium" | "heavy"): Promise<void> {
  const phone = (page.viewportSize()?.width ?? 1280) < 600;
  await page.getByTestId(phone ? "mobile-character" : "open-sheet").click();
  await page.getByTestId(`armour-${kind}`).click();
  await expect(page.getByTestId(`armour-${kind}`)).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId(phone ? "mobile-read" : "view-back").click();
  await expect(page.getByTestId("section-title")).toHaveText("The tide-post");
}

async function go(page: Page, choice: string, title: string): Promise<void> {
  await page.getByTestId(`choice-${choice}`).click();
  await expect(page.getByTestId("section-title")).toHaveText(title);
}

async function rollTest(page: Page, a: number, b: number): Promise<void> {
  if (await page.getByTestId("open-test").isVisible()) await page.getByTestId("open-test").click();
  await nextFaces(page, a, b);
  await page.getByTestId("roll-test").click();
  await expect(page.getByTestId("test-result")).not.toHaveText("Rolling…");
}

async function fight(page: Page, a: number, b: number): Promise<void> {
  await nextFaces(page, a, b);
  await page.getByTestId("roll-combat").click();
  await expect(page.getByTestId("dice-rolling")).toHaveCount(0);
}

async function noSidewaysScroll(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
}

const talent = (page: Page) => page.getByTestId("sheet-stat-talent");
const vitality = (page: Page) => page.getByTestId("sheet-stat-vitality");
const changed = (page: Page) => page.getByTestId("changed-here-line");

for (const viewport of [
  { name: "desktop", width: 1280, height: 900 },
  { name: "phone", width: 390, height: 844 },
]) {
  test.describe(`P43 ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("§401: the Wound is live; Ignore this Wound with armour gives Vitality back and spends the use; the turn commits it", async ({ page }) => {
      await openMarsh(page);
      await wear(page, "light");
      await go(page, "ladder", "The rotten ladder");
      await rollTest(page, 6, 6);
      const live = page.getByTestId("test-live");
      await expect(live.getByTestId("test-live-line").first()).toHaveText("The test failed. You take 1 Wound: Vitality 3 → 2.");
      const toggle = page.getByTestId("ignore-wound-1");
      await expect(toggle).toHaveText("Ignore this Wound with armour");
      await expect(toggle).toHaveAttribute("aria-pressed", "false");
      await expect(toggle).toHaveCSS("min-height", "44px");
      await expect(page.getByTestId("test-live-armour-1")).toHaveText("Your Light armour can ignore a Wound up to 1 time in an adventure. It has 1 use left.");
      await expect(page.getByTestId("test-live-armour-1").locator("strong")).toHaveText("Light");
      await expect(vitality(page)).toHaveText("2");
      await expect(page.getByTestId("sheet-armour")).toHaveText("Light · 1 of 1 protection left.");
      await noSidewaysScroll(page);
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-pressed", "true");
      await expect(toggle).toHaveCSS("background-color", "rgb(31, 27, 22)");
      await expect(page.getByTestId("test-live-armour-1")).toHaveText("This Wound is ignored. Your Light armour has 0 uses left.");
      await expect(live.getByTestId("test-live-line").first()).toHaveText("The test failed.");
      await expect(vitality(page)).toHaveText("3");
      await expect(page.getByTestId("sheet-armour")).toHaveText("Light · 0 of 1 protection left (needs repair).");
      // Reversible on the section; committed with the turn.
      await toggle.click();
      await expect(vitality(page)).toHaveText("2");
      await toggle.click();
      await page.getByTestId("destination-fail").click();
      await expect(page.getByTestId("section-title")).toHaveText("The flooded cellar");
      await expect(page.getByTestId("changed-here")).toHaveCount(0);
      await expect(vitality(page)).toHaveText("3");
      await expect(page.getByTestId("sheet-armour")).toHaveText("Light · 0 of 1 protection left (needs repair).");
      // Worn at 0: no toggle, and a line says why.
      await go(page, "up", "The tide-post");
      await go(page, "ladder", "The rotten ladder");
      await rollTest(page, 6, 6);
      await expect(page.getByTestId("ignore-wound-1")).toHaveCount(0);
      await expect(page.getByTestId("test-live")).toContainText("Your armour has no protection left, so it can't ignore this Wound.");
    });

    test("§403 Pay here: one row muted with its reason; a payment is saved, and Undo takes back the visit's payments", async ({ page }) => {
      await openMarsh(page);
      await go(page, "ladder", "The rotten ladder");
      await rollTest(page, 6, 6);
      await page.getByTestId("destination-fail").click();
      await go(page, "up", "The tide-post");
      await go(page, "inn", "The Heron's Rest");
      await expect(page.getByTestId("pay-stew")).toBeEnabled();
      await expect(page.getByTestId("pay-stew")).toHaveText("Restore");
      await expect(page.getByTestId("pay-bed")).toBeDisabled();
      await expect(page.getByTestId("offer-stew-gives")).toHaveText("Restores 1 Vitality · 5 gold");
      await expect(page.getByTestId("offer-bed-gives")).toHaveText("Restores 1 Talent · 5 gold");
      await expect(page.getByTestId("offer-bed-why")).toHaveText("Talent is already at its maximum, 9.");
      await expect(page.getByTestId("offer-bed-why").locator("strong")).toHaveText("Talent");
      await noSidewaysScroll(page);
      await page.getByTestId("pay-stew").click();
      await expect(page.getByTestId("offer-stew-paid")).toHaveText("Paid 5 gold: Vitality +1.");
      await expect(vitality(page)).toHaveText("3");
      await expect(page.getByTestId("sheet-gold")).toHaveText("5 gp");
      await expect(page.getByTestId("offer-stew-why")).toHaveText("Vitality is already at its maximum, 3.");
      await page.getByTestId("undo").click();
      await expect(page.getByTestId("sheet-gold")).toHaveText("10 gp");
      await expect(vitality(page)).toHaveText("2");
    });

    test("§404: a repair that can't be bought says the whole chain", async ({ page }) => {
      await openMarsh(page);
      await wear(page, "heavy");
      await go(page, "smithy", "The smith at the Salt Gate");
      await expect(page.getByTestId("pay-repair")).toHaveText("Repair");
      await expect(page.getByTestId("pay-repair")).toBeDisabled();
      await expect(page.getByTestId("offer-repair-gives")).toHaveText("Light or Medium armour goes back to full protection · 30 gold");
      await expect(page.getByTestId("offer-repair-why")).toHaveText("You have 10 gold and need 30, and your armour is Heavy; the smith only repairs Light or Medium.");
      await expect(page.getByTestId("offer-repair-why").locator("strong")).toHaveText(["10", "30", "Heavy", "Light", "Medium"]);
      await noSidewaysScroll(page);
    });

    test("§406 → §407: the lasting penalty starts on arrival, is In effect, and ends at the yard; coming back does not stack it", async ({ page }) => {
      await openMarsh(page);
      await go(page, "pump-house", "The pump-house");
      await expect(changed(page)).toHaveText("Changed here: Talent −1 until you leave by the yard door (§407).");
      await expect(talent(page)).toHaveText("8");
      await expect(page.getByTestId("sheet-lasting-talent")).toHaveText("Talent 8, and 9, −1 until you leave by the yard door.");
      await expect(page.getByTestId("in-effect-pump-house")).toContainText("Talent −1");
      await expect(page.getByTestId("in-effect-pump-house")).toContainText("Until you leave by the yard door (§407).");
      await go(page, "cistern", "The cistern");
      await expect(talent(page)).toHaveText("7");
      // The marsh-lamp has no end section: In effect has the buttons.
      const lamp = page.getByTestId("lasting-marsh-lamp");
      await expect(lamp).toHaveText("Put the marsh-lamp away");
      await expect(lamp).toHaveCSS("min-height", "44px");
      await lamp.click();
      await expect(talent(page)).toHaveText("8");
      await expect(lamp).toHaveText("Use the marsh-lamp again");
      await go(page, "pump", "The pump-house");
      await expect(talent(page)).toHaveText("8");
      await go(page, "yard", "The yard");
      await expect(changed(page)).toHaveText("Changed here: Ended: Talent back to 9.");
      await expect(talent(page)).toHaveText("9");
      await expect(page.getByTestId("in-effect-pump-house")).toHaveCount(0);
      await noSidewaysScroll(page);
    });

    test("§408: the Wound and its test are live on the fight card and the sheet, with no Changed here; the next round waits", async ({ page }) => {
      await openMarsh(page);
      await go(page, "rafters", "The rafters");
      await fight(page, 6, 6);
      await expect(page.getByTestId("combat-live")).toHaveText("You take 1 Wound: Vitality 3 → 2.");
      await expect(page.getByTestId("roll-combat")).toBeDisabled();
      await expect(page.getByTestId("combat-waits")).toHaveText("The next round waits for the test for this Wound.");
      await nextFaces(page, 6, 6);
      await page.getByTestId("roll-wound-test").click();
      await expect(page.getByTestId("wound-test-line")).toHaveText("You lose 1 Talent: Talent 9 → 8.");
      await expect(page.getByTestId("wound-test-formula")).toContainText("Talent 9");
      await expect(talent(page)).toHaveText("8");
      await expect(page.getByTestId("changed-here")).toHaveCount(0);
      await expect(page.getByTestId("roll-combat")).toBeEnabled();
      await noSidewaysScroll(page);
    });
  });
}

test.describe("P43 desktop only", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("§400: armour damaged on arrival", async ({ page }) => {
    await openMarsh(page);
    await wear(page, "light");
    await go(page, "sea-wall", "The storm on the wall");
    await expect(changed(page)).toHaveText("Changed here: Armour damaged: no protection until repaired.");
    await expect(page.getByTestId("sheet-armour")).toHaveText("Light · 0 of 1 protection left (needs repair).");
    // With no armour, nothing changes and the line says so.
    await page.getByTestId("undo").click();
    await page.getByTestId("open-sheet").click();
    await page.getByTestId("armour-none").click();
    await page.getByTestId("view-back").click();
    await go(page, "sea-wall", "The storm on the wall");
    await expect(page.getByTestId("sheet-armour")).toHaveText("None.");
  });

  test("§409: the first Wound ends the fight; the win choice is muted with its reason", async ({ page }) => {
    await openMarsh(page);
    await go(page, "stair-gate", "The stair gate");
    const woundEnds = page.getByTestId("combat-wound-ends");
    await expect(woundEnds).toHaveText("The first Wound ends this fight and takes you on to §411.");
    await expect(woundEnds.locator("strong")).toHaveText("§411");
    await fight(page, 6, 6);
    await expect(page.getByTestId("combat-live")).toHaveText("You take 1 Wound: Vitality 3 → 2.");
    await expect(woundEnds).toBeVisible();
    await expect(page.getByTestId("combat-outcome")).toHaveCount(0);
    await expect(page.getByTestId("roll-combat")).toHaveCount(0);
    await expect(page.getByTestId("choice-win")).toBeDisabled();
    await expect(page.getByTestId("choice-why-win")).toHaveText("You took a Wound, so this fight ended before you won.");
    await expect(page.getByTestId("choice-wounded")).toBeEnabled();
    await go(page, "wounded", "The foot of the steps");
  });

  test("§413: Test Swimming twice, the Medium armour penalty in the formula, and the Swim spell cast", async ({ page }) => {
    await openMarsh(page);
    await wear(page, "medium");
    await go(page, "channel", "The rising channel");
    await expect(page.getByTestId("series-formula")).toHaveText("2d6 ≤ Talent 9 + 2 Swimming − 2 (Medium armour) = 9");
    await nextFaces(page, 1, 1);
    await page.getByTestId("roll-series").click();
    await expect(page.getByTestId("series-result-1")).toHaveText("1 + 1 = 2. Pass.");
    await nextFaces(page, 6, 6);
    await page.getByTestId("roll-series").click();
    await expect(page.getByTestId("series-live")).toHaveText("You take 2 Wounds: Vitality 3 → 1. They ignore armour. Then take the turn below.");
    await expect(page.getByTestId("series-rule")).toContainText("These Wounds ignore armour.");
    await expect(vitality(page)).toHaveText("1");
    await expect(page.getByTestId("ignore-wound-1")).toHaveCount(0);
    await expect(page.getByTestId("changed-here")).toHaveCount(0);
    // Undo takes back the last roll.
    await page.getByTestId("undo").click();
    await expect(page.getByTestId("roll-series")).toHaveText("Roll test 2 of 2");
    await expect(vitality(page)).toHaveText("3");
    await nextFaces(page, 1, 1);
    await page.getByTestId("roll-series").click();
    await go(page, "out", "The tide-post");
    await go(page, "channel", "The rising channel");
    // P49: the stand-in box is now a real Swim cast; this hero holds no Swim spell, so both tests are left.
    await expect(page.getByTestId("spell-cast-btn-swim")).toBeDisabled();
    await expect(page.getByTestId("spell-cast-why-swim")).toHaveText("You don't have a Swim spell.");
    await expect(page.getByTestId("roll-series")).toHaveText("Roll test 1 of 2");
  });

  test("import review: §400-style armour damage with no CHECK; Add to library is enabled", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("import-input").setInputFiles(saltMarshP43Pdf);
    await expect(page.getByTestId("review")).toBeVisible();
    await expect(page.getByTestId("review-manual")).toHaveText("0 play manually");
    await expect(page.getByTestId("review-still")).toHaveText("0 to check");
    await expect(page.getByTestId("review-add")).toBeEnabled();
    await page.getByTestId("review-section-399").click();
    await expect(page.getByTestId("review-number")).toHaveValue("400");
    await expect(page.getByTestId("review-step-lead-0")).toHaveText("Armour");
    await expect(page.getByTestId("review-step-reason-0")).toHaveCount(0);
    await page.getByTestId("review-section-402").click();
    await expect(page.getByTestId("review-more-0")).toHaveText("Pay here: Restore 1 Vitality, 5 gold.");
  });
});
