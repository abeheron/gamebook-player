import { expect, test, type Page } from "@playwright/test";
import { P38_FIXTURE_URL } from "./support/fixture";

/** The next d6 faces the app rolls, in order. Set just before the click that rolls. */
async function nextFaces(page: Page, ...faces: number[]): Promise<void> {
  await page.evaluate((list) => {
    const queue = list.map((face) => (face - 0.5) / 6);
    Math.random = () => queue.shift() ?? 0.5;
  }, faces);
}

async function openMarsh(page: Page): Promise<void> {
  await page.goto(P38_FIXTURE_URL);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await expect(page.getByTestId("section-title")).toHaveText("The reeve’s landing");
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

async function takeReedMark(page: Page): Promise<void> {
  await go(page, "reed-cutter", "The reed-cutter’s cottage");
  await go(page, "take-mark", "The reeve’s landing");
}

async function takeFerryPass(page: Page): Promise<void> {
  await go(page, "ferry-keeper", "The ferry-keeper’s bell");
  await go(page, "take-pass", "The reeve’s landing");
}

async function noSidewaysScroll(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
}

const muted = "rgb(92, 83, 72)";
const ok = "rgb(47, 107, 58)";

test.describe("P38 desktop", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("§110: test options show Test Search where a turn shows §N, and nothing is open before a pick", async ({ page }) => {
    await openMarsh(page);
    await go(page, "drowned-gate", "The drowned gate");
    await expect(page.getByTestId("or-choose")).toHaveText("Choose:");
    await expect(page.getByTestId("choice-to-search-gatehouse")).toHaveText("Test Search");
    await expect(page.getByTestId("choice-to-climb-chain")).toHaveText("Test Climbing");
    await expect(page.getByTestId("choice-to-wade-sluice")).toHaveText("Test Swimming");
    await expect(page.getByTestId("choice-to-go-back")).toHaveText("§109");
    await expect(page.getByTestId("test-panel")).toHaveCount(0);
    for (const id of ["search-gatehouse", "climb-chain", "wade-sluice", "go-back"]) await expect(page.getByTestId(`choice-${id}`)).toBeEnabled();

    // Picking opens the compact card under that option, with Close until the roll.
    await page.getByTestId("choice-climb-chain").click();
    await expect(page.getByTestId("choice-climb-chain")).toHaveClass(/picked/);
    const card = page.getByTestId("test-panel");
    await expect(card).toBeVisible();
    const option = await page.getByTestId("choice-climb-chain").boundingBox();
    const cardBox = await card.boundingBox();
    expect(cardBox!.y).toBeGreaterThan(option!.y + option!.height - 1);
    await expect(card.locator("h2")).toHaveText("Test Climbing");
    await expect(page.getByTestId("test-formula")).toHaveText("2d6 ≤ Talent 9 − 2 Climbing = 7");
    await expect(page.getByTestId("destination-pass")).toHaveText("Pass → §112");
    await expect(page.getByTestId("destination-fail")).toHaveCount(0);
    await expect(page.getByTestId("test-hint")).toHaveText("If you fail, choose from the other options.");
    await expect(page.getByTestId("roll-test")).toHaveText("Roll 2d6 (R)");
    await expect(page.getByTestId("close-test")).toBeVisible();
    await expect(page.getByTestId("open-full-test")).toBeVisible();
    // Close backs out for free.
    await page.getByTestId("close-test").click();
    await expect(page.getByTestId("test-panel")).toHaveCount(0);
    await expect(page.getByTestId("choice-climb-chain")).toBeEnabled();
    await expect(page.getByTestId("choice-climb-chain")).not.toHaveClass(/picked/);
  });

  test("§110: a failed launched test mutes that option with a reason; Fortune and the other options still work", async ({ page }) => {
    await openMarsh(page);
    await go(page, "drowned-gate", "The drowned gate");
    await page.getByTestId("choice-climb-chain").click();
    await roll(page, 5, 6);
    await expect(page.getByTestId("test-result")).toHaveText("5 + 6 = 11. Climbing −2. Fail.");
    await expect(page.getByTestId("choice-climb-chain")).toBeDisabled();
    await expect(page.getByTestId("choice-why-climb-chain")).toHaveText("You failed this test.");
    await expect(page.getByTestId("test-panel")).toBeVisible();
    await expect(page.getByTestId("destination-pass")).toBeDisabled();
    await expect(page.getByTestId("test-hint")).toHaveText("The test failed. Choose another option.");
    await expect(page.getByTestId("close-test")).toHaveCount(0);
    for (const id of ["search-gatehouse", "wade-sluice", "go-back"]) await expect(page.getByTestId(`choice-${id}`)).toBeEnabled();

    // The held roll survives a reload.
    await page.reload();
    await expect(page.getByTestId("test-result")).toHaveText("5 + 6 = 11. Climbing −2. Fail.");
    await expect(page.getByTestId("choice-why-climb-chain")).toHaveText("You failed this test.");

    // Fortune re-rolls the held die; a pass opens Pass → §112.
    await page.getByTestId("die-2").click();
    await nextFaces(page, 1);
    await page.getByTestId("fortune-reroll").click();
    await expect(page.getByTestId("test-result")).toHaveText("5 + 1 = 6. Climbing −2. Pass.");
    await expect(page.getByTestId("fortune-count")).toHaveText("Fortune 2 / 3");
    await expect(page.getByTestId("destination-pass")).toBeEnabled();
    await expect(page.getByTestId("choice-climb-chain")).toBeEnabled();
    await expect(page.getByTestId("choice-why-go-back")).toHaveText("Take the turn from this roll first.");
    await page.getByTestId("destination-pass").click();
    await expect(page.getByTestId("section-title")).toHaveText("§112");
  });

  test("§110: starting another test settles the failed one, and a stated fail turns at once", async ({ page }) => {
    await openMarsh(page);
    await go(page, "drowned-gate", "The drowned gate");
    await page.getByTestId("choice-climb-chain").click();
    await roll(page, 5, 6);
    await page.getByTestId("choice-wade-sluice").click();
    await expect(page.getByTestId("choice-why-climb-chain")).toHaveText("You failed this test.");
    await expect(page.getByTestId("test-panel").locator("h2")).toHaveText("Test Swimming");
    await expect(page.getByTestId("destination-fail")).toHaveText("Fail → §114");
    await roll(page, 6, 5);
    await expect(page.getByTestId("destination-fail")).toBeEnabled();
    await page.getByTestId("destination-fail").click();
    await expect(page.getByTestId("section-title")).toHaveText("§114");
    // Coming back is a fresh attempt.
    await go(page, "back", "The reeve’s landing");
    await go(page, "drowned-gate", "The drowned gate");
    await expect(page.getByTestId("choice-climb-chain")).toBeEnabled();
  });

  test("§115: the way out stays muted until both tests have failed", async ({ page }) => {
    await openMarsh(page);
    await go(page, "pilot-hut", "The empty pilot-hut");
    await expect(page.getByTestId("choice-ferry-rope")).toBeDisabled();
    await expect(page.getByTestId("choice-why-ferry-rope")).toHaveText("Only after both tests have failed.");
    await page.getByTestId("choice-follow-footprints").click();
    // R rolls the open card, as its button says.
    await nextFaces(page, 4, 5);
    await page.keyboard.press("r");
    await expect(page.getByTestId("test-result")).not.toHaveText("Rolling…");
    await expect(page.getByTestId("test-result")).toHaveText("4 + 5 = 9. Tracking −2. Fail.");
    await expect(page.getByTestId("choice-why-ferry-rope")).toHaveText("Only after both tests have failed.");
    await page.getByTestId("choice-search-locker").click();
    await roll(page, 6, 6);
    await expect(page.getByTestId("choice-ferry-rope")).toBeEnabled();
    await expect(page.getByTestId("choice-why-ferry-rope")).toHaveCount(0);
    await expect(page.getByTestId("choice-why-follow-footprints")).toHaveText("You failed this test.");
    await page.getByTestId("choice-ferry-rope").click();
    await expect(page.getByTestId("section-title")).toHaveText("§117");
  });

  test("§120: Test with pre-selects Search, switches until the roll, then locks and names the skill", async ({ page }) => {
    await openMarsh(page);
    await go(page, "warded-chest", "The warded chest");
    const card = page.getByTestId("test-panel");
    await expect(card.locator("h2")).toHaveText("Test Larceny or Search");
    await expect(page.getByTestId("test-with")).toContainText("Test with");
    await expect(page.getByTestId("test-with-larceny")).toHaveText("Larceny −2");
    await expect(page.getByTestId("test-with-search")).toHaveText("Search +2");
    await expect(page.getByTestId("test-with-search")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("test-formula")).toHaveText("2d6 ≤ Talent 9 + 2 Search = 11");
    await page.getByTestId("test-with-larceny").click();
    await expect(page.getByTestId("test-formula")).toHaveText("2d6 ≤ Talent 9 − 2 Larceny = 7");
    await roll(page, 4, 5);
    await expect(page.getByTestId("test-result")).toHaveText("4 + 5 = 9. Larceny −2. Fail.");
    await expect(page.getByTestId("test-with-larceny")).toBeDisabled();
    await expect(page.getByTestId("test-with-search")).toBeDisabled();
    await expect(page.getByTestId("test-with-search")).toHaveClass(/dim/);
    await expect(page.getByTestId("test-rolled-with")).toHaveText("Rolled with Larceny. The skill is fixed once the dice are rolled.");
    await expect(page.getByTestId("destination-fail")).toBeEnabled();
    await expect(page.getByTestId("choice-why-leave-chest")).toHaveText("Take the turn from this roll first.");
    // The pick is stored with the held roll: a reload keeps Larceny and its target.
    await page.reload();
    await expect(page.getByTestId("test-formula")).toHaveText("2d6 ≤ Talent 9 − 2 Larceny = 7");
    await expect(page.getByTestId("test-with-larceny")).toHaveAttribute("aria-pressed", "true");
    // Fortune keeps the same skill: 4 + 3 = 7 passes with Larceny's 7.
    await page.getByTestId("die-2").click();
    await nextFaces(page, 3);
    await page.getByTestId("fortune-reroll").click();
    await expect(page.getByTestId("test-result")).toHaveText("4 + 3 = 7. Larceny −2. Pass.");
    // Undo turn rewinds the roll and the pick.
    await page.getByTestId("undo").click();
    await page.getByTestId("undo").click();
    await expect(page.getByTestId("test-with-search")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("test-with-search")).toBeEnabled();
  });

  test("§130: a keyword bonus is a bold term with a held line, or a muted line without it", async ({ page }) => {
    await openMarsh(page);
    await go(page, "glyph-wall", "The glyph wall");
    await expect(page.getByTestId("test-formula")).toHaveText("2d6 ≤ Talent 9 + 2 Linguistics = 11");
    const line = page.getByTestId("test-keyword-line");
    await expect(line).toHaveText("A +1 bonus applies with the keyword Reed-mark. You do not have it.");
    await expect(line).toHaveCSS("color", muted);
    await expect(line.locator("strong")).toHaveText("Reed-mark");
    await go(page, "follow-bank", "§133");
    await go(page, "back", "The reeve’s landing");
    await takeReedMark(page);
    await go(page, "glyph-wall", "The glyph wall");
    await expect(page.getByTestId("test-formula")).toHaveText("2d6 ≤ Talent 9 + 2 Linguistics + 1 Reed-mark = 12");
    await expect(page.getByTestId("test-formula").locator("strong")).toHaveText("Reed-mark");
    await expect(line).toHaveText("+1 for the keyword Reed-mark, which you have.");
    await expect(line).toHaveCSS("color", ok);
    await roll(page, 6, 6 - 1);
    await expect(page.getByTestId("test-result")).toHaveText("6 + 5 = 11. Linguistics +2, Reed-mark +1. Pass.");
  });

  test("§140: two of three keyword bonuses stack in the target", async ({ page }) => {
    await openMarsh(page);
    await takeReedMark(page);
    await takeFerryPass(page);
    await go(page, "ferry-folk", "The ferry-folk’s bargain");
    await page.getByTestId("open-test").click();
    await expect(page.getByTestId("test-formula")).toHaveText("2d6 ≤ Talent 9 − 2 Diplomacy + 1 Reed-mark + 1 Ferry-pass = 9");
    const lines = page.getByTestId("test-keyword-line");
    await expect(lines).toHaveText([
      "+1 for the keyword Reed-mark, which you have.",
      "+1 for the keyword Ferry-pass, which you have.",
      "A +1 bonus applies with the keyword Salt-friend. You do not have it.",
    ]);
    await expect(lines.nth(0)).toHaveAttribute("data-held", "true");
    await expect(lines.nth(2)).toHaveAttribute("data-held", "false");
    await expect(page.getByTestId("destination-pass")).toHaveText("Pass → §141");
    await expect(page.getByTestId("destination-fail")).toHaveText("Fail → §142");
  });

  test("§150: an either-skill launched test, and Test & fight shows the open test or where to pick one", async ({ page }) => {
    await openMarsh(page);
    await takeReedMark(page);
    await go(page, "strongbox", "The reeve’s strongbox");
    await expect(page.getByTestId("choice-to-work-box")).toHaveText("Test Larceny or Search");
    await page.getByTestId("side-test").click();
    await expect(page.getByTestId("test-pick-hint")).toHaveText("Pick one of this section’s tests in Read to roll it.");
    await page.getByTestId("side-read").click();
    await page.getByTestId("choice-read-seal").click();
    await expect(page.getByTestId("test-formula")).toHaveText("2d6 ≤ Talent 9 + 2 Linguistics + 1 Reed-mark = 12");
    await page.getByTestId("choice-work-box").click();
    await expect(page.getByTestId("test-panel")).toHaveCount(1);
    await expect(page.getByTestId("test-with-search")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("test-formula")).toHaveText("2d6 ≤ Talent 9 + 2 Search = 11");
    await expect(page.getByTestId("test-hint")).toHaveText("If you fail, choose from the other options.");
    await page.getByTestId("open-full-test").click();
    await expect(page.getByTestId("test-full")).toBeVisible();
    await expect(page.getByTestId("test-full").locator("h2")).toHaveText("Test Larceny or Search");
    await page.getByTestId("test-with-larceny").click();
    await page.getByTestId("view-back").click();
    await expect(page.getByTestId("test-formula")).toHaveText("2d6 ≤ Talent 9 − 2 Larceny = 7");
  });
});

