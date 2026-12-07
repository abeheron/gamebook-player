import { expect, test, type Page } from "@playwright/test";
import { P37_FIXTURE_URL } from "./support/fixture";

/** The next d6 faces the app rolls, in order. Set just before the click that rolls. */
async function nextFaces(page: Page, ...faces: number[]): Promise<void> {
  await page.evaluate((list) => {
    const queue = list.map((face) => (face - 0.5) / 6);
    Math.random = () => queue.shift() ?? 0.5;
  }, faces);
}

async function openMarsh(page: Page): Promise<void> {
  await page.goto(P37_FIXTURE_URL);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await expect(page.getByTestId("section-title")).toHaveText("The causeway");
}

async function go(page: Page, choice: string, title: string): Promise<void> {
  await page.getByTestId(`choice-${choice}`).click();
  await expect(page.getByTestId("section-title")).toHaveText(title);
}

async function setSkipMode(page: Page, mode: "note" | "never"): Promise<void> {
  await page.getByTestId("side-test").click();
  await page.getByTestId(`skip-mode-${mode}`).click();
  await expect(page.getByTestId(`skip-mode-${mode}`)).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("side-read").click();
}

async function takeReedMark(page: Page): Promise<void> {
  await go(page, "reed-hut", "The reed-cutter's hut");
  await go(page, "take-mark", "The causeway");
  await expect(page.getByTestId("sheet-keyword-reed-mark")).toHaveText("Reed-mark");
}

async function tickBoardwalk(page: Page): Promise<void> {
  await go(page, "boardwalk", "The boardwalk");
  await expect(page.getByTestId("tickrow-boardwalk")).toContainText("Boardwalk");
  // P40: a single-use box shows its label alone, with no count.
  await expect(page.getByTestId("tickrow-boardwalk")).not.toContainText(":");
  await expect(page.getByTestId("jump-continue")).toHaveCount(0);
  await go(page, "mend-boards", "Loose boards");
  await go(page, "back", "The causeway");
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

test("Skipped sections sits with the dice settings, defaults to Never skip, and is kept on this device", async ({ page }) => {
  await openMarsh(page);
  await page.getByTestId("side-test").click();
  const row = page.getByTestId("skip-setting");
  await expect(row).toContainText("Skipped sections:");
  await expect(row.getByRole("group", { name: "Skipped sections" })).toBeVisible();
  await expect(page.getByTestId("skip-mode-note")).toHaveText("Skip with note");
  await expect(page.getByTestId("skip-mode-never")).toHaveText("Never skip");
  await expect(page.getByTestId("skip-mode-never")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("skip-mode-note").click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("gbp-prefs") ?? "{}").skip)).toBe("note");
  await page.reload();
  await page.getByTestId("side-test").click();
  await expect(page.getByTestId("skip-mode-note")).toHaveAttribute("aria-pressed", "true");
});

test("a fight win ticks its box before Fight over, and Undo turn takes the tick back with the win", async ({ page }) => {
  await openMarsh(page);
  await go(page, "mud-bank", "The mud bank");
  await expect(page.getByTestId("tickrow-eel-path")).toContainText("Eel-path");
  await expect(page.getByTestId("tickrow-eel-path")).not.toContainText(":");
  await nextFaces(page, 1, 2);
  await page.getByTestId("roll-combat").click();
  await expect(page.getByTestId("roll-combat")).toHaveText("Resolve round 2");
  await nextFaces(page, 2, 1);
  await page.getByTestId("roll-combat").click();
  // The existing win line, unchanged: a titled destination adds its title.
  await expect(page.getByTestId("combat-outcome")).toHaveText("You win the fight · turn to §90 · The reed path");
  await expect(page.getByTestId("fight-continue")).toContainText("Fight over → §90");
  await expect(page.getByTestId("tickrow-eel-path")).toContainText("Eel-path: 1");
  await expect(page.getByTestId("sheet-tick-eel-path")).toHaveText("Eel-path: 1");
  await page.getByTestId("side-keywords").click();
  await expect(page.getByTestId("log-row-eel-path")).toContainText("Eel-path");
  await expect(page.getByTestId("log-row-eel-path")).toContainText("Tick count 1");
  await page.getByTestId("side-read").click();
  await page.getByTestId("fight-continue").click();
  await expect(page.getByTestId("section-title")).toHaveText("The reed path");
  await expect(page.getByTestId("sheet-tick-eel-path")).toHaveText("Eel-path: 1");
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("section-title")).toHaveText("The mud bank");
  await expect(page.getByTestId("tickrow-eel-path")).not.toContainText(":");
  await expect(page.getByTestId("sheet-tick-eel-path")).toHaveCount(0);
});

