<script lang="ts">
  import Reason from "./Reason.svelte";
  import type { ReasonText } from "./wording";

  /**
   * P44: the Items here card (between the passage and the choices), and the same card dashed for Pick up again
   * and for an either-or loss. One row per item in printed order: the name, a small heavy tag, what it adds, a
   * 44px button. A row over the heavy limit is muted with its reason and has one button, Make room. Live lines
   * say what each Take, Drop and Pick up did.
   */
  type Row = {
    id: string;
    name: string;
    tag: string;
    gives: string;
    /** A plain line under what it adds, such as the rope exception. */
    extra?: string;
    button: string;
    available: boolean;
    why: ReasonText | null;
    /** Over the heavy limit: the button is Make room. */
    room: boolean;
    live: ReasonText[];
  };
  let {
    kind = "items",
    title,
    note,
    rows,
    lines = [],
    ready,
    dashed = false,
    onTake,
    onRoom,
  }: {
    kind?: "items" | "pickup" | "lose" | "eat";
    title: string;
    note: string;
    rows: Row[];
    /** Card-level live lines, such as a drop that made room for no particular row. */
    lines?: ReasonText[];
    ready: boolean;
    dashed?: boolean;
    onTake: (id: string) => void;
    onRoom: (id: string) => void;
  } = $props();
  const testid = $derived(kind === "items" ? "items-here" : kind === "pickup" ? "pick-up-again" : kind === "eat" ? "eat-here" : "lose-one");
</script>

<section class="card items-here" class:dashed data-testid={testid} aria-label={title}>
  <h2 data-testid="{testid}-title">{title}</h2>
  {#if note}
    <p class="note" data-testid="{testid}-note">{note}</p>
  {/if}
  <ul class="take-rows">
    {#each rows as row (row.id)}
      <li class="take-row" data-testid="take-{row.id}">
        <div class="take-text">
          <p class="take-name"><strong data-testid="take-{row.id}-name">{row.name}</strong>{#if row.tag}<span class="heavy-tag" data-testid="take-{row.id}-tag">{row.tag}</span>{/if}</p>
          {#if row.gives}<p class="take-gives" data-testid="take-{row.id}-gives">{row.gives}</p>{/if}
          {#if row.extra}<p class="take-gives" data-testid="take-{row.id}-extra">{row.extra}</p>{/if}
          {#if !row.available && row.why}
            <p class="take-why" data-testid="take-{row.id}-why"><Reason reason={row.why} /></p>
          {/if}
        </div>
        {#if row.room}
          <button type="button" class="btn" data-testid="make-room-{row.id}" disabled={!ready} onclick={() => onRoom(row.id)}>Make room</button>
        {:else}
          <button type="button" class="btn" class:ghost={!row.available} data-testid="take-btn-{row.id}" disabled={!ready || !row.available} onclick={() => onTake(row.id)}>{row.button}</button>
        {/if}
        <!-- Follow-up 2: live lines sit after the button, the full width under the row. -->
        {#each row.live as line, index (index)}
          <p class="take-done" data-testid="take-{row.id}-live"><Reason reason={line} /></p>
        {/each}
      </li>
    {/each}
  </ul>
  {#each lines as line, index (index)}
    <p class="take-done card-line" data-testid="{testid}-live"><Reason reason={line} /></p>
  {/each}
</section>

<style>
  .items-here {
    margin: 18px 0;
    max-width: 64ch;
  }
  .items-here.dashed {
    border-style: dashed;
    border-color: var(--muted);
  }
  .items-here h2 {
    margin: 0 0 2px;
    font: 700 17px var(--serif);
  }
  .take-rows {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
  }
  .take-row {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: flex-start;
    justify-content: space-between;
    padding: 10px 0;
    border-top: 1px solid var(--line);
  }
  .take-row:first-child {
    border-top: 0;
  }
  .take-text {
    min-width: 0;
    flex: 1 1 auto;
  }
  .take-text p {
    margin: 0 0 2px;
    font-size: 14px;
  }
  .take-name {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .heavy-tag {
    font: 600 11px var(--sans);
    letter-spacing: 0.02em;
    color: var(--muted);
    border: 1px solid var(--line);
    border-radius: 999px;
    padding: 1px 8px;
  }
  .take-gives {
    color: var(--ink);
  }
  .take-why {
    color: var(--muted);
    font-size: 13px !important;
  }
  .take-done {
    color: var(--ok);
  }
  .take-row > .take-done {
    flex: 0 0 100%;
    margin: -6px 0 0;
    font-size: 14px;
  }
  .card-line {
    margin: 8px 0 0;
    font-size: 14px;
  }
  .take-row .btn {
    min-height: 44px;
    flex: 0 0 auto;
    white-space: nowrap;
  }
  /* Follow-up 2: on a phone each row is two columns, the text left and an 88×44 button right. */
  @media (max-width: 430px) {
    .items-here > h2:not(:has(+ .note)) {
      margin-bottom: 0;
    }
    .items-here > .note {
      margin-bottom: 0;
    }
    .take-rows {
      margin-top: 0;
    }
    .take-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      column-gap: 12px;
      row-gap: 4px;
      align-items: center;
      padding: 12px 0;
    }
    .take-row > .btn {
      margin-top: 0;
    }
    .take-row > .btn:not([data-testid^="make-room-"]) {
      width: 88px;
      height: 44px;
      min-height: 44px;
      padding: 0 8px;
    }
    .take-row > .take-done {
      grid-column: 1 / -1;
      margin: 0;
    }
  }
</style>
