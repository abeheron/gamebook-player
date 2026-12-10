<script lang="ts">
  import Reason from "./Reason.svelte";
  import type { ReasonText } from "./wording";

  /**
   * P43, Pay here: what the player can pay for on this section. Each payment is saved as it is made; Undo
   * turn takes back every payment made here. A row that can't be paid for now says why, the whole chain.
   */
  /** Follow-up 1: `room` is a Buy over the heavy limit: its button is Make room. `live` are its drop lines. */
  type Row = { id: string; label: string; gives: string; button: string; available: boolean; why: ReasonText | null; paid: ReasonText | null; room?: boolean; live?: ReasonText[] };
  type SellRow = { id: string; label: string; gives: string };
  let {
    rows,
    ready,
    onPay,
    title = "Pay here",
    note = "Saved as you go. Undo turn takes back every payment made here.",
    sells = [],
    sold = [],
    onSell,
    onRoom,
  }: {
    rows: Row[];
    ready: boolean;
    onPay: (id: string) => void;
    /** P44: Buy here, or Buy and sell here where treasure sells. */
    title?: string;
    note?: string;
    /** P44: one Sell row per treasure carried. */
    sells?: SellRow[];
    /** P44: live lines of the treasure sold on this visit. */
    sold?: ReasonText[];
    onSell?: (id: string) => void;
    /** Follow-up 1: Make room on a Buy row over the heavy limit. */
    onRoom?: (id: string) => void;
  } = $props();
</script>

<section class="card pay-here" data-testid="pay-here" aria-label={title}>
  <h2 data-testid="pay-here-title">{title}</h2>
  <p class="note">{note}</p>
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
          {#each row.live ?? [] as line, index (index)}
            <p class="pay-done" data-testid="offer-{row.id}-live"><Reason reason={line} /></p>
          {/each}
        </div>
        {#if row.room}
          <button type="button" class="btn" data-testid="make-room-{row.id}" disabled={!ready} onclick={() => onRoom?.(row.id)}>Make room</button>
        {:else}
          <button type="button" class="btn" class:ghost={!row.available} data-testid="pay-{row.id}" disabled={!ready || !row.available} onclick={() => onPay(row.id)}>{row.button}</button>
        {/if}
      </li>
    {/each}
    {#each sells as row (row.id)}
      <li class="pay-row" data-testid="sell-{row.id}">
        <div class="pay-text">
          <p class="pay-label"><strong>{row.label}</strong></p>
          <p class="pay-gives">{row.gives}</p>
        </div>
        <button type="button" class="btn" data-testid="sell-btn-{row.id}" disabled={!ready} onclick={() => onSell?.(row.id)}>Sell</button>
      </li>
    {/each}
  </ul>
  {#each sold as line, index (index)}
    <p class="pay-done" data-testid="sold-line"><Reason reason={line} /></p>
  {/each}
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
  /* P45: on a phone the button is centred on its row (its size is in app.css). */
  @media (max-width: 430px) {
    .pay-row {
      align-items: center;
    }
  }
</style>
