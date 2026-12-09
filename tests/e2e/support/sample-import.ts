import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/** The repo's own original sample PDF. It is not published book text. */
export const copperPdf = {
  name: "copper-lantern.pdf",
  mimeType: "application/pdf",
  buffer: readFileSync(new URL("../../fixtures/convert/copper-lantern.pdf", import.meta.url)),
};

/** Imports copper-lantern.pdf from an open Library, fixes its one flagged section, and adds it. */
export async function addCopperLantern(page: Page): Promise<void> {
  await page.getByTestId("import-input").setInputFiles(copperPdf);
  await expect(page.getByTestId("review-flag-3")).toHaveText("CHECK");
  await page.getByTestId("review-section-3").click();
  await page.getByTestId("review-choice-to-0").fill("5");
  await page.getByTestId("review-mark").click();
  await page.getByTestId("review-add").click();
  await expect(page.getByTestId("library-book-the-copper-lantern")).toBeVisible();
}

/** Reads one save slot straight from IndexedDB, or null when there is none. */
export async function savedSlot(page: Page, slot: string): Promise<unknown> {
  return page.evaluate(
    (key) =>
      new Promise((resolve, reject) => {
        const opening = indexedDB.open("gamebook-player", 2);
        opening.onerror = () => reject(opening.error);
        opening.onsuccess = () => {
          const database = opening.result;
          if (!database.objectStoreNames.contains("saves")) {
            database.close();
            resolve(null);
            return;
          }
          const reading = database.transaction("saves", "readonly").objectStore("saves").get(key);
          reading.onsuccess = () => {
            database.close();
            resolve(reading.result ?? null);
          };
          reading.onerror = () => reject(reading.error);
        };
      }),
    slot,
  );
}

/** P39: an original draft with a Manual section, a die-table fight, an unnamed enemy, an ending and back matter. Not published book text. */
export const saltMarshPdf = {
  name: "salt-marsh-p39.pdf",
  mimeType: "application/pdf",
  buffer: readFileSync(new URL("../../fixtures/convert/salt-marsh-p39.pdf", import.meta.url)),
};

/** P40: an original draft whose §280 starts with a keyword check and a box check. Not published book text. */
export const saltMarshP40Pdf = {
  name: "salt-marsh-p40.pdf",
  mimeType: "application/pdf",
  buffer: readFileSync(new URL("../../fixtures/convert/salt-marsh-p40.pdf", import.meta.url)),
};

/** P40: the same draft with the keyword spelled "Lanternbearer" in the check, so the app is not sure of it. */
export const saltMarshP40UnsurePdf = {
  name: "salt-marsh-p40-unsure.pdf",
  mimeType: "application/pdf",
  buffer: readFileSync(new URL("../../fixtures/convert/salt-marsh-p40-unsure.pdf", import.meta.url)),
};

/**
 * P41: an original draft with gold paid and charged, a gold check, a Talent drain, and §372, whose arrival
 * steps include armour damage the app cannot apply yet. Not published book text.
 */
export const saltMarshP41Pdf = {
  name: "salt-marsh-p41.pdf",
  mimeType: "application/pdf",
  buffer: readFileSync(new URL("../../fixtures/convert/salt-marsh-p41.pdf", import.meta.url)),
};

/**
 * P42: an original draft with Talent lost on arrival (§380), a test whose fail takes Talent and turns on
 * (§382), a fight whose first Wound also takes Talent (§385), a loss Not applied yet (§387) and a restore
 * (§390). Not published book text.
 */
export const saltMarshP42Pdf = {
  name: "salt-marsh-p42.pdf",
  mimeType: "application/pdf",
  buffer: readFileSync(new URL("../../fixtures/convert/salt-marsh-p42.pdf", import.meta.url)),
};

/**
 * P43: an original draft with armour damaged on arrival (§400), a Wound armour can ignore (§401), Pay here
 * (§403), a repair offer (§404), a restore to the maximum (§405), a lasting loss (§406), Wound hooks in fights
 * (§408, §409) and a test taken twice (§413). Not published book text.
 */
export const saltMarshP43Pdf = {
  name: "salt-marsh-p43.pdf",
  mimeType: "application/pdf",
  buffer: readFileSync(new URL("../../fixtures/convert/salt-marsh-p43.pdf", import.meta.url)),
};

/**
 * P44: an original draft with a shop that buys treasure (§415), a find (§416), a gift (§417), an item route and
 * its negative (§418), rations ruined on arrival (§421) and a ration eaten (§422). Not published book text.
 */
export const saltMarshP44Pdf = {
  name: "salt-marsh-p44.pdf",
  mimeType: "application/pdf",
  buffer: readFileSync(new URL("../../fixtures/convert/salt-marsh-p44.pdf", import.meta.url)),
};
