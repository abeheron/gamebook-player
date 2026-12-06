<script lang="ts">
  import { untrack } from "svelte";
  import { sectionCount } from "../format/import-book";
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
    type DraftBook,
    type DraftChoice,
    type DraftEnding,
    type DraftEnterCheck,
    type DraftSection,
  } from "../format/structure-book";
  import type { SystemDef } from "../format/types";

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
    doubted.length > 0 && doubted.length === checkCount
      ? enterDoubtNotice(
          doubted.length,
          doubted.every((entry) => {
            const found = enterDoubts(entry, draft);
            return found.order.length === 0 && found.checks.flat().every((reason) => reason.startsWith("Keyword "));
          }),
        )
      : "",
  );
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
        {#if section.enterChecks.length > 0}
          <!-- P40: the checks made on arrival, in the order the book prints them. The order is fixed. -->
          <fieldset class="endsel starts" data-testid="review-starts">
            <legend>§{section.number} · How this section starts</legend>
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
            {#if !section.checked}
              {#each doubts.order as reason (reason)}
                <p class="flag-msg" data-testid="review-start-order">{reason}</p>
              {/each}
            {/if}
          </fieldset>
        {/if}
        <p class="field-label">Choices</p>
        {@render fieldFlags(flags.other)}
        {#each section.choices as choice, index (index)}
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
            {@render fieldFlags(flags.choices[index] ?? [])}
          </div>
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
          {:else}
            <p data-testid="review-fight-none">None on this section.</p>
            <button type="button" class="btn ghost" data-testid="review-add-fight" onclick={() => (fightOpened = true)}>Add a fight</button>
          {/if}
        </div>
      </div>
    {/if}
  </div>
</div>
