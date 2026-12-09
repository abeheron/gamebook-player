import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";
import { demoSystem } from "../src/format/demo";
import { convertBytes, useNodePdf } from "../src/format/extract-book";
import { countDraft, formatCounts, itemLines, routeDraft } from "../src/format/structure-book";

const file = process.argv[2];
if (!file) {
  process.stderr.write("Usage: npm run convert:check -- <file>\n");
  process.exit(1);
}

const require = createRequire(import.meta.url);
const worker = pathToFileURL(require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs")).href;
const fonts = new URL("./", pathToFileURL(require.resolve("pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf"))).href;
useNodePdf(worker, fonts);

const result = await convertBytes(readFileSync(file), basename(file), demoSystem);
if (!result.ok) {
  process.stderr.write(`${result.error}\n`);
  process.exit(1);
}
process.stdout.write(`${formatCounts(countDraft(result.draft))}\n`);
// P39: how each section will play. Section numbers only, never passage text.
const routing = routeDraft(result.draft, demoSystem);
const lines: [string, string[]][] = [
  ["fight win to choices, wired", routing.fightWinChoices],
  ["ordered enter jumps, wired", routing.enterJumps],
  ["enemy name from the text, wired", routing.enemyFromText],
  ["play manually", routing.manual],
  ["ending: you won", routing.won],
  ["back matter", routing.backMatter],
  ["blocks import", routing.blocksImport],
  // P41: amounts and targets only, never names.
  ["gold changes, wired", routing.goldChanges],
  ["gold gates, wired", routing.goldGates],
  ["talent changes, wired", routing.talentChanges],
  // P42: section numbers only.
  ["arrival talent losses, wired", routing.arrivalTalentLosses],
  ["stay-here talent tests, wired", routing.stayTalentTests],
  ["move-on talent results, reported", routing.moveOnTalentResults],
  ["poison fights, wired", routing.poisonFights],
  ["plain restores, wired", routing.plainRestores],
  ["plain vitality restores, wired", routing.plainVitalityRestores],
  ["not applied yet", routing.notAppliedYet],
  // P43: one line per printed wording, section numbers only.
  ["armour damaged (note that your armour … is damaged), wired", routing.armourDamage],
  ["armour repaired on arrival (armour … repaired), wired", routing.armourRepaired],
  ["armour repair offers (can repair … armour), wired", routing.armourRepairOffers],
  ["wounds armour can ignore (Take a Wound), wired", routing.woundsArmourCanIgnore],
  ["wounds that ignore armour (which ignores armour), wired", routing.woundsIgnoringArmour],
  ["armour skill tests (penalty while worn)", routing.armourSkillTests],
  ["restores to the maximum (restore … to their maximum), wired", routing.restoresToMax],
  ["pay here rests (restore … beside a price), wired", routing.payHere],
  ["lasting until (until you leave / until you return), wired", routing.lastingUntil],
  ["lasting by hand (while using it), wired", routing.lastingWhileUsing],
  ["test for each wound (If you Take a Wound, … Test X), wired", routing.woundTests],
  ["wound ends the fight (If you Take a Wound … turn to N), wired", routing.woundEndsFight],
  ["test before the fight with a spell box, wired", routing.edgeTests],
  ["test taken twice (Test X twice), wired", routing.testTwice],
  // P44: items, section numbers only.
  ...itemLines(result.draft),
  ["CHECK", routing.blocksImport],
];
for (const [label, list] of lines) process.stdout.write(`${label}: ${list.length}${list.length > 0 ? ` (${list.join(list.some((entry) => entry.includes(":")) ? "; " : ", ")})` : ""}\n`);
