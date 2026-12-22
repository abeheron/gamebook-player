<script lang="ts">
  import type { ArmourKind, GameState, SystemDef } from "../format/types";
  import TickBox from "./TickBox.svelte";
  import Reason from "./Reason.svelte";
  import { ARMOUR_KINDS, ARMOUR_LABEL, ARMOUR_RATING, effectiveStat, lastingOn, namesItem } from "../engine/armour";
  import { armourRow, assaultTotal, lastingName, lastingWhen, tickText, weaponSummary } from "./wording";
  import { countLabel, heavyCount, heavyLimit, treasureHeld, weaponInUse } from "../engine/items";
  import { heavyLine, HELD_NOTE, treasureLine, weightTag } from "./items-wording";
  import { isSpellItem } from "../engine/spells";
  import SpellCast from "./SpellCast.svelte";
  import { chargesText, type SpellCastView } from "./spell-view";

  let {
    system,
    state,
    brief = false,
    multi = new Set<string>(),
    onArmour,
    armourLocked = "",
    onLasting,
    onUseWeapon,
    heal = null,
    ready = true,
  }: {
    /** P49: the Heal spell's Cast beside it, its reason when disabled, and this visit's cast. */
    heal?: SpellCastView | null;
    ready?: boolean;
    /** P44: another weapon on the sheet becomes the one in use. */
    onUseWeapon?: (id: string) => void;
    /** P43, Full sheet: sets the armour worn. */
    onArmour?: (kind: ArmourKind | null) => void;
    /** P43: why the armour can't change now. Empty when it can. */
    armourLocked?: string;
    /** P43: puts a lasting change's item away, or uses it again. */
    onLasting?: (id: string, off: boolean) => void;
    system: SystemDef;
    state: GameState;
    brief?: boolean;
    /** P40: boxes that can be ticked more than once. Only these show a count. */
    multi?: ReadonlySet<string>;
  } = $props();

  const treasure = $derived(treasureHeld(state));
  const plainItems = $derived(state.items.filter((item) => item.treasure === undefined && !item.weapon && !isSpellItem(item)));
  /** P49: spells are listed under Spells, not Items. */
  const spells = $derived(state.items.filter((item) => isSpellItem(item)));
  const healPending = $derived(heal?.active?.outcome === "pending");
  const spareWeapons = $derived(state.items.filter((item) => item.weapon && item.id !== state.wielding));

  function skillLabel(id: string): string {
    return system.skills.find((skill) => skill.id === id)?.label ?? id;
  }

  function statName(id: string): string {
    return system.stats.find((stat) => stat.id === id)?.label ?? id;
  }

  function signedBy(by: number): string {
    return by > 0 ? `+${by}` : `−${Math.abs(by)}`;
  }

  /** P43: the stat as tests use it, with lasting changes in effect. */
  function shown(id: string): number {
    return effectiveStat(system, state, id);
  }

  const lasting = $derived(state.lasting ?? []);
  const armour = $derived(state.armour ?? null);
</script>

