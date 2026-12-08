import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { FORWARD_ROWS, FRAME_FORWARD_IDS, frameForwardId, type KeyInput } from './forwardKeys';
import type { FrameMode } from './frameMessages';

const key = (input: Partial<KeyInput> & { key: string }): KeyInput => ({
	code: '',
	shiftKey: false,
	altKey: false,
	ctrlKey: false,
	metaKey: false,
	repeat: false,
	isComposing: false,
	...input,
});

const forward = (input: Partial<KeyInput> & { key: string }, mode: FrameMode = 'edit') =>
	frameForwardId(key(input), mode);

test('FRAME_FORWARD_IDS lists every forward row once', () => {
	assert.deepEqual(
		FRAME_FORWARD_IDS,
		FORWARD_ROWS.map((row) => row.id),
	);
	assert.equal(new Set(FRAME_FORWARD_IDS).size, FRAME_FORWARD_IDS.length);
});

test('each row matches its own key and not with an extra modifier', () => {
	assert.equal(forward({ key: 'v' }), 'mode-interact');
	assert.equal(forward({ key: 'e' }), 'mode-edit');
	assert.equal(forward({ key: 'c' }), 'mode-comment');
	assert.equal(forward({ key: 'C', shiftKey: true }), 'comments-panel');
	assert.equal(forward({ key: '!', code: 'Digit1', shiftKey: true }), 'fit-all');
	assert.equal(forward({ key: '@', code: 'Digit2', shiftKey: true }), 'zoom-selection');
	assert.equal(forward({ key: ')', code: 'Digit0', shiftKey: true }), 'zoom-100');
	assert.equal(forward({ key: '+', code: 'Equal', shiftKey: true }), 'zoom-in');
	assert.equal(forward({ key: '=', code: 'Equal' }), 'zoom-in');
	assert.equal(forward({ key: '-', code: 'Minus' }), 'zoom-out');
	assert.equal(forward({ key: 'n' }), 'next-frame');
	assert.equal(forward({ key: 'N', shiftKey: true }), 'prev-frame');
	assert.equal(forward({ key: '?', code: 'Slash', shiftKey: true }), 'shortcuts');
	assert.equal(forward({ key: 'z', metaKey: true }), 'undo');
	assert.equal(forward({ key: 'z', ctrlKey: true }), 'undo');
	assert.equal(forward({ key: 'Z', metaKey: true, shiftKey: true }), 'redo');
	assert.equal(forward({ key: 'Escape' }), 'escape');

	for (const extra of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
		assert.equal(forward({ key: 'e', ...extra }), undefined);
		assert.equal(forward({ key: '!', code: 'Digit1', shiftKey: true, ...extra }), undefined);
		assert.equal(forward({ key: '+', ...extra }), undefined);
		assert.equal(forward({ key: 'Escape', ...extra }), undefined);
	}
	assert.equal(forward({ key: 'z', metaKey: true, altKey: true }), undefined);
	// Shift is exact for letters and codes.
	assert.equal(forward({ key: '1', code: 'Digit1' }), undefined);
	assert.equal(forward({ key: 'E', shiftKey: true }), undefined);
});

test('Caps Lock letters match the unshifted row; isComposing never matches', () => {
	assert.equal(forward({ key: 'N' }), 'next-frame');
	assert.equal(forward({ key: 'C' }), 'mode-comment');
	assert.equal(forward({ key: 'Z', ctrlKey: true }), 'undo');
	assert.equal(forward({ key: 'c', isComposing: true }), undefined);
	assert.equal(forward({ key: 'Escape', isComposing: true }), undefined);
});

test('repeat matches only rows that allow it', () => {
	assert.equal(forward({ key: 'n', repeat: true }), 'next-frame');
	assert.equal(forward({ key: '-', repeat: true }), 'zoom-out');
	assert.equal(forward({ key: 'c', repeat: true }), undefined);
	assert.equal(forward({ key: 'z', metaKey: true, repeat: true }), undefined);
	assert.equal(forward({ key: 'Escape', repeat: true }), undefined);
});

