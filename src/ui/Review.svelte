<script lang="ts">
  import { untrack } from "svelte";
  import { sectionCount } from "../format/import-book";
  import { namesItem } from "../engine/armour";
  import {
    checkNotice,
    enterDoubtCount,
    enterDoubtNotice,
    enterDoubts,
    isManual,
    listLabel,
    manualNotice,
    noWayOn,
    placeFlags,
    sectionsToCheck,
    sourcePageHeading,
    stepDoubtNotice,
    stepDoubts,
    type DraftStep,
    type DraftBook,
    type DraftChoice,
    type DraftEnding,
    type DraftEnterCheck,
    type DraftSection,
  } from "../format/structure-book";
  import type { Effect, SystemDef } from "../format/types";
  import { byHandLine, firstWoundStakes } from "./wording";

  let {
    draft,
    system,
    focus,
    busy,
    onChange,
    onFocus,
    onAdd,
  }: {
    draft: DraftBook;
    system: SystemDef;
    focus: number;
    busy: boolean;
    onChange: (next: DraftBook) => void;
    onFocus: (index: number) => void;
    onAdd: () => void;
  } = $props();

  let pageIndex = $state(0);
  let testOpened = $state(false);
  let fightOpened = $state(false);
  let seenFocus = -1;

  $effect(() => {
    const index = focus;
    pageIndex = untrack(() => draft.sections)[index]?.pageIndex ?? 0;
    if (index === seenFocus) return;
    seenFocus = index;
    testOpened = false;
    fightOpened = false;
  });

  const section = $derived(draft.sections[focus] ?? draft.sections[0]);
  const page = $derived(draft.pages[pageIndex] ?? draft.pages[0]);
  const flags = $derived(section ? placeFlags(section) : undefined);
  /** P39: what each section will be: CHECK (blocks the import), Manual, an ending, back matter, or wired. */
  type Pill = "check" | "manual" | "won" | "back" | "";
  const toCheck = $derived(new Set(sectionsToCheck(draft, system)));
  const pills = $derived(
    draft.sections.map((entry): Pill => {
      if (toCheck.has(entry.number)) return "check";
      if (entry.ending === "won" && noWayOn(entry)) return "won";
      if (entry.ending === "back" && noWayOn(entry)) return "back";
      return isManual(entry) ? "manual" : "";
    }),
  );
  const manualCount = $derived(pills.filter((pill) => pill === "manual").length);
  const checkCount = $derived(pills.filter((pill) => pill === "check").length);
  const blocked = $derived(checkCount > 0);
  /** Every section that needs a decision: to check, Manual, an ending, back matter. */
  const flagged = $derived(pills.flatMap((pill, index) => (pill ? [index] : [])));
  /** P39: the last section that is not back matter. A no-way-on section there is pre-set as You won. */
  const lastPlayable = $derived(draft.sections.findLastIndex((entry) => !(entry.ending === "back" && noWayOn(entry))));
  const PILL_TEXT: Record<Exclude<Pill, "">, string> = { check: "CHECK", manual: "Manual", won: "Ending: You won", back: "Back matter" };
  const showTest = $derived(
    Boolean(
      section &&
        (testOpened || section.testLabel || section.passTo || section.failTo ||
          // P38: tests started from choices live on those choices, not in the section's test fields.
          (section.sawTest && !section.choices.some((choice) => choice.test))),
    ),
  );
  const showFight = $derived(
    Boolean(section && (fightOpened || section.sawFight || section.fightName || section.fightRounds || section.winTo || section.loseTo)),
  );

  function choose(index: number): void {
    onFocus(index);
  }

  function patch(partial: Partial<DraftSection>): void {
    onChange({
      ...draft,
      sections: draft.sections.map((entry, index) => (index === focus ? { ...entry, ...partial } : entry)),
    });
  }

  /** P40: a choice label's field grows to show its whole text, and follows the width it is given. */
  function growToFit(field: HTMLTextAreaElement, _label: string) {
    let width = -1;
    const fit = () => {
      width = field.clientWidth;
      field.style.height = "auto";
      field.style.height = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`;
    };
    // The value and the layout settle after the action runs, so fit once they have.
    const soon = () => requestAnimationFrame(fit);
    soon();
    const watch =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            if (field.clientWidth !== width) fit();
          });
    watch?.observe(field);
    return {
      update: soon,
      destroy: () => watch?.disconnect(),
    };
  }

  function patchChoice(index: number, partial: Partial<DraftChoice>): void {
    if (!section) return;
    patch({
      choices: section.choices.map((choice, choiceIndex) => (choiceIndex === index ? { ...choice, ...partial } : choice)),
    });
  }

  /** P40: why the app is not sure of each enter check on this section, read from the fields as they stand. */
  const doubts = $derived(section ? enterDoubts(section, draft) : { checks: [], order: [] });
  /** P40: the sections to check that wait only because the app is not sure how they start. */
  const doubted = $derived(
    draft.sections.filter((entry) => toCheck.has(entry.number) && !isManual(entry) && enterDoubtCount(entry, draft) > 0),
  );
  const doubtNote = $derived(
    doubted.length > 0 && doubted.length === checkCount && doubted.every((entry) => armourOnly(entry))
      ? stepDoubtNotice(doubted.length)
      : doubted.length > 0 && doubted.length === checkCount
      ? enterDoubtNotice(
          doubted.length,
          doubted.every((entry) => {
            const found = enterDoubts(entry, draft);
            return found.order.length === 0 && found.checks.flat().every((reason) => reason.startsWith("Keyword "));
          }),
        )
      : "",
  );
  /** P41: the only doubt on a section is a step the app cannot apply, such as armour damage. */
  function armourOnly(entry: DraftSection): boolean {
    const found = enterDoubts(entry, draft);
    const steps = stepDoubts(entry);
    if (found.order.length > 0 || found.checks.flat().length > 0 || steps.choices.flat().length > 0) return false;
    return entry.enterSteps.every((step, index) => step.kind === "armour" || (steps.steps[index] ?? []).length === 0);
  }
  /** P41: why the app is not sure of each step on arrival and each option's gold. */
  const stepReasons = $derived(section ? stepDoubts(section) : { steps: [], choices: [] });
  /**
   * P41: with steps on arrival, a section's one plain way on reads as "Then · Turn to → §N" in the card,
   * and is left out of Choices.
   */
  const thenIndex = $derived.by(() => {
    if (!section || section.enterSteps.length === 0 || section.choices.length !== 1) return -1;
    if (section.testLabel || section.sawTest || section.sawFight) return -1;
    const only = section.choices[0];
    return only && !only.test && !only.keyword && only.gold === undefined && !only.failOnly && !only.allFailed ? 0 : -1;
  });
  /** P41: the words before a step's field. */
  function stepLead(step: DraftStep): string {
    if (step.kind === "talent") return "Change Talent";
    if (step.kind === "vitality") return "Change Vitality";
    if (step.kind === "addItem") return "Add item";
    if (step.kind === "removeItem") return "Remove item";
    if (step.kind === "armour") return "Armour";
    const pays = /^\s*[−-]/.test(step.amount);
    if (step.ifSurvive) return pays ? "If you survive, pay gold" : "If you survive, add gold";
    return pays ? "Pay gold" : "Add gold";
  }
  /** P42: a test result's step as one read-only line, as an arrival step reads: "Change Talent − 1". */
  function resultStep(effect: Effect): string {
    const amount = (by: number) => (by < 0 ? `− ${Math.abs(by)}` : `+ ${by}`);
    if (effect.op === "adjustStat") {
      const label = system.stats.find((stat) => stat.id === effect.stat)?.label ?? effect.stat;
      return `Change ${label} ${amount(effect.by)}`;
    }
    if (effect.op === "adjustGold") return effect.by < 0 ? `Pay gold ${Math.abs(effect.by)}` : `Add gold ${effect.by}`;
    if (effect.op === "gainKeyword") return `Gain the keyword ${effect.label}`;
    if (effect.op === "tick") return "Tick the box";
    if (effect.op === "addItem") return `Add item ${effect.label}`;
    // P43: a Wound is its own step.
    if (effect.op === "wound") return `Take ${effect.count} ${effect.count === 1 ? "Wound" : "Wounds"}${effect.ignoresArmour ? ", ignoring armour" : ""}`;
    if (effect.op === "lasting") return `Change Talent ${amount(effect.by)} ${effect.label}${Array.isArray(effect.endsAt) ? ` (§${effect.endsAt.join(", §")})` : ""}`;
    return "Remove item";
  }
  /** P43: what the converter wired that the review shows read-only: one plain line each. */
  function moreLines(entry: DraftSection): string[] {
    const more = entry.more;
    if (!more) return [];
    const lines: string[] = [];
    const statName = (id: string) => system.stats.find((stat) => stat.id === id)?.label ?? id;
    for (const effect of more.enter ?? []) {
      if (effect.op === "restoreMax") lines.push(`On arrival: ${statName(effect.stat)} to its maximum.`);
      else if (effect.op === "armourRepair") lines.push("On arrival: armour repaired.");
      else if (effect.op === "lasting") {
        // Follow-up 2: a change that lasts while an item is used starts with that item's Take.
        const row = effect.endsAt === "manual" ? more.items?.takes.find((take) => namesItem(effect.item, take.item.label)) : undefined;
        lines.push(row ? `On taking the ${effect.item}: ${resultStep(effect)}.` : `On arrival: ${resultStep(effect)}.`);
      }
    }
    for (const offer of more.offers ?? []) {
      const repair = offer.effects.find((effect) => effect.op === "armourRepair");
      const only = repair?.op === "armourRepair" && repair.only ? ` (${repair.only.map((kind) => kind.charAt(0).toUpperCase() + kind.slice(1)).join(" or ")})` : "";
      lines.push(`Pay here: ${offer.label}${only}, ${offer.price > 0 ? `${offer.price} gold` : "free"}.`);
    }
    const test = more.onWound?.test;
    if (test) lines.push(`After each Wound in the fight: ${test.label.replace(/ for this Wound$/, "")}; a fail takes ${test.failure.map((effect) => resultStep(effect)).join(", ")}.`);
    if (more.onWound?.turnTo) lines.push(`The first Wound ends the fight: §${more.onWound.turnTo}.`);
    if (more.series) lines.push(`${more.series.label}: ${more.series.woundsByFails.join(", ")} Wounds by fails${more.series.ignoresArmour ? ", ignoring armour" : ""}.`);
    const cast = more.castInstead ?? more.series?.canCast;
    if (cast) lines.push(`Spell box: ${cast.label}`);
    // P44: what the item reader read, one plain line each.
    const items = more.items;
    if (items) {
      for (const offer of items.buys) lines.push(`Buy here: ${offer.label}, ${offer.price} gold${offer.repeat ? ", repeatable" : ""}.`);
      if (items.sells) lines.push("Treasure sells here at its stated value.");
      for (const take of items.takes) {
        const tags = [take.item.treasure !== undefined ? `treasure, ${take.item.treasure} gold` : "", take.item.heavy ? "heavy" : ""].filter(Boolean).join(", ");
        lines.push(`Items here: ${take.item.label}${tags ? ` (${tags})` : ""}, ${take.required ? "required Take" : "optional Take"}.`);
      }
      if (items.probable) lines.push("Unsure: read from “you find” with no “take”, so taken as given.");
      for (const loss of items.losses) if (loss.op === "removeItem") lines.push(`On arrival: ${loss.id === "ration" ? "rations" : loss.id.replace(/-/g, " ")} removed.`);
      if (items.loseEither) lines.push(`On arrival: lose one, ${items.loseEither.join(" or ")}.`);
      for (const route of items.routes) lines.push(`Item route to §${route.to}: ${route.when.op === "not" ? "when you don't hold it" : "needs what it names"}.`);
      if (items.eat) lines.push("Eat here: one ration for 1 Vitality.");
      if (items.meal) lines.push("On arrival: a ration eaten, or Talent −1 with none.");
      if (items.weaponLost) lines.push("On arrival: the weapon is lost; fights at −1 until a weapon is on the sheet.");
      if (items.unarmed) lines.push("The fight already counts having no weapon.");
      if (items.perHeavy) lines.push("Test: −1 for each heavy item; a fail costs 1 Vitality per number above.");
      if (items.obstacle) lines.push(`${items.obstacle.label}: spell box, ${items.obstacle.test.label}, else the fight.`);
      if (items.rope) lines.push("A rope drags the heavy find.");
      if (items.pickUp) lines.push("Pick up again here.");
      if (items.spells) lines.push("Spell items here are not read.");
    }
    return lines;
  }
  const STEP_UNIT: Record<DraftStep["kind"], string> = { talent: "Talent", vitality: "Vitality", gold: "gold", addItem: "", removeItem: "", armour: "", keyword: "" };

  function patchStep(index: number, partial: Partial<DraftStep>): void {
    if (!section) return;
    patch({ enterSteps: section.enterSteps.map((step, stepIndex) => (stepIndex === index ? { ...step, ...partial } : step)) });
  }

  /** P40: the words before each check's fields, as the book prints the check. */
  function checkLead(check: DraftEnterCheck, index: number): string {
    if (check.when === "keyword") return index === 0 ? "If you have the keyword" : "If not, and you have the keyword";
    if (check.when === "box") return index === 0 ? "If the box is ticked" : "If not, and the box is ticked";
    if (check.when === "boxKeyword") return "If the box is ticked and you have the keyword";
    return "If the box is ticked and you don't have the keyword";
  }

  function patchCheck(index: number, partial: Partial<DraftEnterCheck>): void {
    if (!section) return;
    patch({ enterChecks: section.enterChecks.map((check, checkIndex) => (checkIndex === index ? { ...check, ...partial } : check)) });
  }

  function setEnding(ending: DraftEnding): void {
    patch({ ending });
  }

  function moveFlagged(direction: -1 | 1): void {
    const earlier = flagged.filter((index) => (direction < 0 ? index < focus : index > focus));
    const next = direction < 0 ? earlier[earlier.length - 1] : earlier[0];
    if (next !== undefined) choose(next);
  }
</script>

{#snippet pill(kind: Pill, testid: string)}
  {#if kind === "check"}
    <span class="check-mark" data-testid={testid}>CHECK</span>
  {:else if kind}
    <span class="pill {kind}" data-testid={testid}>{PILL_TEXT[kind]}</span>
  {/if}
{/snippet}

{#snippet fieldFlags(messages: string[])}
  {#each messages as flag (flag)}
    {#if section && !section.checked}
      <p class="flag-msg" data-testid="review-reason">{flag}</p>
    {/if}
  {/each}
{/snippet}

<div class="review-area" data-testid="review">
  <div class="card checklist" data-testid="review-checklist">
    <div class="review-tally" data-testid="review-tally">
      <span>{sectionCount(draft.sections.length)}</span>
      <span data-testid="review-manual">{manualCount} play manually</span>
      <span data-testid="review-still">{checkCount} to check</span>
    </div>
    {#if flagged.length > 0}
      <div class="flag-list" role="group" aria-label="Sections that need a decision" data-testid="review-flagged">
        {#each flagged as index (index)}
          {@const entry = draft.sections[index]}
          {#if entry}
            <button type="button" class="section-row" data-testid="review-flagged-{index}" onclick={() => choose(index)}>
              <span class="section-lead">{listLabel(entry.number, entry.passage)}</span>
              {@render pill(pills[index] ?? "", `review-flagged-pill-${index}`)}
            </button>
          {/if}
        {/each}
      </div>
    {/if}
    <div class="review-actions">
      <button type="button" class="btn ghost" data-testid="review-prev-flagged" disabled={!flagged.some((index) => index < focus)} onclick={() => moveFlagged(-1)}>
        Previous flagged
      </button>
      <button type="button" class="btn ghost" data-testid="review-next-flagged" disabled={!flagged.some((index) => index > focus)} onclick={() => moveFlagged(1)}>
        Next flagged
      </button>
      <button type="button" class="btn ghost" data-testid="review-mark" onclick={() => patch({ checked: true })}>Mark as checked</button>
      <button type="button" class="btn add-lib" data-testid="review-add" disabled={blocked || busy} onclick={onAdd}>Add to library</button>
    </div>
    {#if blocked}
      <p class="note" data-testid="review-unavailable">{doubtNote || checkNotice(checkCount)}</p>
    {/if}
    {#if manualCount > 0}
      <p class="note" data-testid="review-manual-note">{manualNotice(manualCount)}</p>
    {/if}
  </div>
  <div class="review" data-testid="review-columns">
    <div class="card" role="region" data-testid="review-list" aria-label="Sections">
      <p class="all-label">All sections</p>
      <div class="section-list">
        {#each draft.sections as entry, index (index)}
          <button
            type="button"
            class="section-row"
            data-testid="review-section-{index}"
            aria-current={index === focus ? "true" : undefined}
            onclick={() => choose(index)}
          >
            <span class="section-lead">{listLabel(entry.number, entry.passage)}</span>
            {@render pill(pills[index] ?? "", `review-flag-${index}`)}
          </button>
        {/each}
      </div>
    </div>
    <div class="card" data-testid="review-source">
      <h2 data-testid="review-page-ref">{page ? sourcePageHeading(page.ref, draft.source) : ""}</h2>
      <pre class="source-text">{page?.text}</pre>
      <div class="library-actions">
        <button type="button" class="btn ghost" data-testid="review-prev-page" disabled={pageIndex <= 0} onclick={() => (pageIndex -= 1)}>
          Previous page
        </button>
        <button
          type="button"
          class="btn ghost"
          data-testid="review-next-page"
          disabled={pageIndex >= draft.pages.length - 1}
          onclick={() => (pageIndex += 1)}
        >
          Next page
        </button>
      </div>
    </div>
    {#if section && flags}
      <div class="card" data-testid="review-editor">
        <label>Section number <input data-testid="review-number" value={section.number} oninput={(event) => patch({ number: event.currentTarget.value })} /></label>
        {@render fieldFlags(flags.number)}
        <label>Title <input data-testid="review-title" value={section.title} oninput={(event) => patch({ title: event.currentTarget.value })} /></label>
        <label>Passage <textarea data-testid="review-passage" rows="5" value={section.passage} oninput={(event) => patch({ passage: event.currentTarget.value })}></textarea></label>
        {@render fieldFlags(flags.passage)}
        {#if noWayOn(section) && section.ending !== "back"}
          <!-- P39: a section with no way on is an ending, or plays manually. -->
          <fieldset class="endsel" data-testid="review-ending">
            <legend>§{section.number} · How this section ends</legend>
            <label>
              <input type="radio" name="ending-{focus}" data-testid="review-ending-won" checked={section.ending === "won"} onchange={() => setEnding("won")} />
              You won (no way on; the adventure ends here)
            </label>
            <label>
              <input type="radio" name="ending-{focus}" data-testid="review-ending-none" checked={section.ending !== "won"} onchange={() => setEnding("")} />
              Not an ending (play it manually)
            </label>
            {#if focus === lastPlayable && section.ending === "won"}
              <p class="note" data-testid="review-ending-note">Pre-set because §{section.number} is the last playable section and has no way on. Back matter is never played.</p>
            {/if}
          </fieldset>
        {:else if section.ending === "back" && noWayOn(section)}
          <p class="note" data-testid="review-back-matter">Back matter: kept, never offered as a choice and never played.</p>
        {/if}
        {#if section.enterChecks.length > 0 || section.enterSteps.length > 0}
          <!-- P40: the checks made on arrival, in the order the book prints them. The order is fixed. -->
          <fieldset class="endsel starts" data-testid="review-starts">
            <legend>§{section.number} · How this section starts</legend>
            {#if section.enterChecks.length > 0}
            <ol class="start-checks">
              {#each section.enterChecks as check, index (index)}
                <li data-testid="review-start-{index}">
                  <span class="n" aria-hidden="true">{index + 1}</span>
                  <span class="if" data-testid="review-start-lead-{index}">{checkLead(check, index)}</span>
                  <span class="start-fields">
                    {#if check.when === "box" || check.when === "boxKeyword"}
                      <input
                        data-testid="review-start-box-{index}"
                        aria-label="Box"
                        value={section.boxName}
                        oninput={(event) => patch({ boxName: event.currentTarget.value })}
                      />
                    {/if}
                    {#if check.when !== "box"}
                      <input
                        data-testid="review-start-keyword-{index}"
                        aria-label="Keyword"
                        value={check.keyword}
                        oninput={(event) => patchCheck(index, { keyword: event.currentTarget.value })}
                      />
                    {/if}
                  </span>
                  <span class="dest-field">
                    <span aria-hidden="true">→ §</span>
                    <input
                      data-testid="review-start-to-{index}"
                      aria-label={`→ §${check.to}`}
                      value={check.to}
                      oninput={(event) => patchCheck(index, { to: event.currentTarget.value })}
                    />
                  </span>
                  {#if !section.checked}
                    {#each [...(doubts.checks[index] ?? []), ...(flags.enter[index] ?? [])] as reason (reason)}
                      <p class="flag-msg" data-testid="review-start-reason-{index}">{reason}</p>
                    {/each}
                  {/if}
                </li>
              {/each}
              <li class="other">
                <span class="n" aria-hidden="true">{section.enterChecks.length + 1}</span>
                <span class="if">Otherwise</span>
                <select
                  class="otherwise"
                  data-testid="review-start-otherwise"
                  aria-label="If no check holds"
                  value={section.enterTick ? "tick" : "read"}
                  onchange={(event) => patch({ enterTick: event.currentTarget.value === "tick" })}
                >
                  <option value="read">read on</option>
                  <option value="tick">tick the box and read on</option>
                </select>
              </li>
            </ol>
            {/if}
            {#if section.enterSteps.length > 0}
              <!-- P41: the steps on arrival, in printed order, each editable. They apply only when no check holds. -->
              {@const first = section.enterChecks.length > 0 ? section.enterChecks.length + 2 : 1}
              <p class="start-group" data-testid="review-steps-lead">On arrival</p>
              <ol class="start-checks" data-testid="review-steps">
                {#each section.enterSteps as step, index (index)}
                  <li data-testid="review-step-{index}" data-kind={step.kind}>
                    <span class="n" aria-hidden="true">{first + index}</span>
                    <span class="if" data-testid="review-step-lead-{index}">{stepLead(step)}</span>
                    <span class="start-fields">
                      {#if step.kind === "talent" || step.kind === "vitality" || step.kind === "gold"}
                        <input
                          class="step-amount"
                          data-testid="review-step-amount-{index}"
                          aria-label={stepLead(step)}
                          value={step.amount}
                          oninput={(event) => patchStep(index, { amount: event.currentTarget.value })}
                        />
                      {:else}
                        <input
                          data-testid="review-step-label-{index}"
                          aria-label={stepLead(step)}
                          value={step.label}
                          oninput={(event) => patchStep(index, { label: event.currentTarget.value })}
                        />
                      {/if}
                    </span>
                    {#if STEP_UNIT[step.kind]}
                      <span class="step-unit" aria-hidden="true">{STEP_UNIT[step.kind]}</span>
                    {/if}
                    {#if !section.checked}
                      {#each stepReasons.steps[index] ?? [] as reason (reason)}
                        <p class="flag-msg" data-testid="review-step-reason-{index}">{reason}</p>
                      {/each}
                    {/if}
                  </li>
                {/each}
              </ol>
              {#if thenIndex >= 0}
                {@const then = section.choices[thenIndex]}
                {#if then}
                  <p class="start-group">Then</p>
                  <ol class="start-checks">
                    <li data-testid="review-then">
                      <span class="n" aria-hidden="true">{first + section.enterSteps.length}</span>
                      <span class="if">Turn to</span>
                      <span class="dest-field">
                        <span aria-hidden="true">→ §</span>
                        <input
                          data-testid="review-then-to"
                          aria-label={`→ §${then.to}`}
                          value={then.to}
                          oninput={(event) => patchChoice(thenIndex, { to: event.currentTarget.value })}
                        />
                      </span>
                    </li>
                  </ol>
                {/if}
              {/if}
            {/if}
            {#if !section.checked}
              {#each doubts.order as reason (reason)}
                <p class="flag-msg" data-testid="review-start-order">{reason}</p>
              {/each}
            {/if}
          </fieldset>
        {/if}
        {#if section.byHand && !isManual(section)}
          <!-- P42: read-only. Not a step the app applies, not a CHECK. -->
          <p class="note" data-testid="review-not-applied">{byHandLine(section.byHand, "Talent")}</p>
        {/if}
        {#if !isManual(section)}
          <!-- P43: read-only. Wired, not a CHECK. -->
          {#each moreLines(section) as line, index (index)}
            <p class="note" data-testid="review-more-{index}">{line}</p>
          {/each}
        {/if}
        <p class="field-label">Choices</p>
        {@render fieldFlags(flags.other)}
        {#each section.choices as choice, index (index)}
          {#if index !== thenIndex}
          <div class="choice-block">
            <div class="choice-edit">
              <!-- P40: a long label wraps onto more lines instead of clipping; it stays one line of text. -->
              <textarea
                class="choice-text"
                rows="1"
                data-testid="review-choice-label-{index}"
                value={choice.label}
                use:growToFit={choice.label}
                onkeydown={(event) => {
                  if (event.key === "Enter") event.preventDefault();
                }}
                oninput={(event) => {
                  const field = event.currentTarget;
                  if (/[\r\n]/.test(field.value)) field.value = field.value.replace(/\s*[\r\n]+\s*/g, " ");
                  patchChoice(index, { label: field.value });
                }}
              ></textarea>
              <div class="dest-field">
                <span aria-hidden="true">→ §</span>
                <input
                  data-testid="review-choice-to-{index}"
                  aria-label={`→ §${choice.to}`}
                  value={choice.to}
                  oninput={(event) => patchChoice(index, { to: event.currentTarget.value })}
                />
              </div>
            </div>
            {#if showTest}
              <!-- P32: a choice beside a test can be open only after a failed test. -->
              <label class="fail-only">
                <input
                  type="checkbox"
                  data-testid="review-choice-fail-only-{index}"
                  checked={Boolean(choice.failOnly)}
                  onchange={(event) => patchChoice(index, { failOnly: event.currentTarget.checked })}
                />
                Only if the test fails
              </label>
            {/if}
            {#if choice.test}
              <!-- P38: this option starts its own test; → § above is where a pass turns. -->
              <p class="note" data-testid="review-choice-test-{index}">
                Starts a test: {choice.test.label}. Pass → §{choice.to}{choice.test.failTo ? `, fail → §${choice.test.failTo}` : ", a fail stays here"}.
              </p>
            {:else if choice.allFailed}
              <p class="note" data-testid="review-choice-all-failed-{index}">Open only after every test on this section has failed.</p>
            {/if}
            {#if choice.gold !== undefined}
              <!-- P41: the option asks for gold; it stays muted in play until the pouch holds it. -->
              <label class="needs-gold">
                Needs gold
                <input
                  data-testid="review-choice-gold-{index}"
                  inputmode="numeric"
                  value={choice.gold}
                  oninput={(event) => patchChoice(index, { gold: event.currentTarget.value })}
                />
              </label>
              {#if !section.checked}
                {#each stepReasons.choices[index] ?? [] as reason (reason)}
                  <p class="flag-msg" data-testid="review-choice-gold-reason-{index}">{reason}</p>
                {/each}
              {/if}
            {/if}
            {@render fieldFlags(flags.choices[index] ?? [])}
          </div>
          {/if}
        {/each}
        <button
          type="button"
          class="btn ghost"
          data-testid="review-add-choice"
          onclick={() => patch({ choices: [...section.choices, { label: "", to: "" }] })}
        >
          Add a missed choice
        </button>
        <div class="mech">
          <p class="field-label">Test</p>
          {#if showTest}
            {@render fieldFlags(flags.test)}
            <div class="dest-field named">
              <span>Pass → §</span>
              <input
                data-testid="review-pass"
                aria-label={`Pass → §${section.passTo}`}
                value={section.passTo}
                oninput={(event) => patch({ passTo: event.currentTarget.value })}
              />
            </div>
            {@render fieldFlags(flags.pass)}
            <div class="dest-field named">
              <span>Fail → §</span>
              <input
                data-testid="review-fail"
                aria-label={`Fail → §${section.failTo}`}
                value={section.failTo}
                oninput={(event) => patch({ failTo: event.currentTarget.value })}
              />
            </div>
            {@render fieldFlags(flags.fail)}
            {#each [{ head: "If you pass", effects: section.passEffects, key: "pass" }, { head: "If you fail", effects: section.failEffects, key: "fail" }] as result (result.key)}
              {#if result.effects.length > 0}
                <!-- P42: a result's steps, read-only, also when the result turns away. -->
                <p class="start-group" data-testid="review-{result.key}-lead">{result.head}</p>
                <ol class="start-checks result-steps" data-testid="review-{result.key}-steps">
                  {#each result.effects as effect, index (index)}
                    <li><span class="n" aria-hidden="true">{index + 1}</span><span class="if">{resultStep(effect)}</span></li>
                  {/each}
                </ol>
              {/if}
            {/each}
          {:else}
            <p data-testid="review-test-none">None on this section.</p>
            <button type="button" class="btn ghost" data-testid="review-add-test" onclick={() => (testOpened = true)}>Add a test</button>
          {/if}
        </div>
        <div class="mech">
          <p class="field-label">Fight</p>
          {#if showFight}
            {@render fieldFlags(flags.fight)}
            <label>Fight <input data-testid="review-fight" value={section.fightName} oninput={(event) => patch({ fightName: event.currentTarget.value })} /></label>
            <label>Rounds <input data-testid="review-rounds" value={section.fightRounds} oninput={(event) => patch({ fightRounds: event.currentTarget.value })} /></label>
            <label>Penalty <input data-testid="review-penalty" value={section.fightPenalty} oninput={(event) => patch({ fightPenalty: event.currentTarget.value })} /></label>
            <div class="dest-field named">
              <span>Win → §</span>
              <input
                data-testid="review-win"
                aria-label={`Win → §${section.winTo}`}
                value={section.winTo}
                oninput={(event) => patch({ winTo: event.currentTarget.value })}
              />
            </div>
            {@render fieldFlags(flags.win)}
            <div class="dest-field named">
              <span>Lose → §</span>
              <input
                data-testid="review-lose"
                aria-label={`Lose → §${section.loseTo}`}
                value={section.loseTo}
                oninput={(event) => patch({ loseTo: event.currentTarget.value })}
              />
            </div>
            {@render fieldFlags(flags.lose)}
            {#if section.firstWound !== undefined && section.firstWound < 0}
              <!-- P42: read-only, as on the fight card before any Wound. -->
              <p class="note" data-testid="review-first-wound">{firstWoundStakes(section.firstWound)}</p>
            {/if}
          {:else}
            <p data-testid="review-fight-none">None on this section.</p>
            <button type="button" class="btn ghost" data-testid="review-add-fight" onclick={() => (fightOpened = true)}>Add a fight</button>
          {/if}
        </div>
      </div>
    {/if}
  </div>
</div>
