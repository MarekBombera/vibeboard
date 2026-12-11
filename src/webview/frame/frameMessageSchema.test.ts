import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { MAX_COMMENTS, MAX_EDIT_TEXT_CHARS, MAX_PICK_STYLE_CHARS } from '../../disk/layout';
import { parseFrameMessage } from './frameMessageSchema';
import {
	FRAME_ANCHOR_RECTS_MESSAGE,
	FRAME_DROP_INDICATOR_MESSAGE,
	FRAME_DROP_MESSAGE,
	FRAME_HEIGHT_MESSAGE,
	FRAME_HOVER_MESSAGE,
	FRAME_KEY_MESSAGE,
	FRAME_PAN_MESSAGE,
	FRAME_PICK_MESSAGE,
	FRAME_READY_MESSAGE,
	FRAME_WHEEL_MESSAGE,
} from './frameMessages';
import { FRAME_FORWARD_IDS } from './forwardKeys';

const wheel = { type: FRAME_WHEEL_MESSAGE, deltaX: 1, deltaY: -2, ctrlKey: false, x: 3, y: 4 };

test('frame height needs a finite height and the width it was measured at', () => {
	assert.deepEqual(parseFrameMessage({ type: FRAME_HEIGHT_MESSAGE, height: 900, width: 400 }), {
		type: FRAME_HEIGHT_MESSAGE,
		height: 900,
		width: 400,
	});
	for (const value of [undefined, '900', Number.NaN, Number.POSITIVE_INFINITY]) {
		assert.equal(
			parseFrameMessage({ type: FRAME_HEIGHT_MESSAGE, height: value, width: 400 }),
			undefined,
		);
		assert.equal(
			parseFrameMessage({ type: FRAME_HEIGHT_MESSAGE, height: 900, width: value }),
			undefined,
		);
	}
});

test('frame wheel needs finite deltas and position and a boolean ctrlKey', () => {
	assert.deepEqual(parseFrameMessage(wheel), wheel);
	assert.deepEqual(parseFrameMessage({ ...wheel, ctrlKey: true }), { ...wheel, ctrlKey: true });
	for (const broken of [
		{ deltaX: Number.NaN },
		{ deltaY: '1' },
		{ x: undefined },
		{ y: Number.NEGATIVE_INFINITY },
		{ ctrlKey: 1 },
		{ ctrlKey: undefined },
	]) {
		assert.equal(parseFrameMessage({ ...wheel, ...broken }), undefined, JSON.stringify(broken));
	}
});

test('frame pan needs two finite deltas and nothing else', () => {
	const pan = { type: FRAME_PAN_MESSAGE, deltaX: 80, deltaY: -60 };
	assert.deepEqual(parseFrameMessage(pan), pan);
	for (const broken of [{ extra: 1 }, { deltaX: '80' }, { deltaY: Number.POSITIVE_INFINITY }]) {
		assert.equal(parseFrameMessage({ ...pan, ...broken }), undefined, JSON.stringify(broken));
	}
});

test('non-objects and other types are rejected', () => {
	for (const value of [null, undefined, 'cd:frame-height', 1, {}, { type: 'canvas:wheel' }]) {
		assert.equal(parseFrameMessage(value), undefined);
	}
});

const rect = { x: 1, y: -2, width: 30, height: 40 };
const pick = {
	type: FRAME_PICK_MESSAGE,
	selector: '.card:nth-of-type(3)',
	tagName: 'my-card2',
	text: 'Card',
	rect,
	point: { x: 5, y: 6 },
	box: { width: 30, height: 80 },
	styles: { color: 'rgb(0, 0, 0)', 'font-family': '"Inter", sans-serif' },
	isPage: false,
	repost: false,
};
const pagePick = { ...pick, selector: 'body', tagName: 'body', text: '', rect: null, isPage: true };

