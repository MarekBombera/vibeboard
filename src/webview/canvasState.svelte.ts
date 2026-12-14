import { zoomMessage } from './screenRatio.svelte';
import { clearAssets } from './assetUrls';
import {
	adoptEditAnswer,
	withHistoryFlags,
	applyFrameHeight,
	demoteToTile,
	frameHeightsToSave,
	frameOutline,
	type FrameRecord,
	heightSaveNeeded,
	frameSizeText,
	titleParts,
	liveIframeIds,
	mergeCanvasFrames,
	readingOrder,
	reloadFrame,
	toChromeFrames,
	withGestureOverride,
} from './canvasFrames';
import {
	type ChromeFrameMessage,
	type FrameHeightMessage,
	type FrameRect,
	type FrameWheelMessage,
	PAN_RELEASE_MESSAGE,
} from './frame/frameMessages';
import {
	failFrameGesture,
	type FrameGesture,
	SCROLL_SINK_CENTER,
	SCROLL_SINK_ROOM,
	scrollSinkStep,
	settleFrameGesture,
	type StageFrameGesture,
	stepFrameGesture,
	type StageWheel,
	wheelToView,
} from './frameGesture';
import {
	postToFrame,
	readSavedFrameHeights,
	readSavedStageView,
	saveFrameHeights,
	saveStageView,
	relayPanMove,
} from './hostBridge.svelte';
import type {
	ArtboardEditedMessage,
	CanvasUpdatedMessage,
	FrameActivateMessage,
	FrameHeightsMessage,
	FramePlacement,
	FramePlaceMessage,
	PagePost,
	PostedComment,
} from './hostMessages';
import { MAX_POSTED_FRAME_HEIGHTS } from '../disk/layout';
import { JUMP_FLASH_MS } from './pins';
import type { SavedFrameHeights } from './savedState';
import {
	clampNumber,
	clampStageView,
	fitStageView,
	fitZoom,
	boxWhollyOnScreen,
	jumpStageView,
	layoutCanvasChrome,
	MIN_STAGE_ZOOM,
	panStage,
	stageToScreen,
	type StageView,
	zoomStageTo,
} from './stageGeometry';

// frame:heights waits this long after the last height change (13f1).
const HEIGHTS_POST_DEBOUNCE_MS = 500;

// Shift+2's zoom cap.
// ponytail: zoom to selection never goes past 200%, so a tiny pick stays small; upgrade is a
// cap that follows the pick size.
const MAX_SELECTION_ZOOM = 2;

export class CanvasState {
	frames: FrameRecord[] = $state.raw([]);
	artboardId = $state('');
	generation = $state('');
	nonce = $state('');
	errorMessage: string | undefined = $state();
	committedView: StageView | undefined = $state.raw();
	gesture: FrameGesture | undefined = $state.raw();
	// Set by the first canvas:updated, even one with no frames.
	framesKnown = $state(false);
	// The frame whose label was last focused, picked in or revealed (13g1 roving stage focus).
	#stopId: string | undefined = $state();
	// $state: the popover and the thread place themselves inside the viewport.
	viewportWidth = $state(0);
	viewportHeight = $state(0);

	// Not $state: read at message or handler time only.
	readonly iframes = new Map<string, HTMLIFrameElement>();
	// The page this state belongs to ('' is "no page"); only the saved stage view is matched to it.
	readonly #pageId: string;
	readonly #post: PagePost<FramePlaceMessage | FrameHeightsMessage | FrameActivateMessage>;
	// The saved view, only when it is this page's: another page's fits all instead.
	readonly #savedView: StageView | undefined;
	#stageView: StageView;
	// This page's heights from webview state at mount: new records of unchanged content start at
	// them, not at 800 (records then carry the seed as their measuredHeight / measuredHash).
	readonly #seedHeights: SavedFrameHeights;
	#initialViewApplied = false;
	// 13f1: the pending frame:heights post, and whether this session posted its first one.
	#heightsTimer: ReturnType<typeof setTimeout> | undefined;
	#heightsScheduled = false;
	// Scroll sink: where the last recentre landed, and the last frame wheel or sink pan.
	#sinkRestX = 0;
	#sinkRestY = 0;
	#lastSinkGestureAt = Number.NEGATIVE_INFINITY;
	// The one frame flash (13b Show; 13g2 reuses it): a sequence restarts the timer.
	#frameFlash: { frameId: string; sequence: number } | undefined = $state.raw();

