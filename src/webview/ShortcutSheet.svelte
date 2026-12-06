<script lang="ts">
	import type { Attachment } from 'svelte/attachments';

	import { type Platform, sheetGroups } from './shortcuts';
	import Button from './ui/Button.svelte';

	// The `?` sheet: every keyed row of the key table, by group. A native modal dialog: it holds
	// focus, Escape closes it (cancel, then close), and `onClose` runs once it has closed. Static
	// table copy only.
	let { platform, onClose }: { platform: Platform; onClose: () => void } = $props();

	const headingId = $props.id();
	const groups = $derived(sheetGroups(platform));
	let dialog: HTMLDialogElement | undefined;

	const attachDialog: Attachment<HTMLDialogElement> = (element) => {
		dialog = element;
		element.showModal();
		return () => {
			dialog = undefined;
			if (element.open) {
				element.close();
			}
		};
	};
</script>

<dialog
	class="sheet"
	aria-labelledby={headingId}
	data-cd-shortcut-sheet
	onclose={onClose}
	{@attach attachDialog}
>
	<h2 class="title" id={headingId}>Keyboard shortcuts</h2>
	<div class="groups">
		{#each groups as group (group.group)}
			<section class="group">
				<h3 class="group-title">{group.group}</h3>
				<dl class="rows">
					{#each group.rows as row (row.id)}
						<dt class="keys">
							{#each row.keys as key, index (index)}
								<kbd>{key}</kbd>
							{/each}
						</dt>
						<dd class="label">{row.label}</dd>
					{/each}
				</dl>
			</section>
		{/each}
	</div>
	<div class="actions">
		<Button onclick={() => dialog?.close()}>Close</Button>
	</div>
</dialog>

<style>
	.sheet {
		box-sizing: border-box;
		width: min(720px, calc(100% - 2 * var(--cd-space-16)));
		max-height: calc(100% - 2 * var(--cd-space-16));
		padding: var(--cd-space-16) var(--cd-space-24);
		border: 1px solid var(--cd-edge);
		border-radius: var(--cd-radius-md);
		background: var(--cd-bg-widget);
		box-shadow: var(--cd-shadow-widget);
		color: var(--cd-fg);
	}
	.title {
		margin: 0 0 var(--cd-space-12);
		font-size: var(--cd-fs-lg);
		font-weight: var(--cd-weight-strong);
	}
	.groups {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
		gap: var(--cd-space-16) var(--cd-space-24);
	}
	.group-title {
		margin: 0 0 var(--cd-space-8);
		color: var(--cd-fg-2);
		font-size: var(--cd-fs-xs);
		font-weight: var(--cd-weight-strong);
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}
	.rows {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: var(--cd-space-6) var(--cd-space-12);
		margin: 0;
	}
	.keys {
		display: flex;
		flex-wrap: wrap;
		gap: var(--cd-space-4);
	}
	.label {
		margin: 0;
		font-size: var(--cd-fs-sm);
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		margin-top: var(--cd-space-16);
	}
</style>
