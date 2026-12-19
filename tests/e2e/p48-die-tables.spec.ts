import { expect, test, type Page } from "@playwright/test";
import { P48_FIXTURE_URL } from "./support/fixture";

// P48: die tables that pick the way on, and keywords gained on arrival and on a choice line. Original Salt Marsh
// fixture text only (§480 to §488).

/** The next d6 faces the app rolls, in order. Set just before the action that rolls. */
async function nextFaces(page: Page, ...faces: number[]): Promise<void> {
  await page.evaluate((list) => {
    const queue = list.map((face) => (face - 0.5) / 6);
    Math.random = () => queue.shift() ?? 0.5;
  }, faces);
}

async function open(page: Page): Promise<void> {
  await page.goto(P48_FIXTURE_URL);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await expect(page.getByTestId("section-title")).toHaveText("The fork in the dyke");
}

async function go(page: Page, choice: string, title: string): Promise<void> {
  await page.getByTestId(`choice-${choice}`).click();
  await expect(page.getByTestId("section-title")).toHaveText(title);
}

/** Waits until the autosave after the last action is written. */
async function saved(page: Page, action: () => Promise<void>): Promise<void> {
  const before = await page.getByTestId("autosave").getAttribute("data-saved-count");
  await action();
  await expect(page.getByTestId("autosave")).not.toHaveAttribute("data-saved-count", before ?? "");
  await expect(page.getByTestId("autosave")).toHaveAttribute("data-phase", "saved");
}

async function rollTable(page: Page, faces: number[], how: "click" | "key" = "click"): Promise<void> {
  await nextFaces(page, ...faces);
  if (how === "key") await page.keyboard.press("r");
  else await page.getByTestId("die-table-btn").click();
  const total = faces.reduce((sum, face) => sum + face, 0);
  await expect(page.getByTestId("die-table-rolled")).toHaveText(faces.length === 2 ? `Rolled ${faces[0]} + ${faces[1]} = ${total}.` : `Rolled ${total}.`);
}

async function muted(page: Page, ids: string[], why: string): Promise<void> {
  for (const id of ids) {
    await expect(page.getByTestId(`choice-${id}`)).toBeDisabled();
    await expect(page.getByTestId(`choice-why-${id}`)).toHaveText(why);
  }
}

async function open_(page: Page, ids: string[]): Promise<void> {
  for (const id of ids) {
    await expect(page.getByTestId(`choice-${id}`)).toBeEnabled();
    await expect(page.getByTestId(`choice-why-${id}`)).toHaveCount(0);
  }
}

const SEVEN_UP = ["t-traps", "t-wall", "t-bank"];