test("a choice that needs a keyword stays visible and muted until the player has it", async ({ page }) => {
  await openMarsh(page);
  await go(page, "carved-post", "The carved post");
  const gated = page.getByTestId("choice-inner-path");
  await expect(gated).toBeDisabled();
  await expect(page.getByTestId("choice-why-inner-path")).toHaveText("You do not have the keyword Reed-mark.");
  await expect(page.getByTestId("choice-why-inner-path").locator("strong")).toHaveText("Reed-mark");
  await expect(page.getByTestId("choice-outer-channel")).toBeEnabled();
  await page.getByTestId("undo").click();
  await takeReedMark(page);
  await go(page, "carved-post", "The carved post");
  await expect(gated).toBeEnabled();
  await expect(page.getByTestId("choice-why-inner-path")).toHaveCount(0);
  await go(page, "inner-path", "The inner path");
});

test("an option removed once a keyword is set is hidden, not muted", async ({ page }) => {
  await openMarsh(page);
  await expect(page.getByTestId("choice-ferryman")).toBeEnabled();
  await takeReedMark(page);
  await expect(page.getByTestId("choice-ferryman")).toHaveCount(0);
});

test("Never skip: a keyword skip shows the section with Continue → §90 and every other option disabled", async ({ page }) => {
  await openMarsh(page);
  await takeReedMark(page);
  await go(page, "inner-crossing", "The inner crossing");
  const go90 = page.getByTestId("jump-continue");
  await expect(go90).toContainText("Continue");
  await expect(page.getByTestId("jump-continue-to")).toHaveText("§90");
  await expect(go90).toHaveCSS("background-color", "rgb(138, 47, 29)");
  await expect(page.getByTestId("choice-pick-along")).toBeDisabled();
  await expect(page.getByTestId("choice-why-pick-along")).toHaveText("You have the keyword Reed-mark, so you must go to §90.");
  await expect(page.getByTestId("choice-why-pick-along").locator("strong")).toHaveText("Reed-mark");
  await go90.click();
  await expect(page.getByTestId("section-title")).toHaveText("The reed path");
  await expect(page.getByTestId("skip-note")).toHaveCount(0);
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("section-title")).toHaveText("The inner crossing");
  await expect(page.getByTestId("jump-continue")).toBeVisible();
});

test("Never skip: on Test & fight the muted test and fight cards give the must-go reason", async ({ page }) => {
  await openMarsh(page);
  await takeReedMark(page);
  await go(page, "heron-pool", "The heron pool");
  await expect(page.getByTestId("jump-continue-to")).toHaveText("§90");
  await expect(page.getByTestId("choice-why-held-test")).toHaveText("You have the keyword Reed-mark, so you must go to §90.");
  await page.getByTestId("side-test").click();
  const reason = "You have the keyword Reed-mark, so you must go to §90.";
  await expect(page.getByTestId("test-held-why")).toHaveText(reason);
  await expect(page.getByTestId("test-held-why").locator("strong")).toHaveText("Reed-mark");
  await expect(page.getByTestId("fight-held-why")).toHaveText(reason);
  await expect(page.getByTestId("fight-held-why").locator("strong")).toHaveText("Reed-mark");
  await expect(page.getByTestId("combat-waiting")).toHaveCount(0);
  await expect(page.getByTestId("roll-test")).toBeDisabled();
  // P40: the fight on a jump is muted with no Roll control.
  await expect(page.getByTestId("roll-combat")).toHaveCount(0);
  await expect(page.getByTestId("jump-continue")).toHaveCount(0);
  await page.getByTestId("side-read").click();
  await page.getByTestId("jump-continue").click();
  await expect(page.getByTestId("section-title")).toHaveText("The reed path");
});

