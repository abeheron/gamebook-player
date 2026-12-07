import { expect, test, type Locator, type Page } from "@playwright/test";
import { P42_FIXTURE_URL } from "./support/fixture";
import { saltMarshP42Pdf } from "./support/sample-import";

/** The next d6 faces the app rolls, in order. Set just before the click that rolls. */
async function nextFaces(page: Page, ...faces: number[]): Promise<void> {
  await page.evaluate((list) => {
    const queue = list.map((face) => (face - 0.5) / 6);
    Math.random = () => queue.shift() ?? 0.5;
  }, faces);
}

async function openMarsh(page: Page): Promise<void> {
  await page.goto(P42_FIXTURE_URL);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await expect(page.getByTestId("section-title")).toHaveText("The causeway post");
}

async function go(page: Page, choice: string, title: string): Promise<void> {
  await page.getByTestId(`choice-${choice}`).click();
  await expect(page.getByTestId("section-title")).toHaveText(title);
}

async function roll(page: Page, a: number, b: number): Promise<void> {
  await nextFaces(page, a, b);
  await page.getByTestId("roll-test").click();
  await expect(page.getByTestId("test-result")).not.toHaveText("Rolling…");
}

/** One fight round with fixed faces. */
async function fight(page: Page, a: number, b: number): Promise<void> {
  await nextFaces(page, a, b);
  await page.getByTestId("roll-combat").click();
  await expect(page.getByTestId("dice-rolling")).toHaveCount(0);
}

async function noSidewaysScroll(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
}

/** Every bold name sits on one line. */
async function namesOnOneLine(line: Locator): Promise<void> {
  for (const name of await line.locator("strong").all()) {
    await expect(name).toHaveCSS("white-space", "nowrap");
    expect(await name.evaluate((node) => node.getClientRects().length)).toBe(1);
  }
}

/** Plain text: no button, link or role inside. */
async function notAControl(line: Locator): Promise<void> {
  await expect(line.locator("button, a, input, [role]")).toHaveCount(0);
  expect(await line.evaluate((node) => node.tagName)).toBe("P");
}

const changed = (page: Page) => page.getByTestId("changed-here-line");
const talent = (page: Page) => page.getByTestId("sheet-stat-talent");
const vitality = (page: Page) => page.getByTestId("sheet-stat-vitality");

