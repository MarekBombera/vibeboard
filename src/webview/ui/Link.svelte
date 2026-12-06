<script lang="ts">
	import type { Snippet } from 'svelte';

	import Icon from './Icon.svelte';
	import type { IconName } from './icons';

	// Every link. No `target`: the webview opens an https link in the browser itself (12f-D4).
	type Props = {
		href: string;
		icon?: IconName;
		'aria-label'?: string;
		children: Snippet;
	};

	let { href, icon, 'aria-label': ariaLabel, children }: Props = $props();
</script>

<!-- No whitespace around the text, so the link's text is exactly its label. -->
<a class={['link', { 'has-icon': icon !== undefined }]} {href} aria-label={ariaLabel}
	>{#if icon !== undefined}<Icon name={icon} />{/if}{@render children()}</a
>

<style>
	.link {
		border-radius: var(--cd-radius-sm);
		color: var(--cd-link);
		text-decoration: none;
	}
	.link:hover {
		text-decoration: underline;
	}
	.has-icon {
		display: inline-flex;
		align-items: center;
		gap: var(--cd-space-6);
	}
	/* The host's a:focus (a thin ring on any focus, mouse too) outranks the global :focus-visible. */
	.link:focus-visible {
		outline: var(--cd-focus-ring);
		outline-offset: var(--cd-focus-offset);
	}
	.link:focus:not(:focus-visible) {
		outline: none;
	}
</style>
