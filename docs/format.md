# Book format

Books and system files are JSON. The TypeScript validator in `src/format/validate.ts` is the check a file has to pass before play. Unknown fields are errors. There is no `eval`, no script field, and no executable plugin.

A system file names stats and their starting values, minimums, and maximums. It also names the skill list, the basic-skill bonus, the penalty for a named skill the character lacks, and the sample character's starting skills, gold, and items. A book names that system and lists numbered sections. A section has plain-text paragraphs and an exit: choices, a test, a test with choices beside it, a combat, or a test before a combat (P35). A combat never shares its section with choices, except a combat with no `then`, whose win opens them (P39). A choice may start its own test instead of turning to a section (P38); see Tests started from a choice. A section may instead be played by hand (`manual`), be where the adventure is won (`ending`), or be back matter (`backMatter`) (P39); see Manual sections, endings and back matter.

## Dice

Dice strings are `NdS`, `NdS+M`, or `NdS-M`, with small bounds (at most 20 dice, at most 100 sides, modifier from -20 to 20). `2d6` is the sample's roll.

## Conditions

| op | meaning |
| --- | --- |
| `hasItem` | the item id is on the sheet |
| `keyword` | the keyword id has been gained. Optional `label` is the keyword as the book prints it, used in reasons such as "You do not have the keyword **Reed-mark**." (P37); without it the app uses the label of a step that gives that keyword, or the id |
| `ticked` | that tick's count is at least 1 |
| `statAtLeast` | the stat is at least `value` |
| `not` | the nested condition is false |
| `all` | every nested condition is true |
| `testFailed` | only on a choice beside a test: the section's held test roll has failed. No roll yet, or a pass, keeps the choice locked |
| `allTestsFailed` | P38, only on a plain choice beside choice tests: every choice test on the section has a failed roll this visit (a held fail counts). The muted reason reads "Only after both tests have failed." or "Only after all N tests have failed." |

A choice whose `when` does not hold stays visible and muted, with a reason. The one exception (P37): a choice whose `when` is `not` of a `keyword` is an option removed once the player has that keyword, so it is hidden instead.

## Entering a section

A section may carry `enter`, which runs when the player arrives. `enter.jumps` is an ordered list of one to four checks (`when`, `to`) (P40). They are read in order against the state as the visit starts, and the first whose `when` holds sends the player to its `to`; `enter.effects` then do not apply. If none holds, `enter.effects` apply and the player stays. Because the checks read the state as the visit starts, a box ticked on this visit cannot open a jump. A box the book asks you to tick ("If the box above is ticked, turn to N. If not, tick it now") is one `ticked` check with a `tick` effect; a keyword skip ("If you have the keyword X, turn to N. If not, read on") is one `keyword` check (P37). A keyword check followed by a box check, with a tick when neither holds, is two checks plus the `tick` effect; a box-first pair is two `all` checks, the box with the keyword and the box with `not` the keyword. Every `to` must be another section in the book. A stored book with a single `enter.jump` (P37) is read as `jumps: [jump]`, so books already in the library keep working; a section may not carry both.

There are no silent skips (P37). The player's Skipped sections setting decides what a jump does. With Never skip, the default, the player stays on the section with `forced` set on the state: Continue → §N is the only way on, and every other option is shown disabled with the reason. With Skip with note, the jump is taken in the same turn, and the landing section shows a line under its title for each jump taken (`skipped` on the state), such as "Skipped §30: you have the keyword **Reed-mark**." The reason, under muted options and on the note, names every check in order up to and including the one that decided, with the keyword and box names in bold (P40): "You don't have **Lantern-bearer** and the **Net-mender** box is ticked, so you must go to §291." A first-check hit names only that check. The routing sentences stay in the passage in every mode. Undo turn rewinds the jump with the turn that arrived. A loop of jumps stops, held, on the section that would repeat.

## Effects

| op | meaning |
| --- | --- |
| `addItem` | add an item once |
| `removeItem` | remove that item id |
| `gainKeyword` | add a keyword once |
| `tick` | increment a named counter. `max` (2 to 99) marks a box that can be ticked more than once; only such a box shows its count ("Eel-path: 1", "Tick count 1"). A single-use box shows its label alone, and "ticked" or "not ticked" in Keywords & ticks (P40) |
| `adjustStat` | add `by`, then clamp to the system min and max |
| `adjustGold` | add `by` to the coin pouch, which never goes below 0 |

## Test