<div class="sheet card" data-testid="sheet">
  {#if brief}
    <h2>Character</h2>
  {/if}
  <p class="note">Numbers and maxima are this sample's. Stat names are from GNAT. One Fortune rerolls one selected die. Fortune does not rise above 3.</p>
  <div class="statline">
    {#each system.stats as stat (stat.id)}
      {@const value = state.stats[stat.id] ?? 0}
      {#if stat.id === system.fortuneStat}
        <div class="stat fortune" role="group" aria-label="{stat.label} {value} of {stat.max}" data-testid="sheet-fortune">
          <span aria-hidden="true">{stat.label}</span>
          <span class="fortune-figure" aria-hidden="true">
            <b data-testid="sheet-stat-{stat.id}">{value}</b> <span class="max">/ {stat.max}</span>
          </span>
          <span class="fortune-pips" aria-hidden="true">
            {#each Array.from({ length: stat.max }, (_, index) => index) as index (index)}
              <i class:on={index < value} data-testid="fortune-pip"></i>
            {/each}
          </span>
        </div>

      {:else}
        <div class="stat">
          <span>{stat.label}</span>
          <b data-testid="sheet-stat-{stat.id}">{shown(stat.id)}</b>
        </div>

      {/if}
    {/each}
  </div>

  {#each system.stats as stat (stat.id)}
    {@const by = lastingOn(lasting, stat.id)}
    {#if by !== 0}
      {@const reasons = lasting.filter((entry) => entry.stat === stat.id && !entry.off)}
      <p class="note lasting-note" data-testid="sheet-lasting-{stat.id}">
        {stat.label} {shown(stat.id)}, and {state.stats[stat.id] ?? 0}, {reasons.map((entry) => `${signedBy(entry.by)} ${entry.label}`).join(", ")}.
      </p>
    {/if}
  {/each}
  <h2>Skills</h2>
  {#if state.skills.length === 0}
    <p>None.</p>
  {:else}
    <ul class="plain">
      {#each state.skills as skill (skill.id)}
        <li data-testid="sheet-skill-{skill.id}">{skillLabel(skill.id)} +{skill.bonus}</li>
      {/each}
    </ul>
  {/if}
  <h2>Weapon</h2>
  <p data-testid="sheet-weapon">{weaponInUse(state) ? `${weaponInUse(state)}${state.wielding ? ` (${weaponSummary(state.weapon, false).toLowerCase()})` : ""}${state.shield ? " + shield" : ""}` : weaponSummary(null, state.shield)}</p>
  {#if spareWeapons.length > 0}
    <ul class="plain spare-weapons" data-testid="sheet-spare-weapons">
      {#each spareWeapons as item (item.id)}
        <li data-testid="sheet-spare-{item.id}">
          <span>{item.label}</span>
          {#if onUseWeapon}
            <button type="button" class="btn ghost use-weapon" data-testid="use-weapon-{item.id}" onclick={() => onUseWeapon?.(item.id)}>Use this weapon</button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  <h2>Armour</h2>
  {#if armour}
    <p data-testid="sheet-armour"><Reason reason={armourRow(ARMOUR_LABEL[armour.kind], armour.left, ARMOUR_RATING[armour.kind])} /></p>
  {:else}
    <p data-testid="sheet-armour">None.</p>
  {/if}
  {#if onArmour}
    <div class="seg armour-seg" role="group" aria-label="Armour worn" data-testid="armour-set">
      <button type="button" data-testid="armour-none" aria-pressed={armour === null} disabled={Boolean(armourLocked)} onclick={() => onArmour?.(null)}>None</button>
      {#each ARMOUR_KINDS as kind (kind)}
        <button type="button" data-testid="armour-{kind}" aria-pressed={armour?.kind === kind} disabled={Boolean(armourLocked)} onclick={() => onArmour?.(kind)}>{ARMOUR_LABEL[kind]}</button>
      {/each}
    </div>

    <p class="note" data-testid="armour-note">{armourLocked || "Set the armour you wear. New armour has all its protection; shops in the text are not read."}</p>
  {/if}
  {#if lasting.length > 0}
    <h2>In effect</h2>
    <ul class="plain in-effect" data-testid="in-effect">
      {#each lasting as entry (entry.id)}
        <li data-testid="in-effect-{entry.id}">
          <span class="nm"><strong>{lastingName(statName(entry.stat), entry.by)}</strong>{entry.off ? " (put away)" : ""}</span>
          <span class="when">{lastingWhen(entry.label, entry.endsAt)}</span>
          {#if entry.endsAt === "manual" && entry.item && onLasting}
            <button type="button" class="btn ghost lasting-btn" data-testid="lasting-{entry.id}" onclick={() => onLasting?.(entry.id, !entry.off)}>
              {entry.off ? `Use the ${entry.item} again` : `Put the ${entry.item} away`}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if state.assaultValue !== null}
    <!-- P50: the assault value, once the assault has set it. Plain text. -->
    <h2>Assault value</h2>
    <p data-testid="sheet-assault">{assaultTotal(state.assaultValue)}</p>
  {/if}
  <h2>Coin pouch</h2>
  <p data-testid="sheet-gold">{state.gold} gp</p>
  <h2>Items</h2>
  <p class="heavy-count" data-testid="sheet-heavy"><Reason reason={heavyLine(heavyCount(state), heavyLimit(system, state))} /></p>
  {#if plainItems.length === 0}
    <p>None.</p>
  {:else}
    <ul class="plain">
      {#each plainItems as item (item.id)}
        <li data-testid="sheet-item-{item.id}">{countLabel(item)}{#if item.charges !== undefined && item.charges > 0}{" "}<span class="tag" data-testid="sheet-item-{item.id}-charges">({chargesText(item.charges)})</span>{/if}{#if weightTag(item.heavy ?? 0)}<span class="tag">{" · "}{weightTag(item.heavy ?? 0)}</span>{/if}{#if item.held}<span class="held-note"> {HELD_NOTE}</span>{/if}{#each lasting.filter((entry) => namesItem(entry.item, item.label)) as entry (entry.id)}<span class="tag" data-testid="sheet-item-{item.id}-lasting">{" · "}{entry.off ? "put away" : `${statName(entry.stat)} ${signedBy(entry.by)} while you use it`}</span>{/each}</li>
      {/each}
    </ul>
  {/if}
  {#if treasure.length > 0}
    <p data-testid="sheet-treasure">{treasureLine(treasure)}</p>
  {/if}
  {#if state.drops.length > 0}
    <p class="note" data-testid="sheet-dropped">Dropped: {state.drops.map((drop) => drop.item.label).join(", ")}</p>
  {/if}
  <h2>Spells</h2>
  {#if spells.length === 0}
    <p data-testid="sheet-spells-none">None.</p>
  {:else}
    <ul class="plain spell-list" data-testid="sheet-spells">
      {#each spells as item (item.id)}
        <li data-testid="sheet-item-{item.id}">
          <span class="spell-row">
            <span>{countLabel(item)}</span>
            {#if item.id === "heal-spell" && heal && !healPending}
              {@const off = !ready || Boolean(heal.why) || Boolean(heal.locked)}
              <button type="button" class="btn ghost cast-heal" data-testid="sheet-cast-heal" disabled={off} onclick={heal.onCast}>Cast</button>
            {/if}
          </span>
          {#if item.id === "heal-spell" && heal?.why && !healPending}
            <span class="note spell-why" data-testid="sheet-heal-why">{heal.why}</span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if heal?.active}
    <SpellCast {...heal} why="" {ready} notesOnly />
  {/if}
  <h2>Keywords</h2>
  {#if state.keywords.length === 0}
    <p>None.</p>
  {:else}
    <ul class="plain">
      {#each state.keywords as keyword (keyword.id)}
        <li data-testid="sheet-keyword-{keyword.id}">{keyword.label}</li>
      {/each}
    </ul>
  {/if}
  <h2>Ticks</h2>
  {#if Object.keys(state.ticks).length === 0}
    <p>None.</p>
  {:else}
    <ul class="plain ticks">
      {#each Object.entries(state.ticks) as [id, tick] (id)}
        <li>
          <TickBox small ticked={tick.count > 0} label={tick.label} />
          <span data-testid="sheet-tick-{id}">{tickText(tick.label, tick.count, multi.has(id))}</span>
        </li>
      {/each}
    </ul>
  {/if}
  {#if !brief}
    <p class="note" data-testid="sheet-missing">This book does not define titles.</p>
    <p class="attribution">{system.attribution}</p>
  {/if}
</div>

<style>
  .lasting-note {
    margin: 4px 0 0;
  }
  .in-effect li {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-bottom: 8px;
  }
  .in-effect .when {
    font-size: 13px;
    color: var(--muted);
  }
  .nm {
    white-space: nowrap;
  }
  .lasting-btn {
    min-height: 44px;
    align-self: flex-start;
    margin-top: 4px;
  }
  .spare-weapons li {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .use-weapon {
    min-height: 44px;
  }
  .tag,
  .held-note {
    color: var(--muted);
    font-size: 13px;
  }
  .armour-seg {
    flex-wrap: wrap;
    margin: 6px 0 4px;
  }
  .armour-seg button {
    min-height: 44px;
  }
  .spell-list li + li {
    margin-top: 6px;
  }
  .spell-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .cast-heal {
    min-height: 44px;
  }
  .spell-why {
    display: block;
    margin-top: 2px;
  }
</style>
