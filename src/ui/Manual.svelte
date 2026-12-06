<script lang="ts">
  import type { SheetValue } from "../engine/rules";

  /** One row of Adjust your sheet. `why` explains a muted control (P37: never a muted control without a reason). */
  type Row = {
    id: SheetValue;
    label: string;
    value: number;
    canLower: boolean;
    canRaise: boolean;
    why: string;
    unit?: string;
  };

  let {
    rows,
    changed,
    ready,
    onAdjust,
  }: {
    rows: Row[];
    /** The changes made on this visit, such as "Talent −1, Vitality −2". Empty for none. */
    changed: string;
    ready: boolean;
    onAdjust: (what: SheetValue, by: 1 | -1) => void;
  } = $props();
</script>

<!-- P39: a section the importer could not wire is played by hand. -->
<section class="manual-note" aria-label="Manual" data-testid="manual-note">
  <h2>This section is played manually.</h2>
  <p>
    The app cannot run this section's rules yet. Follow the text above yourself, change your sheet below if it says to, then choose a way on. Every
    section the text mentions is open.
  </p>
</section>
<section class="adjust" aria-labelledby="adjust-heading" data-testid="adjust">
  <h2 id="adjust-heading">Adjust your sheet</h2>
  <p class="sub">Saved as you go. Undo turn takes back every change made here.</p>
  {#each rows as row (row.id)}
    <div class="step" data-testid="adjust-{row.id}">
      <span class="nm" id="adjust-{row.id}-name">{row.label}</span>
      <span class="ctl">
        <span class="stepper" role="group" aria-labelledby="adjust-{row.id}-name">
          <button
            type="button"
            data-testid="adjust-{row.id}-lower"
            aria-label="Lower {row.label}"
            aria-describedby={!row.canLower && row.why ? `adjust-${row.id}-why` : undefined}
            disabled={!ready || !row.canLower}
            onclick={() => onAdjust(row.id, -1)}>−</button
          >
          <output data-testid="adjust-{row.id}-value" aria-live="polite" aria-label="{row.label}{row.unit ? ` in ${row.unit}` : ''}">{row.value}</output>
          <button
            type="button"
            data-testid="adjust-{row.id}-raise"
            aria-label="Raise {row.label}"
            aria-describedby={!row.canRaise && row.why ? `adjust-${row.id}-why` : undefined}
            disabled={!ready || !row.canRaise}
            onclick={() => onAdjust(row.id, 1)}>+</button
          >
        </span>
        {#if row.unit}
          <span class="unit" aria-hidden="true">{row.unit}</span>
        {/if}
      </span>
      <span class="why" id="adjust-{row.id}-why" data-testid="adjust-{row.id}-why">{row.why}</span>
    </div>
  {/each}
  <p class="changed" data-testid="adjust-changed" role="status">
    {#if changed}Changed here: <strong>{changed}</strong>.{:else}No changes here.{/if}
  </p>
</section>
