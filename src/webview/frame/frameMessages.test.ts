import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vite-plus/test';

import {
	MAX_COMMENTS,
	MAX_EDIT_TEXT_CHARS,
	MAX_PICK_STYLE_CHARS,
	MAX_SELECTOR_CHARS,
} from '../../disk/layout';
import type { ChromeMessage, HostMessage } from '../hostMessages';
import {
	EDIT_APPLY_MESSAGE,
	FRAME_ANCHORS_MESSAGE,
	FRAME_MODE_MESSAGE,
	FRAME_PICK_MESSAGE,
	PICK_CHILD_MESSAGE,
	PICK_PARENT_MESSAGE,
	PICK_REFRESH_MESSAGE,
	hasControlChars,
	isSafeStyleValue,
	parseChromeFrameMessage,
	toOneLine,
} from './frameMessages';
import * as frameMessages from './frameMessages';

test('hasControlChars covers C0, DEL, C1 and the Unicode line separators', () => {
	for (const value of ['\u0000', 'a\nb', '\u007f', '\u0085', '\u009f', '\u2028', '\u2029']) {
		assert.equal(hasControlChars(value), true, JSON.stringify(value));
	}
	for (const value of [' ', 'é']) {
		assert.equal(hasControlChars(value), false, value);
	}
});

test('toOneLine collapses breakers and bidi controls, trims, and never cuts a surrogate pair', () => {
	assert.equal(toOneLine(' a\n\tb\u2028c\u202Ed  ', 100), 'a b c d');
	// The cap lands inside the emoji (high surrogate kept at index 2): drop it and the space before.
	assert.equal(toOneLine('ab \u{1F600}cd', 4), 'ab');
	assert.equal(toOneLine('ab\u{1F600}', 4), 'ab\u{1F600}');
});

test('isSafeStyleValue allows computed-style text, not markup, breaks or oversize', () => {
	for (const value of [
		'rgb(0, 0, 0)',
		'"Inter", system-ui, -apple-system, sans-serif',
		'color(srgb 1 0 0 / 0.5)',
		'"ヒラギノ角ゴ ProN W3", "Noto Sans CJK JP", sans-serif',
		'calc(100% + 10px)',
		// One character (opacity 1) is a whole value.
		'1',
	]) {
		assert.equal(isSafeStyleValue(value), true, value);
	}
	for (const value of [';', '{', '<', ':', '\t', '\n', '\u2028', '', ' ', '   ', 'a'.repeat(201)]) {
		assert.equal(isSafeStyleValue(value), false, JSON.stringify(value));
	}
});

test('parseChromeFrameMessage accepts only the mode and step commands', () => {
	for (const mode of ['interact', 'comment', 'edit'] as const) {
		assert.deepEqual(parseChromeFrameMessage({ type: FRAME_MODE_MESSAGE, mode, extra: 1 }), {
			type: FRAME_MODE_MESSAGE,
			mode,
		});
	}
	assert.deepEqual(parseChromeFrameMessage({ type: PICK_PARENT_MESSAGE, extra: 1 }), {
		type: PICK_PARENT_MESSAGE,
	});
	assert.deepEqual(parseChromeFrameMessage({ type: PICK_CHILD_MESSAGE }), {
		type: PICK_CHILD_MESSAGE,
	});
	for (const value of [
		null,
		'cd:mode',
		{ type: FRAME_MODE_MESSAGE, mode: 'Edit' },
		{ type: FRAME_MODE_MESSAGE },
		{ type: FRAME_PICK_MESSAGE },
		{ type: 'cd:anchors' },
	]) {
		assert.equal(parseChromeFrameMessage(value), undefined, JSON.stringify(value));
	}
});

test('cd:pick-refresh and cd:edit-apply: one of text or style, a real source number', () => {
	assert.deepEqual(parseChromeFrameMessage({ type: PICK_REFRESH_MESSAGE, extra: 1 }), {
		type: PICK_REFRESH_MESSAGE,
	});
	assert.deepEqual(
		parseChromeFrameMessage({ type: EDIT_APPLY_MESSAGE, sourceNumber: 0, text: '', extra: 1 }),
		{ type: EDIT_APPLY_MESSAGE, sourceNumber: 0, text: '' },
	);
	assert.deepEqual(
		parseChromeFrameMessage({ type: EDIT_APPLY_MESSAGE, sourceNumber: 7, style: 'color: red' }),
		{ type: EDIT_APPLY_MESSAGE, sourceNumber: 7, style: 'color: red' },
	);
	for (const value of [
		{ type: EDIT_APPLY_MESSAGE, sourceNumber: 1 },
		{ type: EDIT_APPLY_MESSAGE, sourceNumber: 1, text: 'a', style: 'b' },
		{ type: EDIT_APPLY_MESSAGE, sourceNumber: null, text: 'a' },
		{ type: EDIT_APPLY_MESSAGE, sourceNumber: -1, text: 'a' },
		{ type: EDIT_APPLY_MESSAGE, sourceNumber: 1.5, text: 'a' },
		{ type: EDIT_APPLY_MESSAGE, sourceNumber: '1', text: 'a' },
		{ type: EDIT_APPLY_MESSAGE, sourceNumber: 1, text: 3 },
		{ type: EDIT_APPLY_MESSAGE, sourceNumber: 1, text: 'a'.repeat(MAX_EDIT_TEXT_CHARS + 1) },
		{ type: EDIT_APPLY_MESSAGE, sourceNumber: 1, style: 'a'.repeat(MAX_PICK_STYLE_CHARS + 1) },
	]) {
		assert.equal(parseChromeFrameMessage(value), undefined, JSON.stringify(value).slice(0, 80));
	}
});

