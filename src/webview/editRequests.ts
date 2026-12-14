import type { EditChange, StyleField } from '../disk/editValues';
import { MAX_HISTORY_STEPS } from '../disk/layout';
import type { FrameRecord } from './canvasFrames';
import type {
	ArtboardEditedMessage,
	ArtboardPlacedMessage,
	ArtboardEditMessage,
	ArtboardHistoryMessage,
	HistoryStep,
	PageFree,
	UiErrorMessage,
} from './hostMessages';
import { canStep } from './undoRedo';

// Saves and undo / redo steps: one request in flight, the rest wait in order; a save goes out with
// the hash the previous answer brought (two commits on one base would conflict with the user's own
// save).
// ponytail: one in flight per panel, not per frame, and no timeout: a lost answer blocks later
// requests until the webview reloads. Upgrade path: per-frame queues and an answer timeout.
// ponytail: a written step reloads its frame (scroll and page state reset): the restored file is
// not in the live page. Upgrade path: the answer carries the restored text or style for
// cd:edit-apply.

export type EditField = 'text' | StyleField;

// Which element a draft and its save belong to, fixed when the draft starts (never at commit:
// the pick can move first). documentVersion: the frame's document then; a reload drops its preview.
export type EditKey = { frameId: string; sourceNumber: number; documentVersion: number };

// Values are the raw drafts: the host normalizes. liveText: the draft's baseline raw text node.
// A delete carries its toast label (13m), a move its live-region label (13n1); never sent.
export type EditCommit = { key: EditKey } & (
	| Exclude<EditChange, { field: 'delete' } | { field: 'move' }>
	| (Extract<EditChange, { field: 'delete' }> & { label: string })
	| (Extract<EditChange, { field: 'move' }> & { label: string })
);

// A step has no element and no preview: it undoes or redoes the frame's last own write.
// `expectedHash`: send only while the frame still holds it (13m: the delete toast's Undo must undo
// that delete, not a save made after it).
type QueuedRequest =
	| { kind: 'edit'; commit: EditCommit }
	| { kind: 'step'; frameId: string; step: HistoryStep; expectedHash?: string };

// baseVersion: the frame's document at send; a reload while in flight rebuilds it from the base.
type InFlight = QueuedRequest & { requestId: string; baseHash: string; baseVersion: number };

// `key`: the edit the copy is about, so a pick of another element clears it; undefined for a
// step's refusal (any new pick clears it).
type EditError = { message: string; key: EditKey | undefined };

export type EditRequestsState = {
	waiting: readonly QueuedRequest[];
	inFlight: InFlight | undefined;
	error: EditError | undefined;
};

export const NOT_SAVED_COPY = 'Not saved: the frame changed. Try again.';

const NOT_UNDONE_COPY = 'Not undone: the frame changed after the delete.';

export const INITIAL_EDIT_REQUESTS: EditRequestsState = {
	waiting: [],
	inFlight: undefined,
	error: undefined,
};

type SendFrame = Pick<
	FrameRecord,
	'id' | 'kind' | 'hash' | 'documentVersion' | 'canUndo' | 'canRedo'
>;

// A commit clears the error: the user moved on.
export const enqueueEdit = (state: EditRequestsState, commit: EditCommit): EditRequestsState => ({
	...state,
	waiting: [...state.waiting, { kind: 'edit', commit }],
	error: undefined,
});

// A step clears the error too. At most MAX_HISTORY_STEPS steps wait: a design script posting
// cd:key undo / redo in a loop cannot grow the queue or the writes it causes past what a history
// can hold; a further step is ignored.
export const enqueueStep = (
	state: EditRequestsState,
	request: { frameId: string; step: HistoryStep; expectedHash?: string },
): EditRequestsState =>
	state.waiting.filter((queued) => queued.kind === 'step').length >= MAX_HISTORY_STEPS
		? state
		: {
				...state,
				waiting: [...state.waiting, { kind: 'step', ...request }],
				error: undefined,
			};

