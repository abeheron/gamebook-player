import { describe, expect, it } from "vitest";
import { checkersCanPlay, checkersHere, checkersOutcome, checkersRefused, playCheckers, rerollCheckersDie, selectCheckersDie } from "../../src/engine/checkers";
import { p50Character } from "../../src/engine/creation";
import { edgeNow } from "../../src/engine/fight-edge";
import { canRestore } from "../../src/engine/restore";
import { choose, combatRoundStart, rerollFinalRound, rollCombatRound, startSession, toggleFinalRoundArmour, undo, visibleChoices } from "../../src/engine/rules";
import { castSpell } from "../../src/engine/spells";
import { demoSystem, p50Book } from "../../src/format/demo";
import { draftToBook, routeDraft, structurePages, type DraftBook } from "../../src/format/structure-book";
import type { Book, Effect, GameState, Section, Session } from "../../src/format/types";
import { validateBook } from "../../src/format/validate";
import { migrateSave } from "../../src/storage/migrate";
import { SAVE_VERSION } from "../../src/storage/types";
import { assaultNote, checkersResultLine, refusalLine } from "../../src/ui/checkers-wording";
import { assaultTotal, changedLine, reasonString } from "../../src/ui/wording";

// P50: the assault value on the fort fights, and the checkers game. Original Salt Marsh text only.

const NB = "\u00a0";
const never = () => {
  throw new Error("The test names every face.");
};
const dice = (...faces: number[]) => {
  const queue = faces.map((face) => (face - 0.5) / 6);
  return () => queue.shift() ?? 0.5;
};
const at = (id: string, book: Book = p50Book): Section => book.sections.find((entry) => entry.id === id)!;

function hero(gold = 20): Session {
  return startSession(p50Book, demoSystem, { ...p50Character(demoSystem), gold });
}
function walk(session: Session, ...choices: string[]): Session {
  return choices.reduce((now, id) => choose(now, p50Book, demoSystem, id), session);
}
function place(session: Session, id: string, patch: Partial<GameState> = {}): Session {
  return { ...session, state: { ...structuredClone(session.state), sectionId: id, ...patch } };
}
function win(session: Session): Session {
  const { rounds } = at(session.state.sectionId).combat!;
  let next = session;
  // 3 and 4 meet no automatic re-roll, and 7 holds even at −2.
  for (let round = 0; round < rounds; round += 1) next = rollCombatRound(next, p50Book, demoSystem, dice(3, 4));
  return next;
}
function line(session: Session): string | null {
  const { changed } = session.state;
  const text = changed && changedLine(changed, 2, 12, 3);
  return text ? reasonString(text) : null;
}
const play = (session: Session, ...faces: number[]) => playCheckers(session, p50Book, demoSystem, never, faces);
const reroll = (session: Session, index: number, face: number) => rerollCheckersDie(selectCheckersDie(session, p50Book, index), p50Book, demoSystem, never, face);
const result = (session: Session) => checkersResultLine(at(session.state.sectionId), session.state).replaceAll(NB, " ");
const restores = (session: Session) => canRestore(JSON.parse(JSON.stringify(session)), p50Book, demoSystem);