test('cd:anchors rebuilds its entries and rejects the whole list on one bad entry', () => {
	const request = { id: 'c1', selector: 'main > h1' };
	assert.deepEqual(
		parseChromeFrameMessage({
			type: FRAME_ANCHORS_MESSAGE,
			anchors: [{ ...request, extra: 1 }],
			extra: 1,
		}),
		{ type: FRAME_ANCHORS_MESSAGE, anchors: [request] },
	);
	// `__proto__` is a valid id: it stays a plain string on a rebuilt entry, never a prototype.
	const proto = parseChromeFrameMessage({
		type: FRAME_ANCHORS_MESSAGE,
		anchors: [JSON.parse('{"id":"__proto__","selector":"p"}') as unknown],
	});
	assert.deepEqual(proto, {
		type: FRAME_ANCHORS_MESSAGE,
		anchors: [{ id: '__proto__', selector: 'p' }],
	});
	assert.equal(
		Object.getPrototypeOf(proto?.type === FRAME_ANCHORS_MESSAGE ? proto.anchors[0] : {}),
		Object.prototype,
	);
	const tooMany = Array.from({ length: MAX_COMMENTS + 1 }, () => request);
	for (const anchors of [
		[{ ...request, id: 'c 1' }],
		[{ ...request, id: 'x'.repeat(65) }],
		[{ ...request, selector: 'x'.repeat(MAX_SELECTOR_CHARS + 1) }],
		[{ ...request, selector: 'h1\nh2' }],
		[{ ...request, selector: null }],
		[{ ...request, selector: '' }],
		[request, 'c2'],
		tooMany,
		{ 0: request },
		undefined,
	]) {
		assert.equal(
			parseChromeFrameMessage({ type: FRAME_ANCHORS_MESSAGE, anchors }),
			undefined,
			JSON.stringify(anchors)?.slice(0, 80),
		);
	}
	assert.equal(
		parseChromeFrameMessage({ type: FRAME_ANCHORS_MESSAGE, anchors: tooMany.slice(1) })?.type,
		FRAME_ANCHORS_MESSAGE,
	);
});
const contractSection = (): string => {
	const map = readFileSync(join(process.cwd(), 'blueprint/context/system-map.md'), 'utf8');
	const start = map.indexOf('## Message contract (shipped)');
	assert.ok(start >= 0);
	const next = map.indexOf('\n## ', start + 1);
	return map.slice(start, next < 0 ? undefined : next);
};

test('system map message contract names exactly the frame messages', () => {
	const section = contractSection();
	const constants = Object.entries(frameMessages)
		.filter(
			([name, value]) =>
				name.endsWith('_MESSAGE') && typeof value === 'string' && value.startsWith('cd:'),
		)
		.map(([, value]) => value);
	assert.ok(constants.length > 0);
	assert.deepEqual(new Set(section.match(/cd:[a-z-]+/g)), new Set(constants));
});

// A new message type fails type-checking here as a missing property, a removed one as an excess
// property, so these lists stay exactly the unions.
const HOST_TO_CHROME: Record<HostMessage['type'], true> = {
	'canvas:updated': true,
	'artboard:error': true,
	'ui:status': true,
	'comments:updated': true,
	'comment:added': true,
	'comment:saved': true,
	'ui:copied': true,
	'artboard:edited': true,
	'page:saved': true,
	'ui:error': true,
};
const CHROME_TO_HOST: Record<ChromeMessage['type'], true> = {
	'artboard:ready': true,
	'frame:place': true,
	'comment:create': true,
	'comment:reply': true,
	'comment:set-status': true,
	'comment:copy': true,
	'comment:copy-open': true,
	'artboard:edit': true,
	'artboard:history': true,
	'page:open': true,
	'page:create': true,
	'page:rename': true,
	'page:delete': true,
};

test('system map message contract names exactly the host and chrome messages', () => {
	const named = new Map<string, Set<string>>([
		['host → chrome', new Set()],
		['chrome → host', new Set()],
	]);
	for (const [, direction, cell] of contractSection().matchAll(
		/^\| (host → chrome|chrome → host) \| ([^|]+) \|/gm,
	)) {
		for (const [, name] of (cell ?? '').matchAll(/`([^`]+)`/g)) {
			named.get(direction ?? '')?.add(name ?? '');
		}
	}
	assert.deepEqual(named.get('host → chrome'), new Set(Object.keys(HOST_TO_CHROME)));
	assert.deepEqual(named.get('chrome → host'), new Set(Object.keys(CHROME_TO_HOST)));
});