test('cd:ready, cd:hover and cd:pick parse; an extra key anywhere rejects the whole message', () => {
	assert.deepEqual(parseFrameMessage({ type: FRAME_READY_MESSAGE }), { type: FRAME_READY_MESSAGE });
	const ready = { type: FRAME_READY_MESSAGE, url: 'blob:null/1' };
	assert.deepEqual(parseFrameMessage(ready), ready);
	assert.equal(parseFrameMessage({ ...ready, url: 'x'.repeat(2049) }), undefined);
	assert.equal(parseFrameMessage({ ...ready, url: 1 }), undefined);
	assert.deepEqual(parseFrameMessage({ type: FRAME_HOVER_MESSAGE, rect }), {
		type: FRAME_HOVER_MESSAGE,
		rect,
	});
	assert.deepEqual(parseFrameMessage({ type: FRAME_HOVER_MESSAGE, rect: null }), {
		type: FRAME_HOVER_MESSAGE,
		rect: null,
	});
	assert.deepEqual(parseFrameMessage(pick), pick);
	assert.deepEqual(parseFrameMessage(pagePick), pagePick);
	const anchors = { type: FRAME_ANCHOR_RECTS_MESSAGE, anchors: [] };
	const key = { type: FRAME_KEY_MESSAGE, key: 'mode-comment' };
	const height = { type: FRAME_HEIGHT_MESSAGE, height: 1, width: 400 };
	for (const message of [
		height,
		wheel,
		{ type: FRAME_READY_MESSAGE },
		{ type: FRAME_HOVER_MESSAGE, rect: null },
		pick,
		key,
		anchors,
	]) {
		assert.notEqual(parseFrameMessage(message), undefined, message.type);
		assert.equal(parseFrameMessage({ ...message, extra: 1 }), undefined, message.type);
	}
	for (const nested of [
		{ type: FRAME_HOVER_MESSAGE, rect: { ...rect, extra: 1 } },
		{ ...pick, rect: { ...rect, extra: 1 } },
		{ ...pick, point: { ...pick.point, extra: 1 } },
		{ ...pick, box: { ...pick.box, extra: 1 } },
		{ ...pick, styles: { ...pick.styles, extra: 'red' } },
	]) {
		assert.equal(parseFrameMessage(nested), undefined, JSON.stringify(nested));
	}
});

test('cd:pick accepts a null selector, empty text and styles, and fields at their caps', () => {
	for (const valid of [
		{ selector: null },
		{ text: '' },
		{ styles: {} },
		{ selector: 'a'.repeat(1000) },
		{ text: 'a'.repeat(200) },
	]) {
		assert.deepEqual(
			parseFrameMessage({ ...pick, ...valid }),
			{ ...pick, ...valid },
			JSON.stringify(valid),
		);
	}
});

test('cd:pick rejects bad selectors, text, styles, points and page labels', () => {
	for (const broken of [
		{ selector: 'a'.repeat(1001) },
		{ selector: '' },
		{ selector: '.a\n.b' },
		{ selector: '.a\r' },
		{ selector: '.a\u0000' },
		{ selector: '.a\u007f' },
		{ selector: '.a\u2028' },
		{ selector: undefined },
		{ selector: 42 },
		{ text: 7 },
		{ text: 'a\u0085b' },
		{ text: 'a'.repeat(201) },
		{ text: 'a\nb' },
		{ styles: { 'z-index': '1' } },
		{ styles: { color: 'red; background: url(x)' } },
		{ styles: { color: 0 } },
		{ styles: { color: ' ' } },
		{ styles: { constructor: 'red' } },
		{ styles: ['red'] },
		{ styles: null },
		{ point: { x: Number.NaN, y: 0 } },
		{ point: { x: 0, y: Number.POSITIVE_INFINITY } },
		{ point: { x: -1, y: 0 } },
		{ point: { x: 0, y: 100_001 } },
		{ point: undefined },
	]) {
		assert.equal(parseFrameMessage({ ...pick, ...broken }), undefined, JSON.stringify(broken));
	}
	for (const broken of [{ selector: '.card' }, { selector: null }, { tagName: 'div' }]) {
		assert.equal(parseFrameMessage({ ...pagePick, ...broken }), undefined, JSON.stringify(broken));
	}
	// zod's record parser skips an own __proto__ key: dropped, never assigned, the rest parses.
	assert.deepEqual(
		parseFrameMessage({ ...pick, styles: JSON.parse('{"__proto__": "red"}') as unknown }),
		{ ...pick, styles: {} },
	);
	// An old pick shape, without selector, text, point, box or styles.
	assert.equal(
		parseFrameMessage({ type: FRAME_PICK_MESSAGE, tagName: 'div', rect, isPage: false }),
		undefined,
	);
});

