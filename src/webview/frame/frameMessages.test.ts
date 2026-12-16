import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vite-plus/test';

import {
	MAX_COMMENTS,
	MAX_EDIT_TEXT_CHARS,
	MAX_PICK_STYLE_CHARS,
	MAX_SELECTOR_CHARS,
} from '../../disk/layout';
import * as toolNames from '../../mcp/toolNames';
import type { ChromeMessage, HostMessage } from '../hostMessages';
import type { ChromeFrameMessage, FrameMessage } from './frameMessages';
import {
	DROP_RELEASE_MESSAGE,
	EDIT_APPLY_MESSAGE,
	FRAME_ANCHORS_MESSAGE,
	FRAME_MODE_MESSAGE,
	FRAME_PICK_MESSAGE,
	FRAME_ZOOM_MESSAGE,
	PICK_CHILD_MESSAGE,
	PICK_FIRST_MESSAGE,
	PICK_PARENT_MESSAGE,
	PAN_RELEASE_MESSAGE,
	PICK_REFRESH_MESSAGE,
	PICK_SOURCE_MESSAGE,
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
	assert.deepEqual(parseChromeFrameMessage({ type: PICK_FIRST_MESSAGE, extra: 1 }), {
		type: PICK_FIRST_MESSAGE,
	});
	assert.deepEqual(
		parseChromeFrameMessage({ type: PAN_RELEASE_MESSAGE, screenX: 4, screenY: -2.5, extra: 1 }),
		{ type: PAN_RELEASE_MESSAGE, screenX: 4, screenY: -2.5 },
	);
	assert.deepEqual(parseChromeFrameMessage({ type: DROP_RELEASE_MESSAGE, extra: 1 }), {
		type: DROP_RELEASE_MESSAGE,
	});
	const crossing = { type: 'cd:pan-move', x: 10, y: 15, screenX: 270, screenY: 350, time: 100 };
	assert.deepEqual(parseChromeFrameMessage(crossing), crossing);
	assert.equal(parseChromeFrameMessage({ ...crossing, x: Infinity }), undefined);
	assert.equal(parseChromeFrameMessage({ ...crossing, extra: true }), undefined);
	const scale = { type: FRAME_ZOOM_MESSAGE, zoom: 0.25, ratio: 1.2, calibrated: true };
	assert.deepEqual(parseChromeFrameMessage(scale), scale);
	for (const invalid of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, undefined]) {
		assert.equal(parseChromeFrameMessage({ ...scale, ratio: invalid }), undefined);
		assert.equal(parseChromeFrameMessage({ ...scale, zoom: invalid }), undefined);
	}
	for (const value of [
		null,
		'cd:mode',
		{ type: PAN_RELEASE_MESSAGE, screenX: Number.NaN, screenY: 0 },
		{ type: PAN_RELEASE_MESSAGE, screenX: 0 },
		{ type: FRAME_MODE_MESSAGE, mode: 'Edit' },
		{ type: FRAME_MODE_MESSAGE },
		{ ...scale, extra: 1 },
		{ ...scale, calibrated: 1 },
		{ type: FRAME_ZOOM_MESSAGE, zoom: 1, ratio: 1 },
		{ type: FRAME_ZOOM_MESSAGE, zoom: 1, calibrated: true },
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

test('cd:pick-source: a non-negative safe integer and no other key', () => {
	assert.deepEqual(parseChromeFrameMessage({ type: PICK_SOURCE_MESSAGE, sourceNumber: 3 }), {
		type: PICK_SOURCE_MESSAGE,
		sourceNumber: 3,
	});
	for (const value of [
		{ type: PICK_SOURCE_MESSAGE, sourceNumber: -1 },
		{ type: PICK_SOURCE_MESSAGE, sourceNumber: 1.5 },
		{ type: PICK_SOURCE_MESSAGE, sourceNumber: null },
		{ type: PICK_SOURCE_MESSAGE },
		{ type: PICK_SOURCE_MESSAGE, sourceNumber: 3, extra: 1 },
	]) {
		assert.equal(parseChromeFrameMessage(value), undefined, JSON.stringify(value));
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
	'artboard:placed': true,
	'page:saved': true,
	'asset:loaded': true,
	'clipboard:text': true,
	'frame:saved': true,
	'frame:action': true,
	'panel:reveal-frame': true,
	'panel:command': true,
	'ui:error': true,
};
const CHROME_TO_HOST: Record<ChromeMessage['type'], true> = {
	'artboard:ready': true,
	'frame:place': true,
	'frame:heights': true,
	'frame:activate': true,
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
	'frame:rename': true,
	'frame:delete': true,
	'frame:restore': true,
	'panel:reload': true,
	'panel:go-to': true,
	'start:action': true,
	'asset:read': true,
	'clipboard:read': true,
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

// Same type-pinned lists for the frame: a new or removed message type fails type-checking here.
const FRAME_TO_CHROME: Record<FrameMessage['type'], true> = {
	'cd:frame-height': true,
	'cd:frame-wheel': true,
	'cd:pan': true,
	'cd:pan-capture': true,
	'cd:ready': true,
	'cd:hover': true,
	'cd:pick': true,
	'cd:key': true,
	'cd:drop-indicator': true,
	'cd:drop': true,
	'cd:text-commit': true,
	'cd:anchor-rects': true,
	'cd:paste-request': true,
};
const CHROME_TO_FRAME: Record<ChromeFrameMessage['type'], true> = {
	'cd:mode': true,
	'cd:pick-parent': true,
	'cd:pick-child': true,
	'cd:pick-first': true,
	'cd:pick-source': true,
	'cd:edit-text': true,
	'cd:anchors': true,
	'cd:pick-refresh': true,
	'cd:edit-apply': true,
	'cd:pan-release': true,
	'cd:pan-move': true,
	'cd:drop-release': true,
	'cd:zoom': true,
	'cd:paste-text': true,
};

const runtimeMapSection = (): string => {
	const map = readFileSync(join(process.cwd(), 'blueprint/context/system-map.md'), 'utf8');
	const start = map.indexOf('## Runtime map');
	assert.ok(start >= 0);
	return map.slice(start, map.indexOf('\n## ', start + 1));
};

/** Wire names (`scope:name`) on every Runtime map edge from one node to another. */
const namesOnEdges = (from: string, to: string): Set<string> => {
	const names = new Set<string>();
	for (const line of runtimeMapSection().split('\n')) {
		const edge = line.trim();
		if (edge.startsWith(`${from} -->`) && edge.endsWith(`| ${to}`)) {
			for (const name of edge.match(/\b[a-z]+:[a-z][a-z-]*/g) ?? []) {
				names.add(name);
			}
		}
	}
	return names;
};

// The architecture diagram (docs/architecture) is gated against the Runtime map, so the map's
// wire names must be the code's: a new message or tool fails here until the map names it.
test('system map Runtime map names exactly the messages on each edge', () => {
	assert.deepEqual(namesOnEdges('Panel', 'Chrome'), new Set(Object.keys(HOST_TO_CHROME)));
	assert.deepEqual(namesOnEdges('Chrome', 'Panel'), new Set(Object.keys(CHROME_TO_HOST)));
	assert.deepEqual(namesOnEdges('Frames', 'Chrome'), new Set(Object.keys(FRAME_TO_CHROME)));
	assert.deepEqual(namesOnEdges('Chrome', 'Frames'), new Set(Object.keys(CHROME_TO_FRAME)));
});

test('system map Runtime map names exactly the MCP tools', () => {
	const toolsNode = runtimeMapSection()
		.split('\n')
		.find((line) => line.trim().startsWith('Tools['));
	assert.ok(toolsNode);
	assert.deepEqual(
		new Set(toolsNode.match(/\b[a-z]+(?:_[a-z]+)+\b/g)),
		new Set(Object.values(toolNames)),
	);
});

test('system map Runtime map names only identifiers that still exist in the code', () => {
	const source = readdirSync(join(process.cwd(), 'src'), { recursive: true, encoding: 'utf8' })
		.filter((name) => /\.(?:ts|svelte)$/.test(name) && !name.endsWith('.test.ts'))
		.map((name) => readFileSync(join(process.cwd(), 'src', name), 'utf8'))
		.join('\n');
	const chart = runtimeMapSection().split('```')[1] ?? '';
	const named = new Set(chart.match(/\b[a-z]+[A-Z][A-Za-z]*\b/g));
	assert.ok(named.size > 10);
	assert.deepEqual(
		// Whole words: `updateArtboard` must not pass because `updateArtboardInputSchema` exists.
		[...named].filter((name) => !new RegExp(String.raw`\b${name}\b`).test(source)),
		[],
	);
});
