import { liveIframeIds, nextFrameId } from './canvasFrames';
import type { CanvasState } from './canvasState.svelte';
import { type CommentPicker, inspectorHasFocus, isTextEntry } from './commentPicker.svelte';
import type { CommentsState } from './commentsState.svelte';
import type { EditState } from './editState.svelte';
import { postGoTo } from './hostBridge.svelte';
import type { FrameForwardId } from './frame/forwardKeys';
import type { FrameMode } from './frame/frameMessages';
import type { PanelCommand } from './hostMessages';
import type { PinThread } from './pinThread.svelte';
import {
	escapeStep,
	type MatchContext,
	matchShortcut,
	shortcutApplies,
	type ShortcutId,
	SHORTCUTS,
	type Zone,
} from './shortcuts';
import { dismissTooltips } from './ui/tooltipDismiss';
import { canStep, historyKeyStep } from './undoRedo';
import { stepZoom } from './zoomChoices';

// Focus in one of these owns its keys: no table row fires (zone 'overlay').
const OVERLAYS =
	'[data-cd-pages-menu], [data-cd-comment-thread], [data-cd-comment-popover], [data-cd-shortcut-sheet]';

// An inspector field's wrapper: its text input carries data-cd-field, its colour swatch button does
// not.
const INSPECTOR_FIELD = '[data-cd-inspector] .field';

type ActionId = Exclude<FrameForwardId, 'undo' | 'redo'>;

// The page's one key dispatcher (13g1), created once by DesignPage: the window capture (undo /
// redo) and bubble listeners, a frame's forwarded cd:key, Enter on a frame stop, and the `?` sheet.
// The table and its rules live in shortcuts.ts; this applies them to the page's state.
export class PageKeys {
	sheetOpen = $state(false);
	#sheetReturn: HTMLElement | undefined;

	readonly #canvas: CanvasState;
	readonly #picker: CommentPicker;
	readonly #edit: EditState;
	readonly #comments: CommentsState;
	readonly #pinThread: PinThread;

	constructor({
		canvas,
		picker,
		edit,
		comments,
		pinThread,
	}: {
		canvas: CanvasState;
		picker: CommentPicker;
		edit: EditState;
		comments: CommentsState;
		pinThread: PinThread;
	}) {
		this.#canvas = canvas;
		this.#picker = picker;
		this.#edit = edit;
		this.#comments = comments;
		this.#pinThread = pinThread;
	}

