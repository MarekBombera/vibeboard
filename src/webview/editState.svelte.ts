import { untrack } from 'svelte';

import type { CanvasState } from './canvasState.svelte';
import { COLOR_FIELDS, type StyleChange, type StyleField } from '../disk/editValues';
import type { TextRun } from '../disk/textRuns';
import { canonicalHex, pushRecent } from './colorMath';
import type { ChromePick } from './commentPick';
import type { CommentPicker } from './commentPicker.svelte';
import { frameLabel, liveRegionText } from './commentsPanel';
import {
	answerEdit,
	clearErrorOnPick,
	type EditField,
	type EditRequestsState,
	enqueueEdit,
	enqueueStep,
	hasStructuralEdit,
	INITIAL_EDIT_REQUESTS,
	nextSend,
	notSaved,
} from './editRequests';
import {
	baselinePreview,
	commitDraft,
	draftFate,
	draftPreview,
	type EditDraft,
	FIELD_ERROR_COPY,
	invalidDraftCopy,
	sameElement,
	startDraft,
	stylesCommit,
} from './editDrafts';
import {
	deleteRefusal,
	deleteToastText,
	elementLabel,
	type PendingPan,
	repickPanRect,
} from './elementDelete';
import {
	DRAG_REFUSED_COPY,
	type MoveDirection,
	moveAnnouncement,
	moveRefusal,
} from './elementMove';
import { FRAME_TOAST_MS } from './frameActions';
import { isRuntimePick, readSavedRecentColors, saveRecentColors } from './hostBridge.svelte';
import type { FramePickMessage } from './frame/frameMessages';
import type {
	ArtboardEditedMessage,
	ArtboardPlacedMessage,
	ArtboardEditMessage,
	ArtboardHistoryMessage,
	HistoryStep,
	PagePost,
	UiErrorMessage,
} from './hostMessages';
import { canStep, forwardedHistoryStep, type HistoryTarget, historyTarget } from './undoRedo';

// The element-delete toast: its frame's record hash when shown; any other hash closes it.
export type DeleteToast = { frameId: string; hash: string; text: string };

export class EditState {
	// Only the focused field gets input, but an invalid commit keeps its draft, so several can exist.
	drafts: Partial<Record<EditField, EditDraft>> = $state.raw({});
	requests: EditRequestsState = $state.raw(INITIAL_EDIT_REQUESTS);
	// The frame of the latest accepted Edit-mode pick from a frame that held focus, or of the last
	// posted frame:place (any mode). It outlives the
	// pick (a step's reload drops it) and mode switches; it clears when the frame leaves, and a
	// webview reload loses it.
	historyFrameId: string | undefined = $state(undefined);
	// Newest first, panel-wide, kept in webview state.
	recentColors: readonly string[] = $state.raw(readSavedRecentColors());
	#announcement = $state.raw({ text: '', sequence: 0 });
	// 13m: the element-delete toast and its hover / focus holds (FrameActions' toast rules).
	deleteToast: DeleteToast | undefined = $state.raw();
	#toastHovered = $state(false);
	#toastFocused = $state(false);
	// The latest written delete or move this page session (`sourceNumber`: the element's number
	// before it): its undo re-picks, its redo flashes.
	// ponytail: only the latest structural edit gets this feedback; an older one undone later
	// reloads as any step does. Upgrade path: keep a structural mark on the history entries.
	#lastStructural:
		| { frameId: string; sourceNumber: number; baseHash: string; hash: string }
		| undefined;
	// After an adopted undo of it, or a written move: re-pick on the frame's next cd:ready, then pan
	// on its cd:pick.
	#pendingRepick: { frameId: string; sourceNumber: number; hash: string } | undefined;
	#pendingPan: PendingPan | undefined;

	readonly #canvas: CanvasState;
	readonly #picker: CommentPicker;
	readonly #post: PagePost<ArtboardEditMessage | ArtboardHistoryMessage>;

