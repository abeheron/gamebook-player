<script lang="ts">
  let {
    happened,
    ready,
    onNewGame,
    onLibrary,
  }: {
    /** "You completed the adventure at §260." */
    happened: string;
    ready: boolean;
    onNewGame: () => void;
    onLibrary: () => void;
  } = $props();

  /** Seven leaves a side, around a star, in the accent colour (P39 sketch). */
  const leaves = [-1, 1].flatMap((side) =>
    Array.from({ length: 7 }, (_, index) => {
      const angle = ((108 + index * 21) * Math.PI) / 180;
      const cx = 60 + side * 38 * Math.cos(angle) * -1;
      const cy = 64 + 38 * Math.sin(angle);
      const degrees = (angle * 180) / Math.PI;
      const rotate = (side === -1 ? degrees - 180 : 180 - degrees) + side * 18;
      return { cx: cx.toFixed(1), cy: cy.toFixed(1), rotate: rotate.toFixed(0) };
    }),
  );
</script>

<!-- P39: the book's closing text stays above this card. Undo turn stays in the toolbar, not here. -->
<div class="win-card" role="status" data-testid="you-won">
  <svg class="laurel" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" data-testid="you-won-laurel">
    {#each leaves as leaf, index (index)}
      <ellipse
        cx={leaf.cx}
        cy={leaf.cy}
        rx="5"
        ry="10"
        transform="rotate({leaf.rotate} {leaf.cx} {leaf.cy})"
        fill="color-mix(in srgb, currentColor 14%, transparent)"
        stroke="currentColor"
        stroke-width="2"
      />
    {/each}
    <path
      d="M60 44l4.7 9.6 10.6 1.5-7.7 7.5 1.8 10.5L60 67.9l-9.4 5.2 1.8-10.5-7.7-7.5 10.6-1.5L60 44Z"
      fill="currentColor"
      fill-opacity=".14"
      stroke="currentColor"
      stroke-width="2"
      stroke-linejoin="round"
    />
  </svg>
  <h2 data-testid="you-won-heading">You won</h2>
  <p class="happened" data-testid="you-won-happened">{happened}</p>
  <p class="why-end" data-testid="you-won-why">This section has no way on, so the adventure ends here.</p>
  <div class="win-actions">
    <button type="button" class="btn" data-testid="you-won-new-game" disabled={!ready} onclick={onNewGame}>New game</button>
    <button type="button" class="btn ghost" data-testid="you-won-library" onclick={onLibrary}>Library</button>
  </div>
</div>