test("without the keyword the heron pool's test and fight cards carry no must-go reason", async ({ page }) => {
  await openMarsh(page);
  await go(page, "heron-pool", "The heron pool");
  await expect(page.getByTestId("jump-continue")).toHaveCount(0);
  await page.getByTestId("side-test").click();
  await expect(page.getByTestId("test-held-why")).toHaveCount(0);
  await expect(page.getByTestId("fight-held-why")).toHaveCount(0);
  await expect(page.getByTestId("roll-test")).toBeEnabled();
});

test("Never skip: a ticked box holds the player with the box named in the reason", async ({ page }) => {
  await openMarsh(page);
  await tickBoardwalk(page);
  await go(page, "boardwalk", "The boardwalk");
  await expect(page.getByTestId("tickrow-boardwalk")).toContainText("Boardwalk");
  // P40: a single-use box shows its label alone, with no count.
  await expect(page.getByTestId("tickrow-boardwalk")).not.toContainText(":");
  await expect(page.getByTestId("jump-continue-to")).toHaveText("§90");
  await expect(page.getByTestId("choice-why-mend-boards")).toHaveText("The Boardwalk box is ticked, so you must go to §90.");
  await expect(page.getByTestId("choice-why-mend-boards").locator("strong")).toHaveText("Boardwalk");
  await page.getByTestId("jump-continue").click();
  await expect(page.getByTestId("section-title")).toHaveText("The reed path");
});

test("Skip with note: the jump is taken with a line under the landing title, and Undo turn rewinds it", async ({ page }) => {
  await openMarsh(page);
  await setSkipMode(page, "note");
  await takeReedMark(page);
  await page.getByTestId("choice-inner-crossing").click();
  await expect(page.getByTestId("section-title")).toHaveText("The reed path");
  await expect(page.getByTestId("skip-note")).toHaveText("Skipped §30: you have the keyword Reed-mark.");
  await expect(page.getByTestId("skip-note").locator("strong")).toHaveText("Reed-mark");
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("section-title")).toHaveText("The causeway");

  await tickBoardwalk(page);
  await page.getByTestId("choice-boardwalk").click();
  await expect(page.getByTestId("section-title")).toHaveText("The reed path");
  await expect(page.getByTestId("skip-note")).toHaveText("Skipped §18: the Boardwalk box is ticked.");
  await go(page, "path-on", "The far bank");
  await expect(page.getByTestId("skip-note")).toHaveCount(0);
});

test("a test Wound that takes Vitality to 0 shows the game-over card, and Undo turn rewinds it", async ({ page }) => {
  await openMarsh(page);
  await go(page, "mire", "The sucking mire");
  await page.getByTestId("open-test").click();
  await nextFaces(page, 6, 6);
  await page.getByTestId("roll-test").click();
  await expect(page.getByTestId("test-result")).toHaveClass(/bad/);
  await page.getByTestId("destination-fail").click();
  const card = page.getByTestId("game-over");
  await expect(card).toBeVisible();
  await expect(card.getByRole("heading", { name: "Game over" })).toBeVisible();
  await expect(page.getByTestId("game-over-happened")).toHaveText("You fell at §40.");
  await expect(page.getByTestId("game-over-why")).toHaveText("A Wound took your Vitality to 0, so the adventure ends.");
  await expect(card.getByRole("button")).toHaveCount(2);
  await expect(page.getByTestId("test-panel")).toHaveCount(0);
  await expect(page.getByTestId("section-title")).toHaveCount(0);
  await expect(page.getByTestId("sheet-stat-vitality")).toHaveText("0");
  await expect(page.getByTestId("undo")).toBeEnabled();
  await page.getByTestId("side-test").click();
  await expect(page.getByTestId("game-over")).toBeVisible();
  await expect(page.getByTestId("roll-test")).toHaveCount(0);
  await page.getByTestId("side-read").click();
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("game-over")).toHaveCount(0);
  await expect(page.getByTestId("section-title")).toHaveText("The sucking mire");
  // P43: the result's Wound is live while it is held, so Undo turn first returns to the held roll at 0;
  // Undo again takes back the roll.
  await expect(page.getByTestId("sheet-stat-vitality")).toHaveText("0");
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("sheet-stat-vitality")).toHaveText("3");
});
