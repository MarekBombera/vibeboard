import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import {
	adoptEditAnswer,
	applyFrameHeight,
	demoteToTile,
	frameHeightsToSave,
	type FrameRecord,
	heightSaveNeeded,
	frameOutline,
	frameSizeText,
	liveIframeIds,
	mergeCanvasFrames,
	reloadFrame,
	toChromeFrames,
	withGestureOverride,
	nextFrameId,
	readingOrder,
	titleParts,
} from './canvasFrames';
import type { FrameGesture } from './frameGesture';
import type { PostedCanvasFrame } from './hostMessages';

// Pinned values: the module keeps these private.
const PROVISIONAL_FRAME_HEIGHT = 800;
const TILE_HEIGHT = 160;
const EMPTY_ARTBOARD_COPY = "This frame's file is empty.";
const RENDER_ERROR_COPY = 'Could not render this frame.';

const posted = (id: string, overrides: Partial<PostedCanvasFrame> = {}): PostedCanvasFrame => ({
	id,
	label: id,
	x: 0,
	y: 0,
	width: 400,
	generation: 1,
	hash: `sha256:${id}`,
	html: `<p>${id}</p>`,
	canUndo: false,
	canRedo: false,
	...overrides,
});

const only = (records: FrameRecord[]): FrameRecord => {
	const [record] = records;
	assert.ok(record !== undefined);
	return record;
};

// A record as it looks after its iframe measured 1200px and the growth guard froze.
const measured = (id: string): FrameRecord => ({
	...only(mergeCanvasFrames({ records: [], frames: [posted(id)] })),
	height: 1200,
	measuredHeight: 1200,
	measuredHash: `sha256:${id}`,
	measuredWidth: 400,
	heightReported: true,
	guard: { lastGrowth: 5, frozen: true },
});

test('an identical re-post (tab switch) changes nothing, frozen guard included', () => {
	const records = Object.freeze([measured('a'), measured('b')]);
	const frames = Object.freeze([posted('a'), posted('b')]);
	assert.deepEqual(mergeCanvasFrames({ records, frames }), records);
});

test('new html restarts the guard but keeps the measured height', () => {
	const next = only(
		mergeCanvasFrames({
			records: [measured('a')],
			frames: [posted('a', { html: '<p>edited</p>' })],
		}),
	);
	assert.deepEqual(next.guard, { lastGrowth: 0, frozen: false });
	assert.equal(next.height, 1200);
});

test('a tile that recovers with the same html reloads: guard reset, height restored', () => {
	const tile = only(
		mergeCanvasFrames({
			records: [measured('a')],
			frames: [posted('a', { errorMessage: 'Could not read' })],
		}),
	);
	assert.deepEqual([tile.kind, tile.height, tile.measuredHeight], ['tile', TILE_HEIGHT, 1200]);
	const back = only(mergeCanvasFrames({ records: [tile], frames: [posted('a')] }));
	assert.deepEqual([back.kind, back.height], ['iframe', 1200]);
	assert.deepEqual(back.guard, { lastGrowth: 0, frozen: false });
});

test('whitespace html is the empty tile; an error message wins over real html', () => {
	const [empty, broken] = mergeCanvasFrames({
		records: [],
		frames: [posted('a', { html: ' \n\t' }), posted('b', { errorMessage: 'Bad meta' })],
	});
	assert.deepEqual(
		[empty?.kind, empty?.tileKind, empty?.tileText],
		['tile', 'empty', EMPTY_ARTBOARD_COPY],
	);
	assert.deepEqual(
		[broken?.kind, broken?.tileKind, broken?.tileText],
		['tile', 'error', 'Bad meta'],
	);
});

test('the tile kind follows the cause, never the copy: an error that reads like the empty copy', () => {
	const [lookalike] = mergeCanvasFrames({
		records: [],
		frames: [posted('a', { errorMessage: EMPTY_ARTBOARD_COPY })],
	});
	assert.equal(lookalike?.tileKind, 'error');
});

test('a host reorder never moves existing records; new frames append; gone frames drop', () => {
	const next = mergeCanvasFrames({
		records: [measured('a'), measured('b'), measured('c')],
		frames: [posted('new'), posted('c'), posted('a')],
	});
	assert.deepEqual(
		next.map((record) => record.id),
		['a', 'c', 'new'],
	);
	assert.deepEqual([next[2]?.kind, next[2]?.height], ['iframe', PROVISIONAL_FRAME_HEIGHT]);
});

