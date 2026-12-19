import { expect, test, type Page } from "@playwright/test";
import { P47_FIXTURE_URL } from "./support/fixture";
import { expectedRowWidth } from "./support/row-width";

// P47: Roll one die, select it and spend Fortune to re-roll it, then Apply the matching case. Original Salt Marsh
// fixture text only (§471, the bramble patch).

/** The next d6 faces the app rolls, in order. Set just before the action that rolls. */
async function nextFaces(page: Page, ...faces: number[]): Promise<void> {
  await page.evaluate((list) => {
    const queue = list.map((face) => (face - 0.5) / 6);
    Math.random = () => queue.shift() ?? 0.5;
  }, faces);
}

async function open(page: Page): Promise<void> {
  await page.goto(P47_FIXTURE_URL);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await expect(page.getByTestId("section-title")).toHaveText("The orchard wall");
}

async function go(page: Page, choice: string, title: string): Promise<void> {
  await page.getByTestId(`choice-${choice}`).click();
  await expect(page.getByTestId("section-title")).toHaveText(title);
}

/** Runs an action, then waits until the autosave after it is written. */
async function saved(page: Page, action: () => Promise<void>): Promise<void> {
  const before = await page.getByTestId("autosave").getAttribute("data-saved-count");
  await action();
  await expect(page.getByTestId("autosave")).not.toHaveAttribute("data-saved-count", before ?? "");
  await expect(page.getByTestId("autosave")).toHaveAttribute("data-phase", "saved");
}

async function roll(page: Page, face: number, how: "click" | "key" = "click"): Promise<void> {
  await nextFaces(page, face);
  if (how === "key") await page.keyboard.press("r");
  else await page.getByTestId("die-roll-btn").click();
  await expect(page.getByTestId("die-rolled")).toHaveText(`Rolled ${face}.`);
}

async function reroll(page: Page, face: number): Promise<void> {
  await page.getByTestId("die-1").click();
  await expect(page.getByTestId("die-1")).toHaveAttribute("aria-pressed", "true");
  await nextFaces(page, face);
  await page.getByTestId("die-roll-reroll").click();
  await expect(page.getByTestId("die-rolled")).toHaveText(`Rolled ${face}.`);
}

const WAYS = ["dyke", "wall", "hawthorn"];

async function waysMuted(page: Page, why: string | null): Promise<void> {
  for (const id of WAYS) {
    if (why === null) {
      await expect(page.getByTestId(`choice-${id}`)).toBeEnabled();
      await expect(page.getByTestId(`choice-why-${id}`)).toHaveCount(0);
    } else {
      await expect(page.getByTestId(`choice-${id}`)).toBeDisabled();
      await expect(page.getByTestId(`choice-why-${id}`)).toHaveText(why);
    }
  }
}

/** The two Apply buttons: one width (the widest row label, rounded up, at least 64px), 44px tall, one right edge. */
async function sharedWidth(page: Page): Promise<number> {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const expected = await expectedRowWidth(page);
  expect(expected).toBeGreaterThanOrEqual(64);
  const boxes = await page.$$eval(".take-row > .btn, .pay-row .btn, .room-row .btn", (buttons) =>
    buttons.filter((b) => b.getClientRects().length > 0).map((b) => {
      const box = b.getBoundingClientRect();
      return { width: Math.round(box.width * 100) / 100, height: Math.round(box.height), right: Math.round(box.right) };
    }),
  );
  expect(boxes).toHaveLength(2);
  expect(new Set(boxes.map((box) => box.width))).toEqual(new Set([expected]));
  expect(new Set(boxes.map((box) => box.height))).toEqual(new Set([44]));
  expect(new Set(boxes.map((box) => box.right)).size).toBe(1);
  return expected;
}

async function noSidewaysScroll(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
}

/** A disabled Apply is a ghost button: transparent, a 1px line outline, half opacity. */
async function ghostDisabled(page: Page, id: string): Promise<void> {
  const button = page.getByTestId(id);
  await expect(button).toBeDisabled();
  await expect(button).toHaveText("Apply");
  await expect(button).toHaveClass(/\bghost\b/);
  await expect(button).toHaveCSS("opacity", "0.5");
  await expect(button).toHaveCSS("border-top-width", "1px");
  const colours = await page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.color = "var(--line)";
    document.body.append(probe);
    const line = getComputedStyle(probe).color;
    probe.remove();
    return line;
  });
  await expect(button).toHaveCSS("border-top-color", colours);
}

const talent = (page: Page) => page.getByTestId("sheet-stat-talent");
const vitality = (page: Page) => page.getByTestId("sheet-stat-vitality");
const fortune = (page: Page) => page.getByTestId("sheet-stat-fortune");

