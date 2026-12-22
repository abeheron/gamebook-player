import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { P44_FIXTURE_URL } from "./support/fixture";
import { saltMarshP44Pdf } from "./support/sample-import";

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

// P44, dev mode: after each test the flagged list is written where test runs are read.
test.afterEach(async ({ page }) => {
  const flags = await page.evaluate(() => localStorage.getItem("gb.devFlags")).catch(() => null);
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/dev-flags.json", flags ? JSON.stringify(JSON.parse(flags), null, 2) : "[]");
});

test("Items here: required Takes mute the way on; Make room drops, closes itself and the Take reopens", async ({ page }) => {
  await open(page);
  await go(page, "quay", "mill");
  await expect(page.getByTestId("items-here-title")).toHaveText("Items here");
  await expect(page.getByTestId("items-here-note")).toHaveText("Take every item the text gives you. Saved as you go. Undo turn takes it back.");
  await expect(page.getByTestId("choice-why-steps")).toHaveText("Take the item first.");
  await expect(page.getByTestId("take-riches-why")).toHaveText("Heavy items 6 of 6; taking the vault riches (heavy) would make 7. Drop 1 heavy first.");
  await page.getByTestId("take-btn-mirror").click();
  await expect(page.getByTestId("take-mirror-live")).toHaveText("You take the brass-framed mirror.");
  await expect(page.getByTestId("take-btn-mirror")).toHaveText("Take");
  await page.getByTestId("make-room-riches").click();
  await expect(page.getByTestId("make-room-title")).toHaveText("Make room for the vault riches");
  await expect(page.getByTestId("make-room-note")).toHaveText("Heavy items 6 of 6. Drop 1 heavy to make room.");
  await expect(page.getByTestId("make-room-cancel")).toBeVisible();
  await page.getByTestId("drop-lantern").click();
  await expect(page.getByTestId("make-room")).toHaveCount(0);
  await expect(page.getByTestId("take-riches-live").first()).toHaveText("You drop the lantern: Heavy items 6 → 5.");
  await expect(page.getByTestId("sheet-dropped")).toHaveText("Dropped: Lantern");
  await page.getByTestId("take-btn-riches").click();
  await expect(page.getByTestId("take-riches-live").nth(1)).toHaveText("You take the vault riches: Vault riches added (treasure, 50 gold, heavy). Heavy items 5 → 6.");
  await expect(page.getByTestId("choice-steps")).toBeEnabled();
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("take-btn-riches")).toHaveText("Take");
  await expect(page.getByTestId("choice-why-steps")).toHaveText("Take the item first.");
});

test("Items here: an optional find never blocks; the rope drags the egg; Pick up again is optional", async ({ page }) => {
  await open(page);
  await go(page, "quay", "hall");
  await expect(page.getByTestId("take-btn-pearl")).toBeEnabled();
  await page.getByTestId("take-btn-feather").click();
  await page.getByTestId("take-btn-armband").click();
  await expect(page.getByTestId("choice-on")).toBeEnabled();
  await go(page, "on", "rope-walk");
  await page.getByTestId("take-btn-rope").click();
  await go(page, "quay", "caves");
  await expect(page.getByTestId("take-egg-extra")).toHaveText("Your rope lets you drag it along. It doesn't count towards your heavy limit.");
  await page.getByTestId("take-btn-egg").click();
  await expect(page.getByTestId("changed-here-line")).toContainText("Marsh-wyrm egg handed to the wyrm.");
  await go(page, "shore", "on");
  await expect(page.getByTestId("pick-up-again")).toHaveCount(0);
  await expect(page.getByTestId("choice-shore")).toBeEnabled();
});

test("Pick up again lists what was dropped at the nest", async ({ page }) => {
  await open(page);
  await go(page, "quay", "caves");
  await expect(page.getByTestId("take-egg-why")).toContainText("Heavy items 6 of 6; taking the marsh-wyrm egg (heavy) would make 7.");
  await page.getByTestId("make-room-egg").click();
  await page.getByTestId("drop-barrel-of-salt").click();
  await page.getByTestId("take-btn-egg").click();
  await go(page, "shore", "on");
  await expect(page.getByTestId("pick-up-again-note")).toHaveText("You dropped these at §432.");
  await expect(page.getByTestId("choice-shore")).toBeEnabled();
});

test("Buy and sell here: Buy repeats, the muted chain, and the live line", async ({ page }) => {
  await open(page);
  await go(page, "quay", "stalls");
  await expect(page.getByTestId("pay-here-title")).toHaveText("Buy and sell here");
  await expect(page.getByTestId("pay-ration")).toHaveText("Buy");
  await page.getByTestId("pay-ration").click();
  await expect(page.getByTestId("offer-ration-paid")).toHaveText("You pay 5 gold and take a ration: Gold 12 → 7, Rations 1 → 2.");
  await expect(page.getByTestId("pay-ration")).toBeEnabled();
  await expect(page.getByTestId("offer-spear-why")).toContainText("You have 7 gold and need 25");
});

test("Eat here and the meal on arrival", async ({ page }) => {
  await open(page);
  await go(page, "quay", "hut");
  await expect(page.getByTestId("take-btn-ration")).toHaveText("Eat a ration");
  await expect(page.getByTestId("take-ration-why")).toHaveText("Vitality is already at its maximum, 3.");
  await go(page, "ready");
  await expect(page.getByTestId("changed-here-line")).toHaveText("Changed here: Gold +6, Rations −1.");
});

