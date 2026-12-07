<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';

	import Icon from './Icon.svelte';
	import type { IconName } from './icons';

	// `label` is the accessible name and, unless rest sets a title, the tooltip.
	type Props = Omit<HTMLButtonAttributes, 'class' | 'children' | 'aria-label'> & {
		icon: IconName;
		label: string;
	};

	let { icon, label, ...rest }: Props = $props();
</script>

<button
	class="icon-button"
	type="button"
	aria-label={label}
	title={label}
	{...rest}
>
	<Icon name={icon} />
</button>

<style>
	.icon-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		min-width: var(--cd-icon-btn);
		height: var(--cd-icon-btn);
		padding: 0 var(--cd-space-4);
		border: 1px solid transparent;
		border-radius: var(--cd-radius-sm);
		background: transparent;
		color: var(--cd-fg);
		font-size: var(--cd-fs-sm);
		cursor: pointer;
		transition: background-color var(--cd-dur) var(--cd-ease);
	}
	.icon-button:hover {
		background: var(--cd-bg-hover);
	}
	.icon-button:active {
		background: var(--cd-bg-active);
	}
	.icon-button:is([aria-pressed='true'], [aria-expanded='true']) {
		background: var(--cd-toggle-on-bg);
		border-color: var(--cd-toggle-on-edge);
		color: var(--cd-toggle-on-fg);
	}
	/* Disabled: VS Code's disabled colour, never opacity, no hover. */
	.icon-button:is(:disabled, [aria-disabled='true']) {
		background: transparent;
		color: var(--cd-fg-disabled);
		cursor: default;
	}
</style>
