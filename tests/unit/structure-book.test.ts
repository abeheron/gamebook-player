import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { demoSystem } from "../../src/format/demo";
import { adventureOver, choose, currentSection, rollChoiceTest, rollCombatRound, rollTest, startSession, takeJump, visibleChoices, withSkips } from "../../src/engine/rules";
import { fixtureCharacter } from "../../src/engine/creation";
import {
  FLAG,
  countDraft,
  draftToBook,
  enemyCase,
  checkNotice,
  manualNotice,
  formatCounts,
  listLabel,
  logicalLines,
  placeFlags,
  sentences,
  sourcePageHeading,
  structurePages,
  isManual,
  routeDraft,
  sectionsToCheck,
} from "../../src/format/structure-book";

const copper = readFileSync(new URL("../fixtures/convert/copper-lantern.txt", import.meta.url), "utf8");

function pagesFrom(text: string) {
  return text.split("\f").map((page, index) => ({ ref: `Page ${index + 1}`, text: page.trim() }));
}

describe("section structuring", () => {
  it("structures the original sample and flags the missing destination", () => {
    const draft = structurePages(pagesFrom(copper), { title: "The Copper Lantern", author: "Original sample", source: "pdf" }, demoSystem);
    const counts = countDraft(draft);
    expect(counts).toEqual({ sections: 5, flagged: 1, choices: 4, tests: 1, fights: 1, missingDestinations: 1 });
    expect(formatCounts(counts)).not.toContain("lantern");
    const fight = draft.sections.find((section) => section.number === "5");
    expect(fight?.fightName).toBe("Paper moth");
    expect(fight?.fightRounds).toBe("2");
    expect(fight?.winTo).toBe("4");
    expect(fight?.loseTo).toBe("3");
    expect(fight?.flags).toEqual([]);
    const broken = draft.sections.find((section) => section.number === "4");
    expect(broken?.title).toBe("");
    expect(broken?.flags).toContain("Destination §9 does not exist.");
    if (broken) expect(placeFlags(broken).choices[0]).toContain("Destination §9 does not exist.");
    expect(listLabel("4", broken?.passage ?? "")).toBe("§4 The landing is empty.");
    expect(sourcePageHeading("Page 4", "pdf")).toBe("Page 4 of this PDF");
    expect(checkNotice(1)).toBe("Add to library stays unavailable while 1 section needs checking.");
    expect(checkNotice(2)).toBe("Add to library stays unavailable while 2 sections need checking.");
    expect(manualNotice(1)).toBe("1 section will play manually. Correct it and mark it as checked to keep your wiring instead.");
    expect(manualNotice(3)).toBe("3 sections will play manually. Correct one and mark it as checked to keep your wiring instead.");
    expect(broken?.choices[0]?.to).toBe("9");
    const test = draft.sections.find((section) => section.number === "2");
    expect(test?.sawTest).toBe(true);
    expect(test?.skill).toBe("");
    expect(test?.passTo).toBe("4");
    expect(test?.failTo).toBe("3");

    const blocked = draftToBook(draft, demoSystem);
    expect(blocked.ok).toBe(false);
    const fixed = structuredClone(draft);
    const section = fixed.sections.find((entry) => entry.number === "4");
    if (!section?.choices[0]) throw new Error("missing choice");
    section.choices[0].to = "5";
    section.flags = [];
    const built = draftToBook(fixed, demoSystem);
    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.book.id).toBe("the-copper-lantern");
      expect(built.book.sections[0]?.title).toBe("");
      expect(built.book.sections).toHaveLength(5);
      expect(built.book.sections.find((entry) => entry.id === "5")?.combat?.label).toBe("Paper moth");
      expect(built.book.sections.find((entry) => entry.id === "2")?.test?.stat).toBe("talent");
    }
  });

  it("flags gaps, duplicates, an unknown skill, a partial fight, a tick, and a dead end", () => {
    const draft = structurePages(
      [
        {
          ref: "Page 1",
          text: [
            "2.",
            "The path is marked.",
            "Turn to 4.",
            "2.",
            "The same number comes again.",
            "Turn to 4.",
            "4.",
            "Test your Luck.",
            "If you are successful, turn to 2.",
            "6.",
            "A door.",
            "If you win, turn to 2.",
            "8.",
            "If the box above is ticked, turn to 2.",
            "10.",
            "The room is quiet.",
          ].join("\n"),
        },
      ],
      { title: "Edge", author: "Original sample", source: "pdf" },
      demoSystem,
    );
    const byNumber = (number: string) => draft.sections.filter((section) => section.number === number);
    expect(byNumber("2")).toHaveLength(2);
    expect(byNumber("2")[0]?.flags).toEqual(expect.arrayContaining(["Duplicate section number.", "Numbering does not start at 1."]));
    expect(byNumber("4")[0]?.flags).toEqual(expect.arrayContaining([FLAG.testSkill, FLAG.noFail]));
    expect(byNumber("4")[0]?.flags).not.toContain(FLAG.noPass);
    expect(byNumber("4")[0]?.flags).toContain("Numbering skips 3.");
    expect(byNumber("6")[0]?.flags).toContain(FLAG.fightRounds);
    if (byNumber("6")[0]) expect(placeFlags(byNumber("6")[0]!).fight).toEqual([FLAG.fightRounds]);
    expect(byNumber("6")[0]?.flags).not.toContain(FLAG.noWin);
    expect(byNumber("8")[0]?.enterChecks).toEqual([{ when: "box", keyword: "", to: "2" }]);
    expect(byNumber("8")[0]?.flags).toContain(FLAG.tickNever);
    // P39: the last section has no way on and nothing turns to it, so it is back matter, not flagged.
    expect(byNumber("10")[0]?.flags).not.toContain("This section has no exits.");
    expect(byNumber("10")[0]?.ending).toBe("back");
    expect(countDraft(draft).missingDestinations).toBe(0);
  });

  it("keeps a known skill on a test", () => {
    const draft = structurePages(
      [
        {
          ref: "Page 1",
          text: ["1.", "The wall is steep. Test your Climbing.", "If you are successful, turn to 2.", "If you fail, turn to 2.", "2.", "You are down.", "Turn to 1."].join("\n"),
        },
      ],
      { title: "Climb", author: "Original sample", source: "pdf" },
      demoSystem,
    );
    expect(draft.sections[0]?.skill).toBe("climbing");
    expect(draft.sections[0]?.flags).toEqual([]);
    const built = draftToBook(draft, demoSystem);
    expect(built.ok).toBe(true);
    if (built.ok) expect(built.book.sections[0]?.test?.skill).toBe("climbing");
  });

  it("reads a fight penalty from rounds at a minus", () => {
    const draft = structurePages(
      [
        {
          ref: "Page 1",
          text: ["1.", "A moth blocks the step.", "MOTH", "3 rounds at −2.", "If you win, turn to 2.", "If you are defeated, turn to 2.", "2.", "The step is clear.", "Turn to 1."].join("\n"),
        },
      ],
      { title: "Moth", author: "Original sample", source: "pdf" },
      demoSystem,
    );
    const fight = draft.sections[0];
    expect(fight?.fightName).toBe("Moth");
    expect(fight?.fightRounds).toBe("3");
    expect(fight?.fightPenalty).toBe("−2");
    expect(fight?.flags).toEqual([]);
    const built = draftToBook(draft, demoSystem);
    expect(built.ok).toBe(true);
    if (built.ok) expect(built.book.sections[0]?.combat?.modifier).toBe(-2);
  });

  it("names a ticked box after its section and wires its jump", () => {
    const draft = structurePages(
      [
        {
          ref: "Page 1",
          text: ["1.", "If the box above is ticked, turn to 2.", "If not, put a tick there now and read on.", "A box is here.", "Turn to 2.", "2.", "Onward.", "Turn to 1."].join("\n"),
        },
      ],
      { title: "Box", author: "Original sample", source: "pdf" },
      demoSystem,
    );
    const box = draft.sections[0];
    expect(box?.enterChecks).toEqual([{ when: "box", keyword: "", to: "2" }]);
    expect(box?.enterTick).toBe(true);
    expect(box?.choices).toEqual([{ label: "Turn to 2.", to: "2" }]);
    expect(box?.passage).toBe("If the box above is ticked, turn to 2. If not, put a tick there now and read on. A box is here.");
    expect(box?.flags).toEqual([]);
    const book = draftToBook(draft, demoSystem);
    expect(book.ok).toBe(true);
    if (book.ok) {
      expect(book.book.sections[0]?.enter).toEqual({
        jumps: [{ when: { op: "ticked", id: "box-1" }, to: "2" }],
        effects: [{ op: "tick", id: "box-1", label: "§1 box" }],
      });
      expect(book.book.sections[0]?.choices).toEqual([{ id: "c1", label: "Turn to 2.", to: "2" }]);
    }
  });
});

function draftOf(...lines: string[]) {
  return structurePages([{ ref: "Page 1", text: lines.join("\n") }], { title: "Sample", author: "Original sample", source: "pdf" }, demoSystem);
}

function section(draft: ReturnType<typeof draftOf>, number: string) {
  const found = draft.sections.find((entry) => entry.number === number);
  if (!found) throw new Error(`missing §${number}`);
  return found;
}

