<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import type { Attachment } from 'svelte/attachments';

	import Frame from './Frame.svelte';
	import Overlay from './Overlay.svelte';
	import { StageGestures } from './stageGestures.svelte';
	import Dot from './ui/Dot.svelte';
	import Icon from './ui/Icon.svelte';
	import Message from './ui/Message.svelte';
	import type { IconName } from './ui/icons';
	import { agentWorkSuffix, type FrameWork } from './agentWork';
	import type { StageFrame } from './canvasFrames';
	import type { CanvasState } from './canvasState.svelte';
	import type { MoveDirection } from './elementMove';
	import type { FrameMode, FrameRect } from './frame/frameMessages';
	import { revealOffset, type StageFrameGesture, type StageWheel } from './frameGesture';
	import { ariaKeyshortcuts, hintRows, matchShortcut, type Platform } from './shortcuts';
	import type { GroupHeadingBox } from './stageGeometry';
	import { MAX_PAGE_TITLE_CHARS } from '../disk/layout';

	type Props = {
		frames: StageFrame[];
		labels: CanvasState['labels'];
		headings: GroupHeadingBox[];
		activeId: string;
		nonce: string;
		runtimeSource: string;
		transform: string | undefined;
		zoom: number;
		hidden: boolean;
		// 13l: the page the title menu's context names, and the one label being renamed.
		pageId: string;
		rename: { frameId: string; draft: string } | undefined;
		renameError: string | undefined;
		renamePending: boolean;
		onRenameStart: (id: string) => void;
		onRenameEdit: (draft: string) => void;
		onRenameSubmit: () => void;
		// Blur: submit, or close on a draft the host just refused.
		onRenameBlur: () => void;
		onRenameCancel: () => void;
		onFrameDelete: (id: string) => void;
		// 13m: Backspace / Delete on a stop with an Edit pick. False: no pick in that frame.
		onElementDelete: (id: string) => boolean;
		onElementMove: (id: string, direction: MoveDirection) => boolean;
		mode: FrameMode;
		// The stage's one tab stop (CanvasState.stopId).
		stopId: string | undefined;
		// An Edit or Comment pick exists: the Edit hint lists the selection keys.
		hasPick: boolean;
		platform: Platform;
		hoverOutline: FrameRect | undefined;
		pickOutline: FrameRect | undefined;
		flashOutline: FrameRect | undefined;
		// 13n2: the drag's drop line.
		dropOutline: FrameRect | undefined;
		// Frames the Agent added or changed that the user has not seen (13b title dot).
		agentWork: ReadonlyMap<string, FrameWork>;
		onWheel: (wheel: StageWheel) => void;
		onDragPan: (deltaX: number, deltaY: number) => void;
		onFramePanRelease: (screenX: number, screenY: number) => void;
		onViewportSize: (width: number, height: number) => void;
		onIframe: ComponentProps<typeof Frame>['onIframe'];
		onRenderError: ComponentProps<typeof Frame>['onRenderError'];
		// True when the gesture posted a frame:place.
		onFrameGesture: (gesture: StageFrameGesture) => boolean;
		// Enter on a frame stop.
		onFrameEnter: (id: string) => void;
		// 13f2: a title click or Enter on a title makes that frame the active artboard.
		onFrameActivate: (id: string) => void;
		// A frame's label took focus: it becomes the stop.
		onStopFocus: (id: string) => void;
		// Viewport-local chrome above the frames and outlines: pins, the thread, the add popover.
		children?: Snippet;
	};

	let {
		frames,
		labels,
		headings,
		activeId,
		nonce,
		runtimeSource,
		transform,
		zoom,
		hidden,
		pageId,
		rename,
		renameError,
		renamePending,
		onRenameStart,
		onRenameEdit,
		onRenameSubmit,
		onRenameBlur,
		onRenameCancel,
		onFrameDelete,
		onElementDelete,
		onElementMove,
		mode,
		stopId,
		hasPick,
		platform,
		hoverOutline,
		pickOutline,
		flashOutline,
		dropOutline,
		agentWork,
		onWheel,
		onDragPan,
		onFramePanRelease,
		onViewportSize,
		onIframe,
		onRenderError,
		onFrameGesture,
		onFrameEnter,
		onFrameActivate,
		onStopFocus,
		children,
	}: Props = $props();

	const MODE_HINTS = {
		comment: { icon: 'comment', verb: 'comment' },
		edit: { icon: 'edit', verb: 'edit' },
	} as const satisfies Record<Exclude<FrameMode, 'interact'>, { icon: IconName; verb: string }>;

	const HANDLE_SCREEN_WIDTH = 8;

	const labelShortcuts = $derived(
		ariaKeyshortcuts(
			// frame-delete's Backspace / Delete also name element-delete (13m): listed once.
			[
				'frame-enter',
				'frame-nudge',
				// 15c: the width keys exist only in Edit.
				...(mode === 'edit' ? (['frame-width'] as const) : []),
				'frame-rename',
				'frame-delete',
				'element-move-earlier',
				'element-move-later',
			],
			platform,
		),
	);
	const pickHint = $derived(hintRows({ mode, hasPick }));

	let viewportElement: HTMLDivElement | undefined;
	// An out-of-process iframe (Cursor's blob frames) never matches :focus and gets no focus events;
	// the chrome window blurs with it as activeElement and refocuses when focus returns. Frame to
	// frame fires no chrome event at all, so the effect below polls while a frame holds focus.
	let focusedFrameId: string | undefined = $state();
	const FRAME_FOCUS_POLL_MS = 200;

	const trackFrameFocus = (): void => {
		const active = document.activeElement;
		focusedFrameId =
			active instanceof HTMLIFrameElement
				? (active.closest('[data-cd-frame-id]')?.getAttribute('data-cd-frame-id') ?? undefined)
				: undefined;
	};

	// ponytail: the ring trails a frame-to-frame move by up to one poll, polls while the user is in
	// another app, and stays after focus leaves the webview from a frame. Upgrade: a cd:focus message
	// from the frame runtime.
	$effect(() => {
		if (focusedFrameId === undefined) {
			return;
		}
		const timer = setInterval(trackFrameFocus, FRAME_FOCUS_POLL_MS);
		return () => {
			clearInterval(timer);
		};
	});

	const gestures = new StageGestures({
		viewport: () => viewportElement,
		onFrameGesture: (gesture) => onFrameGesture(gesture),
		onActivate: (id) => onFrameActivate(id),
		onDragPan: (deltaX, deltaY) => onDragPan(deltaX, deltaY),
		onFramePanRelease: (screenX, screenY) => onFramePanRelease(screenX, screenY),
		onWheel: (wheel) => onWheel(wheel),
	});

	// Set while focusStop moves focus without a reveal: the caller already placed the view
	// (revealFrame), and the layer's transform may not be painted yet, so a rect read now would
	// pan wrongly.
	let skipReveal = false;

	// Keyboard focus on an off-screen label pans the stage, never scrolls the viewport.
	const revealFocused = (event: FocusEvent & { currentTarget: Element }): void => {
		// A pointerdown also focuses it; panning then would jump the camera under a starting drag.
		if (skipReveal || !event.currentTarget.matches(':focus-visible')) {
			return;
		}
		const viewport = viewportElement?.getBoundingClientRect();
		if (viewport === undefined) {
			return;
		}
		const rect = event.currentTarget.getBoundingClientRect();
		const deltaX = revealOffset({
			start: rect.left,
			end: rect.right,
			viewStart: viewport.left,
			viewEnd: viewport.right,
		});
		const deltaY = revealOffset({
			start: rect.top,
			end: rect.bottom,
			viewStart: viewport.top,
			viewEnd: viewport.bottom,
		});
		if (deltaX !== 0 || deltaY !== 0) {
			onDragPan(deltaX, deltaY);
		}
	};

	const labelOf = (id: string): HTMLElement | null | undefined =>
		viewportElement?.querySelector<HTMLElement>(`[data-cd-frame-label="${CSS.escape(id)}"]`);

	// Focus on a frame's stop (its label). `reveal: false` skips the reveal pan when the caller has
	// already placed the view (N / Shift+N).
	export const focusStop = (id: string, { reveal }: { reveal: boolean }): void => {
		skipReveal = !reveal;
		labelOf(id)?.focus({ preventScroll: true });
		skipReveal = false;
	};

	// Focus fallback when the chrome closes or unmounts what held focus, so it never falls to body:
	// the stop when its label is in view, else the viewport (never a jump to an unseen frame).
	export const focusViewport = (): void => {
		const stop = stopId === undefined ? undefined : labelOf(stopId);
		const view = viewportElement?.getBoundingClientRect();
		const box = stop?.getBoundingClientRect();
		const inView =
			view !== undefined &&
			box !== undefined &&
			box.left >= view.left &&
			box.right <= view.right &&
			box.top >= view.top &&
			box.bottom <= view.bottom;
		(inView ? stop : viewportElement)?.focus({ preventScroll: true });
	};

	// The stop's own keys (zone frame-stop) first; anything else bubbles to the window dispatcher.
	// Escape here is rung 3: it cancels a held keyboard gesture, and only then is it prevented.
	const handleLabelKeydown = (event: KeyboardEvent, id: string): void => {
		if (event.key === 'Escape') {
			if (gestures.cancelFrameKeys(id)) {
				event.preventDefault();
			}
			return;
		}
		const row = matchShortcut(event, {
			zone: 'frame-stop',
			phase: 'bubble',
			hasFrames: true,
			hasLiveFrames: true,
			hasStop: true,
			popoverOpen: false,
			mode,
			hasEditPick: mode === 'edit' && hasPick,
		});
		if (row === 'frame-nudge' || row === 'frame-width') {
			gestures.handleFrameKeydown(event, id, row === 'frame-nudge' ? 'move' : 'resize');
		} else if (row === 'frame-enter') {
			event.preventDefault();
			onFrameActivate(id);
			onFrameEnter(id);
		} else if (row === 'frame-rename') {
			event.preventDefault();
			onRenameStart(id);
		} else if (row === 'frame-delete') {
			event.preventDefault();
			onFrameDelete(id);
		} else if (row === 'element-delete' && onElementDelete(id)) {
			event.preventDefault();
		} else if (
			(row === 'element-move-earlier' || row === 'element-move-later') &&
			onElementMove(id, row === 'element-move-earlier' ? 'earlier' : 'later')
		) {
			event.preventDefault();
		}
	};

	const RENAME_ERROR_ID = 'cd-frame-rename-error';

	// Enter submits; Escape cancels (rung 2, so the escape row never also runs).
	const handleRenameKeydown = (event: KeyboardEvent): void => {
		if (event.isComposing) {
			return;
		}
		if (event.key === 'Enter') {
			event.preventDefault();
			onRenameSubmit();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			onRenameCancel();
		}
	};

	// 13l-D5: blur commits, but a window blur (another app, a native menu) keeps the field.
	const handleRenameBlur = (): void => {
		if (document.hasFocus()) {
			onRenameBlur();
		}
	};

	const focusRenameField: Attachment<HTMLInputElement> = (element) => {
		element.focus({ preventScroll: true });
		element.select();
	};

	// The field's own pointer and wheel never start a stage pan or zoom.
	const stopAtField = (event: Event): void => {
		event.stopPropagation();
	};

	// The frame title's native context menu (13l-D3): VS Code merges this into the command's arg.
	const menuContext = (frameId: string): string =>
		JSON.stringify({
			webviewSection: 'frameTitle',
			frameId,
			pageId,
			preventDefaultContextMenuItems: true,
		});

	const attachViewport: Attachment<HTMLDivElement> = (element) => {
		viewportElement = element;
		return () => {
			viewportElement = undefined;
		};
	};

	// Covers a panel that was not laid out yet, and re-clamps after every resize.
	const attachResize: Attachment<HTMLDivElement> = (element) => {
		const observer = new ResizeObserver(() => {
			onViewportSize(element.clientWidth, element.clientHeight);
		});
		observer.observe(element);
		return () => {
			observer.disconnect();
		};
	};
