import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import {
	type CanvasFrame,
	type CanvasLayout,
	computePlacement,
	parseCanvasLayout,
	placeCanvasFrame,
	resolveCanvasFrames,
	serializeCanvasLayout,
} from './canvasLayout';
import { CorruptCanvasError } from './errors';
import {
	FIRST_PAGE_ID,
	CANVAS_SCHEMA_VERSION,
	DEFAULT_FRAME_WIDTH,
	FRAME_GAP,
	MAX_FRAME_WIDTH,
	MIN_FRAME_WIDTH,
	ROW_GAP,
	UNMEASURED_FRAME_HEIGHT,
} from './layout';

const frame = ({ id, ...overrides }: Partial<CanvasFrame> & { id: string }): CanvasFrame => ({
	id,
	label: id,
	x: 0,
	y: 0,
	width: DEFAULT_FRAME_WIDTH,
	...overrides,
});

const layoutOf = (frames: CanvasFrame[]): CanvasLayout => ({
	version: CANVAS_SCHEMA_VERSION,
	frames,
});

const codeOf = (run: () => unknown): unknown => {
	try {
		run();
	} catch (error: unknown) {
		return (error as { code?: unknown }).code;
	}
	return undefined;
};

test('parse keeps a valid layout, including an empty label', () => {
	const raw = {
		version: CANVAS_SCHEMA_VERSION,
		frames: [
			{ id: 'hero', label: '', x: 10, y: -20, width: 400, group: 'Desktop', extra: true },
			{ id: 'hero-alt', label: 'Alt', x: 0.5, y: 0, width: 390 },
		],
		unknownRoot: 1,
	};
	assert.deepEqual(
		parseCanvasLayout(raw, FIRST_PAGE_ID),
		layoutOf([
			{ id: 'hero', label: '', x: 10, y: -20, width: 400, group: 'Desktop' },
			{ id: 'hero-alt', label: 'Alt', x: 0.5, y: 0, width: 390 },
		]),
	);
});

test('parse rejects corrupt layouts with CORRUPT_CANVAS', () => {
	const valid = { id: 'hero', label: 'Hero', x: 0, y: 0, width: 400 };
	const corruptCases: unknown[] = [
		null,
		[],
		'canvas',
		{ version: '1', frames: [] },
		{ version: 1.5, frames: [] },
		{ version: CANVAS_SCHEMA_VERSION },
		{ version: CANVAS_SCHEMA_VERSION, frames: [null] },
		{ version: CANVAS_SCHEMA_VERSION, frames: [[]] },
		{ version: CANVAS_SCHEMA_VERSION, frames: [{ ...valid, id: '../hero' }] },
		{ version: CANVAS_SCHEMA_VERSION, frames: [{ ...valid, label: 3 }] },
		{ version: CANVAS_SCHEMA_VERSION, frames: [{ ...valid, x: Number.POSITIVE_INFINITY }] },
		{ version: CANVAS_SCHEMA_VERSION, frames: [{ ...valid, x: '0' }] },
		{ version: CANVAS_SCHEMA_VERSION, frames: [{ ...valid, group: 3 }] },
		{ version: CANVAS_SCHEMA_VERSION, frames: [valid, { ...valid, x: 500 }] },
	];
	for (const corrupt of corruptCases) {
		assert.equal(
			codeOf(() => parseCanvasLayout(corrupt, FIRST_PAGE_ID)),
			'CORRUPT_CANVAS',
			JSON.stringify(corrupt),
		);
	}
});

test('parse rejects another integer version with UNSUPPORTED_CANVAS_VERSION', () => {
	assert.equal(
		codeOf(() =>
			parseCanvasLayout({ version: CANVAS_SCHEMA_VERSION + 1, frames: [] }, FIRST_PAGE_ID),
		),
		'UNSUPPORTED_CANVAS_VERSION',
	);
});

test('parse clamps width and drops an empty group', () => {
	const parsed = parseCanvasLayout(
		{
			version: CANVAS_SCHEMA_VERSION,
			frames: [
				{ id: 'narrow', label: '', x: 0, y: 0, width: 50, group: '' },
				{ id: 'wide', label: '', x: 0, y: 0, width: 9999 },
			],
		},
		FIRST_PAGE_ID,
	);
	const [narrowFrame, wideFrame] = parsed.frames;
	assert.ok(narrowFrame && wideFrame);
	assert.equal(narrowFrame.width, MIN_FRAME_WIDTH);
	assert.equal(wideFrame.width, MAX_FRAME_WIDTH);
	assert.ok(!('group' in narrowFrame));
});