describe("wrapped and crowded PDF lines", () => {
  it("reads a header with a space before the dot, but not a destination wrapped onto its own line", () => {
    const draft = draftOf(
      "1 .",
      "The canal is narrow here. If you want to follow the towpath, turn to",
      "3 .",
      "Otherwise, turn",
      "to 2 .",
      "2 .",
      "A heron watches you.",
      "Turn to 3.",
      "3.",
      "The lock gate creaks.",
      "Turn to 1.",
    );
    expect(draft.sections.map((entry) => entry.number)).toEqual(["1", "2", "3"]);
    expect(section(draft, "1").choices).toEqual([
      { label: "If you want to follow the towpath, turn to 3.", to: "3" },
      { label: "Otherwise, turn to 2.", to: "2" },
    ]);
    expect(section(draft, "1").passage).toBe("The canal is narrow here.");
    expect(countDraft(draft)).toMatchObject({ sections: 3, flagged: 0, choices: 4, missingDestinations: 0 });
  });

  it("keeps a choice whole when its words wrap over lines", () => {
    const draft = draftOf(
      "1.",
      "If you would rather climb the bell tower and look out over the",
      "Saltmarsh, turn to 2.",
      "If you have a brass whistle and want to blow it, turn",
      "to 2.",
      "2.",
      "Gulls wheel overhead.",
      "Turn to 1.",
    );
    expect(section(draft, "1").choices.map((choice) => choice.label)).toEqual([
      "If you would rather climb the bell tower and look out over the Saltmarsh, turn to 2.",
      "If you have a brass whistle and want to blow it, turn to 2.",
    ]);
  });

  it("splits two links that share a line or a sentence", () => {
    const draft = draftOf(
      "1.",
      "You could take the ferry (turn to 2 ) or wade across the ford",
      "(turn to 3 ).",
      "2.",
      "The ferry rocks. If you have a coin, turn to 3 ; if not, turn to 1 .",
      "3.",
      "Dry land at last.",
      "Turn to 1.",
    );
    expect(section(draft, "1").choices).toEqual([
      { label: "You could take the ferry (turn to 2)", to: "2" },
      { label: "or wade across the ford (turn to 3).", to: "3" },
    ]);
    expect(section(draft, "2").choices).toEqual([
      { label: "If you have a coin, turn to 3", to: "3" },
      { label: "if not, turn to 1.", to: "1" },
    ]);
    expect(section(draft, "2").passage).toBe("The ferry rocks.");
    expect(section(draft, "2").flags).toEqual([]);
  });

  it("keeps a narrative sentence in the passage when a link shares its line", () => {
    const draft = draftOf("1.", "You thank the miller and step outside. Turn to 2 .", "2.", "Rain.", "Turn to 1.");
    expect(section(draft, "1").passage).toBe("You thank the miller and step outside.");
    expect(section(draft, "1").choices).toEqual([{ label: "Turn to 2.", to: "2" }]);
  });

  it("does not join a short name line to the stat line under it", () => {
    expect(logicalLines(["Old badger", "Fight one round", "If you win, turn to 2 ."])).toEqual(["Old badger", "Fight one round", "If you win, turn to 2."]);
    expect(sentences(["One. 'Two,' she says. Three?", "", "Four."])).toEqual(["One.", "'Two,' she says.", "Three?", "", "Four."]);
  });
});

describe("test and fight wording", () => {
  it("reads 'Test Skill' and 'If you succeed' on one line", () => {
    const draft = draftOf(
      "1.",
      "The hedge maze twists back on itself. Test Tracking .",
      "If you succeed, turn to 2 . If you fail, turn to 3 .",
      "2.",
      "Out.",
      "Turn to 1.",
      "3.",
      "Lost.",
      "Turn to 1.",
    );
    const maze = section(draft, "1");
    expect(maze.sawTest).toBe(true);
    expect(maze.skill).toBe("tracking");
    expect(maze.passTo).toBe("2");
    expect(maze.failTo).toBe("3");
    expect(maze.flags).toEqual([]);
    const built = draftToBook(draft, demoSystem);
    expect(built.ok).toBe(true);
    if (built.ok) expect(built.book.sections[0]?.test?.success?.to).toBe("2");
  });

  it("does not treat an ordinary use of 'test' as a test", () => {
    const draft = draftOf("1.", "You test the rope before trusting it.", "Turn to 2.", "2.", "Fine.", "Turn to 1.");
    expect(section(draft, "1").sawTest).toBe(false);
    expect(section(draft, "1").flags).toEqual([]);
  });

  it("keeps a plain 'at -N' modifier, reads a keyword bonus (P38), and flags any other bonus", () => {
    const draft = draftOf(
      "1.",
      "Test your Talent at -2.",
      "If you succeed, turn to 2. If you fail, turn to 2.",
      "2.",
      "Test Diplomacy with a +1 bonus if you have a seal.",
      "If you succeed, turn to 1. If you fail, turn to 1.",
      "3.",
      "Test Occult (with a +1 bonus if you have the keyword Lamp), and if you succeed, turn to 1. If you fail, turn to 2.",
      "4.",
      "Test Search at +1. If you succeed, turn to 1. If you fail, turn to 2.",
    );
    expect(section(draft, "1").flags).toEqual([]);
    expect(section(draft, "1").testModifier).toBe("−2");
    expect(section(draft, "4").testModifier).toBe("+1");
    expect(section(draft, "2").flags).toEqual([FLAG.testModifier]);
    expect(section(draft, "3").flags).toEqual([]);
    expect(section(draft, "3").keywordBonuses).toEqual([{ label: "Lamp", amount: 1 }]);
    expect(placeFlags(section(draft, "2")).test).toEqual([FLAG.testModifier]);
    const fixed = structuredClone(draft);
    for (const entry of fixed.sections) entry.flags = [];
    const built = draftToBook(fixed, demoSystem);
    if (!built.ok) throw new Error(built.error);
    expect(built.book.sections[0]?.test?.modifier).toBe(-2);
    expect(built.book.sections[3]?.test?.modifier).toBe(1);
    expect(built.book.sections[1]?.test?.modifier).toBeUndefined();
  });

  it("reads two tests started from choices (P38), and flags a fail with nowhere to go", () => {
    const draft = draftOf(
      "1.",
      "To climb, Test Climbing and if you are successful, turn to 2.",
      "To swim, Test Swimming and if you are successful, turn to 3.",
      "2.",
      "Up.",
      "Turn to 1.",
      "3.",
      "Across.",
      "Turn to 1.",
    );
    const both = section(draft, "1");
    expect(both.passTo).toBe("");
    expect(both.choices.map((choice) => [choice.to, choice.test?.skill])).toEqual([
      ["2", "climbing"],
      ["3", "swimming"],
    ]);
    // Both fails stay here and there is no other way on.
    expect(both.flags).toEqual([FLAG.noFail]);
    expect(placeFlags(both)).toMatchObject({ fail: [FLAG.noFail], test: [], pass: [] });
  });

  it("reads an enemy on its stat line, with rounds in words and a penalty", () => {
    const draft = draftOf(
      "1.",
      "Something stirs in the reeds. You must fight:",
      "Marsh troll Fight two rounds at -1",
      "If you survive, turn to 2 .",
      "2.",
      "The reeds fall still.",
      "Turn to 1.",
    );
    const fight = section(draft, "1");
    expect(fight.sawFight).toBe(true);
    expect(fight.fightName).toBe("Marsh troll");
    expect(fight.fightRounds).toBe("2");
    expect(fight.fightPenalty).toBe("−1");
    expect(fight.winTo).toBe("2");
    expect(fight.choices).toEqual([]);
    expect(fight.passage).toBe("Something stirs in the reeds. You must fight:");
    // No defeat destination: losing ends the adventure, so nothing is flagged.
    expect(fight.loseTo).toBe("");
    expect(fight.flags).toEqual([]);
    const built = draftToBook(draft, demoSystem);
    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.book.sections[0]?.combat?.then).toBe("2");
      expect(built.book.sections[0]?.combat).not.toHaveProperty("defeatSection");
    }
  });

  it("keeps flagging a ticked-box link that depends on an earlier link", () => {
    // "If not, but" follows another condition, so jumping on arrival could skip that link.
    const draft = draftOf("1.", "A hut.", "If you hold a lantern, turn to 2.", "If not, but the box above is ticked, turn to 2.", "Turn to 2.", "2.", "End.", "Turn to 1.");
    expect(section(draft, "1").enterChecks).toEqual([]);
    expect(section(draft, "1").flags).toEqual([FLAG.tickCondition]);
    expect(placeFlags(section(draft, "1")).choices[1]).toEqual([FLAG.tickCondition]);
  });
});


describe("fight condition words stay visible", () => {
  it("keeps condition words on the same line as the rounds", () => {
    const draft = draftOf(
      "1.",
      "A heron stabs at you:",
      "Grey heron Fight two rounds with Advantage if you carry a net",
      "If you win, turn to 2 .",
      "2.",
      "Calm water.",
      "Turn to 1.",
    );
    const fight = section(draft, "1");
    expect(fight.fightName).toBe("Grey heron");
    expect(fight.fightRounds).toBe("2");
    expect(fight.winTo).toBe("2");
    expect(fight.passage).toBe("A heron stabs at you: Grey heron Fight two rounds with Advantage if you carry a net");
    // P35: Advantage that holds only "if you carry a net" cannot be stored, so it is flagged, not dropped.
    expect(fight.flags).toEqual([FLAG.edgeUnstored]);
    expect(fight.fightEdge).toBe("");
  });

  it("keeps condition words that wrap onto the next line", () => {
    const draft = draftOf(
      "1.",
      "The kite swoops:",
      "Red kite Fight one round with Disadvantage unless you can",
      "shout a warding word, or if you hold a long pole",
      "If you win, turn to 2 .",
      "2.",
      "The sky clears.",
      "Turn to 1.",
    );
    const fight = section(draft, "1");
    expect(fight.fightName).toBe("Red kite");
    expect(fight.winTo).toBe("2");
    expect(fight.passage).toBe(
      "The kite swoops: Red kite Fight one round with Disadvantage unless you can shout a warding word, or if you hold a long pole",
    );
    expect(fight.flags).toEqual([]);
    // P35: the Disadvantage and its two conditions are stored, as boxes the player ticks.
    expect(fight.fightEdge).toBe("disadvantage");
    expect(fight.fightUnless).toEqual(["I can shout a warding word", "I hold a long pole"]);
    const built = draftToBook(draft, demoSystem);
    expect(built.ok).toBe(true);
    if (built.ok) expect(built.book.sections[0]?.body.join(" ")).toContain("if you hold a long pole");
    if (built.ok) {
      expect(built.book.sections[0]?.combat).toMatchObject({
        edge: "disadvantage",
        unless: [
          { id: "unless-1", label: "I can shout a warding word" },
          { id: "unless-2", label: "I hold a long pole" },
        ],
      });
    }
  });

  it("keeps condition words after a short name line above 'Fight one round'", () => {
    const draft = draftOf(
      "1.",
      "A shape rises from the bog.",
      "Bog wraith",
      "Fight one round with Advantage if you carry a torch",
      "If you win, turn to 2 .",
      "2.",
      "Mist.",
      "Turn to 1.",
    );
    const fight = section(draft, "1");
    expect(fight.fightName).toBe("Bog wraith");
    expect(fight.fightRounds).toBe("1");
    expect(fight.passage).toBe("A shape rises from the bog. Fight one round with Advantage if you carry a torch");
    expect(fight.flags).toEqual([FLAG.edgeUnstored]);
  });

  it("still drops a bare name and rounds line, which the fight already shows", () => {
    const draft = draftOf("1.", "A rat bites.", "Cellar rat Fight one round", "If you win, turn to 2 .", "2.", "Quiet.", "Turn to 1.");
    expect(section(draft, "1").passage).toBe("A rat bites.");
  });
});