test('cd:pick needs repost and a finite, non-negative box', () => {
	assert.deepEqual(parseFrameMessage({ ...pick, repost: true }), { ...pick, repost: true });
	const { repost: _repost, ...withoutRepost } = pick;
	const { box: _box, ...withoutBox } = pick;
	for (const broken of [
		withoutRepost,
		withoutBox,
		{ ...pick, repost: 'false' },
		{ ...pick, box: { width: -1, height: 10 } },
		{ ...pick, box: { width: 10, height: Number.NaN } },
		{ ...pick, box: { width: 10 } },
	]) {
		assert.equal(parseFrameMessage(broken), undefined, JSON.stringify(broken));
	}
});

const edit = {
	sourceNumber: 7,
	sharedNumber: false,
	textState: 'plain',
	text: '\n    Title\n',
	style: 'font-size: 32px;\n color: #ff0000',
	computed: { 'font-size': '32px', 'text-align': 'start', 'border-color': 'rgb(0, 0, 0)' },
} as const;

test('cd:pick parses its edit fields; an extra key inside them rejects the pick', () => {
	assert.deepEqual(parseFrameMessage({ ...pick, edit }), { ...pick, edit });
	assert.equal(parseFrameMessage({ ...pick, edit: { ...edit, extra: 1 } }), undefined);
	assert.equal(
		parseFrameMessage({ ...pick, edit: { ...edit, computed: { ...edit.computed, extra: '1' } } }),
		undefined,
	);
	assert.deepEqual(parseFrameMessage({ ...pick, edit: { ...edit, computed: {} } }), {
		...pick,
		edit: { ...edit, computed: {} },
	});
	for (const fields of [
		{ ...edit, sourceNumber: null, style: null },
		{ ...edit, sourceNumber: 0, sharedNumber: true },
		{ ...edit, sourceNumber: Number.MAX_SAFE_INTEGER },
		{ ...edit, textState: 'mixed', text: '' },
		{ ...edit, textState: 'elements', text: '' },
		{ ...edit, textState: 'too-long', text: '' },
		{ ...edit, text: 'a'.repeat(MAX_EDIT_TEXT_CHARS) },
		{ ...edit, style: 'a'.repeat(MAX_PICK_STYLE_CHARS) },
		{ ...edit, style: '' },
	]) {
		assert.deepEqual(parseFrameMessage({ ...pick, edit: fields }), { ...pick, edit: fields });
	}
	// Structured clone keeps an own `edit: undefined` key: still a Comment-mode pick.
	assert.notEqual(parseFrameMessage({ ...pick, edit: undefined }), undefined);
	// A Comment-mode pick (no edit) parses without an edit key.
	assert.equal('edit' in (parseFrameMessage(pick) ?? {}), false);
});

