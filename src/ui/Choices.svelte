<script lang="ts">
  import type { ReasonText } from "./wording";

  type Row = { id: string; label: string; to: string; available: boolean; because: ReasonText | null };

  let { rows, ready, onChoose, lead = "", forcedTo = "", onContinue }: {
    rows: Row[];
    ready: boolean;
    onChoose: (choiceId: string) => void;
    /** A label above the list, such as "Or choose:" under a standing test. */
    lead?: string;
    /** P37, Never skip: the section's enter jump applies, so Continue → §N is the only way on. */
    forcedTo?: string;
    onContinue?: () => void;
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
          data-testid="choice-{row.id}"
          disabled={!ready || !row.available}
          onclick={() => onChoose(row.id)}
        >
          <span>
            {row.label}
            {#if !row.available && row.because}
              <span class="why" data-testid="choice-why-{row.id}"
                >{row.because.lead}{#if row.because.name}<strong>{row.because.name}</strong>{/if}{row.because.tail}</span
              >
            {/if}
          </span>
          {#if row.to}
            <span class="to" data-testid="choice-to-{row.id}">§{row.to}</span>
          {/if}
        </button>
      </li>
    {/each}
  </ul>
{/if}