describe("P50 converter", () => {
  const SAMPLE = [
    "1.", "You reach the old watchtower.", "If you want to gather the guards, turn to 2.", "",
    "2.", "The guards gather by the gate. For now the assault value is currently zero. Ladders lie ready.", "If you want to use ladders, turn to 3.", "If you want to wait, turn to 4.", "",
    "3.", "The ladders are pushed away. Reduce your assault value by two.", "Turn to 4.", "",
    "4.", "The archers clear the wall.", "If you want to scale it, turn to 5.", "If you want to ram the gate, turn to 7.", "If you want to try the inn, turn to 9.", "",
    "5.", "You face a painted guard:", "Guard Fight one round", "With an assault value less than zero, you are at a Disadvantage.", "If you survive, raise your assault value by 1, then turn to 6.", "",
    "6.", "You charge in:", "Guard Fight one round", "With an assault value less than zero, you are at a Disadvantage; with one greater than zero, you gain an Advantage.", "If you survive, raise your assault value by 1, then turn to 8.", "",
    "7.", "You charge a spear wall:", "Guards Fight one round at -2", "With an assault value less than zero, you are at a Disadvantage.", "If you survive, raise your assault value by 2, then turn to 8.", "",
    "8.", "The captain strides out:", "Captain Fight two rounds at -2", "With an assault value greater than zero, you gain an Advantage.", "If you win, turn to 9.", "",
    "9.", "The sailors make room at the painted board.", "To play, you must have twelve gold pieces. If you are short of coin, or decide not to play today, turn to 4.", "Test your Talent. A pass wins you gold pieces, one for each point rolled under it, and a fail costs you gold pieces, one for each point rolled over it. You can go on until you have won fifteen gold pieces, at which point the sailors shrug and refuse to play another game.", "When you are finished, turn to 4.", "",
  ].join("\n");
  const draft = (): DraftBook => structurePages([{ ref: "Page 1", text: SAMPLE }], { title: "Sample", author: "Original sample", source: "pdf" }, demoSystem);
  const built = draftToBook(draft(), demoSystem);
  if (!built.ok) throw new Error(built.error);
  const { book } = built;

  it("wires every section, so nothing plays manually", () => {
    expect(at("2", book).enter?.effects).toEqual([{ op: "setAssault", value: 0 }]);
    expect(at("3", book).enter?.effects).toEqual([{ op: "adjustAssault", by: -2 }]);
    const raise = (by: number) => ({ effects: [{ op: "adjustAssault", by }] });
    expect(at("5", book).combat).toMatchObject({ rounds: 1, then: "6", assaultEdge: "below", win: raise(1) });
    expect(at("6", book).combat).toMatchObject({ rounds: 1, then: "8", assaultEdge: "signed", win: raise(1) });
    expect(at("7", book).combat).toMatchObject({ rounds: 1, modifier: -2, then: "8", assaultEdge: "below", win: raise(2) });
    expect(at("8", book).combat).toMatchObject({ rounds: 2, modifier: -2, then: "9", assaultEdge: "above" });
    expect(at("8", book).combat?.win).toBeUndefined();
    expect(book.sections.some((section) => section.manual)).toBe(false);
    expect(() => validateBook(JSON.parse(JSON.stringify(book)), demoSystem)).not.toThrow();
  });

  it("keeps the group rule on an assault fight, so a Fireball spell still wins its round (P49)", () => {
    expect(at("7", book).combat?.group).toBe(true);
    expect(at("5", book).combat?.group).toBeUndefined();
  });

  it("reads the stake and the limit from the text, and keeps both choices' words though they lead to one section", () => {
    expect(at("9", book).checkers).toEqual({ stake: 12, cap: 15, playTo: "4", leaveTo: "4" });
    expect(at("9", book).choices).toEqual([
      { id: "c1", label: "If you are short of coin, or decide not to play today, turn to 4.", to: "4" },
      { id: "c2", label: "When you are finished, turn to 4.", to: "4" },
    ]);
    expect(refusalLine(at("9", book))).toBe("The sailors refuse to play another game.");
  });

  it("lists the wired sections by number, and not as fights whose win opens choices", () => {
    const routing = routeDraft(draft(), demoSystem);
    expect(routing.manual).toEqual([]);
    expect(routing.fightWinChoices).toEqual([]);
    expect(routing.assaultArrivals).toEqual(["2: set 0", "3: − 2"]);
    expect(routing.assaultFights).toEqual(["5: below, win + 1", "6: signed, win + 1", "7: below, win + 2", "8: above"]);
    expect(routing.checkers).toEqual(["9: needs 12, refused at 15"]);
  });
});

describe("P50 book format", () => {
  const broken = (id: string, change: (section: Record<string, any>) => void) => () => {
    const book = JSON.parse(JSON.stringify(p50Book));
    change(book.sections.find((entry: { id: string }) => entry.id === id));
    return validateBook(book, demoSystem);
  };
  const raise: Effect = { op: "adjustAssault", by: 1 };

  it("allows the assault value only on arrival or on a win that moves on", () => {
    expect(broken("501", (section) => (section.choices[0].effects = [raise]))).toThrow(/assault value changes only/);
    expect(broken("506", (section) => (section.combat.win.effects = [{ op: "setAssault", value: 0 }]))).toThrow(/moves the assault value once/);
    expect(broken("506", (section) => {
      section.choices = [{ id: "on", label: "Go on", to: "507" }];
      delete section.combat.then;
    })).toThrow(/needs a section to turn to/);
    expect(broken("506", (section) => (section.combat.assaultEdge = "over"))).toThrow(/below, signed or above/);
    expect(broken("503", (section) => (section.enter.effects[0].by = 0))).toThrow(/expected a change/);
  });

  it("asks a checkers game for its two choices and nothing else to do", () => {
    expect(broken("511", (section) => section.choices.pop())).toThrow(/two choices/);
    expect(broken("511", (section) => (section.checkers.leaveTo = "501"))).toThrow(/two choices/);
    expect(broken("511", (section) => (section.sells = true))).toThrow(/only thing to do/);
    expect(broken("511", (section) => (section.choices[0].when = { op: "hasWeapon" }))).toThrow(/plain turns/);
  });
});

