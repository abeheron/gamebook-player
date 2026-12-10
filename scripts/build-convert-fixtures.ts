import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";
import JSZip from "jszip";

const root = resolve(import.meta.dirname, "../tests/fixtures/convert");
const pages = readFileSync(resolve(root, "copper-lantern.txt"), "utf8").split("\f");

/** P40: file names to build, such as `salt-marsh-p40.pdf`. With none, every fixture is rebuilt. */
const only = process.argv.slice(2);
const wanted = (name: string) => only.length === 0 || only.includes(name);

mkdirSync(root, { recursive: true });

if (wanted("copper-lantern.pdf")) await writePdf("copper-lantern.pdf", "The Copper Lantern", pages);
// P39: an original draft with a Manual section, a fight whose win opens a die table, an unnamed enemy, an ending and back matter.
if (wanted("salt-marsh-p39.pdf")) await writePdf("salt-marsh-p39.pdf", "The Salt Marsh Draft", readFileSync(resolve(root, "salt-marsh-p39.txt"), "utf8").split("\f"));
// P40: an original draft whose §280 starts with a keyword check and a box check. The unsure copy spells the keyword
// "Lanternbearer" in the check, which the book's keyword list does not hold.
// P41: an original draft with gold paid and charged, a gold check on an option, a Talent drain, and §372, whose
// arrival steps include armour damage the app cannot apply yet.
// P42: an original draft with Talent lost on arrival (§380), a test whose fail takes Talent and turns on (§382),
// a fight whose first Wound also takes Talent (§385), a loss Not applied yet (§387), a restore (§390) and a plain
// Vitality restore beside an item that restores (§392).
// P43: an original draft with armour damaged on arrival (§400), a Wound armour can ignore (§401), Pay here (§403),
// a repair offer (§404), a restore to the maximum (§405), a lasting loss (§406), Wound hooks (§408, §409) and a
// test taken twice (§413).
// P44: an original draft with a shop that buys treasure (§415), a find (§416), a gift (§417), an item route and its
// negative (§418), rations ruined on arrival (§421) and a ration eaten (§422).
for (const name of ["salt-marsh-p40", "salt-marsh-p40-unsure", "salt-marsh-p41", "salt-marsh-p42", "salt-marsh-p43", "salt-marsh-p44"]) {
  if (wanted(`${name}.pdf`)) await writePdf(`${name}.pdf`, "The Salt Marsh Draft", withStubs(readFileSync(resolve(root, `${name}.txt`), "utf8").split("\f")));
}
// Follow-up 1: an original draft whose item names are bold (written **so** in the text), one bold name split across
// two lines (§443) and one across a page (§448), with a gift by "You take the items", a find, a loss after a question,
// a neither route and a route that is always open.
if (wanted("salt-marsh-fu1.pdf")) {
  const [before = "", after = ""] = readFileSync(resolve(root, "salt-marsh-fu1.txt"), "utf8").split(/(?<=\*\*silver eel)\n/);
  await writePdf("salt-marsh-fu1.pdf", "The Salt Marsh Draft", withStubs([before, after]), true);
}

/**
 * P40: the draft keeps the handoff's section numbers (§280 on), so every other number up to the last is a
 * one-line stub that turns to the first real section. The numbering then starts at 1 and has no gaps.
 */
function withStubs(texts: string[]): string[] {
  const numbers = new Set(texts.join("\n").split("\n").flatMap((line) => /^(\d{1,4})\.$/.exec(line.trim())?.[1] ?? []).map(Number));
  const first = Math.min(...numbers);
  const last = Math.max(...numbers);
  const stubs = (from: number, to: number) => {
    const lines: string[] = [];
    for (let number = from; number <= to; number += 1) if (!numbers.has(number)) lines.push(`${number}.`, "Mist lies on the reeds.", `Turn to ${first}.`);
    const pages: string[] = [];
    for (let at = 0; at < lines.length; at += 30) pages.push(lines.slice(at, at + 30).join("\n"));
    return pages;
  };
  return [...stubs(1, first - 1), ...texts, ...stubs(first + 1, last)];
}

