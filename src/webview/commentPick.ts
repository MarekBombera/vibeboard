import {
	type ChromeFrameMessage,
	DROP_RELEASE_MESSAGE,
	type FrameHoverMessage,
	type FrameMessage,
	type FrameMode,
	type FramePickMessage,
	type FrameReadyMessage,
	type FrameRect,
} from './frame/frameMessages';

// Picking rules for both Comment and Edit mode.

// Frame data, untrusted: shown only as text.
export type ChromePick = { frameId: string; sequence: number } & Omit<FramePickMessage, 'type'>;

export type CommentPickState = {
	mode: FrameMode;
	// Frame-local rects as the frame reported them.
	hover: { frameId: string; rect: FrameRect } | undefined;
	pick: ChromePick | undefined;
	// 13n2: the drag's drop line (zero thickness on the drop axis), Edit mode only.
	drop: { frameId: string; rect: FrameRect } | undefined;
};

type FrameSend = { frameId: string; message: ChromeFrameMessage };

export type CommentPickStep = { state: CommentPickState; sends: FrameSend[] };

export type PickStepType = 'cd:pick-parent' | 'cd:pick-child';

export const INITIAL_COMMENT_PICK: CommentPickState = {
	mode: 'interact',
	hover: undefined,
	pick: undefined,
	drop: undefined,
};

const frameModeMessage = (mode: FrameMode): ChromeFrameMessage => ({ type: 'cd:mode', mode });

export const pressedMode = (current: FrameMode, pressed: FrameMode): FrameMode =>
	pressed === current ? 'interact' : pressed;

// Callers skip a repeat of the current mode, so a repeat never drops a pick or draft.
export const chooseMode = ({
	mode,
	frameIds,
}: {
	mode: FrameMode;
	frameIds: Iterable<string>;
}): CommentPickStep => {
	const message = frameModeMessage(mode);
	return {
		state: { mode, hover: undefined, pick: undefined, drop: undefined },
		sends: Array.from(frameIds, (frameId) => ({ frameId, message })),
	};
};

// A design script can post cd:hover / cd:pick any time, and a pick can be in flight across a mode
// change: an Edit-mode pick carries `edit`, a Comment-mode pick never does.
export const pickCounts = ({
	mode,
	message,
}: {
	mode: FrameMode;
	message: FrameHoverMessage | FramePickMessage;
}): boolean => {
	if (mode === 'interact') {
		return false;
	}
	if (message.type === 'cd:hover') {
		return true;
	}
	return (message.edit !== undefined) === (mode === 'edit');
};

export const keepLiveFrames = ({
	state,
	liveFrameIds,
}: {
	state: CommentPickState;
	liveFrameIds: ReadonlySet<string>;
}): CommentPickState => ({
	mode: liveFrameIds.size > 0 ? state.mode : 'interact',
	hover:
		state.hover !== undefined && liveFrameIds.has(state.hover.frameId) ? state.hover : undefined,
	pick: state.pick !== undefined && liveFrameIds.has(state.pick.frameId) ? state.pick : undefined,
	drop: state.drop !== undefined && liveFrameIds.has(state.drop.frameId) ? state.drop : undefined,
});

export const applyPickMessage = ({
	state,
	frameId,
	message,
}: {
	state: CommentPickState;
	frameId: string;
	message: FrameReadyMessage | FrameHoverMessage | FramePickMessage;
}): CommentPickStep => {
	if (message.type === 'cd:ready') {
		// A first load or a reload: the frame has no pick, so chrome drops its stale ones.
		return {
			state: {
				mode: state.mode,
				hover: state.hover?.frameId === frameId ? undefined : state.hover,
				pick: state.pick?.frameId === frameId ? undefined : state.pick,
				drop: state.drop?.frameId === frameId ? undefined : state.drop,
			},
			sends: [{ frameId, message: frameModeMessage(state.mode) }],
		};
	}
	if (!pickCounts({ mode: state.mode, message })) {
		return { state, sends: [] };
	}
	if (message.type === 'cd:hover') {
		// F-481: a hover from another frame than the pick's means the pointer is over that frame, so
		// a drag in the pick's frame was released (or is held) elsewhere: end it there, no drop. The
		// pick's frame cannot tell itself: measured in Chromium (out-of-process frames), it gets no
		// boundary, capture, focus or pointerup event when the pointer leaves for a sibling frame with
		// the button down, and on return only button-down moves, as in its own drag. A forged hover
		// only cancels a drag.
		const sends: FrameSend[] =
			state.mode === 'edit' && state.pick !== undefined && state.pick.frameId !== frameId
				? [{ frameId: state.pick.frameId, message: { type: DROP_RELEASE_MESSAGE } }]
				: [];
		const drop = sends.length > 0 ? undefined : state.drop;
		if (message.rect !== null) {
			return { state: { ...state, hover: { frameId, rect: message.rect }, drop }, sends };
		}
		const hover = state.hover?.frameId === frameId ? undefined : state.hover;
		return { state: { ...state, hover, drop }, sends };
	}
	// One pick across frames: the previous frame forgets its path (cd:mode resets it).
	// ponytail: a cd:pick already in flight from that frame can still flip the pick back; after
	// the reset it posts nothing, so the window is one message. Upgrade path: a pick epoch sent in
	// cd:mode and echoed in cd:pick.
	const previous = state.pick;
	// A re-post only moves a pick chrome still holds. One already in flight when the draft closed
	// (clearPick) would otherwise put the outline back on a frame that forgot its path.
	if (message.repost && previous?.frameId !== frameId) {
		return { state, sends: [] };
	}
	const sends: FrameSend[] =
		previous !== undefined && previous.frameId !== frameId
			? [{ frameId: previous.frameId, message: frameModeMessage(state.mode) }]
			: [];
	const { type: _type, ...fields } = message;
	// Counts picks so the Toolbar's live region text changes even when two picks read the same. A
	// re-post (scroll, edit preview) is the same pick: it keeps the count, so nothing re-announces.
	const sequence =
		message.repost && previous !== undefined ? previous.sequence : (previous?.sequence ?? 0) + 1;
	return { state: { ...state, pick: { frameId, sequence, ...fields } }, sends };
};

// The frame forgets its path too (cd:mode resets it).
export const clearPick = (state: CommentPickState): CommentPickStep => ({
	state: { ...state, pick: undefined },
	sends:
		state.pick === undefined
			? []
			: [{ frameId: state.pick.frameId, message: frameModeMessage(state.mode) }],
});

// 13n2: a cd:drop-indicator with a rect draws the drop line in Edit mode; a null rect or that frame's
// cd:drop clears that frame's line. Untrusted geometry: a forged one only draws a line.
export const applyDropMessage = ({
	state,
	frameId,
	message,
}: {
	state: CommentPickState;
	frameId: string;
	message: Extract<FrameMessage, { type: 'cd:drop-indicator' | 'cd:drop' }>;
}): CommentPickState => {
	if (message.type === 'cd:drop-indicator' && message.rect !== null) {
		return state.mode === 'edit' ? { ...state, drop: { frameId, rect: message.rect } } : state;
	}
	return state.drop?.frameId === frameId ? { ...state, drop: undefined } : state;
};