for (const viewport of [
  { name: "desktop", width: 1280, height: 900 },
  { name: "phone", width: 390, height: 844 },
]) {
  test.describe(`P42 ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("§380: the floor cuts the loss short, names stay whole, and coming back takes it again", async ({ page }) => {
      await openMarsh(page);
      await go(page, "fever-pools", "The fever-pools");
      await expect(changed(page)).toHaveText("Changed here: Talent −6.");
      await go(page, "to-hedge", "The thorn hedge");
      await expect(changed(page)).toHaveText("Changed here: Talent −1 (the text asked for 2, Talent stops at 2), Vitality −1.");
      await expect(changed(page).locator("strong")).toHaveText(["Talent −1", "Vitality −1"]);
      await namesOnOneLine(changed(page));
      await notAControl(changed(page));
      await expect(talent(page)).toHaveText("2");
      await expect(vitality(page)).toHaveText("2");
      // The passage keeps its rule sentence.
      await expect(page.getByTestId("section-body")).toContainText("Lose two Talent and one Vitality.");
      await noSidewaysScroll(page);
      await go(page, "lane", "The lane");
      await go(page, "back", "The causeway post");
      await go(page, "thorn-hedge", "The thorn hedge");
      await expect(changed(page)).toHaveText("Changed here: Talent stays at 2, the lowest it can go, Vitality −1.");
      // Undo takes back the whole arrival.
      await page.getByTestId("undo").click();
      await expect(page.getByTestId("section-title")).toHaveText("The causeway post");
      await expect(vitality(page)).toHaveText("2");
    });

    test("§382 → §383: the stakes line, Talent −1 live on the card, and nothing repeated on the far bank", async ({ page }) => {
      await openMarsh(page);
      await go(page, "causeway", "The slick causeway");
      await page.getByTestId("open-test").click();
      await expect(page.getByTestId("test-hint")).toHaveText("Pass: nothing changes. Fail: you lose 1 Talent. Then take the turn below.");
      await roll(page, 4, 6);
      await expect(page.getByTestId("test-live")).toHaveText("The test failed. You lose 1 Talent: Talent 9 → 8. Then take the turn below.");
      await expect(talent(page)).toHaveText("8");
      await expect(page.getByTestId("destination-pass")).toBeDisabled();
      await expect(page.getByTestId("destination-fail")).toContainText("Fail → §383");
      await noSidewaysScroll(page);
      await page.getByTestId("destination-fail").click();
      await expect(page.getByTestId("section-title")).toHaveText("The far bank");
      // P43: the loss was reported live on the causeway, so the far bank does not repeat it.
      await expect(page.getByTestId("changed-here")).toHaveCount(0);
      await expect(talent(page)).toHaveText("8");
      // Undo takes back the turn; the failed result is held again, live, with its Talent.
      await page.getByTestId("undo").click();
      await expect(page.getByTestId("section-title")).toHaveText("The slick causeway");
      await expect(talent(page)).toHaveText("8");
      await page.getByTestId("open-test").click();
      await expect(page.getByTestId("test-live")).toHaveText("The test failed. You lose 1 Talent: Talent 9 → 8. Then take the turn below.");
    });

    test("§382 at the floor: Talent stays at 2, on the card; the far bank does not repeat it", async ({ page }) => {
      await openMarsh(page);
      await go(page, "fever-pools", "The fever-pools");
      await go(page, "to-hedge", "The thorn hedge");
      await go(page, "hedge-east", "East of the hedge");
      await go(page, "back", "The causeway post");
      await go(page, "causeway", "The slick causeway");
      await page.getByTestId("open-test").click();
      await roll(page, 6, 6);
      await expect(page.getByTestId("test-live")).toHaveText("The test failed. Talent stays at 2, the lowest it can go. Then take the turn below.");
      await page.getByTestId("destination-fail").click();
      await expect(page.getByTestId("changed-here")).toHaveCount(0);
    });

    test("§385: the stakes line, the first Wound fires once, Fortune and Undo take it back", async ({ page }) => {
      await openMarsh(page);
      await go(page, "viper-root", "The viper's root");
      const line = page.getByTestId("combat-first-wound");
      await expect(line).toHaveText("The first Wound in this fight also takes 1 Talent.");
      await notAControl(line);
      await expect(page.getByTestId("changed-here")).toHaveCount(0);
      await fight(page, 6, 6);
      await expect(line).toHaveText("Poisoned by the first Wound: Talent −1.");
      await expect(line.locator("strong")).toHaveText(["Talent −1"]);
      // P43: the fight card has the live line; no Changed here on a fight section.
      await expect(page.getByTestId("changed-here")).toHaveCount(0);
      await expect(page.getByTestId("combat-live")).toHaveText("You take 1 Wound: Vitality 3 → 2.");
      await namesOnOneLine(page.getByTestId("combat-live-line"));
      await expect(talent(page)).toHaveText("8");
      await expect(vitality(page)).toHaveText("2");
      await expect(page.getByTestId("combat-formula")).toHaveText("2d6 ≤ Talent 8");
      await noSidewaysScroll(page);
      // Fortune turns the Wound into a hold: the poison goes with it.
      await page.getByTestId("die-1").click();
      await nextFaces(page, 1);
      await page.getByTestId("fortune-reroll").click();
      await expect(page.getByTestId("dice-rolling")).toHaveCount(0);
      await expect(line).toHaveText("The first Wound in this fight also takes 1 Talent.");
      await expect(page.getByTestId("changed-here")).toHaveCount(0);
      await expect(talent(page)).toHaveText("9");
      await expect(vitality(page)).toHaveText("3");
      // Undo takes back the re-roll, so the poisoned round is back; Undo again takes the round.
      await page.getByTestId("undo").click();
      await expect(line).toHaveText("Poisoned by the first Wound: Talent −1.");
      await page.getByTestId("undo").click();
      await expect(line).toHaveText("The first Wound in this fight also takes 1 Talent.");
      await expect(page.getByTestId("changed-here")).toHaveCount(0);
      await expect(talent(page)).toHaveText("9");
      await expect(vitality(page)).toHaveText("3");
    });

    test("§385: a second Wound takes nothing more; the win reports nothing new on §386; coming back fires again", async ({ page }) => {
      await openMarsh(page);
      await go(page, "viper-root", "The viper's root");
      await fight(page, 6, 6);
      await fight(page, 6, 6);
      await page.getByTestId("fight-continue").click();
      await expect(page.getByTestId("section-title")).toHaveText("Past the root");
      await expect(talent(page)).toHaveText("8");
      await expect(vitality(page)).toHaveText("1");
      await expect(page.getByTestId("changed-here")).toHaveCount(0);
      await go(page, "back", "The causeway post");
      await go(page, "viper-root", "The viper's root");
      await expect(page.getByTestId("combat-first-wound")).toHaveText("The first Wound in this fight also takes 1 Talent.");
    });

    test("§385: a killing Wound takes no Talent", async ({ page }) => {
      await openMarsh(page);
      await go(page, "bramble-slope", "The bramble slope");
      await go(page, "ladder", "The reed loft");
      await go(page, "landing", "The loft landing");
      await go(page, "back", "The causeway post");
      await go(page, "thorn-hedge", "The thorn hedge");
      await go(page, "lane", "The lane");
      await go(page, "back", "The causeway post");
      await go(page, "thorn-hedge", "The thorn hedge");
      await go(page, "lane", "The lane");
      await go(page, "back", "The causeway post");
      await go(page, "viper-root", "The viper's root");
      await expect(vitality(page)).toHaveText("1");
      await expect(talent(page)).toHaveText("5");
      await fight(page, 6, 6);
      await expect(page.getByTestId("game-over")).toBeVisible();
      await expect(talent(page)).toHaveText("5");
    });

    test("§387: Not applied yet is a plain muted line with Adjust your sheet; one Undo takes the edit back", async ({ page }) => {
      await openMarsh(page);
      await go(page, "low-cellar", "The low cellar");
      const line = page.getByTestId("not-applied");
      await expect(line).toHaveText(
        "Not applied yet: the text takes 1 Talent until something in the passage ends it. Take it now with Adjust your sheet, and put it back when it ends.",
      );
      await notAControl(line);
      await expect(page.getByTestId("adjust")).toBeVisible();
      await expect(page.getByTestId("manual-note")).toHaveCount(0);
      await expect(page.getByTestId("manual-tag")).toHaveCount(0);
      await expect(page.getByTestId("changed-here")).toHaveCount(0);
      await expect(talent(page)).toHaveText("9");
      await page.getByTestId("adjust-talent-lower").click();
      await expect(talent(page)).toHaveText("8");
      await expect(page.getByTestId("adjust-changed")).toHaveText("Changed here: Talent −1.");
      await expect(page.getByTestId("choice-stair")).toBeEnabled();
      await noSidewaysScroll(page);
      if (viewport.name === "phone") {
        for (const id of ["adjust-talent-lower", "adjust-talent-raise", "choice-stair"]) {
          const box = await page.getByTestId(id).boundingBox();
          expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
        }
      }
      await page.getByTestId("undo").click();
      await expect(talent(page)).toHaveText("9");
      await expect(page.getByTestId("section-title")).toHaveText("The low cellar");
    });

    test("§390: Talent stays at 9, its maximum, Vitality +1", async ({ page }) => {
      await openMarsh(page);
      await go(page, "bramble-slope", "The bramble slope");
      await expect(changed(page)).toHaveText("Changed here: Vitality −1.");
      await go(page, "ladder", "The reed loft");
      await expect(changed(page)).toHaveText("Changed here: Talent stays at 9, its maximum, Vitality +1.");
      await expect(changed(page).locator("strong")).toHaveText(["Talent stays at 9", "Vitality +1"]);
      await namesOnOneLine(changed(page));
      await expect(vitality(page)).toHaveText("3");
      await noSidewaysScroll(page);
    });

    test("§395: a restore the maximum stops says what the text gave, or that the stat stays at its maximum", async ({ page }) => {
      await openMarsh(page);
      await go(page, "herb-garden", "The herb garden");
      await expect(changed(page)).toHaveText("Changed here: Talent stays at 9, its maximum, Vitality stays at 3, its maximum.");
      await expect(changed(page).locator("strong")).toHaveText(["Talent stays at 9", "Vitality stays at 3"]);
      await go(page, "back", "The causeway post");
      await go(page, "causeway", "The slick causeway");
      await page.getByTestId("open-test").click();
      await roll(page, 4, 6);
      await page.getByTestId("destination-fail").click();
      await expect(page.getByTestId("section-title")).toHaveText("The far bank");
      await go(page, "keep-to-bank", "The causeway post");
      await go(page, "herb-garden", "The herb garden");
      await expect(changed(page)).toHaveText("Changed here: Talent +1 (the text gave 2, Talent stops at 9), Vitality stays at 3, its maximum.");
      await go(page, "back", "The causeway post");
      await go(page, "thorn-hedge", "The thorn hedge");
      await go(page, "hedge-east", "East of the hedge");
      await go(page, "back", "The causeway post");
      await go(page, "herb-garden", "The herb garden");
      await expect(changed(page)).toHaveText("Changed here: Talent +2, Vitality +1 (the text gave 2, Vitality stops at 3).");
      await expect(changed(page).locator("strong")).toHaveText(["Talent +2", "Vitality +1"]);
      await namesOnOneLine(changed(page));
      await expect(talent(page)).toHaveText("9");
      await expect(vitality(page)).toHaveText("3");
      await noSidewaysScroll(page);
    });

    test("§396: when the enter jump holds, the poison fight is muted with its reason and no stakes line", async ({ page }) => {
      await openMarsh(page);
      await go(page, "eel-weir", "The eel weir");
      await expect(page.getByTestId("combat-first-wound")).toHaveText("The first Wound in this fight also takes 1 Talent.");
      await expect(page.getByTestId("fight-held-why")).toHaveCount(0);
      await fight(page, 1, 1);
      await page.getByTestId("fight-continue").click();
      await expect(page.getByTestId("section-title")).toHaveText("The quiet weir");
      await go(page, "back", "The causeway post");
      await go(page, "eel-weir", "The eel weir");
      await expect(page.getByTestId("combat")).toBeVisible();
      await expect(page.getByTestId("fight-held-why")).toHaveText("The Eel weir box is ticked, so you must go to §398.");
      await expect(page.getByTestId("combat-first-wound")).toHaveCount(0);
      await expect(page.getByTestId("roll-combat")).toHaveCount(0);
      await noSidewaysScroll(page);
    });
  });
}

test.describe("P42 import review", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("arrival steps are editable with no flag; result steps, the poison line and Not applied yet are read-only; no CHECK, no Manual", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("import-input").setInputFiles(saltMarshP42Pdf);
    await expect(page.getByTestId("review")).toBeVisible();
    await expect(page.getByTestId("review-manual")).toHaveText("0 play manually");
    await expect(page.getByTestId("review-still")).toHaveText("0 to check");
    await expect(page.getByTestId("review-add")).toBeEnabled();
    const open = async (number: string) => {
      await page.getByTestId(`review-section-${Number(number) - 1}`).click();
      await expect(page.getByTestId("review-number")).toHaveValue(number);
    };
    await open("380");
    await expect(page.getByTestId("review-steps-lead")).toHaveText("On arrival");
    await expect(page.getByTestId("review-step-lead-0")).toHaveText("Change Talent");
    await expect(page.getByTestId("review-step-amount-0")).toHaveValue("− 2");
    await expect(page.getByTestId("review-step-lead-1")).toHaveText("Change Vitality");
    await expect(page.getByTestId("review-step-amount-1")).toHaveValue("− 1");
    for (const index of [0, 1]) await expect(page.getByTestId(`review-step-reason-${index}`)).toHaveCount(0);
    await open("382");
    await expect(page.getByTestId("review-fail-lead")).toHaveText("If you fail");
    await expect(page.getByTestId("review-fail-steps")).toHaveText("1Change Talent − 1");
    await expect(page.getByTestId("review-fail")).toHaveValue("383");
    await expect(page.getByTestId("review-pass-lead")).toHaveCount(0);
    await open("385");
    await expect(page.getByTestId("review-first-wound")).toHaveText("The first Wound in this fight also takes 1 Talent.");
    await notAControl(page.getByTestId("review-first-wound"));
    await open("387");
    // P43: "until you leave by the stair" ends at the stair's choice, so it is wired, read-only, not Not applied yet.
    await expect(page.getByTestId("review-not-applied")).toHaveCount(0);
    await expect(page.getByTestId("review-more-0")).toHaveText("On arrival: Change Talent − 1 until you leave by the stair (§388).");
    await notAControl(page.getByTestId("review-more-0"));
    await expect(page.getByTestId("review-section-386")).not.toContainText("CHECK");
    await expect(page.getByTestId("review-section-386")).not.toContainText("Manual");
    await open("390");
    await expect(page.getByTestId("review-step-lead-0")).toHaveText("Change Talent");
    await expect(page.getByTestId("review-step-amount-0")).toHaveValue("+ 1");
    await expect(page.getByTestId("review-step-amount-1")).toHaveValue("+ 1");
  });
});
