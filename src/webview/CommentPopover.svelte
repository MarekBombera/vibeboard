<script lang="ts">
	import type { Attachment } from 'svelte/attachments';

	import {
		canSubmit,
		type CommentDraft,
		placePopover,
		popoverKeyAction,
		popoverStatus,
		targetChipText,
	} from './commentPopover';
	import Composer from './Composer.svelte';
	import type { FrameRecord } from './canvasFrames';
	import type { FramePoint } from './frame/frameMessages';
	import TargetRef from './TargetRef.svelte';
	import Button from './ui/Button.svelte';
	import IconButton from './ui/IconButton.svelte';
	import Message from './ui/Message.svelte';
	import Widget from './ui/Widget.svelte';

	type Props = {
		draft: CommentDraft;
		// The committed record of the draft's frame: a draft behind it is outdated.
		frame: Pick<FrameRecord, 'generation' | 'hash'> | undefined;
		// draft.body, owned by CommentPicker, so it lives and dies with the draft.
		body: string;
		frameLabel: string;
		// Viewport-local screen px of the pick point.
		anchor: FramePoint;
		viewportWidth: number;
		viewportHeight: number;
		// A live pick exists for the draft's frame; false after that frame reloaded.
		canStep: boolean;
		oninput: (body: string) => void;
		onAdd: (body: string) => void;
		onCancel: () => void;
		onParent: () => void;
		onChild: () => void;
		onReload: () => void;
	};

	let {
		draft,
		frame,
		body,
		frameLabel,
		anchor,
		viewportWidth,
		viewportHeight,
		canStep,
		oninput,
		onAdd,
		onCancel,
		onParent,
		onChild,
		onReload,
	}: Props = $props();

	let width = $state(0);
	let height = $state(0);
	let textarea: HTMLTextAreaElement | undefined;

	const position = $derived(
		placePopover({ anchor, width, height, viewportWidth, viewportHeight }),
	);
	const pending = $derived(draft.pendingRequestId !== undefined);
	// Frame data and host copy, rendered as text only.
	const chipText = $derived(targetChipText(draft.target));
	const chipTitle = $derived(draft.target.selector ?? draft.target.tagName);
	const status = $derived(popoverStatus(draft, frame));
	const parentDisabled = $derived(!canStep || draft.target.isPage);

	const attachTextarea: Attachment<HTMLTextAreaElement> = (element) => {
		textarea = element;
		return () => {
			textarea = undefined;
		};
	};

	// CommentPicker calls this after a pick opens or retargets the draft, and after a restore (caret
	// at the end of the restored text).
	export const focusBody = (caretAtEnd = false): void => {
		textarea?.focus();
		if (caretAtEnd) {
			textarea?.setSelectionRange(body.length, body.length);
		}
	};

	const handleKeydown = (event: KeyboardEvent): void => {
		const action = popoverKeyAction({
			key: event.key,
			shiftKey: event.shiftKey,
			ctrlKey: event.ctrlKey,
			metaKey: event.metaKey,
			altKey: event.altKey,
			isComposing: event.isComposing,
			bodyEmpty: body === '',
			inTextarea: event.target === textarea,
		});
		if (action === undefined) {
			return;
		}
		// Prevented keys are ignored by the window key dispatcher, so this Escape never also leaves
		// Comment mode.
		event.preventDefault();
		if (action === 'add') {
			onAdd(body);
		} else if (action === 'cancel') {
			onCancel();
		} else if (action === 'parent') {
			onParent();
		} else {
			onChild();
		}
	};
</script>

<Widget
	bind:width
	bind:height
	left={position.x}
	top={position.y}
	role="dialog"
	aria-label="Add comment"
	tabindex={-1}
	data-cd-comment-popover
	onkeydown={handleKeydown}
>
	{#snippet header()}
		<TargetRef
			frame={frameLabel}
			element={chipText}
			icon={draft.target.isPage ? 'page' : 'element'}
			title={chipTitle}
			data-cd-comment-target
		/>
		<IconButton
			icon="arrow-up"
			label="Select parent element"
			title="Parent (↑)"
			aria-disabled={parentDisabled}
			onclick={parentDisabled ? undefined : onParent}
		/>
		<IconButton
			icon="arrow-down"
			label="Select child element"
			title="Child (↓)"
			aria-disabled={!canStep}
			onclick={canStep ? onChild : undefined}
		/>
	{/snippet}
	<Composer
		value={body}
		label="Comment"
		placeholder="Comment for the Agent…"
		rows={4}
		primaryLabel="Add comment"
		{pending}
		canSubmit={canSubmit(draft, body, frame)}
		stepHint
		textareaAttachment={attachTextarea}
		{oninput}
		onsubmit={() => onAdd(body)}
		oncancel={onCancel}
	>
		{#snippet message()}
			<!-- Always rendered, so the status region stays in the accessibility tree and announces a
			     message that appears later. Empty, it has no height. -->
			<div class="status" role="status">
				{#if status !== undefined}
					<Message tone={status.tone}>{status.text}</Message>
				{/if}
			</div>
			<!-- Only after the host found the panel behind disk; a click keeps the draft and its text. -->
			{#if draft.errorAction === 'reload'}
				<div>
					<Button size="sm" onclick={onReload}>Reload from disk</Button>
				</div>
			{/if}
		{/snippet}
	</Composer>
</Widget>

<style>
	.status {
		display: grid;
	}
	/* Empty, it would still take a grid gap in the composer. */
	.status:empty {
		margin-top: calc(-1 * var(--cd-space-6));
	}
</style>
