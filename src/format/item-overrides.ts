import type { Condition, Effect, ItemSpec, Offer, Take, WeaponType, ArmourKind } from "./types";
import type { DraftBook } from "./structure-book";
import type { ItemReading } from "./read-items";
import { itemId } from "./read-gold";

/**
 * Follow-up 1: a book's item override file. The reader reads items by sentence shape and bold names; where a
 * reviewer has checked a book by hand, a file kept beside the book (never in this repo) can replace what was read,
 * section by section. Each field given replaces the reader's field for that section; fields left out stay as read.
 *
 * {
 *   "format": "gamebook-item-overrides", "version": 1,
 *   "sections": {
 *     "416": {
 *       "takes": [{ "label": "Reed basket", "find": true, "heavy": 1 }],
 *       "losses": ["eel-trap"],
 *       "routes": { "418": "reed-basket", "419": { "not": { "any": ["reed-basket", "net"] } }, "420": "open" },
 *       "addBuys": [{ "label": "Net", "price": 4 }],
 *       "probable": false, "sells": true, "spells": false
 *     }
 *   }
 * }
 *
 * A take is required unless `find` is true. A route condition is an item id, `{ "not": c }`, `{ "any": [c…] }`,
 * `{ "all": [c…] }`, `{ "goldAtLeast": n }` or `{ "weapon": true }`; "open" removes the gate from that way on.
 */
export interface ItemOverrides {
  sections: Record<string, SectionOverride>;
}

export interface SectionOverride {
  takes?: Take[];
  buys?: Offer[];
  addBuys?: Offer[];
  losses?: Effect[];
  routes?: Record<string, Condition | "open">;
  probable?: boolean;
  sells?: boolean;
  spells?: boolean;
}

export class OverrideError extends Error {}

const WEAPONS: readonly WeaponType[] = ["one-handed", "two-handed", "long", "ranged"];
const ARMOUR: readonly ArmourKind[] = ["light", "medium", "heavy"];
const ID = /^[a-z0-9][a-z0-9-]{0,59}$/;

function fail(path: string, message: string): never {
  throw new OverrideError(`${path}: ${message}`);
}

function object(value: unknown, path: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) fail(path, "expected an object");
  return value as Record<string, unknown>;
}

function only(root: Record<string, unknown>, keys: readonly string[], path: string): void {
  for (const key of Object.keys(root)) if (!keys.includes(key)) fail(`${path}.${key}`, "is not a known field");
}

function id(value: unknown, path: string): string {
  if (typeof value !== "string" || !ID.test(value)) fail(path, "expected an item id (lower case, digits and dashes)");
  return value;
}

function label(value: unknown, path: string): string {
  if (typeof value !== "string" || value.trim() === "" || value.length > 80) fail(path, "expected a label of 1 to 80 characters");
  return value.trim();
}

function whole(value: unknown, path: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) fail(path, `expected a whole number from ${min} to ${max}`);
  return value;
}

function flag(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") fail(path, "expected true or false");
  return value;
}

function itemSpec(root: Record<string, unknown>, path: string): ItemSpec {
  const name = label(root.label, `${path}.label`);
  const spec: ItemSpec = { id: root.id === undefined ? itemId(name) : id(root.id, `${path}.id`), label: name };
  if (root.count !== undefined) spec.count = whole(root.count, `${path}.count`, 1, 99);
  if (root.heavy !== undefined) spec.heavy = whole(root.heavy, `${path}.heavy`, 0, 9);
  if (root.treasure !== undefined) spec.treasure = whole(root.treasure, `${path}.treasure`, 0, 9999);
  if (root.weapon !== undefined) {
    if (!WEAPONS.includes(root.weapon as WeaponType)) fail(`${path}.weapon`, `expected one of ${WEAPONS.join(", ")}`);
    spec.weapon = root.weapon as WeaponType;
  }
  if (root.armour !== undefined) {
    if (!ARMOUR.includes(root.armour as ArmourKind)) fail(`${path}.armour`, `expected one of ${ARMOUR.join(", ")}`);
    spec.armour = root.armour as ArmourKind;
  }
  if (root.held !== undefined && flag(root.held, `${path}.held`)) spec.held = true;
  if (root.shield !== undefined && flag(root.shield, `${path}.shield`)) spec.shield = true;
  if (root.drag !== undefined) spec.drag = id(root.drag, `${path}.drag`);
  return spec;
}

const SPEC_KEYS = ["label", "id", "count", "heavy", "treasure", "weapon", "armour", "held", "shield", "drag"] as const;