	readonly requestError = $derived(this.requests.error?.message);
	// After a written step or a saved Reset / Add border; a repeat still speaks (liveRegionText).
	readonly announcement = $derived(liveRegionText(this.#announcement));

	constructor({
		canvas,
		picker,
		post,
	}: {
		canvas: CanvasState;
		picker: CommentPicker;
		post: PagePost<ArtboardEditMessage | ArtboardHistoryMessage>;
	}) {
		this.#canvas = canvas;
		this.#picker = picker;
		this.#post = post;

		// Restarts at the full 10 s whenever it may run again (hover or focus left, a new delete).
		$effect(() => {
			if (this.deleteToast === undefined || this.#toastHovered || this.#toastFocused) {
				return;
			}
			const timer = setTimeout(() => {
				this.deleteToast = undefined;
			}, FRAME_TOAST_MS);
			return () => {
				clearTimeout(timer);
			};
		});

		// Leaving Edit drops a pending re-pick and pan.
		$effect(() => {
			if (this.#picker.picking.mode !== 'edit') {
				untrack(() => {
					this.#clearRepick();
				});
			}
		});
	}

	#clearRepick = (): void => {
		this.#pendingRepick = undefined;
		this.#pendingPan = undefined;
	};

	dismissDeleteToast = (): void => {
		this.deleteToast = undefined;
		this.#toastHovered = false;
		this.#toastFocused = false;
	};

	// Pointer or focus inside the toast holds the timer; leaving restarts it.
	holdDeleteToast = (part: 'hover' | 'focus', held: boolean): void => {
		if (part === 'hover') {
			this.#toastHovered = held;
		} else {
			this.#toastFocused = held;
		}
	};

	// The toast's Undo: one undo step of the toast's frame (not the history frame), sent only while
	// the frame still holds the delete's hash (a draft saved on blur by this click comes first).
	undoDeleteToast = (): void => {
		const toast = this.deleteToast;
		if (toast === undefined) {
			return;
		}
		this.dismissDeleteToast();
		this.#clearRepick();
		this.requests = enqueueStep(this.requests, {
			frameId: toast.frameId,
			step: 'undo',
			expectedHash: toast.hash,
		});
		this.#canvas.iframes.get(toast.frameId)?.focus();
		this.#pump();
	};

	// F-448: a pick the frame's runtime did not send (a design's forged cd:pick) is refused like one
	// with no edit target, so a real key or button never deletes or moves an element the user did
	// not pick.
	#runtimePickOr = (pick: ChromePick): ChromePick =>
		isRuntimePick(this.#canvas.iframes.get(pick.frameId), pick)
			? pick
			: { ...pick, edit: undefined };

	// Backspace / Delete forwarded from the frame or on its stop, or the inspector's button: remove
	// the picked element of `frameId`. False: no Edit pick in that live frame (the key is not
	// handled). A refusal shows its copy, sends nothing and is handled.
	handleDelete = (frameId: string): boolean => {
		const pick = this.#picker.picking.pick;
		const frame = this.#canvas.frames.find((candidate) => candidate.id === frameId);
		if (
			this.#picker.picking.mode !== 'edit' ||
			pick === undefined ||
			pick.frameId !== frameId ||
			frame?.kind !== 'iframe'
		) {
			return false;
		}
		const refusal = deleteRefusal(this.#runtimePickOr(pick));
		const sourceNumber = pick.edit?.sourceNumber;
		if (refusal !== undefined || sourceNumber == null) {
			this.requests = {
				...this.requests,
				error: {
					message: refusal ?? '',
					key:
						sourceNumber == null
							? undefined
							: { frameId, sourceNumber, documentVersion: frame.documentVersion },
				},
			};
			return true;
		}
		// The element is going: its open drafts end unsaved and unannounced.
		for (const draft of Object.values(this.drafts)) {
			if (sameElement(draft.key, pick)) {
				this.#endDraftSilently(draft);
			}
		}
		this.#clearRepick();
		this.requests = enqueueEdit(this.requests, {
			key: { frameId, sourceNumber, documentVersion: frame.documentVersion },
			field: 'delete',
			tagName: pick.tagName,
			label: elementLabel(pick),
		});
		this.#picker.clearPick();
		this.#canvas.iframes.get(frameId)?.focus();
		this.#pump();
		return true;
	};

	// Alt+↑ / Alt+↓ forwarded from the frame or on its stop, or the inspector's Move buttons: move the
	// picked element of `frameId` past its adjacent element sibling. False: no Edit pick in that live
	// frame (the key is not handled). A press while a move or delete of the frame is in flight or
	// waiting for its re-pick is ignored: against the old numbers it would end as "Not saved".
	// Focus is not moved: the frame, stop or button keeps it for the next press.
	handleMove = (frameId: string, direction: MoveDirection): boolean =>
		this.#move(frameId, { direction });

	// A person's in-place text edit (key port only), taken for the frame that sent it whatever the mode
	// or pick is now: the typing is already in its DOM. Keyed to the frame's document now, so a commit
	// waiting behind a save that reloads the frame is dropped with "Not saved".
	// ponytail: that drop loses the typing. Upgrade path: block a new edit start while a removing
	// save is in flight.
	handleTextCommit = (
		frameId: string,
		commit: { sourceNumber: number; runs: TextRun[]; liveRuns: TextRun[] },
	): void => {
		const frame = this.#canvas.frames.find((candidate) => candidate.id === frameId);
		if (frame?.kind !== 'iframe') {
			return;
		}
		this.requests = enqueueEdit(this.requests, {
			key: { frameId, sourceNumber: commit.sourceNumber, documentVersion: frame.documentVersion },
			field: 'inline',
			runs: commit.runs,
			liveRuns: commit.liveRuns,
		});
		this.#pump();
	};

	// Inspector Edit text: focus goes into the frame, which starts typing in place.
	handleEditText = (): void => {
		const pick = this.#picker.picking.pick;
		const sourceNumber = pick?.edit?.sourceNumber;
		if (this.#picker.picking.mode !== 'edit' || pick === undefined || sourceNumber == null) {
			return;
		}
		this.#canvas.iframes.get(pick.frameId)?.focus();
		this.#canvas.sendToFrame(pick.frameId, { type: 'cd:edit-text', sourceNumber });
	};

	// 13n2: a trusted drag's cd:drop (key port only) moves the pick to before or after the target.
	// A drop for another element than the pick (the pick changed under the drag) is ignored.
	// ponytail: as 13n1, a drop ignored while a structural edit is in flight is silent.
	handleDrop = (
		frameId: string,
		drop: { sourceNumber: number; targetNumber: number; position: 'before' | 'after' },
	): void => {
		if (this.#picker.picking.pick?.edit?.sourceNumber === drop.sourceNumber) {
			this.#move(frameId, { targetNumber: drop.targetNumber, position: drop.position });
		}
	};

	// 13n2: the frame refused a drag (CSS sets the element's place): the copy goes to the inspector's
	// error region, keyed to the pick as a move refusal is. A copy already showing wins: the window
	// path is untrusted, so a forged refusal never hides a real "Not saved" (F-470).
	// ponytail: a second refused drag sets the same text, which a screen reader may not announce
	// again. Upgrade path: clear and re-set the region across a frame.
	handleDragRefused = (frameId: string): void => {
		const pick = this.#picker.picking.pick;
		const frame = this.#canvas.frames.find((candidate) => candidate.id === frameId);
		if (
			this.#picker.picking.mode !== 'edit' ||
			pick === undefined ||
			pick.frameId !== frameId ||
			frame?.kind !== 'iframe'
		) {
			return;
		}
		const sourceNumber = pick.edit?.sourceNumber;
		this.requests = notSaved(this.requests, {
			message: DRAG_REFUSED_COPY,
			key:
				sourceNumber == null
					? undefined
					: { frameId, sourceNumber, documentVersion: frame.documentVersion },
		});
	};

	#move = (
		frameId: string,
		to: { direction: MoveDirection } | { targetNumber: number; position: 'before' | 'after' },
	): boolean => {
		const pick = this.#picker.picking.pick;
		const frame = this.#canvas.frames.find((candidate) => candidate.id === frameId);
		if (
			this.#picker.picking.mode !== 'edit' ||
			pick === undefined ||
			pick.frameId !== frameId ||
			frame?.kind !== 'iframe'
		) {
			return false;
		}
		if (hasStructuralEdit(this.requests, frameId) || this.#pendingRepick?.frameId === frameId) {
			return true;
		}
		const refusal = moveRefusal(this.#runtimePickOr(pick));
		const sourceNumber = pick.edit?.sourceNumber;
		if (refusal !== undefined || sourceNumber == null) {
			this.requests = {
				...this.requests,
				error: {
					message: refusal ?? '',
					key:
						sourceNumber == null
							? undefined
							: { frameId, sourceNumber, documentVersion: frame.documentVersion },
				},
			};
			return true;
		}
		this.#clearRepick();
		this.requests = enqueueEdit(this.requests, {
			key: { frameId, sourceNumber, documentVersion: frame.documentVersion },
			field: 'move',
			tagName: pick.tagName,
			...to,
			label: elementLabel(pick),
		});
		this.#pump();
		return true;
	};

	// $derived.by, not $derived: #canvas and #picker are set in the constructor, and only the lazy
	// function form may read them (TS2729); nothing reads these during field initialization.
	readonly history: HistoryTarget | undefined = $derived.by(() =>
		historyTarget({ frames: this.#canvas.frames, frameId: this.historyFrameId }),
	);

	// The style fields with an open draft for the picked element: editableSections keeps them shown
	// while an emptied box's preview says they are unset.
	readonly drafted: ReadonlySet<StyleField> = $derived.by(() => {
		const pick = this.#picker.picking.pick;
		return new Set(
			Object.values(this.drafts).flatMap((draft) =>
				draft.field === 'text' || !sameElement(draft.key, pick) ? [] : [draft.field],
			),
		);
	});

	fieldError = (field: EditField): string | undefined => {
		const error = this.drafts[field]?.error;
		return error === undefined ? undefined : FIELD_ERROR_COPY[error];
	};

	#pump = (): void => {
		const step = nextSend({
			state: this.requests,
			frames: this.#canvas.frames,
			newRequestId: () => crypto.randomUUID(),
		});
		this.requests = step.state;
		if (step.send !== undefined) {
			this.#post(step.send);
		}
	};

	#announce = (text: string): void => {
		this.#announcement = { text, sequence: this.#announcement.sequence + 1 };
	};

	#documentVersion = (pick: ChromePick | undefined): number =>
		this.#canvas.frames.find((candidate) => candidate.id === pick?.frameId)?.documentVersion ?? -1;

	#setDraft = (field: EditField, draft: EditDraft | undefined): void => {
		const { [field]: _dropped, ...rest } = this.drafts;
		this.drafts = draft === undefined ? rest : { ...rest, [field]: draft };
	};

	// The draft ends unsent and its preview goes; `revert` false when the document is gone anyway.
	#dropDraft = (draft: EditDraft, revert: boolean): void => {
		if (revert && draft.previewed) {
			this.#canvas.sendToFrame(draft.key.frameId, baselinePreview(draft));
		}
		this.#setDraft(draft.field, undefined);
		this.requests = notSaved(this.requests, { key: draft.key });
	};

	// Focus on any inspector control: the frame re-describes the pick first, so the baseline a
	// draft or a choice takes is fresh (a design's script may have changed the style since).
	handleFieldFocus = (): void => {
		const pick = this.#picker.picking.pick;
		if (pick !== undefined) {
			this.#canvas.sendToFrame(pick.frameId, { type: 'cd:pick-refresh' });
		}
	};

	// Ends unsent and unannounced: the user moved to another control of the same element.
	#endDraftSilently = (draft: EditDraft): void => {
		if (draft.previewed) {
			this.#canvas.sendToFrame(draft.key.frameId, baselinePreview(draft));
		}
		this.#setDraft(draft.field, undefined);
	};

