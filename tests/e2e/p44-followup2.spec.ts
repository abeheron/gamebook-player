import { expect, test, type Page } from "@playwright/test";
import { P44_FIXTURE_URL } from "./support/fixture";
import { expectedRowWidth } from "./support/row-width";
import { saltMarshP44Pdf } from "./support/sample-import";

// PR #24 follow-up 2: the empty pack at the toll, the phone rows in Items here, and an override file at import.
// The override data below is original Salt Marsh example data, not taken from any published book.

async function open(page: Page): Promise<void> {
  await page.goto(P44_FIXTURE_URL);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await expect(page.getByTestId("section-title")).toHaveText("Packing for the marsh");
}

async function go(page: Page, ...choices: string[]): Promise<void> {
  for (const choice of choices) {
    const before = await page.getByTestId("section-title").textContent();
    await page.getByTestId(`choice-${choice}`).click();
    await expect(page.getByTestId("section-title")).not.toHaveText(before ?? "");
  }
}

/** The ration eaten at the hut, the oil bought, then the last three gold paid at the toll. */
async function emptyPack(page: Page): Promise<void> {
  await go(page, "quay", "hut", "ready", "lane", "stalls");
  await page.getByTestId("pay-glass-of-marsh-oil").click();
  await expect(page.getByTestId("sheet-gold")).toHaveText("3 gp");
  await go(page, "done", "marsh");
  for (let paid = 0; paid < 3; paid += 1) {
    await go(page, "toll");
    await page.getByTestId("take-btn-gold").click();
    await expect(page.getByTestId("take-btn-gold")).toHaveText("Lose");
    await go(page, "gate");
  }
  await go(page, "toll");
}

async function noSideways(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
}

/** A row is two columns: its text on the left and a 44px-tall button on the right, on one line. P45: every row button takes the page's shared width. */
async function twoColumns(page: Page, id: string): Promise<void> {
  // P45: the widest label on the page, rounded up, at least 64px (locally 64px here; 76px on the Pick up again page).
  const width = await expectedRowWidth(page);
  const row = page.getByTestId(`take-${id}`);
  expect(await row.evaluate((element) => getComputedStyle(element).display)).toBe("grid");
  expect(await row.evaluate((element) => getComputedStyle(element).alignItems)).toBe("center");
  const text = (await row.locator(".take-text").boundingBox())!;
  const button = (await page.getByTestId(`take-btn-${id}`).boundingBox())!;
  const box = (await row.boundingBox())!;
  expect(Math.round(button.width)).toBe(width);
  // P45: every row action button on the page is the same width.
  const widths = await page.$$eval(".take-row > .btn, .pay-row .btn, .room-row .btn", (buttons) => buttons.filter((b) => b.getClientRects().length > 0).map((b) => Math.round(b.getBoundingClientRect().width)));
  expect(new Set(widths).size).toBe(1);
  expect(widths[0]).toBe(width);
  expect(Math.round(button.height)).toBe(44);
  expect(button.x).toBeGreaterThan(text.x + text.width - 1);
  expect(Math.abs(button.x + button.width - (box.x + box.width))).toBeLessThan(1);
  expect(button.y).toBeLessThan(text.y + text.height);
}

test("Lose one with nothing to lose: the card says so and the ways on stay open", async ({ page }) => {
  await open(page);
  await emptyPack(page);
  await expect(page.getByTestId("lose-one")).toContainText("You have none to lose.");
  await expect(page.getByTestId("lose-one-note")).toHaveCount(0);
  await expect(page.getByTestId("take-btn-ration")).toBeDisabled();
  await expect(page.getByTestId("take-btn-gold")).toBeDisabled();
  await expect(page.getByTestId("choice-gate")).toBeEnabled();
  await go(page, "gate");
  await expect(page.getByTestId("section-title")).toHaveText("The marsh gate");
});

test("Desktop: a live line spans the row under the button", async ({ page }) => {
  await open(page);
  await go(page, "quay", "marsh", "toll");
  await page.getByTestId("take-btn-ration").click();
  const row = (await page.getByTestId("take-ration").boundingBox())!;
  const live = (await page.getByTestId("take-ration-live").boundingBox())!;
  const button = (await page.getByTestId("take-btn-ration").boundingBox())!;
  expect(live.y).toBeGreaterThanOrEqual(button.y + button.height - 1);
  expect(Math.abs(live.width - row.width)).toBeLessThan(1);
});

test("A required Take that starts a lasting penalty: muted until taken, applied once, on the card, undone", async ({ page }) => {
  await open(page);
  const talent = page.getByTestId("sheet-stat-talent");
  await go(page, "quay", "marsh", "well");
  const before = Number(await talent.textContent());
  await expect(page.getByTestId("choice-why-gate")).toHaveText("Take the item first.");
  await expect(page.getByTestId("take-glim-extra")).toHaveText("Talent −1 while you use the marsh-glim.");
  await expect(talent).toHaveText(String(before));
  await page.getByTestId("take-btn-glim").click();
  await expect(page.getByTestId("take-glim-live")).toHaveText(`You take the marsh-glim. Talent −1 while you use the marsh-glim: Talent ${before} → ${before - 1}.`);
  await expect(talent).toHaveText(String(before - 1));
  await expect(page.getByTestId("sheet-item-marsh-glim")).toHaveText("Marsh-glim · Talent −1 while you use it");
  await expect(page.getByTestId("choice-gate")).toBeEnabled();
  // P43's In effect buttons put it away and use it again.
  const glim = page.getByTestId("lasting-marsh-glim-glow");
  await expect(glim).toHaveText("Put the marsh-glim away");
  await glim.click();
  await expect(talent).toHaveText(String(before));
  await expect(page.getByTestId("sheet-item-marsh-glim")).toHaveText("Marsh-glim · put away");
  await glim.click();
  await expect(talent).toHaveText(String(before - 1));
  // Coming back does not stack it.
  await go(page, "gate", "well");
  await expect(talent).toHaveText(String(before - 1));
  await expect(page.getByTestId("lasting-marsh-glim-glow")).toHaveCount(1);
});