A test rolls its dice once. The roll passes when the total is less than or equal to the named stat plus an optional modifier. If the test names a skill, the character's bonus for that skill is included in the target before the roll is judged. A skill the character does not have contributes the system's absent-skill penalty instead. A test that names no skill does not apply either number. Success and failure each name a destination section and optional effects. If a result's effects take Vitality to 0 (a Wound), the adventure ends on the test's section, whatever the destination: the reader shows the Game over card with "You fell at §N." (P37). A test before a combat leaves that to the combat. When the section also has choices, either result may leave out its destination, or be left out entirely: that result stays on the section and the player picks a choice. Effects on a result that stays apply as soon as the roll settles, and a Fortune re-roll that changes the result swaps them. A pass that stays needs at least one choice that is not `testFailed`. The faces are stored on the session. The stored total is the dice total. It does not have the skill bonus added to it.

A test names one `skill`, or (P38) two `skills` in the book's order for "Test Larceny or Search", never both. With two, the player picks one before the roll; the one with the better bonus for this character is pre-selected, and a tie takes the first named. The pick is fixed once the dice are rolled and is stored on the held roll (`pending.skill`), so a reload restores the same target and Undo turn rewinds it with the roll. Fortune re-rolls keep it.

A test may list `keywordBonuses` (P38): one to six entries of `{ "keyword": "reed-mark", "label": "Reed-mark", "amount": 1 }`, each keyword once, amounts 1 to 6. `keyword` is the id `gainKeyword` stores; `label` is the keyword as the book prints it. The target is the stat, plus the modifier, plus the skill bonus, plus the amount of every listed keyword the player holds when the dice are rolled. Bonuses from several keywords add together with no cap. Double 1 and double 6 are unchanged. A keyword that makes a test harder is not in the format.

## Tests started from a choice

A choice has `to` or its own `test`, never both (P38). A choice test is a test as above, with its own results. Its pass must name a section (`success.to`); its fail may name one, or stay. A choice test has no `effects` of its own (steps go on its results), and its `when` may not be `testFailed` or `allTestsFailed`. A section with choice tests has no section test and no combat, and its choice ids are unique.

Picking the option opens its compact test card; nothing is rolled until the player rolls. A pass, or a fail that names a section, is taken with Pass → §N or Fail → §M, as on any held test. A fail with no section leaves the player on the section: that option is muted with "You failed this test." for this visit, the other options stay open, and Fortune can still re-roll the held die. A fail that stays needs another way on: a plain choice, or another choice test whose fail names a section. One roll is held at a time: starting another test settles a held fail (it is logged, and Fortune on it ends). Settled failed tests are stored on the state as `launched: { sectionId, failed }` and are cleared when the player leaves the section, so coming back is a fresh attempt. A Wound on a choice test's result that takes Vitality to 0 ends the adventure as a section test's does (P37): while the roll is held the card offers Fortune and "Fail · The adventure ends", the other options wait, and a re-roll that turns the fail into a pass takes the Wound back; taking the result shows the Game over card.

The PDF and EPUB converter (`src/format/structure-book.ts`) reads these from the text. Two or more options that each say "If you want to …, Test X and if you succeed, turn to N" become choice tests; a "but if you fail, turn to M" in the same sentence is that test's fail and no other's. A line for when none of the tests worked, such as "If none of these work, turn to N", becomes an `allTestsFailed` choice. "You can either Test A …, or Test B …" followed by "If you fail both tests, …" and one "Turn to N" becomes two choice tests that pass to N and an `allTestsFailed` choice to N with the stated steps. "Test A or Test B" (with or without "(your choice)") is one test with two `skills`. "(with a +1 bonus if you have the keyword X)" and "with a +1 bonus for each of the following keywords: X, Y and Z" become `keywordBonuses`. One test with a pass link and plain choices stays a section test with choices beside it (P32). A spell offered instead of a test, a test taken twice, and a test during a fight stay flagged.

## Combat

Combat resolves one round per action. Each round uses the same roll-under test. A failure subtracts the wound amount from the wound stat. If that stat is then at or below `defeatAtOrBelow`, play moves to `defeatSection`. Otherwise, after `rounds` rolls, play moves to `then`. With no `defeatSection`, a defeat ends the adventure: play stays on the fight's section and the reader shows a Game over card (P33) with New game and Library; Undo turn in the toolbar can still rewind the last round. The pending round is part of the save, so a reload continues the fight and undo returns to the previous round.

