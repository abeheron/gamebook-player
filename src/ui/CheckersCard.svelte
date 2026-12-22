<script lang="ts">
  import Die from "./Die.svelte";
  import type { RollRecord } from "../format/types";

  /**
   * P50: the checkers game. Each game is a Test your Talent on 2d6 whose gold moves by the margin. The held game stays
   * open for Fortune, as a held test does; Play again settles it and rolls the next one. Once refused, the card holds
   * only the refusal and the gross wins.
   */
  let {
    formula,
    roll,
    selected,
    refusal,
    stake,
    cap,
    won,
    gold,
    resultLine,
    rolling,
    previewFaces,
    rollingIndexes,
    fortune,
    fortuneMax,
    fortuneCost,
    ready,
    onPlay,
    onSelect,
    onReroll,
  }: {
    formula: string;
    /** The held game's roll; null before the first game on this visit. */
    roll: RollRecord | null;
    selected: number | null;
    /** The refusal once the gross wins reach the cap; empty before that. */
    refusal: string;
    stake: number;
    cap: number;
    won: number;
    gold: number;
    resultLine: string;
    rolling: boolean;
    previewFaces: number[];
    rollingIndexes: number[];
    fortune: number;
    fortuneMax: number;
    fortuneCost: number;
    ready: boolean;
    onPlay: () => void;
    onSelect: (index: number) => void;
    onReroll: () => void;
  } = $props();

  const short = $derived(gold < stake);
</script>

<section class="card test-panel checkers" data-testid="checkers" aria-label="Test your Talent">
  {#if refusal}
    <p class="note refused" data-testid="checkers-refused" role="status">{refusal}</p>
  {:else}
    <h2>Test your Talent</h2>
    <p class="formula" data-testid="checkers-formula">{formula}</p>
    <p class="note" data-testid="checkers-rules-note">Double 1 always passes · double 6 always fails. Select a die, then spend Fortune to re-roll it.</p>
    {#if rolling}
      <div class="dice" aria-hidden="true">
        {#each previewFaces as face, index (index)}
          <Die {face} rolling={rollingIndexes.includes(index)} />
        {/each}
      </div>
      <p class="result" data-testid="checkers-result" role="status" aria-live="polite">Rolling…</p>
    {:else if roll}
      <div class="dice" role="group" aria-label="Dice">
        {#each roll.faces as face, index (index)}
          <Die {face} {index} selected={selected === index} {onSelect} />
        {/each}
      </div>
      <p class="result {roll.success ? 'ok' : 'bad'}" data-testid="checkers-result" role="status" aria-live="polite">{resultLine}</p>
    {/if}
    <div class="play-row" data-testid="checkers-play-row">
      <button type="button" class="btn" class:ghost={short} data-testid="checkers-play" disabled={!ready || rolling || short} aria-describedby={short ? "checkers-why" : undefined} onclick={onPlay}>
        {roll ? "Play again" : "Play"}
      </button>
      {#if short}
        <p class="note why" id="checkers-why" data-testid="checkers-why">You have {gold} gold and need {stake}.</p>
      {/if}
    </div>
    <div class="fortune-row" data-testid="checkers-fortune-row">
      <button type="button" class="btn ghost" data-testid="checkers-reroll" disabled={!ready || rolling || !roll || selected === null || fortune < fortuneCost} onclick={onReroll}>
        Spend {fortuneCost} Fortune: re-roll selected die
      </button>
      <span class="note fortune-count" data-testid="checkers-fortune">Fortune {fortune} / {fortuneMax}</span>
    </div>
  {/if}
  <p class="won" data-testid="checkers-won">Won at checkers: {Math.min(won, cap)} / {cap} gp</p>
</section>

<style>
  .play-row,
  .fortune-row {
    margin-top: 12px;
  }
  .why {
    margin: 8px 0 0;
  }
  .refused {
    margin: 0;
  }
  .won {
    margin: 12px 0 0;
    font-size: 14px;
  }
</style>
