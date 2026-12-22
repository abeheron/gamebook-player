<script lang="ts">
  import { SPELL_CAST_TARGET, SPELL_LABELS } from "../engine/spells";
  import Die from "./Die.svelte";
  import { chargesText, type SpellCastView } from "./spell-view";

  /**
   * P49: one spell cast: Cast <Spell> (2d6 ≤ 10), with Use Feather ring beside a Flight cast. A failed cast shows
   * its dice for a Fortune re-roll, then Destroy or Keep (Keep is disabled at 1 Vitality). No heading of its own.
   */
  let {
    spell,
    hasSpell,
    ringCharges = 0,
    ringOpen = false,
    succeeded,
    ringUsed = false,
    active,
    why = "",
    locked = false,
    fortune,
    fortuneMax,
    fortuneCost,
    vitality,
    buttonLabel = "",
    successNote = "",
    onCast,
    onUseRing,
    onSelectDie,
    onRerollDie,
    onResolveFail,
    ready = true,
    standalone = false,
    notesOnly = false,
  }: SpellCastView & {
    ready?: boolean;
    /** §462's shape: its own card beside the choices. */
    standalone?: boolean;
    /** The Character sheet has its own Cast: only the cast's dice, choices and notes show here. */
    notesOnly?: boolean;
  } = $props();

  const name = $derived(SPELL_LABELS[spell]);
  const pending = $derived(active?.outcome === "pending" ? active : null);
  const keepOff = $derived(vitality <= 1);
  const castLabel = $derived(buttonLabel || `Cast ${name} (2d6 ≤ ${SPELL_CAST_TARGET})`);
  /** With only a charged ring, Flight is offered by the ring alone. */
  const showCast = $derived(hasSpell || Boolean(why) || !(spell === "flight" && ringCharges > 0));
  const castOff = $derived(!ready || locked || Boolean(why) || !hasSpell);
  const rolled = (faces: number[], total: number) => `${faces.join(" + ")} = ${total}`;
</script>

<div class="spell-cast" class:card={standalone} data-testid="spell-cast-{spell}">
  {#if succeeded}
    <p class="result ok" data-testid="spell-cast-success-{spell}">
      {#if ringUsed && spell === "flight"}Feather ring used (no test · {chargesText(ringCharges)} left).{:else if active?.outcome === "cast"}Rolled {rolled(active.roll.faces, active.roll.total)} — {name} cast.{:else}{name} cast.{/if}{successNote ? ` ${successNote}` : ""}
    </p>
  {:else if pending}
    <div class="cast-pending" data-testid="spell-cast-pending-{spell}">
      <p class="result bad" data-testid="spell-cast-roll-{spell}">Rolled {rolled(pending.roll.faces, pending.roll.total)} — failed (need {SPELL_CAST_TARGET} or less).</p>
      <p class="note">Select a die, then spend Fortune to re-roll it.</p>
      <div class="spell-dice" aria-label="Cast dice">
        {#each pending.roll.faces as face, index (`${pending.roll.total}-${index}`)}
          <Die {face} {index} selected={pending.selected === index} onSelect={ready ? onSelectDie : undefined} />
        {/each}
      </div>
      <div class="fortune-row">
        <button type="button" class="btn ghost" data-testid="spell-fortune-reroll-{spell}" disabled={!ready || pending.selected === null || fortune < fortuneCost} onclick={onRerollDie}>
          Spend {fortuneCost} Fortune: re-roll selected die
        </button>
        {#if fortuneMax > 0}
          <span class="note fortune-count" data-testid="spell-fortune-count-{spell}">Fortune {fortune} / {fortuneMax}</span>
        {/if}
      </div>
      <div class="fail-choices" data-testid="spell-fail-choices-{spell}">
        <p class="note fail-prompt">If the cast fails, choose:</p>
        <div class="fail-btns">
          <button type="button" class="btn ghost" data-testid="spell-fail-destroy-{spell}" disabled={!ready} onclick={() => onResolveFail("destroy")}>
            Destroy the spell without effect
          </button>
          <button type="button" class="btn" class:ghost={keepOff} data-testid="spell-fail-keep-{spell}" disabled={!ready || keepOff} onclick={() => onResolveFail("keep")}>
            Take 1 Wound (ignoring armour) and keep the spell
          </button>
        </div>
        {#if keepOff}
          <p class="note keep-note" data-testid="spell-fail-keep-note-{spell}">Disabled at 1 Vitality — taking a Wound would end the adventure.</p>
        {/if}
      </div>
    </div>
  {:else}
    {#if !notesOnly}
    <div class="cast-actions">
      {#if showCast}
        <button type="button" class="btn" class:ghost={castOff} data-testid="spell-cast-btn-{spell}" disabled={castOff} onclick={onCast}>{castLabel}</button>
      {/if}
      {#if spell === "flight" && ringCharges > 0 && onUseRing}
        <button type="button" class="btn" class:ghost={!ready || !ringOpen} data-testid="feather-ring-btn" disabled={!ready || !ringOpen} onclick={onUseRing}>
          Use Feather ring ({chargesText(ringCharges)})
        </button>
      {/if}
    </div>
    {/if}
    {#if active?.outcome === "destroyed"}
      <p class="note" data-testid="spell-cast-destroyed-{spell}">Cast failed ({rolled(active.roll.faces, active.roll.total)}) — {name} destroyed without effect.</p>
    {:else if active?.outcome === "kept"}
      <p class="note" data-testid="spell-cast-kept-{spell}">Cast failed ({rolled(active.roll.faces, active.roll.total)}) — took 1 Wound (ignoring armour) and kept {name}. Already tried casting here.</p>
    {:else if why}
      <p class="note" data-testid="spell-cast-why-{spell}">{why}</p>
    {/if}
  {/if}
</div>

<style>
  .spell-cast {
    margin: 10px 0;
  }
  .spell-cast.card {
    margin: 18px 0;
  }
  .cast-actions,
  .fail-btns,
  .fortune-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .cast-actions .btn,
  .fail-btns .btn,
  .fortune-row .btn {
    min-height: 44px;
  }
  .spell-dice {
    display: flex;
    gap: 12px;
    margin: 8px 0;
  }
  /* Selectable 48px dice. */
  .spell-dice :global(.die) {
    width: 48px;
    height: 48px;
    border-radius: 10px;
    padding: 6px;
  }
  .spell-dice :global(.die i) {
    width: 8px;
    height: 8px;
  }
  .fortune-row {
    margin: 8px 0;
  }
  .fail-choices {
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--line);
  }
  .fail-prompt {
    margin: 0 0 8px;
  }
  .keep-note {
    margin: 8px 0 0;
  }
</style>
