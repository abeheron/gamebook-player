/**
 * P41: reading gold paid or charged, lost Talent, and items given or taken from a section's sentences.
 * Only short rule idioms are matched, such as "add N gold pieces to your Coin Pouch", "(deduct one
 * Talent)" or "you must have at least N gold pieces". Nothing here keeps or rewrites the passage: the
 * importer wires steps from the sentences and leaves the words where they are.
 */

const SMALL = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** A whole number as digits or as words up to two hundred: "12", "twelve", "thirty-five", "two hundred". */
export const AMOUNT = String.raw`(\d{1,4}|(?:(?:one|two|a) hundred(?:(?: and)? (?:${TENS.slice(2).join("|")})(?:[- ](?:${SMALL.slice(1, 10).join("|")}))?| and (?:${SMALL.slice(1).join("|")}))?)|(?:${TENS.slice(2).join("|")})(?:[- ](?:${SMALL.slice(1, 10).join("|")}))?|${SMALL.slice().reverse().join("|")})`;

/** "twelve" → 12, "two hundred" → 200, "35" → 35. NaN for anything else. */
export function amountValue(raw: string): number {
  const text = raw.trim().toLowerCase();
  if (/^\d{1,4}$/.test(text)) return Number(text);
  let total = 0;
  let rest = text;
  const hundred = /^(one|two|a) hundred(?: and)?\s*/.exec(rest);
  if (hundred) {
    total += (hundred[1] === "two" ? 2 : 1) * 100;
    rest = rest.slice(hundred[0].length);
  }
  if (!rest) return total;
  const parts = rest.split(/[- ]/);
  const [first, second] = parts;
  if (parts.length > 2 || first === undefined) return Number.NaN;
  const tens = TENS.indexOf(first);
  if (tens >= 2) {
    const unit = second === undefined ? 0 : SMALL.indexOf(second);
    if (unit < 0 || unit > 9) return Number.NaN;
    return total + tens * 10 + unit;
  }
  const small = SMALL.indexOf(first);
  if (small < 0 || second !== undefined) return Number.NaN;
  return total + small;
}

/** "N gold pieces", "Ngp". */
const GOLD = String.raw`${AMOUNT}\s*(?:gold pieces?|gold coins?|gp)\b`;
const POUCH = String.raw`your coin (?:pouch|purse)`;

/** One step read on arrival, in printed order. */
export interface ReadStep {
  kind: "talent" | "vitality" | "gold" | "addItem" | "removeItem" | "armour";
  by: number;
  label: string;
  /** Gold given "if you survive". */
  ifSurvive?: true;
  /** An item the text says grants Advantage in a fight. */
  advantage?: true;
  /** Why the app is not sure of this step, such as two amounts in one sentence that disagree. */
  unsure?: string;
}

const GOLD_IN = [
  // "add thirty gold pieces to your Coin Pouch", "Add the X to your Equipment List and thirty gold pieces to your Coin Pouch"
  new RegExp(String.raw`\badd\b[^.;]*?\b${GOLD}\s+to ${POUCH}`, "gi"),
  // "twelve gold pieces (add this to your Coin Pouch)", "ten gold pieces (return these to your Coin Pouch)"
  new RegExp(String.raw`\b${AMOUNT} gold pieces\b[^()]{0,60}?\((?:add|return) (?:this|these|it|them)(?: back)? to ${POUCH}\)`, "gi"),
  // "you receive an extra five gold pieces", "hands you the reward of fifty gold pieces", "you are paid ten gold pieces"
  new RegExp(String.raw`\b(?:you receive|you are paid|is paid|hands you)(?: (?:an? |the )?(?:extra|further|reward of|pouch containing))? ${GOLD}`, "gi"),
];
const GOLD_OUT = [
  // "deduct twelve gold pieces from your Coin Pouch", "(deduct 10gp from your Coin Purse)"
  new RegExp(String.raw`\b(?:deduct|remove|pay) ${GOLD}\s+from ${POUCH}`, "gi"),
  // "the room costs only five gold pieces (remove this from your Coin Pouch)"
  new RegExp(String.raw`\b${AMOUNT} gold pieces\b[^()]{0,40}?\((?:remove|deduct) (?:this|these|it|them) from ${POUCH}\)`, "gi"),
];
/** "Deduct the money from your Coin Pouch." The amount is the one gold amount in the sentence before. */
const DEDUCT_THE_MONEY = new RegExp(String.raw`^(?:deduct|remove|pay) the (?:money|gold|coins|sum|amount) from ${POUCH}`, "i");
/** "you find five gold pieces and a scroll …" followed by "Note these" or "add these". */
const FIND_GOLD = new RegExp(String.raw`\byou (?:find|discover) ${GOLD}(?: and (?:a |an )?([^.;,]+))?`, "i");
const NOTE_THESE = /\b(?:note|add) (?:these|them|this|it)\b/i;
/** A stake, a bet or an amount the player picks is later work, not a fixed change. */
const NOT_FIXED = /\b(?:up to|as many|as much|maximum|bet|bets|wager|stake|stakes|however many|whatever)\b/i;

