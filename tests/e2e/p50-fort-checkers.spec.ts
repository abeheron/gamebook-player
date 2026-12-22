import { expect, test, type Locator, type Page } from "@playwright/test";
import { P50_FIXTURE_URL } from "./support/fixture";

// P50: the assault value and the checkers game. Original Salt Marsh fixture text only (§501 to §513).

const NB = "\u00a0";

/** The next d6 faces the app rolls, in order. Set just before the action that rolls. */
async function nextFaces(page: Page, ...faces: number[]): Promise<void> {
  await page.evaluate((list) => {
    const queue = list.map((face) => (face - 0.5) / 6);
    Math.random = () => queue.shift() ?? 0.5;
  }, faces);
}

async function open(page: Page): Promise<void> {
  await page.goto(P50_FIXTURE_URL);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await expect(page.getByTestId("section-title")).toHaveText("The shingle bank");
}

async function go(page: Page, choice: string, title: string): Promise<void> {
  await page.getByTestId(`choice-${choice}`).click();
  await expect(page.getByTestId("section-title")).toHaveText(title);
}

/** Runs an action, waits until its autosave is written, then reloads. */
async function reloadAfter(page: Page, action: () => Promise<void>): Promise<void> {
  const before = await page.getByTestId("autosave").getAttribute("data-saved-count");
  await action();
  await expect(page.getByTestId("autosave")).not.toHaveAttribute("data-saved-count", before ?? "");
  await expect(page.getByTestId("autosave")).toHaveAttribute("data-phase", "saved");
  await page.reload();
  await expect(page.getByTestId("undo")).toBeEnabled();
}

const sidebar = (page: Page) => page.getByLabel("Quick adventure sheet");
const result = (page: Page) => page.getByTestId("checkers-result");

/** Plays one game with these faces and waits for its result line (the roll animation also uses Math.random). */
async function play(page: Page, faces: [number, number], line: string): Promise<void> {
  await nextFaces(page, ...faces);
  await page.getByTestId("checkers-play").click();
  await expect(result(page)).toHaveText(line);
}