test('parse fixes frame key order and drops an absent or empty group', () => {
	const base = { label: '', x: 0, y: 0, width: 400 };
	const parsed = parseCanvasLayout(
		{
			version: CANVAS_SCHEMA_VERSION,
			frames: [
				{ group: 'a', ...base, id: 'grouped' },
				{ width: 400, group: '', id: 'empty', label: '', x: 0, y: 0 },
				{ ...base, id: 'none' },
			],
		},
		FIRST_PAGE_ID,
	);
	assert.deepEqual(
		parsed.frames.map((parsedFrame) => Object.keys(parsedFrame)),
		[
			['id', 'label', 'x', 'y', 'width', 'group'],
			['id', 'label', 'x', 'y', 'width'],
			['id', 'label', 'x', 'y', 'width'],
		],
	);
});

test('parse strips an unknown frame key', () => {
	const [parsedFrame] = parseCanvasLayout(
		{
			version: CANVAS_SCHEMA_VERSION,
			frames: [{ id: 'hero', label: '', x: 0, y: 0, width: 400, z: 1 }],
		},
		FIRST_PAGE_ID,
	).frames;
	assert.ok(parsedFrame);
	assert.ok(!('z' in parsedFrame));
});

test('a schema failure throws CorruptCanvasError with a cause', () => {
	assert.throws(
		() =>
			parseCanvasLayout(
				{
					version: CANVAS_SCHEMA_VERSION,
					frames: [{ id: 'hero', label: 5, x: 0, y: 0, width: 400 }],
				},
				FIRST_PAGE_ID,
			),
		(error: unknown) => error instanceof CorruptCanvasError && error.cause !== undefined,
	);
});

test('serialize matches pretty JSON, round-trips, and never writes an empty group', () => {
	const layout = layoutOf([
		frame({ id: 'hero', group: 'Desktop' }),
		frame({ id: 'hero-alt', x: 1304 }),
	]);
	const text = serializeCanvasLayout(layout);
	assert.equal(text, `${JSON.stringify(layout, null, 2)}\n`);
	assert.deepEqual(parseCanvasLayout(JSON.parse(text), FIRST_PAGE_ID), layout);

	const withEmptyGroup = serializeCanvasLayout(layoutOf([frame({ id: 'hero', group: '' })]));
	assert.ok(!withEmptyGroup.includes('group'));
	assert.ok(!serializeCanvasLayout(layoutOf([frame({ id: 'hero' })])).includes('group'));
});

test('resolve keeps stored order, copies stored frames, and drops orphans', () => {
	const stored = [
		frame({ id: 'zeta', label: 'Old label', x: 5, y: 6, width: 300, group: 'G' }),
		frame({ id: 'orphan', x: 9999 }),
		frame({ id: 'alpha', x: -100, y: 40 }),
	];
	const resolved = resolveCanvasFrames({
		stored,
		artboards: [
			{ artboardId: 'alpha', title: 'Alpha' },
			{ artboardId: 'zeta', title: 'New title' },
		],
	});
	assert.deepEqual(resolved, [stored[0], stored[2]]);
});

test('resolve auto-places at the origin when nothing is stored', () => {
	assert.deepEqual(
		resolveCanvasFrames({ stored: [], artboards: [{ artboardId: 'hero', title: 'Hero' }] }),
		[{ id: 'hero', label: 'Hero', x: 0, y: 0, width: DEFAULT_FRAME_WIDTH }],
	);
});

test('resolve auto-places right of the greatest right edge at that frame y', () => {
	const resolved = resolveCanvasFrames({
		stored: [
			frame({ id: 'a', x: 0, y: 10, width: 500 }),
			frame({ id: 'b', x: 100, y: 70, width: 600 }),
			frame({ id: 'c', x: 200, y: 90, width: 500 }),
		],
		artboards: [
			{ artboardId: 'a', title: '' },
			{ artboardId: 'b', title: '' },
			{ artboardId: 'c', title: '' },
			{ artboardId: 'd', title: 'D' },
		],
	});
	// b and c tie at a right edge of 700; the earlier frame (b) wins.
	assert.deepEqual(resolved[3], {
		id: 'd',
		label: 'D',
		x: 700 + FRAME_GAP,
		y: 70,
		width: DEFAULT_FRAME_WIDTH,
	});
});

