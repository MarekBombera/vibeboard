<script lang="ts">
	import { STARTER_PROMPT, firstRunView } from './firstRun';
	import type { PanelAgentStatus, StartAction } from './hostMessages';
	import Button from './ui/Button.svelte';
	import EmptyState from './ui/EmptyState.svelte';

	// The panel's empty state as the tutorial's first screen (13p): who can reach Vibeboard, the
	// starter prompt, then how to comment. Every button runs one host command.
	let {
		agentStatus,
		hidden,
		onAction,
	}: {
		agentStatus: PanelAgentStatus;
		hidden: boolean;
		onAction: (action: StartAction) => void;
	} = $props();

	const view = $derived(firstRunView(agentStatus));
</script>

<EmptyState icon="artboard" title="No artboard yet" example={`“${STARTER_PROMPT}”`} {hidden}>
	<div class="stack">
		<!-- Always mounted, so a status change is announced; empty until the host reports. -->
		<p role="status">{view.statusText}</p>
		<Button variant={view.connectVariant} onclick={() => onAction('connect')}
			>Connect an agent</Button
		>
		<p>Then ask your agent:</p>
	</div>
	{#snippet actions()}
		<div class="stack">
			<Button variant={view.copyVariant} onclick={() => onAction('copy-prompt')}
				>Copy prompt</Button
			>
			<p>Then press <kbd>C</kbd> and click an element to comment.</p>
			<p>Press <kbd>?</kbd> for every shortcut.</p>
			<Button variant="ghost" icon="question" onclick={() => onAction('tour')}>Take the tour</Button>
		</div>
	{/snippet}
</EmptyState>

<style>
	.stack {
		display: grid;
		justify-items: center;
		gap: var(--cd-space-8);
	}
	p {
		margin: 0;
	}
	/* The status line stays mounted while empty (announcements) but leaves the grid, so no gap. */
	p:empty {
		position: absolute;
	}
</style>