test('code matchers win over characters on other layouts', () => {
	// AZERTY: Shift+Digit1 types 1.
	assert.equal(forward({ key: '1', code: 'Digit1', shiftKey: true }), 'fit-all');
	// de-DE: Shift+Digit0 types =, which is 100%, not zoom in.
	assert.equal(forward({ key: '=', code: 'Digit0', shiftKey: true }), 'zoom-100');
	// de-CH: Shift+Digit1 types +, which is fit all.
	assert.equal(forward({ key: '+', code: 'Digit1', shiftKey: true }), 'fit-all');
});

test('an Interact frame forwards only C and Escape', () => {
	assert.equal(forward({ key: 'c' }, 'interact'), 'mode-comment');
	assert.equal(forward({ key: 'Escape' }, 'interact'), 'escape');
	for (const input of [
		{ key: 'e' },
		{ key: 'v' },
		{ key: 'n' },
		{ key: 'z', metaKey: true },
		{ key: 'C', shiftKey: true },
		{ key: '!', code: 'Digit1', shiftKey: true },
	]) {
		assert.equal(forward(input, 'interact'), undefined);
	}
	assert.equal(forward({ key: 'n' }, 'comment'), 'next-frame');
});

test('13g2: G and Cmd/Ctrl+Shift+O forward go-to in Edit and Comment, never in Interact', () => {
	for (const mode of ['edit', 'comment'] as const) {
		assert.equal(forward({ key: 'g' }, mode), 'go-to');
		assert.equal(forward({ key: 'O', shiftKey: true, metaKey: true }, mode), 'go-to');
		assert.equal(forward({ key: 'O', shiftKey: true, ctrlKey: true }, mode), 'go-to');
	}
	assert.equal(forward({ key: 'g' }, 'interact'), undefined);
	assert.equal(forward({ key: 'O', shiftKey: true, metaKey: true }, 'interact'), undefined);
	// The chord needs both Shift and the mod.
	assert.equal(forward({ key: 'o', metaKey: true }), undefined);
	assert.equal(forward({ key: 'O', shiftKey: true }), undefined);
});

test('13m: Backspace and Delete forward element-delete in Edit only, never held or with a modifier', () => {
	for (const name of ['Backspace', 'Delete']) {
		assert.equal(forward({ key: name }), 'element-delete');
		assert.equal(forward({ key: name }, 'interact'), undefined);
		assert.equal(forward({ key: name }, 'comment'), undefined);
		assert.equal(forward({ key: name, repeat: true }), undefined);
		assert.equal(forward({ key: name, isComposing: true }), undefined);
		for (const extra of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
			assert.equal(forward({ key: name, ...extra }), undefined);
		}
	}
});

test('13n1: Alt+↑ / Alt+↓ forward the moves in Edit only, never held, composing or with a modifier', () => {
	const rows = [
		['ArrowUp', 'element-move-earlier'],
		['ArrowDown', 'element-move-later'],
	] as const;
	for (const [name, id] of rows) {
		assert.equal(forward({ key: name, altKey: true }), id);
		assert.equal(forward({ key: name, altKey: true }, 'interact'), undefined);
		assert.equal(forward({ key: name, altKey: true }, 'comment'), undefined);
		assert.equal(forward({ key: name, altKey: true, repeat: true }), undefined);
		assert.equal(forward({ key: name, altKey: true, isComposing: true }), undefined);
		for (const extra of [{ shiftKey: true }, { ctrlKey: true }, { metaKey: true }]) {
			assert.equal(forward({ key: name, altKey: true, ...extra }), undefined);
		}
		// Plain ↑ / ↓ step the pick inside the frame: no row.
		assert.equal(forward({ key: name }), undefined);
	}
});
