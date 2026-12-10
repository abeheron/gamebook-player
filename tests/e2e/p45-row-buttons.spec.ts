import { expect, test, type Page } from "@playwright/test";
import { P44_FIXTURE_URL } from "./support/fixture";
import { expectedRowWidth } from "./support/row-width";

// P45: row buttons name the action, the price sits in the row text after a middot, used Take and Lose keep
// their label, and every row action button on a page shares one width. Original Salt Marsh fixture text only.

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

/** Every visible row action button on the page: its rounded width, height and right edge. */
async function rowButtons(page: Page): Promise<{ widths: number[]; heights: number[]; rights: number[]; lefts: number[] }> {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return page.$$eval(".take-row > .btn, .pay-row .btn, .room-row .btn", (buttons) => {
    const boxes = buttons.filter((b) => b.getClientRects().length > 0).map((b) => b.getBoundingClientRect());
    return {
      widths: boxes.map((box) => Math.round(box.width * 100) / 100),
      heights: boxes.map((box) => Math.round(box.height)),
      rights: boxes.map((box) => Math.round(box.right)),
      lefts: boxes.map((box) => Math.round(box.left)),
    };
  });
}

/**
 * One width, one height and one left and right edge for every row action button. The width is the widest label,
 * rounded up, at least 64px. Measured locally (Noto Sans): ferry-house 91px desktop / 79px phone (Restore widest),
 * Lose one 68px / 64px. CI resolves another font, so the pixel value is computed, not fixed.
 */
async function sharedWidth(page: Page, count: number): Promise<void> {
  const expected = await expectedRowWidth(page);
  expect(expected).toBeGreaterThanOrEqual(64);
  const { widths, heights, rights, lefts } = await rowButtons(page);
  expect(widths).toHaveLength(count);
  expect(new Set(widths)).toEqual(new Set([expected]));
  expect(new Set(heights)).toEqual(new Set([44]));
  expect(new Set(rights).size).toBe(1);
  expect(new Set(lefts).size).toBe(1);
}

for (const viewport of [
  { name: "desktop", width: 1280, height: 900 },
  { name: "phone", width: 390, height: 844 },
]) {
  test.describe(viewport.name, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("The ferry-house: Restore, Repair, Buy and Take share the page width; the price follows a middot", async ({ page }) => {
      await open(page);
      await go(page, "quay", "ferry-house");
      await expect(page.getByTestId("section-title")).toHaveText("The ferry-house");
      await expect(page.getByTestId("pay-broth")).toHaveText("Restore");
      await expect(page.getByTestId("pay-plate")).toHaveText("Repair");
      await expect(page.getByTestId("pay-straps")).toHaveText("Repair");
      await expect(page.getByTestId("pay-eel")).toHaveText("Buy");
      await expect(page.getByTestId("offer-broth-gives")).toHaveText("Restores 1 Vitality · 5 gold");
      await expect(page.getByTestId("offer-plate-gives")).toHaveText("Light or Medium armour goes back to full protection · 30 gold");
      await expect(page.getByTestId("offer-straps-gives")).toHaveText("Your armour goes back to full protection · free");
      await expect(page.getByTestId("offer-eel-gives")).toHaveText("Adds 1 ration · 5 gold");
      for (const id of ["broth", "plate", "straps", "eel"]) expect(await page.getByTestId(`offer-${id}-gives`).textContent()).not.toMatch(/\.\s*$/);
      await sharedWidth(page, 7);

      // The way on waits for both required items; the optional oil-flask never blocks it.
      await expect(page.getByTestId("choice-done")).toBeDisabled();
      await expect(page.getByTestId("choice-why-done")).toHaveText("Take the item first.");
      await page.getByTestId("take-btn-pass").click();
      await expect(page.getByTestId("take-pass-live")).toHaveText("You take the ferry token.");
      await expect(page.getByTestId("take-btn-pass")).toHaveText("Take");
      await expect(page.getByTestId("take-btn-pass")).toBeDisabled();
      await expect(page.getByTestId("choice-done")).toBeDisabled();
      await expect(page.getByTestId("choice-why-done")).toHaveText("Take the item first.");
      await sharedWidth(page, 7);
      await page.getByTestId("take-btn-whistle").click();
      await expect(page.getByTestId("take-btn-whistle")).toHaveText("Take");
      await expect(page.getByTestId("take-btn-oil-flask")).toBeEnabled();
      await expect(page.getByTestId("choice-done")).toBeEnabled();
      await expect(page.getByTestId("choice-why-done")).toHaveCount(0);

      // A purchase keeps the button's name and the shared width.
      await page.getByTestId("pay-eel").click();
      await expect(page.getByTestId("pay-eel")).toHaveText("Buy");
      await page.getByTestId("pay-broth").click();
      await expect(page.getByTestId("pay-broth")).toHaveText("Restore");
      await sharedWidth(page, 7);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    });

    test("Lose one: both Lose buttons share the page width; the used one still reads Lose, greyed", async ({ page }) => {
      await open(page);
      await go(page, "quay", "marsh", "toll");
      await sharedWidth(page, 2);
      await page.getByTestId("take-btn-ration").click();
      await expect(page.getByTestId("take-ration-live")).toHaveText("You lose a ration: Rations 1 → 0.");
      await expect(page.getByTestId("take-btn-ration")).toHaveText("Lose");
      await expect(page.getByTestId("take-btn-ration")).toBeDisabled();
      await expect(page.getByTestId("take-btn-gold")).toHaveText("Lose");
      await expect(page.getByTestId("take-btn-gold")).toBeDisabled();
      await sharedWidth(page, 2);
    });
  });
}
