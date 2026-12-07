import { tick } from 'svelte';

import type { CanvasState } from './canvasState.svelte';
import {
	FRAME_TOAST_MS,
	type FrameRequest,
	type FrameToast,
	applyFrameAnswer,
	renameNeedsRequest,
	toastTimerRuns,
} from './frameActions';
import type {
	FrameActionMessage,
	FrameRequestMessage,
	FrameSavedMessage,
	PageFree,
	PagePost,
	UiErrorMessage,
} from './hostMessages';

type StageFocus = {
	focusStop: (id: string, options: { reveal: boolean }) => void;
	focusViewport: () => void;
};

// 13l, created once by DesignPage: the frame rename field, the one frame request in flight, the
// Undo toast and its timer. Rules live in frameActions.ts.
export class FrameActions {
	rename: { frameId: string; draft: string } | undefined = $state();
	renameError: string | undefined = $state();
	request: FrameRequest | undefined = $state.raw();
	toast: FrameToast | undefined = $state.raw();
	#hovered = $state(false);
	#focused = $state(false);
	// Set by a delete's or a restore's success; the snapshot that settles it moves focus. A delete
	// waits at most one snapshot that still lists its frame (one refresh may already be in flight).
	#focusAfter: { kind: 'deleted' | 'restored'; frameId: string; waits: number } | undefined =
		$state.raw();

	readonly #pageId: string;
	readonly #canvas: CanvasState;
	readonly #post: PagePost<FrameRequestMessage>;
	readonly #stage: () => StageFocus | undefined;

	constructor({
		pageId,
		canvas,
		post,
		stage,
	}: {
		pageId: string;
		canvas: CanvasState;
		post: PagePost<FrameRequestMessage>;
		stage: () => StageFocus | undefined;
	}) {
		this.#pageId = pageId;
		this.#canvas = canvas;
		this.#post = post;
		this.#stage = stage;

		// Restarts at the full 10 s whenever it may run again (hover or focus left, a new toast).
		$effect(() => {
			if (!toastTimerRuns({ toast: this.toast, paused: this.#hovered || this.#focused })) {
				return;
			}
			const timer = setTimeout(() => {
				this.toast = undefined;
			}, FRAME_TOAST_MS);
			return () => {
				clearTimeout(timer);
			};
		});
	}

	#labelOf = (id: string): string | undefined =>
		this.#canvas.frames.find((frame) => frame.id === id)?.label;

	#send = (
		request: Omit<FrameRequest, 'requestId'>,
		message: PageFree<FrameRequestMessage>,
	): void => {
		this.request = { ...request, requestId: message.requestId };
		this.#post(message);
	};

	// The field unmounts with the rename state: focus goes back to its label once it is rendered.
	#closeRename = (): void => {
		const frameId = this.rename?.frameId;
		const fieldHadFocus = document.activeElement?.matches('[data-cd-frame-rename]') === true;
		this.rename = undefined;
		this.renameError = undefined;
		if (fieldHadFocus && frameId !== undefined) {
			void tick().then(() => {
				this.#stage()?.focusStop(frameId, { reveal: false });
			});
		}
	};

	// Every entry point is a no-op while a request is in flight, so a newer delete never replaces a
	// toast whose Undo is in flight.
	startRename = (id: string): void => {
		const label = this.#labelOf(id);
		if (this.request !== undefined || label === undefined) {
			return;
		}
		this.rename = { frameId: id, draft: label };
		this.renameError = undefined;
	};

	editRename = (draft: string): void => {
		if (this.rename !== undefined) {
			this.rename = { ...this.rename, draft };
			this.renameError = undefined;
		}
	};

