import { expect, test } from "@playwright/test";
import { assertDemoCursor, demoClick, demoHold, installDemoCursor } from "./support/demo-cursor";
import { P44_FIXTURE_URL } from "./support/fixture";

test.use({
  viewport: { width: 1280, height: 800 },
  video: { mode: "on", size: { width: 1280, height: 800 } },
});

test("records P45: shared-width row buttons, a Restore and a Buy, a Take opening the way on, and Lose one", async ({ page }) => {
  test.setTimeout(240_000);
  await installDemoCursor(page);
  await page.goto(P44_FIXTURE_URL);
  await assertDemoCursor(page);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await demoHold(page, 1200);
  await demoClick(page.getByTestId("choice-quay"));

  // §444, the ferry-house: Restore, Repair, Repair, Buy and three Takes, all one width.
  await demoClick(page.getByTestId("choice-ferry-house"));
  await page.getByTestId("pay-here").hover();
  await demoHold(page, 2600);
  await demoClick(page.getByTestId("pay-broth"));
  await expect(page.getByTestId("offer-broth-paid")).toBeVisible();
  await page.getByTestId("offer-broth-paid").hover();
  await demoHold(page, 1800);
  await demoClick(page.getByTestId("pay-straps"));
  await demoHold(page, 1400);
  await demoClick(page.getByTestId("pay-eel"));
  await page.getByTestId("offer-eel-paid").hover();
  await demoHold(page, 1800);

  // The way on waits for the two required items; the oil-flask is optional.
  await page.getByTestId("choice-why-done").hover();
  await demoHold(page, 1800);
  await demoClick(page.getByTestId("take-btn-whistle"));
  await demoHold(page, 1000);
  await demoClick(page.getByTestId("take-btn-pass"));
  await expect(page.getByTestId("choice-done")).toBeEnabled();
  await page.getByTestId("take-pass-live").hover();
  await demoHold(page, 2200);
  await demoClick(page.getByTestId("choice-done"));

  // §438: Lose one. The used Lose keeps its label, greyed, and the live line says what happened.
  await demoClick(page.getByTestId("choice-marsh"));
  await demoClick(page.getByTestId("choice-toll"));
  await page.getByTestId("lose-one-title").hover();
  await demoHold(page, 1800);
  await demoClick(page.getByTestId("take-btn-ration"));
  await expect(page.getByTestId("take-ration-live")).toBeVisible();
  await page.getByTestId("take-ration-live").hover();
  await demoHold(page, 2800);
});