describe("specific flag reasons", () => {
  it("names the missing, doubled, or overloaded win link and places it under Win", () => {
    const draft = draftOf(
      "1.",
      "A goat charges.",
      "Hill goat Fight two rounds",
      "2.",
      "A crab snaps.",
      "Shore crab Fight one round",
      "If you win, turn to 1. If you win, turn to 3.",
      "3.",
      "A boar.",
      "Boar Fight one round",
      "If you survive, add one to your score and turn to 1.",
      "If you lose, turn to 2. If you are defeated, turn to 1.",
    );
    expect(section(draft, "1").flags).toEqual([FLAG.noWin]);
    expect(placeFlags(section(draft, "1")).win).toEqual([FLAG.noWin]);
    expect(section(draft, "2").flags).toEqual(expect.arrayContaining([FLAG.secondWin]));
    expect(placeFlags(section(draft, "2")).win).toEqual([FLAG.secondWin]);
    const boar = section(draft, "3");
    expect(boar.flags).toEqual(expect.arrayContaining([FLAG.winExtra, FLAG.secondLose]));
    expect(boar.flags).not.toContain(FLAG.noWin);
    expect(placeFlags(boar)).toMatchObject({ win: [FLAG.winExtra], lose: [FLAG.secondLose], fight: [] });
  });

  it("never flags a fight only because it has no lose link", () => {
    const draft = draftOf("1.", "An eel.", "Pond eel Fight one round", "If you win, turn to 2.", "2.", "Done.", "Turn to 1.");
    expect(section(draft, "1").flags).toEqual([]);
    expect(draft.sections.flatMap((entry) => entry.flags)).not.toContain("No section to turn to if you lose.");
  });
});

describe("a ticked box with a fight", () => {
  const lines = [
    "1.",
    "A ford.",
    "Turn to 2.",
    "2.",
    "If the box above is ticked, turn to 4.",
    "If not, put a tick there now and read on.",
    "A gnat swarm rises:",
    "Gnat swarm Fight one round",
    "If you win, turn to 3.",
    "3.",
    "The swarm is gone.",
    "Turn to 1.",
    "4.",
    "Only the ford remains.",
    "Turn to 1.",
  ];

  it("ticks on the first visit, plays the fight, and takes the jump on a later visit", () => {
    const draft = draftOf(...lines);
    expect(section(draft, "2").flags).toEqual([]);
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    const book = built.book;
    const always = () => 0;

    let session = startSession(book, demoSystem, fixtureCharacter(demoSystem));
    session = choose(session, book, demoSystem, "c1");
    expect(currentSection(book, session).id).toBe("2");
    expect(session.state.ticks["box-2"]).toEqual({ label: "§2 box", count: 1 });
    session = rollCombatRound(session, book, demoSystem, always);
    expect(currentSection(book, session).id).toBe("3");

    session = choose(session, book, demoSystem, "c1");
    session = choose(session, book, demoSystem, "c1");
    // P37, Never skip: the player is held on §2 with Continue → §4 as the only way on.
    expect(currentSection(book, session).id).toBe("2");
    expect(session.state.forced).toEqual({ from: "2", to: "4", because: [{ kind: "ticked", id: "box-2", label: "§2 box", held: true }] });
    expect(() => rollCombatRound(session, book, demoSystem, always)).toThrow(/jump must be taken/);
    session = takeJump(session, book, demoSystem);
    expect(currentSection(book, session).id).toBe("4");
    expect(session.state.ticks["box-2"]?.count).toBe(1);
  });

  it("ticks through the choice that says so when the section does not tick on arrival", () => {
    const draft = draftOf(
      "1.",
      "If the box above is ticked, turn to 3.",
      "A vase sits on a plinth.",
      "If you lift the vase, put a tick in the box above and turn to 2.",
      "If you leave it, turn to 3.",
      "2.",
      "It is heavy.",
      "Turn to 1.",
      "3.",
      "A quiet hall.",
      "Turn to 1.",
    );
    const vase = section(draft, "1");
    expect(vase.enterTick).toBe(false);
    expect(vase.flags).toEqual([]);
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    const book = built.book;
    expect(book.sections[0]?.enter).toEqual({ jumps: [{ when: { op: "ticked", id: "box-1" }, to: "3" }] });
    let session = startSession(book, demoSystem, fixtureCharacter(demoSystem));
    expect(currentSection(book, session).id).toBe("1");
    expect(visibleChoices(currentSection(book, session), session.state).map((choice) => choice.id)).toEqual(["c1", "c2"]);
    session = choose(session, book, demoSystem, "c1");
    expect(session.state.ticks["box-1"]?.count).toBe(1);
    session = choose(session, book, demoSystem, "c1");
    // P37, Skip with note: the jump is taken at once and noted on §3.
    session = withSkips(session, book, demoSystem, "note");
    expect(currentSection(book, session).id).toBe("3");
    expect(session.state.skipped).toEqual([{ from: "1", to: "3", because: [{ kind: "ticked", id: "box-1", label: "§1 box", held: true }] }]);
  });

  it("ends the adventure when a fight with no lose link is lost", () => {
    const draft = draftOf(...lines);
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    const book = built.book;
    let session = startSession(book, demoSystem, fixtureCharacter(demoSystem));
    session = choose(session, book, demoSystem, "c1");
    session.state.stats.vitality = 1;
    session = rollCombatRound(session, book, demoSystem, () => 0.99);
    expect(currentSection(book, session).id).toBe("2");
    expect(session.state.stats.vitality).toBe(0);
    expect(session.state.pending).toBeNull();
    expect(adventureOver(book, session.state)).toBe(true);
    expect(() => rollCombatRound(session, book, demoSystem, () => 0)).toThrow("The adventure is over.");
  });
});

describe("a test told in the section, then one shared destination", () => {
  it("sends both results to the shared link and puts the lost Talent on the fail branch", () => {
    const draft = draftOf(
      "1.",
      "The plank bends under you. Test your Talent.",
      "If you succeed, you hop across lightly. If you fail, you bang your knee; deduct one Talent.",
      "Turn to 2.",
      "2.",
      "The far bank.",
      "Turn to 1.",
    );
    const plank = section(draft, "1");
    expect(plank.flags).toEqual([]);
    expect(plank.choices).toEqual([]);
    expect(plank).toMatchObject({ passTo: "2", failTo: "2", passEffects: [], failEffects: [{ op: "adjustStat", stat: "talent", by: -1 }] });
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    expect(built.book.sections[0]?.test).toMatchObject({
      success: { to: "2" },
      failure: { to: "2", effects: [{ op: "adjustStat", stat: "talent", by: -1 }] },
    });
    expect(built.book.sections[0]?.choices).toBeUndefined();
    const failed = rollTest(startSession(built.book, demoSystem, fixtureCharacter(demoSystem)), built.book, demoSystem, () => 0.99, [6, 6]);
    expect(currentSection(built.book, failed).id).toBe("2");
    expect(failed.state.stats.talent).toBe(8);
  });

  it("reads Wounds on either branch, a plain modifier, and 'If you are still alive'", () => {
    const draft = draftOf(
      "1.",
      "Hail drums on the roof. Test your Talent at -3; if you succeed, you only Take one Wound, but if you fail, you Take two Wounds.",
      "If you are still alive, you shelter in the porch; turn to 2.",
      "2.",
      "Dry at last.",
      "Turn to 1.",
    );
    const hail = section(draft, "1");
    expect(hail.flags).toEqual([]);
    expect(hail).toMatchObject({
      testModifier: "−3",
      passTo: "2",
      failTo: "2",
      passEffects: [{ op: "wound", count: 1 }],
      failEffects: [{ op: "wound", count: 2 }],
    });
    // The words of the shared link stay readable in the passage.
    expect(hail.passage).toContain("you shelter in the porch");
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    expect(built.book.sections[0]?.test?.modifier).toBe(-3);
  });

  it("puts a keyword and a tick from the shared link on both branches", () => {
    const draft = draftOf(
      "1.",
      "The ferryman eyes your purse. Test Diplomacy.",
      "If you succeed, he grins. If you fail, he sulks and you must Take a Wound.",
      "Gain the keyword Oar, put a tick in the box above and turn to 2.",
      "2.",
      "Across the river.",
      "Turn to 1.",
    );
    const ferry = section(draft, "1");
    expect(ferry.flags).toEqual([]);
    const shared = [
      { op: "gainKeyword", id: "oar", label: "Oar" },
      { op: "tick", id: "box-1", label: "§1 box" },
    ];
    expect(ferry.passEffects).toEqual(shared);
    expect(ferry.failEffects).toEqual([{ op: "wound", count: 1 }, ...shared]);
    expect(draftToBook(draft, demoSystem).ok).toBe(true);
  });

  it("leaves the cases it cannot wire flagged", () => {
    const draft = draftOf(
      // A test beside several ordinary choices now wires (P32), with the Wound on the fail branch.
      "1.",
      "Test your Talent. If you fail, you Take a Wound.",
      "If you want to go north, turn to 2.",
      "If you want to go south, turn to 3.",
      // Two alternative tests.
      "2.",
      "You can either Test Climbing to scale it, or Test Swimming to go round.",
      "If you fail both, lose one Talent.",
      "Turn to 1.",
      // A test that leads into a fight now wires (P35): see the P35 cases below.
      "3.",
      "Test Stealth. If you fail, you fight with Disadvantage.",
      "Marsh troll Fight two rounds",
      "If you win, turn to 1.",
      // A keyword bonus now wires (P38).
      "4.",
      "Test Occult with a +1 bonus if you have the keyword Lamp.",
      "If you succeed, you feel calm. If you fail, lose one Talent.",
      "Turn to 1.",
      // A result the draft cannot store.
      "5.",
      "Test Diplomacy. If you succeed, she pays you two gold pieces.",
      "Turn to 1.",
    );
    expect(section(draft, "1").flags).toEqual([]);
    expect(section(draft, "1").failEffects).toEqual([{ op: "wound", count: 1 }]);
    expect(section(draft, "2").flags).toEqual(expect.arrayContaining([FLAG.mixedExits]));
    expect(section(draft, "2").passTo).toBe("");
    expect(section(draft, "3").flags).toEqual([]);
    expect(section(draft, "3").failEdge).toBe("disadvantage");
    expect(section(draft, "2").flags).toContain(FLAG.testTwice);
    expect(section(draft, "4").flags).toEqual([]);
    expect(section(draft, "4").keywordBonuses).toEqual([{ label: "Lamp", amount: 1 }]);
    // The gold cannot be stored, so the success result stays flagged. The rest is a test with a choice.
    expect(section(draft, "5").flags).toEqual([FLAG.passExtra]);
    expect(section(draft, "5").passTo).toBe("");
  });
});

