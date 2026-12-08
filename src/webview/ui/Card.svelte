<script lang="ts">
	import type { Snippet } from 'svelte';

	// Every sidebar card: a region named by its heading, in the one card look.
	type Props = {
		heading: string;
		headingId: string;
		children: Snippet;
	};

	let { heading, headingId, children }: Props = $props();
</script>

<section class="card" aria-labelledby={headingId}>
	<h2 id={headingId} class="heading">{heading}</h2>
	{@render children()}
</section>

<style>
	.card {
		padding: var(--cd-space-10) var(--cd-space-12) var(--cd-space-2);
		border: 1px solid var(--cd-edge);
		border-radius: var(--cd-radius-md);
		background: var(--cd-bg-card);
	}
	.heading {
		margin: 0 0 var(--cd-space-2);
		font-size: var(--cd-fs-md);
		line-height: var(--cd-lh-md);
		font-weight: var(--cd-weight-strong);
	}
</style>