// An edit that ended unsent. A copy already showing (a refusal from the same event) wins.
export const notSaved = (
	state: EditRequestsState,
	{ key, message = NOT_SAVED_COPY }: { key: EditKey | undefined; message?: string },
): EditRequestsState => (state.error === undefined ? { ...state, error: { message, key } } : state);

const isSendableEdit = (commit: EditCommit, frame: SendFrame | undefined): frame is SendFrame =>
	frame !== undefined &&
	frame.kind === 'iframe' &&
	frame.documentVersion === commit.key.documentVersion;

// The flag is read at send time: the answer to the request before it may have changed it. A tile
// steps too: it can be moved, and a frame with html history can become one (emptied, or a render
// error). An html step's answer leaves a tile's flags as they were until the write's
// canvas:updated (adoptEditAnswer takes iframes only).
const isSendableStep = (step: HistoryStep, frame: SendFrame | undefined): frame is SendFrame =>
	frame !== undefined && canStep(frame, step);

const requestFrameId = (request: QueuedRequest): string =>
	request.kind === 'step' ? request.frameId : request.commit.key.frameId;

// An edit whose frame left, became a tile or reloaded since its draft started is dropped with "Not
// saved" (its preview is gone); a step whose frame left, is a tile or has nothing to undo / redo
// any more is dropped silently. The loop goes on.
export const nextSend = ({
	state,
	frames,
	newRequestId,
}: {
	state: EditRequestsState;
	frames: readonly SendFrame[];
	newRequestId: () => string;
}): {
	state: EditRequestsState;
	send: PageFree<ArtboardEditMessage | ArtboardHistoryMessage> | undefined;
} => {
	if (state.inFlight !== undefined) {
		return { state, send: undefined };
	}
	let next = state;
	for (const [index, request] of state.waiting.entries()) {
		const frame = frames.find((candidate) => candidate.id === requestFrameId(request));
		if (request.kind === 'step') {
			if (!isSendableStep(request.step, frame)) {
				continue;
			}
			if (request.expectedHash !== undefined && frame.hash !== request.expectedHash) {
				next = notSaved(next, { key: undefined, message: NOT_UNDONE_COPY });
				continue;
			}
			const requestId = newRequestId();
			return {
				state: {
					...next,
					waiting: state.waiting.slice(index + 1),
					inFlight: {
						...request,
						requestId,
						baseHash: frame.hash,
						baseVersion: frame.documentVersion,
					},
				},
				send: { type: 'artboard:history', requestId, frameId: request.frameId, step: request.step },
			};
		}
		const { commit } = request;
		if (!isSendableEdit(commit, frame)) {
			next = notSaved(next, { key: commit.key });
			continue;
		}
		const requestId = newRequestId();
		const base = {
			type: 'artboard:edit',
			requestId,
			frameId: commit.key.frameId,
			sourceNumber: commit.key.sourceNumber,
			hash: frame.hash,
		} as const;
		// The delete and the move first: their `field` is not 'text', and they have no styles.
		const send: PageFree<ArtboardEditMessage> =
			'field' in commit && commit.field === 'delete'
				? { ...base, field: 'delete', tagName: commit.tagName }
				: 'field' in commit && commit.field === 'move'
					? 'direction' in commit
						? { ...base, field: 'move', tagName: commit.tagName, direction: commit.direction }
						: {
								...base,
								field: 'move',
								tagName: commit.tagName,
								targetNumber: commit.targetNumber,
								position: commit.position,
							}
					: 'styles' in commit
						? { ...base, styles: commit.styles }
						: commit.field === 'inline'
							? { ...base, field: 'inline', runs: commit.runs, liveRuns: commit.liveRuns }
							: { ...base, field: 'text', value: commit.value, liveText: commit.liveText };
		return {
			state: {
				...next,
				waiting: state.waiting.slice(index + 1),
				inFlight: {
					...request,
					requestId,
					baseHash: frame.hash,
					baseVersion: frame.documentVersion,
				},
			},
			send,
		};
	}
	return { state: { ...next, waiting: [] }, send: undefined };
};

