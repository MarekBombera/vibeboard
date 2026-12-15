<script lang="ts">
	import type { Snippet } from 'svelte';

	import type { ChromePick } from './commentPick';
	import { liveRegionText } from './commentsPanel';
	import { pickAnnouncementText } from './editInspector';
	import type { FrameMode } from './frame/frameMessages';
	import { ariaKeyshortcuts, type Platform, type ShortcutId, shortcutTitle } from './shortcuts';
	import { zoomChoices } from './zoomChoices';
	import Badge from './ui/Badge.svelte';
	import Button from './ui/Button.svelte';
	import Icon from './ui/Icon.svelte';
	import IconButton from './ui/IconButton.svelte';

	type Props = {
		// The page button and its menu, first in the bar. It never follows `disabled`: a page with
		// no frames or a load error must still switch.
		pagesMenu: Snippet;
		artboardId: string;
		// The active frame's label, else its id.
		artboardLabel: string;
		generation: string;
		handoffStale: boolean;
		zoom: number;
		disabled: boolean;
		mode: FrameMode;
		pick: Pick<ChromePick, 'tagName' | 'isPage' | 'sequence' | 'edit'> | undefined;
		commentsPanelOpen: boolean;
		unresolvedCount: number;
		onPreset: (zoom: number) => void;
		onFit: () => void;
		onChooseMode: (pressed: FrameMode) => void;
		onToggleCommentsPanel: () => void;
		platform: Platform;
	};

	let {
		pagesMenu,
		artboardId,
		artboardLabel,
		generation,
		handoffStale,
		zoom,
		disabled,
		mode,
		pick,
		commentsPanelOpen,
		unresolvedCount,
		onPreset,
		onFit,
		onChooseMode,
		onToggleCommentsPanel,
		platform,
	}: Props = $props();

	// Tooltip and aria-keyshortcuts of a control, both from the key table.
	const keys = (name: string, ids: ShortcutId | readonly ShortcutId[]) => ({
		title: shortcutTitle(name, ids, platform),
		'aria-keyshortcuts': ariaKeyshortcuts(ids, platform),
	});
	const ZOOM_IDS: readonly ShortcutId[] = ['zoom-in', 'zoom-out', 'zoom-100'];

	// liveRegionText, so two picks of the same tag in a row both speak.
	const pickAnnouncement = $derived.by(() => {
		const text = pickAnnouncementText({ mode, pick });
		return text === '' || pick === undefined ? '' : liveRegionText({ text, sequence: pick.sequence });
	});

	const zoomChoice = $derived(zoomChoices(zoom));

	const choosePreset = (event: Event & { currentTarget: HTMLSelectElement }): void => {
		onPreset(Number(event.currentTarget.value));
	};

</script>