async function writePdf(name: string, title: string, texts: string[], boldMarks = false): Promise<void> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setAuthor("Original sample");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const boldFont = boldMarks ? await pdf.embedFont(StandardFonts.HelveticaBold) : font;
  let bold = false;
  for (const pageText of texts) {
    const page = pdf.addPage([612, 792]);
    let y = 740;
    for (const line of pageText.split("\n")) {
      const text = line.trim();
      if (!text) {
        y -= 16;
        continue;
      }
      if (boldMarks) {
        // Word by word, so a **bold** run is its own text item; the bold state carries over lines and pages.
        let x = 72;
        const size = /^\d{1,4}\.$/.test(text) ? 16 : 12;
        for (const word of text.split(" ")) {
          word.split("**").forEach((piece, index) => {
            if (index > 0) bold = !bold;
            if (!piece) return;
            const face = bold ? boldFont : font;
            page.drawText(piece, { x: size === 16 ? (612 - face.widthOfTextAtSize(piece, size)) / 2 : x, y, size, font: face });
            x += face.widthOfTextAtSize(piece, size);
          });
          x += font.widthOfTextAtSize(" ", size);
        }
        y -= 22;
        continue;
      }
      const size = /^\d{1,4}\.$/.test(text) ? 16 : 12;
      // A line wider than the page is wrapped between words, as a printed page would.
      for (const piece of wrap(text, (value) => font.widthOfTextAtSize(value, size), 468)) {
        const width = font.widthOfTextAtSize(piece, size);
        const x = /^\d{1,4}\.$/.test(piece) ? (612 - width) / 2 : 72;
        page.drawText(piece, { x, y, size, font });
        y -= 22;
      }
    }
  }
  writeFileSync(resolve(root, name), await pdf.save());
}

if (wanted("scanned.pdf")) {
  const blank = await PDFDocument.create();
  blank.addPage([612, 792]);
  writeFileSync(resolve(root, "scanned.pdf"), await blank.save());
}
if (wanted("unreadable.bin")) writeFileSync(resolve(root, "unreadable.bin"), Buffer.from("this is not a book file\n"));

const epubPages = pages.map((page) =>
  page
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p>${escapeXml(line)}</p>`)
    .join("\n"),
);
if (wanted("paper-moth.epub")) await writeEpub(resolve(root, "paper-moth.epub"), "The Paper Moth", epubPages, false);
if (wanted("protected.epub")) await writeEpub(resolve(root, "protected.epub"), "Locked sample", ["<p>Locked.</p>"], true);

async function writeEpub(path: string, title: string, bodies: string[], locked: boolean): Promise<void> {
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`,
  );
  if (locked) {
    zip.file("META-INF/encryption.xml", `<?xml version="1.0" encoding="UTF-8"?><encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"/>`);
  }
  const items = bodies
    .map((_, index) => `<item id="p${index + 1}" href="p${index + 1}.xhtml" media-type="application/xhtml+xml"/>`)
    .join("");
  const spine = bodies.map((_, index) => `<itemref idref="p${index + 1}"/>`).join("");
  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="id" version="3.0">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="id">original-sample</dc:identifier>
<dc:title>${escapeXml(title)}</dc:title>
<dc:creator>Original sample</dc:creator>
<dc:language>en</dc:language>
</metadata>
<manifest>${items}</manifest>
<spine>${spine}</spine>
</package>`,
  );
  bodies.forEach((body, index) => {
    zip.file(
      `OEBPS/p${index + 1}.xhtml`,
      `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${escapeXml(title)}</title></head><body>
${body}
</body></html>`,
    );
  });
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, await zip.generateAsync({ type: "nodebuffer" }));
}

function wrap(text: string, measure: (value: string) => number, max: number): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of text.split(" ")) {
    const next = current ? `${current} ${word}` : word;
    if (current && measure(next) > max) {
      lines.push(current);
      current = word;
    } else current = next;
  }
  if (current) lines.push(current);
  return lines;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
