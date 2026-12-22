import { expect, test, type Page } from "@playwright/test";
import { assertDemoCursor, demoClick, demoHold, installDemoCursor } from "./support/demo-cursor";
import { P50_FIXTURE_URL } from "./support/fixture";

test.use({
  viewport: { width: 1280, height: 800 },
  video: { mode: "on", size: { width: 1280, height: 800 } },
});

/** The next d6 faces the app rolls, in order. */
async function nextFaces(page: Page, ...faces: number[]): Promise<void> {
  await page.evaluate((list) => {
    const queue = list.map((face) => (face - 0.5) / 6);
    Math.random = () => queue.shift() ?? 0.5;
  }, faces);
}

async function game(page: Page, faces: [number, number], line: string, hold = 1600): Promise<void> {
  await nextFaces(page, ...faces);
  await demoClick(page.getByTestId("checkers-play"));
  await expect(page.getByTestId("checkers-result")).toHaveText(line);
  await demoHold(page, hold);
}

test("records P50: the assault value set, lowered and raised by a win, then checkers, Fortune, too little gold, the refusal and Undo turn", async ({ page }) => {
  test.setTimeout(240_000);
  await installDemoCursor(page);
  await page.goto(P50_FIXTURE_URL);
  await assertDemoCursor(page);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");

  // The muster sets the assault value to 0, and the sheet gains its row. The failed ram takes 2.
  await demoClick(page.getByTestId("choice-muster"));
  await expect(page.getByTestId("changed-here-line")).toHaveText("Changed here: Assault value set to 0.");
  await page.getByTestId("sheet-assault").hover();
  await demoHold(page, 1600);
  await demoClick(page.getByTestId("choice-ram"));
  await expect(page.getByTestId("changed-here-line")).toHaveText("Changed here: Assault value −2 (total: −2).");
  await demoHold(page, 1800);

  // On the fence: Disadvantage below 0. The win adds 1, under the card and again where it lands.
  await demoClick(page.getByTestId("choice-on"));
  await demoClick(page.getByTestId("choice-fence"));
  await page.getByTestId("assault-note").hover();
  await demoHold(page, 1800);
  await nextFaces(page, 3, 4);
  await demoClick(page.getByTestId("roll-combat"));
  await expect(page.getByTestId("assault-win")).toHaveText("Assault value +1 (total: −1).");
  await page.getByTestId("assault-win").hover();
  await demoHold(page, 1800);
  await demoClick(page.getByTestId("fight-continue"));
  await expect(page.getByTestId("changed-here-line")).toHaveText("Changed here: Assault value +1 (total: −1).");
  await demoHold(page, 1800);

  // Undo turn gives the fight back, at −2.
  await demoClick(page.getByTestId("undo"));
  await expect(page.getByTestId("sheet-assault")).toHaveText("−2");
  await demoHold(page, 1400);

  // Set-up, not shown slowly: back to the shingle bank, then the toll takes 8 gold.
  for (let step = 0; step < 4; step += 1) await page.getByTestId("undo").click();
  await expect(page.getByTestId("section-title")).toHaveText("The shingle bank");
  for (const choice of ["taproom", "toll", "back"]) await page.getByTestId(`choice-${choice}`).click();

  // Checkers: a double 6 leaves 9 gold, too little for another game.
  await demoClick(page.getByTestId("choice-board"));
  await demoHold(page, 1600);
  await game(page, [6, 6], "Double 6 — automatic fail. You lose 3 gp (12 → 9 gp).");
  await expect(page.getByTestId("checkers-why")).toHaveText("You have 9 gold and need 10.");
  await page.getByTestId("checkers-play").hover();
  await demoHold(page, 1800);

  // Fortune re-rolls one die: the loss is a win, worked out from before the game.
  await demoClick(page.getByTestId("checkers").getByTestId("die-2"));
  await nextFaces(page, 1);
  await demoClick(page.getByTestId("checkers-reroll"));
  await expect(page.getByTestId("checkers-result")).toHaveText("6 + 1 = 7. Pass. You win 2 gp (12 → 14 gp).");
  await demoHold(page, 2000);

  // Two more wins reach 10 gold, and they refuse to play.
  await game(page, [2, 3], "2 + 3 = 5. Pass. You win 4 gp (14 → 18 gp).");
  await nextFaces(page, 2, 3);
  await demoClick(page.getByTestId("checkers-play"));
  await expect(page.getByTestId("checkers-won")).toHaveText("Won at checkers: 10 / 10 gp");
  await expect(page.getByTestId("checkers-refused")).toBeVisible();
  await demoHold(page, 2200);

  // Undo turn takes the last game, and the refusal, back.
  await demoClick(page.getByTestId("undo"));
  await expect(page.getByTestId("checkers-won")).toHaveText("Won at checkers: 6 / 10 gp");
  await demoHold(page, 2000);
});