export type EditAnswerStep = {
	state: EditRequestsState;
	// Success only. `previewed`: the iframe already shows the answer (an edit); a step shows it only
	// after its reload, so its measured height is not the answer's. `baseVersion`: the frame's
	// document at send.
	adopt:
		| {
				answer: ArtboardEditedMessage;
				baseHash: string;
				baseVersion: number;
				previewed: boolean;
		  }
		| undefined;
	// Refusal: frames whose previews must go (an in-flight edit's and every dropped waiting edit's).
	reloadFrameIds: string[];
	// A written step: the caller reloads the frame if the adopt applied, and announces it.
	// `baseHash`: the frame's hash the step was sent against.
	stepDone: { frameId: string; step: HistoryStep; baseHash: string } | undefined;
	// A written placement step (artboard:placed): the caller takes the flags and announces it; it
	// reloads nothing, since the placement arrives in the host's next canvas:updated.
	placeDone: { frameId: string; step: HistoryStep; canUndo: boolean; canRedo: boolean } | undefined;
	// A written delete: the caller reloads the frame if the adopt applied (every later source
	// number shifted), and shows the toast.
	deleteDone:
		| {
				frameId: string;
				sourceNumber: number;
				baseHash: string;
				label: string;
				lostComments: number | undefined;
		  }
		| undefined;
	// Every adopted move answer (13n1), written or same bytes. `movedTo`: the element's number in
	// the new document, when the host sent it. `direction`: none for a drop (13n2).
	moveDone:
		| {
				frameId: string;
				sourceNumber: number;
				movedTo: number | undefined;
				baseHash: string;
				direction: 'earlier' | 'later' | undefined;
				label: string;
		  }
		| undefined;
	// Every adopted in-place text answer. `removed`: the numbered elements it removed (later numbers
	// shifted, so the caller reloads the frame when it is over 0).
	textDone: { frameId: string; sourceNumber: number; removed: number } | undefined;
};

const deleteOf = (request: QueuedRequest): Extract<EditCommit, { field: 'delete' }> | undefined =>
	request.kind === 'edit' && 'field' in request.commit && request.commit.field === 'delete'
		? request.commit
		: undefined;

const moveOf = (request: QueuedRequest): Extract<EditCommit, { field: 'move' }> | undefined =>
	request.kind === 'edit' && 'field' in request.commit && request.commit.field === 'move'
		? request.commit
		: undefined;

// A delete or a move: the live DOM is not previewed, so a refusal has no preview to drop.
const isUnpreviewed = (request: QueuedRequest): boolean =>
	deleteOf(request) !== undefined || moveOf(request) !== undefined;

// A delete or a move of `frameId` in flight or waiting (13n1: a second move press is ignored).
export const hasStructuralEdit = (state: EditRequestsState, frameId: string): boolean =>
	[state.inFlight, ...state.waiting].some(
		(request) =>
			request !== undefined && isUnpreviewed(request) && requestFrameId(request) === frameId,
	);

const moveDoneOf = (
	inFlight: InFlight,
	movedTo: number | undefined,
): EditAnswerStep['moveDone'] => {
	const commit = moveOf(inFlight);
	return commit === undefined
		? undefined
		: {
				frameId: commit.key.frameId,
				sourceNumber: commit.key.sourceNumber,
				movedTo,
				baseHash: inFlight.baseHash,
				direction: 'direction' in commit ? commit.direction : undefined,
				label: commit.label,
			};
};