A combat may carry `win` (P37): `{ "effects": [...] }`, one to eight steps a win takes, such as `{ "op": "tick", "id": "eel-path", "label": "Eel-path" }` for "If you win, tick the box and turn to 90". They apply as soon as the last round is won, in the same turn, so the tick shows on the section's tick row and in Keywords & ticks before the player takes Fight over → §N. Undo turn takes them back with the win. A loss cannot carry steps yet.

A combat may leave out `then` (P39). A win then stays on the section and opens its choices ("If you win, the way is clear. To wade the ford, turn to N …"), and the section must have at least one choice (none of them a choice test, and no test before the fight). Before the win the choices are muted with "Only after you win the fight."; while the last round is held they read "Take the turn from this roll first.", Fortune can still re-roll the selected die, and the button reads Fight over → choose a way on. Taking the win marks the fight set-up `won: true` (`fight.won` on the state); the win's `effects` apply, the card stays as a record with a Won badge, and the choices open. Undo turn after taking the win goes back to before the last round. A defeat with no `defeatSection` is game over, as on any fight. A section with `dieTable: true` shows "Roll one die yourself and take the matching way on." under its choices.

A combat may list `keywordBonuses` (P39), the same shape as on a test: each keyword the player holds when a round is rolled adds its amount to the target. "You fight at −3, or −2 with the keyword Salt-friend" is `modifier: -3` and a bonus of 1 for `salt-friend`. The formula names a held keyword in bold, and a line under it reads "The penalty is −2 with the keyword **Salt-friend**, which you have." or "… You do not have it."

A combat may carry `edge`: `"advantage"` or `"disadvantage"` (pp. 10–11). With `edge` it may also carry `unless`, up to four boxes (`id`, `label`) the player ticks before round 1, such as "I can cast a flight spell". Any one ticked removes that edge. The boxes are not read from the sheet yet.

Re-rolls in a fight round happen in this order. Disadvantage re-rolls the first 1 or 2, left to right. Then a two-handed weapon re-rolls the first 6, which can be the face Disadvantage just rolled; this applies in every fight. Both are automatic and the second result stands. Then Fortune, as often as the player pays for it, which may re-roll a die already replaced. Then, with Advantage, one free re-roll of any die, once per round; after it, the round takes no more re-rolls. If both Advantage and Disadvantage apply, they cancel at resolution time and neither does; the data never pre-cancels. Each fight roll stores its re-rolls (`index`, `from`, `to`, `by`) so the reader can show the replaced face. The round that ends the fight can still be re-rolled before the player continues.

## Test before a combat

A section may have a test and a combat together. The combat then must set `afterTest: true`, and the fight stays locked until the test is settled. Each result may:

- turn to a section with `to`, so the fight never opens;
- open the fight, applying its `effects` first (a Wound here is taken before round 1 and is not a fight-round wound) and fighting with its `edge`, if any;
- be left out, which opens the fight as normal.

`edge` is allowed only on such a result, and not with `to`. A test with `optional: true` (the section says "you can try") may be skipped, which takes the fail result without a roll. Only a test before a combat may be optional. A test during a fight is not in the format yet.

## Manual sections, endings and back matter

A section with `manual: true` (P39) is played by hand: the importer could not wire its rules. It has only plain choices (`to`, no `when`, no `effects`, no `test`), and may have none; it has no test, combat or `enter`. The app runs no test, fight, enter jump or win step on it. Every option is open. A choice may carry `asks` (`keyword`, `label`), the keyword its line asks for: a line under it reads "The text asks for the keyword **Reed-mark**. You have it." or "… You do not have it.", and the option stays open either way. A choice may carry `source`, such as "the way on after the fight", for a destination the importer held only in a field; it shows as a muted second line. `asks` and `source` are allowed only on a Manual section. `dieTable: true` is allowed here too.

The reader shows "§N · Manual section" as the kicker, a note ("This section is played manually."), and Adjust your sheet: Talent, Vitality and Gold, each a − / value / + control, kept between the system minimum and the character's maximum (Gold has no ceiling and never goes below 0). The first change on a visit is one undo step; later changes on the same visit edit that step, so Undo turn takes back every change made here. The state records `edits: { sectionId, from: { talent, vitality, gold } }`, the sheet before the first change, so "Changed here: Talent −1." is rebuilt from the save and clears when the player leaves. Vitality at 0 on a Manual section ends the adventure ("You fell at §N."). Manual is never a player setting: it is set at import and changed only in the import review.