test('placement and group follow every post; a missing group clears it', () => {
	const next = only(
		mergeCanvasFrames({
			records: [{ ...measured('a'), group: 'Desktop' }],
			frames: [posted('a', { x: 40, y: -8, width: 390, label: 'Mobile' })],
		}),
	);
	assert.deepEqual(
		[next.x, next.y, next.width, next.label, next.group],
		[40, -8, 390, 'Mobile', undefined],
	);
});

test('the disk hash follows every post, a tile that keeps the real hash included', () => {
	const first = only(mergeCanvasFrames({ records: [], frames: [posted('a')] }));
	assert.equal(first.hash, 'sha256:a');
	const next = only(
		mergeCanvasFrames({ records: [first], frames: [posted('a', { hash: 'sha256:edited' })] }),
	);
	assert.equal(next.hash, 'sha256:edited');
	const tile = only(
		mergeCanvasFrames({
			records: [],
			frames: [posted('t', { html: '', errorMessage: 'Too large', hash: 'sha256:real' })],
		}),
	);
	assert.deepEqual([tile.kind, tile.hash], ['tile', 'sha256:real']);
});

test('only iframe frames can hold a pick', () => {
	const tile = only(mergeCanvasFrames({ records: [], frames: [posted('t', { html: '' })] }));
	assert.deepEqual(liveIframeIds([measured('a'), tile]), new Set(['a']));
});

test('a height report on a tile is measured but never drawn; on an iframe it is drawn', () => {
	const tile = { ...measured('a'), kind: 'tile' as const, height: TILE_HEIGHT };
	const reported = applyFrameHeight({ record: tile, reported: 1100, measuredAt: 400 });
	assert.deepEqual([reported.measuredHeight, reported.height], [1100, TILE_HEIGHT]);
	const iframe = applyFrameHeight({
		record: { ...measured('a'), kind: 'iframe' },
		reported: 900,
		measuredAt: 400,
	});
	assert.deepEqual([iframe.measuredHeight, iframe.height], [900, 900]);
});

test('a frozen guard ignores growth; the input record is never mutated', () => {
	const record = Object.freeze({ ...measured('a'), kind: 'iframe' as const });
	const next = applyFrameHeight({ record, reported: 5000, measuredAt: 400 });
	assert.equal(next.height, 1200);
	assert.deepEqual(next.guard, record.guard);
	assert.notEqual(next, record);
});

test('a render error demotes to a tile but keeps the measured height for recovery', () => {
	const frame = Object.freeze({ ...measured('a'), kind: 'iframe' as const });
	const tile = demoteToTile(frame);
	assert.deepEqual(
		[tile.kind, tile.tileKind, tile.tileText, tile.height, tile.measuredHeight],
		['tile', 'error', RENDER_ERROR_COPY, TILE_HEIGHT, 1200],
	);
	assert.equal(frame.kind, 'iframe');
});

test('the gesture preview applies to its own frame only, and never mutates the record', () => {
	const frames = Object.freeze([measured('a'), measured('b')]);
	const gesture: FrameGesture = {
		id: 'b',
		kind: 'move',
		source: 'pointer',
		base: { x: 0, y: 0, width: 400 },
		override: { x: 50, y: 60, width: 300 },
		phase: 'active',
	};
	const [a, b] = withGestureOverride({ frames, gesture });
	assert.deepEqual([a?.x, b?.x, b?.y, b?.width], [0, 50, 60, 300]);
	assert.equal(a, frames[0]);
	assert.equal(frames[1]?.x, 0);
	assert.deepEqual(
		withGestureOverride({ frames, gesture: { ...gesture, override: undefined } }),
		frames,
	);
	assert.deepEqual(withGestureOverride({ frames, gesture: undefined }), frames);
});

test('chrome frames carry the geometry and drop an empty group key instead of group: undefined', () => {
	// deepEqual is strict: a `group: undefined` key fails it.
	const chrome = toChromeFrames([
		{ ...measured('a'), group: undefined },
		{ ...measured('b'), x: 5, y: 6, width: 300, group: '' },
		{ ...measured('c'), group: 'g' },
	]);
	assert.deepEqual(chrome, [
		{ id: 'a', x: 0, y: 0, width: 400, height: 1200 },
		{ id: 'b', x: 5, y: 6, width: 300, height: 1200 },
		{ id: 'c', x: 0, y: 0, width: 400, height: 1200, group: 'g' },
	]);
});