const TALENT_IN = [
  // "the spirit drains you of one Talent"
  new RegExp(String.raw`\bdrains you of ${AMOUNT} talent\b`, "gi"),
  // "(deduct one Talent)"
  new RegExp(String.raw`\(deduct ${AMOUNT} talent\)`, "gi"),
];
/** "Reduce your Talent and your Vitality by two." Not "until you leave", which is later work. */
const REDUCE = new RegExp(String.raw`\breduce your talent( and your vitality)? by ${AMOUNT}\b`, "gi");
const ITEM_ADD = /\b(?:add|note) the ([a-z][a-z' -]{1,40}?) (?:to|on) your equipment list\b/gi;
const ITEM_FOUND = /\byou have found the ([a-z][a-z' -]{1,40}?), which is\b/gi;
const ITEM_CROSS = /\bcross (?:off )?the ([^.;()]{2,160}?) (?:off|from) your equipment list\b/gi;
const ITEM_REMOVE_ANY = /\bremove (?:any|all|your) ([a-z][a-z -]{1,30}?) from your equipment list\b/gi;
const ARMOUR = /\bnote that your armour\b[^.;]*?\bdamaged\b/gi;
const GRANTS_ADVANTAGE = /\bgrants? advantage\b/i;
/** "If you survive this ordeal, …": the steps after it apply only while Vitality is above 0. */
const SURVIVE_LEAD = /^if you (?:survive|are still alive)\b[^,]*,/i;

/** "Corsair cutlass" style label: first letter capital, the rest as printed. */
export function itemLabel(raw: string): string {
  const text = raw.trim().replace(/^(?:the|a|an)\s+/i, "").replace(/\s+/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** An item id from its label. A plural such as "Rations" names the same item as "Ration". */
export function itemId(label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return /[^s]s$/.test(slug) ? slug.slice(0, -1) : slug || "item";
}

/** "frog idol, skull and crossbones earring and the gold framed mirror" → three names. */
function itemList(text: string): string[] {
  const pieces = text.split(/\s*,\s*/);
  const last = pieces.pop() ?? "";
  const cut = last.lastIndexOf(" and ");
  if (pieces.length > 0 && cut > 0) pieces.push(last.slice(0, cut), last.slice(cut + 5));
  else pieces.push(last);
  // "whichever weapon you want …" names no one item.
  return pieces.map((piece) => piece.trim()).filter((piece) => piece && !/^(?:whichever|any|all|your|every|some)\b/i.test(piece));
}

/** The gold amounts in a sentence. */
function goldAmounts(text: string): number[] {
  return [...text.matchAll(new RegExp(String.raw`\b${GOLD}`, "gi"))].map((match) => amountValue(match[1] ?? "")).filter((value) => Number.isFinite(value));
}

/**
 * P41: the steps a section takes as the player arrives, read from the sentences that are not part of a
 * test, a result or a choice, in printed order. Items are read only beside a gold or Talent step, so a
 * section that only mentions an item keeps today's wiring.
 */
export function arrivalSteps(units: readonly string[], skip: ReadonlySet<number>): ReadStep[] {
  const found: { unit: number; at: number; step: ReadStep }[] = [];
  const items: { unit: number; at: number; step: ReadStep }[] = [];
  units.forEach((raw, index) => {
    if (skip.has(index) || !raw.trim()) return;
    const survive = SURVIVE_LEAD.exec(raw);
    // Any other condition ("if you don't have any rations, …") is later work.
    if (!survive && /^if\b/i.test(raw)) return;
    const text = raw;
    const ifSurvive = survive ? { ifSurvive: true as const } : {};
    const add = (at: number, step: ReadStep, list = found) => list.push({ unit: index, at, step });
    const gold: { at: number; end: number; place?: number; by: number }[] = [];
    if (!NOT_FIXED.test(text)) {
      // A step sits where its amount is printed, so "Add the X … and thirty gold pieces" adds the X first.
      const read = (match: RegExpMatchArray, sign: 1 | -1) => {
        const start = match.index ?? 0;
        const amount = match[1] ?? "";
        gold.push({ at: start, end: start + match[0].length, place: start + Math.max(0, match[0].toLowerCase().indexOf(amount.toLowerCase())), by: sign * amountValue(amount) });
      };
      for (const pattern of GOLD_IN) for (const match of text.matchAll(pattern)) read(match, 1);
      for (const pattern of GOLD_OUT) for (const match of text.matchAll(pattern)) read(match, -1);
      if (DEDUCT_THE_MONEY.test(text.trim())) {
        const before = goldAmounts(units[index - 1] ?? "");
        const [only] = before;
        if (only !== undefined && before.every((value) => value === only)) gold.push({ at: 0, end: text.length, by: -only });
      }
      const find = FIND_GOLD.exec(text);
      if (find && (NOTE_THESE.test(text.slice((find.index ?? 0) + find[0].length)) || NOTE_THESE.test(units[index + 1] ?? ""))) {
        gold.push({ at: find.index ?? 0, end: (find.index ?? 0) + find[0].length, by: amountValue(find[1] ?? "") });
        const thing = find[2]?.trim();
        if (thing) {
          const spell = /\b(?:written|inscribed with) (?:a |an )?(.+)$/i.exec(thing);
          add((find.index ?? 0) + 1, { kind: "addItem", by: 0, label: itemLabel(spell?.[1] ?? thing) }, items);
        }
      }
    }
    // One step per amount: two patterns that read the same words count once.
    gold.sort((a, b) => a.at - b.at || b.end - a.end);
    const kept: typeof gold = [];
    for (const entry of gold) if (!kept.some((other) => entry.at < other.end && other.at < entry.end)) kept.push(entry);
    const amounts = goldAmounts(text);
    for (const entry of kept) {
      if (!Number.isFinite(entry.by) || entry.by === 0) continue;
      // Two amounts in one sentence that disagree ("deduct 20 …, if you don't have 20 …" agrees).
      const others = amounts.filter((value) => value !== Math.abs(entry.by));
      const unsure = kept.length === 1 && others.length > 0 ? { unsure: "Two gold amounts in this sentence disagree." } : {};
      add(entry.place ?? entry.at, { kind: "gold", by: entry.by, label: "", ...ifSurvive, ...unsure });
    }
    for (const pattern of TALENT_IN) {
      for (const match of text.matchAll(pattern)) add(match.index ?? 0, { kind: "talent", by: -amountValue(match[1] ?? ""), label: "" });
    }
    if (!/\b(?:until|while)\b/i.test(text)) {
      for (const match of text.matchAll(REDUCE)) {
        const by = -amountValue(match[2] ?? "");
        add(match.index ?? 0, { kind: "talent", by, label: "" });
        if (match[1]) add((match.index ?? 0) + 1, { kind: "vitality", by, label: "" });
      }
    }
    for (const match of text.matchAll(ITEM_ADD)) add(match.index ?? 0, { kind: "addItem", by: 0, label: itemLabel(match[1] ?? "") }, items);
    for (const match of text.matchAll(ITEM_FOUND)) {
      const advantage = GRANTS_ADVANTAGE.test(text) || GRANTS_ADVANTAGE.test(units[index + 1] ?? "");
      add(match.index ?? 0, { kind: "addItem", by: 0, label: itemLabel(match[1] ?? ""), ...(advantage ? { advantage: true as const } : {}) }, items);
    }
    for (const match of text.matchAll(ITEM_CROSS)) {
      for (const [offset, name] of itemList(match[1] ?? "").entries()) add((match.index ?? 0) + offset, { kind: "removeItem", by: 0, label: itemLabel(name) }, items);
    }
    for (const match of text.matchAll(ITEM_REMOVE_ANY)) add(match.index ?? 0, { kind: "removeItem", by: 0, label: itemLabel(match[1] ?? "") }, items);
    for (const match of text.matchAll(ARMOUR)) add(match.index ?? 0, { kind: "armour", by: 0, label: "Damaged, needs repair" }, items);
  });
  const valid = found.filter((entry) => entry.step.kind === "gold" || Number.isFinite(entry.step.by));
  if (valid.length === 0) return [];
  return [...valid, ...items].sort((a, b) => a.unit - b.unit || a.at - b.at).map((entry) => entry.step);
}

/**
 * P41: a choice that asks for gold. `amount` is null when the label names no amount ("and have enough
 * gold"); the caller then ties it to the destination's charge on arrival. `charge` is true when the
 * choice itself pays ("deduct N gold pieces from your Coin Pouch and turn to M"). Null for a choice that
 * asks for no gold, or says the player lacks it ("If you do not have enough gold, turn to N").
 */
export function goldGate(label: string): { amount: number | null; charge: boolean } | null {
  if (/\b(?:do not|don['’]t|not|cannot|can['’]t) (?:have |afford )?(?:enough|the|any|\w+ gold)\b/i.test(label) || /\bnot enough\b/i.test(label)) return null;
  const pay = new RegExp(String.raw`\b(?:deduct|pay) ${GOLD}\s+(?:from ${POUCH}\s+)?and turn to\b`, "i").exec(label);
  if (pay) return { amount: amountValue(pay[1] ?? ""), charge: true };
  const needs = [
    new RegExp(String.raw`\bmust have at least ${GOLD}`, "i"),
    new RegExp(String.raw`\b(?:and|if) you have ${GOLD}`, "i"),
    new RegExp(String.raw`^if you have\b[^.]*?\bfor ${GOLD}`, "i"),
  ];
  for (const pattern of needs) {
    const match = pattern.exec(label);
    if (match) return { amount: amountValue(match[1] ?? ""), charge: false };
  }
  if (/\b(?:have )?enough (?:gold(?: pieces)?|coins|money)\b/i.test(label)) {
    const [only, ...more] = goldAmounts(label);
    return { amount: only !== undefined && more.every((value) => value === only) ? only : null, charge: false };
  }
  return null;
}

/** P41, a test result: "drains you of one Talent", "pays you another five gold pieces", "N more gold pieces". */
export const RESULT_GOLD = new RegExp(String.raw`\b(?:(?:pays|gives|hands) you (?:another|a further|an extra) ${GOLD}|${AMOUNT} more gold pieces\b)`, "gi");
export const RESULT_DRAIN = new RegExp(String.raw`\bdrains you of ${AMOUNT} talent\b`, "gi");
/** P41, a pass before a price: "he accepts fifteen gold pieces instead of twenty". */
export const INSTEAD_PRICE = new RegExp(String.raw`\b(?:accepts|takes|charges(?: you)?) ${GOLD}\s+instead of ${AMOUNT}\b`, "i");
