<script lang="ts">
  import Reason from "./Reason.svelte";
  import LiveResult from "./LiveResult.svelte";
  import type { LiveBlock } from "./live-result";
  import type { FightTestResult, RollRecord } from "../format/types";
  import Die from "./Die.svelte";
  import SpellCast from "./SpellCast.svelte";
  import type { SpellCastView } from "./spell-view";
  import { fightTestResultLine } from "./fight-wording";
  import { sectionDestination, totalTerm, type ReasonText, type TextPart } from "./wording";

  type SkillOption = { id: string; label: string; bonus: string };

  let {
    compact,
    standing = false,
    hint = "",
    passStake = "",
    failStake = "",
    settled = null,
    rerollLocked = false,
    onSkip,
    skipLabel = "",
    plainResult = false,
    heldBecause = null,
    closeUntilRoll = false,
    keywordLines = [],
    skillOptions = [],
    skillPicked = "",
    rolledWith = "",
    onPickSkill,
    label,
    dice,
    formula,
    adjustment,
    ready,
    roll,
    rolling,
    rollingIndexes,
    previewFaces,
    passTo,
    passTitle,
    failTo,
    failTitle,
    fortune,
    fortuneMax,
    fortuneCost,
    selected,
    onSelect,
    onReroll,
    onRoll,
    onArrive,
    onClose,
    onFull,
    live = [],
    onLiveToggle,
    cast = null,
    onCast,
    spellCast = null,
    onRetry = null,
    castWaiting = false,
  }: {
    /** P43: what the result did, live, with the armour toggle for each Wound it could ignore. */
    live?: LiveBlock[];
    onLiveToggle?: (index: number, on: boolean) => void;
    /** P43: a stand-in spell box that counts as a pass ("I can cast dispel."). */
    cast?: { label: string; checked: boolean; line: string } | null;
    onCast?: (checked: boolean) => void;
    /** P49: the spell cast in place of this test (Dispel on §28's and §354's shape, Flight on §225's). */
    spellCast?: SpellCastView | null;
    /** P49, §572's shape: a failed test may be tried again. */
    onRetry?: (() => void) | null;
    /** P49: a failed spell cast waits for Fortune or Destroy / Keep, so this roll waits too. */
    castWaiting?: boolean;
    compact: boolean;
    /** A standing exit beside choices (P32): it has no Close. */
    standing?: boolean;
    /** The muted line under the destinations when a result stays here and the player chooses below. */
    hint?: string;
    /** P35, a test before a fight: a result that opens the fight, as in "Pass · Fight as normal". */
    passStake?: string;
    failStake?: string;
    /** P35: how the test before the fight was settled. The card stays as a settled result. */
    settled?: FightTestResult | null;
    /** P48, §24: the destination die is rolled, so this test's Fortune re-roll is locked and its hint is trimmed. */
    rerollLocked?: boolean;
    /** P35: shown on a test the section offers ("you can try"), before the roll. */
    onSkip?: () => void;
    /** P35: "Skip · Fight without Advantage". */
    skipLabel?: string;
    /** P35: the standing test before a fight reads "6 + 6 = 12. Swimming +2. Fail." even on a double. */
    plainResult?: boolean;
    /** P37, Never skip: the section's jump must be taken, so the card is muted with this reason. */
    heldBecause?: ReasonText | null;
    /** P38: a test started from an option: Close shows only until the dice are rolled. */
    closeUntilRoll?: boolean;
    /** P38: one line per keyword bonus under the formula. */
    keywordLines?: (ReasonText & { held: boolean })[];
    /** P38: "Test with" segments for a two-skill test, in the book's order. Empty for one skill. */
    skillOptions?: SkillOption[];
    skillPicked?: string;
    /** P38: "Rolled with Larceny. The skill is fixed once the dice are rolled." once rolled. */
    rolledWith?: string;
    onPickSkill?: (id: string) => void;
    label: string;
    dice: string;
    /** The formula as terms (P38: it wraps only between them); keyword names are the bold parts. */
    formula: TextPart[][];
    adjustment: string;
    ready: boolean;
    roll: RollRecord | null;
    rolling: boolean;
    rollingIndexes: number[];
    previewFaces: number[];
    passTo: string;
    passTitle: string;
    failTo: string;
    failTitle: string;
    fortune: number;
    fortuneMax: number;
    fortuneCost: number;
    selected: number | null;
    onSelect: (index: number) => void;
    onReroll: () => void;
    onRoll: (faces?: number[]) => void;
    onArrive: () => void;
    onClose: () => void;
    onFull: () => void;
  } = $props();

  let manual = $state(false);
  let manualError = $state("");
  let entries = $state<string[]>([]);

  const dieCount = $derived(Number.parseInt(dice, 10) || 0);
  const passDest = $derived(sectionDestination("Pass", passTo, passTitle));
  const failDest = $derived(sectionDestination("Fail", failTo, failTitle));

  function setEntry(index: number, value: string): void {
    const next = entries.slice(0, dieCount);
    while (next.length < dieCount) next.push("");
    next[index] = value;
    entries = next;
  }

  function resultLabel(result: RollRecord, skill: string): string {
    if (plainResult) return fightTestResultLine(result.faces, result.total, result.success, skill);
    if (result.faces.length === 2 && result.faces[0] === 1 && result.faces[1] === 1) return "Double 1 — automatic pass";
    if (result.faces.length === 2 && result.faces[0] === 6 && result.faces[1] === 6) return "Double 6 — automatic fail";
    return `${result.faces.join(" + ")} = ${result.total}.${skill ? ` ${skill}.` : ""} ${result.success ? "Pass." : "Fail."}`;
  }

  function useDice(): void {
    if (compact || !manual) {
      onRoll();
      return;
    }
    const faces = Array.from({ length: dieCount }, (_, index) => Number(entries[index]));
    if (faces.some((face) => !Number.isInteger(face) || face < 1 || face > 6)) {
      manualError = "Each die must be a whole number from 1 to 6.";
      return;
    }
    manualError = "";
    onRoll(faces);
  }