test('an outline needs a target with a rect, a committed view and a frame still on stage', () => {
	const frames = [{ ...measured('a'), x: 100, y: 200 }];
	const view = { x: 10, y: 20, zoom: 2 };
	const rect = { x: 5, y: 6, width: 30, height: 40 };
	assert.deepEqual(frameOutline({ view, frames, target: { frameId: 'a', rect } }), {
		x: 220,
		y: 432,
		width: 60,
		height: 80,
	});
	assert.equal(frameOutline({ view, frames, target: undefined }), undefined);
	assert.equal(frameOutline({ view, frames, target: { frameId: 'a', rect: null } }), undefined);
	assert.equal(frameOutline({ view, frames, target: { frameId: 'gone', rect } }), undefined);
	assert.equal(
		frameOutline({ view: undefined, frames, target: { frameId: 'a', rect } }),
		undefined,
	);
});

test('a frame label shows the width alone until the first height report, and a tile no size', () => {
	const fresh = only(mergeCanvasFrames({ records: [], frames: [posted('a')] }));
	assert.equal(frameSizeText(fresh), String(fresh.width));
	const reported = applyFrameHeight({ record: fresh, reported: 900, measuredAt: 400 });
	assert.equal(frameSizeText(reported), `${fresh.width} × 900`);
	// A tile has no size, and its stale measured height never shows.
	assert.equal(frameSizeText(demoteToTile(reported)), '');
});

// The user's own edit. Base: hash h0, generation 1; the answer: h1, generation 2.
const base = (): FrameRecord => measured('a');
const answer = {
	html: '<p>edited</p>',
	hash: 'sha256:h1',
	generation: 2,
	canUndo: true,
	canRedo: false,
};
const adopted = (): FrameRecord =>
	adoptEditAnswer({ record: base(), answer, baseHash: 'sha256:a', previewed: true });

test('an adopted edit answer replaces the copy, hash and generation without a reload', () => {
	const record = adopted();
	assert.equal(record.html, answer.html);
	assert.equal(record.hash, answer.hash);
	assert.equal(record.generation, 2);
	assert.equal(record.documentHtml, base().documentHtml);
	assert.equal(record.documentVersion, base().documentVersion);
	assert.deepEqual(record.replacedHashes, ['sha256:a']);
	// A newer post already won (another base), or the frame is a tile: unchanged.
	const other = base();
	assert.equal(
		adoptEditAnswer({ record: other, answer, baseHash: 'sha256:x', previewed: true }),
		other,
	);
	const tile = demoteToTile(base());
	assert.equal(
		adoptEditAnswer({ record: tile, answer, baseHash: 'sha256:a', previewed: true }),
		tile,
	);
});

test('after an adopt, the echo and any late pre-write read change nothing', () => {
	const echoed = only(
		mergeCanvasFrames({ records: [adopted()], frames: [posted('a', { ...answer })] }),
	);
	assert.equal(echoed.documentVersion, base().documentVersion);
	assert.deepEqual(echoed.replacedHashes, ['sha256:a']);
	// The pre-write read arrives after the echo, with a new placement: only the placement moves.
	const stale = posted('a', { x: 40 });
	const kept = only(mergeCanvasFrames({ records: [echoed], frames: [stale] }));
	assert.equal(kept.html, answer.html);
	assert.equal(kept.hash, answer.hash);
	assert.equal(kept.documentVersion, base().documentVersion);
	assert.equal(kept.x, 40);
	// An outside revert to the replaced bytes keeps the meta generation, so it must reload.
	const reverted = only(
		mergeCanvasFrames({ records: [echoed], frames: [posted('a', { generation: 2 })] }),
	);
	assert.equal(reverted.hash, 'sha256:a');
	assert.equal(reverted.html, '<p>a</p>');
	assert.equal(reverted.documentVersion, base().documentVersion + 1);
	assert.deepEqual(reverted.replacedHashes, []);
	// Two adopts in a row: a late read of the first base is still skipped.
	const twice = adoptEditAnswer({
		record: echoed,
		answer: {
			html: '<p>again</p>',
			hash: 'sha256:h2',
			generation: 3,
			canUndo: true,
			canRedo: false,
		},
		baseHash: 'sha256:h1',
		previewed: true,
	});
	assert.equal(only(mergeCanvasFrames({ records: [twice], frames: [stale] })).hash, 'sha256:h2');
});

