import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import {
	agentChip,
	agentWorkSuffix,
	frameChanges,
	markFramesSeen,
	notePages,
	type PageWork,
	unseenPageIds,
} from './agentWork';
import { adoptEditAnswer, type FrameRecord, mergeCanvasFrames } from './canvasFrames';
import { frameLabel } from './commentsPanel';
import type { PostedCanvasFrame } from './hostMessages';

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

const merge = (records: FrameRecord[], frames: PostedCanvasFrame[]): FrameRecord[] =>
	mergeCanvasFrames({ records, frames });

const baseline = (frames: readonly { id: string; hash: string }[]): PageWork =>
	frameChanges({ work: undefined, frames });

const unseenOf = (work: PageWork): [string, string, number][] =>
	[...work.unseen].map(([id, { kind, sequence }]) => [id, kind, sequence]);

test('baseline flags nothing and knows every readable frame', () => {
	const work = baseline([
		{ id: 'a', hash: 'sha256:a' },
		{ id: 'b', hash: '' },
	]);
	assert.deepEqual([...work.known], [['a', 'sha256:a']]);
	assert.equal(work.unseen.size, 0);
	assert.equal(work.sequence, 0);
	assert.equal(work.dismissed, 0);
});

test('a new id is added, a changed hash is updated, an added then changed frame stays added', () => {
	let work = baseline([{ id: 'a', hash: 'sha256:a' }]);
	work = frameChanges({
		work,
		frames: [
			{ id: 'a', hash: 'sha256:a2' },
			{ id: 'b', hash: 'sha256:b' },
		],
	});
	assert.deepEqual(unseenOf(work), [
		['a', 'updated', 1],
		['b', 'added', 2],
	]);
	work = frameChanges({
		work,
		frames: [
			{ id: 'a', hash: 'sha256:a2' },
			{ id: 'b', hash: 'sha256:b2' },
		],
	});
	assert.deepEqual(unseenOf(work), [
		['a', 'updated', 1],
		['b', 'added', 3],
	]);
});

test("an unreadable frame ('') changes nothing and keeps what was known", () => {
	let work = baseline([{ id: 'a', hash: 'sha256:a' }]);
	work = frameChanges({ work, frames: [{ id: 'a', hash: '' }] });
	work = frameChanges({ work, frames: [{ id: 'a', hash: 'sha256:a' }] });
	assert.equal(work.unseen.size, 0);
	work = frameChanges({ work, frames: [{ id: 'a', hash: '' }] });
	work = frameChanges({ work, frames: [{ id: 'a', hash: 'sha256:a3' }] });
	assert.deepEqual(unseenOf(work), [['a', 'updated', 1]]);
	// A frame first posted unreadable is not known, so its first readable post is added.
	work = frameChanges({
		work,
		frames: [
			{ id: 'a', hash: 'sha256:a3' },
			{ id: 'n', hash: '' },
		],
	});
	assert.equal(work.unseen.has('n'), false);
});

test('a removed frame drops from unseen and known', () => {
	let work = baseline([{ id: 'a', hash: 'sha256:a' }]);
	work = frameChanges({
		work,
		frames: [
			{ id: 'a', hash: 'sha256:a' },
			{ id: 'b', hash: 'sha256:b' },
		],
	});
	work = frameChanges({ work, frames: [{ id: 'a', hash: 'sha256:a' }] });
	assert.equal(work.unseen.size, 0);
	assert.deepEqual([...work.known.keys()], ['a']);
});

test('the user’s own adopted save, its echo and a stale pre-write post are not changes', () => {
	let records = merge([], [posted('a')]);
	let work = baseline(records);
	// The user's edit is answered, then adopted into the record before its echo.
	const answer = {
		html: '<p>edited</p>',
		hash: 'sha256:edited',
		generation: 2,
		canUndo: true,
		canRedo: false,
	};
	const [record] = records;
	assert.ok(record !== undefined);
	records = [adoptEditAnswer({ record, answer, baseHash: 'sha256:a', previewed: true })];
	// A refresh that read disk before the save: old hash, older generation.
	let before = records;
	records = merge(records, [posted('a')]);
	work = frameChanges({ work, frames: records, adopted: before });
	assert.equal(work.unseen.size, 0);
	// The echo.
	before = records;
	records = merge(records, [posted('a', { hash: 'sha256:edited', generation: 2 })]);
	work = frameChanges({ work, frames: records, adopted: before });
	assert.equal(work.unseen.size, 0);
	// Then an outside change counts.
	before = records;
	records = merge(records, [posted('a', { hash: 'sha256:agent', generation: 3 })]);
	work = frameChanges({ work, frames: records, adopted: before });
	assert.deepEqual(unseenOf(work), [['a', 'updated', 1]]);
});

test('markFramesSeen removes ids and returns the same object when nothing was unseen', () => {
	const work = frameChanges({
		work: baseline([]),
		frames: [{ id: 'a', hash: 'sha256:a' }],
	});
	assert.equal(markFramesSeen({ work, ids: ['x'] }), work);
	assert.equal(markFramesSeen({ work, ids: ['a'] }).unseen.size, 0);
});

