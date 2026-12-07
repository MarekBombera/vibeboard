<script lang="ts">
	import Button from './Button.svelte';
	import IconButton from './IconButton.svelte';

	// Every toast. The status region always exists (empty while `message` is undefined), so a new
	// message is announced; the box renders only with a message. Never focuses itself. Text is user
	// or Agent data: Svelte text only.
	type Props = {
		message: string | undefined;
		actionLabel?: string;
		// The action's accessible name when it differs from actionLabel.
		actionAriaLabel?: string;
		onAction?: () => void;
		dismissLabel: string;
		onDismiss: () => void;
	};

	let { message, actionLabel, actionAriaLabel, onAction, dismissLabel, onDismiss }: Props =
		$props();

	// Pointerdown and wheel stop here, like Widget, so the stage never pans or zooms from it.
	const stopAtToast = (event: Event): void => {
		event.stopPropagation();
	};
</script>

<div class="toast-region">
	<span class="visually-hidden" role="status">{message ?? ''}</span>
	{#if message !== undefined}
		<div class="toast" role="presentation" data-cd-toast onpointerdown={stopAtToast} onwheel={stopAtToast}>
			<span class="message" title={message} aria-hidden="true">{message}</span>
			{#if actionLabel !== undefined && onAction !== undefined}
				<Button variant="ghost" size="sm" aria-label={actionAriaLabel} onclick={onAction}
					>{actionLabel}</Button
				>
			{/if}
			<IconButton icon="close" label={dismissLabel} onclick={onDismiss} />
		</div>
	{/if}
</div>

<style>
	.toast {
		display: inline-flex;
		align-items: center;
		gap: var(--cd-space-4);
		box-sizing: border-box;
		max-width: 100%;
		padding: var(--cd-space-4) var(--cd-space-4) var(--cd-space-4) var(--cd-space-12);
		border-radius: var(--cd-radius-md);
		background: var(--cd-bg-widget);
		box-shadow: var(--cd-shadow-widget);
		color: var(--cd-fg);
		font-size: var(--cd-fs-sm);
		cursor: auto;
	}
	.message {
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
</style>
