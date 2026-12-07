import { expect, test, type Locator, type Page } from "@playwright/test";
import { P41_FIXTURE_URL } from "./support/fixture";
import { saltMarshP41Pdf } from "./support/sample-import";

/** The next d6 faces the app rolls, in order. Set just before the click that rolls. */
async function nextFaces(page: Page, ...faces: number[]): Promise<void> {
  await page.evaluate((list) => {
    const queue = list.map((face) => (face - 0.5) / 6);
    Math.random = () => queue.shift() ?? 0.5;
  }, faces);
}

async function openMarsh(page: Page): Promise<void> {
  await page.goto(P41_FIXTURE_URL);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await expect(page.getByTestId("section-title")).toHaveText("The reed-cutters' landing");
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

const changed = (page: Page) => page.getByTestId("changed-here-line");

test.describe("P41 desktop", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("§360: paid on arrival, Changed here Gold +12 is plain text, and the haggle is ready", async ({ page }) => {
    await openMarsh(page);
    await expect(page.getByTestId("changed-here")).toHaveCount(0);
    await go(page, "reed-cutter", "The reed-cutter's pay");
    await expect(changed(page)).toHaveText("Changed here: Gold +12.");
    await expect(changed(page).locator("strong")).toHaveText(["Gold +12"]);
    await namesOnOneLine(changed(page));
    // Not a control: no button, link or role inside the line.
    await expect(page.getByTestId("changed-here").locator("button, a, [role]")).toHaveCount(0);
    await expect(page.getByTestId("sheet-gold")).toHaveText("22 gp");
    await expect(page.getByTestId("test-hint")).toHaveText("Pass: you gain 3 gold. Fail: nothing changes. Then choose below.");
    await expect(page.getByTestId("roll-test")).toBeEnabled();
    // The routing sentence stays in the passage.
    await expect(page.getByTestId("section-body")).toContainText("(add these to your Coin Pouch)");
    // The way on is open before the roll: the haggle is offered, not required.
    await expect(page.getByTestId("choice-take-pay")).toBeEnabled();
  });

  test("§360 after a pass: the gold is live on the card (P43), Changed here keeps the arrival; Undo takes back the roll, then the arrival", async ({ page }) => {
    await openMarsh(page);
    await go(page, "reed-cutter", "The reed-cutter's pay");
    await roll(page, 2, 3);
    await expect(changed(page)).toHaveText("Changed here: Gold +12.");
    await expect(page.getByTestId("sheet-gold")).toHaveText("25 gp");
    await expect(page.getByTestId("test-live")).toHaveText("The test passed. You gain 3 gold: Gold 22 → 25. Then choose below.");
    await expect(page.getByTestId("test-hint")).toHaveCount(0);
    await page.getByTestId("undo").click();
    await expect(changed(page)).toHaveText("Changed here: Gold +12.");
    await expect(page.getByTestId("sheet-gold")).toHaveText("22 gp");
    await page.getByTestId("undo").click();
    await expect(page.getByTestId("section-title")).toHaveText("The reed-cutters' landing");
    await expect(page.getByTestId("sheet-gold")).toHaveText("10 gp");
    await expect(page.getByTestId("changed-here")).toHaveCount(0);
  });

  test("§360: a failed haggle says nothing changes; a Fortune re-roll that passes swaps in the gold", async ({ page }) => {
    await openMarsh(page);
    await go(page, "reed-cutter", "The reed-cutter's pay");
    await roll(page, 6, 6);
    await expect(page.getByTestId("test-hint")).toHaveText("The test failed. Nothing changes. Then choose below.");
    await expect(changed(page)).toHaveText("Changed here: Gold +12.");
    await nextFaces(page, 1);
    await page.getByTestId("die-1").click();
    await page.getByTestId("fortune-reroll").click();
    await expect(page.getByTestId("test-live")).toHaveText("The test passed. You gain 3 gold: Gold 22 → 25. Then choose below.");
    await expect(changed(page)).toHaveText("Changed here: Gold +12.");
    await expect(page.getByTestId("sheet-gold")).toHaveText("25 gp");
  });

  test("coming back to §360 pays again, and leaving clears the line", async ({ page }) => {
    await openMarsh(page);
    await go(page, "reed-cutter", "The reed-cutter's pay");
    await go(page, "take-pay", "The cutting-grounds path");
    await expect(page.getByTestId("changed-here")).toHaveCount(0);
    await go(page, "back", "The reed-cutters' landing");
    await go(page, "reed-cutter", "The reed-cutter's pay");
    await expect(changed(page)).toHaveText("Changed here: Gold +12.");
    await expect(page.getByTestId("sheet-gold")).toHaveText("34 gp");
  });

  test("§362: with 12 gold the hire is muted with the reason; with enough it pays as the turn is made", async ({ page }) => {
    await openMarsh(page);
    await go(page, "gut-fish", "The smokers' bench");
    await expect(changed(page)).toHaveText("Changed here: Gold +2.");
    await go(page, "back", "The reed-cutters' landing");
    await go(page, "punt-yard", "The punt-maker's yard");
    await expect(page.getByTestId("changed-here")).toHaveCount(0);
    await expect(page.getByTestId("choice-hire")).toBeVisible();
    await expect(page.getByTestId("choice-hire")).toBeDisabled();
    await expect(page.getByTestId("choice-why-hire")).toHaveText("You have 12 gold and need 20.");
    await expect(page.getByTestId("choice-why-hire").locator("strong")).toHaveText(["12", "20"]);
    await namesOnOneLine(page.getByTestId("choice-why-hire"));
    await expect(page.getByTestId("choice-leave")).toBeEnabled();
    // With the reed-cutter's pay the hire opens, and the price leaves the pouch as the turn is made.
    await go(page, "leave", "The yard gate");
    await go(page, "back", "The reed-cutters' landing");
    await go(page, "reed-cutter", "The reed-cutter's pay");
    await go(page, "take-pay", "The cutting-grounds path");
    await go(page, "back", "The reed-cutters' landing");
    await go(page, "punt-yard", "The punt-maker's yard");
    await expect(page.getByTestId("choice-hire")).toBeEnabled();
    await expect(page.getByTestId("choice-why-hire")).toHaveCount(0);
    await go(page, "hire", "The punt");
    await expect(page.getByTestId("sheet-gold")).toHaveText("4 gp");
    await page.getByTestId("undo").click();
    await expect(page.getByTestId("sheet-gold")).toHaveText("24 gp");
  });

  test("§366: a failed Occult test drains one Talent; at Talent 2 it stays at 2", async ({ page }) => {
    await openMarsh(page);
    await go(page, "smokehouse", "The old smokehouse");
    await expect(page.getByTestId("test-hint")).toHaveText("Pass: nothing changes. Fail: you lose 1 Talent. Then choose below.");
    await roll(page, 6, 6);
    // P43: a stay-here result is live on the card and the sheet, not on Changed here.
    await expect(page.getByTestId("changed-here")).toHaveCount(0);
    await expect(page.getByTestId("test-live")).toHaveText("The test failed. You lose 1 Talent: Talent 9 → 8. Then choose below.");
    await expect(page.getByTestId("sheet-stat-talent")).toHaveText("8");
    await page.getByTestId("undo").click();
    await page.getByTestId("undo").click();
    await go(page, "smokehouse-fever", "The old smokehouse");
    await expect(page.getByTestId("sheet-stat-talent")).toHaveText("2");
    // P43: a choice's own steps are not repeated as Changed here on the next section.
    await expect(page.getByTestId("changed-here")).toHaveCount(0);
    await roll(page, 6, 6);
    await expect(page.getByTestId("changed-here")).toHaveCount(0);
    await expect(page.getByTestId("test-live")).toHaveText("The test failed. Talent stays at 2, the lowest it can go. Then choose below.");
    await expect(page.getByTestId("sheet-stat-talent")).toHaveText("2");
    // Talent never ends the adventure.
    await expect(page.getByTestId("choice-racks")).toBeEnabled();
  });

  test("§370: Gold +35 and the Storm-cutlass, with the Advantage note; the haggle adds 5, live on the card", async ({ page }) => {
    await openMarsh(page);
    await go(page, "storm-boat", "The storm-captain's share");
    await expect(changed(page)).toHaveText("Changed here: Gold +35, Storm-cutlass added.");
    await expect(changed(page).locator("strong")).toHaveText(["Gold +35", "Storm-cutlass"]);
    await expect(page.getByTestId("changed-here-note")).toHaveText("Its Advantage in a fight isn't applied yet.");
    await expect(page.getByTestId("sheet-item-storm-cutlass")).toHaveText("Storm-cutlass");
    await expect(page.getByTestId("sheet-gold")).toHaveText("45 gp");
    await expect(page.getByTestId("test-hint")).toHaveText("Pass: you gain 5 gold. Fail: nothing changes. Then choose below.");
    await roll(page, 1, 2);
    await expect(page.getByTestId("test-live")).toHaveText("The test passed. You gain 5 gold: Gold 45 → 50. Then choose below.");
    await expect(changed(page)).toHaveText("Changed here: Gold +35, Storm-cutlass added.");
    // A reload keeps the line: it is rebuilt from the save.
    await expect(page.getByTestId("autosave")).toHaveAttribute("data-phase", "saved");
    await page.reload();
    await expect(changed(page)).toHaveText("Changed here: Gold +35, Storm-cutlass added.");
    await expect(page.getByTestId("sheet-gold")).toHaveText("50 gp");
    await expect(page.getByTestId("changed-here-note")).toHaveText("Its Advantage in a fight isn't applied yet.");
  });

  test("§358: a charge bigger than the pouch takes what is held and says so", async ({ page }) => {
    await openMarsh(page);
    await go(page, "gut-fish", "The smokers' bench");
    await go(page, "back", "The reed-cutters' landing");
    await go(page, "toll-bridge", "The toll-bridge");
    await expect(changed(page)).toHaveText("Changed here: Gold −12 (the text asked for 20, you had 12).");
    await expect(changed(page).locator("strong")).toHaveText(["Gold −12"]);
    await expect(page.getByTestId("sheet-gold")).toHaveText("0 gp");
    // Gold never ends the adventure.
    await expect(page.getByTestId("choice-back")).toBeEnabled();
  });

  test("§365 Never skip: a held visit pays nothing; without the keyword the fare is paid", async ({ page }) => {
    await openMarsh(page);
    await go(page, "ferry-stage", "The ferry-stage");
    await expect(changed(page)).toHaveText("Changed here: Gold −3.");
    await expect(page.getByTestId("sheet-gold")).toHaveText("7 gp");
    await go(page, "back", "The reed-cutters' landing");
    await go(page, "reed-cutter", "The reed-cutter's pay");
    await go(page, "take-pay", "The cutting-grounds path");
    await go(page, "back", "The reed-cutters' landing");
    await go(page, "ferry-stage", "The ferry-stage");
    await expect(page.getByTestId("jump-continue-to")).toHaveText("§361");
    await expect(page.getByTestId("changed-here")).toHaveCount(0);
    await expect(page.getByTestId("sheet-gold")).toHaveText("19 gp");
  });

  test("import review §372: CHECK only on the armour step; gold steps unflagged; Add to library waits until marked checked", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("import-input").setInputFiles(saltMarshP41Pdf);
    await expect(page.getByTestId("review")).toBeVisible();
    await expect(page.getByTestId("review-manual")).toHaveText("0 play manually");
    await expect(page.getByTestId("review-still")).toHaveText("1 to check");
    await expect(page.getByTestId("review-flagged").locator(".section-row")).toHaveCount(1);
    await expect(page.getByTestId("review-unavailable")).toHaveText(
      "1 section needs a check because the app can't apply armour damage yet. Correct it, or mark it as checked to keep the wiring.",
    );
    await expect(page.getByTestId("review-add")).toBeDisabled();
    await page.getByTestId("review-flagged").locator(".section-row").first().click();
    await expect(page.getByTestId("review-number")).toHaveValue("372");
    await expect(page.getByTestId("review-starts").locator("legend")).toHaveText("§372 · How this section starts");
    await expect(page.getByTestId("review-steps-lead")).toHaveText("On arrival");
    const leads = ["Change Talent", "Change Vitality", "Remove item", "Armour", "If you survive, add gold"];
    for (const [index, lead] of leads.entries()) await expect(page.getByTestId(`review-step-lead-${index}`)).toHaveText(lead);
    await expect(page.getByTestId("review-step-amount-0")).toHaveValue("− 2");
    await expect(page.getByTestId("review-step-amount-1")).toHaveValue("− 2");
    await expect(page.getByTestId("review-step-label-2")).toHaveValue("Rations");
    await expect(page.getByTestId("review-step-label-3")).toHaveValue("Damaged, needs repair");
    await expect(page.getByTestId("review-step-amount-4")).toHaveValue("+ 50");
    await expect(page.getByTestId("review-then-to")).toHaveValue("373");
    // The flag sits on the armour step only.
    await expect(page.getByTestId("review-step-reason-3")).toHaveText("The app can't apply armour damage yet. Check this step or mark it checked.");
    for (const index of [0, 1, 2, 4]) await expect(page.getByTestId(`review-step-reason-${index}`)).toHaveCount(0);
    // The passage keeps every sentence.
    await expect(page.getByTestId("review-passage")).toHaveValue(/Reduce your Talent and Vitality by two\./);
    await page.getByTestId("review-mark").click();
    await expect(page.getByTestId("review-still")).toHaveText("0 to check");
    await expect(page.getByTestId("review-step-reason-3")).toHaveCount(0);
    await expect(page.getByTestId("review-add")).toBeEnabled();
  });

  test("import review: emptying the armour step corrects §372", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("import-input").setInputFiles(saltMarshP41Pdf);
    await page.getByTestId("review-flagged").locator(".section-row").first().click();
    await page.getByTestId("review-step-label-3").fill("");
    await expect(page.getByTestId("review-still")).toHaveText("0 to check");
    await expect(page.getByTestId("review-add")).toBeEnabled();
  });
});

