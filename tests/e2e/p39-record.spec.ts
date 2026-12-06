import { expect, test, type Page } from "@playwright/test";
import { assertDemoCursor, demoClick, demoHold, installDemoCursor } from "./support/demo-cursor";
import { P39_FIXTURE_URL } from "./support/fixture";

test.use({
  viewport: { width: 1280, height: 800 },
  video: { mode: "on", size: { width: 1280, height: 800 } },
});

/** The next d6 faces the app rolls, so the recording is the same every time. */
async function nextFaces(page: Page, ...faces: number[]): Promise<void> {
  await page.evaluate((list) => {
    const queue = list.map((face) => (face - 0.5) / 6);
    Math.random = () => queue.shift() ?? 0.5;
  }, faces);
}

test("records P39: a Manual section, a fight win that opens the choices, a keyword bonus on a fight, and You won", async ({ page }) => {
  test.setTimeout(240_000);
  await installDemoCursor(page);
  await page.goto(P39_FIXTURE_URL);
  await assertDemoCursor(page);
  await expect(page.getByTestId("autosave")).toContainText("Autosaved on this device");
  await demoHold(page, 1200);

  // §210: played by hand. Talent is at its maximum, so + is muted and says why.
  await demoClick(page.getByTestId("choice-pump-tower"));
  await page.getByTestId("manual-note").hover();
  await demoHold(page, 2200);
  await page.getByTestId("adjust-talent-why").hover();
  await demoHold(page, 1500);
  await demoClick(page.getByTestId("adjust-talent-lower"));
  await expect(page.getByTestId("adjust-changed")).toHaveText("Changed here: Talent −1.");
  await page.getByTestId("adjust-changed").hover();
  await demoHold(page, 1500);
  // Undo turn takes back every change made here, and leaves the player on the section.
  await demoClick(page.getByTestId("undo"));
  await expect(page.getByTestId("adjust-changed")).toHaveText("No changes here.");
  await demoHold(page, 1200);
  await demoClick(page.getByTestId("undo"));

  // §220 with Reed-mark: the keyword line says the player has it; the option stays open.
  await demoClick(page.getByTestId("choice-heron-marked"));
  await page.getByTestId("choice-hint-m2").hover();
  await demoHold(page, 2000);
  await demoClick(page.getByTestId("undo"));

  // §240: the ways on are muted until the fight is won; the win is held with Fortune, then taken.
  await demoClick(page.getByTestId("choice-fen-path"));
  await page.getByTestId("choice-why-east").hover();
  await demoHold(page, 1800);
  await nextFaces(page, 3, 4);
  await demoClick(page.getByTestId("roll-combat"));
  await expect(page.getByTestId("fight-continue")).toHaveText("Fight over → choose a way on");
  await page.getByTestId("choice-why-east").hover();
  await demoHold(page, 1800);
  await demoClick(page.getByTestId("fight-continue"));
  await expect(page.getByTestId("combat-won")).toHaveText("Won");
  await page.getByTestId("combat-won-line").hover();
  await demoHold(page, 1800);
  await demoClick(page.getByTestId("choice-south"));
  await demoClick(page.getByTestId("choice-back"));

  // §250 with Salt-friend: the formula names the keyword and the line says the penalty is −2.
  await demoClick(page.getByTestId("choice-wardens-dog"));
  await expect(page.getByTestId("combat-keyword-line")).toHaveText("The penalty is −2 with the keyword Salt-friend, which you have.");
  await page.getByTestId("combat-formula").hover();
  await demoHold(page, 2200);
  await demoClick(page.getByTestId("undo"));

  // §260: the closing text stays, with the You won card under it.
  await demoClick(page.getByTestId("choice-beacon"));
  await page.getByTestId("you-won").scrollIntoViewIfNeeded();
  await page.getByTestId("you-won-heading").hover();
  await demoHold(page, 2500);
});