const textDoneOf = (inFlight: InFlight, removed: number | undefined): EditAnswerStep['textDone'] =>
	inFlight.kind === 'edit' && 'field' in inFlight.commit && inFlight.commit.field === 'inline'
		? {
				frameId: inFlight.commit.key.frameId,
				sourceNumber: inFlight.commit.key.sourceNumber,
				removed: removed ?? 0,
			}
		: undefined;

const deleteDoneOf = (
	inFlight: InFlight,
	lostComments: number | undefined,
): EditAnswerStep['deleteDone'] => {
	const commit = deleteOf(inFlight);
	return commit === undefined
		? undefined
		: {
				frameId: commit.key.frameId,
				sourceNumber: commit.key.sourceNumber,
				baseHash: inFlight.baseHash,
				label: commit.label,
				lostComments,
			};
};

// Only the in-flight request's answer counts (comment answers share ui:error; ids never match).
export const answerEdit = (
	state: EditRequestsState,
	message: ArtboardEditedMessage | ArtboardPlacedMessage | UiErrorMessage,
): EditAnswerStep => {
	const unchanged = {
		state,
		adopt: undefined,
		reloadFrameIds: [],
		stepDone: undefined,
		deleteDone: undefined,
		moveDone: undefined,
		textDone: undefined,
		placeDone: undefined,
	};
	const inFlight = state.inFlight;
	if (inFlight === undefined || message.requestId !== inFlight.requestId) {
		return unchanged;
	}
	const frameId = requestFrameId(inFlight);
	if (message.type === 'artboard:placed') {
		if (message.frameId !== frameId || inFlight.kind !== 'step') {
			return unchanged;
		}
		return {
			...unchanged,
			state: { ...state, inFlight: undefined },
			placeDone: {
				frameId,
				step: inFlight.step,
				canUndo: message.canUndo,
				canRedo: message.canRedo,
			},
		};
	}
	if (message.type === 'artboard:edited') {
		if (message.frameId !== frameId) {
			return unchanged;
		}
		return {
			state: { ...state, inFlight: undefined },
			adopt: {
				answer: message,
				baseHash: inFlight.baseHash,
				baseVersion: inFlight.baseVersion,
				// A delete or a move is never previewed: the live DOM still holds the old order.
				previewed: inFlight.kind === 'edit' && !isUnpreviewed(inFlight),
			},
			reloadFrameIds: [],
			stepDone:
				inFlight.kind === 'step'
					? { frameId, step: inFlight.step, baseHash: inFlight.baseHash }
					: undefined,
			deleteDone: deleteDoneOf(inFlight, message.lostComments),
			moveDone: moveDoneOf(inFlight, message.movedTo),
			textDone: textDoneOf(inFlight, message.removed),
			placeDone: undefined,
		};
	}
	// Every waiting request is dropped: steps silently (no preview), edits by reloading their frames;
	// a delete or a move has no preview, so it reloads nothing.
	const frameIds = new Set(
		[inFlight, ...state.waiting]
			.filter((request) => request.kind === 'edit' && !isUnpreviewed(request))
			.map(requestFrameId),
	);
	return {
		state: {
			waiting: [],
			inFlight: undefined,
			error: {
				message: message.message,
				key: inFlight.kind === 'edit' ? inFlight.commit.key : undefined,
			},
		},
		adopt: undefined,
		reloadFrameIds: [...frameIds],
		stepDone: undefined,
		deleteDone: undefined,
		moveDone: undefined,
		textDone: undefined,
		placeDone: undefined,
	};
};

// A new pick (not a re-post) of another element clears the copy; an empty pick never does.
export const clearErrorOnPick = (
	state: EditRequestsState,
	pick: { frameId: string; sourceNumber: number | null; repost: boolean },
): EditRequestsState => {
	const key = state.error?.key;
	if (state.error === undefined || pick.repost) {
		return state;
	}
	return key === undefined || key.frameId !== pick.frameId || key.sourceNumber !== pick.sourceNumber
		? { ...state, error: undefined }
		: state;
};
