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
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.getByTestId("choice-feather").evaluate((element) => element.scrollIntoView({ block: "start" }));
  await page.evaluate(() => window.scrollBy(0, -120));
  await page.screenshot({ path: `${SHOTS}/${name}` });
}

async function open(page: Page): Promise<void> {
  await page.goto(P44_FIXTURE_URL);
  await expect(page.getByTestId("section-title")).toHaveText("Packing for the marsh");
}

async function onlyOpen(page: Page, open: "feather" | "rope" | "neither"): Promise<void> {
  for (const choice of ["feather", "rope", "neither"]) {
    if (choice === open) await expect(page.getByTestId(`choice-${choice}`)).toBeEnabled();
    else await expect(page.getByTestId(`choice-${choice}`)).toBeDisabled();
  }
}

test("§443's chain: the feather alone opens only the first route; the others name the chain's checks", async ({ page }) => {
  await open(page);
  await go(page, "quay", "hall");
  await page.getByTestId("take-btn-feather").click();
  await page.getByTestId("take-btn-armband").click();
  await go(page, "on", "marsh", "lock");
  await onlyOpen(page, "feather");
  await expect(page.getByTestId("choice-why-rope")).toHaveText("You have the heron feather. Needs the rope.");
  await expect(page.getByTestId("choice-why-neither")).toHaveText("You have the heron feather.");
  await shot(page, "p45-phone-01-pendant-held.png");
});

test("§443's chain: the feather and the rope open only the first route", async ({ page }) => {
  await open(page);
  await go(page, "quay", "hall");
  await page.getByTestId("take-btn-feather").click();
  await page.getByTestId("take-btn-armband").click();
  await go(page, "on", "rope-walk");
  await page.getByTestId("take-btn-rope").click();
  await go(page, "quay", "marsh", "lock");
  await onlyOpen(page, "feather");
  await expect(page.getByTestId("choice-why-rope")).toHaveText("You have the heron feather.");
  await expect(page.getByTestId("choice-why-neither")).toHaveText("You have the heron feather and the rope.");
});

test("§443's chain: the rope alone opens only the second route", async ({ page }) => {
  await open(page);
  await go(page, "quay", "rope-walk");
  await page.getByTestId("take-btn-rope").click();
  await go(page, "quay", "marsh", "lock");
  await onlyOpen(page, "rope");
  await expect(page.getByTestId("choice-why-feather")).toHaveText("You don't have the heron feather.");
  await expect(page.getByTestId("choice-why-neither")).toHaveText("You have the rope.");
  await shot(page, "p45-phone-02-map-only.png");
});

test("§443's chain: neither held opens only the last route", async ({ page }) => {
  await open(page);
  await go(page, "quay", "marsh", "lock");
  await onlyOpen(page, "neither");
  await expect(page.getByTestId("choice-why-feather")).toHaveText("You don't have the heron feather.");
  await expect(page.getByTestId("choice-why-rope")).toHaveText("Needs the rope.");
  await shot(page, "p45-phone-03-neither-held.png");
});