test('a stale tile post and an outside change merge as before; the change ends the list', () => {
	const tile = only(
		mergeCanvasFrames({ records: [adopted()], frames: [posted('a', { errorMessage: 'gone' })] }),
	);
	assert.equal(tile.kind, 'tile');
	const outside = only(
		mergeCanvasFrames({
			records: [adopted()],
			frames: [posted('a', { html: '<p>agent</p>', hash: 'sha256:agent', generation: 3 })],
		}),
	);
	assert.equal(outside.documentHtml, '<p>agent</p>');
	assert.equal(outside.documentVersion, base().documentVersion + 1);
	assert.deepEqual(outside.replacedHashes, []);
});

// A copy into .vibeboard/assets/ fires the watcher, and its canvas:updated must not re-stamp a frame
// (a re-stamp refetches nothing, but it reloads the document).
test('an identical post without reload keeps every iframe document', () => {
	const records = [measured('a'), measured('b')];
	const same = mergeCanvasFrames({ records, frames: [posted('a'), posted('b')] });
	assert.deepEqual(
		same.map((record) => [record.documentHtml, record.documentVersion]),
		records.map((record) => [record.documentHtml, record.documentVersion]),
	);
});

test('a reload post reloads every iframe, even identical, takes a stale pre-write read, keeps a tile', () => {
	const records = [measured('a'), measured('b')];
	const identical = mergeCanvasFrames({
		records,
		frames: [posted('a'), posted('b')],
		reload: true,
	});
	assert.deepEqual(
		identical.map((record) => record.documentVersion),
		records.map((record) => record.documentVersion + 1),
	);
	assert.deepEqual(
		identical.map((record) => record.guard),
		[
			{ lastGrowth: 0, frozen: false },
			{ lastGrowth: 0, frozen: false },
		],
	);
	// The H2 shape: disk went back to a hash the user's own save replaced, with an older generation.
	const echoed = only(
		mergeCanvasFrames({ records: [adopted()], frames: [posted('a', { ...answer })] }),
	);
	const stale = only(mergeCanvasFrames({ records: [echoed], frames: [posted('a')], reload: true }));
	assert.equal(stale.hash, 'sha256:a');
	assert.equal(stale.html, '<p>a</p>');
	assert.equal(stale.documentHtml, '<p>a</p>');
	assert.deepEqual(stale.replacedHashes, []);
	// An echo of the user's own save on a reload post still clears the list.
	const echoReload = only(
		mergeCanvasFrames({ records: [adopted()], frames: [posted('a', { ...answer })], reload: true }),
	);
	assert.deepEqual(echoReload.replacedHashes, []);
	const tile = only(
		mergeCanvasFrames({
			records: [measured('a')],
			frames: [posted('a', { errorMessage: 'gone' })],
			reload: true,
		}),
	);
	assert.equal(tile.kind, 'tile');
	assert.equal(tile.documentVersion, measured('a').documentVersion);
});

test('a forced reload rebuilds from the latest adopted copy, once', () => {
	const reloaded = reloadFrame(adopted());
	assert.equal(reloaded.documentHtml, answer.html);
	assert.equal(reloaded.documentVersion, base().documentVersion + 1);
	const tile = demoteToTile(base());
	assert.equal(reloadFrame(tile), tile);
});

test('undo / redo flags follow posts and answers; a stale pre-write post keeps them', () => {
	const fresh = only(mergeCanvasFrames({ records: [], frames: [posted('a')] }));
	assert.deepEqual([fresh.canUndo, fresh.canRedo], [false, false]);
	const record = adopted();
	assert.deepEqual([record.canUndo, record.canRedo], [true, false]);
	// A stale pre-write read carries old flags: only its placement is taken.
	const stale = only(
		mergeCanvasFrames({ records: [record], frames: [posted('a', { canUndo: false, x: 9 })] }),
	);
	assert.deepEqual([stale.canUndo, stale.canRedo, stale.x], [true, false, 9]);
	// Any other post, the echo included, brings the host's flags.
	const echoed = only(
		mergeCanvasFrames({
			records: [record],
			frames: [posted('a', { ...answer, canUndo: false, canRedo: true })],
		}),
	);
	assert.deepEqual([echoed.canUndo, echoed.canRedo], [false, true]);
});

