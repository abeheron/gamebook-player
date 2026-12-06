import { expect, test, type Locator, type Page } from "@playwright/test";
import { P40_FIXTURE_URL } from "./support/fixture";
import { saltMarshP40Pdf, saltMarshP40UnsurePdf } from "./support/sample-import";

async function openMarsh(page: Page): Promise<void> {
  await page.goto(P40_FIXTURE_URL);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await expect(page.getByTestId("section-title")).toHaveText("The tar-yard");
}

async function go(page: Page, choice: string, title: string): Promise<void> {
  await page.getByTestId(`choice-${choice}`).click();
  await expect(page.getByTestId("section-title")).toHaveText(title);
}

async function setSkipMode(page: Page, mode: "note" | "never"): Promise<void> {
  const nav = (page.viewportSize()?.width ?? 1280) <= 430 ? "mobile" : "side";
  await page.getByTestId(`${nav}-test`).click();
  await page.getByTestId(`skip-mode-${mode}`).click();
  await expect(page.getByTestId(`skip-mode-${mode}`)).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId(`${nav}-read`).click();
}

/** §280 once (neither check holds, so the box is ticked on arrival), then back to the yard. */
async function visitStallOnce(page: Page): Promise<void> {
  await go(page, "stall", "The net-mender's stall");
  await go(page, "rope", "The boardwalk");
  await go(page, "back", "The tar-yard");
}

async function noSidewaysScroll(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
}

/** Every bold name in a reason sits on one line: "Net-mender" never splits at its hyphen. */
async function namesOnOneLine(reason: Locator): Promise<void> {
  for (const name of await reason.locator("strong").all()) {
    await expect(name).toHaveCSS("white-space", "nowrap");
    expect(await name.evaluate((node) => node.getClientRects().length)).toBe(1);
  }
}

/**
 * P40 phone: on a muted choice, §N sits level with the label's first line, and the reason runs the full
 * content width of the card underneath both, clear of §N.
 */
async function mutedChoiceLayout(page: Page, id: string): Promise<void> {
  const m = await page.getByTestId(`choice-${id}`).evaluate((button) => {
    const label = button.querySelector(".choice-label") as HTMLElement;
    const to = button.querySelector(".to") as HTMLElement;
    const why = button.querySelector(".why") as HTMLElement;
    const style = getComputedStyle(button);
    const box = button.getBoundingClientRect();
    const contentLeft = box.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
    const contentRight = box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
    const labelLine = label.getClientRects()[0];
    const toBox = to.getBoundingClientRect();
    const whyBox = why.getBoundingClientRect();
    return {
      labelTop: labelLine.top,
      labelRight: Math.max(...[...label.getClientRects()].map((rect) => rect.right)),
      toTop: toBox.top,
      toBottom: toBox.bottom,
      toLeft: toBox.left,
      whyTop: whyBox.top,
      whyLeft: whyBox.left,
      whyRight: whyBox.right,
      contentLeft,
      contentRight,
    };
  });
  expect(Math.abs(m.toTop - m.labelTop)).toBeLessThanOrEqual(4);
  expect(m.labelRight).toBeLessThanOrEqual(m.toLeft);
  expect(Math.abs(m.whyLeft - m.contentLeft)).toBeLessThanOrEqual(1);
  expect(Math.abs(m.whyRight - m.contentRight)).toBeLessThanOrEqual(1);
  expect(m.whyTop).toBeGreaterThanOrEqual(m.toBottom - 1);
}