	get #mode(): FrameMode {
		return this.#picker.picking.mode;
	}

	#zone = (target: EventTarget | null): Zone =>
		isTextEntry(target) || (target instanceof Element && target.closest(OVERLAYS) !== null)
			? 'overlay'
			: 'chrome';

	#context = (zone: Zone, phase: MatchContext['phase']): MatchContext => ({
		zone,
		phase,
		hasFrames: this.#canvas.frames.length > 0,
		hasLiveFrames: liveIframeIds(this.#canvas.frames).size > 0,
		hasStop: this.#canvas.stopId !== undefined,
		popoverOpen: this.#picker.draft !== undefined,
		mode: this.#mode,
		hasEditPick: this.#mode === 'edit' && this.#picker.picking.pick !== undefined,
	});

	// `reveal` pans an off-screen stop into view; N / Shift+N skip it (revealFrame placed the view).
	#focusStop = (id: string, reveal = true): void => {
		this.#canvas.setStop(id);
		this.#pinThread.stage?.focusStop(id, { reveal });
	};

	#moveStop = (direction: 'next' | 'previous'): void => {
		const id = nextFrameId({ frames: this.#canvas.frames, fromId: this.#canvas.stopId, direction });
		if (id !== undefined) {
			this.#canvas.revealFrame(id);
			this.#focusStop(id, false);
		}
	};

	// The Edit or Comment pick's box, else the stop's frame.
	#zoomToSelection = (): void => {
		const frames = this.#canvas.displayFrames;
		const pick = this.#mode === 'interact' ? undefined : this.#picker.picking.pick;
		const pickFrame = frames.find((frame) => frame.id === pick?.frameId);
		if (pick?.rect != null && pickFrame !== undefined) {
			const { x, y, width, height } = pick.rect;
			if (this.#canvas.zoomToBox({ x: pickFrame.x + x, y: pickFrame.y + y, width, height })) {
				return;
			}
		}
		const stopFrame = frames.find((frame) => frame.id === this.#canvas.stopId);
		if (stopFrame !== undefined) {
			const { x, y, width, height } = stopFrame;
			this.#canvas.zoomToBox({ x, y, width, height });
		}
	};

	// Rungs 4-6 of the Escape ladder and the popover's cancel; false when no rung applies, so the
	// key is not prevented. `from` is the frame a forwarded Escape came from.
	#escape = (from: string | undefined): boolean => {
		const pick = this.#picker.picking.pick;
		const step = escapeStep({
			mode: this.#mode,
			hasEditPick: this.#mode === 'edit' && pick !== undefined,
			popoverOpen: this.#picker.draft !== undefined,
			forwarded: from !== undefined,
		});
		if (step === 'cancel-draft') {
			this.#picker.handleCancel();
		} else if (step === 'deselect' && pick !== undefined) {
			// The inspector empties: focus in it would fall to body.
			const inInspector = inspectorHasFocus();
			this.#picker.clearPick();
			if (inInspector) {
				this.#focusStop(pick.frameId);
			}
		} else if (step === 'leave-mode') {
			this.#picker.handleChooseMode('interact');
		} else if (step === 'to-stop' && from !== undefined) {
			this.#focusStop(from);
		}
		return step !== undefined;
	};

	// Shift+C and the panel's close button. Closing the panel from inside it unmounts what held
	// focus: it goes to the stage.
	toggleCommentsPanel = (): void => {
		const inPanel = document.activeElement?.closest('#cd-comments-panel') != null;
		this.#comments.handleToggleCommentsPanel();
		if (inPanel) {
			this.#pinThread.stage?.focusViewport();
		}
	};

	// The dispatch map: one action per table row the chrome runs (undo / redo have their own path).
	// False means not handled (the key is not prevented).
	readonly #actions: Record<ActionId, (from: string | undefined) => boolean | void> = {
		'mode-interact': () => this.#picker.handleChooseMode('interact'),
		'mode-edit': () => this.#picker.handleChooseMode('edit'),
		'mode-comment': () => this.#picker.handleChooseMode('comment'),
		'comments-panel': () => this.toggleCommentsPanel(),
		'fit-all': () => this.#canvas.handleFit(),
		'zoom-selection': () => this.#zoomToSelection(),
		'zoom-100': () => this.#canvas.handlePreset(1),
		'zoom-in': () =>
			this.#canvas.handlePreset(
				stepZoom({ zoom: this.#canvas.committedView?.zoom ?? 1, direction: 'in' }),
			),
		'zoom-out': () =>
			this.#canvas.handlePreset(
				stepZoom({ zoom: this.#canvas.committedView?.zoom ?? 1, direction: 'out' }),
			),
		'next-frame': () => this.#moveStop('next'),
		'prev-frame': () => this.#moveStop('previous'),
		shortcuts: () => this.openSheet(),
		escape: (from) => this.#escape(from),
		'go-to': () => postGoTo(),
		// 13m: only forwarded (scope frame-stop: the anywhere path never matches it). The bridge
		// takes a forwarded delete only over the frame's key port, from a real key (runtime.ts
		// key channel, hostBridge.svelte.ts).
		'element-delete': (from) => from !== undefined && this.#edit.handleDelete(from),
		'element-move-earlier': (from) => from !== undefined && this.#edit.handleMove(from, 'earlier'),
		'element-move-later': (from) => from !== undefined && this.#edit.handleMove(from, 'later'),
	};

	#isAction = (id: ShortcutId | undefined): id is ActionId =>
		id !== undefined && Object.hasOwn(this.#actions, id);

	#run = (id: ActionId, from: string | undefined): boolean => this.#actions[id](from) !== false;

	// Capture: a Cmd/Ctrl+Z taken stops here, before VS Code's own webview keydown routing on the
	// window. It ignores defaultPrevented: VS Code's webview host may prevent undo / redo itself.
	handleCaptureKeydown = (event: KeyboardEvent): void => {
		// 15a: Escape dismisses a tooltip and stays free for its owner below. The escape row is a
		// bubble row, and 'chrome' so a focused field does not keep the tooltip up.
		if (matchShortcut(event, this.#context('chrome', 'bubble')) === 'escape') {
			dismissTooltips();
		}
		const id = matchShortcut(event, this.#context(this.#zone(event.target), 'capture'));
		if (id !== 'undo' && id !== 'redo') {
			return;
		}
		const history = this.#edit.history;
		const step = historyKeyStep({
			step: id,
			mode: this.#mode,
			canStep: history !== undefined && canStep(history, id),
		});
		if (step === undefined) {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		// stopPropagation skips the bubble listener, which ends the scroll-sink gesture: do it here.
		this.#canvas.endSinkGesture();
		this.#edit.handleHistoryStep(step);
	};

	// Every other `anywhere` row. A key an earlier owner prevented (a menu, popover, thread, a
	// running gesture) is theirs.
	handleKeydown = (event: KeyboardEvent): void => {
		this.#canvas.endSinkGesture();
		if (event.defaultPrevented) {
			return;
		}
		if (this.#zone(event.target) === 'overlay') {
			this.#revertField(event);
			return;
		}
		const id = matchShortcut(event, this.#context('chrome', 'bubble'));
		if (this.#isAction(id) && this.#run(id, undefined)) {
			event.preventDefault();
		}
	};

	// Rung 2 for inspector text fields: Escape reverts the field's draft (never commits it), then
	// focus goes to the picked element's frame; the pick stays.
	#revertField = (event: KeyboardEvent): void => {
		if (event.key !== 'Escape' || event.isComposing || !(event.target instanceof Element)) {
			return;
		}
		const field = event.target
			.closest(INSPECTOR_FIELD)
			?.querySelector('[data-cd-field]')
			?.getAttribute('data-cd-field');
		const frameId = this.#picker.picking.pick?.frameId;
		if (field == null || frameId === undefined) {
			return;
		}
		event.preventDefault();
		this.#edit.revertField(field);
		this.#canvas.iframes.get(frameId)?.focus();
	};

	// A frame's cd:key: only from the frame that holds focus, only in a mode that row forwards in,
	// and never while the add-comment popover is open (a design's script can post any cd:key).
	handleFrameKey = (frameId: string, id: FrameForwardId): void => {
		const iframe = this.#canvas.iframes.get(frameId);
		const row = SHORTCUTS.find((candidate) => candidate.id === id);
		if (
			iframe === undefined ||
			document.activeElement !== iframe ||
			!document.hasFocus() ||
			this.#picker.draft !== undefined ||
			row?.forwardedIn.includes(this.#mode) !== true
		) {
			return;
		}
		if (id === 'escape') {
			dismissTooltips();
		}
		if (id === 'undo' || id === 'redo') {
			this.#edit.handleFrameHistoryKey(frameId, id, true);
		} else {
			this.#run(id, frameId);
		}
	};

	// 13g2: a palette command runs what its key runs, when the key's rule holds for the page now (the
	// zone and an open sheet are ignored: the palette took focus). A mode command sets its mode (a key
	// toggles): in that mode already, nothing. Copy opens the comments panel first; handleCopyOpen
	// refuses with no open comments, a copy in flight or Copied showing.
	runCommand = (command: PanelCommand): void => {
		if (command === `mode-${this.#mode}`) {
			return;
		}
		if (command === 'copy-open-comments') {
			if (!this.#comments.commentsPanelOpen) {
				this.toggleCommentsPanel();
			}
			this.#comments.handleCopyOpen();
		} else if (shortcutApplies(command, this.#context('chrome', 'bubble'))) {
			this.#run(command, undefined);
		}
	};

	// Enter on a frame stop: Interact puts focus in the design; Edit and Comment also pick its first
	// element. Focus first, so the pick comes from the frame holding focus. A tile: nothing.
	enterFrame = (id: string): void => {
		const iframe = this.#canvas.iframes.get(id);
		if (iframe === undefined) {
			return;
		}
		iframe.focus();
		if (this.#mode !== 'interact') {
			this.#canvas.sendToFrame(id, { type: 'cd:pick-first' });
		}
	};

	openSheet = (): void => {
		if (this.sheetOpen) {
			return;
		}
		this.#sheetReturn =
			document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
		this.sheetOpen = true;
	};

	// After the dialog closed (Escape or Close), so the page is no longer inert: focus goes back.
	closeSheet = (): void => {
		this.sheetOpen = false;
		// What had focus may have gone while the sheet was open (its frame or pick removed).
		if (this.#sheetReturn?.isConnected === true) {
			this.#sheetReturn.focus();
		} else {
			this.#pinThread.stage?.focusViewport();
		}
		this.#sheetReturn = undefined;
	};
}