test('a seeded new frame starts at its saved height for unchanged content and width only; others at 800', () => {
	const seedHeights = new Map([
		['a', { height: 1234, hash: 'sha256:a', width: 400 }],
		['b', { height: 999, hash: 'sha256:old-b', width: 400 }],
		// Same content, another width (place_frame while away): no seed either.
		['c', { height: 999, hash: 'sha256:c', width: 1200 }],
		// A fractional disk width (resized at a zoom) still matches the integer measured width.
		['d', { height: 777, hash: 'sha256:d', width: 400 }],
		['gone', { height: 999, hash: 'sha256:gone', width: 400 }],
	]);
	const records = mergeCanvasFrames({
		records: [],
		frames: [
			posted('a'),
			posted('b'),
			posted('c'),
			posted('d', { width: 400.6 }),
			posted('constructor'),
		],
		seedHeights,
	});
	assert.deepEqual(
		records.map((record) => [record.measuredHeight, record.height, record.heightReported]),
		[
			[1234, 1234, false],
			// The content changed since b was measured: its seed would be stale.
			[PROVISIONAL_FRAME_HEIGHT, PROVISIONAL_FRAME_HEIGHT, false],
			[PROVISIONAL_FRAME_HEIGHT, PROVISIONAL_FRAME_HEIGHT, false],
			[777, 777, false],
			[PROVISIONAL_FRAME_HEIGHT, PROVISIONAL_FRAME_HEIGHT, false],
		],
	);
	// A known record never takes a seed: its own height wins.
	const known = { ...measured('a'), guard: { lastGrowth: 0, frozen: false } };
	assert.equal(
		only(mergeCanvasFrames({ records: [known], frames: [posted('a')], seedHeights })).height,
		1200,
	);
});

test('heights to save: each current record at its current-content height, never frozen', () => {
	const live = { ...measured('reported'), guard: { lastGrowth: 0, frozen: false } };
	const unreported = mergeCanvasFrames({
		records: [],
		frames: [posted('seeded'), posted('tile', { html: '' }), posted('fresh')],
		seedHeights: new Map([
			['seeded', { height: 640, hash: 'sha256:seeded', width: 400 }],
			['tile', { height: 480, hash: 'sha256:tile', width: 400 }],
		]),
	});
	// Reloaded with new content: its height belongs to the old document until the next report.
	const [reloaded] = mergeCanvasFrames({
		records: [live],
		frames: [posted('reported', { hash: 'sha256:edited', html: '<p>edited</p>' })],
	});
	assert.ok(reloaded !== undefined);
	assert.deepEqual(
		[...frameHeightsToSave([live, measured('frozen'), ...unreported])],
		[
			['reported', { height: 1200, hash: 'sha256:reported', width: 400 }],
			['seeded', { height: 640, hash: 'sha256:seeded', width: 400 }],
			['tile', { height: 480, hash: 'sha256:tile', width: 400 }],
		],
	);
	assert.deepEqual([...frameHeightsToSave([reloaded])], []);
	// Its same-height report after the edit saves the new hash.
	const remeasured = applyFrameHeight({ record: reloaded, reported: 1200, measuredAt: 400 });
	assert.equal(heightSaveNeeded({ before: reloaded, after: remeasured }), true);
	assert.deepEqual(
		[...frameHeightsToSave([remeasured])],
		[['reported', { height: 1200, hash: 'sha256:edited', width: 400 }]],
	);
});

test('a height report saves only when the height, its hash, its width or the frozen guard changed', () => {
	const before = { ...measured('a'), guard: { lastGrowth: 16, frozen: false } };
	assert.equal(heightSaveNeeded({ before, after: before }), false);
	assert.equal(heightSaveNeeded({ before, after: undefined }), false);
	assert.equal(heightSaveNeeded({ before: undefined, after: before }), true);
	assert.equal(heightSaveNeeded({ before, after: { ...before, measuredHeight: 900 } }), true);
	assert.equal(heightSaveNeeded({ before, after: { ...before, measuredHash: 'sha256:b' } }), true);
	assert.equal(heightSaveNeeded({ before, after: { ...before, measuredWidth: 200 } }), true);
	// Frozen at the same height: the save drops the runaway frame from the map.
	assert.equal(
		heightSaveNeeded({ before, after: { ...before, guard: { lastGrowth: 16, frozen: true } } }),
		true,
	);
});