test.describe("P38 at 390px", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("full-width controls, Fortune count under the re-roll button, and no sideways scroll", async ({ page }) => {
    await openMarsh(page);
    await go(page, "warded-chest", "The warded chest");
    await noSidewaysScroll(page);
    const card = (await page.getByTestId("test-panel").boundingBox())!;
    const seg = (await page.getByTestId("test-with").locator(".seg").boundingBox())!;
    expect(seg.width).toBeGreaterThan(card.width - 40);
    for (const id of ["test-with-larceny", "test-with-search", "roll-test", "destination-pass", "destination-fail", "fortune-reroll", "open-full-test"]) {
      const box = (await page.getByTestId(id).boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      if (!id.startsWith("test-with")) expect(box.width).toBeGreaterThan(card.width - 40);
    }
    const reroll = (await page.getByTestId("fortune-reroll").boundingBox())!;
    const count = (await page.getByTestId("fortune-count").boundingBox())!;
    expect(count.y).toBeGreaterThanOrEqual(reroll.y + reroll.height - 1);
    await page.getByTestId("test-with-larceny").click();
    await roll(page, 4, 5);
    await noSidewaysScroll(page);

    await page.getByTestId("undo").click();
    await go(page, "leave-chest", "§123");
    await go(page, "back", "The reeve’s landing");
    await takeReedMark(page);
    await takeFerryPass(page);
    await go(page, "ferry-folk", "The ferry-folk’s bargain");
    await page.getByTestId("open-test").click();
    await expect(page.getByTestId("test-keyword-line")).toHaveCount(3);
    await noSidewaysScroll(page);

    await page.getByTestId("close-test").click();
    await page.goto(P38_FIXTURE_URL);
    await expect(page.getByTestId("section-title")).toHaveText("The ferry-folk’s bargain");
  });

  test("a launched test card: Close and Full test are full width, and nothing scrolls sideways", async ({ page }) => {
    await openMarsh(page);
    await go(page, "drowned-gate", "The drowned gate");
    await noSidewaysScroll(page);
    await page.getByTestId("choice-climb-chain").click();
    const card = (await page.getByTestId("test-panel").boundingBox())!;
    for (const id of ["close-test", "open-full-test", "roll-test"]) {
      const box = (await page.getByTestId(id).boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThan(card.width - 40);
    }
    await roll(page, 5, 6);
    await expect(page.getByTestId("choice-why-climb-chain")).toHaveText("You failed this test.");
    await noSidewaysScroll(page);
  });
});

/** P38: each formula term is on one line, keyword names never break, and "= N" shares a line with the term before it. */
async function formulaWrapsBetweenTerms(page: Page): Promise<number> {
  const layout = await page.getByTestId("test-formula").evaluate((formula) => {
    const terms = [...formula.querySelectorAll<HTMLElement>("[data-testid='test-formula-term']")];
    return {
      // Line boxes a term spans: the distinct tops of its fragments.
      rects: terms.map((term) => new Set([...term.getClientRects()].map((rect) => Math.round(rect.top))).size),
      tops: terms.map((term) => Math.round(term.getBoundingClientRect().top)),
      strong: [...formula.querySelectorAll("strong")].map((name) => new Set([...name.getClientRects()].map((rect) => Math.round(rect.top))).size),
      last: terms.at(-1)?.textContent ?? "",
    };
  });
  expect(layout.rects.every((count) => count === 1)).toBe(true);
  expect(layout.strong.every((count) => count === 1)).toBe(true);
  expect(layout.last).toMatch(/^= \d+$/);
  expect(layout.tops.at(-1)).toBe(layout.tops.at(-2));
  return new Set(layout.tops).size;
}

/** §160 at the given faces: the hero's Vitality 3 takes the fail's 3-point Wound. */
async function jumpTheGap(page: Page, a: number, b: number): Promise<void> {
  await go(page, "east-boardwalk", "The broken boardwalk");
  await page.getByTestId("choice-jump-gap").click();
  await roll(page, a, b);
}

async function heldAtZero(page: Page, canReroll = true): Promise<void> {
  await expect(page.getByTestId("test-result")).toHaveClass(/bad/);
  await expect(page.getByTestId("game-over")).toHaveCount(0);
  await expect(page.getByTestId("section-title")).toHaveText("The broken boardwalk");
  await expect(page.getByTestId("sheet-stat-vitality")).toHaveText("0");
  const take = page.getByTestId("destination-fail");
  await expect(take).toHaveText("Fail · The adventure ends");
  await expect(take).toBeEnabled();
  await expect(page.getByTestId("test-hint")).toHaveText(
    canReroll ? "The Wound takes your Vitality to 0. Spend Fortune to re-roll, or take the result." : "The Wound takes your Vitality to 0. Take the result.",
  );
  // The other options wait for the result.
  await expect(page.getByTestId("choice-turn-back")).toBeDisabled();
}

test.describe("P38 formula wrap", () => {
  test("desktop §140 with Reed-mark and Ferry-pass: the total stays with its term", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openMarsh(page);
    await takeReedMark(page);
    await takeFerryPass(page);
    await go(page, "ferry-folk", "The ferry-folk’s bargain");
    await page.getByTestId("open-test").click();
    await expect(page.getByTestId("test-formula")).toHaveText("2d6 ≤ Talent 9 − 2 Diplomacy + 1 Reed-mark + 1 Ferry-pass = 9");
    await formulaWrapsBetweenTerms(page);
  });

  test("390px §130 without Reed-mark, and §140 with two keywords: whole names, no lone total", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openMarsh(page);
    await go(page, "glyph-wall", "The glyph wall");
    await expect(page.getByTestId("test-formula")).toHaveText("2d6 ≤ Talent 9 + 2 Linguistics = 11");
    await formulaWrapsBetweenTerms(page);
    await noSidewaysScroll(page);
    await go(page, "follow-bank", "§133");
    await go(page, "back", "The reeve’s landing");
    await takeReedMark(page);
    await takeFerryPass(page);
    await go(page, "ferry-folk", "The ferry-folk’s bargain");
    await page.getByTestId("open-test").click();
    // Narrow enough to wrap: it breaks between terms only.
    expect(await formulaWrapsBetweenTerms(page)).toBeGreaterThan(1);
    await noSidewaysScroll(page);
  });
});