test('resolve places several missing frames in the given order with a title-to-id label fallback', () => {
	const resolved = resolveCanvasFrames({
		stored: [],
		artboards: [
			{ artboardId: 'artboard', title: 'Artboard' },
			{ artboardId: 'hero', title: '' },
			{ artboardId: 'hero-alt', title: ' ' },
		],
	});
	assert.deepEqual(
		resolved.map(({ id, label, x, y }) => ({ id, label, x, y })),
		[
			{ id: 'artboard', label: 'Artboard', x: 0, y: 0 },
			{ id: 'hero', label: 'hero', x: DEFAULT_FRAME_WIDTH + FRAME_GAP, y: 0 },
			{ id: 'hero-alt', label: ' ', x: 2 * (DEFAULT_FRAME_WIDTH + FRAME_GAP), y: 0 },
		],
	);
});

test('place keeps a stored target in its slot', () => {
	const first = frame({ id: 'first', x: 0 });
	const second = frame({ id: 'second', x: 2000 });
	const next = placeCanvasFrame({
		layout: layoutOf([first, second]),
		resolved: [first, second],
		current: first,
		placement: { label: 'Renamed' },
	});
	assert.deepEqual(next.frames, [{ ...first, label: 'Renamed' }, second]);
});

test('place applies a partial update and keeps the other fields', () => {
	const stored = frame({ id: 'hero', label: 'Hero', x: 10, y: 20, width: 400, group: 'Desktop' });
	const next = placeCanvasFrame({
		layout: layoutOf([stored]),
		resolved: [stored],
		current: stored,
		placement: { x: 50, label: undefined },
	});
	assert.deepEqual(next.frames, [{ ...stored, x: 50 }]);
});

test('place clamps width and deletes the group for an empty string', () => {
	const stored = frame({ id: 'hero', group: 'Desktop' });
	const narrow = placeCanvasFrame({
		layout: layoutOf([stored]),
		resolved: [stored],
		current: stored,
		placement: { width: 50, group: '' },
	});
	const [narrowFrame] = narrow.frames;
	assert.ok(narrowFrame);
	assert.equal(narrowFrame.width, MIN_FRAME_WIDTH);
	assert.ok(!('group' in narrowFrame));
	const wide = placeCanvasFrame({
		layout: layoutOf([stored]),
		resolved: [stored],
		current: stored,
		placement: { width: 9999 },
	});
	assert.equal(wide.frames[0]?.width, MAX_FRAME_WIDTH);
	assert.equal(wide.frames[0]?.group, 'Desktop');
});

test('place keeps orphans first, pins unstored siblings in resolved order, and puts a new target last', () => {
	const orphan = frame({ id: 'orphan', x: 9999 });
	const hero = frame({ id: 'hero', x: 0 });
	const heroAlt = frame({ id: 'hero-alt', x: DEFAULT_FRAME_WIDTH + FRAME_GAP });
	const next = placeCanvasFrame({
		layout: layoutOf([orphan]),
		resolved: [hero, heroAlt],
		current: hero,
		placement: { group: 'Mobile' },
	});
	assert.deepEqual(next.frames, [orphan, heroAlt, { ...hero, group: 'Mobile' }]);
});

test('an empty placement upserts the auto-placed current frame', () => {
	const [current] = resolveCanvasFrames({
		stored: [],
		artboards: [{ artboardId: 'hero', title: 'Hero' }],
	});
	assert.ok(current);
	const next = placeCanvasFrame({
		layout: layoutOf([]),
		resolved: [current],
		current,
		placement: {},
	});
	assert.deepEqual(next, layoutOf([current]));
});

const noHeights: ReadonlyMap<string, number> = new Map();

test('after lands at the end of an ungrouped row, at the anchor y, inheriting its width', () => {
	const first = frame({ id: 'first', x: 0, y: 0, width: 400 });
	const second = frame({ id: 'second', x: 424, y: 0, width: 600 });
	const below = frame({ id: 'below', x: 5000, y: 2000 });
	const frames = [first, second, below];
	const before = structuredClone(frames);
	assert.deepEqual(
		computePlacement({
			frames,
			heights: noHeights,
			target: { kind: 'after', anchor: first, height: UNMEASURED_FRAME_HEIGHT },
		}),
		{ x: 1024 + FRAME_GAP, y: 0, width: 400 },
	);
	// No input frame changes.
	assert.deepEqual(frames, before);
});