<header class="bar">
	{@render pagesMenu()}
	<span class="divider"></span>
	<!-- 13f2: the label is what the user named; the id and gen stay in the tooltip and for readers. -->
	<span
		class="artboard"
		title={artboardId === '' ? undefined : `id ${artboardId}${generation === '' ? '' : ` · gen ${generation}`}`}
	>
		<Icon name="artboard" />
		{#if artboardId === ''}
			No frame
		{:else}
			<span class="artboard-label">{artboardLabel}</span>
			<span class="visually-hidden"
				>, id {artboardId}{generation === '' ? '' : `, generation ${generation}`}</span
			>
		{/if}
	</span>
	<!-- A live region must exist before its content, so it stays mounted and toggles hidden. -->
	<span aria-live="polite" hidden={!handoffStale}>
		{#if handoffStale}
			<Badge
				tone="warning"
				icon="warning"
				label="Handoff out of date"
				description="Re-export the handoff to update it."
			/>
		{/if}
	</span>
	<span class="divider"></span>
	<!-- Toggle buttons, not radios: Edit and Comment toggle back to Interact (pressedMode), as
	     their keys do. -->
	<div class="mode" role="group" aria-label="Mode">
		<Button
			variant="segment"
			icon="cursor"
			aria-pressed={mode === 'interact'}
			{...keys('Interact', 'mode-interact')}
			{disabled}
			onclick={() => onChooseMode('interact')}>Interact</Button
		>
		<Button
			variant="segment"
			icon="edit"
			aria-pressed={mode === 'edit'}
			{...keys('Edit', 'mode-edit')}
			{disabled}
			onclick={() => onChooseMode('edit')}>Edit</Button
		>
		<Button
			variant="segment"
			icon="comment"
			aria-pressed={mode === 'comment'}
			{...keys('Comment', 'mode-comment')}
			{disabled}
			onclick={() => onChooseMode('comment')}>Comment</Button
		>
	</div>
	<!-- Muted with the mode buttons it is the shortcut for. -->
	<kbd class={{ muted: disabled }} aria-hidden="true">C</kbd>
	<span class="visually-hidden" aria-live="polite">{pickAnnouncement}</span>
	<span class="zoom">
		<!-- The title only: a focused select keeps its keys (type-ahead), so it never takes the zoom
			keys aria-keyshortcuts would announce (F-254). -->
		<select
			aria-label="Zoom"
			title={shortcutTitle('Zoom', ZOOM_IDS, platform)}
			{disabled}
			onchange={choosePreset}
		>
			{#each zoomChoice.options as option (option.value)}
				<option value={option.value} selected={option.value === zoomChoice.selected}
					>{option.label}</option
				>
			{/each}
		</select>
		<span class="chevron"><Icon name="chevron-down" size={14} /></span>
	</span>
	<IconButton icon="fit" label="Fit all" {...keys('Fit all', 'fit-all')} {disabled} onclick={onFit} />
	<span class="divider"></span>
	<!-- Never disabled: the panel lists comments whether or not a frame is drawn. -->
	<Button
		variant="ghost"
		icon="comments"
		count={unresolvedCount}
		aria-label={unresolvedCount > 0 ? `Comments, ${unresolvedCount} unresolved` : 'Comments'}
		aria-expanded={commentsPanelOpen}
		aria-controls="cd-comments-panel"
		{...keys('Comments', 'comments-panel')}
		onclick={onToggleCommentsPanel}>Comments</Button
	>
</header>

<style>
	.bar {
		display: flex;
		flex: none;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--cd-space-4) var(--cd-space-8);
		box-sizing: border-box;
		min-height: var(--cd-toolbar-h);
		padding: var(--cd-space-4) var(--cd-space-8) var(--cd-space-4) var(--cd-space-12);
		border-bottom: 1px solid var(--cd-divider);
		background: var(--cd-bg-chrome);
	}
	.artboard {
		display: inline-flex;
		align-items: center;
		gap: var(--cd-space-6);
		min-width: 0;
		color: var(--cd-fg-2);
	}
	.artboard-label {
		overflow: hidden;
		color: var(--cd-fg);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.divider {
		flex: none;
		width: 1px;
		height: 16px;
		margin: 0 var(--cd-space-4);
		background: var(--cd-divider);
	}
	.muted {
		color: var(--cd-fg-disabled);
	}
	.mode {
		display: inline-flex;
		gap: var(--cd-space-2);
		padding: var(--cd-space-2);
		border-radius: var(--cd-radius-md);
		background: var(--cd-bg-hover);
	}
	.zoom {
		position: relative;
		display: inline-flex;
		align-items: center;
		margin-left: auto;
	}
	/* The global select look, with room for the chevron drawn over it. */
	.zoom select {
		appearance: none;
		height: var(--cd-icon-btn);
		padding: 0 var(--cd-space-24) 0 var(--cd-space-8);
		font-size: var(--cd-fs-sm);
		font-variant-numeric: tabular-nums;
	}
	.chevron {
		position: absolute;
		right: var(--cd-space-4);
		display: flex;
		color: var(--cd-fg-2);
		pointer-events: none;
	}
</style>