test.describe("P38 a launched test's Wound to 0", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("held at 0 with Fortune offered, then game over once the result is taken; Undo turn rewinds", async ({ page }) => {
    await openMarsh(page);
    await jumpTheGap(page, 6, 5);
    await heldAtZero(page);
    // Fortune is not blocked.
    await page.getByTestId("die-1").click();
    await expect(page.getByTestId("fortune-reroll")).toBeEnabled();
    await page.getByTestId("die-1").click();
    // Taking the result spends no Fortune.
    await page.getByTestId("destination-fail").click();
    const card = page.getByTestId("game-over");
    await expect(card).toBeVisible();
    await expect(card.getByRole("heading", { name: "Game over" })).toBeVisible();
    await expect(page.getByTestId("game-over-happened")).toHaveText("You fell at §160.");
    await expect(page.getByTestId("game-over-why")).toHaveText("A Wound took your Vitality to 0, so the adventure ends.");
    await expect(page.getByTestId("test-panel")).toHaveCount(0);
    await expect(page.getByTestId("section-title")).toHaveCount(0);
    await expect(page.getByTestId("choice-turn-back")).toHaveCount(0);
    await expect(page.getByTestId("sheet-stat-vitality")).toHaveText("0");
    await expect(page.getByTestId("sheet-stat-fortune")).toHaveText("3");
    // A reload keeps the game over.
    await page.goto(P38_FIXTURE_URL);
    await expect(page.getByTestId("game-over-happened")).toHaveText("You fell at §160.");
    // Undo turn brings back the held roll first, then the moment before it.
    await page.getByTestId("undo").click();
    await expect(page.getByTestId("game-over")).toHaveCount(0);
    await heldAtZero(page);
    await page.getByTestId("undo").click();
    await expect(page.getByTestId("test-panel")).toHaveCount(0);
    await expect(page.getByTestId("sheet-stat-vitality")).toHaveText("3");
    await expect(page.getByTestId("choice-turn-back")).toBeEnabled();
  });

  test("a Fortune re-roll that turns the fail into a pass takes the Wound back", async ({ page }) => {
    await openMarsh(page);
    await jumpTheGap(page, 6, 5);
    await heldAtZero(page);
    await page.getByTestId("die-1").click();
    await nextFaces(page, 1);
    await page.getByTestId("fortune-reroll").click();
    await expect(page.getByTestId("test-result")).toHaveClass(/ok/);
    await expect(page.getByTestId("sheet-stat-vitality")).toHaveText("3");
    await expect(page.getByTestId("sheet-stat-fortune")).toHaveText("2");
    await expect(page.getByTestId("game-over")).toHaveCount(0);
    await page.getByTestId("destination-pass").click();
    await expect(page.getByTestId("section-title")).toHaveText("§161");
  });

  test("with Fortune spent down, the line says Take the result", async ({ page }) => {
    await openMarsh(page);
    await jumpTheGap(page, 6, 6);
    for (let spend = 0; spend < 3; spend += 1) {
      await page.getByTestId("die-1").click();
      await nextFaces(page, 6);
      await page.getByTestId("fortune-reroll").click();
      await expect(page.getByTestId("test-result")).toHaveClass(/bad/);
    }
    await expect(page.getByTestId("sheet-stat-fortune")).toHaveText("0");
    await heldAtZero(page, false);
    await page.getByTestId("destination-fail").click();
    await expect(page.getByTestId("game-over-happened")).toHaveText("You fell at §160.");
  });
});