test('after in a grouped row uses the group, inherits it when omitted and clears it with an empty string', () => {
	const anchor = frame({ id: 'v1', x: 0, y: 0, width: 400, group: 'Pricing' });
	// Same group on another y still belongs to the row; a stranger at the same y does not.
	const v2 = frame({ id: 'v2', x: 424, y: 40, width: 400, group: 'Pricing' });
	const stranger = frame({ id: 'stranger', x: 3000, y: 5000, width: 400 });
	const frames = [anchor, v2, stranger];
	const base = { kind: 'after', anchor, height: 100 } as const;
	assert.deepEqual(computePlacement({ frames, heights: noHeights, target: base }), {
		x: 824 + FRAME_GAP,
		y: 0,
		width: 400,
		group: 'Pricing',
	});
	assert.deepEqual(
		computePlacement({ frames, heights: noHeights, target: { ...base, group: '' } }),
		{ x: 824 + FRAME_GAP, y: 0, width: 400 },
	);
	assert.equal(
		computePlacement({ frames, heights: noHeights, target: { ...base, group: 'Other' } }).group,
		'Other',
	);
});

test('group appends after the largest right edge, the first frame keeping a tie', () => {
	const frames = [
		frame({ id: 'a', x: 0, y: 0, width: 600, group: 'Flow' }),
		frame({ id: 'b', x: 200, y: 300, width: 400, group: 'Flow' }),
		frame({ id: 'c', x: 0, y: 9000, width: 5000 }),
	];
	assert.deepEqual(
		computePlacement({
			frames,
			heights: noHeights,
			target: { kind: 'group', group: 'Flow', height: 10 },
		}),
		{ x: 600 + FRAME_GAP, y: 0, width: DEFAULT_FRAME_WIDTH, group: 'Flow' },
	);
});

test('a new row goes 160 px below the lowest box, or at the origin on an empty page', () => {
	const frames = [frame({ id: 'short', x: 0, y: 0 }), frame({ id: 'tall', x: 2000, y: 100 })];
	const heights = new Map([
		['short', 3000],
		['tall', 500],
	]);
	assert.deepEqual(
		computePlacement({ frames, heights, target: { kind: 'newRow', height: 1, group: 'G' } }),
		{ x: 0, y: 3000 + ROW_GAP, width: DEFAULT_FRAME_WIDTH, group: 'G' },
	);
	// Unmeasured: 1200 px; an empty group is no group.
	assert.deepEqual(
		computePlacement({
			frames: [frame({ id: 'only', y: 50 })],
			heights: noHeights,
			target: { kind: 'newRow', height: 1, group: '' },
		}),
		{ x: 0, y: 50 + UNMEASURED_FRAME_HEIGHT + ROW_GAP, width: DEFAULT_FRAME_WIDTH },
	);
	assert.deepEqual(
		computePlacement({
			frames: [],
			heights: noHeights,
			target: { kind: 'newRow', height: 1, width: 50 },
		}),
		{ x: 0, y: 0, width: MIN_FRAME_WIDTH },
	);
});

test('push-right skips past the largest right edge among the frames the candidate overlaps', () => {
	const anchor = frame({ id: 'anchor', x: 0, y: 0, width: 400 });
	// Two tall frames of another row both reach up into the candidate's box.
	const tallNear = frame({ id: 'near', x: 300, y: -2000, width: 300 });
	const tallFar = frame({ id: 'far', x: 500, y: -2000, width: 700 });
	assert.deepEqual(
		computePlacement({
			frames: [anchor, tallNear, tallFar],
			heights: new Map([
				['near', 3000],
				['far', 3000],
			]),
			target: { kind: 'after', anchor, height: 100, width: 9999 },
		}),
		{ x: 1200 + FRAME_GAP, y: 0, width: MAX_FRAME_WIDTH },
	);
});

test('touching edges do not overlap', () => {
	const anchor = frame({ id: 'anchor', x: 0, y: 0, width: 400 });
	// Ends exactly where the candidate starts (y 0) and starts exactly at its bottom (y 100).
	const above = frame({ id: 'above', x: 424, y: -100, width: 400 });
	const below = frame({ id: 'below', x: 424, y: 100, width: 400 });
	assert.deepEqual(
		computePlacement({
			frames: [anchor, above, below],
			heights: new Map([
				['above', 100],
				['below', 100],
				['anchor', 100],
			]),
			target: { kind: 'after', anchor, height: 100 },
		}),
		{ x: 424, y: 0, width: 400 },
	);
});

test('an after candidate as tall as its anchor stays in row 1 above a row 160 px below', () => {
	const anchor = frame({ id: 'r1a', x: 0, y: 0, width: 400 });
	const row2 = frame({ id: 'r2a', x: 0, y: 400 + ROW_GAP, width: 2000 });
	const heights = new Map([
		['r1a', 400],
		['r2a', 400],
	]);
	assert.deepEqual(
		computePlacement({
			frames: [anchor, row2],
			heights,
			target: { kind: 'after', anchor, height: 400 },
		}),
		{ x: 424, y: 0, width: 400 },
	);
});
