<script lang="ts">
	import type { Snippet } from 'svelte';

	import IconButton from './IconButton.svelte';

	// Every side-panel header (13k): title and the close button on row 1, the actions on their own
	// row (F-451: the Inspector's seven never fit beside the title), then an optional context line.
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
	<p class="title">{title}</p>
	{#if actions !== undefined}
		<div class="actions">{@render actions()}</div>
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
	{#if context !== undefined}
		<div class="context">{@render context()}</div>
	{/if}
</div>

<style>
	/* DOM order is title, actions, close (the tab order); the grid shows close on the title row. */
	.head {
		display: grid;
		grid-template-areas: 'title close' 'actions actions' 'context context';
		grid-template-columns: minmax(0, 1fr) auto;
		flex: none;
		align-items: center;
		gap: var(--cd-space-4) var(--cd-space-8);
		padding: var(--cd-space-8) var(--cd-space-8) var(--cd-space-10) var(--cd-space-12);
		border-bottom: 1px solid var(--cd-divider);
	}
	.title {
		grid-area: title;
		min-width: 0;
		margin: 0;
		overflow: hidden;
		font: var(--cd-weight-strong) var(--cd-fs-xs) / var(--cd-lh-sm) var(--cd-font);
		letter-spacing: 0.04em;
		text-overflow: ellipsis;
		text-transform: uppercase;
		white-space: nowrap;
	}
	.close {
		display: inline-flex;
		grid-area: close;
	}
	.actions {
		display: flex;
		grid-area: actions;
		min-width: 0;
	}
	.context {
		grid-area: context;
		min-width: 0;
		padding-right: var(--cd-space-4);
	}
</style>