describe("a test with plain choices beside it (P32)", () => {
  it("stores a success jump, a fail-only choice, and always-open choices", () => {
    const draft = draftOf(
      "1.",
      "Reeds hide a small boat. Test Naturalist and if you succeed, turn to 2.",
      "If you fail and want to push off anyway, turn to 3.",
      "If you want to wade along the bank, turn to 4.",
      "If you have the keyword Oar, turn to 5.",
      "Otherwise, you walk back to the road; turn to 6.",
      "2.", "A.", "Turn to 1.",
      "3.", "B.", "Turn to 1.",
      "4.", "C.", "Turn to 1.",
      "5.", "D.", "Turn to 1.",
      "6.", "E.", "Turn to 1.",
    );
    const reeds = section(draft, "1");
    expect(reeds.flags).toEqual([]);
    expect(reeds).toMatchObject({ passTo: "2", failTo: "", skill: "naturalist" });
    expect(reeds.choices.map((choice) => [choice.to, Boolean(choice.failOnly)])).toEqual([
      ["3", true],
      ["4", false],
      ["5", false],
      ["6", false],
    ]);
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    const first = built.book.sections[0];
    expect(first?.test).toMatchObject({ skill: "naturalist", success: { to: "2" } });
    expect(first?.test?.failure).toBeUndefined();
    // P37: the keyword line needs the keyword.
    expect(first?.choices?.map((choice) => choice.when ?? null)).toEqual([{ op: "testFailed" }, null, { op: "keyword", id: "oar", label: "Oar" }, null]);
  });

  it("makes every option of 'If you fail, you can either … or …' fail-only", () => {
    const draft = draftOf(
      "1.",
      "A plum tree leans over the wall. Test Naturalist, and if you succeed turn to 2.",
      "If you fail, you can either pick a plum (turn to 3)",
      "or climb the wall (turn to 4).",
      "2.", "A.", "Turn to 1.",
      "3.", "B.", "Turn to 1.",
      "4.", "C.", "Turn to 1.",
    );
    const plum = section(draft, "1");
    expect(plum.flags).toEqual([]);
    expect(plum.choices.map((choice) => [choice.to, choice.failOnly])).toEqual([
      ["3", true],
      ["4", true],
    ]);
    expect(draftToBook(draft, demoSystem).ok).toBe(true);
  });

  it("keeps a search that may be skipped, with no fail wording, beside the other way on", () => {
    const draft = draftOf(
      "1.",
      "Dust covers the shelves. If you want to search the shelves, Test Search and if you are successful, turn to 2.",
      "Otherwise, you leave by the far door; turn to 3.",
      "2.", "A.", "Turn to 1.",
      "3.", "B.", "Turn to 1.",
    );
    const shelves = section(draft, "1");
    expect(shelves.flags).toEqual([]);
    expect(shelves.flags).not.toContain(FLAG.noFail);
    expect(shelves.choices.map((choice) => choice.failOnly ?? false)).toEqual([false]);
  });

  it("stores a complete test beside a leave-instead choice", () => {
    const draft = draftOf(
      "1.",
      "A chest sits under the window. If you want to open it, Test Larceny; if you succeed, turn to 2, but if you fail, turn to 3.",
      "If you would rather leave it alone, turn to 4.",
      "2.", "A.", "Turn to 1.",
      "3.", "B.", "Turn to 1.",
      "4.", "C.", "Turn to 1.",
    );
    const chest = section(draft, "1");
    expect(chest.flags).toEqual([]);
    expect(chest).toMatchObject({ passTo: "2", failTo: "3" });
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    expect(built.book.sections[0]?.test).toMatchObject({ success: { to: "2" }, failure: { to: "3" } });
    expect(built.book.sections[0]?.choices?.map((choice) => choice.to)).toEqual(["4"]);
  });

  it("stores both results in the section, with their steps, then the choices", () => {
    const draft = draftOf(
      "1.",
      "Thorns fill the gap in the hedge. Test your Talent at -1.",
      "If you succeed, you slip through untouched, but if you fail you Take a Wound and deduct one Talent.",
      "If you are still alive, you look around the garden.",
      "If you want to go to the pond, turn to 2.",
      "If you would rather go to the shed, turn to 3.",
      "2.", "A.", "Turn to 1.",
      "3.", "B.", "Turn to 1.",
    );
    const thorns = section(draft, "1");
    expect(thorns.flags).toEqual([]);
    expect(thorns).toMatchObject({
      passTo: "",
      failTo: "",
      testModifier: "−1",
      passEffects: [],
      failEffects: [
        { op: "wound", count: 1 },
        { op: "adjustStat", stat: "talent", by: -1 },
      ],
    });
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    const test = built.book.sections[0]?.test;
    expect(test?.success).toBeUndefined();
    expect(test?.failure).toEqual({ effects: thorns.failEffects });
    expect(built.book.sections[0]?.choices).toHaveLength(2);
  });

  it("keeps a result step the draft cannot store flagged, without calling it mixed", () => {
    const draft = draftOf(
      "1.",
      "A cold draught. Test Occult; if you succeed, you keep warm, but if you fail, the draught chills you to the bone.",
      "If you want to go on, turn to 2.",
      "If you want to go back, turn to 3.",
      "2.", "A.", "Turn to 1.",
      "3.", "B.", "Turn to 1.",
    );
    // "Chills you to the bone" is flavour; a step the draft cannot store is flagged.
    expect(section(draft, "1").flags).toEqual([]);
    const loss = draftOf(
      "1.",
      "A cold draught. Test Occult; if you succeed, you keep warm, but if you fail, the cold steals one Talent from you.",
      "If you want to go on, turn to 2.",
      "If you want to go back, turn to 3.",
      "2.", "A.", "Turn to 1.",
      "3.", "B.", "Turn to 1.",
    );
    expect(section(loss, "1").flags).toEqual([FLAG.failExtra]);
  });

  it("reads a keyword bonus on a test with choices beside it (P38)", () => {
    const draft = draftOf(
      "1.",
      "Runes cover the arch. To read them, Test Linguistics (with a +1 bonus if you have the keyword Chalk), and if you succeed, turn to 2.",
      "If you want to walk through the arch, turn to 3.",
      "2.", "A.", "Turn to 1.",
      "3.", "B.", "Turn to 1.",
    );
    expect(section(draft, "1").flags).toEqual([]);
    expect(section(draft, "1").keywordBonuses).toEqual([{ label: "Chalk", amount: 1 }]);
  });

  it("leaves a die-roll table, an either/or test, and a test into a fight flagged as before", () => {
    const draft = draftOf(
      "1.",
      "Mud grips your boots. Test your Talent. If you succeed, you pull free, but if you fail you lose one Talent.",
      "Roll one die to see what you meet next.",
      "If you roll 1-3, turn to 2.",
      "If you roll 4-6, turn to 3.",
      "2.",
      "To cross, you will either need to Test Climbing successfully, or use a rope.",
      "If you can do either, turn to 3.",
      "If you cannot, turn to 1.",
      "3.",
      "Test Stealth. If you fail, you must fight.",
      "Bog toad Fight one round",
      "If you win, turn to 1.",
      "If you would rather run, turn to 2.",
    );
    expect(section(draft, "1").flags).toEqual(expect.arrayContaining([FLAG.mixedExits, FLAG.noPass, FLAG.noFail]));
    expect(section(draft, "2").flags).toContain(FLAG.mixedExits);
    expect(section(draft, "3").flags).toContain(FLAG.mixedExits);
  });

  it("does not let a fail-only option stand in for a fail link beside a fight", () => {
    const draft = draftOf(
      "1.",
      "Test Stealth and if you succeed, turn to 2.",
      "If you fail and want to fight the guard, turn to 3.",
      "Guard Fight one round",
      "If you win, turn to 2.",
      "2.", "A.", "Turn to 1.",
      "3.", "B.", "Turn to 1.",
    );
    const guard = section(draft, "1");
    expect(guard.flags).toEqual(expect.arrayContaining([FLAG.failExtra, FLAG.mixedExits]));
    expect(guard.choices.every((choice) => !choice.failOnly)).toBe(true);
  });
});

