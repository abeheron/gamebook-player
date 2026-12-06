import { expect, test } from "@playwright/test";
import { assertDemoCursor, demoClick, demoHold, installDemoCursor } from "./support/demo-cursor";
import { P40_FIXTURE_URL } from "./support/fixture";
import { saltMarshP40UnsurePdf } from "./support/sample-import";

test.use({
  viewport: { width: 1280, height: 800 },
  video: { mode: "on", size: { width: 1280, height: 800 } },
});

test("records P40: ordered enter checks, Never skip and Skip with note, a muted fight, and How this section starts", async ({ page }) => {
  test.setTimeout(240_000);
  await installDemoCursor(page);
  await page.goto(P40_FIXTURE_URL);
  await assertDemoCursor(page);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await demoHold(page, 1200);

  // §280, first visit: neither check holds, so the Net-mender box is ticked on arrival and the section reads on.
  await demoClick(page.getByTestId("choice-stall"));
  await expect(page.getByTestId("tickrow-net-mender")).toHaveText("Net-mender");
  await page.getByTestId("tickrow-net-mender").hover();
  await demoHold(page, 2000);
  await demoClick(page.getByTestId("choice-rope"));
  await demoClick(page.getByTestId("choice-back"));

  // §280 again: no Lantern-bearer, the box is ticked, so Continue → §291 is the only way on.
  await demoClick(page.getByTestId("choice-stall"));
  await expect(page.getByTestId("jump-continue-to")).toHaveText("§291");
  await page.getByTestId("choice-why-float").hover();
  await demoHold(page, 2600);
  await demoClick(page.getByTestId("undo"));

  // With Lantern-bearer the first check decides, and only the keyword is named.
  await demoClick(page.getByTestId("choice-stall-lantern"));
  await expect(page.getByTestId("jump-continue-to")).toHaveText("§290");
  await page.getByTestId("choice-why-float").hover();
  await demoHold(page, 2200);
  await demoClick(page.getByTestId("undo"));

  // §340: the fight on a jump stays visible and muted, with the reason and no Roll control.
  await demoClick(page.getByTestId("choice-chamber-chalked"));
  await page.getByTestId("fight-held-why").hover();
  await demoHold(page, 2400);
  await demoClick(page.getByTestId("undo"));

  // Skip with note: §280 jumps at once and the landing section names the checks.
  await demoClick(page.getByTestId("side-test"));
  await demoClick(page.getByTestId("skip-mode-note"));
  await demoClick(page.getByTestId("side-read"));
  await demoClick(page.getByTestId("choice-stall"));
  await expect(page.getByTestId("skip-note")).toBeVisible();
  await page.getByTestId("skip-note").hover();
  await demoHold(page, 2600);

  // Import review: the app is not sure of a keyword spelled "Lanternbearer"; correcting it clears the flag.
  await demoClick(page.getByTestId("side-library"));
  await page.getByTestId("import-input").setInputFiles(saltMarshP40UnsurePdf);
  await expect(page.getByTestId("review-still")).toHaveText("1 to check");
  await demoHold(page, 1500);
  await demoClick(page.getByTestId("review-flagged-279"));
  await page.getByTestId("review-starts").scrollIntoViewIfNeeded();
  await page.getByTestId("review-start-reason-0").hover();
  await demoHold(page, 2600);
  await demoClick(page.getByTestId("review-start-keyword-0"));
  await page.getByTestId("review-start-keyword-0").fill("Lantern-bearer");
  await expect(page.getByTestId("review-still")).toHaveText("0 to check");
  await demoHold(page, 1200);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByTestId("review-still").hover();
  await demoHold(page, 2200);
});
