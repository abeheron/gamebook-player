import { expect, test, type Page } from "@playwright/test";
import { P39_FIXTURE_URL } from "./support/fixture";
import { saltMarshPdf } from "./support/sample-import";

/** The next d6 faces the app rolls, in order. Set just before the click that rolls. */
async function nextFaces(page: Page, ...faces: number[]): Promise<void> {
  await page.evaluate((list) => {
    const queue = list.map((face) => (face - 0.5) / 6);
    Math.random = () => queue.shift() ?? 0.5;
  }, faces);
}

async function openMarsh(page: Page): Promise<void> {
  await page.goto(P39_FIXTURE_URL);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await expect(page.getByTestId("section-title")).toHaveText("The salt-road");
}

async function go(page: Page, choice: string, title: string): Promise<void> {
  await page.getByTestId(`choice-${choice}`).click();
  await expect(page.getByTestId("section-title")).toHaveText(title);
}

async function saved(page: Page): Promise<void> {
  await expect(page.getByTestId("autosave")).toHaveAttribute("data-phase", "saved");
}

async function noSidewaysScroll(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
}

/** Character creation for an imported book: two skills and a weapon, then Begin. */
async function begin(page: Page): Promise<void> {
  await expect(page.getByTestId("creation")).toBeVisible();
  await page.getByTestId("create-skill-climbing").click();
  await page.getByTestId("create-skill-occult").click();
  await page.getByTestId("create-weapon-one-handed").click();
  await page.getByTestId("create-begin").click();
}

async function rollRound(page: Page, a: number, b: number): Promise<void> {
  await nextFaces(page, a, b);
  await page.getByTestId("roll-combat").click();
  await expect(page.getByTestId("combat-roll")).toBeVisible();
}

const muted = "rgb(92, 83, 72)";
const ok = "rgb(47, 107, 58)";
const MANUAL_BODY =
  "The app cannot run this section's rules yet. Follow the text above yourself, change your sheet below if it says to, then choose a way on. Every section the text mentions is open.";