function take(input: unknown, path: string, index: number): Take {
  const root = object(input, path);
  only(root, [...SPEC_KEYS, "find", "group", "needs", "advantage"], path);
  const row: Take = { id: `t${index + 1}`, item: itemSpec(root, path) };
  if (!(root.find !== undefined && flag(root.find, `${path}.find`))) row.required = true;
  if (root.group !== undefined) row.group = id(root.group, `${path}.group`);
  if (root.needs !== undefined) {
    const needs = id(root.needs, `${path}.needs`);
    row.needs = { id: needs, label: needs.replace(/-/g, " ") };
  }
  if (root.advantage !== undefined && flag(root.advantage, `${path}.advantage`)) row.advantage = true;
  return row;
}

function buy(input: unknown, path: string): Offer {
  const root = object(input, path);
  only(root, [...SPEC_KEYS, "price", "repeat"], path);
  const spec = itemSpec(root, path);
  const price = whole(root.price, `${path}.price`, 0, 9999);
  const repeat = root.repeat !== undefined && flag(root.repeat, `${path}.repeat`);
  const effect: Effect = spec.armour ? { op: "wear", kind: spec.armour } : spec.shield ? { op: "addShield" } : { op: "addItem", ...spec, ...(repeat ? { count: 1 } : {}) };
  return { id: `buy-${spec.id}`, label: spec.label, price, buy: true, ...(repeat ? { repeat: true as const } : {}), effects: [effect] };
}

function condition(input: unknown, path: string): Condition {
  if (typeof input === "string") return { op: "hasItem", id: id(input, path), label: input.replace(/-/g, " ") };
  const root = object(input, path);
  const keys = Object.keys(root);
  if (keys.length !== 1) fail(path, "expected one of not, any, all, goldAtLeast, weapon");
  if ("not" in root) return { op: "not", condition: condition(root.not, `${path}.not`) };
  if ("any" in root || "all" in root) {
    const key = "any" in root ? "any" : "all";
    const list = root[key];
    if (!Array.isArray(list) || list.length < 2) fail(`${path}.${key}`, "expected two or more conditions");
    return { op: key, conditions: list.map((entry, index) => condition(entry, `${path}.${key}[${index}]`)) };
  }
  if ("goldAtLeast" in root) return { op: "goldAtLeast", value: whole(root.goldAtLeast, `${path}.goldAtLeast`, 0, 9999) };
  if ("weapon" in root && root.weapon === true) return { op: "hasWeapon" };
  return fail(path, "expected one of not, any, all, goldAtLeast, weapon");
}

/** Read an override file's JSON. Throws `OverrideError` naming the first bad field. */
export function parseItemOverrides(input: unknown): ItemOverrides {
  const root = object(input, "overrides");
  if (root.format !== "gamebook-item-overrides") fail("overrides.format", 'expected "gamebook-item-overrides"');
  if (root.version !== 1) fail("overrides.version", "expected 1");
  only(root, ["format", "version", "note", "sections"], "overrides");
  const sections: Record<string, SectionOverride> = {};
  for (const [number, value] of Object.entries(object(root.sections, "overrides.sections"))) {
    const path = `overrides.sections.${number}`;
    if (!/^\d{1,4}$/.test(number)) fail(path, "expected a section number");
    const entry = object(value, path);
    only(entry, ["takes", "buys", "addBuys", "losses", "routes", "probable", "sells", "spells"], path);
    const out: SectionOverride = {};
    const list = (key: string) => {
      if (!Array.isArray(entry[key])) fail(`${path}.${key}`, "expected a list");
      return entry[key] as unknown[];
    };
    if (entry.takes !== undefined) out.takes = list("takes").map((row, index) => take(row, `${path}.takes[${index}]`, index));
    if (entry.buys !== undefined) out.buys = list("buys").map((row, index) => buy(row, `${path}.buys[${index}]`));
    if (entry.addBuys !== undefined) out.addBuys = list("addBuys").map((row, index) => buy(row, `${path}.addBuys[${index}]`));
    if (entry.losses !== undefined) out.losses = list("losses").map((loss, index) => ({ op: "removeItem", id: id(loss, `${path}.losses[${index}]`), amount: "all" }) as Effect);
    if (entry.routes !== undefined) {
      const routes: Record<string, Condition | "open"> = {};
      for (const [to, when] of Object.entries(object(entry.routes, `${path}.routes`))) {
        if (!/^\d{1,4}$/.test(to)) fail(`${path}.routes.${to}`, "expected a section number");
        routes[to] = when === "open" ? "open" : condition(when, `${path}.routes.${to}`);
      }
      out.routes = routes;
    }
    for (const key of ["probable", "sells", "spells"] as const) if (entry[key] !== undefined) out[key] = flag(entry[key], `${path}.${key}`);
    sections[number] = out;
  }
  return { sections };
}