const workWith = (entries: [string, 'added' | 'updated', number][], dismissed = 0): PageWork => ({
	known: new Map(),
	unseen: new Map(entries.map(([id, kind, sequence]) => [id, { kind, sequence }])),
	sequence: Math.max(0, ...entries.map(([, , sequence]) => sequence)),
	dismissed,
});

const chip = (work: PageWork | undefined, onScreen: string[] = []) =>
	agentChip({
		work,
		onScreenIds: new Set(onScreen),
		labelOf: (id) => `Frame ${id}`,
	});

test('agentChip: none without work, when every candidate is on screen or dismissed', () => {
	assert.equal(chip(undefined), undefined);
	assert.equal(chip(workWith([])), undefined);
	assert.equal(chip(workWith([['a', 'added', 1]]), ['a']), undefined);
	assert.equal(chip(workWith([['a', 'added', 1]], 1)), undefined);
});

test('agentChip: singular texts, the newest is the target, and the Show label names it', () => {
	assert.deepEqual(chip(workWith([['a', 'added', 1]])), {
		text: 'Agent added Frame a',
		showLabel: 'Show Frame a',
		targetId: 'a',
	});
	assert.equal(chip(workWith([['a', 'updated', 1]]))?.text, 'Agent updated Frame a');
	assert.equal(
		chip(
			workWith([
				['a', 'added', 3],
				['b', 'added', 5],
				['c', 'added', 4],
			]),
		)?.targetId,
		'b',
	);
});

test('agentChip: an empty label falls back to the frame id (frameLabel)', () => {
	const records = merge([], [posted('hero', { label: '' })]);
	const result = agentChip({
		work: workWith([['hero', 'added', 1]]),
		onScreenIds: new Set(),
		labelOf: (id) => frameLabel(records, id),
	});
	assert.equal(result?.text, 'Agent added hero');
	assert.equal(result?.showLabel, 'Show hero');
});

test('agentChip: the three plural texts', () => {
	assert.equal(
		chip(
			workWith([
				['a', 'added', 1],
				['b', 'added', 2],
			]),
		)?.text,
		'Agent added 2 frames',
	);
	assert.equal(
		chip(
			workWith([
				['a', 'updated', 1],
				['b', 'updated', 2],
			]),
		)?.text,
		'Agent updated 2 frames',
	);
	assert.equal(
		chip(
			workWith([
				['a', 'added', 1],
				['b', 'updated', 2],
				['c', 'added', 3],
			]),
		)?.text,
		'Agent changed 3 frames',
	);
});

test('agentChip: dismiss hides the chip until a newer change; dots stay', () => {
	let work = frameChanges({
		work: baseline([]),
		frames: [{ id: 'a', hash: 'sha256:a' }],
	});
	work = { ...work, dismissed: work.sequence };
	assert.equal(chip(work), undefined);
	assert.equal(work.unseen.size, 1);
	work = frameChanges({
		work,
		frames: [
			{ id: 'a', hash: 'sha256:a' },
			{ id: 'b', hash: 'sha256:b' },
		],
	});
	assert.equal(chip(work)?.text, 'Agent added Frame b');
});

test('agentWorkSuffix names the kind', () => {
	assert.equal(agentWorkSuffix({ kind: 'added' }), ', added by agent');
	assert.equal(agentWorkSuffix({ kind: 'updated' }), ', updated by agent');
});

const T1 = '2026-12-06T10:00:00.000Z';
const T2 = '2026-12-06T10:05:00.000Z';

test('notePages: baseline, an empty list leaves seen unchanged, the staged page is taken in', () => {
	const pages = [
		{ id: 'page-1', updatedAt: T1 },
		{ id: 'page-2', updatedAt: null },
	];
	const seen = notePages({ seen: undefined, pages, stagedPageId: 'page-1' });
	assert.deepEqual([...(seen ?? [])], [['page-1', T1]]);
	assert.equal(notePages({ seen: undefined, pages: [], stagedPageId: 'page-1' }), undefined);
	assert.equal(notePages({ seen, pages: [], stagedPageId: 'page-1' }), seen);
	const next = notePages({
		seen,
		pages: [
			{ id: 'page-2', updatedAt: T2 },
			{ id: 'page-3', updatedAt: T2 },
		],
		stagedPageId: 'page-2',
	});
	// page-1 is gone (pruned), page-2 staged (taken in), page-3 new (no entry).
	assert.deepEqual([...(next ?? [])], [['page-2', T2]]);
});

test('unseenPageIds: staged never, new pages yes, null and equal times never, newer yes', () => {
	const seen = new Map([
		['page-1', T1],
		['page-2', T1],
		['page-4', T1],
	]);
	const pages = [
		{ id: 'page-1', updatedAt: T2 },
		{ id: 'page-2', updatedAt: T2 },
		{ id: 'page-3', updatedAt: T1 },
		{ id: 'page-4', updatedAt: T1 },
		{ id: 'page-5', updatedAt: null },
	];
	assert.deepEqual(
		[...unseenPageIds({ seen, pages, stagedPageId: 'page-1' })],
		['page-2', 'page-3'],
	);
	assert.equal(unseenPageIds({ seen: undefined, pages, stagedPageId: undefined }).size, 0);
});
