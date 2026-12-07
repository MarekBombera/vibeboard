import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import {
	type FrameRequest,
	type FrameToast,
	applyFrameAnswer,
	renameNeedsRequest,
	toastTimerRuns,
} from './frameActions';

const request = (kind: FrameRequest['kind']): FrameRequest => ({
	requestId: 'r-1',
	kind,
	frameId: 'hero',
	label: 'Hero',
});

const undoToast: FrameToast = {
	message: 'Deleted "Hero"',
	label: 'Hero',
	frameId: 'hero',
	deletionId: 'frame-page-1-20261206T123456789Z-hero',
	restoring: false,
};

test('an unchanged rename draft (after trim) sends nothing; an empty one goes to the host', () => {
	assert.equal(renameNeedsRequest({ draft: '  Hero ', label: 'Hero' }), false);
	assert.equal(renameNeedsRequest({ draft: '', label: 'Hero' }), true);
	assert.equal(renameNeedsRequest({ draft: 'Hero 2', label: 'Hero' }), true);
});

test('an answer to another request, or with nothing in flight, changes nothing', () => {
	const saved = { type: 'frame:saved', requestId: 'r-2' } as const;
	assert.equal(
		applyFrameAnswer({ request: request('delete'), toast: undefined, answer: saved }),
		undefined,
	);
	assert.equal(
		applyFrameAnswer({
			request: undefined,
			toast: undefined,
			answer: { ...saved, requestId: 'r-1' },
		}),
		undefined,
	);
	assert.equal(
		applyFrameAnswer({
			request: request('rename'),
			toast: undefined,
			answer: { type: 'ui:error', message: 'x' },
		}),
		undefined,
	);
});

test('a delete shows the Undo toast with the label it was sent with; a newer delete replaces it', () => {
	const first = applyFrameAnswer({
		request: request('delete'),
		toast: undefined,
		answer: { type: 'frame:saved', requestId: 'r-1', deletionId: undoToast.deletionId },
	});
	assert.deepEqual(first, { toast: undoToast, deletedId: 'hero' });
	const second = applyFrameAnswer({
		request: { ...request('delete'), frameId: 'pricing', label: 'Pricing' },
		toast: undoToast,
		answer: { type: 'frame:saved', requestId: 'r-1', deletionId: 'frame-page-1-x-pricing' },
	});
	assert.equal(second?.toast?.message, 'Deleted "Pricing"');
});

test('rename answers close the field or keep it open with the error', () => {
	assert.deepEqual(
		applyFrameAnswer({
			request: request('rename'),
			toast: undoToast,
			answer: { type: 'frame:saved', requestId: 'r-1' },
		}),
		{ toast: undoToast, renamed: { frameId: 'hero', label: 'Hero' } },
	);
	assert.deepEqual(
		applyFrameAnswer({
			request: request('rename'),
			toast: undefined,
			answer: { type: 'ui:error', requestId: 'r-1', message: 'Too long.' },
		}),
		{ toast: undefined, renameError: 'Too long.' },
	);
});

test('restore success closes the toast; a restore error drops Undo and keeps the copy', () => {
	const restoring = { ...undoToast, restoring: true };
	assert.deepEqual(
		applyFrameAnswer({
			request: request('restore'),
			toast: restoring,
			answer: { type: 'frame:saved', requestId: 'r-1' },
		}),
		{ toast: undefined, restoredId: 'hero' },
	);
	const failed = applyFrameAnswer({
		request: request('restore'),
		toast: restoring,
		answer: { type: 'ui:error', requestId: 'r-1', message: 'A frame with this id exists again.' },
	});
	assert.deepEqual(failed?.toast, {
		...undoToast,
		message: 'A frame with this id exists again.',
		deletionId: undefined,
	});
});

test('the close timer runs only for an idle Undo toast with no hover or focus inside', () => {
	assert.equal(toastTimerRuns({ toast: undoToast, paused: false }), true);
	assert.equal(toastTimerRuns({ toast: undoToast, paused: true }), false);
	assert.equal(toastTimerRuns({ toast: { ...undoToast, restoring: true }, paused: false }), false);
	assert.equal(
		toastTimerRuns({ toast: { ...undoToast, deletionId: undefined }, paused: false }),
		false,
	);
	assert.equal(toastTimerRuns({ toast: undefined, paused: false }), false);
});