describe("near-miss destination wording", () => {
  it("accepts flavour before 'turn to N' and close win wording", () => {
    const draft = draftOf(
      "1.",
      "It snarls.",
      "Bog hound Fight one round",
      "If you win, you shake the mud from your boots; turn to 2.",
      "2.",
      "It hisses.",
      "Reed cat Fight one round",
      "If you overcome the cat, turn to 3.",
      "3.",
      "It roars.",
      "Hill giant Fight three rounds at -4",
      "If by some chance you win, turn to 4.",
      "4.",
      "It dives.",
      "Storm crow Fight two rounds",
      "If you survive this onslaught, turn to 5.",
      "5.",
      "It wakes.",
      "Cave bear Fight one round",
      "If you defeat the bear, you must still find the way out; turn to 6.",
      "6.",
      "It rises.",
      "Ash wraith Fight one round",
      "If you survive, the wraith fades into the walls. The air warms again.",
      "Turn to 1.",
    );
    expect(draft.sections.map((entry) => [entry.winTo, entry.flags])).toEqual([
      ["2", []],
      ["3", []],
      ["4", []],
      ["5", []],
      ["6", []],
      ["1", []],
    ]);
    expect(section(draft, "6").passage).toContain("The air warms again.");
  });

  it("accepts flavour on a test result", () => {
    const draft = draftOf(
      "1.",
      "Test Climbing.",
      "If you succeed, you reach the ledge and rest; turn to 2.",
      "If you fail, you slide back into the reeds; turn to 3.",
      "2.",
      "Up.",
      "Turn to 1.",
      "3.",
      "Down.",
      "Turn to 1.",
    );
    expect(section(draft, "1")).toMatchObject({ passTo: "2", failTo: "3", flags: [] });
  });

  it("still flags a real extra step on a fight or an extra option on a test", () => {
    const draft = draftOf(
      "1.",
      "Bog hound Fight one round",
      "If you win, put a tick in the box above and turn to 2.",
      "2.",
      "Reed cat Fight one round",
      "If you win, you can either take the bridge (turn to 1)",
      "or wade the ford (turn to 3).",
      "3.",
      "Rope ghost Fight one round",
      "If you win and are heading north, turn to 1.",
      "4.",
      "Test Naturalist and if you succeed, turn to 1.",
      "If you fail and want to taste the berries anyway, turn to 2.",
    );
    // P37: a ticked box on a win is a step the draft stores now. (The stat line is its only text.)
    expect(section(draft, "1").flags).toEqual(["This section has no passage."]);
    expect(section(draft, "1").winEffects).toEqual([{ op: "tick", id: "box-1", label: "§1 box" }]);
    // P39: a win that offers choices ("you can either … or …", "if you are heading north") opens them.
    for (const number of ["2", "3"]) expect(section(draft, number).flags).toEqual(["This section has no passage."]);
    // P32: a fail option on a test is a fail-only choice, not an extra step.
    expect(section(draft, "4").flags).toEqual([]);
    expect(section(draft, "4").choices).toEqual([{ label: "If you fail and want to taste the berries anyway, turn to 2.", to: "2", failOnly: true }]);
  });

  it("stores a tick on the success branch and keeps the ticked-box jump", () => {
    const draft = draftOf(
      "1.",
      "If the box above is ticked, turn to 3. If not, read on.",
      "A loose tile glints; this could be a trap, so Test Larceny.",
      "If you succeed, put a tick in the box above and turn to 2. If you fail, turn to 3.",
      "2.",
      "Safe.",
      "Turn to 1.",
      "3.",
      "Ouch.",
      "Turn to 1.",
    );
    const tile = section(draft, "1");
    expect(tile.flags).toEqual([]);
    expect(tile).toMatchObject({ enterChecks: [{ when: "box", keyword: "", to: "3" }], passTo: "2", failTo: "3", passEffects: [{ op: "tick", id: "box-1", label: "§1 box" }], failEffects: [] });
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    expect(built.book.sections[0]).toMatchObject({
      enter: { jumps: [{ when: { op: "ticked", id: "box-1" }, to: "3" }] },
      test: { skill: "larceny", success: { to: "2", effects: [{ op: "tick", id: "box-1", label: "§1 box" }] }, failure: { to: "3" } },
    });
  });

  it("does not read quoted speech or 'test your skills' as a test", () => {
    const draft = draftOf(
      "1.",
      "The ogre laughs. 'Let's test your skills then!' it roars, and charges:",
      "Ogre Fight two rounds",
      "If you survive this onslaught, turn to 2.",
      "2.",
      "'Test your Talent, they always say,' mutters the guard.",
      "Turn to 1.",
    );
    expect(section(draft, "1")).toMatchObject({ sawTest: false, winTo: "2", flags: [] });
    expect(section(draft, "2")).toMatchObject({ sawTest: false, flags: [] });
  });
});

