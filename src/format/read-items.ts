import type { Condition, Effect, ItemSpec, Obstacle, Offer, Take, WeaponType } from "./types";
import { AMOUNT, amountValue, itemId } from "./read-gold";

/**
 * P44: reading items from a section's sentences: shop price lines, treasure sales, finds the player may take,
 * items given on arrival, items lost on arrival, item routes, rations eaten, a meal, a lost weapon, a fight
 * already unarmed, a test with a modifier per heavy item, a bow-or-spell obstacle, the rope exception and
 * items picked up again. Only sentence shapes are read (the importer sees no bold), and nothing here keeps or
 * rewrites the passage. Spells and scrolls are listed, never wired.
 */
export interface ItemReading {
  /** Price-line rows ("Rope (+1 climbing, heavy) 50gp") or a priced offer sentence. */
  buys: Offer[];
  sells: boolean;
  /** Finds the player may take, and gifts (required). */
  takes: Take[];
  /** Gifts read from "you find" with no "take": taken as given, and listed as unsure. */
  probable: boolean;
  /** Losses on arrival, in printed order. */
  losses: Effect[];
  /** An either-or loss on arrival (one of two things, the player picks): the two things, as printed. */
  loseEither: string[] | null;
  /** Item routes: destination → condition. */
  routes: { to: string; when: Condition }[];
  eat: boolean;
  meal: boolean;
  weaponLost: boolean;
  unarmed: boolean;
  perHeavy: boolean;
  obstacle: Obstacle | null;
  rope: boolean;
  pickUp: boolean;
  spells: boolean;
}

