<script lang="ts">
	import type { Attachment } from 'svelte/attachments';
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import { on } from 'svelte/events';

	import Icon from './Icon.svelte';
	import type { IconName } from './icons';
	import { registerTooltip } from './tooltipDismiss';

	// `label` is the accessible name and, unless rest sets a title, the tooltip.
	type Props = Omit<HTMLButtonAttributes, 'class' | 'children' | 'aria-label'> & {
		icon: IconName;
		label: string;
		// The title (else the label) in our own tooltip after a short delay, not the OS one (15a).
		delayedTooltip?: boolean;
	};

	let { icon, label, delayedTooltip = false, ...rest }: Props = $props();

	const TOOLTIP_DELAY_MS = 500;
	const uid = $props.id();
	const anchor = `--cd-tooltip-anchor-${uid.replaceAll(/[^\w-]/g, '-')}`;
	let tooltip: HTMLSpanElement | undefined = $state();

	// Only one tooltip may show, so ours takes the native title's place.
	const buttonProps = $derived(delayedTooltip ? { ...rest, title: undefined } : rest);

	const showAfterDelay: Attachment<HTMLButtonElement> = (button) => {
		let timer: number | undefined;
		const dismiss = (): void => {
			window.clearTimeout(timer);
			if (tooltip?.matches(':popover-open') === true) {
				tooltip.hidePopover();
			}
		};
		const start = (): void => {
			window.clearTimeout(timer);
			timer = window.setTimeout(() => tooltip?.togglePopover(true), TOOLTIP_DELAY_MS);
		};
		const removers = [
			on(button, 'pointerenter', start),
			on(button, 'focus', () => {
				if (button.matches(':focus-visible')) {
					start();
				}
			}),
			on(button, 'pointerleave', dismiss),
			on(button, 'pointerdown', dismiss),
			on(button, 'blur', dismiss),
			// A window switch can leave the pointer resting on the button with no pointerleave.
			on(window, 'blur', dismiss),
			registerTooltip(dismiss),
		];
		return () => {
			dismiss();
			for (const remove of removers) {
				remove();
			}
		};
	};
</script>

<button
	class="icon-button"
	type="button"
	aria-label={label}
	title={delayedTooltip ? undefined : label}
	{...buttonProps}
	style:anchor-name={delayedTooltip ? anchor : undefined}
	{@attach delayedTooltip && showAfterDelay}
>
	<Icon name={icon} />
</button>
<!-- A sibling, not a child: it must not take the disabled button's text colour. -->
{#if delayedTooltip}
	<span
		bind:this={tooltip}
		class="tooltip"
		popover="manual"
		aria-hidden="true"
		data-cd-tooltip
		style:position-anchor={anchor}
	>
		{rest.title ?? label}
	</span>
{/if}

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
	.tooltip {
		padding: var(--cd-space-4) var(--cd-space-6);
		border: 0;
		border-radius: var(--cd-radius-sm);
		background: var(--cd-bg-widget);
		color: var(--cd-fg);
		box-shadow: var(--cd-shadow-widget);
		font-size: var(--cd-fs-xs);
		white-space: nowrap;
		pointer-events: none;
	}
	/* Without anchor positioning the popover keeps the browser's centred placement. */
	@supports (position-area: block-end) {
		.tooltip {
			inset: auto;
			margin: 0;
			margin-block-start: var(--cd-space-2);
			position-area: block-end span-inline-start;
			position-try-fallbacks:
				flip-block,
				flip-inline,
				flip-block flip-inline;
		}
	}
</style>