test.describe("P39 desktop", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("§210 Manual: the kicker, the note, Adjust your sheet, and every option open", async ({ page }) => {
    await openMarsh(page);
    await go(page, "pump-tower", "The fallen stair");
    await expect(page.getByTestId("section-kicker")).toHaveText("§210 · Manual section");
    expect(await page.getByTestId("manual-tag").evaluate((node) => getComputedStyle(node).color)).toBe(muted);
    await expect(page.getByTestId("manual-note").locator("h2")).toHaveText("This section is played manually.");
    await expect(page.getByTestId("manual-note").locator("p")).toHaveText(MANUAL_BODY);
    await expect(page.getByTestId("adjust").locator("h2")).toHaveText("Adjust your sheet");
    await expect(page.getByTestId("adjust")).toContainText("Saved as you go. Undo turn takes back every change made here.");
    await expect(page.getByTestId("adjust-changed")).toHaveText("No changes here.");
    await expect(page.getByTestId("adjust-talent-value")).toHaveText("9");
    await expect(page.getByTestId("adjust-talent-raise")).toBeDisabled();
    await expect(page.getByTestId("adjust-talent-why")).toHaveText("Talent is at its maximum, 9.");
    await expect(page.getByTestId("adjust-vitality-why")).toHaveText("Vitality is at its maximum, 3.");
    await expect(page.getByTestId("adjust-gold-value")).toHaveText("10");
    await expect(page.getByTestId("adjust-gold-value")).toHaveAttribute("aria-label", "Gold");
    await expect(page.getByTestId("adjust-gold")).not.toContainText("gp");
    await expect(page.getByTestId("or-choose")).toHaveText("Choose:");
    for (const id of ["m1", "m2", "m3"]) await expect(page.getByTestId(`choice-${id}`)).toBeEnabled();
    await expect(page.getByTestId("choice-to-m2")).toHaveText("§212");
    // No test, fight or die helper on a Manual section.
    await expect(page.getByTestId("open-test")).toHaveCount(0);
    await expect(page.getByTestId("combat")).toHaveCount(0);
    for (const id of ["talent-lower", "talent-raise", "vitality-lower", "gold-lower", "gold-raise"]) {
      const box = await page.getByTestId(`adjust-${id}`).boundingBox();
      expect(box && box.height >= 44 && box.width >= 44).toBe(true);
    }
  });

  test("§210: one undo step per visit, Changed here survives a reload, and a second Undo turn goes back a section", async ({ page }) => {
    await openMarsh(page);
    await go(page, "pump-tower", "The fallen stair");
    await page.getByTestId("adjust-talent-lower").click();
    await expect(page.getByTestId("adjust-changed")).toHaveText("Changed here: Talent −1.");
    await expect(page.getByTestId("adjust-talent-raise")).toBeEnabled();
    await page.getByTestId("adjust-vitality-lower").click();
    await page.getByTestId("adjust-vitality-lower").click();
    await expect(page.getByTestId("adjust-changed")).toHaveText("Changed here: Talent −1, Vitality −2.");
    await expect(page.getByTestId("adjust-changed").locator("strong")).toHaveText("Talent −1, Vitality −2");
    await saved(page);
    await page.reload();
    await expect(page.getByTestId("adjust-changed")).toHaveText("Changed here: Talent −1, Vitality −2.");
    await page.getByTestId("undo").click();
    await expect(page.getByTestId("section-title")).toHaveText("The fallen stair");
    await expect(page.getByTestId("adjust-changed")).toHaveText("No changes here.");
    await expect(page.getByTestId("adjust-talent-value")).toHaveText("9");
    await expect(page.getByTestId("adjust-vitality-value")).toHaveText("3");
    await page.getByTestId("undo").click();
    await expect(page.getByTestId("section-title")).toHaveText("The salt-road");
  });

  test("§210: Changed here clears when the player leaves", async ({ page }) => {
    await openMarsh(page);
    await go(page, "pump-tower", "The fallen stair");
    await page.getByTestId("adjust-gold-raise").click();
    await expect(page.getByTestId("adjust-changed")).toHaveText("Changed here: Gold +1.");
    await go(page, "m1", "§211");
    await go(page, "back", "The salt-road");
    await go(page, "pump-tower", "The fallen stair");
    await expect(page.getByTestId("adjust-changed")).toHaveText("No changes here.");
    await expect(page.getByTestId("adjust-gold-value")).toHaveText("11");
  });

  test("§210: the muted − limits say why: Talent cannot go lower, You have no gold", async ({ page }) => {
    await openMarsh(page);
    await go(page, "pump-tower", "The fallen stair");
    for (let step = 0; step < 7; step += 1) await page.getByTestId("adjust-talent-lower").click();
    await expect(page.getByTestId("adjust-talent-value")).toHaveText("2");
    await expect(page.getByTestId("adjust-talent-lower")).toBeDisabled();
    await expect(page.getByTestId("adjust-talent-why")).toHaveText("Talent cannot go lower.");
    for (let step = 0; step < 10; step += 1) await page.getByTestId("adjust-gold-lower").click();
    await expect(page.getByTestId("adjust-gold-value")).toHaveText("0");
    await expect(page.getByTestId("adjust-gold-lower")).toBeDisabled();
    await expect(page.getByTestId("adjust-gold-why")).toHaveText("You have no gold.");
    await expect(page.getByTestId("adjust-changed")).toHaveText("Changed here: Talent −7, Gold −10.");
  });

  test("§220: the keyword line names Reed-mark and says whether the player has it; the option stays open", async ({ page }) => {
    await openMarsh(page);
    await go(page, "heron", "The watching heron");
    await expect(page.getByTestId("choice-hint-m2")).toHaveText("The text asks for the keyword Reed-mark. You do not have it.");
    await expect(page.getByTestId("choice-hint-m2").locator("strong")).toHaveText("Reed-mark");
    expect(await page.getByTestId("choice-hint-m2").evaluate((node) => getComputedStyle(node).color)).toBe(muted);
    await expect(page.getByTestId("choice-m2")).toBeEnabled();
    await expect(page.getByTestId("choice-hint-m1")).toHaveCount(0);
    await page.getByTestId("undo").click();
    await go(page, "heron-marked", "The watching heron");
    await expect(page.getByTestId("choice-hint-m2")).toHaveText("The text asks for the keyword Reed-mark. You have it.");
    expect(await page.getByTestId("choice-hint-m2").evaluate((node) => getComputedStyle(node).color)).toBe(ok);
    await page.getByTestId("adjust-talent-lower").click();
    await expect(page.getByTestId("adjust-changed")).toHaveText("Changed here: Talent −1.");
    await go(page, "m2", "§222");
    await expect(page.getByTestId("section-body")).toContainText("green stripe");
  });

  test("§230: Vitality to 0 by hand is game over; Undo turn brings the section back", async ({ page }) => {
    await openMarsh(page);
    await go(page, "rope-bridge", "The rotten bridge");
    await page.getByTestId("adjust-vitality-lower").click();
    await page.getByTestId("adjust-vitality-lower").click();
    await expect(page.getByTestId("adjust-changed")).toHaveText("Changed here: Vitality −2.");
    await page.getByTestId("adjust-vitality-lower").click();
    await expect(page.getByTestId("game-over-heading")).toHaveText("Game over");
    await expect(page.getByTestId("game-over-happened")).toHaveText("You fell at §230.");
    await expect(page.getByTestId("game-over-why")).toHaveText("Your Vitality is 0, so the adventure ends.");
    await expect(page.getByTestId("adjust")).toHaveCount(0);
    await saved(page);
    await page.reload();
    await expect(page.getByTestId("game-over-happened")).toHaveText("You fell at §230.");
    await page.getByTestId("undo").click();
    await expect(page.getByTestId("section-title")).toHaveText("The rotten bridge");
    await expect(page.getByTestId("adjust-vitality-value")).toHaveText("3");
  });

  test("§240: muted ways on before the win, a held win with Fortune, then a Won record and open ways on", async ({ page }) => {
    await openMarsh(page);
    await go(page, "fen-path", "The fen cat");
    await expect(page.getByTestId("combat-win-note")).toHaveText("Win → choose a way on. This fight has no losing section.");
    await expect(page.getByTestId("or-choose")).toHaveText("Once you have won, choose:");
    for (const id of ["east", "south", "west"]) {
      await expect(page.getByTestId(`choice-${id}`)).toBeDisabled();
      await expect(page.getByTestId(`choice-why-${id}`)).toHaveText("Only after you win the fight.");
    }
    await expect(page.getByTestId("combat-rounds-note")).toContainText("1 round at this passage's penalty.");
    // A muted way on takes no hover or pressed tint.
    const east = page.getByTestId("choice-east");
    const rest = await east.evaluate((node) => getComputedStyle(node).backgroundColor);
    await east.hover({ force: true });
    expect(await east.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe(rest);
    await page.mouse.down();
    expect(await east.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe(rest);
    await page.mouse.up();
    await rollRound(page, 3, 4);
    await expect(page.getByTestId("fight-continue")).toHaveText("Fight over → choose a way on");
    for (const id of ["east", "south", "west"]) await expect(page.getByTestId(`choice-why-${id}`)).toHaveText("Take the turn from this roll first.");
    // Fortune can still re-roll the selected die while the win is held.
    await page.getByTestId("die-2").click();
    await expect(page.getByTestId("fortune-reroll")).toBeEnabled();
    await nextFaces(page, 5);
    await page.getByTestId("fortune-reroll").click();
    await expect(page.getByTestId("combat-roll")).toHaveText("3 + 5 = 8. You hold.");
    await expect(page.getByTestId("fight-fortune-count")).toHaveText("Fortune 2 / 3");
    // A reload while the win is held goes back to before the last round.
    await saved(page);
    await page.reload();
    await expect(page.getByTestId("roll-combat")).toHaveText("Resolve round 1");
    await expect(page.getByTestId("choice-why-east")).toHaveText("Only after you win the fight.");
    await rollRound(page, 2, 2);
    await page.getByTestId("fight-continue").click();
    await expect(page.getByTestId("combat-won")).toHaveText("Won");
    await expect(page.getByTestId("combat-won-line")).toHaveText("You won. The ways on are below.");
    await expect(page.getByTestId("roll-combat")).toHaveCount(0);
    await expect(page.getByTestId("fight-continue")).toHaveCount(0);
    for (const id of ["east", "south", "west"]) await expect(page.getByTestId(`choice-${id}`)).toBeEnabled();
    await expect(page.getByTestId("choice-why-east")).toHaveCount(0);
    // Undo turn after taking the win goes back to before the last round.
    await page.getByTestId("undo").click();
    await expect(page.getByTestId("roll-combat")).toHaveText("Resolve round 1");
    await rollRound(page, 1, 2);
    await page.getByTestId("fight-continue").click();
    await go(page, "south", "§242");
    await expect(page.getByTestId("section-body")).toContainText("market boardwalk");
  });

  test("§250: the keyword bonus on a fight, with and without Salt-friend", async ({ page }) => {
    await openMarsh(page);
    await go(page, "wardens", "The reed-wardens");
    await expect(page.getByTestId("combat-formula")).toHaveText("2d6 ≤ Talent 9 − 3 = 6");
    await expect(page.getByTestId("combat-rounds-note")).toContainText("2 rounds at this passage's penalty.");
    await expect(page.getByTestId("combat-keyword-line")).toHaveText("The penalty is −2 with the keyword Salt-friend. You do not have it.");
    expect(await page.getByTestId("combat-keyword-line").evaluate((node) => getComputedStyle(node).color)).toBe(muted);
    await expect(page.getByTestId("choice-why-arch")).toHaveText("Only after you win the fight.");
    await page.getByTestId("undo").click();
    await go(page, "wardens-dog", "The reed-wardens");
    await expect(page.getByTestId("combat-formula")).toHaveText("2d6 ≤ Talent 9 − 3 + 1 Salt-friend = 7");
    await expect(page.getByTestId("combat-formula").locator("strong")).toHaveText("Salt-friend");
    await expect(page.getByTestId("combat-keyword-line")).toHaveText("The penalty is −2 with the keyword Salt-friend, which you have.");
    expect(await page.getByTestId("combat-keyword-line").evaluate((node) => getComputedStyle(node).color)).toBe(ok);
    // 3 + 4 = 7 holds at 7 with the keyword.
    await rollRound(page, 3, 4);
    await expect(page.getByTestId("combat-roll")).toHaveText("3 + 4 = 7. You hold.");
  });

  test("§260: the You won card under the closing text survives a reload; New game opens creation", async ({ page }) => {
    await openMarsh(page);
    await go(page, "beacon", "The beacon");
    await expect(page.getByTestId("section-body")).toContainText("The beacon on the headland takes the light");
    await expect(page.getByTestId("you-won-heading")).toHaveText("You won");
    await expect(page.getByTestId("you-won-happened")).toHaveText("You completed the adventure at §260.");
    await expect(page.getByTestId("you-won-why")).toHaveText("This section has no way on, so the adventure ends here.");
    await expect(page.getByTestId("you-won-laurel")).toBeVisible();
    await expect(page.getByTestId("game-over-skull")).toHaveCount(0);
    await expect(page.getByTestId("choices")).toHaveCount(0);
    await saved(page);
    await page.reload();
    await expect(page.getByTestId("you-won-heading")).toHaveText("You won");
    await expect(page.getByTestId("undo")).toBeEnabled();
    await page.getByTestId("you-won-library").click();
    await expect(page.getByTestId("library")).toBeVisible();
    await page.getByTestId("side-read").click();
    await page.getByTestId("you-won-new-game").click();
    await expect(page.getByTestId("create-begin")).toBeVisible();
  });

  test("back matter §270 is never offered as a choice", async ({ page }) => {
    await openMarsh(page);
    await expect(page.getByTestId("choices").locator(".to")).not.toContainText(["§270"]);
    const targets = await page.getByTestId("choices").locator(".to").allTextContents();
    expect(targets).not.toContain("§270");
  });

  test("the import review: tally, pills, the Manual note and How this section ends; then the book plays", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("import-input").setInputFiles(saltMarshPdf);
    await expect(page.getByTestId("review")).toBeVisible();
    await expect(page.getByTestId("review-tally")).toContainText("9 sections");
    await expect(page.getByTestId("review-manual")).toHaveText("2 play manually");
    await expect(page.getByTestId("review-still")).toHaveText("0 to check");
    await expect(page.getByTestId("review-flagged-pill-1")).toHaveText("Manual");
    await expect(page.getByTestId("review-flagged-pill-3")).toHaveText("Manual");
    await expect(page.getByTestId("review-flagged-pill-7")).toHaveText("Ending: You won");
    await expect(page.getByTestId("review-flagged-pill-8")).toHaveText("Back matter");
    await expect(page.getByTestId("review-flag-2")).toHaveCount(0);
    await expect(page.getByTestId("review-flag-4")).toHaveCount(0);
    await expect(page.getByTestId("review-manual-note")).toHaveText("2 sections will play manually. Correct one and mark it as checked to keep your wiring instead.");
    await expect(page.getByTestId("review-unavailable")).toHaveCount(0);
    await expect(page.getByTestId("review-add")).toBeEnabled();
    await page.getByTestId("review-section-4").click();
    await expect(page.getByTestId("review-fight")).toHaveValue("Marsh wolf");
    await page.getByTestId("review-section-7").click();
    await expect(page.getByTestId("review-ending").locator("legend")).toHaveText("§8 · How this section ends");
    await expect(page.getByTestId("review-ending-won")).toBeChecked();
    await expect(page.getByTestId("review-ending")).toContainText("You won (no way on; the adventure ends here)");
    await expect(page.getByTestId("review-ending")).toContainText("Not an ending (play it manually)");
    await page.getByTestId("review-ending-none").check();
    await expect(page.getByTestId("review-manual")).toHaveText("3 play manually");
    await expect(page.getByTestId("review-flagged-pill-7")).toHaveText("Manual");
    await page.getByTestId("review-ending-won").check();
    await page.getByTestId("review-section-8").click();
    await expect(page.getByTestId("review-back-matter")).toHaveText("Back matter: kept, never offered as a choice and never played.");
    // Mark as checked keeps the drafted wiring instead.
    await page.getByTestId("review-section-1").click();
    await page.getByTestId("review-mark").click();
    await expect(page.getByTestId("review-manual")).toHaveText("1 play manually");
    await expect(page.getByTestId("review-manual-note")).toHaveText("1 section will play manually. Correct it and mark it as checked to keep your wiring instead.");
    await page.getByTestId("review-add").click();
    await expect(page.getByTestId("library-book-the-salt-marsh-draft")).toBeVisible();
    await page.getByTestId("library-continue-the-salt-marsh-draft").click();
    await begin(page);
    await expect(page.getByTestId("section-body")).toContainText("The salt-road runs along the dyke");
    // §4 plays manually; §3 is a die-table fight whose win opens its choices.
    await page.getByTestId("choice-c3").click();
    await expect(page.getByTestId("section-kicker")).toHaveText("§4 · Manual section");
    await expect(page.getByTestId("choice-hint-c2")).toHaveText("The text asks for the keyword Reed-mark. You do not have it.");
    await page.getByTestId("choice-c3").click();
    // P48: the die table is rolled in the app once the fight is won, so the old by-hand footnote is gone and the
    // die card waits for the win.
    await expect(page.getByTestId("choices-footnote")).toHaveCount(0);
    await expect(page.getByTestId("die-table")).toHaveCount(0);
    // The name the draft set in capitals reads in sentence case; one round says "1 round".
    await expect(page.getByTestId("combat").locator("h2")).toHaveText("Marsh cat");
    await expect(page.getByTestId("combat-rounds-note")).toContainText("1 round at this passage's penalty.");
    await expect(page.getByTestId("or-choose")).toHaveText("Once you have won, choose:");
  });

  test("an imported Manual section keeps a destination held only in a field, with where it came from", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("import-input").setInputFiles(saltMarshPdf);
    await page.getByTestId("review-add").click();
    await page.getByTestId("library-continue-the-salt-marsh-draft").click();
    await begin(page);
    await page.getByTestId("choice-c1").click();
    await expect(page.getByTestId("section-kicker")).toHaveText("§2 · Manual section");
    await expect(page.getByTestId("choice-c1")).toContainText("Turn to §6.");
    await expect(page.getByTestId("choice-source-c1")).toHaveText("the way on after the fight");
    expect(await page.getByTestId("choice-source-c1").evaluate((node) => getComputedStyle(node).color)).toBe(muted);
    await expect(page.getByTestId("combat")).toHaveCount(0);
  });
});