test('adopting an edit answer moves a current measured height to the answer hash', () => {
	const record = { ...measured('a'), guard: { lastGrowth: 0, frozen: false } };
	const answer = {
		html: '<p>edited</p>',
		hash: 'sha256:answer',
		generation: 2,
		canUndo: true,
		canRedo: false,
	};
	const adopted = adoptEditAnswer({ record, answer, baseHash: 'sha256:a', previewed: true });
	assert.equal(adopted.measuredHash, 'sha256:answer');
	assert.equal(heightSaveNeeded({ before: record, after: adopted }), true);
	assert.deepEqual(
		[...frameHeightsToSave([adopted])],
		[['a', { height: 1200, hash: 'sha256:answer', width: 400 }]],
	);
	// A height of older content stays stale: the answer does not make it current.
	const stale = adoptEditAnswer({
		record: { ...record, measuredHash: 'sha256:older' },
		answer,
		baseHash: 'sha256:a',
		previewed: true,
	});
	assert.deepEqual([...frameHeightsToSave([stale])], []);
	// Undo / redo: the iframe still shows the base until its reload reports.
	const stepped = adoptEditAnswer({ record, answer, baseHash: 'sha256:a', previewed: false });
	assert.deepEqual([...frameHeightsToSave([stepped])], []);
});

test('a reload saves nothing for the frame until its new document reports, then always saves', () => {
	// Frozen then reloaded: the guard resets, and a same-height report must re-save the frame.
	const reloaded = reloadFrame(measured('a'));
	assert.deepEqual([...frameHeightsToSave([reloaded])], []);
	const reported = applyFrameHeight({ record: reloaded, reported: 1200, measuredAt: 400 });
	assert.equal(heightSaveNeeded({ before: reloaded, after: reported }), true);
	assert.deepEqual(
		[...frameHeightsToSave([reported])],
		[['a', { height: 1200, hash: 'sha256:a', width: 400 }]],
	);
});

test('a height is saved at the width it was measured at, not the committed one', () => {
	const record = { ...measured('a'), guard: { lastGrowth: 0, frozen: false } };
	const reported = applyFrameHeight({ record, reported: 2400, measuredAt: 200 });
	assert.equal(heightSaveNeeded({ before: record, after: reported }), true);
	assert.deepEqual(
		[...frameHeightsToSave([reported])],
		[['a', { height: 2400, hash: 'sha256:a', width: 200 }]],
	);
	// Same height measured at a new width still re-labels the entry.
	const widened = applyFrameHeight({ record: reported, reported: 2400, measuredAt: 400 });
	assert.equal(heightSaveNeeded({ before: reported, after: widened }), true);
});

test('readingOrder: top to bottom, then left to right, then id', () => {
	const frames = [
		{ id: 'c', x: 0, y: 100 },
		{ id: 'b', x: 500, y: 0 },
		{ id: 'z', x: 0, y: 0 },
		{ id: 'a', x: 0, y: 0 },
	];
	assert.deepEqual(
		readingOrder(frames).map((frame) => frame.id),
		['a', 'z', 'b', 'c'],
	);
});

test('nextFrameId wraps at both ends and starts at an end for an unknown id', () => {
	const frames = [
		{ id: 'one', x: 0, y: 0 },
		{ id: 'two', x: 400, y: 0 },
		{ id: 'three', x: 0, y: 900 },
	];
	assert.equal(nextFrameId({ frames, fromId: 'one', direction: 'next' }), 'two');
	assert.equal(nextFrameId({ frames, fromId: 'three', direction: 'next' }), 'one');
	assert.equal(nextFrameId({ frames, fromId: 'one', direction: 'previous' }), 'three');
	assert.equal(nextFrameId({ frames, fromId: 'gone', direction: 'next' }), 'one');
	assert.equal(nextFrameId({ frames, fromId: undefined, direction: 'previous' }), 'three');
	assert.equal(nextFrameId({ frames: [], fromId: 'one', direction: 'next' }), undefined);
});

test('titleParts keeps the last 8 graphemes as the tail, whole', () => {
	assert.deepEqual(titleParts(''), { head: '', tail: '' });
	assert.deepEqual(titleParts('Pricing'), { head: '', tail: 'Pricing' });
	const v3 = titleParts('Pricing page with a long name v3');
	// The space at the split point is kept (the tail starts with it).
	assert.deepEqual(v3, { head: 'Pricing page with a long', tail: ' name v3' });
	assert.notEqual(titleParts('Pricing page with a long name v4').tail, v3.tail);
	const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
	assert.deepEqual(titleParts(`Team page ${family}1234567`), {
		head: 'Team page ',
		tail: `${family}1234567`,
	});
	assert.deepEqual(titleParts('Two\nlines\t\ttab'), { head: 'Two l', tail: 'ines tab' });
});