describe("P50 assault value", () => {
  it("is not set before the muster, is set to 0 on arrival, and Undo turn unsets it", () => {
    expect(hero().state.assaultValue).toBeNull();
    const begun = walk(hero(), "muster");
    expect(begun.state.assaultValue).toBe(0);
    expect(line(begun)).toBe("Assault value set to 0.");
    expect(undo(begun).state.assaultValue).toBeNull();
    // Coming back starts the count again.
    expect(walk(place(begun, "501", { assaultValue: 3 }), "muster").state.assaultValue).toBe(0);
  });

  it.each(["ladders", "ram"])("drops by 2 on the failed %s, and Undo turn takes it back", (way) => {
    const failed = walk(hero(), "muster", way);
    expect(failed.state.assaultValue).toBe(-2);
    expect(line(failed)).toBe("Assault value −2 (total: −2).");
    const on = walk(failed, "on");
    expect(on.state.assaultValue).toBe(-2);
    expect(on.state.changed).toBeNull();
    expect(undo(undo(on)).state.assaultValue).toBe(0);
  });

  it.each([
    ["506", { "-2": "disadvantage", "-1": "disadvantage", "0": "none", "1": "none" }],
    ["507", { "-1": "disadvantage", "0": "none", "1": "advantage" }],
    ["508", { "-2": "disadvantage", "0": "none", "2": "none" }],
    ["509", { "-2": "none", "0": "none", "1": "advantage" }],
  ])("gives §%s its edge by the sign, and a note that matches the badge", (id, edges) => {
    for (const [value, edge] of Object.entries(edges)) {
      const state = { ...hero().state, sectionId: id, assaultValue: Number(value) };
      expect(edgeNow(at(id), state)).toBe(edge);
      const shown = Number(value) > 0 ? `+${value}` : value.replace("-", "−");
      const effect = edge === "none" ? "no modifier" : edge === "advantage" ? "you fight with Advantage" : "you fight with Disadvantage";
      expect(assaultNote(at(id), state)).toBe(`Assault value ${shown}: ${effect}.`);
    }
    // Not set yet counts as 0.
    expect(edgeNow(at(id), { ...hero().state, sectionId: id })).toBe("none");
  });

  it("has a note only on a fort fight, and a sheet value with no plus sign", () => {
    expect(assaultNote(at("501"), hero().state)).toBe("");
    expect([-2, 0, 2].map(assaultTotal)).toEqual(["−2", "0", "2"]);
  });

  it("carries on from fight to fight, each win noted where it lands", () => {
    let run = win(walk(hero(), "muster", "ladders", "on", "fence"));
    expect([run.state.sectionId, run.state.assaultValue, line(run)]).toEqual(["507", -1, "Assault value +1 (total: −1)."]);
    run = win(run);
    expect([run.state.sectionId, run.state.assaultValue, line(run)]).toEqual(["509", 0, "Assault value +1 (total: 0)."]);
    expect(undo(run).state).toMatchObject({ sectionId: "507", assaultValue: -1 });
    run = win(run);
    expect([run.state.sectionId, run.state.assaultValue, line(run)]).toEqual(["510", 0, null]);
    // A clean start counts up: "+1 (total: 1)".
    expect(line(win(walk(hero(), "muster", "slingers", "fence")))).toBe("Assault value +1 (total: 1).");
    expect(line(win(walk(hero(), "muster", "ram", "on", "gate")))).toBe("Assault value +2 (total: 0).");
  });

  it("does not move on a defeat", () => {
    const start = place(walk(hero(), "muster", "slingers", "fence"), "506");
    start.state.stats.vitality = 1;
    const lost = rollCombatRound(start, p50Book, demoSystem, dice(6, 5));
    expect(lost.state).toMatchObject({ sectionId: "506", assaultValue: 0 });
  });

  it("keeps the note when Fortune or the armour toggle works the last round out again", () => {
    const base = place(walk(hero(), "muster", "slingers", "fence"), "506", { armour: { kind: "light", left: 1 } });
    const held = rollCombatRound(base, p50Book, demoSystem, dice(6, 5));
    expect(line(held)).toBe("Assault value +1 (total: 1).");
    const again = rerollFinalRound(held, base.state, p50Book, demoSystem, 0, never, 2);
    expect([again.state.assaultValue, line(again)]).toEqual([1, "Assault value +1 (total: 1)."]);
    const ignored = toggleFinalRoundArmour(held, base.state, p50Book, demoSystem, true);
    expect([ignored.state.assaultValue, line(ignored)]).toEqual([1, "Assault value +1 (total: 1)."]);
    expect(ignored.state.stats.vitality).toBe(base.state.stats.vitality);
  });

  it("keeps the note when a Fireball spell wins the round", () => {
    const book = structuredClone(p50Book);
    at("508", book).combat!.group = true;
    const start = place(walk(hero(), "muster", "ram", "on", "gate"), "508");
    start.state.items.push({ id: "fireball-spell", label: "Fireball spell" });
    const cast = castSpell(start, book, demoSystem, "fireball", "fight-fireball", never, [2, 2]);
    expect([cast.state.sectionId, cast.state.assaultValue, line(cast)]).toEqual(["509", 0, "Assault value +2 (total: 0)."]);
  });

  it("rebuilds a middle round with the value untouched", () => {
    const first = rollCombatRound(place(hero(), "509", { assaultValue: 1 }), p50Book, demoSystem, dice(3, 3));
    expect(combatRoundStart(first, p50Book, demoSystem).assaultValue).toBe(1);
  });
});

