<script lang="ts">
  import Reason from "./Reason.svelte";
  import type { ReasonText } from "./wording";

  /**
   * P43, Pay here: what the player can pay for on this section. Each payment is saved as it is made; Undo
   * turn takes back every payment made here. A row that can't be paid for now says why, the whole chain.
   */
  type Row = { id: string; label: string; gives: string; button: string; available: boolean; why: ReasonText | null; paid: ReasonText | null };
  let { rows, ready, onPay }: { rows: Row[]; ready: boolean; onPay: (id: string) => void } = $props();
</script>

<section class="card pay-here" data-testid="pay-here" aria-label="Pay here">
  <h2>Pay here</h2>
  <p class="note">Saved as you go. Undo turn takes back every payment made here.</p>
  <ul class="pay-rows">
    {#each rows as row (row.id)}
      <li class="pay-row" data-testid="offer-{row.id}">
        <div class="pay-text">
          <p class="pay-label"><strong>{row.label}</strong></p>
          <p class="pay-gives" data-testid="offer-{row.id}-gives">{row.gives}</p>
          {#if row.paid}
            <p class="pay-done" data-testid="offer-{row.id}-paid"><Reason reason={row.paid} /></p>
          {/if}
          {#if !row.available && row.why}
            <p class="pay-why" data-testid="offer-{row.id}-why"><Reason reason={row.why} /></p>
          {/if}
        </div>
        <button type="button" class="btn" class:ghost={!row.available} data-testid="pay-{row.id}" disabled={!ready || !row.available} onclick={() => onPay(row.id)}>{row.button}</button>
      </li>
    {/each}
  </ul>
</section>

<style>
  .pay-here {
    margin: 18px 0;
    max-width: 64ch;
  }
  .pay-here h2 {
    margin: 0 0 2px;
    font-size: 16px;
  }
  .pay-rows {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
  }
  .pay-row {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    justify-content: space-between;
    padding: 10px 0;
    border-top: 1px solid var(--line);
  }
  .pay-row:first-child {
    border-top: 0;
  }
  .pay-text {
    min-width: 0;
    flex: 1 1 auto;
  }
  .pay-text p {
    margin: 0 0 2px;
    font-size: 14px;
  }
  .pay-gives,
  .pay-why {
    color: var(--muted);
  }
  .pay-why {
    font-size: 13px !important;
  }
  .pay-done {
    color: var(--ok);
  }
  .pay-row .btn {
    min-height: 44px;
    flex: 0 0 auto;
    white-space: nowrap;
  }
</style>
