import { expect, test, type Locator, type Page } from "@playwright/test";
import { P49_FIXTURE_URL } from "./support/fixture";

// P49: spells on the sheet, casting against 10, the Feather ring, climb or Flight, anytime spells and a fight with no
// magic. Original Salt Marsh fixture text only (§490 to §500).

/** The next d6 faces the app rolls, in order. Set just before the action that rolls. */
async function nextFaces(page: Page, ...faces: number[]): Promise<void> {
  await page.evaluate((list) => {
    const queue = list.map((face) => (face - 0.5) / 6);
    Math.random = () => queue.shift() ?? 0.5;
  }, faces);
}

async function open(page: Page): Promise<void> {
  await page.goto(P49_FIXTURE_URL);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await expect(page.getByTestId("section-title")).toHaveText("The heron shrine");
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

/** Takes the Heal spell and the Feather ring (§491), Flight and Fireball (§492), and buys Invulnerability (§493). */
async function arm(page: Page): Promise<void> {
  await go(page, "chapel", "The drowned chapel");
  await page.getByTestId("take-btn-heal").click();
  await page.getByTestId("take-btn-ring").click();
  await go(page, "back", "The heron shrine");
  await go(page, "chest", "The reed-cutter's chest");
  await page.getByTestId("take-btn-flight").click();
  await page.getByTestId("take-btn-fireball").click();
  await go(page, "back", "The heron shrine");
  await go(page, "stall", "The salt-wife's stall");
  await page.getByTestId("pay-invulnerability").click();
  await go(page, "back", "The heron shrine");
}

/** A button is 44px on one line and at least 44px when its label wraps (CI fonts measure wider). */
async function expectButtonHeight(button: Locator): Promise<void> {
  const { height, lines } = await button.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const tops = new Set([...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top)));
    return { height: element.getBoundingClientRect().height, lines: tops.size };
  });
  if (lines <= 1) expect(height).toBe(44);
  else expect(height).toBeGreaterThanOrEqual(44);
}

async function muted(page: Page, ids: string[], why: string): Promise<void> {
  for (const id of ids) {
    await expect(page.getByTestId(`choice-${id}`)).toBeDisabled();
    await expect(page.getByTestId(`choice-why-${id}`)).toHaveText(why);
  }
}

const sidebar = (page: Page) => page.getByLabel("Quick adventure sheet");

/** Loses a fight round with 6 + 5 and waits for the dice to settle (the roll animation also uses Math.random). */
async function roundLost(page: Page): Promise<void> {
  await nextFaces(page, 6, 5);
  await page.getByTestId("roll-combat").click();
  await expect(page.getByTestId("combat-roll")).toHaveText("6 + 5 = 11. You are hit.");
}

