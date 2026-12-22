<script lang="ts" module>
  const PIPS: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
</script>

<script lang="ts">
  import Reason from "./Reason.svelte";
  import LiveResult from "./LiveResult.svelte";
  import type { LiveBlock } from "./live-result";
  import type { CombatDef, RollRecord } from "../format/types";
  import { advantageUsed, replacedFaces, type EdgeNow } from "../engine/fight-edge";
  import { roundMarks, roundName, roundSummary, type RoundMark } from "./combat-rounds";
  import Die from "./Die.svelte";
  import SpellCast from "./SpellCast.svelte";
  import type { SpellCastView } from "./spell-view";
  import { NO_MAGIC } from "../engine/spells";
  import { ADVANTAGE_USED_NOTE, EDGE_BADGE, EDGE_RULE, FIGHT_OVER_CHOOSE, noLosingNote, rerollLine, roundsNote, WON_LINE } from "./fight-wording";
  import { sectionDestination, totalTerm, type ReasonText, type TextPart } from "./wording";

  let {
    noWeapon = null,
    devMode = false,
    onFlagWeapon,
    combat,
    formula,
    round,
    rounds,
    rolls,
    rolling,
    previewFaces,
    vitality,
    vitalityMax,
    ready,
    held,
    continueTo,
    continueTitle,
    defeated,
    selected,
    fortune,
    fortuneMax = 0,
    fortuneCost,
    rollingIndexes,
    locked = false,
    waiting = "",
    heldBecause = null,
    edge = "none",
    order = "",
    boxes = [],
    boxesOpen = false,
    flightCast = null,
    fireballCast = null,
    invulnerabilityCast = null,
    castWaiting = false,
    woundsIgnored = 0,
    keywordLines = [],
    poison = null,
    won = false,
    onBox,
    onSelect,
    onReroll,
    onAdvantage,
    onRoll,
    onContinue,
    live = [],
    onLiveToggle,
    woundTest = null,
    onWoundTest,
    woundEnded = false,
    woundTurnTo = "",
  }: {
    /** P43: the first Wound ends this fight and turns here (`onWound.turnTo`); a muted line says so. */
    woundTurnTo?: string;
    /** P43: what the current round's Wound did, live, with Ignore this Wound with armour. */
    live?: LiveBlock[];
    onLiveToggle?: (index: number, on: boolean) => void;
    /**
     * P43: the test a Wound asks for ("Test Occult for this Wound"): its formula, the roll once taken, and
     * what a fail took. `due` while the next round waits for it.
     */
    woundTest?: { label: string; formula: string; roll: RollRecord | null; due: boolean; line: ReasonText | null; stakes: string } | null;
    onWoundTest?: () => void;
    /** P43: the first Wound ended this fight; its choice is open below. */
    woundEnded?: boolean;
    combat: CombatDef;
    /** The formula as terms (P39: keyword names are the bold parts, as on a test). */
    formula: TextPart[][];
    round: number;
    rounds: number;
    rolls: RollRecord[];
    rolling: boolean;
    previewFaces: number[];
    vitality: number;
    vitalityMax: number;
    ready: boolean;
    held: boolean;
    continueTo: string;
    continueTitle: string;
    defeated: boolean;
    selected: number | null;
    fortune: number;
    /** P35: shown as "Fortune N / 3" beside the re-roll button, as on the test card. */
    fortuneMax?: number;
    fortuneCost: number;
    rollingIndexes: number[];
    /** P35: the fight waits for the section's test. Resolve stays disabled. */
    locked?: boolean;
    /** The stakes line shown while locked. */
    waiting?: string;
    /** P37, Never skip: the section's jump must be taken, so the card is muted with this reason. */
    heldBecause?: ReasonText | null;
    edge?: EdgeNow;
    /** The re-roll order line. Empty for a plain fight. */
    order?: string;
    /** The fight's own boxes, such as "I can cast a flight spell". */
    boxes?: { id: string; label: string; checked: boolean }[];
    /** Boxes can change only before round 1. */
    boxesOpen?: boolean;
    /** P49: the Flight cast (and Feather ring) that removes a flight fight's Disadvantage, before round 1. */
    flightCast?: SpellCastView | null;
    /** P49: a group fight's Fireball, beside Resolve round. */
    fireballCast?: SpellCastView | null;
    /** P49: Invulnerability after a lost round. Once cast, the round is settled (no Fortune re-roll). */
    invulnerabilityCast?: SpellCastView | null;
    /** P49: a failed cast waits for Fortune or Destroy / Keep, so the next round waits. */
    castWaiting?: boolean;
    /** P49: lost rounds whose Wound an Invulnerability spell gave back. */
    woundsIgnored?: number;
    /** P39: one line per keyword bonus under the formula, held (ok colour) or not (muted). */
    keywordLines?: (ReasonText & { held: boolean })[];
    /** P42, a poison fight: the first Wound's stakes, or what it took. Plain text, not a control. */
    poison?: ReasonText | null;
    /** P39: a fight with no single win destination was won and the win taken. The card stays as a record. */
    won?: boolean;
    onBox?: (id: string, checked: boolean) => void;
    onSelect: (index: number) => void;
    onReroll: () => void;
    onAdvantage?: () => void;
    onRoll: () => void;
    onContinue: () => void;
    /** P44: Weapon is None: −1 on every round. `flagged` is dev mode's Flag this on the line. */
    noWeapon?: { flagged: boolean } | null;
    devMode?: boolean;
    onFlagWeapon?: () => void;
  } = $props();

  const marks = $derived(roundMarks(rolls.map((entry) => entry.success), rounds, held || won || woundEnded));
  /** P39: a win with no single destination opens the section's choices. */
  const chooseAfter = $derived(combat.then === undefined && !defeated);
  const outcome = $derived(
    chooseAfter
      ? { prefix: FIGHT_OVER_CHOOSE, title: "", name: "Fight over, choose a way on" }
      : sectionDestination(defeated ? "Vitality is 0" : "Fight over", continueTo, continueTitle),
  );
  // P43: a Wound ignored with armour is not taken.
  const wounds = $derived(Math.max(0, rolls.filter((entry) => !entry.success && !entry.armour).length - woundsIgnored));
  const summary = $derived(roundSummary(rolls.length, rounds, wounds, held || won || woundEnded, vitality));
  const last = $derived(rolls[rolls.length - 1]);
  const usedAdvantage = $derived(advantageUsed(last));
  const replaced = $derived(replacedFaces(last));
  const winNote = $derived(noLosingNote(combat));
  /** Fortune and Advantage appear only once the round is rolled and there are dice to re-roll. */
  const showRerolls = $derived(!locked && !won && rolls.length > 0);
  /** P49: an Invulnerability spell settled the round, or a failed cast waits: the round's dice stay. */
  const roundSettledBySpell = $derived(Boolean(invulnerabilityCast?.succeeded) || castWaiting);
  const canReroll = $derived(ready && !rolling && rolls.length > 0 && selected !== null && !usedAdvantage && !roundSettledBySpell);
  /**
   * P40: on a visit whose enter check sends the player on, the fight is shown muted: its name, edge,
   * formula and rounds, with the reason, and no round tracker or Roll control. P42: a poison fight's
   * stakes line is hidden too, since that fight is not fought on this visit.
   */
  const muted = $derived(Boolean(heldBecause));

  function glyph(mark: RoundMark, roundNumber: number): string {
    if (mark === "held") return "✓";
    if (mark === "wound") return "✗";
    return String(roundNumber);
  }

  function faceClass(mark: RoundMark): string {
    if (mark === "now") return "cur";
    if (mark === "later") return "up";
    return mark;
  }
