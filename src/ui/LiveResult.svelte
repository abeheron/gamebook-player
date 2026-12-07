<script lang="ts">
  import Reason from "./Reason.svelte";
  import type { LiveBlock } from "./live-result";
  import { IGNORE_WOUND_LABEL } from "./wording";

  /**
   * P43: what a result did, live on the card that caused it. Lines are plain text; the only control is
   * Ignore this Wound with armour, one per Wound armour could ignore.
   */
  let {
    blocks,
    ready = true,
    onToggle,
    testid = "live",
  }: {
    blocks: LiveBlock[];
    ready?: boolean;
    onToggle?: (index: number, on: boolean) => void;
    testid?: string;
  } = $props();
</script>

<div class="live" data-testid={testid}>
  {#each blocks as block, at (at)}
    {#if block.kind === "text"}
      <p class="live-line" data-testid="{testid}-line">{#each block.parts as part, index (index)}{#if index > 0}{" "}{/if}<Reason reason={part} />{/each}</p>
    {:else}
      <div class="armour-toggle">
        <button
          type="button"
          class="toggle"
          class:on={block.on}
          aria-pressed={block.on}
          data-testid="ignore-wound-{block.index + 1}"
          disabled={!ready || block.disabled}
          onclick={() => onToggle?.(block.index, !block.on)}
        >
          {#if block.on}<span class="check" aria-hidden="true">✓</span>{/if}{IGNORE_WOUND_LABEL}
        </button>
        <p class="live-line toggle-line" data-testid="{testid}-armour-{block.index + 1}"><Reason reason={block.line} /></p>
      </div>
    {/if}
  {/each}
</div>

<style>
  .live {
    margin: 10px 0 0;
  }
  .live-line {
    margin: 6px 0;
    font-size: 14px;
    line-height: 1.45;
    color: var(--ink);
  }
  .armour-toggle {
    margin: 8px 0;
  }
  .toggle {
    min-height: 44px;
    padding: 0 16px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: #fff;
    color: var(--ink);
    font: 600 14px var(--sans);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: 100%;
    text-align: left;
  }
  .toggle.on {
    background: #1f1b16;
    border-color: #1f1b16;
    color: var(--paper);
  }
  .toggle:disabled {
    cursor: default;
    opacity: 0.6;
  }
  .check {
    font-weight: 700;
  }
  .toggle-line {
    color: var(--muted);
    font-size: 13px;
  }
</style>
