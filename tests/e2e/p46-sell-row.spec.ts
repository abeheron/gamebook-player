import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { P44_FIXTURE_URL } from "./support/fixture";
import { expectedRowWidth } from "./support/row-width";

// P46: a Sell row reads "Sells for N gold" without a trailing full stop. Original Salt Marsh fixture text only.
const SHOTS = process.env.P46_SHOTS;

async function go(page: Page, ...choices: string[]): Promise<void> {
  for (const choice of choices) {
    const before = await page.getByTestId("section-title").textContent();
    await page.getByTestId(`choice-${choice}`).click();
    await expect(page.getByTestId("section-title")).not.toHaveText(before ?? "");
  }
}

/** §424 with the reed armband and the river pearl held, so two Sell rows show. */
async function toStalls(page: Page): Promise<void> {
  await page.goto(P44_FIXTURE_URL);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await go(page, "quay", "hall");
  for (const id of ["feather", "armband", "pearl"]) await page.getByTestId(`take-btn-${id}`).click();
  await go(page, "on", "stalls");
  await expect(page.getByTestId("section-title")).toHaveText("The harbour stalls");
  await expect(page.getByTestId("pay-here-title")).toHaveText("Buy and sell here");
}

for (const viewport of [
  { name: "desktop", width: 1280, height: 900, scale: 1 },
  { name: "phone", width: 390, height: 844, scale: 2 },
]) {
  test.describe(viewport.name, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: viewport.scale });

    test("§424: Sell rows read Sells for N gold with no full stop; Buy rows and the sold line keep theirs", async ({ page }) => {
      await toStalls(page);
      const armband = page.getByTestId("sell-reed-armband").locator(".pay-gives");
      const pearl = page.getByTestId("sell-river-pearl").locator(".pay-gives");
      await expect(armband).toHaveText("Sells for 20 gold");
      await expect(pearl).toHaveText("Sells for 10 gold");
      for (const row of [armband, pearl]) expect(await row.textContent()).not.toMatch(/\.\s*$/);
      await expect(page.getByTestId("sell-btn-reed-armband")).toHaveText("Sell");
      await expect(page.getByTestId("offer-ration-gives")).toHaveText("Adds 1 ration · 5 gold");

      // One shared row button width across Buy and Sell rows.
      const expected = await expectedRowWidth(page);
      const widths = await page.$$eval(".pay-row .btn", (buttons) =>
        buttons.filter((b) => b.getClientRects().length > 0).map((b) => Math.round(b.getBoundingClientRect().width * 100) / 100),
      );
      expect(new Set(widths)).toEqual(new Set([expected]));

      if (SHOTS) {
        mkdirSync(SHOTS, { recursive: true });
        const file = `${SHOTS}/p46-${viewport.name}-01-harbour-stalls.png`;
        if (viewport.name === "phone") {
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
          await page.evaluate(() => document.querySelectorAll<HTMLElement>(".mobile-dock").forEach((dock) => (dock.style.display = "none")));
          await page.getByTestId("pay-here").evaluate((element) => element.scrollIntoView({ block: "start" }));
          await page.evaluate(() => window.scrollBy(0, -16));
          await page.screenshot({ path: file });
          await page.evaluate(() => document.querySelectorAll<HTMLElement>(".mobile-dock").forEach((dock) => (dock.style.display = "")));
        } else {
          await page.evaluate(() => window.scrollTo(0, 0));
          expect(await page.evaluate(() => window.scrollY)).toBe(0);
          await page.mouse.move(viewport.width - 1, viewport.height - 1);
          await page.screenshot({ path: file, fullPage: true });
        }
      }

      await page.getByTestId("sell-btn-reed-armband").click();
      await expect(page.getByTestId("sold-line")).toHaveText("You sell the reed armband for 20 gold: Gold 12 → 32.");
    });
  });
}