test('cd:pick with a bad edit field is rejected whole', () => {
	for (const fields of [
		null,
		[],
		'edit',
		{ ...edit, sourceNumber: -1 },
		{ ...edit, sourceNumber: 1.5 },
		{ ...edit, sourceNumber: '3' },
		{ ...edit, sourceNumber: Number.MAX_SAFE_INTEGER + 1 },
		{ ...edit, sourceNumber: 2 ** 53 },
		{ ...edit, sourceNumber: undefined },
		{ ...edit, sourceNumber: null, sharedNumber: true },
		{ ...edit, sharedNumber: 'no' },
		{ ...edit, textState: 'mixed' },
		{ ...edit, textState: 'elements', text: 'x' },
		// Retired before 9h.
		{ ...edit, textState: 'children', text: '' },
		{ ...edit, textState: 'too-long', text: 'x' },
		{ ...edit, text: 'a'.repeat(MAX_EDIT_TEXT_CHARS + 1) },
		{ ...edit, text: 3 },
		{ ...edit, style: 3 },
		{ ...edit, style: undefined },
		{ ...edit, style: 'a'.repeat(MAX_PICK_STYLE_CHARS + 1) },
		{ ...edit, computed: undefined },
		{ ...edit, computed: [] },
		{ ...edit, computed: { display: 'block' } },
		{ ...edit, computed: { 'font-size': '' } },
		{ ...edit, computed: { 'font-size': 'red; x: y' } },
		{ ...edit, computed: { 'font-size': 3 } },
	]) {
		assert.equal(parseFrameMessage({ ...pick, edit: fields }), undefined, JSON.stringify(fields));
	}
});

test('cd:key accepts exactly the key table forward ids', () => {
	for (const key of FRAME_FORWARD_IDS) {
		assert.deepEqual(parseFrameMessage({ type: FRAME_KEY_MESSAGE, key }), {
			type: FRAME_KEY_MESSAGE,
			key,
		});
	}
	for (const key of [
		'c',
		'Escape',
		'C',
		'Enter',
		'z',
		'Undo',
		'frame-enter',
		'pick-parent',
		7,
		undefined,
	]) {
		assert.equal(parseFrameMessage({ type: FRAME_KEY_MESSAGE, key }), undefined, String(key));
	}
});

test('cd:pick rejects bad tags, rects and isPage', () => {
	for (const broken of [
		{ tagName: 'a'.repeat(65) },
		{ tagName: 'DIV' },
		{ tagName: 'div\n' },
		{ tagName: 'di\u0007v' },
		{ tagName: '' },
		{ tagName: 1 },
		{ isPage: 'false' },
		{ isPage: undefined },
		{ rect: undefined },
	]) {
		assert.equal(parseFrameMessage({ ...pick, ...broken }), undefined, JSON.stringify(broken));
	}
	assert.deepEqual(parseFrameMessage({ ...pick, tagName: 'a'.repeat(64) }), {
		...pick,
		tagName: 'a'.repeat(64),
	});
});

test('rects must be finite, non-negative in size and within the coordinate cap', () => {
	for (const broken of [
		{ x: Number.NaN },
		{ y: Number.POSITIVE_INFINITY },
		{ width: -1 },
		{ height: -1 },
		{ height: 100_001 },
		{ x: -100_001 },
		{ width: '1' },
	]) {
		const message = { type: FRAME_HOVER_MESSAGE, rect: { ...rect, ...broken } };
		assert.equal(parseFrameMessage(message), undefined, JSON.stringify(broken));
		assert.equal(parseFrameMessage({ ...pick, rect: { ...rect, ...broken } }), undefined);
	}
	assert.equal(parseFrameMessage({ type: FRAME_HOVER_MESSAGE }), undefined);
	assert.equal(parseFrameMessage({ type: FRAME_HOVER_MESSAGE, rect: 'none' }), undefined);
	// A zero-size rect (an empty element) is valid.
	const flat = { ...rect, width: 0, height: 0 };
	assert.deepEqual(parseFrameMessage({ type: FRAME_HOVER_MESSAGE, rect: flat }), {
		type: FRAME_HOVER_MESSAGE,
		rect: flat,
	});
});
test('cd:anchor-rects needs valid rects, and box null with visible null', () => {
	const rect = { x: 1, y: 2, width: 3, height: 4 };
	assert.deepEqual(
		parseFrameMessage({
			type: FRAME_ANCHOR_RECTS_MESSAGE,
			anchors: [
				{ id: 'c1', box: rect, visible: null },
				{ id: 'c2', box: null, visible: null },
				{ id: 'c3', box: rect, visible: rect },
			],
		}),
		{
			type: FRAME_ANCHOR_RECTS_MESSAGE,
			anchors: [
				{ id: 'c1', box: rect, visible: null },
				{ id: 'c2', box: null, visible: null },
				{ id: 'c3', box: rect, visible: rect },
			],
		},
	);
	const tooMany = Array.from({ length: MAX_COMMENTS + 1 }, () => ({
		id: 'c1',
		box: null,
		visible: null,
	}));
	assert.equal(
		parseFrameMessage({ type: FRAME_ANCHOR_RECTS_MESSAGE, anchors: tooMany.slice(1) })?.type,
		FRAME_ANCHOR_RECTS_MESSAGE,
	);
	for (const anchors of [
		[{ id: 'c1', box: null, visible: rect }],
		[{ id: 'c1', box: { ...rect, width: -1 }, visible: null }],
		[{ id: 'c1', box: rect }],
		[{ id: 'bad id', box: null, visible: null }],
		[{ id: 'c1', box: null, visible: null, extra: 1 }],
		tooMany,
		'c1',
	]) {
		assert.equal(
			parseFrameMessage({ type: FRAME_ANCHOR_RECTS_MESSAGE, anchors }),
			undefined,
			JSON.stringify(anchors).slice(0, 80),
		);
	}
});