</script>

<svelte:window
	onblur={trackFrameFocus}
	onfocus={trackFrameFocus}
	onkeydowncapture={gestures.handleWindowKeydown}
/>

<div
	class={[
		'viewport',
		{
			dragging: gestures.dragging,
			'frame-gesture-move': gestures.captured?.kind === 'move',
			'frame-gesture-resize': gestures.captured?.kind === 'resize',
		},
	]}
	role="presentation"
	tabindex="-1"
	{hidden}
	{@attach attachViewport}
	{@attach gestures.attachWheel}
	{@attach attachResize}
	onpointerdowncapture={gestures.resetMiddleDefault}
	onpointerdown={gestures.startDrag}
	onpointermove={gestures.moveDrag}
	onpointerup={gestures.endDrag}
	onpointercancel={gestures.endDrag}
	onlostpointercapture={gestures.endDrag}
	onmousedown={gestures.blockMiddleDefault}
	onmouseup={gestures.blockMiddleDefault}
	onauxclick={gestures.blockMiddleDefault}
>
	<div class="layer" style:transform style:--cd-stage-zoom={zoom}>
		<!-- Frames keep first-seen order and are never moved: moving an iframe reloads it. -->
		{#each frames as frame (frame.id)}
			<Frame
				id={frame.id}
				label={frame.label}
				x={frame.x}
				y={frame.y}
				width={frame.width}
				height={frame.height}
				kind={frame.kind}
				tileKind={frame.tileKind}
				tileText={frame.tileText}
				documentHtml={frame.documentHtml}
				documentVersion={frame.documentVersion}
				revealed={frame.kind !== 'iframe' || frame.heightReported}
				{nonce}
				{runtimeSource}
				{mode}
				lifted={gestures.captured?.id === frame.id}
				focused={focusedFrameId === frame.id}
				{onIframe}
				{onRenderError}
			/>
		{/each}
		<!-- After the frames so handles paint above the iframes (no frame sets a z-index). Edit only
		     (15c): leaving Edit removes them, which reverts a running width change. -->
		{#if mode === 'edit'}
		{#each frames as frame (frame.id)}
			{const target = $derived({ id: frame.id, kind: 'resize' as const })}
			<!-- Pointer only: in Edit the keyboard sets the width with Alt+←/→ on the frame's stop. -->
			<div
				class="resize-handle"
				aria-hidden="true"
				data-cd-frame-resize={frame.id}
				{@attach gestures.cancelResizeOnRemove}
				style:left="{frame.x + frame.width - HANDLE_SCREEN_WIDTH / zoom / 2}px"
				style:top="{frame.y}px"
				style:width="{HANDLE_SCREEN_WIDTH / zoom}px"
				style:height="{frame.height}px"
				onpointerdown={(event) => gestures.startFrameGesture(event, target)}
				onpointermove={(event) => gestures.moveFrameGesture(event, target)}
				onpointerup={(event) => gestures.endFrameGesture(event, target)}
				onpointercancel={(event) => gestures.endFrameGesture(event, target)}
				onlostpointercapture={(event) => gestures.endFrameGesture(event, target)}
			></div>
		{/each}
		{/if}
		{#each labels as label (label.id)}
			{const target = $derived({ id: label.id, kind: 'move' as const })}
			{const work = $derived(agentWork.get(label.id))}
			{#if rename?.frameId === label.id}
				<div
					class="label rename"
					style:left="{label.x}px"
					style:top="{label.y}px"
					style:width="{label.width}px"
					style:height="{label.height}px"
				>
					<input
						data-cd-frame-rename={label.id}
						aria-label="Rename frame {label.text}"
						value={rename.draft}
						maxlength={MAX_PAGE_TITLE_CHARS * 4}
						readonly={renamePending}
						aria-invalid={renameError !== undefined}
						aria-describedby={renameError === undefined ? undefined : RENAME_ERROR_ID}
						{@attach focusRenameField}
						oninput={(event) => onRenameEdit(event.currentTarget.value)}
						onkeydown={handleRenameKeydown}
						onblur={handleRenameBlur}
						onpointerdown={stopAtField}
						onwheel={stopAtField}
					/>
					{#if renameError !== undefined}
						<div class="rename-error">
							<Message tone="error" role="alert" id={RENAME_ERROR_ID}>{renameError}</Message>
						</div>
					{/if}
				</div>
			{:else}
				<!-- Roving: only the stop's label is in Tab order. -->
				<button
					type="button"
					class={['label', { active: label.id === activeId }]}
					data-cd-frame-label={label.id}
					data-vscode-context={menuContext(label.id)}
					{@attach gestures.releaseOnRemove}
					tabindex={label.id === stopId ? 0 : -1}
					aria-label="Frame {label.text}, {label.width} px wide{work === undefined
						? ''
						: agentWorkSuffix({ kind: work.kind })}"
					aria-keyshortcuts={labelShortcuts}
					style:left="{label.x}px"
					style:top="{label.y}px"
					style:width="{label.width}px"
					style:height="{label.height}px"
					onpointerdown={(event) => gestures.startFrameGesture(event, target)}
					onpointermove={(event) => gestures.moveFrameGesture(event, target)}
					onpointerup={(event) => gestures.endFrameGesture(event, target)}
					onpointercancel={(event) => gestures.endFrameGesture(event, target)}
					onlostpointercapture={(event) => gestures.endFrameGesture(event, target)}
					onkeydown={(event) => handleLabelKeydown(event, label.id)}
					onkeyup={(event) => gestures.handleFrameKeyup(event, label.id)}
					ondblclick={() => onRenameStart(label.id)}
					onfocus={(event) => {
						onStopFocus(label.id);
						revealFocused(event);
					}}
					onblur={() => gestures.handleFrameBlur(label.id)}
				>
					<span class="label-chip">
						<span class="label-grip"><Icon name="gripper" size={12} /></span>
						<!-- Middle truncation: the head ellipsizes, the tail always shows. -->
						<!-- No whitespace between the spans: the title's text reads as one string. -->
						<span class="label-name"
							>{#if label.head !== ''}<span class="label-head">{label.head}</span>{/if}<span
								class="label-tail">{label.tail}</span
							></span
						>
						{#if work !== undefined}
							<Dot />
						{/if}
						{#if label.size !== ''}
							<span class="label-size">{label.size}</span>
						{/if}
					</span>
				</button>
			{/if}
		{/each}
		{#each headings as heading (heading.group)}
			<div
				class="heading"
				data-cd-group-heading={heading.group}
				style:left="{heading.x}px"
				style:top="{heading.y}px"
				style:width="{heading.width}px"
				style:height="{heading.height}px"
			>
				<span class="heading-text">{heading.group}</span>
			</div>
		{/each}
	</div>
	<Overlay hover={hoverOutline} pick={pickOutline} flash={flashOutline} drop={dropOutline} />
	<!-- aria-hidden: the toolbar's live region already announces the mode. -->
	{#if mode !== 'interact'}
		{const hint = $derived(MODE_HINTS[mode])}
		<div class="mode-hint" aria-hidden="true">
			<span class="hint-icon"><Icon name={hint.icon} size={14} /></span>
			{#if pickHint !== ''}
				{pickHint}
			{:else}
				Click an element to {hint.verb} <span class="separator">·</span> <kbd>Esc</kbd> to leave
			{/if}
		</div>
	{/if}
	{@render children?.()}
</div>

<style>
	/* clip, not hidden: focusing a label must never scroll the viewport under the stage math. */
	.viewport {
		flex: 1 1 auto;
		position: relative;
		overflow: clip;
		background: var(--cd-bg-stage);
		min-height: 0;
		min-width: 0;
		touch-action: none;
		cursor: grab;
	}
	/* Script-only focus target (focusViewport), not a control. */
	.viewport:focus {
		outline: none;
	}
	.dragging {
		cursor: grabbing;
	}
	.layer {
		position: absolute;
		left: 0;
		top: 0;
		transform-origin: 0 0;
	}
	.label,
	.heading {
		position: absolute;
		pointer-events: none;
		white-space: nowrap;
		overflow: hidden;
		box-sizing: border-box;
	}
	/* The button is the whole band (the drag target); the chip hugs the text for the hover fill. */
	.label {
		display: flex;
		align-items: center;
		color: var(--cd-fg);
		font-size: var(--cd-fs-md);
		text-align: left;
		pointer-events: auto;
		cursor: grab;
	}
	.label-chip {
		display: inline-flex;
		align-items: center;
		gap: var(--cd-space-6);
		box-sizing: border-box;
		max-width: 100%;
		height: var(--cd-control-h-sm);
		padding: 0 var(--cd-space-6);
		border-radius: var(--cd-radius-sm);
		transition: background-color var(--cd-dur) var(--cd-ease);
	}
	.label:hover .label-chip {
		background: var(--cd-bg-hover);
	}
	.rename {
		overflow: visible;
	}
	.rename input {
		height: 100%;
		font-size: var(--cd-fs-md);
		padding: 0 var(--cd-space-6);
	}
	.rename-error {
		position: absolute;
		top: 100%;
		left: 0;
		width: max-content;
		max-width: 100%;
	}
	/* No frame icon at rest: the grip shows on hover and keyboard focus. */
	.label-grip {
		display: none;
		flex: none;
		color: var(--cd-fg-3);
	}
	.label:hover .label-grip,
	.label:focus-visible .label-grip {
		display: flex;
	}
	/* Contents: head, tail and size shrink as siblings in the chip, so the head yields first
	   (shrink weight), then the size text; the tail never shrinks. */
	.label-name {
		display: contents;
	}
	/* white-space: pre keeps a space at the split; a flex item would trim it. */
	.label-head {
		flex: 0 1000 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: pre;
	}
	.label-tail {
		flex: none;
		white-space: pre;
	}
	/* Head and tail are one string: cancel the chip's gap between them. */
	.label-head + .label-tail {
		margin-left: calc(-1 * var(--cd-space-6));
	}
	.label-size {
		flex: 0 1 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: clip;
		color: var(--cd-fg-2);
		font-size: var(--cd-fs-xs);
		font-variant-numeric: tabular-nums;
	}
	/* The active artboard reads through its label, not an outline on the frame. */
	.active {
		font-weight: var(--cd-weight-strong);
	}
	.heading {
		display: flex;
		align-items: center;
		color: var(--cd-fg-2);
		font: var(--cd-weight-strong) var(--cd-fs-xs) / var(--cd-lh-sm) var(--cd-font);
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}
	.heading-text {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.resize-handle {
		position: absolute;
		box-sizing: border-box;
		pointer-events: auto;
		cursor: ew-resize;
	}
	/* The bar: 4 × 36 screen px at any zoom, shown on hover and focus. */
	.resize-handle::after {
		content: '';
		position: absolute;
		top: 50%;
		left: 50%;
		width: calc(4px / var(--cd-stage-zoom));
		height: calc(36px / var(--cd-stage-zoom));
		border-radius: var(--cd-radius-pill);
		background: var(--cd-fg-3);
		transform: translate(-50%, -50%);
		opacity: 0;
		transition: opacity var(--cd-dur) var(--cd-ease);
	}
	.resize-handle:hover::after {
		opacity: 1;
	}
	.label:focus-visible {
		outline: calc(2px / var(--cd-stage-zoom)) solid var(--cd-focus);
		outline-offset: 0;
	}
	.mode-hint {
		position: absolute;
		top: var(--cd-space-12);
		left: 50%;
		display: inline-flex;
		align-items: center;
		gap: var(--cd-space-8);
		padding: var(--cd-space-4) var(--cd-space-8) var(--cd-space-4) var(--cd-space-10);
		border-radius: var(--cd-radius-pill);
		background: var(--cd-bg-widget);
		box-shadow: var(--cd-shadow-widget);
		color: var(--cd-fg);
		font-size: var(--cd-fs-sm);
		white-space: nowrap;
		transform: translateX(-50%);
		pointer-events: none;
	}
	.hint-icon {
		display: flex;
		color: var(--cd-accent);
	}
	.separator {
		color: var(--cd-fg-2);
	}
	/* Backs up pointer capture: sandboxed iframes must not swallow a drag that crosses them. */
	.dragging :global(iframe),
	.frame-gesture-move :global(iframe),
	.frame-gesture-resize :global(iframe) {
		pointer-events: none;
	}
	.frame-gesture-move {
		cursor: grabbing;
	}
	.frame-gesture-resize {
		cursor: ew-resize;
	}
</style>
