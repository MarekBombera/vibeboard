import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { mergeCanvasFrames } from './canvasFrames';
import { forwardedHistoryStep, historyKeyStep, historyTarget } from './undoRedo';

test('historyTarget names the frame and its flags, or nothing without one', () => {
	const frames = mergeCanvasFrames({
		records: [],
		frames: ['a', 'b'].map((id) => ({
			id,
			label: id === 'a' ? 'Desktop' : '',
			x: 0,
			y: 0,
			width: 400,
			generation: 1,
			hash: `sha256:${id}`,
			html: '<p>x</p>',
			canUndo: id === 'a',
			canRedo: false,
		})),
	});
	assert.deepEqual(historyTarget({ frames, frameId: 'a' }), {
		frameId: 'a',
		label: 'Desktop',
		canUndo: true,
		canRedo: false,
	});
	// An empty label falls back to the id, like every frame name.
	assert.equal(historyTarget({ frames, frameId: 'b' })?.label, 'b');
	assert.equal(historyTarget({ frames, frameId: undefined }), undefined);
	assert.equal(historyTarget({ frames, frameId: 'left' }), undefined);
});

test('historyKeyStep: Edit always steps; Interact and Comment only when the frame can step', () => {
	for (const step of ['undo', 'redo'] as const) {
		assert.equal(historyKeyStep({ step, mode: 'edit', canStep: true }), step);
		assert.equal(historyKeyStep({ step, mode: 'edit', canStep: false }), step);
		for (const mode of ['interact', 'comment'] as const) {
			assert.equal(historyKeyStep({ step, mode, canStep: true }), step);
			assert.equal(historyKeyStep({ step, mode, canStep: false }), undefined);
		}
	}
});

test('a forwarded undo counts only from the focused history frame in Edit or Comment mode', () => {
	const forwarded = (overrides: Partial<Parameters<typeof forwardedHistoryStep>[0]> = {}) =>
		forwardedHistoryStep({
			key: 'undo',
			mode: 'edit',
			senderFrameId: 'a',
			historyFrameId: 'a',
			senderHasFocus: true,
			...overrides,
		});
	assert.equal(forwarded(), 'undo');
	assert.equal(forwarded({ key: 'redo' }), 'redo');
	assert.equal(forwarded({ mode: 'comment' }), 'undo');
	for (const blocked of [
		{ mode: 'interact' },
		{ senderFrameId: 'b' },
		{ historyFrameId: undefined },
		{ senderHasFocus: false },
	] as const) {
		assert.equal(forwarded(blocked), undefined, JSON.stringify(blocked));
	}
});
