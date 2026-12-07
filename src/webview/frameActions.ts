// 13l frame rename / delete / Undo rules (pure). FrameActions holds the state and does the I/O.

// The one frame request in flight. `label`: the submitted name (rename), or the frame's name when
// the delete or restore was sent (the toast's text).
export type FrameRequest = {
	requestId: string;
	kind: 'rename' | 'delete' | 'restore';
	frameId: string;
	label: string;
};

// `deletionId` undefined: no Undo (an error toast, kept until closed).
export type FrameToast = {
	message: string;
	label: string;
	frameId: string;
	deletionId: string | undefined;
	restoring: boolean;
};

type FrameAnswer =
	| { type: 'frame:saved'; requestId: string; deletionId?: string | undefined }
	| { type: 'ui:error'; requestId?: string | undefined; message: string };

export type FrameAnswerResult = {
	toast: FrameToast | undefined;
	// A rename's answer: the field closes on success, or shows the error and stays open.
	renamed?: { frameId: string; label: string };
	renameError?: string;
	// A restore's success: focus that frame once a snapshot lists it.
	restoredId?: string;
	// A delete's success: focus leaves the gone label once a snapshot drops it.
	deletedId?: string;
};

export const FRAME_TOAST_MS = 10_000;

const deletedToastText = (label: string): string => `Deleted "${label}"`;

// An unchanged name (after trim) sends nothing; anything else, empty included, goes to the host,
// whose title rule answers.
export const renameNeedsRequest = ({ draft, label }: { draft: string; label: string }): boolean =>
	draft.trim() !== label;

// The answer to the in-flight request, or undefined when it answers something else (UUIDs never
// cross-match), so the caller leaves its state alone.
export const applyFrameAnswer = ({
	request,
	toast,
	answer,
}: {
	request: FrameRequest | undefined;
	toast: FrameToast | undefined;
	answer: FrameAnswer;
}): FrameAnswerResult | undefined => {
	if (request === undefined || answer.requestId !== request.requestId) {
		return undefined;
	}
	const { kind, frameId, label } = request;
	if (answer.type === 'ui:error') {
		if (kind === 'rename') {
			return { toast, renameError: answer.message };
		}
		// A failed delete or restore keeps its message until closed, with no Undo.
		return {
			toast: { message: answer.message, label, frameId, deletionId: undefined, restoring: false },
		};
	}
	if (kind === 'rename') {
		return { toast, renamed: { frameId, label } };
	}
	if (kind === 'restore') {
		return { toast: undefined, restoredId: frameId };
	}
	return {
		toast: {
			message: deletedToastText(label),
			label,
			frameId,
			deletionId: answer.deletionId,
			restoring: false,
		},
		deletedId: frameId,
	};
};

// The 10 s close runs only for an Undo toast that is idle and has neither hover nor focus inside.
export const toastTimerRuns = ({
	toast,
	paused,
}: {
	toast: FrameToast | undefined;
	paused: boolean;
}): boolean => toast?.deletionId !== undefined && !toast.restoring && !paused;
