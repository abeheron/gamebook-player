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
  const weapon = /(one-handed|two-handed|long|ranged) weapon/.exec(text);
  if (weapon?.[1]) spec.weapon = WEAPON_WORDS[weapon[1]];
  if (/\+\d/.test(text)) spec.held = true;
  if (/^light armour$/i.test(label)) spec.armour = "light";
  if (/^medium armour$/i.test(label)) spec.armour = "medium";
  if (/^shield$/i.test(label)) spec.shield = true;
  if (/^rations?$/i.test(label)) Object.assign(spec, { id: "ration", label: "Ration" });
  if (!spec.weapon && /^(sword|spear|bow|axe|club|dagger|cutlass|macuahuitl)$/i.test(label.split(" ").pop() ?? "")) {
    spec.weapon = /bow$/i.test(label) ? "ranged" : /spear$/i.test(label) ? "long" : "one-handed";
    spec.heavy = spec.heavy ?? 1;
  }
  if (spec.weapon || spec.armour || spec.shield) spec.heavy = spec.heavy ?? 1;
  return spec;
}

/** Price lines: "Sword (one-handed weapon) 20gp Rations (each) 5gp". Spells are left out. */
const PRICE_LINE = /([A-Z][A-Za-z'’ -]{1,40}?)\s*(\([^)]*\))?\s*(\d{1,4})\s?gp\b(\s*\([^)]*\))?/g;

export function readItems(passage: string, choices: readonly { label: string; to: string; gold?: string }[] = []): ItemReading {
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
      if (!label || SPELL.test(label)) {
        if (SPELL.test(label)) reading.spells = true;
        continue;
      }
      const tag = `${match[2] ?? ""} ${match[4] ?? ""}`;
      const each = /\(each\)/i.test(tag);
      const spec = tagged(label.replace(/\s*\(each\)$/i, ""), tag);
      const effect: Effect = spec.armour ? { op: "wear", kind: spec.armour } : spec.shield ? { op: "addShield" } : { op: "addItem", ...spec, ...(each ? { count: 1 } : {}) };
      reading.buys.push({ id: `buy-${spec.id}`, label: `${label}${match[2] ? ` ${match[2]}` : ""}`, price: Number(match[3]), buy: true, ...(each ? { repeat: true as const } : {}), effects: [effect] });
    }
  }
  let mayTake = false;
  for (const sentence of list) {
    if (/\bYou can take it\b|\bif you want to take\b/i.test(sentence)) mayTake = true;
    // A priced item named in a sentence rather than a price line, with its price in gold pieces after it.
    const offer = new RegExp(String.raw`\b(?:provide you with|offer you|sell you|buy)\s+(?:a|an|the)\s+([a-z][a-z ]{2,30}?)(?=,| which| for)[^.]*?\bfor ${AMOUNT} gold pieces`, "i").exec(sentence);
    if (offer?.[1] && !/\b(blessing|service|restore)\b/i.test(offer[1])) {
      const spec = tagged(cleanName(offer[1]), "");
      if (spec.label) reading.buys.push({ id: `buy-${spec.id}`, label: spec.label, price: amountValue(offer[2] ?? ""), buy: true, effects: [{ op: "addItem", ...spec, ...(/ignores|\+\d|restores/i.test(sentence) ? { held: true as const } : {}) }] });
    }
    if (/\bsell any treasure\b|\bbuy treasure off you\b/i.test(sentence) && /\bstated value\b/i.test(sentence)) reading.sells = true;
    if (SPELL.test(sentence) && /\b(gp|take|find|hands? you|scroll)\b/i.test(sentence) && !/\bIf you have\b/i.test(sentence)) reading.spells = true;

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
    const either = /\bcross off either (?:a|an|one)\s+([a-z ]+?) or (?:a|an|one)\s+([a-z ]+?)\b(?: from|\.)/i.exec(sentence);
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
    if (/\bIf you (?:have|possess)\b/i.test(sentence) && named.length > 0) previous = named;

    if (/\beat (?:a |one |some )?(?:portion of )?rations?\b/i.test(sentence) && /\brestore\b/i.test(sentence) && !/\bmust eat\b/i.test(sentence)) reading.eat = true;
    if (/\bmust eat\b/i.test(sentence) && /\brations?\b/i.test(sentence) && /\b(?:no|any) rations?\b/i.test(sentence) && /\blose (?:one|1) Talent\b/i.test(sentence)) reading.meal = true;
    if (/\bpenalty for fighting unarmed is already taken into account\b|\bfight(?:ing)? unarmed\b[^.]*-1|\bunarmed\b[^.]*\bat -1\b/i.test(sentence)) reading.unarmed = true;
    if (/\bpenalty for each heavy item\b/i.test(sentence)) reading.perHeavy = true;
    if (/\bunless you have a rope\b/i.test(sentence)) reading.rope = true;
    if (/\byou can now retrieve them\b|\bpick them up later\b/i.test(sentence)) reading.pickUp = true;
  }
  // The rope exception: "unless you have a rope … drag it along" lets the heavy find be dragged.
  if (reading.rope) {
    const heavy = reading.takes.find((row) => row.required) ?? null;
    if (heavy && /\balso heavy\b|\bheavy\b/i.test(text)) heavy.item = { ...heavy.item, heavy: heavy.item.heavy ?? 1, drag: "rope" };
  }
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
    const route = /\bIf you (have|possess|do not have|don['’]t have)\s+(?!(?:\w+ed|seen|heard|done|been|got|the title|the keyword)\b)(.+)/i.exec(choice.label);
    const what = (route?.[2] ?? "").replace(/,?\s*(?:turn to \d+|\(turn to \d+\)).*$/i, "").replace(/\s+and (?:you )?(?:want|wish|would|are)\b.*$/i, "").replace(/,?\s+(?:then|you|he|she)\b.*$/i, "");
    if (!route || !choice.to || /\bkeyword|\bbox\b|gold pieces|\bspell\b|\bTalent\b|\bVitality\b|\bFortune\b|^any\b|^none\b/i.test(what)) continue;
    const negative = /not|n['’]t/.test(route[1] ?? "");
    const pronoun = /\b(this|that|these|either|all of these|the) items?\b|^it\b|^them\b|^one\b/i.test(what);
    const names = pronoun ? previous : namesIn(what.replace(/^both\s+/i, "")).map((spec) => spec.label);
    if (names.length === 0) continue;
    const checks: Condition[] = names.map((label) => ({ op: "hasItem", id: /^rations?$/i.test(label) ? "ration" : itemId(label), label: label.toLowerCase() }));
    const all: Condition = checks.length === 1 ? checks[0]! : /\beither\b|\bor\b/i.test(what) ? { op: "any", conditions: checks } : { op: "all", conditions: checks };
    // §469's shape: the items held but too little gold: the items, and less gold than the priced choice asks.
    const short = /\bnot have enough gold\b/i.test(choice.label) ? choices.find((other) => other !== choice && other.gold) : undefined;
    const price = short?.gold ? amountValue(short.gold) : NaN;
    const when: Condition = negative ? { op: "not", condition: all } : Number.isFinite(price) ? { op: "all", conditions: [...(all.op === "all" ? all.conditions : [all]), { op: "not", condition: { op: "goldAtLeast", value: price } }] } : all;
    reading.routes.push({ to: choice.to, when });
    if (!negative && !pronoun) previous = names;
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
  return reading;
}

/** Names in a list: "a monkey's paw and a feathered cloak (treasure, 20gp)". Each "(…)" tags the name before it. */
function namesIn(raw: string): ItemSpec[] {
  const out: ItemSpec[] = [];
  const clause = raw.split(/[.;:]|\bwhich\b|\bturn to\b/i)[0] ?? "";
  for (const part of clause.split(/,\s*(?:and\s+)?|\s+(?:and|or)\s+(?=(?:a|an|the|some|two|three|four|five|either)\s)/i)) {
    const tag = /\(([^)]*)\)/.exec(part)?.[1];
    const count = /^\s*(two|three|four|five)\b/i.exec(part);
    const name = cleanName(part.replace(/\([^)]*\)/g, ""));
    if (!name || /^(gold(?: pieces?)?|coins?|coin pouch)$/i.test(name) || /\bkeyword\b/i.test(name) || /^(want|wish|would|are|can|do|have|you)\b/i.test(name) || SPELL.test(name)) continue;
    out.push(tagged(name, tag, count?.[1] ? amountValue(count[1]) : 1));
  }
  return out;
}