/** For the report: the same reading in any key order, row ids and group names aside, counts as the same. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (key, inner: unknown) => {
    if (key === "id" && typeof inner === "string" && /^t\d+$/.test(inner)) return undefined;
    if (key === "group") return true;
    if (inner && typeof inner === "object" && !Array.isArray(inner)) return Object.fromEntries(Object.entries(inner as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)));
    return inner;
  });
}

function emptyReading(): ItemReading {
  return { buys: [], sells: false, takes: [], probable: false, losses: [], loseEither: null, routes: [], eat: false, meal: false, weaponLost: false, unarmed: false, perHeavy: false, obstacle: null, rope: false, pickUp: false, spells: false };
}

/**
 * Apply overrides to a draft, in place, before it is counted or built. Returns, per section, the fields that
 * changed what the reader had read (a field that matched the reading is not listed). A section the draft does not
 * have is listed under `missing`.
 */
export function applyItemOverrides(draft: DraftBook, overrides: ItemOverrides): { changed: Record<string, string[]>; missing: string[] } {
  const changed: Record<string, string[]> = {};
  const missing: string[] = [];
  for (const [number, entry] of Object.entries(overrides.sections)) {
    const section = draft.sections.find((candidate) => candidate.number.trim() === number);
    if (!section) {
      missing.push(number);
      continue;
    }
    const items: ItemReading = section.more?.items ? { ...section.more.items } : emptyReading();
    const fields: string[] = [];
    const set = <K extends keyof ItemReading>(key: K, value: ItemReading[K], name: string = key) => {
      if (canonical(items[key]) !== canonical(value)) fields.push(name);
      items[key] = value;
    };
    if (entry.takes) {
      // A rope drag or a ring's charge the reader found stays with its row.
      const takes = entry.takes.map((row) => {
        const read = items.takes.find((old) => old.item.id === row.item.id);
        let item = read?.item.drag && !row.item.drag ? { ...row.item, drag: read.item.drag } : row.item;
        if (read?.item.charges !== undefined && item.charges === undefined) {
          const { held: _held, ...rest } = item;
          item = { ...rest, charges: read.item.charges };
        }
        return item === row.item ? row : { ...row, item };
      });
      // P49: a spell the reader found stays as its own row beside the override's rows, with an unused row id.
      for (const read of items.takes) {
        if (!/-spell$/.test(read.item.id) || takes.some((row) => row.item.id === read.item.id)) continue;
        let n = takes.length + 1;
        while (takes.some((row) => row.id === `t${n}`)) n += 1;
        takes.push({ ...read, id: `t${n}` });
      }
      set("takes", takes);
      // An item the gold reader gave on arrival is now a row.
      section.enterSteps = section.enterSteps.filter((step) => step.kind !== "addItem" || !takes.some((row) => row.item.id === itemId(step.label.trim())));
    }
    if (entry.buys) set("buys", entry.buys);
    if (entry.addBuys) set("buys", [...items.buys, ...entry.addBuys.filter((offer) => !items.buys.some((old) => old.id === offer.id))], "addBuys");
    if (entry.losses) {
      // Losses the gold reader already takes on arrival (beside a gold step) stay there when they match.
      const stepIds = section.enterSteps.filter((step) => step.kind === "removeItem").map((step) => (/^rations?$/i.test(step.label.trim()) ? "ration" : itemId(step.label.trim())));
      const wanted = entry.losses.map((loss) => (loss.op === "removeItem" ? loss.id : "")).sort();
      if (stepIds.length > 0 && JSON.stringify([...stepIds].sort()) === JSON.stringify(wanted)) set("losses", []);
      else {
        set("losses", entry.losses);
        section.enterSteps = section.enterSteps.filter((step) => step.kind !== "removeItem");
      }
    }
    if (entry.routes) {
      let routes = [...items.routes];
      for (const [to, when] of Object.entries(entry.routes)) {
        routes = routes.filter((route) => route.to !== to);
        if (when !== "open") routes.push({ to, when });
      }
      set("routes", routes);
    }
    if (entry.probable !== undefined) set("probable", entry.probable);
    if (entry.sells !== undefined) set("sells", entry.sells);
    // P49: the reader wires the six spells, so an older override's spells: true no longer lists them as not read.
    if (entry.spells === false) set("spells", false);
    section.more = { ...(section.more ?? {}), items };
    if (fields.length > 0) changed[number] = fields;
  }
  return { changed, missing };
}