test('cd:drop-indicator carries a line or none; refused only without a line', () => {
	const line = { x: 1, y: 2, width: 30, height: 0 };
	for (const valid of [
		{ type: FRAME_DROP_INDICATOR_MESSAGE, rect: line, refused: false },
		{ type: FRAME_DROP_INDICATOR_MESSAGE, rect: null, refused: false },
		{ type: FRAME_DROP_INDICATOR_MESSAGE, rect: null, refused: true },
	]) {
		assert.deepEqual(parseFrameMessage(valid), valid);
		assert.equal(parseFrameMessage({ ...valid, extra: 1 }), undefined);
	}
	for (const broken of [
		{ rect: line, refused: true },
		{ rect: null },
		{ rect: { ...line, width: -1 }, refused: false },
	]) {
		assert.equal(
			parseFrameMessage({ type: FRAME_DROP_INDICATOR_MESSAGE, ...broken }),
			undefined,
			JSON.stringify(broken),
		);
	}
});

const nestRuns = (depth: number): unknown[] =>
	depth === 0 ? ['x'] : [{ src: depth, runs: nestRuns(depth - 1) }];
const wideRuns = (count: number): unknown[] =>
	Array.from({ length: count }, (_, src) => ({ src, runs: [] }));

test('cd:text-commit carries a number and two run trees within the caps', () => {
	const commit = {
		type: 'cd:text-commit',
		sourceNumber: 1,
		runs: ['a ', { src: 2, runs: ['b'] }],
		liveRuns: ['a ', { src: 2, runs: ['c'] }],
	};
	assert.deepEqual(parseFrameMessage(commit), commit);
	assert.ok(parseFrameMessage({ ...commit, runs: nestRuns(8) }) !== undefined);
	for (const broken of [
		{ extra: 1 },
		{ sourceNumber: -1 },
		{ runs: nestRuns(9) },
		{ liveRuns: wideRuns(257) },
		{ runs: [{ src: 1 }] },
	]) {
		assert.equal(parseFrameMessage({ ...commit, ...broken }), undefined, JSON.stringify(broken));
	}
});

test('cd:drop names two different non-negative integers and before or after', () => {
	const drop = { type: FRAME_DROP_MESSAGE, sourceNumber: 3, targetNumber: 0, position: 'before' };
	assert.deepEqual(parseFrameMessage(drop), drop);
	assert.deepEqual(parseFrameMessage({ ...drop, position: 'after' }), {
		...drop,
		position: 'after',
	});
	for (const broken of [
		{ targetNumber: 3 },
		{ sourceNumber: -1 },
		{ targetNumber: -1 },
		{ targetNumber: 1.5 },
		{ position: 'middle' },
		{ extra: 1 },
	]) {
		assert.equal(parseFrameMessage({ ...drop, ...broken }), undefined, JSON.stringify(broken));
	}
});