test.describe("P39 at 390px", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("Manual: the kicker and Bookmark do not collide, names in a fixed 72px column, 44px controls, no sideways scroll", async ({ page }) => {
    await openMarsh(page);
    await go(page, "rope-bridge", "The rotten bridge");
    const kicker = await page.getByTestId("section-kicker").boundingBox();
    const bookmark = await page.getByTestId("bookmark").boundingBox();
    expect(kicker && bookmark && kicker.x + kicker.width <= bookmark.x).toBe(true);
    expect(bookmark && bookmark.height >= 44).toBe(true);
    const lowers = await Promise.all(["talent", "vitality", "gold"].map((id) => page.getByTestId(`adjust-${id}-lower`).boundingBox()));
    expect(new Set(lowers.map((box) => Math.round(box?.x ?? -1))).size).toBe(1);
    const names = await Promise.all(["talent", "vitality", "gold"].map((id) => page.locator(`#adjust-${id}-name`).boundingBox()));
    expect(names.every((box) => box && box.width <= 72)).toBe(true);
    for (const id of ["adjust-vitality-lower", "adjust-vitality-raise", "choice-m1", "choice-m2"]) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box && box.height >= 44).toBe(true);
    }
    await page.getByTestId("adjust-vitality-lower").click();
    await expect(page.getByTestId("adjust-changed")).toHaveText("Changed here: Vitality −1.");
    await noSidewaysScroll(page);
  });

  test("§240 held: full-width Fight over, Fortune with its count below, full-width destinations, no sideways scroll", async ({ page }) => {
    await openMarsh(page);
    await go(page, "fen-path", "The fen cat");
    await rollRound(page, 3, 4);
    const width = (await page.getByTestId("combat").boundingBox())?.width ?? 0;
    const go2 = await page.getByTestId("fight-continue").boundingBox();
    expect(go2 && go2.height >= 44 && go2.width >= width - 40).toBe(true);
    const fortune = await page.getByTestId("fortune-reroll").boundingBox();
    const count = await page.getByTestId("fight-fortune-count").boundingBox();
    expect(fortune && count && count.y >= fortune.y + fortune.height - 1 && Math.abs(count.x - fortune.x) < 2).toBe(true);
    const choice = await page.getByTestId("choice-east").boundingBox();
    expect(choice && choice.height >= 44 && choice.width >= 340).toBe(true);
    await noSidewaysScroll(page);
  });

  test("§260: New game and Library are full width and 44px; no sideways scroll", async ({ page }) => {
    await openMarsh(page);
    await go(page, "beacon", "The beacon");
    for (const id of ["you-won-new-game", "you-won-library"]) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box && box.height >= 44 && box.width >= 340).toBe(true);
    }
    await noSidewaysScroll(page);
  });
});