	readonly displayFrames = $derived(
		withGestureOverride({ frames: this.frames, gesture: this.gesture }),
	);
	readonly layout = $derived(layoutCanvasChrome({ frames: toChromeFrames(this.displayFrames) }));
	readonly labels = $derived(
		this.layout.labels.map((box) => {
			const frame = this.displayFrames.find((candidate) => candidate.id === box.id);
			const text = frame?.label ?? '';
			return {
				...box,
				text,
				...titleParts(text),
				size: frame === undefined ? '' : frameSizeText(frame),
			};
		}),
	);
	// The stage's one tab stop: the last focused, picked or revealed frame, else the active
	// artboard's, else the first in reading order; re-chosen the same way when its frame leaves.
	readonly stopId: string | undefined = $derived.by(() => {
		const ids = new Set(this.frames.map((frame) => frame.id));
		if (this.#stopId !== undefined && ids.has(this.#stopId)) {
			return this.#stopId;
		}
		return ids.has(this.artboardId) ? this.artboardId : readingOrder(this.frames)[0]?.id;
	});
	// The flashed frame's whole rect in viewport px, for JUMP_FLASH_MS.
	readonly frameFlashOutline = $derived.by(() => {
		const frame = this.displayFrames.find(
			(candidate) => candidate.id === this.#frameFlash?.frameId,
		);
		return frame === undefined
			? undefined
			: frameOutline({
					view: this.committedView,
					frames: this.displayFrames,
					target: {
						frameId: frame.id,
						rect: { x: 0, y: 0, width: frame.width, height: frame.height },
					},
				});
	});
	// A pan keeps it equal, so a pan alone never resends cd:zoom.
	readonly #zoom = $derived(this.committedView?.zoom ?? 1);
	readonly transform = $derived(
		this.committedView === undefined
			? undefined
			: `translate(${this.committedView.x}px, ${this.committedView.y}px) scale(${this.committedView.zoom})`,
	);