for (const viewport of [
  { name: "desktop", width: 1280, height: 900 },
  { name: "phone", width: 390, height: 844 },
]) {
  test.describe(`P48 die tables (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("two dice: roll, Fortune re-roll moves the open ways, reload keeps the roll, Undo turn rewinds", async ({ page }) => {
      await open(page);
      await go(page, "tide", "The tide-flats");

      // Before the roll: no heading, the button first, every way muted, no Fortune row.
      const card = page.getByTestId("die-table");
      await expect(card).toHaveAttribute("aria-label", "Roll two dice");
      await expect(card.locator("h2, h3")).toHaveCount(0);
      const button = page.getByTestId("die-table-btn");
      await expect(button).toHaveText("Roll two dice (R)");
      await expect(button).toHaveCSS("height", "44px");
      // The space above the button matches the space at its left (padding plus border).
      const gap = await page.evaluate(() => {
        const box = document.querySelector('[data-testid="die-table"]')!.getBoundingClientRect();
        const btn = document.querySelector('[data-testid="die-table-btn"]')!.getBoundingClientRect();
        return { top: btn.top - box.top, left: btn.left - box.left };
      });
      expect(Math.abs(gap.top - gap.left)).toBeLessThan(1);
      await expect(page.getByTestId("die-table-reroll")).toHaveCount(0);
      await expect(page.getByTestId("die-table-note")).toHaveCount(0);
      await muted(page, ["t-low", ...SEVEN_UP], "Roll the dice first.");

      // R rolls: 2 + 3 = 5 opens 2–6 only.
      await rollTable(page, [2, 3], "key");
      await expect(button).toBeDisabled();
      await expect(page.getByTestId("die-table-note")).toHaveText("Select a die, then spend Fortune to re-roll it.");
      await expect(page.getByTestId("die-table-fortune")).toHaveText("Fortune 3 / 3");
      await expect(page.getByTestId("die-table-reroll")).toBeDisabled();
      // The rule, not the pixels (the CI font is wider and may wrap the label on a phone): at least 44px tall, and
      // exactly 44px when the label sits on one line.
      const reroll = page.getByTestId("die-table-reroll");
      await expect(reroll).toHaveCSS("min-height", "44px");
      const fit = await reroll.evaluate((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return { lines: new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size, height: node.getBoundingClientRect().height };
      });
      if (fit.lines === 1) expect(Math.round(fit.height)).toBe(44);
      else expect(fit.height).toBeGreaterThanOrEqual(44);
      await open_(page, ["t-low"]);
      await muted(page, SEVEN_UP, "Your roll was 5: these ways are for 7–12.");
      // R does nothing once rolled.
      await page.keyboard.press("r");
      await expect(page.getByTestId("die-table-rolled")).toHaveText("Rolled 2 + 3 = 5.");

      // The dice are 48px; click selects, click again deselects.
      const second = card.getByTestId("die-2");
      expect((await second.boundingBox())?.width).toBeCloseTo(48, 0);
      await second.click();
      await expect(second).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("die-table-reroll")).toBeEnabled();
      await second.click();
      await expect(second).toHaveAttribute("aria-pressed", "false");
      await expect(page.getByTestId("die-table-reroll")).toBeDisabled();

      if (viewport.name === "phone") {
        // Phone: the re-roll button is full width, the count underneath.
        const row = await page.evaluate(() => {
          const btn = document.querySelector('[data-testid="die-table-reroll"]')!.getBoundingClientRect();
          const count = document.querySelector('[data-testid="die-table-fortune"]')!.getBoundingClientRect();
          const parent = document.querySelector('[data-testid="die-table-reroll"]')!.parentElement!.getBoundingClientRect();
          return { btn: btn.width, parent: parent.width, below: count.top >= btn.bottom - 0.5 };
        });
        expect(Math.abs(row.btn - row.parent)).toBeLessThan(1);
        expect(row.below).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      }

      // Re-roll the 3 into a 6: 2 + 6 = 8 opens 7–12, Fortune 3 → 2, the selection clears.
      await second.click();
      await nextFaces(page, 6);
      await saved(page, () => page.getByTestId("die-table-reroll").click());
      await expect(page.getByTestId("die-table-rolled")).toHaveText("Rolled 2 + 6 = 8.");
      await expect(page.getByTestId("die-table-fortune")).toHaveText("Fortune 2 / 3");
      await expect(card.getByTestId("die-2")).toHaveAttribute("aria-pressed", "false");
      await muted(page, ["t-low"], "Your roll was 8: this way is for 2–6.");
      await open_(page, SEVEN_UP);

      // A reload keeps the roll and the spend.
      await page.reload();
      await expect(page.getByTestId("die-table-rolled")).toHaveText("Rolled 2 + 6 = 8.");
      await expect(page.getByTestId("die-table-fortune")).toHaveText("Fortune 2 / 3");
      await open_(page, SEVEN_UP);

      // Undo turn takes back the re-roll, then the roll.
      await page.getByTestId("undo").click();
      await expect(page.getByTestId("die-table-rolled")).toHaveText("Rolled 2 + 3 = 5.");
      await expect(page.getByTestId("die-table-fortune")).toHaveText("Fortune 3 / 3");
      await page.getByTestId("undo").click();
      await expect(page.getByTestId("die-table-rolled")).toHaveCount(0);
      await expect(page.getByTestId("die-table-btn")).toBeEnabled();
      await muted(page, ["t-low", ...SEVEN_UP], "Roll the dice first.");

      // Take a way on; a new visit starts unrolled.
      await rollTable(page, [5, 5]);
      await go(page, "t-wall", "The fork in the dyke");
      await go(page, "tide", "The tide-flats");
      await expect(page.getByTestId("die-table-rolled")).toHaveCount(0);
      await expect(page.getByTestId("die-table-btn")).toBeEnabled();
    });

    test("one die after an arrival keyword; Undo turn takes the keyword back", async ({ page }) => {
      await open(page);
      await expect(page.getByTestId("sheet-keyword-brine")).toHaveCount(0);
      await go(page, "stones", "The ring of grey stones");
      await expect(page.getByTestId("changed-here-line")).toHaveText("Changed here: Brine gained.");
      await expect(page.getByTestId("sheet-keyword-brine")).toHaveText("Brine");
      await expect(page.getByTestId("die-table")).toHaveAttribute("aria-label", "Roll one die");
      await expect(page.getByTestId("die-table-btn")).toHaveText("Roll one die (R)");
      await muted(page, ["s-1", "s-2", "s-3"], "Roll the die first.");
      await rollTable(page, [2]);
      await open_(page, ["s-1"]);
      await muted(page, ["s-2"], "Your roll was 2: this way is for 3–4.");
      await muted(page, ["s-3"], "Your roll was 2: this way is for 5–6.");
      await page.getByTestId("undo").click();
      await page.getByTestId("undo").click();
      await expect(page.getByTestId("section-title")).toHaveText("The fork in the dyke");
      await expect(page.getByTestId("sheet-keyword-brine")).toHaveCount(0);
    });

    test("a Talent test first, then the die; the die locks the test's Fortune re-roll", async ({ page }) => {
      await open(page);
      await go(page, "sink", "The sinking mire");
      await expect(page.getByTestId("changed-here-line")).toContainText("Talent −1");
      // Before the test: no die card; the ways wait for the test under "Or choose:".
      await expect(page.getByTestId("die-table")).toHaveCount(0);
      await expect(page.getByText("Or choose:", { exact: true })).toBeVisible();
      await muted(page, ["m-1", "m-2", "m-3"], "Test your Talent first.");
      // Fail the test (double 6): one more Talent lost; the die card appears and the heading goes.
      await nextFaces(page, 6, 6);
      await page.keyboard.press("r");
      await expect(page.getByTestId("die-table")).toBeVisible();
      await expect(page.getByText("Or choose:", { exact: true })).toHaveCount(0);
      await muted(page, ["m-1", "m-2", "m-3"], "Roll the die first.");
      await expect(page.getByTestId("test-rules-note")).toHaveText("Double 1 always passes · double 6 always fails. Select a die, then spend Fortune to re-roll it.");
      // The test can still be re-rolled with Fortune before the die.
      const testCard = page.getByRole("region", { name: "Skill test" });
      await expect(testCard).toContainText("The test failed. You lose 1 Talent: Talent 8 → 7.");
      await testCard.getByTestId("die-1").click();
      await expect(page.getByTestId("fortune-reroll")).toBeEnabled();
      await testCard.getByTestId("die-1").click();
      // R now rolls the destination die.
      await rollTable(page, [2], "key");
      await expect(page.getByTestId("test-rules-note")).toHaveText("Double 1 always passes · double 6 always fails.");
      // The test's dice are no longer buttons: they show the faces only.
      await expect(testCard.getByTestId("die-1")).toHaveCount(0);
      await expect(testCard.getByRole("img", { name: "Die showing 6" })).toHaveCount(2);
      await expect(page.getByTestId("fortune-reroll")).toBeDisabled();
      await open_(page, ["m-1"]);
      await muted(page, ["m-2"], "Your roll was 2: this way is for 3–4.");
      // Undo turn unlocks the test again.
      await page.getByTestId("undo").click();
      await expect(page.getByTestId("die-table-rolled")).toHaveCount(0);
      await expect(page.getByTestId("test-rules-note")).toContainText("Select a die, then spend Fortune to re-roll it.");
      await rollTable(page, [6]);
      await go(page, "m-3", "The shell bank");
    });

    test("a fight first, then the die; the heading goes once the die card shows", async ({ page }) => {
      await open(page);
      await go(page, "hut", "The netter's hut");
      await expect(page.getByTestId("die-table")).toHaveCount(0);
      await muted(page, ["n-1", "n-2", "n-3"], "Only after you win the fight.");
      await nextFaces(page, 2, 2);
      await page.getByTestId("roll-combat").click();
      await page.getByTestId("fight-continue").click();
      await expect(page.getByTestId("combat-won")).toHaveText("Won");
      await expect(page.getByTestId("die-table")).toBeVisible();
      await expect(page.getByText("Once you have won, choose:", { exact: true })).toHaveCount(0);
      await muted(page, ["n-1", "n-2", "n-3"], "Roll the die first.");
      await rollTable(page, [4]);
      await open_(page, ["n-2"]);
      await go(page, "n-2", "The eel traps");
    });

    test("a choice line grants its keyword once; Undo turn takes it back", async ({ page }) => {
      await open(page);
      await go(page, "heron", "The heron pool");
      await expect(page.getByTestId("die-table")).toHaveCount(0);
      await go(page, "h-learn", "The fork in the dyke");
      await expect(page.getByTestId("sheet-keyword-heron")).toHaveText("Heron");
      await go(page, "heron", "The heron pool");
      await go(page, "h-learn", "The fork in the dyke");
      await expect(page.getByTestId("sheet-keyword-heron")).toHaveCount(1);
      await page.getByTestId("undo").click();
      await page.getByTestId("undo").click();
      await expect(page.getByTestId("sheet-keyword-heron")).toHaveText("Heron");
      await page.getByTestId("undo").click();
      await page.getByTestId("undo").click();
      await expect(page.getByTestId("sheet-keyword-heron")).toHaveCount(0);
    });
  });
}
