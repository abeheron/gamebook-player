import { expect, test, type Page } from "@playwright/test";
import { P44_FIXTURE_URL } from "./support/fixture";

// PR #24 follow-up 1: Sue's screen fixes 1–5 and the either-or loss wording (Lose one since follow-up 2).

async function open(page: Page, dev = false): Promise<void> {
  await page.goto(dev ? `${P44_FIXTURE_URL}&dev=1` : P44_FIXTURE_URL);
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

test("Buy at the heavy limit: the muted row names both checks and has Make room, with the live line after a drop", async ({ page }) => {
  await open(page);
  await go(page, "quay", "stalls");
  await expect(page.getByTestId("offer-spear-why")).toContainText("You have 12 gold and need 25");
  await expect(page.getByTestId("offer-spear-why")).toContainText("heavy items 6 of 6; buying the short spear (heavy) would make 7. Drop 1 heavy first.");
  const button = page.getByTestId("make-room-spear");
  await expect(button).toHaveText("Make room");
  expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await button.click();
  await expect(page.getByTestId("make-room-title")).toHaveText("Make room for the short spear");
  await page.getByTestId("drop-barrel-of-salt").click();
  await expect(page.getByTestId("make-room")).toHaveCount(0);
  await expect(page.getByTestId("offer-spear-live")).toContainText("barrel of salt");
  // Gold is still short: the row keeps its gold reason and its Buy button, muted.
  await expect(page.getByTestId("pay-spear")).toBeDisabled();
});

test("The rope egg keeps its heavy tag; Eat here reads as the reference; the sheet's heavy dot is spaced", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("sheet-item-lantern")).toHaveText("Lantern · heavy");
  await go(page, "quay", "rope-walk");
  await page.getByTestId("take-btn-rope").click();
  await go(page, "quay", "caves");
  await expect(page.getByTestId("take-egg-tag")).toBeVisible();
  await expect(page.getByTestId("take-egg-extra")).toHaveText("Your rope lets you drag it along. It doesn't count towards your heavy limit.");
  await page.getByTestId("take-btn-egg").click();
  await go(page, "shore", "on", "shore", "hut");
  await expect(page.getByTestId("take-ration-name")).toHaveText("Eat a ration");
  await expect(page.getByTestId("take-ration-gives")).toHaveText("Restores 1 Vitality");
});

test("Lose one: the note until the player picks, then a greyed Lose and the live line with the count", async ({ page }) => {
  await open(page);
  await go(page, "quay", "marsh", "toll");
  await expect(page.getByTestId("lose-one-title")).toHaveText("Lose one");
  await expect(page.getByTestId("lose-one-note")).toHaveText("Pick one to lose.");
  await expect(page.getByTestId("take-btn-ration")).toHaveText("Lose");
  await expect(page.getByTestId("choice-why-gate")).toHaveText("Pick what you lose first.");
  await page.getByTestId("take-btn-ration").click();
  await expect(page.getByTestId("take-ration-live")).toHaveText("You lose a ration: Rations 1 → 0.");
  await expect(page.getByTestId("take-btn-ration")).toHaveText("Lose");
  await expect(page.getByTestId("take-btn-ration")).toBeDisabled();
  await expect(page.getByTestId("lose-one-note")).toHaveCount(0);
  await page.getByTestId("undo").click();
  await page.getByTestId("take-btn-gold").click();
  await expect(page.getByTestId("take-gold-live")).toHaveText("You lose a gold piece: Gold 12 → 11.");
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("Flagged problems: the whole entry shows with no height cap", async ({ page }) => {
    await open(page, true);
    await page.evaluate(() => localStorage.removeItem("gb.devFlags"));
    await go(page, "quay", "marsh", "tinker");
    await page.getByTestId("flag-charm").click();
    await page.getByTestId("dev-open-flags").click();
    const list = page.getByTestId("flagged-list");
    await expect(list).toBeVisible();
    expect(await list.evaluate((element) => getComputedStyle(element).maxHeight)).toBe("none");
    expect(await list.evaluate((element) => element.scrollHeight <= element.clientHeight + 1)).toBe(true);
    await expect(page.getByTestId("flag-entry")).toContainText("Barrel of salt");
  });

  test("Fight card: Flag this has a 44px hit area", async ({ page }) => {
    await open(page, true);
    await go(page, "quay", "far-bank", "on");
    const link = page.getByTestId("flag-no-weapon");
    expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(390);
  });
});
