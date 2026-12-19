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
  kind: "talent" | "vitality" | "gold" | "addItem" | "removeItem" | "armour" | "keyword";
  by: number;
  label: string;
  /** Gold given "if you survive". */
  ifSurvive?: true;
  /** An item the text says grants Advantage in a fight. */
  advantage?: true;
  /** Why the app is not sure of this step, such as two amounts in one sentence that disagree. */
  unsure?: string;
  /** P42: read from a plain "restore N Vitality", for the converter report. */
  plainVitality?: true;
  /** P43: a Vitality loss printed as a Wound; armour can ignore it unless `ignoresArmour`. */
  wound?: true;
  ignoresArmour?: true;
}

const GOLD_IN = [
  // "add N gold pieces to your Coin Pouch", also after an item: "Add the X to your Equipment List and N gold pieces …"
  new RegExp(String.raw`\badd\b[^.;]*?\b${GOLD}\s+to ${POUCH}`, "gi"),
  // "N gold pieces (add these to your Coin Pouch)", or "(return these …)"
  new RegExp(String.raw`\b${AMOUNT} gold pieces\b[^()]{0,60}?\((?:add|return) (?:this|these|it|them)(?: back)? to ${POUCH}\)`, "gi"),
  // "you receive N gold pieces", "hands you N gold pieces", "you are paid N gold pieces"
  new RegExp(String.raw`\b(?:you receive|you are paid|is paid|hands you)(?: (?:an? |the )?(?:extra|further|reward of|pouch containing))? ${GOLD}`, "gi"),
];
const GOLD_OUT = [
  // "deduct N gold pieces from your Coin Pouch", "Ngp from your Coin Purse"
  new RegExp(String.raw`\b(?:deduct|remove|pay) ${GOLD}\s+from ${POUCH}`, "gi"),
  // "N gold pieces (remove this …)" or "(deduct these …)"
  new RegExp(String.raw`\b${AMOUNT} gold pieces\b[^()]{0,40}?\((?:remove|deduct) (?:this|these|it|them) from ${POUCH}\)`, "gi"),
];
/** "Deduct the money from …" with no number: the amount is the one gold amount in the sentence before. */
const DEDUCT_THE_MONEY = new RegExp(String.raw`^(?:deduct|remove|pay) the (?:money|gold|coins|sum|amount) from ${POUCH}`, "i");
/** "you find N gold pieces and an X", followed by "note these" or "add these". */
const FIND_GOLD = new RegExp(String.raw`\byou (?:find|discover) ${GOLD}(?: and (?:a |an )?([^.;,]+))?`, "i");
const NOTE_THESE = /\b(?:note|add) (?:these|them|this|it)\b/i;
/** A stake, a bet or an amount the player picks is later work, not a fixed change. */
const NOT_FIXED = /\b(?:up to|as many|as much|maximum|bet|bets|wager|stake|stakes|however many|whatever)\b/i;

const TALENT_IN = [
  // "drains you of N Talent"
  new RegExp(String.raw`\bdrains you of ${AMOUNT} talent\b`, "gi"),
];
/** "Reduce your Talent [and Vitality] by N". P42: a drain that lasts "until" or "while" something is Not applied yet. */
const REDUCE = new RegExp(String.raw`\breduce your talent( and (?:your )?vitality)? by ${AMOUNT}\b`, "gi");
/** P42: "Lose N Talent", "(lose N Talent)", "must lose", "deduct N Talent [and N Vitality]". */
const LOSE = new RegExp(String.raw`\b(?:lose|deduct) ${AMOUNT} talent(?: and ${AMOUNT} vitality)?\b`, "gi");
/** P42: "Take a Wound …, and also lose N Talent": the Wound, then the Talent. */
const WOUND_AND_LOSE = new RegExp(String.raw`\btake a wound\b[^.;]*?\band also lose ${AMOUNT} talent\b`, "gi");
/** P43: "Take a Wound", "Take two Wounds", "which ignores armour". */
const WOUND = new RegExp(String.raw`\btake (a|${AMOUNT}) wounds?\b(,?\s+(?:which ignores|ignoring) armou?r\b)?`, "gi");
const IGNORES_ARMOUR = /\b(?:which ignores|ignoring) armou?r\b/i;
/** P42: "restore N Talent [and N Vitality]". Not "restores", which describes an item. */
const RESTORE = new RegExp(String.raw`\brestore ${AMOUNT} talent(?: and ${AMOUNT} vitality)?\b`, "gi");
/**
 * P42: a plain "restore N Vitality" that stops at the maximum. Not "restores", which describes an item, and
 * not "restore your Vitality to its maximum", which names no amount.
 */
