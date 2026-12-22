<script lang="ts">
  import LiveResult from "./LiveResult.svelte";
  import Die from "./Die.svelte";
  import SpellCast from "./SpellCast.svelte";
  import type { SpellCastView } from "./spell-view";
  import type { RollRecord } from "../format/types";
  import type { LiveBlock } from "./live-result";

  /**
   * P43: one test taken more than once ("Test Swimming twice"), with Wounds by how many failed. The spell box
   * is a stand-in until spells are on the sheet; ticked, it counts as one passed test.
   */
  let {
    label,
    formula,
    rule,
    rolls,
    needed,
    cast,
    spellCast = null,
    castWaiting = false,
    selected,
    fortune,
    fortuneMax,
    fortuneCost,
    live,
    ready,
    rolling,
    onCast,
    onRoll,
    onSelect,
    onReroll,
  }: {
    label: string;
    formula: string;
    rule: string;
    rolls: RollRecord[];
    needed: number;
    cast: { label: string; checked: boolean; locked: boolean } | null;
    /** P49: the Swim cast in place of one test (§388's shape). */
    spellCast?: SpellCastView | null;
    /** P49: a failed cast waits for Fortune or Destroy / Keep, so the next test waits too. */
    castWaiting?: boolean;
    selected: number | null;
    fortune: number;
    fortuneMax: number;
    fortuneCost: number;
    live: LiveBlock[];
    ready: boolean;
    rolling: boolean;
    onCast: (checked: boolean) => void;
    onRoll: () => void;
    onSelect: (index: number) => void;
    onReroll: () => void;
  } = $props();
  const done = $derived(rolls.length >= needed);
</script>

<section class="card test-panel series" data-testid="series-test" aria-label="Series test">
  <h2>{label}</h2>
  <p class="formula" data-testid="series-formula">{formula}</p>
  <p class="note" data-testid="series-rule">{rule}</p>
  {#if spellCast}
    <SpellCast {...spellCast} {ready} locked={rolls.length > 0 || Boolean(spellCast.locked)} />
  {:else if cast}
    <label class="check cast-box">
      <input type="checkbox" data-testid="series-cast" checked={cast.checked} disabled={!ready || cast.locked} onchange={(event) => onCast(event.currentTarget.checked)} />
      {cast.label}
    </label>
    {#if cast.checked}
      <p class="note" data-testid="series-cast-line">The spell counts as one passed test.</p>
    {/if}
  {/if}
  {#each rolls as roll, index (index)}
    {@const last = index === rolls.length - 1}
    <div class="series-roll" data-testid="series-roll-{index + 1}">
      <h3>Test {index + 1 + (cast?.checked ? 1 : 0)} of {needed + (cast?.checked ? 1 : 0)}</h3>
      <div class="dice" aria-label="Dice">
        {#each roll.faces as face, at (`${roll.total}-${at}`)}
          <Die {face} index={at} selected={last && selected === at} onSelect={last ? onSelect : undefined} />
        {/each}
      </div>
      <p class="result {roll.success ? "ok" : "bad"}" data-testid="series-result-{index + 1}">{roll.faces.join(" + ")} = {roll.total}. {roll.success ? "Pass." : "Fail."}</p>
    </div>
  {/each}
  {#if done}
    <LiveResult blocks={live} {ready} testid="series-live" />
  {:else}
    <button type="button" class="btn" data-testid="roll-series" aria-keyshortcuts="r" disabled={!ready || rolling || castWaiting} onclick={onRoll}>
      Roll test {rolls.length + 1 + (cast?.checked ? 1 : 0)} of {needed + (cast?.checked ? 1 : 0)}
    </button>
  {/if}
  {#if rolls.length > 0}
    <div class="fortune-row">
      <button type="button" class="btn ghost" data-testid="series-reroll" disabled={!ready || rolling || selected === null || fortune < fortuneCost} onclick={onReroll}>
        Spend {fortuneCost} Fortune: re-roll selected die
      </button>
      <span class="note fortune-count" data-testid="series-fortune">Fortune {fortune} / {fortuneMax}</span>
    </div>
  {/if}
</section>

<style>
  .series-roll h3 {
    margin: 12px 0 4px;
    font-size: 14px;
  }
</style>
