<script lang="ts">
  import { onMount } from "svelte";
  import Reason from "./Reason.svelte";
  import type { ReasonText } from "./wording";

  /**
   * P44, Make room (Option A): a centred box over the dimmed page on a desktop, a bottom sheet with a grab handle
   * on a phone. One row per heavy thing carried, each with Drop. It closes itself once there is room.
   */
  let {
    title,
    note,
    rows,
    ready,
    onDrop,
    onClose,
  }: {
    title: string;
    note: ReasonText;
    rows: { key: string; label: string; tag: string }[];
    ready: boolean;
    onDrop: (key: string) => void;
    onClose: () => void;
  } = $props();
  let box = $state<HTMLElement | null>(null);

  onMount(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    box?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  });
</script>

<div class="room-backdrop" data-testid="make-room-backdrop" role="presentation" onclick={(event) => event.target === event.currentTarget && onClose()}>
  <div class="room-panel" role="dialog" aria-modal="true" aria-labelledby="make-room-title" data-testid="make-room" bind:this={box}>
    <span class="grab" aria-hidden="true"></span>
    <div class="room-head">
      <h2 id="make-room-title" data-testid="make-room-title">{title}</h2>
      <button type="button" class="room-x" aria-label="Close" data-testid="make-room-close" onclick={onClose}>×</button>
    </div>
    <p class="room-note" data-testid="make-room-note"><Reason reason={note} /></p>
    <ul class="room-rows">
      {#each rows as row, index (row.key + index)}
        <li class="room-row" data-testid="room-row-{row.key}">
          <span class="room-name"><strong>{row.label}</strong>{#if row.tag}<span class="heavy-tag">{row.tag}</span>{/if}</span>
          <button type="button" class="btn" data-testid="drop-{row.key}" disabled={!ready} onclick={() => onDrop(row.key)}>Drop</button>
        </li>
      {/each}
    </ul>
    <div class="room-foot">
      <button type="button" class="btn ghost" data-testid="make-room-cancel" onclick={onClose}>Cancel</button>
    </div>
  </div>
</div>

<style>
  .room-backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgba(31, 27, 22, 0.42);
    display: grid;
    place-items: center;
    padding: 16px;
  }
  .room-panel {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 18px 20px 16px;
    width: min(440px, 100%);
    max-height: calc(100vh - 32px);
    overflow-y: auto;
    box-shadow: 0 10px 30px rgba(31, 27, 22, 0.25);
  }
  .grab {
    display: none;
  }
  .room-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }
  .room-head h2 {
    margin: 0;
    font: 700 18px var(--serif);
  }
  .room-x {
    min-width: 44px;
    min-height: 44px;
    margin: -10px -10px 0 0;
    border: 0;
    background: transparent;
    font: 400 22px var(--sans);
    color: var(--ink);
    cursor: pointer;
  }
  .room-note {
    margin: 2px 0 8px;
    font-size: 14px;
    color: var(--muted);
  }
  .room-rows {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .room-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 0;
    border-top: 1px solid var(--line);
  }
  .room-name {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-size: 15px;
  }
  .heavy-tag {
    font: 600 11px var(--sans);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
    border: 1px solid var(--line);
    border-radius: 999px;
    padding: 1px 8px;
  }
  .room-row .btn,
  .room-foot .btn {
    min-height: 44px;
  }
  .room-foot {
    display: flex;
    justify-content: flex-end;
    margin-top: 10px;
  }
  @media (max-width: 430px) {
    .room-backdrop {
      place-items: end stretch;
      padding: 0;
    }
    .room-panel {
      width: 100%;
      border-radius: 16px 16px 0 0;
      max-height: 85vh;
      padding-bottom: calc(16px + env(safe-area-inset-bottom));
    }
    .grab {
      display: block;
      width: 40px;
      height: 4px;
      border-radius: 2px;
      background: var(--line);
      margin: -6px auto 10px;
    }
    .room-foot {
      justify-content: flex-start;
    }
  }
</style>