for (const viewport of [
  { name: "desktop", width: 1280, height: 900 },
  { name: "phone", width: 390, height: 844 },
]) {
  test.describe(`P47 ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("before roll, rolled, re-rolled with Fortune, applied: the way on opens", async ({ page }) => {
      await open(page);
      await go(page, "ditch", "The cold ditch");
      await go(page, "back-wall", "The orchard wall");
      await go(page, "brambles", "The bramble patch");
      await expect(vitality(page)).toHaveText("2");

      // Before the roll: both Apply disabled, no Fortune row, the way on muted.
      const card = page.getByTestId("die-roll");
      // The card has no heading of its own; its name is the aria-label, and it starts with the roll button.
      await expect(card).toHaveAttribute("aria-label", "Roll one die");
      await expect(card.locator("h2")).toHaveCount(0);
      await expect(page.getByTestId("die-roll-btn")).toHaveText("Roll one die (R)");
      await expect(page.getByTestId("die-roll-btn")).toBeEnabled();
      await expect(page.getByTestId("die-roll-btn")).toHaveCSS("height", "44px");
      await expect(page.getByTestId("die-case-0")).toContainText("1–3");
      await expect(page.getByTestId("die-case-0-gives")).toHaveText("Sour berry · Talent −1");
      await expect(page.getByTestId("die-case-1")).toContainText("4–6");
      await expect(page.getByTestId("die-case-1-gives")).toHaveText("Sweet berry · Vitality +1");
      await ghostDisabled(page, "die-apply-0");
      await ghostDisabled(page, "die-apply-1");
      await expect(page.getByTestId("die-roll-reroll")).toHaveCount(0);
      await expect(page.getByTestId("die-roll-note")).toHaveCount(0);
      await expect(page.getByTestId("not-applied")).toHaveCount(0);
      await expect(page.getByTestId("die-rolled")).toHaveCount(0);
      await waysMuted(page, "Roll and apply the berry result first.");
      // The passage keeps its rule sentence.
      await expect(page.getByTestId("section-body")).toContainText("If you roll 1-3, you pluck a sour one");
      const width = await sharedWidth(page);
      test.info().annotations.push({ type: "row width", description: `${viewport.name}: ${width}px` });
      await noSidewaysScroll(page);

      // Rolled 2: the 1–3 Apply opens; the roll button is greyed; the Fortune row appears.
      await roll(page, 2);
      await expect(page.getByTestId("die-roll-btn")).toBeDisabled();
      await expect(page.getByTestId("die-roll-btn")).toHaveClass(/\bghost\b/);
      await expect(page.getByTestId("die-roll-note")).toHaveText("Select a die, then spend Fortune to re-roll it.");
      await expect(page.getByTestId("die-1")).toHaveCSS("width", "48px");
      await expect(page.getByTestId("die-roll-reroll")).toHaveText("Spend 1 Fortune: re-roll selected die");
      await expect(page.getByTestId("die-roll-reroll")).toHaveClass(/\bghost\b/);
      await expect(page.getByTestId("die-roll-reroll")).toBeDisabled();
      await expect(page.getByTestId("die-roll-fortune")).toHaveText("Fortune 3 / 3");
      await expect(page.getByTestId("die-apply-0")).toBeEnabled();
      await expect(page.getByTestId("die-apply-0")).not.toHaveClass(/\bghost\b/);
      await ghostDisabled(page, "die-apply-1");
      await waysMuted(page, "Apply the berry result first.");
      // Select and deselect, then select again.
      await page.getByTestId("die-1").click();
      await expect(page.getByTestId("die-roll-reroll")).toBeEnabled();
      await page.getByTestId("die-1").click();
      await expect(page.getByTestId("die-roll-reroll")).toBeDisabled();
      if (viewport.name === "phone") {
        // The test card's phone rule: the re-roll button full width, the count under it.
        const button = await page.getByTestId("die-roll-reroll").boundingBox();
        const count = await page.getByTestId("die-roll-fortune").boundingBox();
        const row = await page.getByTestId("die-case-0").boundingBox();
        expect(Math.round(button!.width)).toBe(Math.round(row!.width));
        expect(count!.y).toBeGreaterThanOrEqual(button!.y + button!.height);
      }
      await sharedWidth(page);
      await noSidewaysScroll(page);

      // Re-rolled to 5: 1 Fortune spent, the 4–6 Apply opens instead.
      await reroll(page, 5);
      await expect(fortune(page)).toContainText("2");
      await expect(page.getByTestId("die-roll-fortune")).toHaveText("Fortune 2 / 3");
      await expect(page.getByTestId("die-1")).toHaveAttribute("aria-pressed", "false");
      await expect(page.getByTestId("die-roll-reroll")).toBeDisabled();
      await ghostDisabled(page, "die-apply-0");
      await expect(page.getByTestId("die-apply-1")).toBeEnabled();
      await waysMuted(page, "Apply the berry result first.");

      // Applied: the live line, the used Apply keeps its label, greyed; everything on the card is settled.
      await page.getByTestId("die-apply-1").click();
      await expect(page.getByTestId("die-case-1-live")).toHaveText("You plucked a sweet berry. You gain 1 Vitality: Vitality 2 → 3.");
      await expect(page.getByTestId("die-case-1-live").locator("strong")).toHaveText("Vitality 2 → 3");
      await expect(page.getByTestId("die-case-0-live")).toHaveCount(0);
      await expect(vitality(page)).toHaveText("3");
      await ghostDisabled(page, "die-apply-1");
      await ghostDisabled(page, "die-apply-0");
      await expect(page.getByTestId("die-roll-btn")).toBeDisabled();
      await expect(page.getByTestId("die-roll-reroll")).toBeDisabled();
      // The die is no longer a button: it shows the face and cannot be selected.
      await expect(page.getByTestId("die-1")).toHaveCount(0);
      await expect(page.getByTestId("die-roll-dice").getByRole("img")).toHaveAttribute("aria-label", "Die showing 5");
      await waysMuted(page, null);
      await sharedWidth(page);
      await noSidewaysScroll(page);

      // Undo turn rewinds Apply, then the re-roll, then the roll.
      await page.getByTestId("undo").click();
      await expect(vitality(page)).toHaveText("2");
      await expect(page.getByTestId("die-case-1-live")).toHaveCount(0);
      await expect(page.getByTestId("die-apply-1")).toBeEnabled();
      await waysMuted(page, "Apply the berry result first.");
      await page.getByTestId("undo").click();
      await expect(page.getByTestId("die-rolled")).toHaveText("Rolled 2.");
      await expect(fortune(page)).toContainText("3");
      await expect(page.getByTestId("die-apply-0")).toBeEnabled();
      await page.getByTestId("undo").click();
      await expect(page.getByTestId("die-rolled")).toHaveCount(0);
      await expect(page.getByTestId("die-roll-btn")).toBeEnabled();
      await waysMuted(page, "Roll and apply the berry result first.");
    });

    test("R rolls; a reload keeps the roll and the result; a new visit starts unrolled", async ({ page }) => {
      await open(page);
      await go(page, "brambles", "The bramble patch");
      // Ctrl+R style chords never roll.
      await nextFaces(page, 3);
      await page.keyboard.press("Alt+r");
      await expect(page.getByTestId("die-rolled")).toHaveCount(0);
      await saved(page, () => roll(page, 3, "key"));
      // A second R does nothing: the roll button is disabled.
      await page.keyboard.press("r");
      await expect(page.getByTestId("die-rolled")).toHaveText("Rolled 3.");
      await expect(fortune(page)).toContainText("3");

      await page.reload();
      await expect(page.getByTestId("section-title")).toHaveText("The bramble patch");
      await expect(page.getByTestId("die-rolled")).toHaveText("Rolled 3.");
      await expect(page.getByTestId("die-apply-0")).toBeEnabled();
      await saved(page, () => page.getByTestId("die-apply-0").click());
      await expect(page.getByTestId("die-case-0-live")).toHaveText("You plucked a sour berry. You lose 1 Talent: Talent 9 → 8.");
      await expect(talent(page)).toHaveText("8");

      await page.reload();
      await expect(page.getByTestId("die-case-0-live")).toHaveText("You plucked a sour berry. You lose 1 Talent: Talent 9 → 8.");
      await waysMuted(page, null);

      await go(page, "wall", "The orchard wall");
      await go(page, "brambles", "The bramble patch");
      await expect(page.getByTestId("die-rolled")).toHaveCount(0);
      await expect(page.getByTestId("die-roll-btn")).toBeEnabled();
      await waysMuted(page, "Roll and apply the berry result first.");
    });

    test("at the Talent floor and the Vitality maximum the line says the stat stays", async ({ page }) => {
      await open(page);
      await go(page, "reeds", "The fever-reeds");
      await expect(talent(page)).toHaveText("2");
      await go(page, "back-wall", "The orchard wall");
      await go(page, "brambles", "The bramble patch");
      await roll(page, 1);
      await page.getByTestId("die-apply-0").click();
      await expect(page.getByTestId("die-case-0-live")).toHaveText("You plucked a sour berry. Talent stays at 2, the lowest it can go.");
      await expect(talent(page)).toHaveText("2");

      await go(page, "wall", "The orchard wall");
      await go(page, "brambles", "The bramble patch");
      await roll(page, 6);
      await page.getByTestId("die-apply-1").click();
      await expect(page.getByTestId("die-case-1-live")).toHaveText("You plucked a sweet berry. Vitality stays at 3, its maximum.");
    });

    test("the re-roll is disabled at Fortune 0", async ({ page }) => {
      await open(page);
      await go(page, "brambles", "The bramble patch");
      await roll(page, 1);
      for (const face of [2, 3, 1]) await reroll(page, face);
      await expect(page.getByTestId("die-roll-fortune")).toHaveText("Fortune 0 / 3");
      await page.getByTestId("die-1").click();
      await expect(page.getByTestId("die-roll-reroll")).toBeDisabled();
    });
  });
}