	constructor({
		pageId,
		post,
	}: {
		pageId: string;
		post: PagePost<FramePlaceMessage | FrameHeightsMessage | FrameActivateMessage>;
	}) {
		this.#pageId = pageId;
		this.#post = post;
		const saved = readSavedStageView();
		this.#savedView =
			saved?.pageId === pageId ? { x: saved.x, y: saved.y, zoom: saved.zoom } : undefined;
		this.#stageView = this.#savedView ?? { x: 0, y: 0, zoom: 1 };
		this.#seedHeights = pageId === '' ? new Map() : readSavedFrameHeights(pageId);

		// A pending heights post dies with this page's state; the next session's first post repairs it.
		$effect(() => () => {
			clearTimeout(this.#heightsTimer);
		});

		// Every live frame learns the new zoom or calibration (a frame loaded later gets it on cd:ready).
		$effect(() => {
			const message = zoomMessage(this.#zoom);
			for (const frameId of this.iframes.keys()) {
				this.sendToFrame(frameId, message);
			}
		});

		$effect(() => {
			const move = (event: PointerEvent): void => {
				if (
					!event.isTrusted ||
					event.pointerType !== 'mouse' ||
					(event.buttons & 4) === 0 ||
					!this.#capturedFrame
				) {
					return;
				}
				const iframe = this.iframes.get(this.#capturedFrame);
				if (iframe && event.target !== iframe) {
					relayPanMove(iframe, event);
				}
			};
			window.addEventListener('pointermove', move, true);
			return () => window.removeEventListener('pointermove', move, true);
		});

		// Each flash restarts the timer.
		$effect(() => {
			if (this.#frameFlash === undefined) {
				return;
			}
			const timer = setTimeout(() => {
				this.#frameFlash = undefined;
			}, JUMP_FLASH_MS);
			return () => {
				clearTimeout(timer);
			};
		});
	}

	flashFrame = (id: string): void => {
		this.#frameFlash = { frameId: id, sequence: (this.#frameFlash?.sequence ?? 0) + 1 };
	};

	jumpFrame = (comment: PostedComment): FrameRecord | undefined =>
		liveIframeIds(this.frames).has(comment.frameId)
			? this.displayFrames.find((frame) => frame.id === comment.frameId)
			: undefined;

	// The view's one write path.
	commitStageView = (nextView: StageView): void => {
		const bounds = this.layout.bounds;
		if (bounds === null || this.viewportWidth === 0 || this.viewportHeight === 0) {
			return;
		}
		this.#stageView = clampStageView({
			view: nextView,
			bounds,
			viewportWidth: this.viewportWidth,
			viewportHeight: this.viewportHeight,
		});
		this.committedView = this.#stageView;
		saveStageView({ ...this.#stageView, pageId: this.#pageId });
	};

	// Once per page mount: later edits and artboard switches keep the user's view.
	#applyInitialView = (): void => {
		if (this.#initialViewApplied) {
			return;
		}
		if (this.layout.bounds === null || this.viewportWidth === 0 || this.viewportHeight === 0) {
			return;
		}
		this.commitStageView(
			this.#savedView === undefined
				? fitStageView({
						bounds: this.layout.bounds,
						viewportWidth: this.viewportWidth,
						viewportHeight: this.viewportHeight,
					})
				: this.#stageView,
		);
		this.#initialViewApplied = true;
	};

	applyCanvasUpdated = (message: CanvasUpdatedMessage): void => {
		this.artboardId = message.activeArtboardId;
		this.nonce = message.cspNonce;
		// Reload from disk shows a replaced asset: drop every cached copy before the frames re-stamp.
		if (message.reload === true) {
			clearAssets();
		}
		this.frames = mergeCanvasFrames({
			records: this.frames,
			frames: message.frames,
			seedHeights: this.#seedHeights,
			reload: message.reload === true,
		});
		// From the merged record, so a skipped stale pre-write post cannot move the label back.
		const active = this.frames.find((frame) => frame.id === message.activeArtboardId);
		this.generation =
			message.activeArtboardId === '' ? '' : String(active?.generation ?? message.generation);
		this.framesKnown = true;
		this.gesture = settleFrameGesture({
			gesture: this.gesture,
			diskPlacement: this.#diskPlacement,
		});
		this.errorMessage = undefined;
		if (this.frames.length === 0) {
			return;
		}
		// Once per session, so heights already in webview state reach a missing hint file.
		if (!this.#heightsScheduled) {
			this.#scheduleHeightsPost();
		}
		this.#applyInitialView();
		this.commitStageView(this.#stageView);
	};

	applyArtboardError = (message: string): void => {
		this.errorMessage = message;
		// The host posts this after the answering canvas:updated of a failed frame:place,
		// which is how a failure that leaves disk equal to base drops the preview.
		this.gesture = failFrameGesture(this.gesture);
	};

	// 13f2: the one frame:activate sender (title click, Enter on a title, a new pick). No chrome-side
	// dedup; the host writes only when the active frame or setter changes.
	activateFrame = (id: string): void => {
		this.#post({ type: 'frame:activate', id });
	};

	sendToFrame = (frameId: string, message: ChromeFrameMessage): void => {
		const iframe = this.iframes.get(frameId);
		if (iframe !== undefined) {
			postToFrame(iframe, message);
		}
	};

	// On the frame's cd:ready: the zoom its drag threshold and middle pan scale by (13n2 Step 7).
	sendZoom = (frameId: string): void => {
		this.sendToFrame(frameId, zoomMessage(this.#zoom));
	};

	// The frame that last posted cd:pan, so a release misrouted to the chrome reaches the frame
	// whose drag it ends, whatever is under the pointer (F-436).
	#panFrameId: string | undefined;
	#capturedFrame: string | undefined;
	handlePanCapture = (frameId: string, active: boolean): void => {
		if (active) {
			this.#capturedFrame = frameId;
		} else if (this.#capturedFrame === frameId) {
			this.#capturedFrame = undefined;
		}
	};

	handleFramePan = (frameId: string, deltaX: number, deltaY: number): void => {
		this.#panFrameId = frameId;
		this.handleDragPan(deltaX, deltaY);
	};

	releaseFramePan = (screenX: number, screenY: number): void => {
		const target = this.#capturedFrame ?? this.#panFrameId;
		this.#capturedFrame = undefined;
		if (target !== undefined) {
			this.sendToFrame(target, { type: PAN_RELEASE_MESSAGE, screenX, screenY });
			this.#panFrameId = undefined;
		}
	};

	handleStageWheel = (wheel: StageWheel): void => {
		this.commitStageView(wheelToView({ view: this.#stageView, wheel }));
	};

	// Frame records are replaced, never mutated: the pure rules return new objects.
	#updateFrame = (id: string, update: (record: FrameRecord) => FrameRecord): void => {
		this.frames = this.frames.map((record) => (record.id === id ? update(record) : record));
	};

	handleFrameHeight = (frameId: string, message: FrameHeightMessage): void => {
		const before = this.frames.find((record) => record.id === frameId);
		this.#updateFrame(frameId, (record) =>
			applyFrameHeight({ record, reported: message.height, measuredAt: message.width }),
		);
		this.commitStageView(this.#stageView);
		this.#saveFrameHeights({
			before,
			after: this.frames.find((record) => record.id === frameId),
		});
	};

	#saveFrameHeights = ({
		before,
		after,
	}: {
		before: FrameRecord | undefined;
		after: FrameRecord | undefined;
	}): void => {
		if (this.#pageId !== '' && heightSaveNeeded({ before, after })) {
			saveFrameHeights(this.#pageId, frameHeightsToSave(this.frames));
			this.#scheduleHeightsPost();
		}
	};

	// The host's placement hint (13f1): this page's saved heights, debounced; the map is taken now.
	// ponytail: at most MAX_POSTED_FRAME_HEIGHTS, in frame list order; a page with more frames
	// leaves the rest at the unmeasured height. Upgrade path: post in chunks.
	#scheduleHeightsPost = (): void => {
		if (this.#pageId === '') {
			return;
		}
		this.#heightsScheduled = true;
		const heights = Object.fromEntries(
			[...frameHeightsToSave(this.frames)]
				.slice(0, MAX_POSTED_FRAME_HEIGHTS)
				.map(([frameId, saved]) => [frameId, saved.height]),
		);
		clearTimeout(this.#heightsTimer);
		this.#heightsTimer = setTimeout(() => {
			this.#heightsTimer = undefined;
			if (Object.keys(heights).length > 0) {
				this.#post({ type: 'frame:heights', heights });
			}
		}, HEIGHTS_POST_DEBOUNCE_MS);
	};

	handleFrameWheel = (frame: FrameRecord, message: FrameWheelMessage): void => {
		// The gesture may leave this frame and continue as root scroll (handleSinkScroll).
		this.#lastSinkGestureAt = performance.now();
		const anchor = stageToScreen({
			view: this.#stageView,
			stageX: frame.x + message.x,
			stageY: frame.y + message.y,
		});
		this.handleStageWheel({
			deltaX: message.deltaX,
			deltaY: message.deltaY,
			zoom: message.ctrlKey,
			screenX: anchor.x,
			screenY: anchor.y,
		});
	};

	handleDragPan = (deltaX: number, deltaY: number): void => {
		this.commitStageView(panStage({ view: this.#stageView, deltaX, deltaY }));
	};

	recentreScrollSink = (): void => {
		window.scrollTo(SCROLL_SINK_CENTER, SCROLL_SINK_CENTER);
		this.#sinkRestX = window.scrollX;
		this.#sinkRestY = window.scrollY;
	};

	handleSinkScroll = (): void => {
		const now = performance.now();
		const step = scrollSinkStep({
			scrollX: window.scrollX,
			scrollY: window.scrollY,
			restX: this.#sinkRestX,
			restY: this.#sinkRestY,
			now,
			lastGestureAt: this.#lastSinkGestureAt,
		});
		if (step.recentre) {
			this.recentreScrollSink();
		}
		if (step.pan !== undefined) {
			this.#lastSinkGestureAt = now;
			this.handleDragPan(step.pan.deltaX, step.pan.deltaY);
		}
	};

	// A key with chrome focus ends the sink gesture, so the root scroll it causes (PageDown, Space,
	// arrows) never pans the stage.
	endSinkGesture = (): void => {
		this.#lastSinkGestureAt = Number.NEGATIVE_INFINITY;
	};

	// Here, not in theme.css, so SCROLL_SINK_ROOM stays the one constant (CSSOM passes the CSP).
	installScrollSink = (): void => {
		document.body.style.width = `calc(100% + ${SCROLL_SINK_ROOM}px)`;
		document.body.style.height = `calc(100% + ${SCROLL_SINK_ROOM}px)`;
		this.recentreScrollSink();
	};

	#diskPlacement = (id: string): FramePlacement | undefined => {
		const frame = this.frames.find((candidate) => candidate.id === id);
		return frame === undefined ? undefined : { x: frame.x, y: frame.y, width: frame.width };
	};

	// True when the step posted a frame:place (StageGestures tells a title click from a drag by it).
	handleFrameGesture = (event: StageFrameGesture): boolean => {
		const step = stepFrameGesture({
			gesture: this.gesture,
			event,
			diskPlacement: this.#diskPlacement,
			view: this.#stageView,
		});
		this.gesture = step.gesture;
		if (step.commit === undefined) {
			return false;
		}
		this.#post(step.commit);
		return true;
	};

	handleViewportSize = (width: number, height: number): void => {
		this.viewportWidth = width;
		this.viewportHeight = height;
		if (width === 0 || height === 0) {
			return;
		}
		this.#applyInitialView();
		this.commitStageView(this.#stageView);
	};

	handlePreset = (zoom: number): void => {
		this.commitStageView(
			zoomStageTo({
				view: this.#stageView,
				zoom,
				screenX: this.viewportWidth / 2,
				screenY: this.viewportHeight / 2,
			}),
		);
	};

	handleFit = (): void => {
		this.commitStageView(
			fitStageView({
				bounds: this.layout.bounds,
				viewportWidth: this.viewportWidth,
				viewportHeight: this.viewportHeight,
			}),
		);
	};

	// 13l: a rename's frame:saved shows the new name before the refresh echoes it.
	setFrameLabel = (id: string, label: string): void => {
		this.#updateFrame(id, (record) => ({ ...record, label }));
	};

	setStop = (id: string): void => {
		this.#stopId = id;
	};

	// Centres a frame (N, Shift+N); the zoom is lowered only when the frame would not fit.
	// ponytail: never raises the zoom, so N over tall frames ratchets it down until the user zooms
	// back; upgrade is restoring the zoom the walk started at.
	revealFrame = (id: string): void => {
		const frame = this.displayFrames.find((candidate) => candidate.id === id);
		if (
			frame === undefined ||
			this.committedView === undefined ||
			this.viewportWidth === 0 ||
			this.viewportHeight === 0
		) {
			return;
		}
		const size = { viewportWidth: this.viewportWidth, viewportHeight: this.viewportHeight };
		// The frame with its label above it, so the focused stop is in view too.
		const top = this.layout.labels.find((label) => label.id === id)?.y ?? frame.y;
		const height = frame.y + frame.height - top;
		this.commitStageView(
			jumpStageView({
				view: this.#stageView,
				center: { x: frame.x + frame.width / 2, y: top + height / 2 },
				fitZoom: fitZoom({ width: frame.width, height, ...size }),
				...size,
			}),
		);
	};

	// A frame-local box wholly inside the stage viewport; false with no frame, view or viewport.
	#boxInView = (frameId: string, rect: FrameRect): boolean => {
		const frame = this.displayFrames.find((candidate) => candidate.id === frameId);
		return (
			frame !== undefined &&
			boxWhollyOnScreen({
				view: this.committedView,
				frame,
				rect,
				viewportWidth: this.viewportWidth,
				viewportHeight: this.viewportHeight,
			})
		);
	};

	// 13m: the redo of a delete reveals its frame only when it is not wholly in view.
	frameInView = (id: string): boolean => {
		const frame = this.displayFrames.find((candidate) => candidate.id === id);
		return (
			frame !== undefined &&
			this.#boxInView(id, { x: 0, y: 0, width: frame.width, height: frame.height })
		);
	};

	// 13m: centres a frame-local box at the current zoom when it is not wholly in view (the element
	// an undo of a delete restored).
	revealBox = (frameId: string, rect: FrameRect): void => {
		const frame = this.displayFrames.find((candidate) => candidate.id === frameId);
		if (
			frame === undefined ||
			this.committedView === undefined ||
			this.viewportWidth === 0 ||
			this.viewportHeight === 0 ||
			this.#boxInView(frameId, rect)
		) {
			return;
		}
		this.commitStageView(
			jumpStageView({
				view: this.#stageView,
				center: { x: frame.x + rect.x + rect.width / 2, y: frame.y + rect.y + rect.height / 2 },
				fitZoom: undefined,
				viewportWidth: this.viewportWidth,
				viewportHeight: this.viewportHeight,
			}),
		);
	};

	// Shift+2: a stage-px box fills the view, zooming in or out (at most 200%). False for a zero box
	// or an unmeasured viewport.
	zoomToBox = (box: FrameRect): boolean => {
		const size = { viewportWidth: this.viewportWidth, viewportHeight: this.viewportHeight };
		const fit = fitZoom({ width: box.width, height: box.height, ...size });
		if (fit === undefined) {
			return false;
		}
		const zoom = clampNumber({ value: fit, min: MIN_STAGE_ZOOM, max: MAX_SELECTION_ZOOM });
		this.commitStageView(
			jumpStageView({
				view: { ...this.#stageView, zoom },
				center: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
				fitZoom: undefined,
				...size,
			}),
		);
		return true;
	};

	handleIframe = (id: string, iframe: HTMLIFrameElement | undefined): void => {
		if (iframe === undefined) {
			this.handlePanCapture(id, false);
			this.iframes.delete(id);
			return;
		}
		this.iframes.set(id, iframe);
	};

	handleRenderError = (id: string): void => {
		this.#updateFrame(id, demoteToTile);
	};

	// A placement step's answer: flags only; the placement comes with the next canvas:updated.
	applyHistoryFlags = (frameId: string, flags: { canUndo: boolean; canRedo: boolean }): void => {
		this.#updateFrame(frameId, (record) => withHistoryFlags(record, flags));
	};

	// The host's answer to an edit (`previewed`) or undo / redo based on `baseHash`; no reload. False
	// when a newer post already won and the record is unchanged.

	adoptEditAnswer = ({
		answer,
		baseHash,
		previewed,
	}: {
		answer: ArtboardEditedMessage;
		baseHash: string;
		previewed: boolean;
	}): boolean => {
		const record = this.frames.find((frame) => frame.id === answer.frameId);
		if (record === undefined) {
			return false;
		}
		const adopted = adoptEditAnswer({ record, answer, baseHash, previewed });
		if (adopted === record) {
			return false;
		}
		this.#updateFrame(answer.frameId, () => adopted);
		if (answer.frameId === this.artboardId) {
			this.generation = String(adopted.generation);
		}
		this.#saveFrameHeights({ before: record, after: adopted });
		return true;
	};

	// Rebuilds the iframe from the latest adopted copy: drops a refused edit's preview, and shows the
	// file a written undo / redo restored.
	reloadFrame = (id: string): void => {
		this.#updateFrame(id, reloadFrame);
	};
}