/** P40: a long choice label in import review wraps whole, with no clipping, and → § stays at the top of its row. */
async function reviewLabelsWhole(page: Page): Promise<void> {
  // The field fits itself on the next frame, so wait for the longer label to grow past one line.
  await expect
    .poll(() => page.getByTestId("review-choice-label-0").evaluate((node) => node.getBoundingClientRect().height))
    .toBeGreaterThan(50);
  for (const index of [0, 1]) {
    const field = page.getByTestId(`review-choice-label-${index}`);
    const fit = await field.evaluate((node) => ({
      scrollWidth: node.scrollWidth,
      clientWidth: node.clientWidth,
      scrollHeight: node.scrollHeight,
      clientHeight: node.clientHeight,
      top: node.getBoundingClientRect().top,
    }));
    expect(fit.scrollWidth).toBeLessThanOrEqual(fit.clientWidth);
    expect(fit.scrollHeight).toBeLessThanOrEqual(fit.clientHeight + 1);
    const destination = await page.locator(".choice-edit").nth(index).locator(".dest-field").boundingBox();
    expect(Math.abs((destination?.y ?? 0) - fit.top)).toBeLessThanOrEqual(1);
    expect((await field.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
}

const BOX_REASON = "You don't have Lantern-bearer and the Net-mender box is ticked, so you must go to §291.";

test.describe("P40 desktop", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("§280, neither check holds: the box is ticked on arrival, shown with no count, and the section is ordinary", async ({ page }) => {
    await openMarsh(page);
    await go(page, "stall", "The net-mender's stall");
    await expect(page.getByTestId("jump-continue")).toHaveCount(0);
    await expect(page.getByTestId("tickrow-net-mender")).toHaveText("Net-mender");
    await expect(page.getByTestId("choice-float")).toBeEnabled();
    await expect(page.getByTestId("choice-rope")).toBeEnabled();
    await expect(page.getByTestId("sheet-tick-net-mender")).toHaveText("Net-mender");
    await page.getByTestId("side-keywords").click();
    await expect(page.getByTestId("log-row-net-mender")).toContainText("ticked");
    await expect(page.getByTestId("log-row-net-mender")).not.toContainText("Tick count");
    await page.getByTestId("side-read").click();
    // Undo turn takes back the whole arrival, including the tick.
    await page.getByTestId("undo").click();
    await expect(page.getByTestId("section-title")).toHaveText("The tar-yard");
    await expect(page.getByTestId("sheet-tick-net-mender")).toHaveCount(0);
  });

  test("§280 Never skip, keyword missing and box ticked: Continue → §291 and the reason names both checks", async ({ page }) => {
    await openMarsh(page);
    await visitStallOnce(page);
    await go(page, "stall", "The net-mender's stall");
    await expect(page.getByTestId("jump-continue")).toContainText("Continue");
    await expect(page.getByTestId("jump-continue-to")).toHaveText("§291");
    await expect(page.getByTestId("jump-continue")).toHaveCSS("background-color", "rgb(138, 47, 29)");
    for (const id of ["float", "rope"]) {
      await expect(page.getByTestId(`choice-${id}`)).toBeDisabled();
      await expect(page.getByTestId(`choice-why-${id}`)).toHaveText(BOX_REASON);
      await expect(page.getByTestId(`choice-why-${id}`).locator("strong")).toHaveText(["Lantern-bearer", "Net-mender"]);
    }
    await namesOnOneLine(page.getByTestId("choice-why-float"));
    // The routing sentences stay in the passage.
    await expect(page.getByTestId("section-body")).toContainText("If you have the keyword Lantern-bearer, turn to §290. If not, but the box above is ticked, turn to §291.");
    // The box is not ticked again on a visit that jumps.
    await expect(page.getByTestId("tickrow-net-mender")).toHaveText("Net-mender");
    // A bookmark and a reload keep the held Continue.
    await page.getByTestId("bookmark").click();
    await expect(page.getByTestId("autosave")).toHaveAttribute("data-phase", "saved");
    await page.reload();
    await expect(page.getByTestId("jump-continue-to")).toHaveText("§291");
    await expect(page.getByTestId("choice-why-float")).toHaveText(BOX_REASON);
    await page.getByTestId("jump-continue").click();
    await expect(page.getByTestId("section-title")).toHaveText("The net-mender remembers you");
    await page.getByTestId("undo").click();
    await expect(page.getByTestId("jump-continue-to")).toHaveText("§291");
  });

  test("a first-check hit names only the keyword", async ({ page }) => {
    await openMarsh(page);
    await visitStallOnce(page);
    await go(page, "stall-lantern", "The net-mender's stall");
    await expect(page.getByTestId("jump-continue-to")).toHaveText("§290");
    await expect(page.getByTestId("choice-why-float")).toHaveText("You have the keyword Lantern-bearer, so you must go to §290.");
    await expect(page.getByTestId("choice-why-float").locator("strong")).toHaveText(["Lantern-bearer"]);
  });

  test("Skip with note: the landing section names the same checks after a colon; Undo turn rewinds it", async ({ page }) => {
    await openMarsh(page);
    await setSkipMode(page, "note");
    await visitStallOnce(page);
    await page.getByTestId("choice-stall").click();
    await expect(page.getByTestId("section-title")).toHaveText("The net-mender remembers you");
    await expect(page.getByTestId("skip-note")).toHaveText("Skipped §280: you don't have Lantern-bearer and the Net-mender box is ticked.");
    await expect(page.getByTestId("skip-note").locator("strong")).toHaveText(["Lantern-bearer", "Net-mender"]);
    await namesOnOneLine(page.getByTestId("skip-note"));
    await page.getByTestId("undo").click();
    await expect(page.getByTestId("section-title")).toHaveText("The tar-yard");
  });

  test("§320: a choice to the same section as Continue stays visible and muted with the reason", async ({ page }) => {
    await openMarsh(page);
    await go(page, "shrine", "The silt shrine");
    await expect(page.getByTestId("jump-continue")).toHaveCount(0);
    await go(page, "back", "The lane");
    await go(page, "back", "The tar-yard");
    await go(page, "shrine", "The silt shrine");
    await expect(page.getByTestId("jump-continue-to")).toHaveText("§331");
    await expect(page.getByTestId("choice-bowl")).toBeVisible();
    await expect(page.getByTestId("choice-bowl")).toBeDisabled();
    await expect(page.getByTestId("choice-to-bowl")).toHaveText("§331");
    await expect(page.getByTestId("choice-why-bowl")).toHaveText("You don't have Spring-tide and the Well-keeper box is ticked, so you must go to §331.");
  });

  test("§340: the fight on a jump is muted with the reason, no Roll control, 10px under Continue", async ({ page }) => {
    await openMarsh(page);
    await go(page, "chamber-chalked", "The sealed chamber");
    await expect(page.getByTestId("jump-continue-to")).toHaveText("§351");
    const card = page.getByTestId("combat");
    await expect(card).toBeVisible();
    await expect(card.locator("h2")).toHaveText("The marble sentinel");
    await expect(page.getByTestId("combat-edge")).toHaveText("Disadvantage");
    await expect(page.getByTestId("fight-held-why")).toHaveText("You don't have Crypt-sign and the Sentinel box is ticked, so you must go to §351.");
    await expect(page.getByTestId("roll-combat")).toHaveCount(0);
    await expect(page.getByTestId("combat-round")).toHaveCount(0);
    const continueBox = await page.getByTestId("jump-continue").boundingBox();
    const cardBox = await card.boundingBox();
    expect(Math.round((cardBox?.y ?? 0) - ((continueBox?.y ?? 0) + (continueBox?.height ?? 0)))).toBe(10);
    // Without the box the fight plays as usual.
    await page.getByTestId("undo").click();
    await go(page, "chamber", "The sealed chamber");
    await expect(page.getByTestId("roll-combat")).toBeEnabled();
    await expect(page.getByTestId("fight-held-why")).toHaveCount(0);
  });

  test("a multi-use box shows its count; a single-use box does not", async ({ page }) => {
    await openMarsh(page);
    await go(page, "eel-trap", "The channel");
    await go(page, "back", "The tar-yard");
    await expect(page.getByTestId("tickrow-eel-trap")).toHaveText("Eel-trap: 1");
    await expect(page.getByTestId("tickrow-sentinel")).toHaveText("Sentinel");
    await expect(page.getByTestId("sheet-tick-eel-trap")).toHaveText("Eel-trap: 1");
    await page.getByTestId("side-keywords").click();
    await expect(page.getByTestId("log-row-eel-trap")).toContainText("Tick count 1");
  });

  test("import review, sure: How this section starts, in book order, editable, with no flag", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("import-input").setInputFiles(saltMarshP40Pdf);
    await expect(page.getByTestId("review")).toBeVisible();
    await expect(page.getByTestId("review-tally")).toContainText("291 sections");
    await expect(page.getByTestId("review-manual")).toHaveText("0 play manually");
    await expect(page.getByTestId("review-still")).toHaveText("0 to check");
    await expect(page.getByTestId("review-flagged")).toHaveCount(0);
    await page.getByTestId("review-section-279").click();
    await expect(page.getByTestId("review-number")).toHaveValue("280");
    await expect(page.getByTestId("review-flag-279")).toHaveCount(0);
    const starts = page.getByTestId("review-starts");
    await expect(starts.locator("legend")).toHaveText("§280 · How this section starts");
    await expect(page.getByTestId("review-start-lead-0")).toHaveText("If you have the keyword");
    await expect(page.getByTestId("review-start-keyword-0")).toHaveValue("Lantern-bearer");
    await expect(page.getByTestId("review-start-to-0")).toHaveValue("290");
    await expect(page.getByTestId("review-start-lead-1")).toHaveText("If not, and the box is ticked");
    await expect(page.getByTestId("review-start-box-1")).toHaveValue("Net-mender");
    await expect(page.getByTestId("review-start-to-1")).toHaveValue("291");
    await expect(page.getByTestId("review-start-otherwise")).toHaveValue("tick");
    await expect(page.getByTestId("review-start-otherwise").locator("option:checked")).toHaveText("tick the box and read on");
    await expect(starts.locator(".flag-msg")).toHaveCount(0);
    await expect(page.getByTestId("review-passage")).toHaveValue(/^If you have the keyword Lantern-bearer, turn to 290\. If not, but the box above is ticked, turn to 291\./);
    await reviewLabelsWhole(page);
    await expect(page.getByTestId("review-add")).toBeEnabled();
    await page.getByTestId("review-add").click();
    await expect(page.getByTestId("library-book-the-salt-marsh-draft")).toBeVisible();
  });

  test("import review, unsure: CHECK, the reason under the keyword, the misread spelling in the passage; correcting it clears the flag", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("import-input").setInputFiles(saltMarshP40UnsurePdf);
    await expect(page.getByTestId("review")).toBeVisible();
    await expect(page.getByTestId("review-manual")).toHaveText("0 play manually");
    await expect(page.getByTestId("review-still")).toHaveText("1 to check");
    await expect(page.getByTestId("review-flagged-pill-279")).toHaveText("CHECK");
    await expect(page.getByTestId("review-unavailable")).toHaveText(
      "1 section needs a check because the app isn't sure of a keyword. Correct it, or mark it as checked to keep the wiring.",
    );
    await expect(page.getByTestId("review-add")).toBeDisabled();
    await page.getByTestId("review-flagged-279").click();
    await expect(page.getByTestId("review-start-keyword-0")).toHaveValue("Lanternbearer");
    await expect(page.getByTestId("review-start-reason-0")).toHaveText("Keyword 'Lanternbearer' isn't in this book's keyword list.");
    await expect(page.getByTestId("review-start-reason-1")).toHaveCount(0);
    await expect(page.getByTestId("review-passage")).toHaveValue(/If you have the keyword Lanternbearer, turn to 290\./);
    await expect(page.getByTestId("review-source")).toContainText("If you have the keyword Lanternbearer, turn to 290.");
    await page.getByTestId("review-start-keyword-0").fill("Lantern-bearer");
    await expect(page.getByTestId("review-start-reason-0")).toHaveCount(0);
    await expect(page.getByTestId("review-still")).toHaveText("0 to check");
    await expect(page.getByTestId("review-add")).toBeEnabled();
  });
});