	// One open draft per element: a valid one is saved first, the rest end silently, so no save of
	// this element lands between another draft's start and its commit (a stale baseline).
	// `field` undefined ends them all (a choice, Reset or Add border).
	#endOtherDrafts = (field: EditField | undefined): void => {
		const pick = this.#picker.picking.pick;
		for (const draft of Object.values(this.drafts)) {
			if (draft.field === field || !sameElement(draft.key, pick)) {
				continue;
			}
			if (commitDraft(draft).kind === 'save') {
				this.#commit(draft, { ending: 'field' });
			} else {
				this.#endDraftSilently(draft);
			}
		}
	};

	handleFieldInput = (field: EditField, value: string): void => {
		const pick = this.#picker.picking.pick;
		const existing = this.drafts[field];
		// The others end before this draft reads its baseline, so their reverts land first (D5).
		if (existing === undefined) {
			this.#endOtherDrafts(field);
		}
		const draft =
			existing === undefined
				? startDraft({ pick, documentVersion: this.#documentVersion(pick), field, value })
				: { ...existing, value, error: undefined };
		if (draft === undefined) {
			return;
		}
		const preview = draftPreview(draft);
		if (preview !== undefined) {
			this.#canvas.sendToFrame(draft.key.frameId, preview);
		}
		this.#setDraft(field, { ...draft, previewed: draft.previewed || preview !== undefined });
	};

	// A choice, Reset or Add border: one save of every change (one undo step). True when enqueued.
	handleStyleChanges = (changes: readonly StyleChange[], announcement?: string): boolean => {
		this.#endOtherDrafts(undefined);
		const pick = this.#picker.picking.pick;
		const verdict = stylesCommit({ pick, documentVersion: this.#documentVersion(pick), changes });
		if (verdict.kind === 'invalid') {
			this.requests = notSaved(this.requests, {
				key: verdict.key,
				message: FIELD_ERROR_COPY[verdict.error],
			});
			return false;
		}
		if (verdict.kind !== 'save') {
			return false;
		}
		this.#canvas.sendToFrame(verdict.commit.key.frameId, verdict.preview);
		this.requests = enqueueEdit(this.requests, verdict.commit);
		this.#pump();
		if (announcement !== undefined) {
			this.#announce(announcement);
		}
		return true;
	};

	// The page is going away: open drafts end unsaved, before the unmount blurs their field (a blur
	// commits). No revert: their document goes too.
	discardDrafts = (): void => {
		this.drafts = {};
	};

	handleFieldCommit = (field: EditField): void => {
		const draft = this.drafts[field];
		if (draft !== undefined) {
			this.#commit(draft, { ending: 'field' });
		}
	};

	#commit = (draft: EditDraft, { ending }: { ending: 'field' | 'pick' | 'step' }): void => {
		const verdict = commitDraft(draft);
		if (verdict.kind !== 'save' && verdict.revert !== undefined) {
			this.#canvas.sendToFrame(draft.key.frameId, verdict.revert);
		}
		if (verdict.kind === 'invalid') {
			if (ending === 'field') {
				this.#setDraft(draft.field, { ...draft, previewed: false, error: verdict.error });
			} else {
				this.#setDraft(draft.field, undefined);
				this.requests = notSaved(this.requests, {
					key: draft.key,
					message: invalidDraftCopy(verdict.error, ending),
				});
			}
			return;
		}
		this.#setDraft(draft.field, undefined);
		if (verdict.kind === 'save') {
			this.requests = enqueueEdit(this.requests, verdict.commit);
			this.#pump();
			// Recorded at enqueue: a save the host later refuses still counts (a convenience).
			const hex =
				draft.field !== 'text' && COLOR_FIELDS.has(draft.field)
					? canonicalHex(draft.value)
					: undefined;
			if (hex !== undefined) {
				this.recentColors = pushRecent(this.recentColors, hex);
				saveRecentColors(this.recentColors);
			}
		}
	};

	// After every pick message the picker accepted: drafts of another element commit, drafts of an
	// element that is no longer editable end, and a new pick of another element clears the copy.
	// Only a pick from the frame holding focus moves the history frame: a design's script can post a
	// pick without focus, but must not retarget Undo / Redo with it.
	handlePick = (message: FramePickMessage, frameId: string, senderHasFocus: boolean): void => {
		const pending = this.#pendingPan;
		if (pending?.frameId === frameId) {
			this.#pendingPan = undefined;
			const rect = repickPanRect(pending, message);
			if (rect !== undefined) {
				this.#canvas.revealBox(frameId, rect);
			}
		}
		const pick = this.#picker.picking.pick;
		if (pick === undefined || pick.frameId !== frameId) {
			return;
		}
		if (message.edit !== undefined) {
			if (senderHasFocus) {
				this.historyFrameId = frameId;
			}
			this.requests = clearErrorOnPick(this.requests, {
				frameId,
				sourceNumber: message.edit.sourceNumber,
				repost: message.repost,
			});
		}
		this.#settleDrafts();
	};

	// A frame document loaded (cd:ready): its drafts' previews are gone.
	handleFrameReady = (frameId: string): void => {
		// A new document: a pan still waiting for the old one's cd:pick-source answer is stale.
		if (this.#pendingPan?.frameId === frameId) {
			this.#pendingPan = undefined;
		}
		for (const draft of Object.values(this.drafts)) {
			if (draft.key.frameId === frameId) {
				this.#dropDraft(draft, false);
			}
		}
		// After the picker's cd:mode: the restored element is picked again, then panned to.
		const repick = this.#pendingRepick;
		if (repick?.frameId !== frameId) {
			return;
		}
		this.#pendingRepick = undefined;
		if (this.#picker.picking.mode === 'edit' && this.#isLiveFrame(frameId, repick.hash)) {
			this.#canvas.sendToFrame(frameId, {
				type: 'cd:pick-source',
				sourceNumber: repick.sourceNumber,
			});
			this.#pendingPan = { frameId, sourceNumber: repick.sourceNumber };
		}
	};

	handleFramesChanged = (): void => {
		if (
			this.historyFrameId !== undefined &&
			this.#canvas.frames.every((frame) => frame.id !== this.historyFrameId)
		) {
			this.historyFrameId = undefined;
		}
		// Cleared, not hidden: a later redo that returns the hash does not reopen it.
		const toast = this.deleteToast;
		if (toast !== undefined && !this.#isLiveFrame(toast.frameId, toast.hash)) {
			this.dismissDeleteToast();
		}
		for (const latch of [this.#pendingRepick, this.#pendingPan]) {
			if (latch !== undefined && !this.#isLiveFrame(latch.frameId)) {
				this.#clearRepick();
			}
		}
		this.#settleDrafts();
	};

	// A live iframe on the stage, holding `hash` when given.
	#isLiveFrame = (frameId: string, hash?: string): boolean => {
		const frame = this.#canvas.frames.find((candidate) => candidate.id === frameId);
		return frame?.kind === 'iframe' && (hash === undefined || frame.hash === hash);
	};

	// The Undo / Redo buttons and the key dispatcher's Cmd/Ctrl+Z. Open drafts commit first (valid
	// ones are saved, the rest end), so a step always follows the saves the user made.
	handleHistoryStep = (step: HistoryStep): void => {
		const target = this.history;
		if (target === undefined || !canStep(target, step)) {
			return;
		}
		for (const draft of Object.values(this.drafts)) {
			this.#commit(draft, { ending: 'step' });
		}
		this.#clearRepick();
		this.requests = enqueueStep(this.requests, { frameId: target.frameId, step });
		this.#pump();
	};

	// Escape in an inspector text field: its draft ends unsaved and its preview reverts, before
	// focus leaves (so the blur commit finds no draft).
	revertField = (field: string): void => {
		const draft = Object.values(this.drafts).find((candidate) => candidate.field === field);
		if (draft !== undefined) {
			this.#endDraftSilently(draft);
		}
	};

	// A frame's cd:key undo / redo is a request to check, not a keypress.
	handleFrameHistoryKey = (frameId: string, key: HistoryStep, senderHasFocus: boolean): void => {
		const step = forwardedHistoryStep({
			key,
			mode: this.#picker.picking.mode,
			senderFrameId: frameId,
			historyFrameId: this.historyFrameId,
			senderHasFocus,
		});
		if (step !== undefined) {
			this.handleHistoryStep(step);
		}
	};

	#settleDrafts = (): void => {
		const pick = this.#picker.picking.pick;
		for (const draft of Object.values(this.drafts)) {
			const frame = this.#canvas.frames.find((candidate) => candidate.id === draft.key.frameId);
			const fate = draftFate({ draft, frame, pick });
			if (fate === 'commit') {
				this.#commit(draft, { ending: 'pick' });
			} else if (fate === 'drop') {
				this.#dropDraft(draft, frame?.documentVersion === draft.key.documentVersion);
			}
		}
	};

	// Undo of the latest delete or move (adopted): re-pick the element at its old number on the
	// next cd:ready. Redo of it: flash the frame and bring it into view.
	#structuralStepFeedback = (
		done: { frameId: string; step: HistoryStep; baseHash: string },
		hash: string,
		adopted: boolean,
	): void => {
		const last = this.#lastStructural;
		if (last?.frameId !== done.frameId) {
			return;
		}
		if (done.step === 'undo' && adopted && done.baseHash === last.hash) {
			this.#pendingRepick = { frameId: done.frameId, sourceNumber: last.sourceNumber, hash };
		} else if (done.step === 'redo' && hash === last.hash) {
			this.#canvas.flashFrame(done.frameId);
			if (!this.#canvas.frameInView(done.frameId)) {
				this.#canvas.revealFrame(done.frameId);
			}
		}
	};

	// A written move reloads the frame (both ranges' numbers shifted) and re-picks the element by its
	// new number; any other pick in that frame holds an old number until the reload drops it, so it
	// is cleared now (F-449). Same bytes (identical siblings): no reload; the pick follows to the
	// twin at `movedTo`, so the next press moves on (F-450).
	// ponytail: not adopted (a newer post won and already reloaded the frame), the file moved but
	// the selection is lost. Upgrade path: re-pick against the newer document's numbers.
	#moveDone = (
		done: NonNullable<ReturnType<typeof answerEdit>['moveDone']>,
		hash: string,
		adopted: boolean,
	): void => {
		const { frameId, sourceNumber, movedTo, baseHash, direction, label } = done;
		const pick = this.#picker.picking.pick;
		const ownPick =
			pick === undefined || (pick.frameId === frameId && pick.edit?.sourceNumber === sourceNumber);
		if (adopted && hash !== baseHash) {
			const iframe = this.#canvas.iframes.get(frameId);
			const hadFocus = iframe !== undefined && document.activeElement === iframe;
			this.#canvas.reloadFrame(frameId);
			this.#clearFramePick(frameId);
			if (ownPick && movedTo !== undefined) {
				this.#pendingRepick = { frameId, sourceNumber: movedTo, hash };
			}
			this.#lastStructural = { frameId, sourceNumber, baseHash, hash };
			// The new document keeps keyboard focus for the next press, as a delete's frame does.
			if (hadFocus) {
				iframe.focus();
			}
		} else if (adopted && pick !== undefined && ownPick && movedTo !== undefined) {
			this.#canvas.sendToFrame(frameId, { type: 'cd:pick-source', sourceNumber: movedTo });
			this.#pendingPan = { frameId, sourceNumber: movedTo };
		}
		this.#announce(moveAnnouncement({ label, direction }));
	};

	// A kept pick in a frame about to reload carries pre-edit numbers: drop it.
	#clearFramePick = (frameId: string): void => {
		if (this.#picker.picking.pick?.frameId === frameId) {
			this.#picker.clearPick();
		}
	};

	// A posted frame:place (a move or resize): Undo follows the user's last change. The frame's delete
	// toast goes: the move is now on top, and the toast's Undo must undo the delete, not the move.
	followPlacement = (frameId: string): void => {
		this.historyFrameId = frameId;
		if (this.deleteToast?.frameId === frameId) {
			this.dismissDeleteToast();
		}
	};

	handleEditAnswer = (
		message: ArtboardEditedMessage | ArtboardPlacedMessage | UiErrorMessage,
	): void => {
		const step = answerEdit(this.requests, message);
		if (step.state === this.requests) {
			return;
		}
		this.requests = step.state;
		if (step.placeDone !== undefined) {
			const { frameId, step: done, canUndo, canRedo } = step.placeDone;
			this.#canvas.applyHistoryFlags(frameId, { canUndo, canRedo });
			const verb = done === 'undo' ? 'Undone' : 'Redone';
			this.#announce(`${verb} in ${frameLabel(this.#canvas.frames, frameId)}.`);
		}
		if (step.adopt !== undefined) {
			const { answer, baseVersion, previewed } = step.adopt;
			const versionBefore = this.#canvas.frames.find(
				(frame) => frame.id === answer.frameId,
			)?.documentVersion;
			const adopted = this.#canvas.adoptEditAnswer(step.adopt);
			// A reload rebuilt the iframe from the base while the edit was in flight: its preview is
			// gone, so show the adopted copy.
			if (adopted && previewed && versionBefore !== baseVersion) {
				this.#canvas.reloadFrame(answer.frameId);
			}
			if (step.stepDone !== undefined) {
				// Written either way; when a newer post won, it already reloaded the frame.
				if (adopted) {
					this.#canvas.reloadFrame(step.stepDone.frameId);
					// A kept pick holds pre-step numbers until cd:ready (F-458, as F-449).
					this.#clearFramePick(step.stepDone.frameId);
				}
				const verb = step.stepDone.step === 'undo' ? 'Undone' : 'Redone';
				this.#announce(`${verb} in ${frameLabel(this.#canvas.frames, step.stepDone.frameId)}.`);
				this.#structuralStepFeedback(step.stepDone, answer.hash, adopted);
			}
			if (step.deleteDone !== undefined) {
				// The live DOM still holds the element and every later number is one too high; when
				// a newer post won, it already reloaded the frame.
				if (adopted) {
					this.#canvas.reloadFrame(answer.frameId);
					this.#clearFramePick(answer.frameId);
				}
				const { frameId, sourceNumber, baseHash, label, lostComments } = step.deleteDone;
				this.#lastStructural = { frameId, sourceNumber, baseHash, hash: answer.hash };
				// ponytail: a frame:place posted while this delete was in flight (it is not queued)
				// can land on top of it, and this toast's Undo would then undo the move. The window is
				// one gesture between send and answer. Upgrade path: skip the toast when a frame:place
				// for this frame was posted after the delete was sent.
				this.deleteToast = {
					frameId,
					hash: answer.hash,
					text: deleteToastText({ label, lostComments }),
				};
			}
			if (step.moveDone !== undefined) {
				this.#moveDone(step.moveDone, answer.hash, adopted);
			}
			if (step.textDone !== undefined && step.textDone.removed > 0 && adopted) {
				// An emptied link or bold went: every later number shifted. The edited sentence is picked
				// again only when it still held the pick, never over the user's newer pick.
				const { frameId, sourceNumber } = step.textDone;
				const pick = this.#picker.picking.pick;
				const ownPick =
					pick === undefined ||
					(pick.frameId === frameId && pick.edit?.sourceNumber === sourceNumber);
				this.#canvas.reloadFrame(frameId);
				this.#clearFramePick(frameId);
				if (ownPick) {
					this.#pendingRepick = { frameId, sourceNumber, hash: answer.hash };
				}
			}
		}
		for (const frameId of step.reloadFrameIds) {
			this.#canvas.reloadFrame(frameId);
		}
		this.handleFramesChanged();
		this.#pump();
	};
}