test.describe("P41 phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("§362 at 390px: the reason wraps under the label, § is top-aligned on every choice, no sideways scroll", async ({ page }) => {
    await openMarsh(page);
    await go(page, "gut-fish", "The smokers' bench");
    await go(page, "back", "The reed-cutters' landing");
    await go(page, "punt-yard", "The punt-maker's yard");
    await expect(page.getByTestId("choice-why-hire")).toHaveText("You have 12 gold and need 20.");
    for (const id of ["hire", "leave"]) {
      const m = await page.getByTestId(`choice-${id}`).evaluate((button) => {
        const label = button.querySelector(".choice-label") as HTMLElement;
        const to = button.querySelector(".to") as HTMLElement;
        const line = label.getClientRects()[0];
        const box = to.getBoundingClientRect();
        return { labelTop: line?.top ?? 0, toTop: box.top, height: button.getBoundingClientRect().height };
      });
      expect(Math.abs(m.toTop - m.labelTop)).toBeLessThanOrEqual(4);
      expect(m.height).toBeGreaterThanOrEqual(44);
    }
    await noSidewaysScroll(page);
  });

  test("a plain choice with a long label keeps § level with its first line at 390px", async ({ page }) => {
    await openMarsh(page);
    const m = await page.getByTestId("choice-smokehouse-fever").evaluate((button) => {
      const label = button.querySelector(".choice-label") as HTMLElement;
      const to = button.querySelector(".to") as HTMLElement;
      return { lines: label.getClientRects().length, labelTop: label.getClientRects()[0]?.top ?? 0, labelHeight: label.getBoundingClientRect().height, toTop: to.getBoundingClientRect().top };
    });
    expect(m.labelHeight).toBeGreaterThan(30);
    expect(Math.abs(m.toTop - m.labelTop)).toBeLessThanOrEqual(4);
    await noSidewaysScroll(page);
  });

  test("§370 at 390px: Changed here wraps without sideways scroll and names stay whole", async ({ page }) => {
    await openMarsh(page);
    await go(page, "storm-boat", "The storm-captain's share");
    await expect(changed(page)).toHaveText("Changed here: Gold +35, Storm-cutlass added.");
    await namesOnOneLine(changed(page));
    await noSidewaysScroll(page);
  });
});
