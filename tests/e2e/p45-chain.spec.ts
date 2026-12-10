import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { P44_FIXTURE_URL } from "./support/fixture";

// P45: a chain of item routes on the Salt Marsh fixture (§443): the feather, else the rope, else neither.
const SHOTS = process.env.P45_SHOTS;
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

async function go(page: Page, ...choices: string[]): Promise<void> {
  for (const choice of choices) {
    const before = await page.getByTestId("section-title").textContent();
    await page.getByTestId(`choice-${choice}`).click();
    await expect(page.getByTestId("section-title")).not.toHaveText(before ?? "");
  }
}

async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.getByTestId("choice-neither").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/${name}` });
}

async function open(page: Page): Promise<void> {
  await page.goto(P44_FIXTURE_URL);
  await expect(page.getByTestId("section-title")).toHaveText("Packing for the marsh");
}

test("§443's chain: the feather held opens only the first route and names it on the others", async ({ page }) => {
  await open(page);
  await go(page, "quay", "hall");
  await page.getByTestId("take-btn-feather").click();
  await page.getByTestId("take-btn-armband").click();
  await go(page, "on", "rope-walk");
  await page.getByTestId("take-btn-rope").click();
  await go(page, "quay", "marsh", "lock");
  await expect(page.getByTestId("choice-feather")).toBeEnabled();
  await expect(page.getByTestId("choice-rope")).toBeDisabled();
  await expect(page.getByTestId("choice-neither")).toBeDisabled();
  await expect(page.getByTestId("choice-why-rope")).toHaveText("You have the heron feather, so this route is for when you don't.");
  await expect(page.getByTestId("choice-why-neither")).toHaveText("You have the heron feather, so this route is for when you don't.");
  await shot(page, "p45-phone-01-pendant-held.png");
});

test("§443's chain: the rope alone opens only the second route; neither held opens only the last", async ({ page }) => {
  await open(page);
  await go(page, "quay", "marsh", "lock");
  await expect(page.getByTestId("choice-neither")).toBeEnabled();
  await expect(page.getByTestId("choice-why-feather")).toHaveText("You don't have the heron feather.");
  await expect(page.getByTestId("choice-why-rope")).toHaveText("You don't have the rope.");
  await go(page, "neither", "quay", "rope-walk");
  await page.getByTestId("take-btn-rope").click();
  await go(page, "quay", "marsh", "lock");
  await expect(page.getByTestId("choice-rope")).toBeEnabled();
  await expect(page.getByTestId("choice-feather")).toBeDisabled();
  await expect(page.getByTestId("choice-neither")).toBeDisabled();
  await expect(page.getByTestId("choice-why-neither")).toHaveText("You have the rope, so this route is for when you don't.");
  await shot(page, "p45-phone-02-map-only.png");
});
