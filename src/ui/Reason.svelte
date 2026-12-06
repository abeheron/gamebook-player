<script lang="ts">
  import type { ReasonText } from "./wording";

  /** A reason line with its names in bold. P40: a name never splits at its hyphen. */
  let { reason }: { reason: ReasonText } = $props();
</script>

{reason.lead}{#if reason.name}<strong class="nm">{reason.name}</strong>{/if}{reason.tail}{#each reason.more ?? [] as part, index (index)}<strong
    class="nm">{part.name}</strong
  >{part.tail}{/each}

<style>
  .nm {
    white-space: nowrap;
  }
</style>