describe("P50 checkers", () => {
  const table = (gold = 20, patch: Partial<GameState> = {}) => place(hero(gold), "511", patch);

  it("wins and loses the margin, and only a win counts toward the gross wins", () => {
    let run = play(table(), 3, 4);
    expect(run.state).toMatchObject({ gold: 22, checkersWon: 2 });
    expect(result(run)).toBe("3 + 4 = 7. Pass. You win 2 gp (20 → 22 gp).");
    // Play again: the held game does not stop the next one.
    expect(checkersCanPlay(at("511"), run.state)).toBe(true);
    run = play(run, 4, 5);
    expect(run.state).toMatchObject({ gold: 22, checkersWon: 2 });
    expect(result(run)).toBe("4 + 5 = 9. Pass. You win no gold pieces.");
    run = play(run, 6, 5);
    expect(run.state).toMatchObject({ gold: 20, checkersWon: 2, checkers: { played: 3 } });
    expect(result(run)).toBe("6 + 5 = 11. Fail. You lose 2 gp (22 → 20 gp).");
    expect(undo(run).state).toMatchObject({ gold: 22, checkers: { played: 2 } });
  });

  it("passes a double 1 and fails a double 6 whatever the Talent", () => {
    expect(result(play(table(12), 6, 6))).toBe("Double 6 — automatic fail. You lose 3 gp (12 → 9 gp).");
    expect(result(play(table(), 1, 1))).toBe("Double 1 — automatic pass. You win 7 gp (20 → 27 gp).");
    const sharp = table();
    sharp.state.stats.talent = 12;
    expect(result(play(sharp, 6, 6))).toBe("Double 6 — automatic fail. You lose no gold pieces.");
    expect(checkersOutcome({ total: 2, success: true }, 1)).toEqual({ gold: 0, won: 0 });
  });

  it("keeps the amounts together with non-breaking spaces", () => {
    const text = checkersResultLine(at("511"), play(table(12), 6, 6).state);
    expect(text).toContain(`(12${NB}→${NB}9${NB}gp).`);
    expect(text).toContain(`3${NB}gp (`);
  });

  it("says when the pouch stops at 0, and when it was empty", () => {
    let run = play(place(hero(2), "513"), 6, 6);
    expect(run.state.gold).toBe(0);
    expect(result(run)).toBe("Double 6 — automatic fail. You lose 3 gp (2 → 0 gp); your pouch stops at 0.");
    expect(restores(run)).toBe(true);
    run = play(run, 6, 5);
    expect(run.state.gold).toBe(0);
    expect(result(run)).toBe("6 + 5 = 11. Fail. You lose 2 gp, but your pouch is empty.");
    expect(restores(run)).toBe(true);
    // Exactly to 0 is an ordinary loss.
    expect(result(play(place(hero(3), "513"), 6, 6))).toBe("Double 6 — automatic fail. You lose 3 gp (3 → 0 gp).");
  });

  it("needs the stake for every game", () => {
    expect(checkersCanPlay(at("511"), table(9).state)).toBe(false);
    expect(() => play(table(9), 3, 3)).toThrow(/Not enough gold/);
    const dropped = play(table(12), 6, 6);
    expect(checkersCanPlay(at("511"), dropped.state)).toBe(false);
    expect(() => play(dropped, 3, 3)).toThrow(/Not enough gold/);
    // Leaving stays open.
    expect(walk(dropped, "finished").state.sectionId).toBe("510");
  });

  it("works a Fortune re-roll out from before the game, from a loss to a win and back", () => {
    const lost = play(table(), 6, 5);
    let run = reroll(lost, 1, 1);
    expect(run.state).toMatchObject({ gold: 22, checkersWon: 2, stats: { fortune: 2 }, checkers: { played: 1, selected: null } });
    expect(result(run)).toBe("6 + 1 = 7. Pass. You win 2 gp (20 → 22 gp).");
    run = reroll(run, 1, 6);
    expect(run.state).toMatchObject({ gold: 17, checkersWon: 0, stats: { fortune: 1 } });
    expect(undo(undo(run)).state).toMatchObject({ gold: 18, checkersWon: 0, stats: { fortune: 3 } });
    // A re-roll after a loss that hit the pouch's floor does not keep the floor.
    expect(reroll(play(place(hero(1), "513"), 6, 6), 0, 1).state).toMatchObject({ gold: 3, checkersWon: 2 });
  });

  it("refuses a re-roll with no game, no die or no Fortune", () => {
    expect(() => rerollCheckersDie(table(), p50Book, demoSystem, never, 1)).toThrow(/no game/);
    const held = play(table(), 6, 5);
    expect(() => rerollCheckersDie(held, p50Book, demoSystem, never, 1)).toThrow(/Select a die/);
    held.state.stats.fortune = 0;
    expect(() => reroll(held, 0, 1)).toThrow(/Not enough Fortune/);
    expect(selectCheckersDie(held, p50Book, 2)).toBe(held);
    const chosen = selectCheckersDie(held, p50Book, 1);
    expect(chosen.undo).toHaveLength(held.undo.length);
    expect(selectCheckersDie(chosen, p50Book, 1).state.checkers?.selected).toBeNull();
  });

  it("keeps the gross wins across visits, refuses at 10, and Undo turn takes the refusal back", () => {
    let run = play(play(table(), 2, 3), 1, 3);
    expect(run.state.checkersWon).toBe(9);
    run = walk(run, "finished", "board");
    expect(run.state).toMatchObject({ checkersWon: 9, checkers: null });
    const before = run;
    run = play(run, 3, 3);
    expect(run.state).toMatchObject({ checkersWon: 12, gold: 32 });
    expect(checkersRefused(at("511"), run.state)).toBe(true);
    expect(() => play(run, 3, 3)).toThrow(/will play/);
    expect(() => reroll(run, 0, 1)).toThrow(/will play/);
    expect(undo(run).state).toEqual(before.state);
    // Losses do not bring it back, and the refusal holds on the next visit.
    run = walk(run, "finished", "board");
    expect(checkersRefused(at("511"), run.state)).toBe(true);
    expect(visibleChoices(at("511"), run.state).map((choice) => choice.id)).toEqual(["finished"]);
    expect(refusalLine(at("511"))).toBe("The ferrymen refuse to play you again.");
    expect(refusalLine(at("513"))).toBe("No one here will play you again.");
  });

  it("offers the decline line before a game on this visit and the finished line after one", () => {
    const ids = (session: Session) => visibleChoices(at("511"), session.state).map((choice) => choice.id);
    const played = play(table(), 3, 4);
    expect(ids(table())).toEqual(["decline"]);
    expect(ids(played)).toEqual(["finished"]);
    expect(ids(undo(played))).toEqual(["decline"]);
    expect(ids(walk(played, "finished", "board"))).toEqual(["decline"]);
    expect(() => walk(played, "decline")).toThrow(/not available/);
    expect(() => choose(played, p50Book, demoSystem, "decline", true)).toThrow(/not available/);
    expect(() => walk(table(), "finished")).toThrow(/not available/);
  });

  it("logs each game once, as it settles", () => {
    const totals = (session: Session) => session.state.rolls.map((roll) => roll.total);
    const two = play(play(table(), 3, 4), 6, 5);
    expect(totals(two)).toEqual([7]);
    expect(totals(walk(two, "finished"))).toEqual([7, 11]);
    expect(checkersHere(at("510"), walk(two, "finished").state)).toBeNull();
  });
});

