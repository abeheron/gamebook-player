import type { SpellCastActive, SpellKind } from "../format/types";

/** P49: one place a spell can be cast, as `SpellCast` shows it. */
export interface SpellCastView {
  spell: SpellKind;
  hasSpell: boolean;
  /** Feather ring charges left (Flight only). */
  ringCharges?: number;
  /** The ring can be used here now. */
  ringOpen?: boolean;
  /** The spell worked here: the success line shows instead of the controls. */
  succeeded: boolean;
  /** The success came from the Feather ring. */
  ringUsed?: boolean;
  /** This slot's latest cast on this visit. */
  active: SpellCastActive | null;
  /** Why Cast is disabled, shown under it (handoff wording only). */
  why?: string;
  /** Cast is disabled for a reason the card already shows (a roll under way, the round settled). */
  locked?: boolean;
  fortune: number;
  fortuneMax: number;
  fortuneCost: number;
  vitality: number;
  buttonLabel?: string;
  successNote?: string;
  onCast: () => void;
  onUseRing?: () => void;
  onSelectDie: (index: number) => void;
  onRerollDie: () => void;
  onResolveFail: (choice: "destroy" | "keep") => void;
}

/** P49: "1 charge", "0 charges". */
export function chargesText(count: number): string {
  return `${count} ${count === 1 ? "charge" : "charges"}`;
}

/** P49: the reason under a Cast for a spell the player does not hold. */
export function missingSpell(spell: SpellKind, label: string): string {
  return spell === "flight" ? "You don't have a Flight spell or a charged Feather ring." : `You don't have a ${label}.`;
}
