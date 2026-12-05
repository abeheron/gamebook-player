import type { SkipMode } from "../engine/rules";

export const DICE_PREFS_KEY = "gbp-prefs";

export type IllustrationMode = "inline" | "link" | "hidden";

const SKIP_MODES: readonly SkipMode[] = ["note", "never"];

const ILLUSTRATION_MODES: readonly IllustrationMode[] = ["inline", "link", "hidden"];

export interface StoredDicePrefs {
  anim?: boolean;
  sound?: boolean;
  illus?: IllustrationMode;
  /** P37, Skipped sections. */
  skip?: SkipMode;
}

export interface DicePrefs {
  anim: boolean;
  sound: boolean;
  illus: IllustrationMode;
  skip: SkipMode;
}

/** Missing keys keep the defaults. An explicit stored false is kept. */
export function parseStoredPrefs(raw: string | null): StoredDicePrefs {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (value === null || typeof value !== "object" || Array.isArray(value)) return {};
    const record = value as Record<string, unknown>;
    const stored: StoredDicePrefs = {};
    if (typeof record.anim === "boolean") stored.anim = record.anim;
    if (typeof record.sound === "boolean") stored.sound = record.sound;
    if (typeof record.illus === "string" && ILLUSTRATION_MODES.includes(record.illus as IllustrationMode)) {
      stored.illus = record.illus as IllustrationMode;
    }
    if (typeof record.skip === "string" && SKIP_MODES.includes(record.skip as SkipMode)) stored.skip = record.skip as SkipMode;
    return stored;
  } catch {
    return {};
  }
}

export function resolveDicePrefs(stored: StoredDicePrefs, reducedMotion: boolean): DicePrefs {
  return {
    anim: stored.anim ?? !reducedMotion,
    sound: stored.sound ?? true,
    illus: stored.illus ?? "inline",
    skip: stored.skip ?? "never",
  };
}

export function withPref(stored: StoredDicePrefs, key: "anim" | "sound", value: boolean): StoredDicePrefs {
  return { ...stored, [key]: value };
}

/** Stores only the changed illustration choice. A missing key stays Inline. */
export function withIllustration(stored: StoredDicePrefs, value: IllustrationMode): StoredDicePrefs {
  return { ...stored, illus: value };
}

/** P37: stores only the changed Skipped sections choice. A missing key stays Never skip. */
export function withSkipMode(stored: StoredDicePrefs, value: SkipMode): StoredDicePrefs {
  return { ...stored, skip: value };
}
