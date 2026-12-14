import type { FrameRecord } from './canvasFrames';
import { frameLabel } from './commentsPanel';
import type { FrameMode } from './frame/frameMessages';
import type { HistoryStep } from './hostMessages';

// The frame the Undo / Redo buttons act on: the latest Edit-mode pick's or posted frame:place's,
// kept after the pick drops.
// Undefined disables both buttons.
export type HistoryTarget = { frameId: string; label: string; canUndo: boolean; canRedo: boolean };

export const historyTarget = ({
	frames,
	frameId,
}: {
	frames: readonly FrameRecord[];
	frameId: string | undefined;
}): HistoryTarget | undefined => {
	const frame = frames.find((candidate) => candidate.id === frameId);
	return frame === undefined
		? undefined
		: {
				frameId: frame.id,
				label: frameLabel(frames, frame.id),
				canUndo: frame.canUndo,
				canRedo: frame.canRedo,
			};
};

// Cmd/Ctrl+Z / Shift+Cmd/Ctrl+Z, already matched by the key table (shortcuts.ts), from chrome or
// stage focus. Edit always takes it (9f), even with nothing to step: VS Code's own undo must not
// run on the editor behind the panel. Interact and Comment take it only when the history frame can
// step; otherwise it is not prevented and goes on to the editor.
export const historyKeyStep = ({
	step,
	mode,
	canStep: canStepNow,
}: {
	step: HistoryStep;
	mode: FrameMode;
	canStep: boolean;
}): HistoryStep | undefined => (mode === 'edit' || canStepNow ? step : undefined);

// Frame focus: a forwarded cd:key undo / redo. A design's own script can post the same message,
// so it counts only in Edit or Comment (an Interact frame forwards none), from the history frame,
// while that frame holds focus.
export const forwardedHistoryStep = ({
	key,
	mode,
	senderFrameId,
	historyFrameId,
	senderHasFocus,
}: {
	key: HistoryStep;
	mode: FrameMode;
	senderFrameId: string;
	historyFrameId: string | undefined;
	senderHasFocus: boolean;
}): HistoryStep | undefined =>
	mode !== 'interact' && senderFrameId === historyFrameId && senderHasFocus ? key : undefined;

export const canStep = (
	flags: Pick<HistoryTarget, 'canUndo' | 'canRedo'>,
	step: HistoryStep,
): boolean => (step === 'undo' ? flags.canUndo : flags.canRedo);