</script>

<section
  class="card mechanic fight-panel"
  class:is-locked={locked}
  class:muted
  data-testid="combat"
  data-edge={locked ? "waiting" : edge}
  aria-label={locked ? "Fight, waiting" : "Fight"}
>
  {#if locked && waiting && !muted}
    <p class="waiting" data-testid="combat-waiting">{waiting}</p>
  {/if}
  <div class="fight-tracker" role="group" aria-label={summary}>
    <div class="rt-head">
      <div class="fight-name">
        <h2>{combat.label}</h2>
        {#if won}
          <span class="badge won" data-testid="combat-won">Won</span>
        {/if}
        {#if !locked && edge !== "none"}
          <span class="badge {edge === "advantage" ? "adv" : edge === "disadvantage" ? "dis" : "cancel"}" data-testid="combat-edge">{EDGE_BADGE[edge]}</span>
        {/if}
      </div>
      {#if !muted}
      <div class="vit" data-testid="combat-vitality" aria-label="Vitality {vitality} of {vitalityMax}">
        <span class="labs">Vitality</span>
        <span class="pips">
          {#each Array.from({ length: vitalityMax }, (_, index) => index) as index (index)}
            <span class="pip" class:on={index < vitality} class:lost={index >= vitality} aria-hidden="true"></span>
          {/each}
        </span>
        <span>{vitality}/{vitalityMax}</span>
      </div>
      {/if}
    </div>
    {#if won}
      <p class="won-line" data-testid="combat-won-line">{WON_LINE}</p>
    {/if}
    {#if !locked && edge !== "none" && !muted}
      <p class="rule" data-testid="combat-rule">{EDGE_RULE[edge]}</p>
    {/if}
    {#if combat.noMagic && !won && !muted}
      <p class="note" data-testid="combat-no-magic">{NO_MAGIC}</p>
    {/if}
    {#if flightCast && !muted && !won}
      <div data-testid="combat-flight">
        <SpellCast {...flightCast} {ready} locked={!boxesOpen || Boolean(flightCast.locked)} />
      </div>
    {/if}
    {#if boxes.length > 0 && !muted}
      <div class="checks" data-testid="combat-boxes">
        {#each boxes as box (box.id)}
          <label class="check">
            <input
              type="checkbox"
              data-testid="combat-box-{box.id}"
              checked={box.checked}
              disabled={!ready || !boxesOpen}
              onchange={(event) => onBox?.(box.id, event.currentTarget.checked)}
            />
            {box.label}
          </label>
        {/each}
        <p class="note">Either box removes {combat.edge === "advantage" ? "Advantage" : "Disadvantage"} for this fight. Set them before round 1.</p>
      </div>
    {/if}
    <p class="formula" data-testid="combat-formula"
      >{#each formula as term, index (index)}{#if index > 0}{totalTerm(term) ? "\u00a0" : " "}{/if}<span class="term"
          >{#each term as part, at (at)}{#if part.strong}<strong>{part.text}</strong>{:else}{part.text}{/if}{/each}</span
        >{/each}</p
    >
    {#if noWeapon}
      <p class="note no-weapon" data-testid="combat-no-weapon">
        <span><strong>No weapon:</strong> −1 on every round until you have a weapon.</span>
        {#if devMode && !noWeapon.flagged && !muted}
          <button type="button" class="illus-link flag-link" data-testid="flag-no-weapon" onclick={() => onFlagWeapon?.()}>Flag this</button>
        {/if}
      </p>
      {#if noWeapon.flagged}
        <p class="note dev-line" data-testid="combat-dev-flagged">Dev: Flagged. This fight is played without the −1.</p>
      {/if}
    {/if}
    {#each keywordLines as line, index (index)}
      <p class="keyword-line" class:held={line.held} data-testid="combat-keyword-line" data-held={line.held ? "true" : "false"}
        >{line.lead}<strong>{line.name}</strong>{line.tail}</p
      >
    {/each}
    <p class="note" data-testid="combat-rounds-note">{roundsNote(combat.rounds)}</p>
    {#if poison && !muted}
      <p class="note poison-line" data-testid="combat-first-wound"><Reason reason={poison} /></p>
    {/if}
    {#if heldBecause}
      <p class="note held-reason" data-testid="fight-held-why"><Reason reason={heldBecause} /></p>
    {:else}
    {#if woundTurnTo && !muted}
      <p class="note" data-testid="combat-wound-ends">The first Wound ends this fight and takes you on to <strong>§{woundTurnTo}</strong>.</p>
    {/if}
    <ul class="rounds" data-testid="combat-round">
      {#each marks as mark, index (index)}
        <li
          class="r {faceClass(mark)}"
          class:rolling={rolling && mark === "now"}
          aria-label={roundName(index + 1, mark)}
          data-testid="combat-marker-{index + 1}"
        >
          <span class="n" aria-hidden="true">{glyph(mark, index + 1)}</span>
          <span class="lbl">{mark === "now" ? "now" : mark === "later" ? "later" : mark}</span>
        </li>
      {/each}
    </ul>
    <p class="rt-sum" data-testid="combat-summary">
      <strong>{summary}</strong>{#if vitality <= 0}<span> · Vitality 0 = defeat</span>{/if}
    </p>
    {/if}
    {#if held && !muted}
      <p class="outcome {defeated ? "lose" : "win"}" role="status" data-testid="combat-outcome">
        {#if chooseAfter}You win the fight · choose a way on{:else}{defeated ? `Defeat · turn to §${continueTo}` : `You win the fight · turn to §${continueTo}`}{continueTitle.trim() ? ` · ${continueTitle}` : ""}{/if}
      </p>
    {/if}
  </div>
  {#if won || muted}
    <!-- P39: the won fight stays as a record; its dice and buttons go. P40: so does a muted fight's. -->
  {:else if rolling}
    <div class="dice" aria-hidden="true">
      {#each previewFaces as face, index (`roll-${index}`)}
        <Die {face} rolling={rollingIndexes.includes(index)} />
      {/each}
    </div>
    <p class="result" data-testid="dice-rolling" role="status">Rolling…</p>
  {:else if last}
    <div class="dice" aria-label="Dice">
      {#each last.faces as face, index (`${last.total}-${index}`)}
        {@const old = replaced.get(index)}
        {#if old !== undefined}
          <div class="pair" data-testid="replaced-die-{index + 1}">
            <span class="die old" role="img" aria-label="Die {index + 1} was {old}, replaced" data-testid="old-die-{index + 1}">
              {#each [0, 1, 2, 3, 4, 5, 6, 7, 8] as pip (pip)}
                <i class:on={(PIPS[old] ?? []).includes(pip)}></i>
              {/each}
            </span>
            <span class="arrow" aria-hidden="true">→</span>
            <Die {face} {index} replacement selected={selected === index} {onSelect} />
          </div>
        {:else}
          <Die {face} {index} selected={selected === index} {onSelect} />
        {/if}
      {/each}
    </div>
    <p class="result {last.success ? "ok" : "bad"}" data-testid="combat-roll">
      {last.faces.join(" + ")} = {last.total}. {last.success ? "You hold." : "You are hit."}
    </p>
    {#each last.rerolls ?? [] as entry, index (index)}
      <p class="note reroll-line" data-testid="reroll-line">{rerollLine(entry)}</p>
    {/each}
  {/if}
  {#if live.length > 0 && !won && !muted && !rolling}
    <LiveResult blocks={live} {ready} onToggle={onLiveToggle} testid="combat-live" />
  {/if}
  {#if invulnerabilityCast && !won && !muted && !rolling}
    <div data-testid="combat-invulnerability">
      <SpellCast {...invulnerabilityCast} {ready} />
    </div>
  {/if}
  {#if woundTest && !muted && !rolling}
    <div class="wound-test" data-testid="wound-test">
      <h3>{woundTest.label}</h3>
      <p class="formula" data-testid="wound-test-formula">{woundTest.formula}</p>
      {#if woundTest.roll}
        <div class="dice" aria-label="Dice">
          {#each woundTest.roll.faces as face, index (`${woundTest.roll.total}-${index}`)}
            <Die {face} {index} />
          {/each}
        </div>
        <p class="result {woundTest.roll.success ? "ok" : "bad"}" data-testid="wound-test-result">
          {woundTest.roll.faces.join(" + ")} = {woundTest.roll.total}. {woundTest.roll.success ? "Pass." : "Fail."}
        </p>
        {#if woundTest.line}
          <p class="live-line" data-testid="wound-test-line"><Reason reason={woundTest.line} /></p>
        {/if}
      {:else}
        <p class="note" data-testid="wound-test-stakes">{woundTest.stakes}</p>
        <button type="button" class="btn" data-testid="roll-wound-test" disabled={!ready} onclick={onWoundTest}>Roll {woundTest.label.replace(/ for this Wound$/, "")}</button>
      {/if}
    </div>
  {/if}
  {#if !locked && !won && !muted && order}
    <p class="note" data-testid="reroll-order">{order}</p>
  {/if}
  {#if showRerolls && !muted}
  <div class="fortune-row">
    <button
      type="button"
      class="btn ghost"
      data-testid="fortune-reroll"
      disabled={!canReroll || fortune < fortuneCost}
      onclick={onReroll}
    >
      Spend {fortuneCost} Fortune: re-roll selected die
    </button>
    {#if fortuneMax > 0}
      <span class="note fortune-count" data-testid="fight-fortune-count">Fortune {fortune} / {fortuneMax}</span>
    {/if}
  </div>
  {#if usedAdvantage}
    <p class="note fortune-closed" data-testid="fortune-closed">{ADVANTAGE_USED_NOTE}</p>
  {/if}
  {#if edge === "advantage"}
    <div class="adv-row">
      <button type="button" class="btn ghost" data-testid="advantage-reroll" disabled={!canReroll} onclick={onAdvantage}>
        Re-roll one die (Advantage)
      </button>
    </div>
  {/if}
  {/if}
  {#if winNote && !won && !muted}
    <p class="note" data-testid="combat-win-note">{winNote}</p>
  {/if}
  {#if won || muted}
    <!-- P39: the choices under the card are open now. P40: a muted fight has no Roll control. -->
  {:else if held}
    <div class="dest">
      <button type="button" class="btn" data-testid="fight-continue" aria-label={outcome.name} disabled={!ready || rolling} onclick={onContinue}>
        <span class="dest-keep">{outcome.prefix}</span><span class="dest-title">{outcome.title}</span>
      </button>
      <p class="why">The round is saved when you continue. This does not undo earlier rounds.</p>
    </div>
  {:else if woundEnded}
    <!-- P43: the first Wound ended the fight; its choice is open below. -->
  {:else}
    {#if fireballCast && (fireballCast.succeeded || fireballCast.active?.outcome === "pending")}
      <div data-testid="combat-fireball">
        <SpellCast {...fireballCast} {ready} />
      </div>
    {/if}
    <div class="combat-actions">
      <button type="button" class="btn" data-testid="roll-combat" disabled={!ready || rolling || locked || Boolean(woundTest?.due) || castWaiting} onclick={onRoll}>
        Resolve round {round}
      </button>
      {#if fireballCast && !fireballCast.succeeded && fireballCast.active?.outcome !== "pending"}
        <SpellCast {...fireballCast} {ready} locked={rolling || locked || Boolean(woundTest?.due) || Boolean(fireballCast.locked)} />
      {/if}
    </div>
    {#if woundTest?.due}
      <p class="note" data-testid="combat-waits">The next round waits for the test for this Wound.</p>
    {/if}
  {/if}
</section>

<style>
  /* Follow-up 1: Flag this has a 44px hit area; the negative margin keeps the No weapon line and the Dev note close. */
  .no-weapon {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 14px;
  }
  .no-weapon .flag-link {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    margin: -12px 0;
  }
  .no-weapon + .dev-line {
    margin-top: -4px;
  }
  .combat-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 10px;
  }
  .combat-actions :global(.spell-cast) {
    margin: 0;
  }
</style>
