<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ReasonText } from "./wording";

  /**
   * A plain option shows §N on the right. P38: an option that starts a test shows "Test Search" there
   * instead (`test`), and its compact test card opens under it while it is `picked`.
   */
  type Row = {
    id: string;
    label: string;
    to: string;
    available: boolean;
    because: ReasonText | null;
    test?: string;
    picked?: boolean;
  };

  let { rows, ready, onChoose, lead = "", forcedTo = "", onContinue, onPick, card }: {
    rows: Row[];
    ready: boolean;
    onChoose: (choiceId: string) => void;
    /** A label above the list, such as "Or choose:" under a standing test. */
    lead?: string;
    /** P37, Never skip: the section's enter jump applies, so Continue → §N is the only way on. */
    forcedTo?: string;
    onContinue?: () => void;
    /** P38: picking an option that starts a test opens its card. */
    onPick?: (choiceId: string) => void;
    /** P38: the compact test card, shown under the picked option. */
    card?: Snippet;
  } = $props();
</script>

{#if rows.length > 0 || forcedTo}
  {#if lead}
    <p class="or-label" data-testid="or-choose">{lead}</p>
  {/if}
  <ul class="choices" data-testid="choices">
    {#if forcedTo}
      <li>
        <button type="button" class="choice forced" data-testid="jump-continue" disabled={!ready} onclick={() => onContinue?.()}>
          <span>Continue</span>
          <span class="to" data-testid="jump-continue-to">§{forcedTo}</span>
        </button>
      </li>
    {/if}
    {#each rows as row (row.id)}
      <li>
        <button
          type="button"
          class="choice"
          class:picked={row.picked}
          class:test-option={Boolean(row.test)}
          data-testid="choice-{row.id}"
          disabled={!ready || !row.available}
          aria-expanded={row.test ? Boolean(row.picked) : undefined}
          onclick={() => (row.test ? onPick?.(row.id) : onChoose(row.id))}
        >
          <span>
            {row.label}
            {#if !row.available && row.because}
              <span class="why" data-testid="choice-why-{row.id}"
                >{row.because.lead}{#if row.because.name}<strong>{row.because.name}</strong>{/if}{row.because.tail}</span
              >
            {/if}
          </span>
          {#if row.test}
            <span class="to test-to" data-testid="choice-to-{row.id}">{row.test}</span>
          {:else if row.to}
            <span class="to" data-testid="choice-to-{row.id}">§{row.to}</span>
          {/if}
        </button>
        {#if row.picked && card}
          {@render card()}
        {/if}
      </li>
    {/each}
  </ul>
{/if}