const WEAPON_WORDS: Record<string, WeaponType> = { "one-handed": "one-handed", long: "long", "two-handed": "two-handed", ranged: "ranged" };
const SPELL = /\b(spell|scroll)\b/i;
/** P49: the six spells the app casts. Any other spell is still listed as not read. */
const SPELL_NAMES = "dispel|fireball|flight|heal|invulnerability|swim";
const KNOWN_SPELL = new RegExp(String.raw`\b(?:(?:${SPELL_NAMES})\s+spell|scroll\s+of\s+(?:${SPELL_NAMES}))\b`, "i");
/** Words that end a name in a sentence. */
const NAME_END = /\s*(?:[,.;:!?(]|\bwhich\b|\bthat\b|\bwith\b|\bfrom\b|\bfor\b|\bon\b|\bin\b|\binto\b|\bto\b|\bif\b|\bbut\b|\bas\b|\bwhen\b|\bbefore\b|\bback\b|\balong\b|\band (?=(?:a|an|the|some|you|want|wish)\b))/i;

function sentences(passage: string): string[] {
  return passage.replace(/\s+/g, " ").split(/(?<=[.!?'’])\s+(?=[A-Z'‘(])/);
}

/** "a gold torc" → "Gold torc"; cut at the first word that ends a name. */
function cleanName(raw: string): string {
  const cut = raw.split(NAME_END)[0] ?? "";
  const name = cut.replace(/^(?:a|an|the|some|your|this|these|two|three|four|five|another)\s+/i, "").trim();
  if (!name || name.length > 40 || /\b(you|your|it|them|him|her|they)\b/i.test(name) || /^(want|wish|would|are|can|do|have|both)\b/i.test(name) || /\d|^gold$|\b(gold pieces|value|number|look|pay|one|scrolls?|reward|pouch containing)\b/i.test(name)) return "";
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** "(treasure, 30gp, heavy)", "(+1 climbing, heavy)", "(one-handed weapon)" after a name. */
function tagged(label: string, tag: string | undefined, count = 1): ItemSpec {
  const spec: ItemSpec = { id: itemId(label), label, ...(count > 1 ? { count } : {}) };
  const text = (tag ?? "").toLowerCase();
  const treasure = /treasure,\s*(\d+)\s*gp/.exec(text);
  if (treasure) spec.treasure = Number(treasure[1]);
  if (/\bheavy\b/.test(text)) spec.heavy = /two heavy items/.test(text) ? 2 : 1;
  const weapon = /(one-handed|two-handed|long|ranged) weapon/.exec(text) ?? /(?:^|[(,;]\s*)(one-handed|two-handed|long|ranged)\s*(?=[,;)]|$)/.exec(text.trim());
  if (weapon?.[1]) spec.weapon = WEAPON_WORDS[weapon[1]];
  if (/\+\d/.test(text)) spec.held = true;
  if (/^light armour$/i.test(label)) spec.armour = "light";
  if (/^medium armour$/i.test(label)) spec.armour = "medium";
  if (/^shield$/i.test(label)) spec.shield = true;
  if (/^rations?$/i.test(label)) Object.assign(spec, { id: "ration", label: "Ration" });
  if (!spec.weapon && spec.treasure === undefined && !/^ornamental\b/i.test(label) && /^(sword|spear|bow|axe|club|dagger|cutlass|macuahuitl)$/i.test(label.split(" ").pop() ?? "")) {
    spec.weapon = /bow$/i.test(label) ? "ranged" : /spear$/i.test(label) ? "long" : "one-handed";
    spec.heavy = spec.heavy ?? 1;
  }
  if (spec.weapon || spec.armour || spec.shield) spec.heavy = spec.heavy ?? 1;
  return spec;
}

/** Price lines: "Sword (one-handed weapon) 20gp Rations (each) 5gp". Spells are left out. */
const PRICE_LINE = /([A-Z][A-Za-z'’ -]{1,40}?)\s*(\([^)]*\))?\s*(\d{1,4})\s?gp\b(\s*\([^)]*\))?/g;

export function readItems(passage: string, choices: readonly { label: string; to: string; gold?: string }[] = [], bold: readonly string[] = []): ItemReading {
  const reading: ItemReading = {
    buys: [],
    sells: false,
    takes: [],
    probable: false,
    losses: [],
    loseEither: null,
    routes: [],
    eat: false,
    meal: false,
    weaponLost: false,
    unarmed: false,
    perHeavy: false,
    obstacle: null,
    rope: false,
    pickUp: false,
    spells: false,
  };
  const text = passage.replace(/\s+/g, " ");
  const list = sentences(passage);
  let previous: string[] = [];
  let lastNamed: string[] = [];
  let lastTagged: ItemSpec | null = null;
  const take = (spec: ItemSpec, required: boolean) => {
    if (!spec.label || reading.takes.some((row) => row.item.id === spec.id)) return;
    reading.takes.push({ id: `t${reading.takes.length + 1}`, item: spec, ...(required ? { required: true as const } : {}) });
  };

  // Shops: two or more price lines, or one beside "buy"/"for sale". A treasure tag in a find is not a price line.
  const rows = [...text.matchAll(PRICE_LINE)].filter((match) => !/treasure/i.test(match[2] ?? ""));
  if (rows.length >= 2 || (rows.length === 1 && /\b(buy|for sale|sell you)\b/i.test(text))) {
    for (const match of rows) {
      const label = (match[1] ?? "").replace(/^.*\b(?:following|items|wares|sale|public|market|stalls)\b:?\s*/i, "").trim();
      if (!label) continue;
      const tag = `${match[2] ?? ""} ${match[4] ?? ""}`;
      const each = /\(each\)/i.test(tag);
      const once = /only buy this item once/i.test(tag);
      // P49: a spell for sale is a Buy row (not heavy); "only buy this item once" makes it buy-once.
      const kind = new RegExp(String.raw`^(${SPELL_NAMES})\s+spell$`, "i").exec(label)?.[1]?.toLowerCase();
      if (kind) {
        const nice = spellLabel(kind);
        reading.buys.push({ id: `buy-${kind}-spell`, label: nice, price: Number(match[3]), buy: true, ...(once ? { once: true as const } : {}), effects: [{ op: "addItem", id: `${kind}-spell`, label: nice }] });
        continue;
      }
      if (SPELL.test(label)) {
        reading.spells = true;
        continue;
      }
      const spec = tagged(label.replace(/\s*\(each\)$/i, ""), tag);
      const effect: Effect = spec.armour ? { op: "wear", kind: spec.armour } : spec.shield ? { op: "addShield" } : { op: "addItem", ...spec, ...(each ? { count: 1 } : {}) };
      reading.buys.push({ id: `buy-${spec.id}`, label: `${label}${match[2] ? ` ${match[2]}` : ""}`, price: Number(match[3]), buy: true, ...(each ? { repeat: true as const } : {}), ...(once ? { once: true as const } : {}), effects: [effect] });
    }
  }
  let mayTake = false;
  for (const sentence of list) {
    if (/\bYou can take it\b|\bif you want to take\b/i.test(sentence)) mayTake = true;
    // A priced item named in a sentence rather than a price line, with its price in gold pieces after it.
    const offer = new RegExp(String.raw`\b(?:provide you with|offer you|sell you|buy)\s+(?:a|an|the)\s+([a-z][a-z ]{2,30}?)(?=,| which| for)[^.]*?\bfor (?:${AMOUNT} gold pieces|(\d{1,4})\s?gp\b)`, "i").exec(sentence);
    if (offer?.[1] && !/\b(blessing|service|restore)\b/i.test(offer[1])) {
      const spec = tagged(cleanName(offer[1]), "");
      if (spec.label) reading.buys.push({ id: `buy-${spec.id}`, label: spec.label, price: offer[3] ? Number(offer[3]) : amountValue(offer[2] ?? ""), buy: true, effects: [{ op: "addItem", ...spec, ...(/ignores|\+\d|restores/i.test(sentence) ? { held: true as const } : {}) }] });
    }
    if (/\bsell any treasure\b|\bbuy treasure off you\b/i.test(sentence) && /\bstated value\b/i.test(sentence)) reading.sells = true;
    // P49: the six spells found or given are Take rows (below); a passage with no such spell is listed as not read.
    if (SPELL.test(sentence) && !KNOWN_SPELL.test(text) && /\b(gp|take|find|hands? you|scroll)\b/i.test(sentence) && !/\bIf you have\b/i.test(sentence)) reading.spells = true;

    // Gifts: "hands you", "presents you with", "you take the X", "note … on your Equipment List".
    const gift = /\b(?:hands you|presents you with|gives you|sends you on your way with)\s+(.+)/i.exec(sentence);
    if (gift?.[1]) for (const spec of namesIn(gift[1])) take(spec, true);
    const note = /\b(?:note|add|make a note of)\s+(?:it|this|these|them)?\s*(?:down\s+)?(?:as\s+)?(?:a|an|the)?\s*([^.]*?)\s*(?:\(([^)]*)\))?\s*(?:(?:on|to) your (?:Equipment List|Character Sheet)|$)/i.exec(sentence.replace(/[.!]$/, ""));
    if (/\bIf you want to take\b/i.test(sentence) && /\badd it to your\b/i.test(sentence) && lastTagged) take(lastTagged, false);
    else if (/\bIf you want to take (?:some|a|an|the) /i.test(sentence) && /\badd it to your\b/i.test(sentence)) {
      const name = cleanName(sentence.replace(/^.*?\bIf you want to take (?:some|a|an|the) /i, ""));
      if (name) take(tagged(name, ""), false);
    }
    if (note?.[1] && /^(?:Note|Add|Make)\b|\b(?:Equipment List|Character Sheet)\b/i.test(sentence) && !/\bIf you want to take\b|\bnote that\b|\bkeyword|\bbox\b|\btick|\bdiscarded\b|\bnote the number\b/i.test(sentence)) {
      const name = cleanName(note[1]);
      if (name) take(tagged(name, note[2]), !mayTake && !/\bif you (?:want|wish)|\byou can\b/i.test(sentence));
    }
    const treasure = /\b([a-z][a-z' -]{2,30}?)\s*\((treasure,\s*\d+\s*gp(?:,\s*heavy)?)\)/i.exec(sentence);
    if (treasure?.[1]) lastTagged = tagged(cleanName(treasure[1].replace(/^.*\b(?:as|find|take|of|is|are|a|an|the)\s+/i, "")), treasure[2]);
    if (treasure?.[1] && !/\bIf you want to take this\b/i.test(text)) {
      const name = cleanName(treasure[1].replace(/^.*\b(?:as|find|take|of|is|are)\s+/i, ""));
      if (name) take(tagged(name, treasure[2]), !mayTake && !/\bif you (?:want|wish)|\byou can take\b|\byou may\b/i.test(sentence));
    }
    // A sentence that starts "You take the …" and names one or more things before the way on.
    const taken = /^You take (the [a-z].+?)(?: with you|,? and (?:return|with|head|go|leave|make)\b|[.,;])/i.exec(sentence);
    if (taken?.[1] && !/^the items?\b/i.test(taken[1])) for (const spec of namesIn(taken[1])) take(spec, true);
    // A find the player may take: "You can take …", "if you wish", "You can choose either A or B".
    const optional = /\bYou (?:can|may) (?:take|choose)\s+(?:either\s+)?(.+)/i.exec(sentence);
    if (optional?.[1]) {
      const either = /\beither\b/i.test(sentence);
      const names = namesIn(optional[1]);
      const group = either && names.length > 1 ? `g${reading.takes.length}` : undefined;
      for (const spec of names) {
        if (reading.takes.some((row) => row.item.id === spec.id)) continue;
        reading.takes.push({ id: `t${reading.takes.length + 1}`, item: spec, ...(group ? { group } : {}) });
      }
    }
    // "You find X" with no "take": taken as given, and listed as unsure.
    const found = /\byou find (?:a|an|some|two|three)\s+([a-z][a-z' -]{2,40})/i.exec(sentence);
    if (found?.[1] && !/\btake\b/i.test(sentence) && !/\bIf you want to take this\b/i.test(text) && /\(|\b(?:ring|bracelet|chain|pearls?|bottle|map|statuette|shell|acorn)\b/i.test(found[1] + sentence)) {
      const name = cleanName(found[1]);
      if (name) {
        take(tagged(name, /\(([^)]*)\)/.exec(sentence)?.[1]), true);
        reading.probable = true;
      }
    }

    // Losses: "Cross X off your Equipment List", "cross off either A or B", rations ruined.
    const either = LOSE_EITHER.exec(sentence);
    if (either?.[1] && either[2]) reading.loseEither = [either[1].trim(), either[2].trim()];
    else {
      const cross = /\b(?:[Cc]ross|remove)(?: off)? (?:the |your |all |both |a |one |any )?(.+?) (?:off|from) your (?:Equipment List|Character Sheet|Treasure)/i.exec(sentence);
      if (cross?.[1] && !/\bweapons?\b|\bgold\b|\bbox\b/i.test(cross[1].replace(/\bgold key\b/i, "key"))) {
        const pronoun = /^(this item|it|them|these)$/i.test(cross[1].trim());
        const names = pronoun ? lastNamed : namesIn(cross[1]).map((spec) => spec.label);
        for (const name of names) reading.losses.push({ op: "removeItem", id: /^rations?$/i.test(name) ? "ration" : itemId(name), amount: "all" });
        if (names.length === 0) reading.losses.push({ op: "removeItem", id: "ration", amount: "all" });
      } else if (/\bcross (?:the |a )?(.+?) (?:off|from) your\b/i.test(sentence) && /\bweapon\b/i.test(sentence) && /\bflask|feather|oil\b/i.test(sentence)) {
        for (const spec of namesIn(sentence.replace(/^.*?\bCross (?:the )?/i, "").replace(/\s+and whichever.*$/i, ""))) reading.losses.push({ op: "removeItem", id: itemId(spec.label), amount: "all" });
      } else if (/\brations?\b[^.]*\bruined\b/i.test(sentence)) reading.losses.push({ op: "removeItem", id: "ration", amount: "all", why: "ruined" });
    }
    if (/\bcross all weapons off\b|\bweapons are taken from you\b/i.test(sentence)) reading.weaponLost = true;

    const objects = /\b(?:hand over|give|place|takes?) (?:the|a|an) ([a-z][a-z' -]{2,30}?)\b(?=[ ,.(])/i.exec(sentence);
    if (objects?.[1]) lastNamed = [cleanName(objects[1])].filter(Boolean);
    const named = namesIn(sentence.replace(/^.*?\bIf you (?:have|possess)\s+/i, "")).map((spec) => spec.label);
    if (/\bIf you (?:have|possess)\b/i.test(sentence) && named.length > 0 && !/\b(?:these|this|those) items?\b/i.test(sentence)) previous = named;
    // "To cross you need a lamp; either a lantern or a glow-jar": the items a later "neither" route means.
    const needed = /\bYou will need (.+)/i.exec(sentence)?.[1];
    if (needed) {
      const names = namesIn(needed.replace(/^.*;\s*/, "").replace(/^either\s+/i, "")).map((spec) => spec.label);
      if (names.length > 0) previous = names;
    }

    if (/\beat (?:a |one |some )?(?:portion of )?rations?\b/i.test(sentence) && /\brestore\b/i.test(sentence) && !/\bmust eat\b/i.test(sentence)) reading.eat = true;
    if (/\bmust eat\b/i.test(sentence) && /\brations?\b/i.test(sentence) && /\b(?:no|any) rations?\b/i.test(sentence) && /\blose (?:one|1) Talent\b/i.test(sentence)) reading.meal = true;
    if (/\bpenalty for fighting unarmed is already taken into account\b|\bfight(?:ing)? unarmed\b[^.]*-1|\bunarmed\b[^.]*\bat -1\b/i.test(sentence)) reading.unarmed = true;
    if (/\bpenalty for each heavy item\b/i.test(sentence)) reading.perHeavy = true;
    if (/\bunless you have a rope\b/i.test(sentence)) reading.rope = true;
    if (/\byou can now retrieve them\b|\bpick them up later\b/i.test(sentence)) reading.pickUp = true;
  }
  // Follow-up 1: the item names the book prints in bold decide the Take rows and the losses.
  const boldRead = boldItems(text, choices, bold);
  // A PDF that prints this section with bold but names no item in bold: a thing named in plain text is scenery.
  if (!boldRead && bold.length > 0 && !reading.rope) {
    const names = bold.map((run) => run.toLowerCase());
    reading.takes = reading.takes.filter((row) => names.some((run) => run.includes(row.item.label.toLowerCase())));
  }
  if (boldRead) {
    reading.takes = boldRead.takes;
    reading.losses = boldRead.losses;
    reading.probable = boldRead.probable;
    reading.spells = reading.spells || boldRead.spells;
  }
  // The rope exception: "unless you have a rope … drag it along" lets the heavy find be dragged.
  if (reading.rope) {
    const heavy = reading.takes.find((row) => row.required) ?? null;
    if (heavy && /\balso heavy\b|\bheavy\b/i.test(text)) heavy.item = { ...heavy.item, heavy: heavy.item.heavy ?? 1, drag: "rope" };
  }
  const earlier: Condition[] = [];
  let chainSeen = false;
  // Item routes, from the choices: "If you have a X (and a Y), turn to N", "If you don't have this item, …".
  for (const choice of choices) {
    // Three more shapes: an item named as needed in brackets, a route closed once an item is held, and rations asked for in brackets.
    const need = /\(you will need (either )?(.+?)(?:\)|;|$)/i.exec(choice.label);
    const unless = /\bUnless you have already picked up (.+?)(?:,|$)/i.exec(choice.label);
    const any = /\b(rations?) \(if you\b[^)]*\bany\)/i.exec(choice.label);
    const extra = need?.[2] ? { what: need[2], negative: false } : unless?.[1] ? { what: unless[1], negative: true } : any ? { what: "a ration", negative: false } : null;
    if (extra && choice.to) {
      const names = namesIn(extra.what.replace(/^either\s+/i, "")).map((spec) => spec.label);
      if (names.length > 0) {
        const checks: Condition[] = names.map((label) => ({ op: "hasItem", id: /^rations?$/i.test(label) ? "ration" : itemId(label), label: label.toLowerCase() }));
        const all: Condition = checks.length === 1 ? checks[0]! : { op: "any", conditions: checks };
        reading.routes.push({ to: choice.to, when: extra.negative ? { op: "not", condition: all } : all });
        continue;
      }
    }
    // Follow-up 1: a way on also taken by a player who doesn't want to, or isn't ready, is always open.
    if (/\bor (?:don['’]t|do not) want\b|\bor (?:are|you're) not ready\b|\bif not, go back\b/i.test(choice.label)) continue;
    const neither = /\bIf you have neither\b/i.test(choice.label);
    // P45: "If not, but you have X" follows an item route: X, and none of the items the earlier routes ask for.
    const chained = /^\s*If not,?\s+but you (?:have|possess)\b/i.test(choice.label) && earlier.length > 0;
    const label = chained ? choice.label.replace(/^\s*If not,?\s+but you\b/i, "If you") : choice.label;
    const route = /\bIf you (have|possess|do not have|don['’]t have)\s+(?!(?:\w+ed|seen|heard|done|been|got|the title|the keyword)\b)(.+)/i.exec(label.replace(/\bhave neither\b/i, "have"));
    const what = (route?.[2] ?? "").replace(/,?\s*(?:turn to \d+|\(turn to \d+\)).*$/i, "").replace(/\s+and (?:you )?(?:want|wish|would|are)\b.*$/i, "").replace(/,?\s+(?:then|you|he|she)\b.*$/i, "");
    if (!route || !choice.to || /\bkeyword|\bbox\b|gold pieces|\bspell\b|\bTalent\b|\bVitality\b|\bFortune\b|^any\b|^none\b/i.test(what)) continue;
    const negative = neither || /not|n['’]t/.test(route[1] ?? "");
    const pronoun = /\b(this|that|these|either|all of these|the) items?\b|^it\b|^them\b|^one\b|^of (?:them|those)\b/i.test(what);
    const names = pronoun ? previous : namesIn(what.replace(/^both\s+/i, "")).map((spec) => spec.label);
    if (names.length === 0) continue;
    const checks: Condition[] = names.map((label) => ({ op: "hasItem", id: /^rations?$/i.test(label) ? "ration" : itemId(label), label: label.toLowerCase() }));
    // "Neither of these" is open with none of them: not any.
    const all: Condition = checks.length === 1 ? checks[0]! : neither || /\beither\b|\bor\b/i.test(what) ? { op: "any", conditions: checks } : { op: "all", conditions: checks };
    // §469's shape: the items held but too little gold: the items, and less gold than the priced choice asks.
    const short = /\bnot have enough gold\b/i.test(choice.label) ? choices.find((other) => other !== choice && other.gold) : undefined;
    const price = short?.gold ? amountValue(short.gold) : NaN;
    // The chain's later routes carry `chain`, so a muted one names each check ("You have the X." "Needs the Y.").
    const when: Condition = chained && !negative ? { op: "all", chain: true, conditions: [...earlier.map((condition): Condition => ({ op: "not", condition })), ...(all.op === "all" ? all.conditions : [all])] } : negative ? { op: "not", condition: all, ...(chainSeen && pronoun ? { chain: true as const } : {}) } : Number.isFinite(price) ? { op: "all", conditions: [...(all.op === "all" ? all.conditions : [all]), { op: "not", condition: { op: "goldAtLeast", value: price } }] } : all;
    reading.routes.push({ to: choice.to, when });
    if (!negative && !pronoun) {
      // A later "If you don't have either item" means every item of the chain.
      previous = chained ? [...previous, ...names] : names;
      earlier.push(all);
      chainSeen ||= chained;
    }
  }
  // §227's shape: two items named in the passage for a priced service on a weapon, gated on the priced choice.
  const crafted = /\bIf you have (an? .+?) (?:he|she|they) can\b([^.]*)/i.exec(text);
  const priced = choices.find((choice) => choice.gold !== undefined);
  if (crafted?.[1] && priced && !reading.routes.some((route) => route.to === priced.to)) {
    const names = namesIn(crafted[1]).map((spec) => spec.label);
    if (names.length > 0) {
      const checks: Condition[] = names.map((label) => ({ op: "hasItem", id: itemId(label), label: label.toLowerCase() }));
      if (/\bany weapon you have\b/i.test(crafted[2] ?? "")) checks.push({ op: "hasWeapon" });
      reading.routes.push({ to: priced.to, when: checks.length === 1 ? checks[0]! : { op: "all", conditions: checks } });
    }
  }
  // §563's shape: a spell or a bow before the fight.
  const spell = /\bIf you have an? (\w+) spell\b/i.exec(text);
  const bow = /\bIf you have an? (bow)\b[^.]*\bTest your (\w+)/i.exec(text);
  if (spell?.[1] && bow?.[1] && choices.length > 0) {
    reading.obstacle = {
      label: "Deal with the guards",
      spell: { spell: spell[1].toLowerCase(), label: `I can cast a ${spell[1].toLowerCase()} spell` },
      item: { id: "bow", label: "bow" },
      test: { label: `Use your ${bow[1]}`, stat: "talent", dice: "2d6" },
    };
    const who = /\b(?:rid of|kill|clear) the (\w+)\b/i.exec(text)?.[1];
    if (who) reading.obstacle.label = `Deal with the ${who}`;
  }
  // P49: a spell found or handed over ("a flight spell", "a scroll of swim") is a required Take row, not heavy. A spell
  // the player is asked about ("If you can cast…", "unless…") is not.
  const grant = new RegExp(String.raw`\b(?:(?:a|an)\s+(${SPELL_NAMES})\s+spell|scroll\s+of\s+(${SPELL_NAMES}))\b`, "gi");
  const asked = /\bIf you (?:have|can)\b|\bunless\b|\bneed to\b|\bfail to\b|\bcounts as\b|\bor (?:cast|use)\b/i;
  for (const sentence of list) {
    if (asked.test(sentence)) continue;
    for (const found of sentence.matchAll(grant)) {
      const kind = (found[1] ?? found[2] ?? "").toLowerCase();
      if (kind) take({ id: `${kind}-spell`, label: spellLabel(kind) }, true);
    }
  }
  // P49, §487's shape: a found ring with one charge left keeps that charge (and is not a held-only stub).
  if (/\bone charge\b[^.]*\bleft\b/i.test(text)) {
    for (const row of reading.takes) {
      if (/(?:^|-)ring$/.test(row.item.id)) {
        const { held: _held, ...rest } = row.item;
        row.item = { ...rest, charges: 1 };
      }
    }
  }
  return reading;
}

/** Names in a list: "a monkey's paw and a feathered cloak (treasure, 20gp)". Each "(…)" tags the name before it. */
function namesIn(raw: string): ItemSpec[] {
  const out: ItemSpec[] = [];
  const clause = raw.split(/[.;:]|\bwhich\b|\bturn to\b/i)[0] ?? "";
  for (const part of clause.split(/,\s*(?:and\s+)?|\s+(?:and|or)\s+(?=(?:a|an|the|some|two|three|four|five|either)\s)/i)) {
    const tag = /\(([^)]*)\)/.exec(part)?.[1];
    const count = /^\s*(two|three|four|five)\b/i.exec(part);
    const name = cleanName(part.replace(/\([^)]*\)/g, "").replace(/^\s*either\s+/i, ""));
    if (!name || /^(gold(?: pieces?)?|coins?|coin pouch)$/i.test(name) || /\bkeyword\b/i.test(name) || /^(want|wish|would|are|can|do|have|you)\b/i.test(name) || SPELL.test(name)) continue;
    out.push(tagged(name, tag, count?.[1] ? amountValue(count[1]) : 1));
  }
  return out;
}

const COUNT_WORDS = "two|three|four|five|six";
/** A gift: the player is handed, takes, holds or is told to note the thing. */
const GIFT = /\b(?:you take|you (?:now )?hold|you(?:'ve| have)? found|hands? (?:it |them )?(?:to )?you|hands? you|handed|gives? you|given|presented with|presents you|sends you on your way with|note|add|help yourself|reveals|receive|bestow)\b/i;
/** A find with no word on taking it: a probable gift. */
const FIND = /\b(?:you (?:do |also )?find|and find|to find|you discover|contains|containing)\b/i;
/** A find the player may leave. */
const OPTIONAL = /\b(?:can|may|could) (?:take|choose|keep|pick|have)\b|\btake [^.]*\bif you (?:want|wish)\b|\bif you (?:want|wish) to take\b/i;
/** Taking what was named before: "You take these items", "You take them", "take it with you". */
const TAKE_THEM = /\b(?:you take (?:these|the|both|all the) (?:items|things)|you take (?:them|both)\b|take (?:it|them) with you)/i;
/** Sentences whose bold names are not gifts: shops, meals, routes, things left behind. */
const NOT_GIFT = /\b(?:buy|sell|for sale|\d+\s?gp|for [a-z -]+ gold pieces|provide you with|eat|if you have|you will need|behind)\b/i;

/**
 * Follow-up 1: the item names a PDF prints in bold, read with the sentence around each one. A bold name inside a
 * "cross … off" clause is a loss; in a "can take / if you want" sentence, a find; in a gift sentence ("you take",
 * "hands you", "note", "you find"), a Take; a bold name with no such word waits for a later "You take these items"
 * or "take the <noun>". Titles, keywords, spells, section numbers and capitalised names are not items. Null when the
 * section has no bold item name (an EPUB, or a PDF with no bold), so the sentence-shape reading stands.
 */
/** "cross off either a A or a B": the either-or loss (one of two). */
const LOSE_EITHER = /\bcross off either (?:a|an|one)\s+([a-z ]+?) or (?:a|an|one)\s+([a-z ]+?)\b(?: from|\.)/i;

export function boldItems(text: string, choices: readonly { label: string; to: string }[], bold: readonly string[]): { takes: Take[]; losses: Effect[]; probable: boolean; spells: boolean } | null {
  const runs = bold.map((run) => run.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (runs.length === 0) return null;
  const titles = new Set(runs.filter((run) => new RegExp(String.raw`\b(?:title|keyword|codeword|circle of)\s+${escape(run)}\b`, "i").test(text)));
  const list = sentences(text);
  const choiceText = choices.length === 1 ? (choices[0]?.label ?? "") : "";
  const takes: Take[] = [];
  const losses: Effect[] = [];
  let probable = false;
  let spells = false;
  let pending: { spec: ItemSpec; sentence: number }[] = [];
  let at = 0;
  let last: ItemSpec | null = null;
  let afterList = false;
  const from = new Map<string, number>();
  const addTake = (spec: ItemSpec, kind: "required" | "find" | "probable", group?: string, sentence = -1) => {
    if (takes.some((row) => row.item.id === spec.id) || !spec.label) return;
    takes.push({ id: `t${takes.length + 1}`, item: spec, ...(kind !== "find" ? { required: true as const } : {}), ...(group ? { group } : {}) });
    from.set(spec.id, sentence);
    if (kind === "probable") probable = true;
  };
  const sentenceAt = (offset: number) => {
    let end = 0;
    for (let index = 0; index < list.length; index += 1) {
      end = text.indexOf(list[index] ?? "", end) + (list[index] ?? "").length;
      if (offset < end) return index;
    }
    return list.length - 1;
  };
  for (const run of runs) {
    const where = text.indexOf(run, at);
    if (where < 0) continue;
    at = where + run.length;
    const tag = /\(([^)]*)\)\s*$/.exec(run)?.[1];
    const bare = run.replace(/\s*\([^)]*\)\s*$/, "");
    // A bold description after a name ("two heavy items", "a magical one-handed weapon") tags the name before it.
    if (/\bheavy items?\b|\bweapon$/i.test(bare) && last) {
      const extra = tagged(last.label, bare);
      if (/\btwo heavy items\b/i.test(bare)) last.heavy = 2;
      if (extra.weapon) Object.assign(last, { weapon: extra.weapon, heavy: last.heavy ?? 1 });
      continue;
    }
    // A spell found or given (not one the player is asked about) is listed, never a row. P49: the six spells the app
    // casts are Take rows (readItems), so only another spell is listed.
    if ((SPELL.test(bare) || /^\s*(?:spell|scroll)\b/i.test(text.slice(at, at + 8))) && !KNOWN_SPELL.test(text) && !/\bIf you (?:have|can)\b|\bcast\b|\bunless\b/i.test(list[sentenceAt(where)] ?? "")) spells = true;
    if (/^\d+$/.test(bare) || titles.has(run) || /^[A-Z]/.test(bare) || /^(?:treasure|armour|heal|flight|gold)$/i.test(bare) || SPELL.test(bare) || /^\s*(?:spell|scroll)\b/i.test(text.slice(at, at + 8))) continue;
    const index = sentenceAt(where);
    const sentence = list[index] ?? "";
    const before = text.slice(Math.max(0, where - 40), where);
    const counted = new RegExp(String.raw`\b(${COUNT_WORDS})\s+(?:\w+\s+)?$`, "i").exec(before)?.[1] ?? new RegExp(String.raw`\b(${COUNT_WORDS}) of these\b[^.]*\bcounts? as an?\s+$`, "i").exec(sentence.slice(0, sentence.indexOf(bare)))?.[1];
    const short = cleanName(bare) || bare;
    const spec = tagged(short, tag, counted ? amountValue(counted) : 1);
    // The id is the short name's ("note"); the row shows the bold name in full ("Note from the harbourmaster").
    const full = bare.replace(/^(?:a|an|the|some)\s+/i, "");
    if (full.length <= 40 && full.toLowerCase() !== short.toLowerCase() && !/\b(?:you|your)\b/i.test(full)) spec.label = full.charAt(0).toUpperCase() + full.slice(1);
    if (!spec.label || /^rations?$/i.test(bare) && /\beat\b/i.test(sentence)) continue;
    // "…, which restores one Vitality": an item with an effect the player uses.
    if (/^(?:,?\s*\(?(?:which|that)\s+)(?:restores?|heals?)\b/i.test(text.slice(at, at + 40)) || /^\s*counts as an? \w+ spell\b/i.test(text.slice(at, at + 40))) spec.held = true;
    last = spec;
    // Follow-up 2: the either-or loss is its own card; the same sentence adds no plain loss.
    if (LOSE_EITHER.test(sentence)) continue;
    // Losses: inside "cross … off", or before "(cross this item / it off …)".
    const cross = /\b(?:[Cc]ross(?: off)?|remove)\b(.*?)\b(?:off|from) your\b/.exec(sentence);
    const crossAt = cross ? sentence.indexOf(cross[0]) : -1;
    const offset = where - text.indexOf(sentence);
    if (cross && offset >= crossAt && offset <= crossAt + cross[0].length) {
      losses.push({ op: "removeItem", id: spec.id === "ration" ? "ration" : spec.id, amount: "all" });
      continue;
    }
    if (/\(cross (?:this item|it|them) off\b/i.test(sentence.slice(offset))) {
      losses.push({ op: "removeItem", id: spec.id, amount: "all" });
      continue;
    }
    // "If you have an X, you can fill it … this now counts as a Y": a find that needs and uses up X.
    const fill = new RegExp(String.raw`\bIf you have an? ([a-z][a-z ]+?), you can\b[^.]*\bcounts as an? ${escape(bare)}\b`, "i").exec(sentence);
    if (fill?.[1]) {
      takes.push({ id: `t${takes.length + 1}`, item: { ...spec, held: true }, needs: { id: itemId(fill[1]), label: fill[1] } });
      continue;
    }
    // A treasure tag's price is not a shop: tags are left out of the test.
    // A question ("have you managed to find the X?") gives nothing.
    if ((NOT_GIFT.test(sentence.replace(/\([^)]*\)/g, "")) && !/\bsends you on your way with\b/i.test(sentence)) || /\?['’"]?(?:\s|$)/.test(sentence)) continue;
    // "You can take it along … Note it down as …": after a find the player may leave, the note is the find's.
    const mayTake = list.slice(0, index).some((earlier) => /\bYou (?:can|may) take (?:it|them)\b/i.test(earlier));
    if (/\bfollowing items\b/i.test(text.slice(0, where))) afterList = true;
    if (OPTIONAL.test(sentence)) {
      const group = /\beither\b/i.test(sentence) ? `g${index}` : undefined;
      addTake(spec, "find", group, index);
    } else if (GIFT.test(sentence)) {
      addTake(spec, mayTake && /^(?:Note|Add) (?:it|them)\b/i.test(sentence) ? "find" : "required", undefined, index);
    } else if (FIND.test(sentence)) {
      addTake(spec, "probable", undefined, index);
    } else if (afterList) addTake(spec, "required", undefined, index);
    else {
      // The same name later in a note or a take ("The X sits here. … Note it down as a X."): read it there.
      const again = list.findIndex((other, at) => at > index && other.includes(bare) && (GIFT.test(other) || OPTIONAL.test(other)));
      if (again >= 0) addTake(spec, OPTIONAL.test(list[again] ?? "") || (list.slice(0, again).some((earlier) => /\bYou (?:can|may) take (?:it|them)\b/i.test(earlier)) && /^(?:Note|Add) (?:it|them)\b/i.test(list[again] ?? "")) ? "find" : "required", undefined, again);
      else pending.push({ spec, sentence: index });
    }
  }
  // Names that waited: a later "You take these items", or "take the <noun>" naming the last word.
  for (const [index, sentence] of list.entries()) {
    const later = pending.filter((entry) => entry.sentence < index);
    if (later.length === 0) continue;
    if (TAKE_THEM.test(sentence)) {
      for (const entry of later) addTake(entry.spec, "required");
      pending = pending.filter((entry) => !later.includes(entry));
      continue;
    }
    for (const entry of later) {
      const noun = entry.spec.label.split(" ").pop() ?? "";
      if (noun && new RegExp(String.raw`\byou take the ${escape(noun.toLowerCase())}\b`, "i").test(sentence)) {
        addTake(entry.spec, "required");
        pending = pending.filter((other) => other !== entry);
      }
    }
  }
  // A bold name for a thing found or given earlier: "you find … a tin box" … "The eel box counts as …", or
  // "gives you … a pot of grease" … "The pot of grease is a net balm".
  for (const entry of pending) {
    const subject = /^The ([a-z' ]+?) (?:is|counts as) an?\b/i.exec(list[entry.sentence] ?? "")?.[1] ?? "";
    const nouns = [entry.spec.label.split(" ").pop() ?? "", subject.split(" ").pop() ?? ""].filter((noun) => noun.length > 2);
    const earlier = list.slice(0, entry.sentence).filter((sentence) => GIFT.test(sentence) || FIND.test(sentence));
    if (nouns.some((noun) => earlier.some((sentence) => new RegExp(String.raw`\b${escape(noun.toLowerCase())}\b`, "i").test(sentence)))) addTake(entry.spec, "required");
  }
  // "If you want to take it, …" right after a find: the find may be left.
  for (const [index, sentence] of list.entries()) {
    if (!/\bIf you (?:want|wish) to take (?:it|this|them)\b|\bYou (?:can|may) take (?:it|them)\b/i.test(sentence)) continue;
    const before = takes.filter((row) => (from.get(row.item.id) ?? -1) < index && (from.get(row.item.id) ?? -1) >= index - 2);
    const lastRow = before[before.length - 1];
    if (lastRow && lastRow.required) {
      delete lastRow.required;
      probable = probable && takes.some((row) => row.required);
    }
  }
  // A single way on that crosses a thing off: lost on arrival.
  const choiceCross = /\b[Cc]ross (?:the |your )?(.+?) off your\b/.exec(choiceText);
  if (choiceCross?.[1] && runs.some((run) => run === choiceCross[1])) losses.push({ op: "removeItem", id: itemId(choiceCross[1]), amount: "all" });
  // "… grants Advantage during combat": the row says so when taken (the app does not apply it yet).
  for (const row of takes) if (new RegExp(String.raw`\b${escape(row.item.label.toLowerCase())}\b[^.]*\bgrants? Advantage\b`, "i").test(text)) row.advantage = true;
  if (takes.length === 0 && losses.length === 0) return spells ? { takes: [], losses: [], probable: false, spells } : null;
  return { takes, losses, probable, spells };
}

function escape(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** P49: "flight" → "Flight spell". */
function spellLabel(kind: string): string {
  return `${kind.charAt(0).toUpperCase()}${kind.slice(1)} spell`;
}