describe("P50 saves", () => {
  it("saves as version 18; an older save gains no assault value, no wins and no game, on every undo entry", () => {
    expect(SAVE_VERSION).toBe(18);
    const now = walk(hero(), "taproom", "board");
    const older = structuredClone(now) as unknown as { state: Record<string, unknown>; undo: Record<string, unknown>[] };
    for (const state of [older.state, ...older.undo]) for (const key of ["assaultValue", "checkersWon", "checkers"]) delete state[key];
    expect(canRestore(older, p50Book, demoSystem)).toBe(false);
    for (const version of [17, 16]) {
      const saved = migrateSave({ version, savedAt: "2026-12-22T00:00:00.000Z", session: older, bookmarks: [] }, demoSystem, p50Book)!;
      expect(saved.version).toBe(18);
      expect(saved.session.undo).toHaveLength(2);
      for (const state of [saved.session.state, ...saved.session.undo]) expect(state).toMatchObject({ assaultValue: null, checkersWon: 0, checkers: null });
      expect(canRestore(saved.session, p50Book, demoSystem)).toBe(true);
    }
  });

  it("keeps a version 18 save as it is", () => {
    const now = selectCheckersDie(play(place(walk(hero(), "muster", "ladders"), "511", { changed: null }), 3, 4), p50Book, 1);
    const kept = migrateSave({ version: 18, savedAt: "2026-12-22T00:00:00.000Z", session: now, bookmarks: [] }, demoSystem, p50Book);
    expect(kept?.session).toEqual(now);
    expect(restores(now)).toBe(true);
    expect(restores(walk(hero(), "muster", "ram"))).toBe(true);
    expect(restores(win(walk(hero(), "muster", "slingers", "fence")))).toBe(true);
  });

  it("rejects a state the rules could not have made", () => {
    const good = selectCheckersDie(play(place(hero(), "511"), 3, 4), p50Book, 0);
    const bad = (change: (state: any) => void) => {
      const copy = structuredClone(good);
      change(copy.state);
      return restores(copy);
    };
    expect(bad(() => {})).toBe(true);
    const changes: ((state: any) => void)[] = [
      (state) => (state.assaultValue = "0"),
      (state) => (state.assaultValue = 0.5),
      (state) => delete state.assaultValue,
      (state) => (state.checkersWon = -1),
      (state) => (state.checkersWon = 3),
      (state) => (state.gold = 99),
      (state) => (state.sectionId = "510"),
      (state) => (state.checkers.sectionId = "513"),
      (state) => (state.checkers.played = 0),
      (state) => (state.checkers.selected = 2),
      (state) => (state.checkers.roll = null),
      (state) => (state.checkers.roll.faces = [3, 9]),
      (state) => (state.checkers.roll.faces = [3, 4, 0]),
      (state) => (state.checkers.roll.total = 8),
      (state) => (state.checkers.roll.success = false),
      (state) => (state.checkers.base = null),
      (state) => (state.checkers.base.gold = 9),
      (state) => (state.checkers.last.won = 5),
      (state) => (state.checkers.extra = 1),
      (state) => (state.changed = { sectionId: "511", gold: 0, talent: 0, vitality: 0, items: [], notes: [], more: { assault: { by: "2", now: 0 } } }),
    ];
    changes.forEach((change, index) => expect(bad(change), `change ${index}`).toBe(false));
  });
});