	submitRename = (): void => {
		const rename = this.rename;
		const label = rename === undefined ? undefined : this.#labelOf(rename.frameId);
		if (this.request !== undefined || rename === undefined || label === undefined) {
			return;
		}
		if (!renameNeedsRequest({ draft: rename.draft, label })) {
			this.#closeRename();
			return;
		}
		this.#send(
			{ kind: 'rename', frameId: rename.frameId, label: rename.draft.trim() },
			{
				type: 'frame:rename',
				requestId: crypto.randomUUID(),
				id: rename.frameId,
				label: rename.draft,
			},
		);
	};

	// Blur submits, except a draft the host just refused (unchanged since): that closes the field
	// instead of sending the same name again.
	blurRename = (): void => {
		if (this.renameError === undefined) {
			this.submitRename();
		} else {
			this.cancelRename();
		}
	};

	// A restore succeeded and its snapshot has not come yet: the stage is not empty.
	get restoreSettling(): boolean {
		return this.#focusAfter?.kind === 'restored';
	}

	// A blur after the field closed is a no-op: the state is already gone.
	cancelRename = (): void => {
		if (this.rename !== undefined && this.request?.kind !== 'rename') {
			this.#closeRename();
		}
	};

	deleteFrame = (id: string): void => {
		const frame = this.#canvas.frames.find((candidate) => candidate.id === id);
		if (this.request !== undefined || frame === undefined) {
			return;
		}
		const requestId = crypto.randomUUID();
		this.#send(
			{ kind: 'delete', frameId: id, label: frame.label || id },
			// A frame posted with hash '' (unreadable) is deleted without a base.
			frame.hash === ''
				? { type: 'frame:delete', requestId, id }
				: { type: 'frame:delete', requestId, id, hash: frame.hash },
		);
	};

	undoDelete = (): void => {
		const toast = this.toast;
		if (this.request !== undefined || toast?.deletionId === undefined || toast.restoring) {
			return;
		}
		this.toast = { ...toast, restoring: true };
		this.#send(
			{ kind: 'restore', frameId: toast.frameId, label: toast.label },
			{ type: 'frame:restore', requestId: crypto.randomUUID(), deletionId: toast.deletionId },
		);
	};

	dismissToast = (): void => {
		this.toast = undefined;
		this.#hovered = false;
		this.#focused = false;
	};

	// Pointer or focus inside the toast holds the timer; leaving restarts it.
	holdToast = (part: 'hover' | 'focus', held: boolean): void => {
		if (part === 'hover') {
			this.#hovered = held;
		} else {
			this.#focused = held;
		}
	};

	handleAnswer = (answer: FrameSavedMessage | UiErrorMessage): void => {
		const result = applyFrameAnswer({ request: this.request, toast: this.toast, answer });
		if (result === undefined) {
			return;
		}
		// The Undo button unmounts when a restore fails; focus inside goes to Dismiss, never body.
		const focusInToast =
			(document.activeElement?.closest('[data-cd-frame-toast]') ?? null) !== null;
		this.request = undefined;
		this.toast = result.toast;
		// A removed button fires no focusout: start from no hold, and the refocus below re-holds.
		this.#hovered = false;
		this.#focused = false;
		if (focusInToast && result.toast !== undefined) {
			void tick().then(() => {
				document
					.querySelector<HTMLElement>('[data-cd-frame-toast] button[aria-label="Dismiss"]')
					?.focus();
			});
		}
		if (result.renameError !== undefined) {
			this.renameError = result.renameError;
		}
		if (result.renamed !== undefined) {
			// The new name shows at once, before the refresh echoes it.
			this.#canvas.setFrameLabel(result.renamed.frameId, result.renamed.label);
			this.#closeRename();
		}
		if (result.deletedId !== undefined) {
			this.#focusAfter = { kind: 'deleted', frameId: result.deletedId, waits: 1 };
		} else if (result.restoredId !== undefined) {
			this.#focusAfter = { kind: 'restored', frameId: result.restoredId, waits: 0 };
		}
	};

	// The title menu runs the same flow as the keys; another page's or a gone frame's is dropped.
	handleAction = (message: FrameActionMessage): void => {
		if (message.pageId !== this.#pageId || this.#labelOf(message.frameId) === undefined) {
			return;
		}
		if (message.action === 'rename') {
			this.startRename(message.frameId);
		} else {
			this.deleteFrame(message.frameId);
		}
	};

	// After every snapshot. A rename field on a gone frame closes. A delete settles once a snapshot
	// drops its frame: focus left on it goes to the new stop when in view, else the viewport. A
	// restore settles at the next snapshot: focus goes to its label, else the viewport.
	framesChanged = (): void => {
		const ids = new Set(this.#canvas.frames.map((frame) => frame.id));
		if (this.rename !== undefined && !ids.has(this.rename.frameId)) {
			this.rename = undefined;
			this.renameError = undefined;
		}
		const focusAfter = this.#focusAfter;
		if (focusAfter === undefined) {
			return;
		}
		const listed = ids.has(focusAfter.frameId);
		if (focusAfter.kind === 'deleted' && listed) {
			this.#focusAfter =
				focusAfter.waits > 0 ? { ...focusAfter, waits: focusAfter.waits - 1 } : undefined;
			return;
		}
		this.#focusAfter = undefined;
		// Only while the panel has focus and nothing else took it: never pull focus out of the
		// user's chat, file or another control (13b).
		if (!document.hasFocus() || !focusIsLost(focusAfter.frameId)) {
			return;
		}
		void tick().then(() => {
			const stage = this.#stage();
			if (focusAfter.kind === 'restored' && listed) {
				this.#canvas.setStop(focusAfter.frameId);
				stage?.focusStop(focusAfter.frameId, { reveal: true });
			} else {
				stage?.focusViewport();
			}
		});
	};
}

// Focus on body, in a toast, or on the gone frame's label (still in the DOM until Svelte flushes).
const focusIsLost = (frameId: string): boolean => {
	const active = document.activeElement;
	return (
		active === null ||
		active === document.body ||
		active.closest('[data-cd-toast]') !== null ||
		active.closest('[data-cd-frame-label]')?.getAttribute('data-cd-frame-label') === frameId
	);
};