/** Holds every round of the fight on the page with 3 + 4, which no automatic re-roll touches. */
async function holdFight(page: Page, rounds = 1): Promise<void> {
  for (let round = 0; round < rounds; round += 1) {
    await nextFaces(page, 3, 4);
    await page.getByTestId("roll-combat").click();
    await expect(page.getByTestId("combat-roll")).toContainText("3 + 4 = 7. You hold.");
  }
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

/** The space between the bottom of one element and the top of the next. */
async function gap(above: Locator, below: Locator): Promise<number> {
  const [first, second] = [await above.boundingBox(), await below.boundingBox()];
  return Math.round((second!.y - first!.y - first!.height) * 10) / 10;
}

/** The headings of a sheet, in order. */
const headings = (sheet: Locator) => sheet.locator("h2").allTextContents();

for (const viewport of [
  { name: "desktop", width: 1280, height: 900 },
  { name: "phone", width: 390, height: 844 },
]) {
  test.describe(`P50 fort and checkers (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("the assault value is set and lowered on arrival, and the sheet shows it only once set", async ({ page }) => {
      await open(page);
      const sheet = sidebar(page);
      await expect(sheet.getByTestId("sheet-gold")).toHaveText("20 gp");
      await expect(sheet.getByTestId("sheet-assault")).toHaveCount(0);
      expect(await headings(sheet)).not.toContain("Assault value");

      await go(page, "muster", "The muster");
      await expect(page.getByTestId("changed-here-line")).toHaveText("Changed here: Assault value set to 0.");
      await expect(sheet.getByTestId("sheet-assault")).toHaveText("0");
      const names = await headings(sheet);
      expect(names.slice(names.indexOf("Armour"), names.indexOf("Coin pouch") + 1)).toEqual(["Armour", "Assault value", "Coin pouch"]);

      await reloadAfter(page, () => go(page, "ladders", "Ladders in the mud"));
      await expect(page.getByTestId("changed-here-line")).toHaveText("Changed here: Assault value −2 (total: −2).");
      await expect(sheet.getByTestId("sheet-assault")).toHaveText("−2");

      // The Full sheet has the same plain row, in the same place.
      await page.getByTestId("open-sheet").click();
      const full = page.getByTestId("sheet-view");
      await expect(full.getByTestId("sheet-assault")).toHaveText("−2");
      const all = await headings(full);
      expect(all.slice(all.indexOf("Armour"), all.indexOf("Coin pouch") + 1)).toEqual(["Armour", "Assault value", "Coin pouch"]);
      await expect(full.getByTestId("sheet-assault").locator("button")).toHaveCount(0);
      await page.getByTestId("view-back").click();

      await page.getByTestId("undo").click();
      await expect(sheet.getByTestId("sheet-assault")).toHaveText("0");
      await page.getByTestId("undo").click();
      await expect(page.getByTestId("section-title")).toHaveText("The shingle bank");
      await expect(sheet.getByTestId("sheet-assault")).toHaveCount(0);
    });

    test("from −2: Disadvantage below 0, and each win's line under the card, then where it lands", async ({ page }) => {
      await open(page);
      await go(page, "muster", "The muster");
      await go(page, "ram", "The mooring post");
      await go(page, "on", "The slingers");
      await expect(page.getByTestId("changed-here")).toHaveCount(0);
      await go(page, "fence", "On the fence");
      const note = page.getByTestId("assault-note");
      await expect(note).toHaveText("Assault value −2: you fight with Disadvantage.");
      await expect(page.getByTestId("combat-edge")).toHaveText("Disadvantage");
      // Test & fight shows the same note above the same card.
      await page.getByTestId(viewport.name === "phone" ? "mobile-test" : "side-test").click();
      await expect(page.getByTestId("test-view").getByTestId("assault-note")).toHaveText("Assault value −2: you fight with Disadvantage.");
      await page.getByTestId("view-back").click();

      await expect(page.getByTestId("assault-win")).toHaveCount(0);
      await holdFight(page);
      await expect(page.getByTestId("assault-win")).toHaveText("Assault value +1 (total: −1).");
      await expect(sidebar(page).getByTestId("sheet-assault")).toHaveText("−1");
      const card = page.locator("section", { has: page.getByTestId("fight-continue") });
      expect((await page.getByTestId("assault-win").boundingBox())!.y).toBeGreaterThan((await card.boundingBox())!.y + (await card.boundingBox())!.height - 1);
      // The Full sheet agrees with the sidebar while the win is held.
      await page.getByTestId("open-sheet").click();
      await expect(page.getByTestId("sheet-view").getByTestId("sheet-assault")).toHaveText("−1");
      await page.getByTestId("view-back").click();

      await reloadAfter(page, async () => {
        await page.getByTestId("fight-continue").click();
        await expect(page.getByTestId("section-title")).toHaveText("Behind the gate");
      });
      await expect(page.getByTestId("changed-here-line")).toHaveText("Changed here: Assault value +1 (total: −1).");
      await expect(note).toHaveText("Assault value −1: you fight with Disadvantage.");
      await expect(page.getByTestId("combat-edge")).toHaveText("Disadvantage");
      await holdFight(page);
      await expect(page.getByTestId("assault-win")).toHaveText("Assault value +1 (total: 0).");
      await page.getByTestId("fight-continue").click();
      await expect(note).toHaveText("Assault value 0: no modifier.");
      await expect(page.getByTestId("combat-edge")).toHaveCount(0);

      // Undo turn takes the win, and its change, back.
      await page.getByTestId("undo").click();
      await expect(page.getByTestId("section-title")).toHaveText("Behind the gate");
      await expect(sidebar(page).getByTestId("sheet-assault")).toHaveText("−1");
    });

    test("up from 0: Advantage above 0, and a clause the fight does not have gives no modifier", async ({ page }) => {
      await open(page);
      await go(page, "muster", "The muster");
      await go(page, "slingers", "The slingers");
      await go(page, "fence", "On the fence");
      await expect(page.getByTestId("assault-note")).toHaveText("Assault value 0: no modifier.");
      await holdFight(page);
      await expect(page.getByTestId("assault-win")).toHaveText("Assault value +1 (total: 1).");
      await page.getByTestId("fight-continue").click();
      await expect(page.getByTestId("assault-note")).toHaveText("Assault value +1: you fight with Advantage.");
      await expect(page.getByTestId("combat-edge")).toHaveText("Advantage");
      await holdFight(page);
      await page.getByTestId("fight-continue").click();
      // The last fight reads only a value above 0, takes two rounds, and changes nothing.
      await expect(page.getByTestId("assault-note")).toHaveText("Assault value +2: you fight with Advantage.");
      await expect(sidebar(page).getByTestId("sheet-assault")).toHaveText("2");
      await holdFight(page, 2);
      await expect(page.getByTestId("assault-win")).toHaveCount(0);
      await page.getByTestId("fight-continue").click();
      await expect(page.getByTestId("section-title")).toHaveText("The taproom");
      await expect(page.getByTestId("changed-here")).toHaveCount(0);
      // Back at the wall with +2: the fights that read only a value below 0.
      await go(page, "wall", "The slingers");
      await go(page, "gate", "The broken gate");
      await expect(page.getByTestId("assault-note")).toHaveText("Assault value +2: no modifier.");
      await expect(page.getByTestId("combat-edge")).toHaveCount(0);
      // A fresh muster starts again; two failed rushes leave −2 for the last fight, which has no clause for it.
      await page.getByTestId("undo").click();
      await page.getByTestId("undo").click();
      await go(page, "bank", "The shingle bank");
      await go(page, "muster", "The muster");
      await go(page, "ladders", "Ladders in the mud");
      await go(page, "on", "The slingers");
      await go(page, "yard", "The salt-reeve");
      await expect(page.getByTestId("assault-note")).toHaveText("Assault value −2: no modifier.");
      await expect(page.getByTestId("combat-edge")).toHaveCount(0);
      await page.getByTestId("undo").click();
      await go(page, "gate", "The broken gate");
      await expect(page.getByTestId("assault-note")).toHaveText("Assault value −2: you fight with Disadvantage.");
      await holdFight(page);
      await expect(page.getByTestId("assault-win")).toHaveText("Assault value +2 (total: 0).");
    });

    test("checkers: ready, a win, an equal roll and a loss, game after game", async ({ page }) => {
      await open(page);
      await go(page, "taproom", "The taproom");
      await go(page, "board", "The ferrymen's board");
      const card = page.getByTestId("checkers");
      await expect(card.locator("h2")).toHaveText("Test your Talent");
      await expect(page.getByTestId("checkers-formula")).toHaveText("2d6 ≤ Talent 9");
      await expect(page.getByTestId("checkers-rules-note")).toHaveText("Double 1 always passes · double 6 always fails. Select a die, then spend Fortune to re-roll it.");
      await expect(page.getByTestId("checkers-play")).toHaveText("Play");
      await expect(page.getByTestId("checkers-reroll")).toBeDisabled();
      await expect(page.getByTestId("checkers-reroll")).toHaveText("Spend 1 Fortune: re-roll selected die");
      await expect(page.getByTestId("checkers-fortune")).toHaveText("Fortune 3 / 3");
      await expect(page.getByTestId("checkers-won")).toHaveText("Won at checkers: 0 / 10 gp");
      await expect(page.getByTestId("choices").getByRole("button")).toHaveText([/^Keep your coins/]);

      // Gold moves as the dice land, not before.
      await nextFaces(page, 3, 4);
      await page.getByTestId("checkers-play").click();
      await expect(result(page)).toHaveText("Rolling…");
      await expect(sidebar(page).getByTestId("sheet-gold")).toHaveText("20 gp");
      await expect(result(page)).toHaveText("3 + 4 = 7. Pass. You win 2 gp (20 → 22 gp).");
      expect(await result(page).textContent()).toContain(`(20${NB}→${NB}22${NB}gp).`);
      await expect(sidebar(page).getByTestId("sheet-gold")).toHaveText("22 gp");
      await expect(page.getByTestId("checkers-play")).toHaveText("Play again");
      await expect(page.getByTestId("checkers-won")).toHaveText("Won at checkers: 2 / 10 gp");
      await expect(page.getByTestId("choices").getByRole("button")).toHaveText([/^Get up from the board/]);

      await play(page, [4, 5], "4 + 5 = 9. Pass. You win no gold pieces.");
      await play(page, [6, 5], "6 + 5 = 11. Fail. You lose 2 gp (22 → 20 gp).");
      await play(page, [1, 1], "Double 1 — automatic pass. You win 7 gp (20 → 27 gp).");
      await expect(page.getByTestId("checkers-won")).toHaveText("Won at checkers: 9 / 10 gp");
      // Leaving and coming back keeps the wins, and starts a fresh visit.
      await reloadAfter(page, () => go(page, "finished", "The taproom"));
      await go(page, "board", "The ferrymen's board");
      await expect(page.getByTestId("checkers-won")).toHaveText("Won at checkers: 9 / 10 gp");
      await expect(page.getByTestId("checkers-play")).toHaveText("Play");
      await expect(result(page)).toHaveCount(0);
      await expect(page.getByTestId("choices").getByRole("button")).toHaveText([/^Keep your coins/]);
    });

    test("checkers: Fortune works the game out again; reload and Undo turn keep every step", async ({ page }) => {
      await open(page);
      await go(page, "taproom", "The taproom");
      await go(page, "board", "The ferrymen's board");
      await play(page, [6, 5], "6 + 5 = 11. Fail. You lose 2 gp (20 → 18 gp).");
      const card = page.getByTestId("checkers");
      await reloadAfter(page, () => card.getByTestId("die-2").click());
      await expect(card.getByTestId("die-2")).toHaveAttribute("aria-pressed", "true");
      await expect(result(page)).toHaveText("6 + 5 = 11. Fail. You lose 2 gp (20 → 18 gp).");
      await nextFaces(page, 1);
      await page.getByTestId("checkers-reroll").click();
      await expect(result(page)).toHaveText("6 + 1 = 7. Pass. You win 2 gp (20 → 22 gp).");
      await expect(page.getByTestId("checkers-fortune")).toHaveText("Fortune 2 / 3");
      await expect(page.getByTestId("checkers-won")).toHaveText("Won at checkers: 2 / 10 gp");
      await expect(card.getByTestId("die-2")).toHaveAttribute("aria-pressed", "false");
      await expect(page.getByTestId("checkers-reroll")).toBeDisabled();

      await page.getByTestId("undo").click();
      await expect(result(page)).toHaveText("6 + 5 = 11. Fail. You lose 2 gp (20 → 18 gp).");
      await expect(page.getByTestId("checkers-fortune")).toHaveText("Fortune 3 / 3");
      await expect(page.getByTestId("checkers-won")).toHaveText("Won at checkers: 0 / 10 gp");
      await page.getByTestId("undo").click();
      await expect(page.getByTestId("checkers-play")).toHaveText("Play");
      await expect(sidebar(page).getByTestId("sheet-gold")).toHaveText("20 gp");

      // Undo turn while the dice are still moving drops that roll and leaves the card ready.
      await nextFaces(page, 3, 4);
      await page.getByTestId("checkers-play").click();
      await expect(result(page)).toHaveText("Rolling…");
      await page.getByTestId("undo").click();
      await expect(page.getByTestId("section-title")).toHaveText("The taproom");
      await go(page, "board", "The ferrymen's board");
      await expect(page.getByTestId("checkers-play")).toBeEnabled();
      await expect(result(page)).toHaveCount(0);
    });

    test("checkers: below 10 gp Play again is outlined and disabled with its note, and leaving stays open", async ({ page }) => {
      await open(page);
      await go(page, "taproom", "The taproom");
      await go(page, "toll", "The back stair");
      await go(page, "back", "The taproom");
      await go(page, "board", "The ferrymen's board");
      await play(page, [6, 6], "Double 6 — automatic fail. You lose 3 gp (12 → 9 gp).");
      const again = page.getByTestId("checkers-play");
      await expect(again).toHaveText("Play again");
      await expect(again).toBeDisabled();
      await expect(again).toHaveCSS("opacity", "0.5");
      await expect(again).toHaveCSS("border-top-width", "1px");
      await expect(again).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(page.getByTestId("checkers-why")).toHaveText("You have 9 gold and need 10.");
      expect((await page.getByTestId("checkers-why").boundingBox())!.y).toBeGreaterThan((await again.boundingBox())!.y + 43);
      // "gp)." never wraps onto a line of its own.
      const tail = await result(page).evaluate((element) => {
        const node = element.firstChild as Text;
        const range = document.createRange();
        range.setStart(node, node.data.indexOf("("));
        range.setEnd(node, node.data.length);
        return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
      });
      expect(tail).toBe(1);
      await go(page, "finished", "The taproom");
      // Arriving short, the first Play is disabled the same way, and the decline line is open.
      await go(page, "board", "The ferrymen's board");
      await expect(again).toHaveText("Play");
      await expect(again).toBeDisabled();
      await expect(page.getByTestId("checkers-why")).toHaveText("You have 9 gold and need 10.");
      await go(page, "decline", "The taproom");
    });

    test("checkers: a loss stops at an empty pouch", async ({ page }) => {
      await open(page);
      await go(page, "taproom", "The taproom");
      for (let paid = 0; paid < 2; paid += 1) {
        await go(page, "toll", "The back stair");
        await go(page, "back", "The taproom");
      }
      await go(page, "children", "The children's board");
      await play(page, [6, 6], "Double 6 — automatic fail. You lose 3 gp (4 → 1 gp).");
      await play(page, [6, 6], "Double 6 — automatic fail. You lose 3 gp (1 → 0 gp); your pouch stops at 0.");
      await expect(sidebar(page).getByTestId("sheet-gold")).toHaveText("0 gp");
      await reloadAfter(page, () => play(page, [6, 5], "6 + 5 = 11. Fail. You lose 2 gp, but your pouch is empty."));
      await expect(result(page)).toHaveText("6 + 5 = 11. Fail. You lose 2 gp, but your pouch is empty.");
      await expect(sidebar(page).getByTestId("sheet-gold")).toHaveText("0 gp");
    });

    test("checkers: at 10 gp won they refuse for good, and Undo turn takes it back", async ({ page }) => {
      await open(page);
      await go(page, "taproom", "The taproom");
      await go(page, "board", "The ferrymen's board");
      await play(page, [1, 1], "Double 1 — automatic pass. You win 7 gp (20 → 27 gp).");
      await nextFaces(page, 2, 3);
      await page.getByTestId("checkers-play").click();
      const refused = page.getByTestId("checkers-refused");
      const onlyRefusal = async () => {
        await expect(refused).toHaveText("The ferrymen refuse to play you again.");
        await expect(page.getByTestId("checkers-won")).toHaveText("Won at checkers: 10 / 10 gp");
        await expect(page.getByTestId("checkers").locator("h2, button, .formula, .dice")).toHaveCount(0);
        await expect(page.getByTestId("choices").getByRole("button")).toHaveText([/^Get up from the board/]);
      };
      await onlyRefusal();
      await expect(sidebar(page).getByTestId("sheet-gold")).toHaveText("31 gp");
      await reloadAfter(page, () => go(page, "finished", "The taproom"));
      await go(page, "board", "The ferrymen's board");
      await onlyRefusal();
      for (let step = 0; step < 3; step += 1) await page.getByTestId("undo").click();
      await expect(refused).toHaveCount(0);
      await expect(result(page)).toHaveText("Double 1 — automatic pass. You win 7 gp (20 → 27 gp).");
      await expect(page.getByTestId("checkers-won")).toHaveText("Won at checkers: 7 / 10 gp");
    });

    test("layout: 44px buttons, 12px gaps, plain notes, and nothing wider than the page", async ({ page }) => {
      await open(page);
      await go(page, "taproom", "The taproom");
      await go(page, "board", "The ferrymen's board");
      const row = page.getByTestId("checkers-play-row");
      const fortune = page.getByTestId("checkers-fortune-row");
      const checkGaps = async () => {
        expect(await gap(row, fortune)).toBe(12);
        expect(await gap(fortune, page.getByTestId("checkers-won"))).toBe(12);
        await expectButtonHeight(page.getByTestId("checkers-play"));
        await expectButtonHeight(page.getByTestId("checkers-reroll"));
      };
      await checkGaps();
      await play(page, [3, 4], "3 + 4 = 7. Pass. You win 2 gp (20 → 22 gp).");
      await checkGaps();
      expect(await gap(result(page), page.getByTestId("checkers-play"))).toBe(12);
      const cardBox = (await page.getByTestId("checkers").boundingBox())!;
      const choiceBox = (await page.getByTestId("choices").getByRole("button").boundingBox())!;
      expect(Math.abs(cardBox.width - choiceBox.width)).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

      // The fort notes are plain muted text: no border, no fill, no pointer.
      await go(page, "finished", "The taproom");
      await go(page, "wall", "The slingers");
      await go(page, "fence", "On the fence");
      const note = page.getByTestId("assault-note");
      await expect(note).toHaveCSS("border-top-width", "0px");
      await expect(note).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(note).toHaveCSS("cursor", "auto");
      const muted = await page.locator(".note").first().evaluate((element) => getComputedStyle(element).color);
      await expect(note).toHaveCSS("color", muted);
    });
  });
}

test("a version 17 save opens with no assault value, no wins and no game", async ({ page }) => {
  await open(page);
  await reloadAfter(page, () => go(page, "taproom", "The taproom"));
  await page.evaluate(async () => {
    const [info] = await indexedDB.databases();
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(info!.name!);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const done = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    let changed = 0;
    for (const name of db.objectStoreNames) {
      const store = db.transaction(name, "readwrite").objectStore(name);
      const keys = await done(store.getAllKeys());
      for (const key of keys) {
        const value = await done(store.get(key));
        if (value?.version !== 18) continue;
        value.version = 17;
        for (const state of [value.session.state, ...value.session.undo]) for (const field of ["assaultValue", "checkersWon", "checkers"]) delete state[field];
        await done(store.keyPath ? store.put(value) : store.put(value, key));
        changed += 1;
      }
    }
    db.close();
    if (changed !== 1) throw new Error(`Expected one save, changed ${changed}.`);
  });
  await page.reload();
  await expect(page.getByTestId("section-title")).toHaveText("The taproom");
  await expect(page.getByTestId("undo")).toBeEnabled();
  await expect(sidebar(page).getByTestId("sheet-assault")).toHaveCount(0);
  await go(page, "board", "The ferrymen's board");
  await expect(page.getByTestId("checkers-won")).toHaveText("Won at checkers: 0 / 10 gp");
  await play(page, [3, 4], "3 + 4 = 7. Pass. You win 2 gp (20 → 22 gp).");
});
