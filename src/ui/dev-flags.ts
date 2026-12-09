import type { GameState } from "../format/types";
import { treasureHeld, weaponInUse } from "../engine/items";

/**
 * P44, dev mode: for test runs only. On when the address has ?dev=1, remembered for the browser tab. Flag this
 * records a problem with the sheet in local storage (`gb.devFlags`); regular players never see any of it.
 */
export const DEV_FLAGS_KEY = "gb.devFlags";
const DEV_TAB_KEY = "gb.devMode";

export interface DevFlag {
  section: string;
  /** "choice" for a muted choice, "fight" for the fight card's No weapon line. */
  kind: "choice" | "fight";
  choice?: { id: string; label: string; to: string };
  fight?: string;
  /** Every failing check with what is held: "gold 12 of 50; glass of marsh-oil missing", or "no weapon on sheet". */
  reason: string;
  /** The other muted choices in the section, with their reasons. */
  otherMuted?: { label: string; to: string; reason: string }[];
  sheet: SheetSnapshot;
  time: string;
  book: string;
  build: string;
}

export interface SheetSnapshot {
  stats: Record<string, number>;
  gold: number;
  items: { label: string; count: number }[];
  treasure: { label: string; value: number }[];
  weapon: string;
  armour: string;
}

export function devModeOn(search: string, storage: Pick<Storage, "getItem" | "setItem"> | null): boolean {
  const asked = new URLSearchParams(search).get("dev") === "1";
  try {
    if (asked) storage?.setItem(DEV_TAB_KEY, "1");
    return asked || storage?.getItem(DEV_TAB_KEY) === "1";
  } catch {
    return asked;
  }
}

export function readFlags(storage: Pick<Storage, "getItem"> | null): DevFlag[] {
  try {
    const raw = storage?.getItem(DEV_FLAGS_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? (list as DevFlag[]) : [];
  } catch {
    return [];
  }
}

export function writeFlags(storage: Pick<Storage, "setItem"> | null, flags: readonly DevFlag[]): void {
  try {
    storage?.setItem(DEV_FLAGS_KEY, JSON.stringify(flags));
  } catch {
    // Storage refused: the list stays for this page only.
  }
}

export function sheetSnapshot(state: GameState): SheetSnapshot {
  return {
    stats: { ...state.stats },
    gold: state.gold,
    items: state.items.filter((item) => item.treasure === undefined).map((item) => ({ label: item.label, count: item.count ?? 1 })),
    treasure: treasureHeld(state).map((item) => ({ label: item.label, value: item.treasure ?? 0 })),
    weapon: weaponInUse(state),
    armour: state.armour ? `${state.armour.kind} (${state.armour.left} left)` : "None",
  };
}

/** "Dev: Flagged: §418 needs glass of marsh-oil and 50 gold. Every choice in this section is open for the test run, until you leave." */
export function flaggedLine(section: string, needs: string): string {
  return `Dev: Flagged: §${section} needs ${needs}. Every choice in this section is open for the test run, until you leave.`;
}

export const DEV_BAR_TAIL = "Switched on by ?dev=1 in the address.";
export const FIGHT_FLAGGED = "Flagged. This fight is played without the −1.";