describe("P35: a test before a fight, and Advantage / Disadvantage", () => {
  /** Two plain sections to turn to. */
  const tail = ["8.", "The path goes on.", "Turn to 9.", "9.", "You rest.", "Turn to 8."];

  function built(draft: ReturnType<typeof draftOf>, number: string) {
    const book = draftToBook(draft, demoSystem);
    if (!book.ok) throw new Error(book.error);
    const found = book.book.sections.find((entry) => entry.id === number);
    if (!found) throw new Error(`missing §${number}`);
    return found;
  }

  it("wires a pass that grants Advantage, with the fail left unstated (fight still happens)", () => {
    const draft = draftOf(
      "1.",
      "The poacher has his back to you. Test Stealth. If you succeed, you have Advantage in the",
      "fight that follows:",
      " Marsh poacher Fight one round",
      "If you win, turn to 8.",
      ...tail,
    );
    const fight = section(draft, "1");
    expect(fight.flags).toEqual([]);
    expect(fight.passEdge).toBe("advantage");
    expect(fight.failEdge).toBe("");
    expect(fight.passTo).toBe("");
    expect(fight.testOptional).toBe(false);
    const stored = built(draft, "1");
    expect(stored.test).toMatchObject({ skill: "stealth", success: { edge: "advantage" } });
    expect(stored.test?.failure).toBeUndefined();
    expect(stored.combat).toMatchObject({ label: "Marsh poacher", rounds: 1, then: "8", afterTest: true });
  });

  it("stores an optional test (\"you can try\") as skippable", () => {
    const draft = draftOf(
      "1.",
      "You can try to creep along the dyke, in which case Test Stealth; if you succeed, you have Advantage in the following battle:",
      " Dyke otter Fight two rounds",
      "If you win, turn to 8.",
      ...tail,
    );
    const fight = section(draft, "1");
    expect(fight.flags).toEqual([]);
    expect(fight.testOptional).toBe(true);
    expect(built(draft, "1").test).toMatchObject({ optional: true, success: { edge: "advantage" } });
  });

  it("wires fight as normal on a pass and Disadvantage on a fail", () => {
    const draft = draftOf(
      "1.",
      "The current is strong. First Test Swimming. If you succeed, you fight as normal; if you fail, you fight with Disadvantage.",
      " River pike Fight two rounds",
      "If you win, turn to 8.",
      ...tail,
    );
    const fight = section(draft, "1");
    expect(fight.flags).toEqual([]);
    expect(fight.passEdge).toBe("");
    expect(fight.failEdge).toBe("disadvantage");
    const stored = built(draft, "1");
    expect(stored.test?.success).toBeUndefined();
    expect(stored.test?.failure).toEqual({ edge: "disadvantage" });
    expect(stored.combat?.defeatSection).toBeUndefined();
  });

  it("wires a fail that takes a Wound before the fight, including 'successfully or Take a Wound'", () => {
    const draft = draftOf(
      "1.",
      "A stone flies at you. Test your Talent; if you are successful, you duck it, but if you fail, you Take a Wound.",
      "If you are still alive, face the slinger:",
      " Reed slinger Fight one round at -2",
      "If you survive, turn to 8.",
      "2.",
      "The hedge is all thorns and you will have to Test your Talent successfully or Take a Wound from the spines.",
      " Hedge cat Fight one round at -1",
      "If you win, turn to 8.",
      ...tail,
    );
    for (const number of ["1", "2"]) {
      expect(section(draft, number).flags).toEqual([]);
      expect(section(draft, number).failEffects).toEqual([{ op: "wound", count: 1 }]);
      expect(section(draft, number).passEffects).toEqual([]);
    }
    expect(built(draft, "1").test?.failure).toEqual({ effects: [{ op: "wound", count: 1 }] });
    expect(built(draft, "1").combat?.modifier).toBe(-2);
  });

  it("wires a pass that turns away (the fight never opens) and a fail that starts the fight", () => {
    const draft = draftOf(
      "1.",
      "You try to talk your way past the bridge wardens.",
      "Test Diplomacy.",
      "If you succeed, they step aside; turn to 8.",
      "If you fail, they draw their clubs and you must fight them:",
      " Bridge wardens Fight one round at -2",
      "If you win, you reach the far bank; turn to 8.",
      ...tail,
    );
    const fight = section(draft, "1");
    expect(fight.flags).toEqual([]);
    expect(fight.passTo).toBe("8");
    expect(fight.failTo).toBe("");
    expect(fight.winTo).toBe("8");
    const stored = built(draft, "1");
    expect(stored.test?.success).toEqual({ to: "8" });
    expect(stored.combat?.afterTest).toBe(true);
  });

  it("applies a closing 'If you are still alive' line after a pass and after the fight, without inventing an enemy", () => {
    const draft = draftOf(
      "1.",
      "The bank gives way under the boar's charge.",
      "Test your Talent. If you succeed, you leap clear of the tusks.",
      "If you fail, you must hold it off with your bare hands;",
      "Fight one round at -3.",
      "If you are still alive, turn to 8.",
      ...tail,
    );
    const fight = section(draft, "1");
    expect(fight.passTo).toBe("8");
    expect(fight.winTo).toBe("8");
    expect(fight.choices).toEqual([]);
    expect(fight.fightName).toBe("");
    // No name is better than a guess, so the section stays flagged for its enemy only.
    expect(fight.flags).toEqual([FLAG.fightName]);
    const fixed = structuredClone(draft);
    const target = fixed.sections.find((entry) => entry.number === "1");
    if (!target) throw new Error("missing §1");
    target.fightName = "Wild boar";
    target.flags = [];
    const stored = built(fixed, "1");
    expect(stored.test?.success).toEqual({ to: "8" });
    expect(stored.combat).toMatchObject({ label: "Wild boar", then: "8", modifier: -3, afterTest: true });
  });

  it("stores direct Disadvantage on the fight line, and Disadvantage with boxes the player ticks", () => {
    const draft = draftOf(
      "1.",
      "Hornets pour out of the stump:",
      " Hornet swarm Fight one round with Disadvantage unless you can",
      " call down rain, or if you have a smoke pot you can light",
      "If you win, turn to 8.",
      "2.",
      "The ogre swings a beam.",
      " Mill ogre Fight two rounds at -1",
      "Unless you have a long weapon, you fight with Disadvantage.",
      "If you win, turn to 8.",
      "3.",
      "Test your Talent; if you succeed, you sidestep, but if you fail, you Take a Wound.",
      " Tomb guard Fight two rounds at -3 with Disadvantage",
      "If you win, turn to 8.",
      ...tail,
    );
    expect(section(draft, "1").flags).toEqual([]);
    expect(section(draft, "1").fightEdge).toBe("disadvantage");
    expect(section(draft, "1").fightUnless).toEqual(["I can call down rain", "I have a smoke pot I can light"]);
    expect(section(draft, "2").flags).toEqual([]);
    expect(section(draft, "2").fightUnless).toEqual(["I have a long weapon"]);
    expect(section(draft, "3").flags).toEqual([]);
    expect(section(draft, "3").fightEdge).toBe("disadvantage");
    expect(section(draft, "3").fightUnless).toEqual([]);
    expect(built(draft, "3").combat).toMatchObject({ edge: "disadvantage", modifier: -3, afterTest: true });
    expect(built(draft, "3").combat?.unless).toBeUndefined();
  });

  it("P41: wires a bargain before a fight: a pass pays the lower price, a fail or a skip the full price", () => {
    const draft = draftOf(
      "1.",
      "Before paying, you can try to haggle; Test Diplomacy and if you succeed she takes three gold pieces instead of five.",
      "Once you have paid, her goose attacks you:",
      " Angry goose Fight one round",
      "If you survive, turn to 8.",
      ...tail,
    );
    const fight = section(draft, "1");
    expect(fight.flags).toEqual([]);
    expect(fight.testOptional).toBe(true);
    expect(fight.passEffects).toEqual([{ op: "adjustGold", by: -3 }]);
    expect(fight.failEffects).toEqual([{ op: "adjustGold", by: -5 }]);
  });

  it("keeps an assault-value edge and a conditional test flagged; P43 wires the edge-unless-test shape", () => {
    const draft = draftOf(
      "1.",
      "The idol glows.",
      " Idol guard Fight two rounds",
      "While you are fighting, the idol hums and you fight with Disadvantage unless you can cast a ward or successfully Test Occult.",
      "If you defeat the guard, turn to 8.",
      "2.",
      "The gate holds.",
      " Gate watchman Fight one round If your siege score is above zero, you fight with Advantage.",
      "If you win, turn to 8.",
      "3.",
      "If you have a sling and want to use it, Test your Talent; if you are successful the lookout falls.",
      "If you have no sling, or you miss, you must rush the lookout:",
      " Lookout Fight one round at -2",
      "If you get past the lookout, turn to 8.",
      ...tail,
    );
    // P43: "you fight with Disadvantage unless you can cast a ward or successfully Test Occult" is a test
    // before the fight whose fail sets Disadvantage, with a spell box that counts as a pass.
    expect(section(draft, "1").flags).toEqual([]);
    expect(section(draft, "1").failEdge).toBe("disadvantage");
    expect(section(draft, "1").more?.castInstead).toEqual({ spell: "ward", label: "I can cast ward." });
    expect(section(draft, "2").flags).toContain(FLAG.edgeUnstored);
    expect(section(draft, "2").fightEdge).toBe("");
    expect(section(draft, "3").flags.length).toBeGreaterThan(0);
    expect(section(draft, "3").passEdge).toBe("");
  });

  it("reads a lost Talent and Vitality on a result before a fight", () => {
    const draft = draftOf(
      "1.",
      "The slope is loose shale.",
      "Test your Talent. If you succeed, you slide a little; deduct one Talent. If you fail, you tumble down; lose one Talent and one Vitality.",
      "At the bottom a wildcat waits:",
      " Shale wildcat Fight three rounds at -2",
      "If you win, turn to 8.",
      ...tail,
    );
    const fight = section(draft, "1");
    expect(fight.flags).toEqual([]);
    expect(fight.passEffects).toEqual([{ op: "adjustStat", stat: "talent", by: -1 }]);
    expect(fight.failEffects).toEqual([
      { op: "adjustStat", stat: "talent", by: -1 },
      { op: "adjustStat", stat: "vitality", by: -1 },
    ]);
  });

  it("still flags a test into a fight that also offers ordinary choices", () => {
    const draft = draftOf(
      "1.",
      "Test Stealth. If you fail, you fight with Disadvantage.",
      " Bog toad Fight one round",
      "If you win, turn to 8.",
      "If you would rather run, turn to 9.",
      ...tail,
    );
    expect(section(draft, "1").flags).toContain(FLAG.mixedExits);
  });
});