test.describe("P40 at 390px", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("§280 held: one column, 44px controls, the reason under the label, names never split, no sideways scroll", async ({ page }) => {
    await openMarsh(page);
    await visitStallOnce(page);
    await go(page, "stall", "The net-mender's stall");
    await expect(page.getByTestId("jump-continue-to")).toHaveText("§291");
    for (const id of ["jump-continue", "choice-float", "choice-rope", "bookmark", "undo"]) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    await mutedChoiceLayout(page, "float");
    await mutedChoiceLayout(page, "rope");
    await namesOnOneLine(page.getByTestId("choice-why-float"));
    await namesOnOneLine(page.getByTestId("choice-why-rope"));
    await noSidewaysScroll(page);
  });

  test("§320: §N level with the label, the reason full width under both", async ({ page }) => {
    await openMarsh(page);
    await go(page, "shrine", "The silt shrine");
    await go(page, "back", "The lane");
    await go(page, "back", "The tar-yard");
    await go(page, "shrine", "The silt shrine");
    await expect(page.getByTestId("choice-why-bowl")).toBeVisible();
    await mutedChoiceLayout(page, "bowl");
    await namesOnOneLine(page.getByTestId("choice-why-bowl"));
    await noSidewaysScroll(page);
  });

  test("a first-check hit: §N level with the label, the reason full width under both", async ({ page }) => {
    await openMarsh(page);
    await visitStallOnce(page);
    await go(page, "stall-lantern", "The net-mender's stall");
    await expect(page.getByTestId("jump-continue-to")).toHaveText("§290");
    await mutedChoiceLayout(page, "float");
    await noSidewaysScroll(page);
  });

  test("import review: long choice labels wrap whole beside → §, no sideways scroll", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("import-input").setInputFiles(saltMarshP40Pdf);
    await expect(page.getByTestId("review")).toBeVisible();
    await page.getByTestId("review-section-279").click();
    await expect(page.getByTestId("review-number")).toHaveValue("280");
    await reviewLabelsWhole(page);
    // The label stays editable, and stays one line of text.
    const field = page.getByTestId("review-choice-label-1");
    await field.click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await expect(field).not.toHaveValue(/\n/);
    await noSidewaysScroll(page);
  });

  test("§340 held: the muted fight card 10px under Continue, the reason inside it, no sideways scroll", async ({ page }) => {
    await openMarsh(page);
    await go(page, "chamber-chalked", "The sealed chamber");
    const continueBox = await page.getByTestId("jump-continue").boundingBox();
    const cardBox = await page.getByTestId("combat").boundingBox();
    expect(Math.round((cardBox?.y ?? 0) - ((continueBox?.y ?? 0) + (continueBox?.height ?? 0)))).toBe(10);
    await expect(page.getByTestId("fight-held-why")).toBeVisible();
    await expect(page.getByTestId("roll-combat")).toHaveCount(0);
    await namesOnOneLine(page.getByTestId("fight-held-why"));
    await noSidewaysScroll(page);
  });

  test("Skip with note landing: the note wraps with the names whole, no sideways scroll", async ({ page }) => {
    await openMarsh(page);
    await setSkipMode(page, "note");
    await visitStallOnce(page);
    await page.getByTestId("choice-stall").click();
    await expect(page.getByTestId("skip-note")).toBeVisible();
    await namesOnOneLine(page.getByTestId("skip-note"));
    await noSidewaysScroll(page);
  });

  test("import review, unsure: the start card fits, with the reason under the keyword", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("import-input").setInputFiles(saltMarshP40UnsurePdf);
    await page.getByTestId("review-flagged-279").click();
    await expect(page.getByTestId("review-start-reason-0")).toBeVisible();
    for (const id of ["review-start-keyword-0", "review-start-box-1", "review-start-otherwise"]) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    for (const index of [0, 1]) {
      const box = await page.getByTestId(`review-start-${index}`).locator(".dest-field").boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    await noSidewaysScroll(page);
  });
});