test("Undo takes back the Take and its lasting penalty together", async ({ page }) => {
  await open(page);
  const talent = page.getByTestId("sheet-stat-talent");
  await go(page, "quay", "marsh", "well");
  const before = Number(await talent.textContent());
  await page.getByTestId("take-btn-glim").click();
  await expect(talent).toHaveText(String(before - 1));
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("take-btn-glim")).toHaveText("Take");
  await expect(talent).toHaveText(String(before));
  await expect(page.getByTestId("lasting-marsh-glim-glow")).toHaveCount(0);
  await expect(page.getByTestId("sheet-item-marsh-glim")).toHaveCount(0);
  await expect(page.getByTestId("choice-why-gate")).toHaveText("Take the item first.");
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("Take and Lose rows are two columns with a shared-width 44px-tall button on the right", async ({ page }) => {
    await open(page);
    await go(page, "quay", "rope-walk");
    await twoColumns(page, "rope");
    await noSideways(page);
    await page.getByTestId("take-btn-rope").click();
    const live = (await page.getByTestId("take-rope-live").boundingBox())!;
    const row = (await page.getByTestId("take-rope").boundingBox())!;
    expect(Math.abs(live.width - row.width)).toBeLessThan(1);
    expect(live.y).toBeGreaterThan((await page.getByTestId("take-btn-rope").boundingBox())!.y);
    await go(page, "quay", "marsh", "toll");
    await twoColumns(page, "ration");
    await twoColumns(page, "gold");
    await noSideways(page);
  });

  test("Pick up again rows are two columns too", async ({ page }) => {
    await open(page);
    await go(page, "quay", "caves");
    await page.getByTestId("make-room-egg").click();
    await page.getByTestId("drop-barrel-of-salt").click();
    await page.getByTestId("take-btn-egg").click();
    await go(page, "shore", "on");
    await expect(page.getByTestId("pick-up-again")).toBeVisible();
    const pick = page.getByTestId("pick-up-again").locator("li.take-row").first();
    const id = ((await pick.getAttribute("data-testid")) ?? "").replace(/^take-/, "");
    const row = page.getByTestId(`take-${id}`);
    expect(await row.evaluate((element) => getComputedStyle(element).display)).toBe("grid");
    const button = row.locator("> .btn");
    // P45: the shared width on this page is the "Pick up" label (76px locally).
    if ((await button.getAttribute("data-testid"))?.startsWith("take-btn-")) await twoColumns(page, id);
    await noSideways(page);
  });

  test("Lose one with nothing to lose reads so at 390px", async ({ page }) => {
    await open(page);
    await emptyPack(page);
    await expect(page.getByTestId("lose-one")).toContainText("You have none to lose.");
    await expect(page.getByTestId("choice-gate")).toBeEnabled();
    await noSideways(page);
  });
});

test("Import: an item override file picked with the book is applied before review", async ({ page }) => {
  await page.goto("/");
  const overrides = {
    format: "gamebook-item-overrides",
    version: 1,
    sections: { "416": { takes: [{ label: "Eel-trap", find: true }], probable: false }, "999": { sells: true } },
  };
  await page.getByTestId("import-input").setInputFiles([saltMarshP44Pdf, { name: "salt-marsh-overrides.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(overrides)) }]);
  await expect(page.getByTestId("review")).toBeVisible();
  await expect(page.getByTestId("import-message")).toHaveText("Review and correct. Item overrides changed 1 section; not in this book: §999.");
  await page.getByTestId("review-section-415").click();
  await expect(page.getByTestId("review-more-0")).toContainText("Eel-trap");
  await expect(page.getByTestId("review")).not.toContainText("Reed flute");
});

test("Import: a broken override file stops the import with its reason", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("import-input").setInputFiles([saltMarshP44Pdf, { name: "broken.json", mimeType: "application/json", buffer: Buffer.from("{ not json") }]);
  await expect(page.getByTestId("import-message")).toHaveText("Import stopped at step 3.");
  await expect(page.getByTestId("import-step-3")).toHaveAttribute("data-state", "fail");
  await expect(page.getByTestId("library")).toContainText("The item override file could not be used: it is not valid JSON.");
});

test.describe("phone, a lasting Take", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("The lasting Take row is two columns and the card line shows the penalty at 390px", async ({ page }) => {
    await open(page);
    await go(page, "quay", "marsh", "well");
    await twoColumns(page, "glim");
    await page.getByTestId("take-btn-glim").click();
    await expect(page.getByTestId("take-glim-live")).toContainText("Talent −1 while you use the marsh-glim");
    await noSideways(page);
    await page.getByTestId("open-sheet").click();
    await expect(page.getByTestId("sheet-item-marsh-glim")).toHaveText("Marsh-glim · Talent −1 while you use it");
    await noSideways(page);
  });
});
