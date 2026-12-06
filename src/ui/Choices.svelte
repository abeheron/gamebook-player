<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ReasonText } from "./wording";
  import Reason from "./Reason.svelte";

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
    /** P39, Manual: "The text asks for the keyword **Reed-mark**. You have it." The option stays open. */
    hint?: ReasonText & { held: boolean };
    /** P39, Manual: where a destination held only in a draft field came from, such as "the way on after the fight". */
    source?: string;
  };

  let { rows, ready, onChoose, lead = "", forcedTo = "", onContinue, onPick, card, footnote = "" }: {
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
    /** P39: a muted line under the list, such as the die-table line. */
    footnote?: string;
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
          <span class="choice-body">
            <span class="choice-label" data-testid="choice-label-{row.id}">{row.label}</span>
            {#if !row.available && row.because}
              <span class="why" data-testid="choice-why-{row.id}"
                ><Reason reason={row.because} /></span
              >
            {/if}
            {#if row.source}
              <span class="why source" data-testid="choice-source-{row.id}">{row.source}</span>
            {/if}
            {#if row.hint}
              <span class="why hint" class:held={row.hint.held} data-testid="choice-hint-{row.id}" data-held={row.hint.held ? "true" : "false"}
                >{row.hint.lead}<strong>{row.hint.name}</strong>{row.hint.tail}</span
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
  {#if footnote}
    <p class="rule-note" data-testid="choices-footnote">{footnote}</p>
  {/if}
{/if}