A section with `ending: "won"` is where the adventure is won: it has no choices, test, combat or `enter`. The reader keeps its text on screen and shows the You won card under it ("You completed the adventure at §N.", New game, Library). A section with `backMatter: true` (an index, acknowledgments) has no exit either; it is kept, never a destination, never the start, and never played.

## Converting a PDF or EPUB (P39)

Flagged sections no longer block Add to library. A section still flagged and not marked as checked is imported as Manual; Mark as checked keeps the drafted wiring. Its choices are every "turn to N" left in the passage and every choice, in the order of the text, then every destination the draft holds only in a field (win, lose, pass, fail, a choice test's fail, enter jumps), each section once; a field-only destination reads "Turn to §N." with its source. A line that names a keyword becomes `asks`. Two or more "If you roll 1–3, turn to N" lines set `dieTable`.

A fight with no win link and at least one choice, and no test, is a win-to-choices fight; each choice keeps its own sentence. A win link with a step the draft cannot hold ("add one to your score") stays flagged. "If you have the keyword X, … the penalty is −2" becomes a fight keyword bonus. A fight line with no enemy name takes the creature its passage names as it attacks ("The marsh wolf snarls at you"), or failing that the one named in a section that turns to it; this is not flagged, and the review still lets the name be edited. A paragraph longer than the format holds is split between sentences.

The sections at the end of the book that have no way on and that nothing turns to are back matter. The last playable section, if it has no way on, is pre-set as You won. Any other section with no way on plays manually. The review shows a Manual, Ending: You won or Back matter pill on each such row, a CHECK mark on a section that cannot be built or that turns to a section that is not there (only these block the import), the tally "N sections · N play manually · N to check", the note "N sections will play manually. Correct one and mark it as checked to keep your wiring instead.", and on a section with no way on the choice How this section ends: You won, or Not an ending (play it manually).

## Ordered enter checks in a converted book (P40)

The converter reads two routing sentences at the head of a section, a keyword check and then a box check that starts "If not", followed by an "Otherwise" line that reads on (or ticks the box and reads on), as two ordered checks and any tick on arrival. It reads a box check with the keyword, then the same box without it, followed by an "Otherwise" line, as the box-first pair. The routing sentences are never stripped or rewritten. A box is named "§N box" unless the source prints a name for it on a line of its own before the passage ("[ ] Net-mender"). Any other mix of checks (three checks, an item check) stays flagged and plays as Manual.

A wired section is flagged only when the app isn't sure: a keyword the book never gives ("Gain the keyword X"), a target that is missing or is the section itself, or a box check with no "If not" after a keyword check (the order is then the printed one). Such a section shows a CHECK mark and blocks Add to library until the field is corrected or the section is marked as checked; the reason sits under the check in doubt, such as "Keyword 'Lanternbearer' isn't in this book's keyword list." The review shows the How this section starts card on every section with checks: each check in the printed order, with its keyword, box and destination editable, and the Otherwise line (read on, or tick the box and read on). The order is fixed. `npm run convert:check` lists the sections wired with two or more checks as "ordered enter jumps, wired".

## Not in this format yet

The list below is the format the app accepts today. Draft plans that would add fields are in [the roadmap](roadmap.md). Those plans are not implemented.

String expressions such as `has("lantern")`, titles that persist across books, roll-over tests, opposed rolls, crits, fumbles, assault values, tests during a fight, and a shop. Gold is a number on the character; `adjustGold` changes it. Section ids are decimal strings so they can match a printed book. The sample has sections 1 through 9.

Saves are version `10` records: a timestamp, the session, and bookmarks. Older versions are migrated on load. Version `1` gains the sample's starting skills, gold, and any starting item that is missing. Versions `1` to `4` gain a Talent maximum, a one-handed weapon, and no shield. Versions `1` to `5` gain `fight: null`, the fight set-up that holds a settled test before a fight and ticked boxes. Versions `1` to `6` gain `forced: null` and `skipped: []`, the held enter jump and the skip notes (P37). Versions `1` to `7` gain `launched: null`, the section's settled failed choice tests (P38); a held test roll may now also carry `choiceId` and `skill`. Versions `1` to `8` gain `edits: null`, the hand changes on a Manual section (P39); a fight set-up may now also carry `won: true`. Versions `7` to `9` stored one reason on a held or noted enter jump; version `10` stores `because` as a list of the checks named, each with `held` (P40), and a migrated keyword or box becomes a one-item list of a check that held. `canRestore` accepts a held jump to any of the section's enter checks. Each change is made on the current state and on each undo entry. On load, `canRestore` checks the migrated session against the book and system currently in memory and ignores anything else.