const RESTORE_VITALITY = new RegExp(String.raw`\brestore ${AMOUNT} vitality\b`, "gi");
/** P42: a die result ("On a roll of 1-3, …"): a step in it holds in a case the app cannot check. */
const DIE_CASE = /^(?:on a roll of|if you roll|a roll of)\b/i;
/** P42: a step that depends on having rations: an if-clause about rations, or rations followed by "(if you have any)". */
const RATION_CASE = /\bif you (?:have|hold|carry|don['’]t have|do not have)\b[^.;)]{0,30}\brations?\b|\brations?\b[^.;]*\(if you have any\)/i;
/** P42: a change that lasts until something ends it. */
const LASTING = /\b(?:until|while)\b/i;
const ITEM_ADD = /\b(?:add|note) the ([a-z][a-z' -]{1,40}?) (?:to|on) your equipment list\b/gi;
const ITEM_FOUND = /\byou have found the ([a-z][a-z' -]{1,40}?), which is\b/gi;
const ITEM_CROSS = /\bcross (?:off )?the ([^.;()]{2,160}?) (?:off|from) your equipment list\b/gi;
const ITEM_REMOVE_ANY = /\bremove (?:any|all|your) ([a-z][a-z -]{1,30}?) from your equipment list\b/gi;
const ARMOUR = /\bnote that your armour\b[^.;]*?\bdamaged\b/gi;
const GRANTS_ADVANTAGE = /\bgrants? advantage\b/i;
/** "If you survive, …": the steps after it apply only while Vitality is above 0. */
const SURVIVE_LEAD = /^if you (?:survive|are still alive)\b[^,]*,/i;

/** "Storm-cutlass" style label: first letter capital, the rest as printed. */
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
  // "Eel pies" → eel-pie; a name with "of" keeps its last word whole ("cask of the reeds").
  return /[^s]s$/.test(slug) && !/-of-/.test(slug) ? slug.slice(0, -1) : slug || "item";
}

/** "eel trap, net and float and the reed whistle" → four names; a name may hold "and" before the last one. */
function itemList(text: string): string[] {
  const pieces = text.split(/\s*,\s*/);
  const last = pieces.pop() ?? "";
  const cut = last.lastIndexOf(" and ");
  if (pieces.length > 0 && cut > 0) pieces.push(last.slice(0, cut), last.slice(cut + 5));
  else pieces.push(last);
  // "whichever …" or "any …" names no one item.
  return pieces.map((piece) => piece.trim()).filter((piece) => piece && !/^(?:whichever|any|all|your|every|some)\b/i.test(piece));
}

/** The gold amounts in a sentence. */
function goldAmounts(text: string): number[] {
  return [...text.matchAll(new RegExp(String.raw`\b${GOLD}`, "gi"))].map((match) => amountValue(match[1] ?? "")).filter((value) => Number.isFinite(value));
}

/** P42: a Talent change the app does not apply yet: one that lasts, or one in a case it cannot check. */
export interface ByHandStep {
  kind: "lasting" | "case";
  by: number;
}

/** P42: the Talent losses a sentence names, in printed order: amount and where it sits. */
function talentLosses(text: string): { at: number; end: number; by: number; vitality?: number; wound?: true }[] {
  const found: { at: number; end: number; by: number; vitality?: number; wound?: true }[] = [];
  for (const match of text.matchAll(WOUND_AND_LOSE)) {
    const at = match.index ?? 0;
    found.push({ at, end: at + match[0].length, by: -amountValue(match[1] ?? ""), vitality: -1, wound: true });
  }
  const patterns: [RegExp, (match: RegExpMatchArray) => { by: number; vitality?: number }][] = [
    [LOSE, (match) => ({ by: -amountValue(match[1] ?? ""), ...(match[2] ? { vitality: -amountValue(match[2]) } : {}) })],
    [REDUCE, (match) => ({ by: -amountValue(match[2] ?? ""), ...(match[1] ? { vitality: -amountValue(match[2] ?? "") } : {}) })],
    [TALENT_IN[0]!, (match) => ({ by: -amountValue(match[1] ?? "") })],
  ];
  for (const [pattern, read] of patterns) {
    for (const match of text.matchAll(pattern)) {
      const at = match.index ?? 0;
      const end = at + match[0].length;
      // One step per amount: "Take a Wound, and also lose one Talent" is read once.
      if (found.some((other) => at < other.end && other.at < end)) continue;
      found.push({ at, end, ...read(match) });
    }
  }
  return found.sort((a, b) => a.at - b.at);
}

/**
 * P42: the first Talent change in a section that the app does not apply yet: a loss that lasts ("until you
 * leave", "while using it"), or one in a die result or a rations case. Read from the same sentences as the
 * arrival steps. Null when there is none.
 */
export function byHandStep(units: readonly string[], skip: ReadonlySet<number>): ByHandStep | null {
  for (const [index, raw] of units.entries()) {
    if (skip.has(index) || !raw.trim()) continue;
    const losses = talentLosses(raw).filter((loss) => Number.isFinite(loss.by) && loss.by < 0);
    const first = losses[0];
    if (!first) continue;
    if (DIE_CASE.test(raw.trim()) || RATION_CASE.test(raw)) return { kind: "case", by: first.by };
    if (/^if\b/i.test(raw.trim()) && !SURVIVE_LEAD.test(raw)) continue;
    if (LASTING.test(raw)) return { kind: "lasting", by: first.by };
  }
  return null;
}

/** P47: one case of a die roll that changes a stat: its faces, the change, and what the text calls it. */
export interface DieCaseRead {
  from: number;
  to: number;
  stat: "talent" | "vitality";
  by: number;
  name?: string;
  line?: string;
}

/** P47: "On a roll of 1-3, …", "If you roll 4–6, …": the faces a die case covers. */
const DIE_RANGE = /^(?:on a roll of|if you roll|a roll of)\s+([1-6])(?:\s*(?:-|–|—|to)\s*([1-6]))?\b\s*[,:]?/i;
/** P47: "you have plucked a green one", "you pick a dry reed": what the case is, and the verb that took it. */
const PICKED = /\byou (?:have )?(picked|pick|plucked|pluck) (?:a|an) ([a-z]+) ([a-z]+)\b/i;

/** The one stat change a die case makes, or null when it makes none, several, or one the app does not read here. */
function caseChange(text: string): { stat: "talent" | "vitality"; by: number } | null {
  const losses = talentLosses(text);
  const restores = [...text.matchAll(RESTORE)];
  const vitality = [...text.matchAll(RESTORE_VITALITY)];
  if (losses.length + restores.length + vitality.length !== 1) return null;
  const loss = losses[0];
  if (loss) return loss.vitality === undefined && !loss.wound && Number.isFinite(loss.by) && loss.by < 0 ? { stat: "talent", by: loss.by } : null;
  const restore = restores[0];
  if (restore) return restore[2] ? null : { stat: "talent", by: amountValue(restore[1] ?? "") };
  return { stat: "vitality", by: amountValue(vitality[0]?.[1] ?? "") };
}

/**
 * P47: a die roll whose cases each change one stat and send the player nowhere ("If you roll 1-2, …; lose one
 * Talent." and "If you roll 3-6, …; restore one Vitality."). The cases must cover 1 to 6 once each, in order. A
 * case that names what was taken ("you pluck a green one") gives the row its name; "one" borrows the noun of
 * another case ("a dry reed"). Null for anything else, such as a die table that chooses the way on.
 */
export function dieRollCases(units: readonly string[], skip: ReadonlySet<number>): DieCaseRead[] | null {
  const found: (DieCaseRead & { verb?: string; adjective?: string; noun?: string })[] = [];
  for (const [index, raw] of units.entries()) {
    if (skip.has(index)) continue;
    const text = raw.trim();
    const range = DIE_RANGE.exec(text);
    if (!range) continue;
    if (/\bturn to\b/i.test(text)) return null;
    const change = caseChange(text);
    if (!change || !Number.isFinite(change.by) || change.by === 0) return null;
    const from = Number(range[1]);
    const to = Number(range[2] ?? range[1]);
    const picked = PICKED.exec(text);
    found.push({ from, to, ...change, ...(picked ? { verb: pastTense(picked[1]!.toLowerCase()), adjective: picked[2]!.toLowerCase(), noun: picked[3]!.toLowerCase() } : {}) });
  }
  if (found.length < 2) return null;
  let next = 1;
  for (const entry of found) {
    if (entry.from !== next || entry.to < entry.from) return null;
    next = entry.to + 1;
  }
  if (next !== 7) return null;
  const noun = found.find((entry) => entry.noun && entry.noun !== "one")?.noun;
  return found.map(({ verb, adjective, noun: own, ...entry }) => {
    const thing = own === "one" ? noun : own;
    if (!verb || !adjective || !thing) return entry;
    const article = /^[aeiou]/.test(adjective) ? "an" : "a";
    return { ...entry, name: `${adjective.charAt(0).toUpperCase()}${adjective.slice(1)} ${thing}`, line: `You ${verb} ${article} ${adjective} ${thing}.` };
  });
}

/** "pick" → "picked"; a verb already in the past stays. */
function pastTense(verb: string): string {
  return verb.endsWith("ed") ? verb : `${verb}ed`;
}

/**
 * P41: the steps a section takes as the player arrives, read from the sentences that are not part of a
 * test, a result or a choice, in printed order. Items are read only beside a gold step, so a section that
 * only mentions an item keeps today's wiring. P42: also "lose N Talent" and "deduct N Talent [and N
 * Vitality]", "Take a Wound, and also lose N Talent", "restore N Talent [and N Vitality]" and "restore N
 * Vitality". A loss that
 * lasts, or sits in a die result or a rations case, is Not applied yet (`byHandStep`); a restore that costs
 * gold or needs rations is a paid rest, later work.
 */
export function arrivalSteps(units: readonly string[], skip: ReadonlySet<number>): ReadStep[] {
  const found: { unit: number; at: number; step: ReadStep }[] = [];
  const items: { unit: number; at: number; step: ReadStep }[] = [];
  let golden = false;
  units.forEach((raw, index) => {
    if (skip.has(index) || !raw.trim()) return;
    if (DIE_CASE.test(raw.trim()) || RATION_CASE.test(raw)) return;
    const survive = SURVIVE_LEAD.exec(raw);
    // Any other condition ("if you have no lamp, …") is later work.
    if (!survive && /^if\b/i.test(raw)) return;
    const text = raw;
    const ifSurvive = survive ? { ifSurvive: true as const } : {};
    const add = (at: number, step: ReadStep, list = found) => list.push({ unit: index, at, step });
    const gold: { at: number; end: number; place?: number; by: number }[] = [];
    if (!NOT_FIXED.test(text)) {
      // A step sits where its amount is printed, so "Add the X … and N gold pieces" adds the X first.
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
      // Two amounts in one sentence that disagree; the same amount said twice agrees.
      const others = amounts.filter((value) => value !== Math.abs(entry.by));
      const unsure = kept.length === 1 && others.length > 0 ? { unsure: "Two gold amounts in this sentence disagree." } : {};
      add(entry.place ?? entry.at, { kind: "gold", by: entry.by, label: "", ...ifSurvive, ...unsure });
      golden = true;
    }
    if (!LASTING.test(text)) {
      for (const loss of talentLosses(text)) {
        // "Take a Wound, and also lose one Talent": the Wound comes first.
        if (loss.wound && loss.vitality !== undefined) {
          const ignores = IGNORES_ARMOUR.test(text.slice(loss.at, loss.end)) ? { ignoresArmour: true as const } : {};
          add(loss.at, { kind: "vitality", by: loss.vitality, label: "", wound: true, ...ignores });
          add(loss.at + 1, { kind: "talent", by: loss.by, label: "" });
        } else {
          add(loss.at, { kind: "talent", by: loss.by, label: "" });
          if (loss.vitality !== undefined) add(loss.at + 1, { kind: "vitality", by: loss.vitality, label: "" });
        }
      }
    }
    // P43: "Take a Wound" on arrival, unless "and also lose N Talent" read it above.
    if (!LASTING.test(text)) {
      for (const match of text.matchAll(WOUND)) {
        const at = match.index ?? 0;
        if (found.some((entry) => entry.unit === index && entry.step.wound && entry.at >= at && entry.at < at + match[0].length + 40)) continue;
        const by = (match[1] ?? "").toLowerCase() === "a" ? 1 : amountValue(match[2] ?? match[1] ?? "");
        if (Number.isFinite(by) && by > 0) add(at, { kind: "vitality", by: -by, label: "", wound: true, ...(match[3] ? { ignoresArmour: true as const } : {}) });
      }
    }
    // P42: a rest that costs gold is a paid rest, later work.
    if (goldAmounts(text).length === 0) {
      for (const match of text.matchAll(RESTORE)) {
        const at = match.index ?? 0;
        add(at, { kind: "talent", by: amountValue(match[1] ?? ""), label: "" });
        if (match[2]) add(at + 1, { kind: "vitality", by: amountValue(match[2]), label: "" });
      }
      for (const match of text.matchAll(RESTORE_VITALITY)) add(match.index ?? 0, { kind: "vitality", by: amountValue(match[1] ?? ""), label: "", plainVitality: true });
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
    // P43: armour damage is a step of its own, read with or without gold beside it.
    for (const match of text.matchAll(ARMOUR)) add(match.index ?? 0, { kind: "armour", by: 0, label: "Damaged, needs repair" });
    // P48: "Gain the keyword X" in the passage is gained on arrival.
    for (const match of text.matchAll(/\bgain the keyword ([A-Z][A-Za-z]{0,40}(?:-[A-Za-z]{1,40})?)\b/gi)) add(match.index ?? 0, { kind: "keyword", by: 0, label: match[1] ?? "" });
  });
  const valid = found.filter((entry) => entry.step.kind === "gold" || entry.step.kind === "keyword" || Number.isFinite(entry.step.by));
  if (valid.length === 0) return [];
  return [...valid, ...(golden ? items : [])].sort((a, b) => a.unit - b.unit || a.at - b.at).map((entry) => entry.step);
}

/**
 * P41: a choice that asks for gold. `amount` is null when the label names no amount ("and have enough
 * gold"); the caller then ties it to the destination's charge on arrival. `charge` is true when the
 * choice itself pays ("pay N gold pieces and turn to M", or "deduct" them). Null for a choice that asks for
 * no gold, or says the player lacks it ("not enough gold").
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

/** P41, a test result: "drains you of N Talent", "pays you another N gold pieces", "N more gold pieces". */
export const RESULT_GOLD = new RegExp(String.raw`\b(?:(?:pays|gives|hands) you (?:another|a further|an extra) ${GOLD}|${AMOUNT} more gold pieces\b)`, "gi");
export const RESULT_DRAIN = new RegExp(String.raw`\bdrains you of ${AMOUNT} talent\b`, "gi");
/** P41, a pass before a price: "accepts N gold pieces instead of M". */
export const INSTEAD_PRICE = new RegExp(String.raw`\b(?:accepts|takes|charges(?: you)?) ${GOLD}\s+instead of ${AMOUNT}\b`, "i");
