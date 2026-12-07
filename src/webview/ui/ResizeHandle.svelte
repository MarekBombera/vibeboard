<script lang="ts">
	import type { Attachment } from 'svelte/attachments';

	import type { HandleProps } from '../panelWidths';

	// Every side-panel resize handle (13k): a focusable vertical separator on its panel's left
	// edge. It owns pointer capture and every end of a drag, so no drag outlives it: a drag still
	// running when it unmounts is cancelled. The width rules are the caller's.
	type Props = HandleProps & { label: string };

	let {
		label,
		value,
		min,
		max,
		onkeydown,
		onDragStart,
		onDragMove,
		onDragEnd,
		onDragCancel,
		ondblclick,
	}: Props = $props();

	let dragging = $state(false);

	const cancel = (): void => {
		if (dragging) {
			dragging = false;
			onDragCancel();
		}
	};

	const handlePointerDown = (event: PointerEvent & { currentTarget: HTMLElement }): void => {
		if (event.button !== 0 || !event.isPrimary) {
			return;
		}
		// Not prevented: a press focuses the handle, so its keys work after a drag.
		event.currentTarget.setPointerCapture(event.pointerId);
		dragging = true;
		onDragStart(event.clientX);
	};

	const handlePointerMove = (event: PointerEvent): void => {
		if (dragging) {
			onDragMove(event.clientX);
		}
	};

	const handlePointerUp = (): void => {
		if (dragging) {
			dragging = false;
			onDragEnd();
		}
	};

	// Unmounted mid-drag (E, Escape or Shift+C during a drag, a page switch): cancel it.
	const cancelOnUnmount: Attachment = () => cancel;
</script>

<!-- A focusable separator is an interactive widget (WAI-ARIA window splitter). -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	class="handle"
	role="separator"
	tabindex="0"
	aria-orientation="vertical"
	aria-label={label}
	aria-valuenow={value}
	aria-valuemin={min}
	aria-valuemax={max}
	aria-valuetext="{value} px"
	data-cd-resize-handle
	data-dragging={dragging ? '' : undefined}
	{onkeydown}
	{ondblclick}
	onpointerdown={handlePointerDown}
	onpointermove={handlePointerMove}
	onpointerup={handlePointerUp}
	onpointercancel={cancel}
	onlostpointercapture={cancel}
	{@attach cancelOnUnmount}
></div>

<style>
	/* Inside the panel (its aside clips), above its content. */
	.handle {
		position: absolute;
		top: 0;
		bottom: 0;
		left: 0;
		z-index: 1;
		width: var(--cd-resize-hit);
		cursor: col-resize;
		touch-action: none;
	}
	.handle::before {
		position: absolute;
		top: 0;
		bottom: 0;
		left: 0;
		width: 2px;
		content: '';
		transition: background-color var(--cd-dur) var(--cd-ease);
	}
	.handle:hover::before,
	.handle:focus-visible::before,
	.handle[data-dragging]::before {
		background: var(--cd-accent);
	}
	/* Backs up pointer capture: a sandboxed frame's iframe must not swallow a drag that crosses it. */
	:global(body:has([data-cd-resize-handle][data-dragging]) iframe) {
		pointer-events: none;
	}
	/* Inside the clipped panel, so the ring is drawn inward. */
	.handle:focus-visible {
		outline-offset: -2px;
	}
</style>