test("Item gates: the regular player sees the whole chain and no Flag this", async ({ page }) => {
  await open(page);
  await go(page, "quay", "marsh", "tinker");
  await expect(page.getByTestId("choice-why-charm")).toHaveText("You have 12 gold and need 50, and you have neither the glass of marsh-oil nor the heron feather.");
  await expect(page.getByTestId("choice-landing")).toBeEnabled();
  await expect(page.getByTestId("flag-charm")).toHaveCount(0);
  await expect(page.getByTestId("dev-bar")).toHaveCount(0);
});

test("Dev mode: Flag this opens every choice and is listed, downloaded and cleared", async ({ page }) => {
  await open(page, true);
  await expect(page.getByTestId("dev-bar")).toHaveText("Dev mode · Flagged problems (0) · Switched on by ?dev=1 in the address.");
  await page.evaluate(() => localStorage.removeItem("gb.devFlags"));
  await go(page, "quay", "marsh", "tinker");
  await page.getByTestId("flag-charm").click();
  await expect(page.getByTestId("choice-charm")).toBeEnabled();
  await expect(page.getByTestId("choice-short")).toBeEnabled();
  await expect(page.getByTestId("dev-flagged-line")).toHaveText(
    "Dev: Flagged: §417 needs 50 gold, glass of marsh-oil and heron feather. Every choice in this section is open for the test run, until you leave.",
  );
  await expect(page.getByTestId("dev-open-flags")).toHaveText("Flagged problems (1)");
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("gb.devFlags") ?? "[]"));
  expect(stored[0]).toMatchObject({ section: "417", choice: { to: "418" }, reason: "gold 12 of 50; glass of marsh-oil missing; heron feather missing" });
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("dev-open-flags")).toHaveText("Flagged problems (1)");
  await page.reload();
  await page.getByTestId("dev-open-flags").click();
  await expect(page.getByTestId("flag-entry")).toHaveCount(1);
  const download = page.waitForEvent("download");
  await page.getByTestId("flags-download").click();
  expect((await download).suggestedFilename()).toBe("flags.json");
  await page.getByTestId("flags-clear").click();
  await expect(page.getByTestId("flags-empty")).toBeVisible();
});

test("Weapon lost: fights at −1; dev mode flags the No weapon line for that fight only", async ({ page }) => {
  await open(page, true);
  await go(page, "quay", "far-bank");
  await expect(page.getByTestId("changed-here-line")).toHaveText(
    "Changed here: Weapon lost: One-handed weapon crossed off. You fight at −1 until you have a weapon again. Your shield stays.",
  );
  await go(page, "on");
  await expect(page.getByTestId("combat-formula")).toHaveText("2d6 ≤ Talent 9 − 1 = 8");
  await expect(page.getByTestId("combat-no-weapon")).toContainText("No weapon: −1 on every round until you have a weapon.");
  await page.getByTestId("flag-no-weapon").click();
  await expect(page.getByTestId("combat-formula")).toHaveText("2d6 ≤ Talent 9 = 9");
  await expect(page.getByTestId("combat-dev-flagged")).toHaveText("Dev: Flagged. This fight is played without the −1.");
});

test("§563's shape: the guards card; the way on waits until they are gone", async ({ page }) => {
  await open(page);
  await go(page, "quay", "causeway");
  await expect(page.getByTestId("deal-why")).toHaveText("You don't have a bow.");
  await expect(page.getByTestId("choice-why-gone")).toHaveText("The guards are still there. Clear them with the spell, the bow or the fight.");
  // P49: the stand-in box is now a real Fireball cast; this hero holds no Fireball spell.
  await expect(page.getByTestId("spell-cast-btn-fireball")).toBeDisabled();
  await expect(page.getByTestId("spell-cast-why-fireball")).toHaveText("You don't have a Fireball spell.");
  await expect(page.getByTestId("choice-gone")).toBeDisabled();
});

test("A lowered maximum: Make room first, then the choices open live", async ({ page }) => {
  await open(page);
  await go(page, "quay", "marsh", "fever");
  await expect(page.getByTestId("choice-why-ready")).toHaveText("Make room first. Heavy items 6 of 4; drop 2 heavy.");
  await page.getByTestId("section-make-room").click();
  await page.getByTestId("drop-barrel-of-salt").click();
  await expect(page.getByTestId("make-room")).toHaveCount(0);
  await expect(page.getByTestId("choice-ready")).toBeEnabled();
});

test("import review: the item lines, read-only, with no CHECK", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("import-input").setInputFiles(saltMarshP44Pdf);
  await expect(page.getByTestId("review")).toBeVisible();
  await expect(page.getByTestId("review-still")).toHaveText("0 to check");
  await expect(page.getByTestId("review-add")).toBeEnabled();
  await page.getByTestId("review-section-414").click();
  await expect(page.getByTestId("review-more-0")).toHaveText("Buy here: Eel pie (each), 4 gold, repeatable.");
  await expect(page.getByTestId("review-more-3")).toHaveText("Treasure sells here at its stated value.");
  await page.getByTestId("review-section-415").click();
  await expect(page.getByTestId("review-more-0")).toHaveText("Items here: Reed flute (treasure, 15 gold), required Take.");
  await expect(page.getByTestId("review-more-1")).toHaveText("Unsure: read from “you find” with no “take”, so taken as given.");
  await page.getByTestId("review-section-417").click();
  await expect(page.getByTestId("review-more-0")).toHaveText("Item route to §419: needs what it names.");
  await expect(page.getByTestId("review-more-1")).toHaveText("Item route to §420: when you don't hold it.");
});