describe("P37: win steps, keyword checks, and keyword skips (original sample text)", () => {
  it("stores a tick on a fight win, ticks it in the winning turn, and keeps the box jump", () => {
    const draft = draftOf(
      "1.",
      "If the box above is ticked, turn to 3. If not, read on.",
      "A heron the height of a door stabs at you from the reeds:",
      "Grey heron Fight two rounds",
      "If you win, put a tick in the box above and turn to 2.",
      "2.",
      "The heron flaps away.",
      "Turn to 1.",
      "3.",
      "Only feathers are left.",
      "Turn to 1.",
    );
    const heron = section(draft, "1");
    expect(heron.flags).toEqual([]);
    expect(heron).toMatchObject({ winTo: "2", enterChecks: [{ when: "box", keyword: "", to: "3" }], enterTick: false, choices: [] });
    expect(heron.winEffects).toEqual([{ op: "tick", id: "box-1", label: "§1 box" }]);
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    const book = built.book;
    expect(book.sections[0]?.combat?.win).toEqual({ effects: [{ op: "tick", id: "box-1", label: "§1 box" }] });
    let session = startSession(book, demoSystem, fixtureCharacter(demoSystem));
    session = rollCombatRound(rollCombatRound(session, book, demoSystem, () => 0), book, demoSystem, () => 0);
    expect(session.state.sectionId).toBe("2");
    expect(session.state.ticks["box-1"]?.count).toBe(1);
    session = choose(session, book, demoSystem, "c1");
    expect(session.state.forced).toMatchObject({ from: "1", to: "3" });
  });

  it("keeps a lost fight's steps flagged: only a win can hold them", () => {
    const draft = draftOf(
      "1.",
      "Reed cat Fight one round",
      "If you win, turn to 2.",
      "If you lose, put a tick in the box above and turn to 2.",
      "2.",
      "Quiet.",
      "Turn to 1.",
    );
    expect(section(draft, "1").flags).toContain(FLAG.loseExtra);
  });

  it("gates a choice on a keyword, and hides the one for players without it once they have it", () => {
    const draft = draftOf(
      "1.",
      "A ferry bell hangs on a post.",
      "If you have the keyword Lantern, turn to 2.",
      "If you do not have this keyword, turn to 3.",
      "If you would rather walk the bank, turn to 3.",
      "2.",
      "The ferryman knows the lantern sign.",
      "Turn to 1.",
      "3.",
      "Mud to the shins.",
      "Turn to 1.",
    );
    const bell = section(draft, "1");
    expect(bell.flags).toEqual([]);
    expect(bell.choices.map((choice) => choice.keyword ?? null)).toEqual([
      { label: "Lantern", has: true },
      { label: "Lantern", has: false },
      null,
    ]);
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    const book = built.book;
    const lantern = { op: "keyword", id: "lantern", label: "Lantern" };
    expect(book.sections[0]?.choices?.map((choice) => choice.when ?? null)).toEqual([lantern, { op: "not", condition: lantern }, null]);
    const session = startSession(book, demoSystem, fixtureCharacter(demoSystem));
    expect(visibleChoices(currentSection(book, session), session.state).map((choice) => choice.id)).toEqual(["c2", "c3"]);
    session.state.keywords.push({ id: "lantern", label: "Lantern" });
    expect(visibleChoices(currentSection(book, session), session.state).map((choice) => choice.id)).toEqual(["c1", "c3"]);
  });

  it("leaves 'this keyword' plain when the section names no keyword or more than one", () => {
    const draft = draftOf(
      "1.",
      "If you have the keyword Salt, turn to 2.",
      "If you have the keyword Smoke, turn to 2.",
      "If you do not have this keyword, turn to 2.",
      "2.",
      "End.",
      "Turn to 1.",
    );
    expect(section(draft, "1").choices.map((choice) => choice.keyword ?? null)).toEqual([
      { label: "Salt", has: true },
      { label: "Smoke", has: true },
      null,
    ]);
  });

  it("wires a keyword skip before a fight as an enter jump, so the section is a fight and not mixed exits", () => {
    const draft = draftOf(
      "1.",
      "If you have the keyword Tide, turn to 3.",
      "If not, read on.",
      "A mud crab the size of a cart wheel scuttles out:",
      "Mud crab Fight one round",
      "If you win, turn to 2.",
      "2.",
      "Crab shell everywhere.",
      "Turn to 1.",
      "3.",
      "The tide has carried the crab off.",
      "Turn to 1.",
    );
    const crab = section(draft, "1");
    expect(crab.flags).toEqual([]);
    expect(crab).toMatchObject({ enterChecks: [{ when: "keyword", keyword: "Tide", to: "3" }], choices: [], winTo: "2" });
    expect(crab.passage).toContain("If you have the keyword Tide, turn to 3.");
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    const book = built.book;
    expect(book.sections[0]?.enter).toEqual({ jumps: [{ when: { op: "keyword", id: "tide", label: "Tide" }, to: "3" }] });
    const start = startSession(book, demoSystem, fixtureCharacter(demoSystem));
    expect(start.state.forced).toBeNull();
    start.state.keywords.push({ id: "tide", label: "Tide" });
    const again = withSkips({ ...start, state: { ...start.state, sectionId: "2" } }, book, demoSystem, "note");
    const back = withSkips(choose(again, book, demoSystem, "c1"), book, demoSystem, "note");
    expect(back.state.sectionId).toBe("3");
    expect(back.state.skipped).toEqual([{ from: "1", to: "3", because: [{ kind: "keyword", id: "tide", label: "Tide", held: true }] }]);
  });

  it("wires a keyword skip before a test the same way, with 'Otherwise, read on'", () => {
    const draft = draftOf(
      "1.",
      "If you have the keyword Rope, turn to 2 now.",
      "Otherwise, read on.",
      "The bank is steep. Test Climbing. If you succeed, turn to 2. If you fail, turn to 3.",
      "2.",
      "At the top.",
      "Turn to 1.",
      "3.",
      "At the bottom.",
      "Turn to 1.",
    );
    expect(section(draft, "1")).toMatchObject({ flags: [], enterChecks: [{ when: "keyword", keyword: "Rope", to: "2" }], passTo: "2", failTo: "3", choices: [] });
  });

  it("does not wire a keyword line that is not first, or not followed by 'read on', as a skip", () => {
    const draft = draftOf(
      "1.",
      "A stile crosses the wall.",
      "If you have the keyword Rope, turn to 2.",
      "If you would rather go round, turn to 2.",
      "2.",
      "Beyond the wall.",
      "Turn to 1.",
    );
    expect(section(draft, "1")).toMatchObject({ enterChecks: [], flags: [] });
    expect(section(draft, "1").choices[0]?.keyword).toEqual({ label: "Rope", has: true });
  });

  it("P40: wires a keyword check then a box check as two ordered enter checks, with a tick on arrival", () => {
    const draft = draftOf(
      "1.",
      "If you have the keyword Moth, turn to 2.",
      "If not, but the box above is ticked, turn to 3.",
      "Otherwise, put a tick there now and read on.",
      "A lamp-maker waves you in. Gain the keyword Moth.",
      "If you want to buy a lamp, turn to 2.",
      "2.",
      "Lamplight.",
      "Turn to 1.",
      "3.",
      "Dark.",
      "Turn to 1.",
    );
    const lamp = section(draft, "1");
    expect(lamp).toMatchObject({
      flags: [],
      enterChecks: [
        { when: "keyword", keyword: "Moth", to: "2" },
        { when: "box", keyword: "", to: "3" },
      ],
      enterTick: true,
      enterOrderUnsure: false,
    });
    expect(lamp.choices.map((choice) => choice.to)).toEqual(["2"]);
    // The routing sentences stay in the passage.
    expect(lamp.passage).toContain("If you have the keyword Moth, turn to 2.");
    expect(lamp.passage).toContain("If not, but the box above is ticked, turn to 3.");
  });

  it("keeps a keyword line as a choice beside a box jump, since a section holds one enter jump", () => {
    const draft = draftOf(
      "1.",
      "If you have the keyword Moth, turn to 2.",
      "If not, read on.",
      "If the box above is ticked, turn to 3.",
      "A lamp-maker waves you in.",
      "If you want to buy a lamp, put a tick in the box above and turn to 2.",
      "2.",
      "Lamplight.",
      "Turn to 1.",
      "3.",
      "Dark.",
      "Turn to 1.",
    );
    const lamp = section(draft, "1");
    expect(lamp).toMatchObject({ enterChecks: [{ when: "box", keyword: "", to: "3" }] });
    expect(lamp.choices[0]).toMatchObject({ to: "2", keyword: { label: "Moth", has: true } });
  });
});

describe("P38: tests started from choices, either-skill tests, keyword bonuses", () => {
  function bookFrom(draft: ReturnType<typeof draftOf>) {
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    return built.book;
  }
  const ends = (...numbers: string[]) => numbers.flatMap((number) => [`${number}.`, "The reeds close behind you.", "Turn to 1."]);

  it("reads each option's own test, pairs a fail link with its own test only, and keeps plain choices", () => {
    const draft = draftOf(
      "1.",
      "A gate of black timber blocks the causeway.",
      "If you want to search the gatehouse, Test Search and if you succeed, turn to 2.",
      "If you want to wade the sluice, Test Swimming; if you are successful, turn to 3, but if you fail, turn to 4.",
      "If you would rather go back, turn to 5.",
      ...ends("2", "3", "4", "5"),
    );
    const gate = section(draft, "1");
    expect(gate.flags).toEqual([]);
    expect(gate).toMatchObject({ testLabel: "", passTo: "", failTo: "" });
    expect(gate.choices.map((choice) => [choice.label, choice.to, choice.test?.failTo ?? null])).toEqual([
      ["If you want to search the gatehouse", "2", ""],
      ["If you want to wade the sluice", "3", "4"],
      ["If you would rather go back, turn to 5.", "5", null],
    ]);
    const book = bookFrom(draft);
    const built = book.sections.find((entry) => entry.id === "1");
    expect(built?.test).toBeUndefined();
    expect(built?.choices?.[0]).toMatchObject({ id: "c1", test: { label: "Test Search", skill: "search", success: { to: "2" } } });
    expect(built?.choices?.[0]?.test?.failure).toBeUndefined();
    expect(built?.choices?.[1]).toMatchObject({ test: { skill: "swimming", success: { to: "3" }, failure: { to: "4" } } });
    expect(built?.choices?.[2]).toMatchObject({ to: "5" });
  });

  it("reads 'Test A or Test B (your choice)' as one test with two skills, in the book's order", () => {
    const draft = draftOf(
      "1.",
      "A chest sits on a hummock.",
      "If you want to open it, Test Larceny or Test Search (your choice) and if you succeed, turn to 2.",
      "If you want to read the marks, Test Linguistics and if you succeed, turn to 3.",
      "If you leave it, turn to 4.",
      ...ends("2", "3", "4"),
    );
    const chest = section(draft, "1");
    expect(chest.flags).toEqual([]);
    expect(chest.choices[0]?.test).toMatchObject({ skill: "larceny", orSkill: "search", label: "Test Larceny or Test Search (your choice)" });
    const built = bookFrom(draft).sections.find((entry) => entry.id === "1");
    expect(built?.choices?.[0]?.test).toMatchObject({ skills: ["larceny", "search"] });
    expect(built?.choices?.[0]?.test?.skill).toBeUndefined();
  });

  it("reads a keyword bonus on a section test instead of flagging a modifier", () => {
    const draft = draftOf(
      "1.",
      "Green marks climb the wall. To read them, Test Linguistics (with a +1 bonus if you have the keyword Reed-mark), and if you succeed, turn to 2.",
      "If you would rather follow the bank, turn to 3.",
      ...ends("2", "3"),
    );
    const wall = section(draft, "1");
    expect(wall.flags).toEqual([]);
    expect(wall).toMatchObject({ skill: "linguistics", keywordBonuses: [{ label: "Reed-mark", amount: 1 }], testModifier: "", passTo: "2" });
    const built = bookFrom(draft).sections.find((entry) => entry.id === "1");
    expect(built?.test?.keywordBonuses).toEqual([{ keyword: "reed-mark", label: "Reed-mark", amount: 1 }]);
  });

  it("reads '+1 for each of the following keywords', with the list on the next line", () => {
    const draft = draftOf(
      "1.",
      "The ferry-folk watch you without a word. Test Diplomacy with a +1 bonus for each of the following keywords:",
      "Reed-mark, Ferry-pass and Salt-friend.",
      "If you succeed, turn to 2.",
      "If you fail, turn to 3.",
      ...ends("2", "3"),
    );
    const folk = section(draft, "1");
    expect(folk.flags).toEqual([]);
    expect(folk.keywordBonuses.map((bonus) => bonus.label)).toEqual(["Reed-mark", "Ferry-pass", "Salt-friend"]);
    expect(folk).toMatchObject({ passTo: "2", failTo: "3" });
  });

  it("still flags any other test modifier", () => {
    const draft = draftOf(
      "1.",
      "Test Climbing with a +1 bonus if you carry a rope, and if you succeed, turn to 2.",
      "If you fail, turn to 3.",
      ...ends("2", "3"),
    );
    expect(section(draft, "1").flags).toContain(FLAG.testModifier);
  });

  it("wires 'if none of these work' as a way out after every test fails", () => {
    const draft = draftOf(
      "1.",
      "The hut is empty.",
      "If you want to follow the footprints, Test Tracking and if you are successful, turn to 2.",
      "If you want to search the locker, Test Search and if you are successful, turn to 2.",
      "If none of these work, turn to 3.",
      ...ends("2", "3"),
    );
    const hut = section(draft, "1");
    expect(hut.flags).toEqual([]);
    expect(hut.choices[2]).toMatchObject({ to: "3", allFailed: true });
    const book = bookFrom(draft);
    expect(book.sections.find((entry) => entry.id === "1")?.choices?.[2]).toMatchObject({ to: "3", when: { op: "allTestsFailed" } });

    // Played through: the way out opens only once both tests have failed.
    let session = startSession(book, demoSystem, fixtureCharacter(demoSystem));
    const hutSection = currentSection(book, session);
    expect(visibleChoices(hutSection, session.state).map((choice) => choice.id)).toEqual(["c1", "c2"]);
    session = rollChoiceTest(session, book, demoSystem, "c1", () => 0.5, [6, 6]);
    session = rollChoiceTest(session, book, demoSystem, "c2", () => 0.5, [6, 6]);
    expect(visibleChoices(hutSection, session.state).map((choice) => choice.id)).toEqual(["c1", "c2", "c3"]);
    expect(choose(session, book, demoSystem, "c3").state.sectionId).toBe("3");
  });

  it("wires 'either Test A …, or Test B …' with a both-fail step as two tests and a way out", () => {
    const draft = draftOf(
      "1.",
      "A fallen willow blocks the path. You can either Test Climbing to go over it, or Test Tracking to find a way round.",
      "If you fail both tests, lose one Talent; the willow lets you by at last.",
      "Turn to 2.",
      ...ends("2"),
    );
    const willow = section(draft, "1");
    expect(willow.flags).toEqual([]);
    expect(willow.choices.map((choice) => [choice.to, choice.test?.skill ?? null, Boolean(choice.allFailed)])).toEqual([
      ["2", "climbing", false],
      ["2", "tracking", false],
      ["2", null, true],
    ]);
    const built = bookFrom(draft).sections.find((entry) => entry.id === "1");
    expect(built?.choices?.[2]).toMatchObject({ when: { op: "allTestsFailed" }, effects: [{ op: "adjustStat", stat: "talent", by: -1 }] });
  });

  it("keeps a spell alternative and a test taken twice flagged", () => {
    const spell = draftOf(
      "1.",
      "The heron's nest sits on a high ledge. Either Test Climbing successfully or cast a flight spell.",
      "If you manage it, turn to 2.",
      "If not, turn to 3.",
      ...ends("2", "3"),
    );
    expect(section(spell, "1").flags.length).toBeGreaterThan(0);
    const twice = draftOf("1.", "Cold water floods the cellar. Test Swimming twice; for each failure, Take a Wound.", "Turn to 2.", ...ends("2"));
    expect(section(twice, "1").flags).toContain(FLAG.testTwice);
  });

  it("leaves a single test with a pass link and plain choices as a section test (P32)", () => {
    const draft = draftOf(
      "1.",
      "If you want to read the glyphs, Test Linguistics and if you succeed, turn to 2.",
      "Otherwise, turn to 3.",
      ...ends("2", "3"),
    );
    const one = section(draft, "1");
    expect(one).toMatchObject({ flags: [], skill: "linguistics", passTo: "2" });
    expect(one.choices.every((choice) => !choice.test)).toBe(true);
  });
});

