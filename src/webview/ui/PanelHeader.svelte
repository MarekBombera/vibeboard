<script lang="ts">
	import type { Snippet } from 'svelte';

	import IconButton from './IconButton.svelte';

	// Every side-panel header (13k): title, actions and the close button on row 1, an optional
	// context line on row 2. Actions and close never shrink, so a narrow panel ellipsizes the title.
	type Props = {
		title: string;
		context?: Snippet;
		actions?: Snippet;
		closeLabel: string;
		closeTitle: string;
		closeKeyshortcuts: string;
		onClose: () => void;
	};

	let { title, context, actions, closeLabel, closeTitle, closeKeyshortcuts, onClose }: Props =
		$props();
</script>

<div class="head" data-cd-panel-header>
	<div class="row">
		<p class="title">{title}</p>
		{#if actions !== undefined}
			<span class="actions">{@render actions()}</span>
		{/if}
		<span class="close">
			<IconButton
				icon="close"
				label={closeLabel}
				title={closeTitle}
				aria-keyshortcuts={closeKeyshortcuts}
				onclick={onClose}
			/>
		</span>
	</div>
	{#if context !== undefined}
		<div class="context">{@render context()}</div>
	{/if}
</div>

<style>
	.head {
		display: grid;
		flex: none;
		gap: var(--cd-space-4);
		padding: var(--cd-space-8) var(--cd-space-8) var(--cd-space-10) var(--cd-space-12);
		border-bottom: 1px solid var(--cd-divider);
	}
	.row {
		display: flex;
		align-items: center;
		gap: var(--cd-space-8);
		min-width: 0;
	}
	.title {
		flex: 1 1 auto;
		min-width: 0;
		margin: 0;
		overflow: hidden;
		font: var(--cd-weight-strong) var(--cd-fs-xs) / var(--cd-lh-sm) var(--cd-font);
		letter-spacing: 0.04em;
		text-overflow: ellipsis;
		text-transform: uppercase;
		white-space: nowrap;
	}
	.actions,
	.close {
		display: inline-flex;
		flex: none;
	}
	.context {
		min-width: 0;
		padding-right: var(--cd-space-4);
	}
</style>
