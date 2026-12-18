<script lang="ts">
  import Reason from "./Reason.svelte";
  import Die from "./Die.svelte";
  import type { ReasonText } from "./wording";

  /**
   * P47: Roll one die, then Apply the matching outcome. Both outcomes are listed as the book prints them; their
   * Apply buttons stay disabled until the roll, and only the matching one opens. After the roll and before Apply,
   * the rolled die can be selected and re-rolled with Fortune, as on the test card. Once applied, the roll, the
   * die and the re-roll are disabled, and the choices open.
   */
  type Row = { name: string; gives: string; open: boolean; live: ReasonText | null };
  let {
    face,
    preview,
    rows,
    selected,
    applied,
    fortune,
    fortuneMax,
    fortuneCost,
    ready,
    rolling,
    onRoll,
    onSelect,
    onReroll,
    onApply,
  }: {
    /** The rolled face; null before the roll. */
    face: number | null;
    /** The moving face while the dice roll; null when still. */
    preview: number | null;
    rows: Row[];
    selected: boolean;
    applied: boolean;
    fortune: number;
    fortuneMax: number;
    fortuneCost: number;
    ready: boolean;
    rolling: boolean;
    onRoll: () => void;
    onSelect: () => void;
    onReroll: () => void;
    onApply: (index: number) => void;
  } = $props();
  const shown = $derived(preview ?? face);
</script>

<section class="card die-roll" data-testid="die-roll" aria-label="Roll one die">
  <h2>Roll one die</h2>
  <div class="die-roll-row">
    <button
      type="button"
      class="btn"
      class:ghost={face !== null}
      data-testid="die-roll-btn"
      aria-keyshortcuts="r"
      disabled={!ready || rolling || face !== null}
      onclick={onRoll}
    >
      Roll one die (R)
    </button>
    {#if face !== null && !rolling}<p class="die-rolled" data-testid="die-rolled">Rolled {face}.</p>{/if}
  </div>
  {#if shown !== null}
    <!-- The test card's Fortune re-roll: note, the die to select, then the spend row. -->
    <p class="note" data-testid="die-roll-note">Select a die, then spend Fortune to re-roll it.</p>
    <div class="dice" aria-label="Dice" data-testid="die-roll-dice">
      <Die face={shown} rolling={preview !== null} {selected} onSelect={face === null || applied || rolling || !ready ? undefined : onSelect} />
    </div>
    <div class="fortune-row">
      <button
        type="button"
        class="btn ghost"
        data-testid="die-roll-reroll"
        disabled={!ready || rolling || face === null || !selected || fortune < fortuneCost || applied}
        onclick={onReroll}
      >
        Spend {fortuneCost} Fortune: re-roll selected die
      </button>
      <span class="note fortune-count" data-testid="die-roll-fortune">Fortune {fortune} / {fortuneMax}</span>
    </div>
  {/if}
  <ul class="take-rows">
    {#each rows as row, index (index)}
      <li class="take-row" data-testid="die-case-{index}">
        <div class="take-text">
          <p class="take-name"><strong>{row.name}</strong></p>
          <p class="take-gives" data-testid="die-case-{index}-gives">{row.gives}</p>
        </div>
        <button type="button" class="btn" class:ghost={!row.open} data-testid="die-apply-{index}" disabled={!ready || rolling || !row.open} onclick={() => onApply(index)}>Apply</button>
        {#if row.live}
          <p class="take-done" data-testid="die-case-{index}-live"><Reason reason={row.live} /></p>
        {/if}
      </li>
    {/each}
  </ul>
</section>

<style>
  .die-roll {
    margin: 18px 0;
    max-width: 64ch;
  }
  .die-roll h2 {
    margin: 0 0 8px;
    font: 700 17px var(--serif);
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
  .take-rows {
    list-style: none;
    margin: 12px 0 0;
    padding: 0;
  }
  .take-row {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    padding: 10px 0;
    border-top: 1px solid var(--line);
  }
  .take-text {
    min-width: 0;
    flex: 1 1 0;
  }
  .take-text p {
    margin: 0 0 2px;
    font-size: 14px;
  }
  .take-row > .btn {
    flex: 0 0 auto;
    white-space: nowrap;
  }
  .take-done {
    color: var(--ok);
    flex: 0 0 100%;
    margin: -6px 0 0;
    font-size: 14px;
  }
  @media (max-width: 430px) {
    .take-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      column-gap: 12px;
      row-gap: 4px;
      padding: 12px 0;
    }
    .take-row > .take-done {
      grid-column: 1 / -1;
      margin: 0;
    }
  }
</style>