describe("P39 Manual, fight win to choices, endings", () => {
  const p39Text = readFileSync(new URL("../fixtures/convert/salt-marsh-p39.txt", import.meta.url), "utf8");
  const p39Draft = () => structurePages(pagesFrom(p39Text), { title: "The Salt Marsh Draft", author: "Original sample", source: "pdf" }, demoSystem);

  it("routes the original draft: a Manual section, a die-table fight, an unnamed enemy, an ending and back matter", () => {
    const draft = p39Draft();
    expect(routeDraft(draft, demoSystem)).toMatchObject({
      fightWinChoices: ["3"],
      enterJumps: [],
      enemyFromText: ["5"],
      manual: ["2", "4"],
      won: ["8"],
      backMatter: ["9"],
      blocksImport: [],
      goldChanges: [],
      goldGates: [],
      talentChanges: [],
      arrivalTalentLosses: [],
      stayTalentTests: [],
      moveOnTalentResults: [],
      poisonFights: [],
      plainRestores: [],
      plainVitalityRestores: [],
      notAppliedYet: [],
    });
    expect(section(draft, "5")).toMatchObject({ fightName: "Marsh wolf", enemyFromText: true, flags: [] });
    expect(sectionsToCheck(draft, demoSystem)).toEqual([]);
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    const get = (id: string) => built.book.sections.find((entry) => entry.id === id);
    // A flagged section plays manually; a destination held only in the win field is kept, with its source.
    expect(get("2")).toMatchObject({ manual: true, choices: [{ id: "c1", label: "Turn to §6.", to: "6", source: "the way on after the fight" }] });
    expect(get("2")?.combat).toBeUndefined();
    expect(get("2")?.test).toBeUndefined();
    // A keyword in a Manual option's line becomes `asks`; the option stays a plain, open turn.
    expect(get("4")?.choices?.map((choice) => [choice.to, choice.asks?.label])).toEqual([
      ["7", "Reed-mark"],
      ["6", "Reed-mark"],
      ["3", undefined],
    ]);
    expect(get("4")?.enter).toBeUndefined();
    expect(get("3")).toMatchObject({ dieTable: true, combat: { label: "Marsh cat", rounds: 1, modifier: -1 } });
    expect(get("3")?.combat?.then).toBeUndefined();
    expect(get("3")?.choices?.map((choice) => choice.label)).toEqual(["If you roll 1-3, turn to 6.", "If you roll 4-6, turn to 7."]);
    expect(get("5")).toMatchObject({ test: { success: { to: "6" } }, combat: { label: "Marsh wolf", then: "6", afterTest: true } });
    expect(get("8")).toEqual({ id: "8", title: "", body: expect.any(Array), ending: "won" });
    expect(get("9")).toMatchObject({ backMatter: true });
  });

  it("Mark as checked keeps the drafted wiring; Not an ending plays manually", () => {
    const draft = p39Draft();
    const checked = structuredClone(draft);
    const two = section(checked, "2");
    two.checked = true;
    expect(isManual(two)).toBe(false);
    expect(sectionsToCheck(checked, demoSystem)).toEqual([]);
    const wired = draftToBook(checked, demoSystem);
    expect(wired.ok && wired.book.sections.find((entry) => entry.id === "2")).toMatchObject({ combat: { label: "Bog spirit", then: "6" } });
    expect(wired.ok && wired.book.sections.find((entry) => entry.id === "2")?.manual).toBeUndefined();
    const notEnding = structuredClone(draft);
    section(notEnding, "8").ending = "";
    expect(isManual(section(notEnding, "8"))).toBe(true);
    const built = draftToBook(notEnding, demoSystem);
    expect(built.ok && built.book.sections.find((entry) => entry.id === "8")).toMatchObject({ manual: true });
  });

  it("lowers a fight's penalty with a keyword, and keeps a win link with a real step flagged", () => {
    const draft = draftOf(
      "1.",
      "Two reed-wardens bar the gate.",
      "Reed-wardens Fight two rounds at -3",
      "If you have the keyword Salt-friend, the old dog at your heel growls them back and the penalty is -2.",
      "If you win, turn to 2.",
      "2.",
      "A heron watches.",
      "Heron Fight one round",
      "If you win, add one to your tally and turn to 1.",
      "3.",
      "A crab scuttles out.",
      "Shore crab Fight one round",
      "If you win, you can either take the bridge (turn to 1) or wade the ford (turn to 2).",
    );
    expect(section(draft, "1").fightBonuses).toEqual([{ label: "Salt-friend", amount: 1 }]);
    expect(section(draft, "2").flags).toContain(FLAG.winExtra);
    expect(section(draft, "3").flags).toEqual([]);
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    expect(built.book.sections[0]?.combat).toMatchObject({ modifier: -3, keywordBonuses: [{ keyword: "salt-friend", label: "Salt-friend", amount: 1 }] });
  });

  it("takes an unnamed enemy from the section leading in when its own passage names none", () => {
    const draft = draftOf(
      "1.",
      "The salt bear charges out of the reeds, and then turns away towards the dyke.",
      "If you follow it, turn to 2.",
      "2.",
      "It is waiting for you on the far side of the sluice gate. Fight one round at -1.",
      "If you win, turn to 1.",
    );
    expect(section(draft, "2")).toMatchObject({ fightName: "Salt bear", enemyFromText: true });
    expect(section(draft, "2").flags).not.toContain(FLAG.fightName);
  });

  it("sentence-cases an enemy name set in capitals, and keeps a mixed-case or typed name as it is", () => {
    const draft = draftOf(
      "1.",
      "A heron as tall as a gatepost steps out of the shallows.",
      "GREY HERON",
      "2 rounds at -1.",
      "If you win, turn to 2.",
      "2.",
      "Something stirs under the sluice boards.",
      "Sluice eel",
      "1 round at -2.",
      "If you win, turn to 1.",
    );
    expect(section(draft, "1").fightName).toBe("Grey heron");
    expect(section(draft, "2").fightName).toBe("Sluice eel");
    expect(enemyCase("REED-WARDEN")).toBe("Reed-warden");
    expect(enemyCase("Old Gull of the Dyke")).toBe("Old Gull of the Dyke");
    // A name the player types in the review is stored as typed.
    const typed = { ...draft, sections: draft.sections.map((entry) => (entry.number === "1" ? { ...entry, fightName: "GREY HERON" } : entry)) };
    const built = draftToBook(typed, demoSystem);
    if (!built.ok) throw new Error(built.error);
    expect(built.book.sections.find((entry) => entry.id === "1")?.combat?.label).toBe("GREY HERON");
  });

  it("splits a paragraph longer than the format holds between sentences", () => {
    const long = Array.from({ length: 60 }, (_, index) => `The tide turns over the flats for the ${index + 1}th time.`).join(" ");
    const draft = draftOf("1.", long, "Turn to 2.", "2.", "Quiet.", "Turn to 1.");
    const built = draftToBook(draft, demoSystem);
    if (!built.ok) throw new Error(built.error);
    expect(built.book.sections[0]?.body.length).toBeGreaterThan(1);
    expect(built.book.sections[0]?.body.every((part) => part.length <= 2000)).toBe(true);
  });
});
