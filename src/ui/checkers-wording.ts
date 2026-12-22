import type { GameState, Section } from "../format/types";
import { checkersHere } from "../engine/checkers";
import { assaultEdgeNow } from "../engine/fight-edge";
import { signed } from "./wording";

/** Keeps "(12 → 9 gp)" and "3 gp" on one line, so "gp)." never wraps alone. */
const NBSP = "\u00a0";

function gp(amount: number | string): string {
  return `${amount}${NBSP}gp`;
}

/**
 * P50: the held game's result line, live. An equal roll wins nothing, and a loss the pouch cannot cover says where
 * it stops. Empty before the first game.
 */
export function checkersResultLine(section: Section, state: GameState): string {
  const here = checkersHere(section, state);
  if (!here) return "";
  const { roll, base, last } = here;
  const double = roll.faces.every((face) => face === 1) ? 1 : roll.faces.every((face) => face === 6) ? 6 : null;
  const verdict = roll.success ? "pass" : "fail";
  const head = double ? `Double ${double} — automatic ${verdict}.` : `${roll.faces.join(" + ")} = ${roll.total}. ${roll.success ? "Pass" : "Fail"}.`;
  const after = Math.max(0, base.gold + last.gold);
  const moved = `(${gp([base.gold, "→", after].join(NBSP))})`;
  if (last.gold === 0) return `${head} You ${roll.success ? "win" : "lose"} no gold pieces.`;
  if (last.gold > 0) return `${head} You win ${gp(last.gold)} ${moved}.`;
  const lost = `${head} You lose ${gp(-last.gold)}`;
  if (base.gold === 0) return `${lost}, but your pouch is empty.`;
  return base.gold + last.gold < 0 ? `${lost} ${moved}; your pouch stops at 0.` : `${lost} ${moved}.`;
}

/**
 * P50: the refusal, in the words the passage itself uses: who refuses and how it goes on, without the clause between
 * them. The app holds none of the passage's text. A plain line stands in when the passage says it another way.
 */
export function refusalLine(section: Section): string {
  const found = /\bat which point (the [\w' -]+?)(?: \w+(?: their \w+)? and)? (refuse to play\b[^.]*)\./i.exec(section.body.join(" "));
  if (!found?.[1] || !found[2]) return "No one here will play you again.";
  return `${found[1].charAt(0).toUpperCase()}${found[1].slice(1)} ${found[2]}.`;
}

/** P50: the note above a fort fight card. It names the same edge as the card's badge gets from the assault value. */
export function assaultNote(section: Section, state: GameState): string {
  if (!section.combat?.assaultEdge) return "";
  const value = state.assaultValue ?? 0;
  const edge = assaultEdgeNow(section, state);
  const effect = edge === "none" ? "no modifier" : `you fight with ${edge === "advantage" ? "Advantage" : "Disadvantage"}`;
  return `Assault value ${value === 0 ? "0" : signed(value)}: ${effect}.`;
}
