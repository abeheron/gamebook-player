<script lang="ts">
  import Die from "./Die.svelte";

  /**
   * P48: a die table that picks the way on. The card holds the roll button, the die or dice, and, once rolled,
   * the Fortune re-roll, as P47's Roll one die card does. The choices below stay muted until the roll opens the
   * matching way or ways; the Fortune re-roll stays open until the player takes one.
   */
  let {
    dice,
    faces,
    preview,
    selected,
    fortune,
    fortuneMax,
    fortuneCost,
    ready,
    rolling,
    onRoll,
    onSelect,
    onReroll,
  }: {
    dice: 1 | 2;
    /** The rolled faces; null before the roll. */
    faces: number[] | null;
    /** The moving faces while the dice roll; null when still. */
    preview: number[] | null;
    selected: number | null;
    fortune: number;
    fortuneMax: number;
    fortuneCost: number;
    ready: boolean;
    rolling: boolean;
    onRoll: () => void;
    onSelect: (index: number) => void;
    onReroll: () => void;
  } = $props();
  const heading = $derived(dice === 2 ? "Roll two dice" : "Roll one die");
  const shown = $derived(preview ?? faces);
  const rolled = $derived(
    faces === null ? "" : faces.length === 2 ? `Rolled ${faces[0]} + ${faces[1]} = ${faces[0]! + faces[1]!}.` : `Rolled ${faces[0]}.`,
  );
</script>

<section class="card die-roll" data-testid="die-table" aria-label={heading}>
  <div class="die-roll-row">
    <button
      type="button"
      class="btn"
      class:ghost={faces !== null}
      data-testid="die-table-btn"
      aria-keyshortcuts="r"
      disabled={!ready || rolling || faces !== null}
      onclick={onRoll}
    >
      {heading} (R)
    </button>
    {#if faces !== null && !rolling}<p class="die-rolled" data-testid="die-table-rolled">{rolled}</p>{/if}
  </div>
  {#if shown !== null}
    <!-- The test card's Fortune re-roll: note, the dice to select, then the spend row. -->
    <p class="note" data-testid="die-table-note">Select a die, then spend Fortune to re-roll it.</p>
    <div class="dice" aria-label="Dice" data-testid="die-table-dice">
      {#each shown as face, index (index)}
        <Die {face} {index} rolling={preview !== null} selected={selected === index} onSelect={faces === null || rolling || !ready ? undefined : () => onSelect(index)} />
      {/each}
    </div>
    <div class="fortune-row">
      <button
        type="button"
        class="btn ghost"
        data-testid="die-table-reroll"
        disabled={!ready || rolling || faces === null || selected === null || fortune < fortuneCost}
        onclick={onReroll}
      >
        Spend {fortuneCost} Fortune: re-roll selected die
      </button>
      <span class="note fortune-count" data-testid="die-table-fortune">Fortune {fortune} / {fortuneMax}</span>
    </div>
  {/if}
</section>

<style>
  .die-roll {
    margin: 18px 0;
    max-width: 64ch;
  }
  .die-roll-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }
  .die-roll-row .btn,
  .fortune-row .btn {
    min-height: 44px;
  }
  .die-rolled {
    margin: 0;
    font-size: 14px;
  }
  p.note {
    margin: 12px 0 0;
  }
  /* The test card's compact dice. */
  .dice {
    gap: 8px;
    margin: 12px 0;
  }
  .dice :global(.die) {
    width: 48px;
    height: 48px;
    padding: 6px;
    border-radius: 10px;
  }
  .dice :global(.die i) {
    width: 8px;
    height: 8px;
  }
  /* The test card's phone rule: the re-roll button full width, the count under it. */
  @media (max-width: 390px) {
    .fortune-row {
      flex-direction: column;
      align-items: flex-start;
    }
    .fortune-row .btn {
      width: 100%;
      max-width: none;
    }
  }
</style>
