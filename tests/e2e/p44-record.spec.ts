import { expect, test } from "@playwright/test";
import { assertDemoCursor, demoClick, demoHold, installDemoCursor } from "./support/demo-cursor";
import { P44_FIXTURE_URL } from "./support/fixture";

test.use({
  viewport: { width: 1280, height: 800 },
  video: { mode: "on", size: { width: 1280, height: 800 } },
});

test("records P44: a purchase, Items here with Make room and a drop, an item gate, and Flag this", async ({ page }) => {
  test.setTimeout(240_000);
  await installDemoCursor(page);
  await page.goto(`${P44_FIXTURE_URL}&dev=1`);
  await assertDemoCursor(page);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await page.evaluate(() => localStorage.removeItem("gb.devFlags"));
  await demoHold(page, 1200);
  await demoClick(page.getByTestId("choice-quay"));

  // §424: buy a ration; the row stays open and the live line says what moved.
  await demoClick(page.getByTestId("choice-stalls"));
  await page.getByTestId("pay-here").hover();
  await demoHold(page, 1600);
  await demoClick(page.getByTestId("pay-ration"));
  await expect(page.getByTestId("offer-ration-paid")).toHaveText("You pay 5 gold and take a ration: Gold 12 → 7, Rations 1 → 2.");
  await page.getByTestId("offer-ration-paid").hover();
  await demoHold(page, 2400);
  await demoClick(page.getByTestId("choice-done"));

  // §430: Items here. The heavy row is at the limit; Make room, drop the lantern, the panel closes, Take.
  await demoClick(page.getByTestId("choice-mill"));
  await page.getByTestId("items-here").hover();
  await demoHold(page, 2400);
  await demoClick(page.getByTestId("take-btn-mirror"));
  await demoHold(page, 1200);
  await demoClick(page.getByTestId("make-room-riches"));
  await expect(page.getByTestId("make-room")).toBeVisible();
  await demoHold(page, 2000);
  await demoClick(page.getByTestId("drop-lantern"));
  await expect(page.getByTestId("make-room")).toHaveCount(0);
  await page.getByTestId("take-riches-live").first().hover();
  await demoHold(page, 2000);
  await demoClick(page.getByTestId("take-btn-riches"));
  await page.getByTestId("take-riches-live").nth(1).hover();
  await demoHold(page, 2400);
  await demoClick(page.getByTestId("choice-steps"));
  await demoClick(page.getByTestId("choice-quay"));

  // §417: an item gate names every failing check; in dev mode Flag this opens every choice.
  await demoClick(page.getByTestId("choice-marsh"));
  await demoClick(page.getByTestId("choice-tinker"));
  await page.getByTestId("choice-why-charm").hover();
  await demoHold(page, 2600);
  await demoClick(page.getByTestId("flag-charm"));
  await expect(page.getByTestId("dev-flagged-line")).toBeVisible();
  await page.getByTestId("dev-flagged-line").hover();
  await demoHold(page, 2600);
  await demoClick(page.getByTestId("dev-open-flags"));
  await expect(page.getByTestId("flag-entry")).toHaveCount(1);
  await demoHold(page, 2600);
});
