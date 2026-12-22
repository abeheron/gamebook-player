<script lang="ts">
  import type { RollRecord } from "../format/types";
  import Reason from "./Reason.svelte";
  import SpellCast from "./SpellCast.svelte";
  import type { SpellCastView } from "./spell-view";
  import type { ReasonText } from "./wording";

  /**
   * P44, §563's shape: Deal with the guards. A stand-in spell box, an item test row (Use your bow, muted without
   * the item), and the fight only when neither worked. The way on waits until the obstacle is gone.
   */
  let {
    title,
    spell,
    spellCast = null,
    test,
    line,
    ready,
    onCast,
    onRoll,
  }: {
    title: string;
    spell: { label: string; checked: boolean; locked: boolean };
    spellCast?: SpellCastView | null;
    test: { label: string; formula: string; available: boolean; why: ReasonText | null; roll: RollRecord | null };
    /** What happened: the spell or the bow cleared it, or the fight is on. */
    line: string;
    ready: boolean;
    onCast: (checked: boolean) => void;
    onRoll: () => void;
  } = $props();
</script>

<section class="card deal-with" data-testid="deal-with" aria-label={title}>
  <h2>{title}</h2>
  {#if spellCast}
    <SpellCast {...spellCast} {ready} locked={spell.locked || Boolean(spellCast.locked)} />
  {:else}
    <label class="check cast-row">
      <input type="checkbox" data-testid="deal-cast" checked={spell.checked} disabled={!ready || spell.locked} onchange={(event) => onCast(event.currentTarget.checked)} />
      {spell.label}
    </label>
  {/if}
  <div class="deal-row" data-testid="deal-test">
    <div class="deal-text">
      <p><strong>{test.label}</strong></p>
      <p class="formula" data-testid="deal-formula">{test.formula}</p>
      {#if test.roll}
        <p class:ok={test.roll.success} class="deal-roll" data-testid="deal-roll">Rolled {test.roll.faces.join(" + ")} = {test.roll.total}: {test.roll.success ? "passed" : "failed"}.</p>
      {/if}
      {#if !test.available && test.why && !test.roll}
        <p class="deal-why" data-testid="deal-why"><Reason reason={test.why} /></p>
      {/if}
    </div>
    <button type="button" class="btn" class:ghost={!test.available} data-testid="deal-roll-btn" disabled={!ready || !test.available} onclick={onRoll}>Roll</button>
  </div>
  {#if line}
    <p class="note" data-testid="deal-line">{line}</p>
  {/if}
</section>

<style>
  .deal-with {
    margin: 18px 0;
    max-width: 64ch;
  }
  .deal-with h2 {
    margin: 0 0 6px;
    font: 700 17px var(--serif);
  }
  .cast-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    cursor: pointer;
  }
  .deal-row {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    justify-content: space-between;
    padding: 10px 0;
    border-top: 1px solid var(--line);
  }
  .deal-text p {
    margin: 0 0 2px;
    font-size: 14px;
  }
  .deal-why {
    color: var(--muted);
  }
  .deal-roll.ok {
    color: var(--ok);
  }
  .deal-row .btn {
    min-height: 44px;
  }
</style>