</script>

<section
  id={compact ? "skill-test-panel" : undefined}
  class="card test-panel"
  class:compact
  class:standing
  class:wide={closeUntilRoll || skillOptions.length > 0 || keywordLines.length > 0}
  data-testid={compact ? "test-panel" : "test-full"}
  aria-label="Skill test"
>
  {#if heldBecause}
    <p class="held-why" data-testid="test-held-why"
      ><Reason reason={heldBecause} /></p
    >
  {/if}
  <h2>{label}</h2>
  {#if skillOptions.length > 0}
    {@const locked = Boolean(roll) || rolling || settled !== null}
    <div class="test-with" data-testid="test-with">
      <span class="test-with-label" id={compact ? "test-with-label-compact" : "test-with-label-full"}>Test with</span>
      <div class="seg" role="group" aria-labelledby={compact ? "test-with-label-compact" : "test-with-label-full"}>
        {#each skillOptions as option (option.id)}
          <button
            type="button"
            data-testid="test-with-{option.id}"
            aria-pressed={skillPicked === option.id}
            class:dim={locked && skillPicked !== option.id}
            disabled={locked || !ready}
            onclick={() => onPickSkill?.(option.id)}>{option.label} {option.bonus}</button
          >
        {/each}
      </div>
    </div>
    {#if rolledWith}
      <p class="note rolled-with" data-testid="test-rolled-with">{rolledWith}</p>
    {/if}
  {/if}
  <!-- P38: the line wraps only between terms, never inside a keyword name; "= N" stays with the term before it. -->
  <p class="formula" data-testid="test-formula"
    >{#each formula as term, index (index)}{#if index > 0}{totalTerm(term) ? "\u00a0" : " "}{/if}<span class="term" data-testid="test-formula-term"
        >{#each term as part, at (at)}{#if part.strong}<strong>{part.text}</strong>{:else}{part.text}{/if}{/each}</span
      >{/each}</p
  >
  {#each keywordLines as line, index (index)}
    <p class="keyword-line" class:held={line.held} data-testid="test-keyword-line" data-held={line.held ? "true" : "false"}
      >{line.lead}<strong>{line.name}</strong>{line.tail}</p
    >
  {/each}
  {#if settled !== "skipped"}
    <p class="note" data-testid="test-rules-note">Double 1 always passes · double 6 always fails.{rerollLocked ? "" : " Select a die, then spend Fortune to re-roll it."}</p>
  {/if}
  {#if rolling}
    <div class="dice" aria-hidden="true">
      {#each previewFaces as face, index (`roll-${index}`)}
        <Die {face} rolling={rollingIndexes.includes(index)} />
      {/each}
    </div>
    <p class="result" data-testid="test-result" role="status" aria-live="polite">Rolling…</p>
  {:else if roll}
    <div class="dice" aria-label="Dice">
      {#each roll.faces as face, index (`${roll.total}-${index}`)}
        <Die {face} {index} selected={selected === index} onSelect={settled || rerollLocked ? undefined : onSelect} />
      {/each}
    </div>
    <p class="result {roll.success ? "ok" : "bad"}" data-testid="test-result" role="status" aria-live="polite">
      {resultLabel(roll, adjustment)}
    </p>
  {/if}
  {#if passTo || failTo || passStake || failStake}
  <div class="dest">
    {#if passTo || passStake}
    <button
      type="button"
      class="btn"
      class:ghost={settled ? settled !== "pass" : rolling || !roll?.success}
      data-testid="destination-pass"
      aria-label={passStake || passDest.name}
      disabled={!ready || rolling || !roll?.success || settled !== null}
      onclick={onArrive}
    >
      {#if passStake}
        <span class="dest-keep">{passStake}</span>
      {:else}
        <span class="dest-keep">{passDest.prefix}</span><span class="dest-title">{passDest.title}</span>
      {/if}
    </button>
    {/if}
    {#if failTo || failStake}
    <button
      type="button"
      class="btn"
      class:ghost={settled ? settled !== "fail" : rolling || !roll || roll.success}
      data-testid="destination-fail"
      aria-label={failStake || failDest.name}
      disabled={!ready || rolling || !roll || roll.success || settled !== null}
      onclick={onArrive}
    >
      {#if failStake}
        <span class="dest-keep">{failStake}</span>
      {:else}
        <span class="dest-keep">{failDest.prefix}</span><span class="dest-title">{failDest.title}</span>
      {/if}
    </button>
    {/if}
  </div>
  {/if}
  {#if live.length > 0}
    <LiveResult blocks={live} {ready} onToggle={onLiveToggle} testid="test-live" />
  {/if}
  {#if hint}
    <p class="fail-hint" data-testid="test-hint">{hint}</p>
  {/if}
  {#if spellCast}
    <div class="spell-alt" data-testid="test-spell-alt">
      <SpellCast {...spellCast} {ready} locked={rolling || Boolean(spellCast.locked)} />
    </div>
  {:else if cast}
    <label class="check cast-box">
      <input type="checkbox" data-testid="cast-box" checked={cast.checked} disabled={!ready || Boolean(roll) || rolling} onchange={(event) => onCast?.(event.currentTarget.checked)} />
      {cast.label}
    </label>
    {#if cast.line}
      <p class="note" data-testid="cast-line">{cast.line}</p>
    {/if}
  {/if}
  {#if !roll && !rolling && !compact && !settled}
      <div class="seg" role="group" aria-label="Dice source">
        <button type="button" aria-pressed={!manual} data-testid="dice-app" onclick={() => (manual = false)}>App dice</button>
        <button type="button" aria-pressed={manual} data-testid="dice-manual" onclick={() => (manual = true)}>My dice</button>
      </div>
      {#if manual}
        <div class="manual-dice" data-testid="manual-dice">
          {#each Array.from({ length: dieCount }, (_, index) => index) as index (index)}
            <label>
              Die {index + 1}
              <input
                type="number"
                min="1"
                max="6"
                inputmode="numeric"
                data-testid="manual-die-{index + 1}"
                value={entries[index] ?? ""}
                oninput={(event) => setEntry(index, event.currentTarget.value)}
              />
            </label>
          {/each}
        </div>
        {#if manualError}
          <p class="error" data-testid="manual-error">{manualError}</p>
        {/if}
      {/if}
  {/if}
  {#if !roll && !settled}
    <button type="button" class="btn" data-testid="roll-test" aria-keyshortcuts="r" disabled={!ready || rolling || Boolean(cast?.checked) || Boolean(spellCast?.succeeded) || castWaiting} onclick={useDice}>
      {manual && !compact ? "Use these dice" : `Roll ${dice} (R)`}
    </button>
    {#if onSkip}
      <button type="button" class="btn ghost skip-test" data-testid="skip-test" disabled={!ready || rolling} onclick={onSkip}>{skipLabel}</button>
    {/if}
  {:else if roll && !roll.success && onRetry && !spellCast?.succeeded}
    <button type="button" class="btn" data-testid="retry-test" disabled={!ready || rolling || castWaiting} onclick={onRetry}>Try {label.replace(/^Test\s+/, "")} again</button>
  {/if}
  {#if settled !== "skipped"}
  <div class="fortune-row">
    <button
      type="button"
      class="btn ghost"
      data-testid="fortune-reroll"
      disabled={!ready || rolling || !roll || selected === null || fortune < fortuneCost || settled !== null || rerollLocked}
      onclick={onReroll}
    >
      Spend {fortuneCost} Fortune: re-roll selected die
    </button>
    <span class="note fortune-count" data-testid="fortune-count">Fortune {fortune} / {fortuneMax}</span>
  </div>
  {/if}
  {#if compact}
    <div class="test-tools" class:launched={closeUntilRoll}>
      {#if closeUntilRoll}
        <!-- P38: a test started from an option can be closed for free until the dice are rolled. -->
        {#if !roll && !rolling}
          <button type="button" class="btn ghost" data-testid="close-test" onclick={onClose}>Close</button>
        {/if}
        <button type="button" class="btn ghost" data-testid="open-full-test" onclick={onFull}>Full test</button>
      {:else}
        <button type="button" class="btn ghost" data-testid="open-full-test" onclick={onFull}>Full test</button>
        {#if !standing}
          <button type="button" class="btn ghost" data-testid="close-test" onclick={onClose}>Close</button>
        {/if}
      {/if}
    </div>
  {/if}
</section>

<style>
  /* P49: 12px between Roll 2d6 (R) (or Try again) and the Fortune row. */
  .fortune-row {
    margin-top: 12px;
  }
</style>