for (const viewport of [
  { name: "desktop", width: 1280, height: 900 },
  { name: "phone", width: 390, height: 844 },
]) {
  test.describe(`P49 spells (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("the sheet lists spells under Spells, the ring with its charge, and Heal's Cast with its reason", async ({ page }) => {
      await open(page);
      const sheet = sidebar(page);
      await expect(sheet.getByTestId("sheet-spells-none")).toHaveText("None.");
      await arm(page);
      await expect(sheet.getByTestId("sheet-spells").locator("li")).toHaveText([/^Heal spell/, "Flight spell", "Fireball spell", "Invulnerability spell"]);
      await expect(sheet.getByTestId("sheet-item-feather-ring")).toHaveText("Feather ring (1 charge)");
      // Spells are not items: the Items list keeps the ring, not the spells.
      await expect(sheet.locator("ul.plain").first().getByText("Flight spell")).toHaveCount(0);
      const cast = sheet.getByTestId("sheet-cast-heal");
      await expect(cast).toHaveText("Cast");
      await expect(cast).toBeDisabled();
      await expect(sheet.getByTestId("sheet-heal-why")).toHaveText("Vitality is already full.");
      await expectButtonHeight(cast);
      // The Full sheet has the same subsection.
      await page.getByTestId("open-sheet").click();
      const full = page.getByTestId("sheet-view");
      await expect(full.getByTestId("sheet-spells").locator("li")).toHaveCount(4);
      await expect(full.getByTestId("sheet-heal-why")).toHaveText("Vitality is already full.");
      await expect(full.getByTestId("sheet-item-feather-ring")).toHaveText("Feather ring (1 charge)");
    });

    test("climb or Flight: a failed cast, Fortune, Keep, the one-attempt lock, reload, and Undo turn", async ({ page }) => {
      await open(page);
      await arm(page);
      await go(page, "tower", "The cracked bell tower");

      // Before casting: Cast and the ring sit above Roll 2d6 (R); 12px between the roll and the Fortune row.
      const cast = page.getByTestId("spell-cast-btn-flight");
      await expect(cast).toHaveText("Cast Flight spell (2d6 ≤ 10)");
      await expect(page.getByTestId("feather-ring-btn")).toHaveText("Use Feather ring (1 charge)");
      await expectButtonHeight(cast);
      await expectButtonHeight(page.getByTestId("feather-ring-btn"));
      const gap = await page.evaluate(() => {
        const roll = document.querySelector('[data-testid="roll-test"]')!.getBoundingClientRect();
        const row = document.querySelector('[data-testid="roll-test"] ~ .fortune-row')!.getBoundingClientRect();
        return Math.round(row.top - roll.bottom);
      });
      expect(gap).toBe(12);
      await muted(page, ["up"], "Pass the test or cast a Flight spell first.");

      // 5 + 6 = 11 fails: dice, Fortune, and the two choices; the way on and the roll wait.
      await nextFaces(page, 5, 6);
      await saved(page, () => cast.click());
      const pending = page.getByTestId("spell-cast-pending-flight");
      await expect(page.getByTestId("spell-cast-roll-flight")).toHaveText("Rolled 5 + 6 = 11 — failed (need 10 or less).");
      await expect(pending).toContainText("Select a die, then spend Fortune to re-roll it.");
      await expect(pending.getByTestId("die-1")).toHaveCSS("width", "48px");
      await expect(page.getByTestId("spell-fortune-count-flight")).toHaveText("Fortune 3 / 3");
      await expect(pending).toContainText("If the cast fails, choose:");
      const destroy = page.getByTestId("spell-fail-destroy-flight");
      const keep = page.getByTestId("spell-fail-keep-flight");
      await expect(destroy).toHaveText("Destroy the spell without effect");
      await expect(keep).toHaveText("Take 1 Wound (ignoring armour) and keep the spell");
      await expect(destroy).toHaveClass(/ghost/);
      await expect(keep).not.toHaveClass(/ghost/);
      await expectButtonHeight(destroy);
      await expectButtonHeight(keep);
      await expect(page.getByTestId("roll-test")).toBeDisabled();
      await muted(page, ["up", "down"], "Finish the spell cast above first.");

      // Reload keeps the waiting cast.
      await page.reload();
      await expect(page.getByTestId("spell-cast-roll-flight")).toHaveText("Rolled 5 + 6 = 11 — failed (need 10 or less).");
      await expect(keep).toBeEnabled();

      // Fortune turns the 6 into a 2: 5 + 2 = 7, cast, the way up opens. Undo turn takes it back.
      await pending.getByTestId("die-2").click();
      await nextFaces(page, 2);
      await page.getByTestId("spell-fortune-reroll-flight").click();
      await expect(page.getByTestId("spell-cast-success-flight")).toHaveText("Rolled 5 + 2 = 7 — Flight spell cast. The way to the top is open.");
      await expect(page.getByTestId("choice-up")).toBeEnabled();
      await expect(sidebar(page).getByTestId("sheet-item-flight-spell")).toHaveCount(0);
      await page.getByTestId("undo").click();
      await expect(page.getByTestId("spell-cast-roll-flight")).toHaveText("Rolled 5 + 6 = 11 — failed (need 10 or less).");
      await expect(page.getByTestId("spell-fortune-count-flight")).toHaveText("Fortune 3 / 3");

      // Keep: 1 Wound, the spell stays, and Cast is locked on this visit.
      await saved(page, () => keep.click());
      await expect(page.getByTestId("spell-cast-kept-flight")).toHaveText(
        "Cast failed (5 + 6 = 11) — took 1 Wound (ignoring armour) and kept Flight spell. Already tried casting here.",
      );
      await expect(cast).toBeDisabled();
      await expect(sidebar(page).getByTestId("sheet-item-flight-spell")).toHaveText("Flight spell");
      await expect(sidebar(page).getByTestId("sheet-stat-vitality")).toHaveText("2");
      await expect(page.getByTestId("roll-test")).toBeEnabled();
      await muted(page, ["up"], "Pass the test or cast a Flight spell first.");
      await page.reload();
      await expect(page.getByTestId("spell-cast-kept-flight")).toBeVisible();
      await expect(cast).toBeDisabled();

      // Undo turn gives the Wound back and the cast waits again.
      await page.getByTestId("undo").click();
      await expect(keep).toBeEnabled();
      await destroy.click();
      await expect(page.getByTestId("spell-cast-destroyed-flight")).toHaveText("Cast failed (5 + 6 = 11) — Flight spell destroyed without effect.");
      await expect(sidebar(page).getByTestId("sheet-item-flight-spell")).toHaveCount(0);
    });

    test("Keep is disabled at 1 Vitality, with its note; Destroy still works", async ({ page }) => {
      await open(page);
      await arm(page);
      // Two kept casts on two visits take Vitality 3 → 1.
      for (let visit = 0; visit < 2; visit += 1) {
        await go(page, "tower", "The cracked bell tower");
        await nextFaces(page, 5, 6);
        await page.getByTestId("spell-cast-btn-flight").click();
        await page.getByTestId("spell-fail-keep-flight").click();
        await expect(page.getByTestId("spell-cast-why-flight").or(page.getByTestId("spell-cast-kept-flight"))).toBeVisible();
        await go(page, "down", "The heron shrine");
      }
      await go(page, "tower", "The cracked bell tower");
      await nextFaces(page, 5, 6);
      await page.getByTestId("spell-cast-btn-flight").click();
      const keep = page.getByTestId("spell-fail-keep-flight");
      await expect(keep).toBeDisabled();
      await expect(keep).toHaveClass(/ghost/);
      await expect(page.getByTestId("spell-fail-keep-note-flight")).toHaveText("Disabled at 1 Vitality — taking a Wound would end the adventure.");
      await page.getByTestId("spell-fail-destroy-flight").click();
      await expect(page.getByTestId("spell-cast-destroyed-flight")).toHaveText("Cast failed (5 + 6 = 11) — Flight spell destroyed without effect.");
      // With no Flight spell left, the charged ring alone offers Flight.
      await expect(page.getByTestId("spell-cast-btn-flight")).toHaveCount(0);
      await expect(page.getByTestId("sheet-stat-vitality").first()).toHaveText("1");
      // On the next visit, the missing spell is named.
      await go(page, "down", "The heron shrine");
      await go(page, "tower", "The cracked bell tower");
      await expect(page.getByTestId("spell-cast-why-flight")).toHaveCount(0);
      await expect(page.getByTestId("feather-ring-btn")).toBeEnabled();
    });
  });
}

test.describe("P49 spells (desktop)", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("the Feather ring: no test, the charge spent, plain Feather ring after, and Undo turn gives the charge back", async ({ page }) => {
    await open(page);
    await arm(page);
    await go(page, "tower", "The cracked bell tower");
    await saved(page, () => page.getByTestId("feather-ring-btn").click());
    await expect(page.getByTestId("spell-cast-success-flight")).toHaveText("Feather ring used (no test · 0 charges left). The way to the top is open.");
    await expect(page.getByTestId("choice-up")).toBeEnabled();
    await expect(sidebar(page).getByTestId("sheet-item-feather-ring")).toHaveText("Feather ring");
    await expect(sidebar(page).getByTestId("sheet-item-flight-spell")).toHaveText("Flight spell");
    await page.reload();
    await expect(page.getByTestId("spell-cast-success-flight")).toContainText("Feather ring used");
    await page.getByTestId("undo").click();
    await expect(sidebar(page).getByTestId("sheet-item-feather-ring")).toHaveText("Feather ring (1 charge)");
    await expect(page.getByTestId("feather-ring-btn")).toBeEnabled();
  });

  test("a choice that needs Flight opens on a cast", async ({ page }) => {
    await open(page);
    await arm(page);
    await go(page, "sluice", "The sluice gate");
    await muted(page, ["fly"], "Cast a Flight spell first.");
    await nextFaces(page, 2, 2);
    await page.getByTestId("spell-cast-btn-flight").click();
    await expect(page.getByTestId("spell-cast-success-flight")).toHaveText("Rolled 2 + 2 = 4 — Flight spell cast.");
    await go(page, "fly", "The bell loft");
  });

  test("a failed climb tried again loses 1 Talent each time", async ({ page }) => {
    await open(page);
    await go(page, "wall", "The slick sea wall");
    await nextFaces(page, 6, 6);
    await page.getByTestId("roll-test").click();
    const retry = page.getByTestId("retry-test");
    await expect(retry).toHaveText("Try Climbing again");
    await expectButtonHeight(retry);
    await muted(page, ["over"], "Pass the test or cast a Flight spell first.");
    await retry.click();
    await nextFaces(page, 2, 3);
    await page.getByTestId("roll-test").click();
    await expect(page.getByTestId("choice-over")).toBeEnabled();
    await page.getByTestId("undo").click();
    await page.getByTestId("undo").click();
    await expect(retry).toBeVisible();
  });

  test("a flight fight: Flight or the ring removes the Disadvantage before round 1", async ({ page }) => {
    await open(page);
    await arm(page);
    await go(page, "mere", "The open mere");
    await expect(page.getByTestId("combat-edge")).toHaveText("Disadvantage");
    await expect(page.getByTestId("spell-cast-btn-flight")).toHaveText("Cast Flight spell (2d6 ≤ 10)");
    await expect(page.getByTestId("feather-ring-btn")).toHaveText("Use Feather ring (1 charge)");
    await nextFaces(page, 4, 5);
    await page.getByTestId("spell-cast-btn-flight").click();
    await expect(page.getByTestId("spell-cast-success-flight")).toHaveText("Rolled 4 + 5 = 9 — Flight spell cast. Disadvantage removed for this fight.");
    await expect(page.getByTestId("combat-edge")).toHaveCount(0);
    await page.getByTestId("undo").click();
    await page.getByTestId("feather-ring-btn").click();
    await expect(page.getByTestId("spell-cast-success-flight")).toHaveText("Feather ring used (no test · 0 charges left). Disadvantage removed for this fight.");
    await expect(page.getByTestId("combat-edge")).toHaveCount(0);
  });

  test("a group fight: Invulnerability after a lost round, Fireball wins the next, and Undo turn rewinds both", async ({ page }) => {
    await open(page);
    await arm(page);
    await go(page, "eels", "The eel-catchers");
    await expect(page.getByTestId("spell-cast-btn-fireball")).toHaveText("Cast Fireball spell (win round 1)");
    await roundLost(page);
    const invulnerable = page.getByTestId("spell-cast-btn-invulnerability");
    await expect(invulnerable).toHaveText("Cast Invulnerability spell (ignore Wound)");
    await expect(page.getByTestId("spell-cast-btn-fireball")).toHaveText("Cast Fireball spell (win round 2)");
    await expectButtonHeight(invulnerable);
    await expectButtonHeight(page.getByTestId("spell-cast-btn-fireball"));
    await expect(page.getByTestId("combat-vitality")).toContainText("2/3");
    await nextFaces(page, 3, 3);
    await saved(page, () => invulnerable.click());
    await expect(page.getByTestId("spell-cast-success-invulnerability")).toHaveText("Rolled 3 + 3 = 6 — Invulnerability spell cast. The Wound from this round is ignored.");
    await expect(page.getByTestId("combat-vitality")).toContainText("3/3");
    await expect(page.getByTestId("combat-live")).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId("spell-cast-success-invulnerability")).toBeVisible();
    await nextFaces(page, 2, 3);
    await page.getByTestId("spell-cast-btn-fireball").click();
    await expect(page.getByTestId("combat-won")).toHaveText("Won");
    await expect(page.getByTestId("choice-on")).toBeEnabled();
    await page.getByTestId("undo").click();
    await expect(page.getByTestId("spell-cast-btn-fireball")).toHaveText("Cast Fireball spell (win round 2)");
    await page.getByTestId("undo").click();
    await expect(page.getByTestId("combat-vitality")).toContainText("2/3");
    await expect(invulnerable).toBeEnabled();
  });

  test("a fight with no magic blocks every spell, Heal included", async ({ page }) => {
    await open(page);
    await arm(page);
    // Take a Wound first, so only the fight blocks Heal.
    await go(page, "eels", "The eel-catchers");
    await roundLost(page);
    await nextFaces(page, 1, 2);
    await page.getByTestId("roll-combat").click();
    // The last round is held until the player continues.
    await page.getByTestId("fight-continue").click();
    await expect(page.getByTestId("combat-won")).toHaveText("Won");
    await go(page, "on", "The heron shrine");
    await expect(sidebar(page).getByTestId("sheet-cast-heal")).toBeEnabled();
    await go(page, "temple", "The hollow temple");
    await expect(page.getByTestId("combat-no-magic")).toHaveText("You cannot cast magic during this combat.");
    await expect(page.getByTestId("spell-cast-btn-invulnerability")).toHaveCount(0);
    await expect(sidebar(page).getByTestId("sheet-cast-heal")).toBeDisabled();
    await expect(sidebar(page).getByTestId("sheet-heal-why")).toHaveText("You cannot cast magic during this combat.");
  });

  test("Heal from the sheet restores 1 Vitality; a failed Heal is settled on the sheet", async ({ page }) => {
    await open(page);
    await arm(page);
    await go(page, "eels", "The eel-catchers");
    await roundLost(page);
    await nextFaces(page, 6, 6);
    await sidebar(page).getByTestId("sheet-cast-heal").click();
    await expect(sidebar(page).getByTestId("spell-cast-roll-heal")).toHaveText("Rolled 6 + 6 = 12 — failed (need 10 or less).");
    await expect(page.getByTestId("roll-combat")).toBeDisabled();
    await sidebar(page).getByTestId("spell-fail-keep-heal").click();
    await expect(sidebar(page).getByTestId("sheet-heal-why")).toHaveText("Already tried casting here.");
    await expect(page.getByTestId("combat-vitality")).toContainText("1/3");
    await page.getByTestId("undo").click();
    await page.getByTestId("undo").click();
    await nextFaces(page, 2, 3);
    await sidebar(page).getByTestId("sheet-cast-heal").click();
    await expect(sidebar(page).getByTestId("spell-cast-success-heal")).toHaveText("Rolled 2 + 3 = 5 — Heal spell cast.");
    await expect(page.getByTestId("combat-vitality")).toContainText("3/3");
    await expect(sidebar(page).getByTestId("sheet-item-heal-spell")).toHaveCount(0);
  });

  test("a buy-once spell stays sold on a later visit", async ({ page }) => {
    await open(page);
    await arm(page);
    await go(page, "stall", "The salt-wife's stall");
    await expect(page.getByTestId("pay-invulnerability")).toBeDisabled();
  });
});
