import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { MAX_COMMENTS, MAX_FRAME_HEIGHT } from '../disk/layout';
import { MAX_SAVED_AGENT_ENTRIES } from './agentWork';
import {
	parseSavedAgentWork,
	parseSavedCommentUi,
	parseSavedFrameHeights,
	parseSavedPanelWidths,
	parseSavedRecentColors,
	parseSavedSeenPages,
	parseSavedStageView,
} from './savedState';

test('saved stage view needs finite x, y, a zoom in the stage range and a page id', () => {
	for (const zoom of [0.05, 10]) {
		assert.equal(parseSavedStageView({ x: 0, y: 0, zoom, pageId: 'page-1' })?.zoom, zoom);
	}
	assert.deepEqual(parseSavedStageView({ x: -5, y: 2, zoom: 0.5, pageId: 'page-2', extra: 1 }), {
		x: -5,
		y: 2,
		zoom: 0.5,
		pageId: 'page-2',
	});
	// A valid page id, so only the number is wrong.
	const pageId = 'page-1';
	for (const value of [
		{ x: 0, y: 0, zoom: 1 },
		{ x: 0, y: 0, zoom: 1, pageId: '' },
		{ x: 0, y: 0, zoom: 1, pageId: '../x' },
		null,
		undefined,
		'view',
		{ x: 0, y: 0, zoom: 0, pageId },
		{ x: 0, y: 0, zoom: -1, pageId },
		{ x: Number.NaN, y: 0, zoom: 1, pageId },
		{ x: 0, y: 0, zoom: Number.POSITIVE_INFINITY, pageId },
		{ x: 0, zoom: 1, pageId },
		{ x: 0, y: 0, zoom: 0.049, pageId },
		{ x: 0, y: 0, zoom: 10.01, pageId },
	]) {
		assert.equal(parseSavedStageView(value), undefined, JSON.stringify(value));
	}
});

const savedTarget = {
	selector: 'h1',
	tagName: 'h1',
	text: 'Hello',
	rect: { x: 10, y: 20, width: 100, height: 40 },
	point: { x: 5, y: 6 },
	box: { width: 100, height: 40 },
	styles: {},
	isPage: false,
};
const savedDraft = {
	frameId: 'a',
	generation: 2,
	hash: `sha256:${'a'.repeat(64)}`,
	target: savedTarget,
	body: 'Bolder',
};
const savedSlot = { pageId: 'page-1', draft: savedDraft };
const savedUi = {
	mode: 'comment',
	commentDraft: savedSlot,
	replyDrafts: { c1: 'Thanks', c2: '' },
};

test('saved comment UI round-trips through JSON', () => {
	assert.deepEqual(parseSavedCommentUi(JSON.parse(JSON.stringify(savedUi))), savedUi);
	assert.deepEqual(parseSavedCommentUi({ openThreadId: 'c1', stageView: {} }), {
		mode: 'interact',
		openThreadId: 'c1',
		replyDrafts: {},
	});
});

test('saved mode: comment and edit come back; missing, bogus and the old commentMode key read as interact', () => {
	assert.equal(parseSavedCommentUi({ mode: 'edit' }).mode, 'edit');
	assert.equal(parseSavedCommentUi({ mode: 'comment' }).mode, 'comment');
	for (const state of [
		{},
		{ mode: 'Edit' },
		{ mode: 'interact' },
		{ mode: true },
		{ commentMode: true },
	]) {
		assert.equal(parseSavedCommentUi(state).mode, 'interact', JSON.stringify(state));
	}
});

test('saved comment UI: a non-object state or wrong types read as the defaults', () => {
	const empty = { mode: 'interact', replyDrafts: {} };
	for (const state of [undefined, null, 'x', 7, []]) {
		assert.deepEqual(parseSavedCommentUi(state), empty, JSON.stringify(state));
	}
	assert.deepEqual(
		parseSavedCommentUi({
			mode: 7,
			commentDraft: 'x',
			openThreadId: 7,
			replyDrafts: 'x',
		}),
		empty,
	);
});

test('saved comment UI: a malformed draft is dropped alone', () => {
	for (const broken of [
		{ frameId: '' },
		{ frameId: 7 },
		{ generation: -1 },
		{ generation: 1.5 },
		{ generation: '2' },
		{ generation: Number.MAX_SAFE_INTEGER + 1 },
		{ body: 7 },
		{ body: 'a'.repeat(2001) },
		{ target: { ...savedTarget, selector: 'h1\nh2' } },
		{ target: { ...savedTarget, isPage: true } },
		{ target: { ...savedTarget, extra: 1 } },
		{ target: { ...savedTarget, point: undefined } },
		{ target: null },
	]) {
		assert.deepEqual(
			parseSavedCommentUi({
				...savedUi,
				commentDraft: { ...savedSlot, draft: { ...savedDraft, ...broken } },
			}),
			{ mode: 'comment', replyDrafts: savedUi.replyDrafts },
			JSON.stringify(broken),
		);
	}
	// At the body cap it is kept; pendingRequestId, error and errorAction are never restored.
	const atCap = { ...savedDraft, body: 'a'.repeat(2000) };
	assert.deepEqual(
		parseSavedCommentUi({
			commentDraft: {
				pageId: 'page-1',
				draft: {
					...atCap,
					pendingRequestId: 'r1',
					error: 'Another Vibeboard write is in progress. Retry in a moment.',
					errorAction: 'reload',
				},
			},
		}).commentDraft,
		{ pageId: 'page-1', draft: atCap },
	);
});

test('saved comment UI: a draft without a hash, or with a non-hash, restores with an empty hash', () => {
	const { hash: _hash, ...withoutHash } = savedDraft;
	for (const draft of [
		withoutHash,
		{ ...savedDraft, hash: 'sha256:abc' },
		{ ...savedDraft, hash: 7 },
	]) {
		assert.deepEqual(
			parseSavedCommentUi({ commentDraft: { pageId: 'page-1', draft } }).commentDraft,
			{ pageId: 'page-1', draft: { ...savedDraft, hash: '' } },
			JSON.stringify(draft),
		);
	}
});

test('saved comment UI: a draft without a good page id is dropped alone', () => {
	for (const commentDraft of [
		savedDraft,
		{ draft: savedDraft },
		{ pageId: '', draft: savedDraft },
		{ pageId: '../x', draft: savedDraft },
	]) {
		assert.deepEqual(
			parseSavedCommentUi({ ...savedUi, commentDraft, openThreadId: 'c1' }),
			{ mode: 'comment', openThreadId: 'c1', replyDrafts: savedUi.replyDrafts },
			JSON.stringify(commentDraft),
		);
	}
});

test('saved comment UI: a bad thread id is dropped, and a draft and a thread are both kept', () => {
	for (const openThreadId of ['', 'c 1', 'a'.repeat(65), 7]) {
		assert.equal(parseSavedCommentUi({ openThreadId }).openThreadId, undefined);
	}
	const both = parseSavedCommentUi({ commentDraft: savedSlot, openThreadId: 'c1' });
	assert.deepEqual(both.commentDraft, savedSlot);
	assert.equal(both.openThreadId, 'c1');
});

test('saved reply drafts drop bad entries one by one and keep at most MAX_COMMENTS', () => {
	assert.deepEqual(
		parseSavedCommentUi({
			replyDrafts: { c1: 'ok', 'bad id': 'x', c2: 7, c3: 'a'.repeat(2001), c4: '' },
		}).replyDrafts,
		{ c1: 'ok', c4: '' },
	);
	const many = Object.fromEntries(
		Array.from({ length: MAX_COMMENTS + 1 }, (_, index) => [`c${String(index)}`, 'x']),
	);
	const kept = parseSavedCommentUi({ replyDrafts: many }).replyDrafts;
	assert.equal(Object.keys(kept).length, MAX_COMMENTS);
	assert.equal(kept[`c${String(MAX_COMMENTS)}`], undefined);
	for (const replyDrafts of [
		new Map([['c1', 'x']]),
		['x'],
		Object.create({ c1: 'x' }) as unknown,
	]) {
		assert.deepEqual(parseSavedCommentUi({ replyDrafts }).replyDrafts, {});
	}
});

test('saved frame heights: only the page asked for, bad pairs dropped alone, prototype ids kept', () => {
	const at = (height: unknown, hash: unknown = 'sha256:x', width: unknown = 400): unknown => ({
		height,
		hash,
		width,
	});
	const page = JSON.parse(
		JSON.stringify({ hero: at(640), constructor: at(900), top: at(MAX_FRAME_HEIGHT) }).replace(
			'{',
			`{"__proto__":${JSON.stringify(at(1200))},"":${JSON.stringify(at(300))},"nan":${JSON.stringify(at(null))},"zero":${JSON.stringify(at(0))},"huge":${JSON.stringify(at(MAX_FRAME_HEIGHT + 1))},"text":${JSON.stringify(at('640'))},"nohash":${JSON.stringify(at(640, ''))},"numhash":${JSON.stringify(at(640, 7))},"narrow":${JSON.stringify(at(640, 'sha256:x', 119))},"nowidth":${JSON.stringify(at(640, 'sha256:x', null))},"bare":640,`,
		),
	) as unknown;
	const state = { frameHeights: { 'page-1': page, 'page-2': { other: at(500) } } };
	assert.deepEqual(
		[...parseSavedFrameHeights(state, 'page-1')],
		[
			['__proto__', { height: 1200, hash: 'sha256:x', width: 400 }],
			['hero', { height: 640, hash: 'sha256:x', width: 400 }],
			['constructor', { height: 900, hash: 'sha256:x', width: 400 }],
			['top', { height: MAX_FRAME_HEIGHT, hash: 'sha256:x', width: 400 }],
		],
	);
	assert.deepEqual(
		[...parseSavedFrameHeights(state, 'page-2')],
		[['other', { height: 500, hash: 'sha256:x', width: 400 }]],
	);
	for (const [value, pageId] of [
		[state, 'page-3'],
		[state, ''],
		[state, 'constructor'],
		[{ frameHeights: { 'page-1': 'tall' } }, 'page-1'],
		[{ frameHeights: { 'page-1': [at(640)] } }, 'page-1'],
		[{ frameHeights: null }, 'page-1'],
		[{}, 'page-1'],
		[undefined, 'page-1'],
	] as const) {
		assert.equal(parseSavedFrameHeights(value, pageId).size, 0, JSON.stringify([value, pageId]));
	}
});

const HASH_A = `sha256:${'a'.repeat(64)}`;
const HASH_B = `sha256:${'b'.repeat(64)}`;

test('saved agent work round-trips through JSON; only the page asked for', () => {
	const state = JSON.parse(
		JSON.stringify({
			agentWork: {
				'page-1': {
					known: { hero: HASH_A, __proto__x: HASH_B },
					unseen: { hero: { kind: 'added', sequence: 2 } },
					sequence: 2,
					dismissed: 1,
				},
			},
		}),
	);
	const work = parseSavedAgentWork(state, 'page-1');
	assert.deepEqual(
		work && {
			known: [...work.known],
			unseen: [...work.unseen],
			sequence: work.sequence,
			dismissed: work.dismissed,
		},
		{
			known: [
				['hero', HASH_A],
				['__proto__x', HASH_B],
			],
			unseen: [['hero', { kind: 'added', sequence: 2 }]],
			sequence: 2,
			dismissed: 1,
		},
	);
	assert.equal(parseSavedAgentWork(state, 'page-2'), undefined);
	assert.equal(parseSavedAgentWork(state, '__proto__'), undefined);
});

test('saved agent work: bad frame entries drop alone; prototype ids stay plain keys', () => {
	const known = Object.fromEntries([
		['__proto__', HASH_A],
		['constructor', HASH_B],
		['', HASH_A],
		['bad-hash', 'sha256:nope'],
		['number', 5],
	]);
	const unseen = Object.fromEntries([
		['__proto__', { kind: 'updated', sequence: 1 }],
		['bad-kind', { kind: 'moved', sequence: 1 }],
		['too-new', { kind: 'added', sequence: 9 }],
		['negative', { kind: 'added', sequence: -1 }],
		['fraction', { kind: 'added', sequence: 1.5 }],
	]);
	const work = parseSavedAgentWork(
		{ agentWork: { 'page-1': { known, unseen, sequence: 3, dismissed: 0 } } },
		'page-1',
	);
	assert.deepEqual([...(work?.known.keys() ?? [])], ['__proto__', 'constructor']);
	assert.deepEqual([...(work?.unseen.keys() ?? [])], ['__proto__']);
});

test('saved agent work: no valid known or counts reads as no work (a baseline)', () => {
	const page = (entry: Record<string, unknown>) =>
		parseSavedAgentWork({ agentWork: { 'page-1': entry } }, 'page-1');
	const good = { known: {}, unseen: {}, sequence: 0, dismissed: 0 };
	assert.notEqual(page(good), undefined);
	assert.equal(page({ ...good, known: [] }), undefined);
	assert.equal(page({ ...good, known: 'x' }), undefined);
	assert.equal(page({ ...good, sequence: -1 }), undefined);
	assert.equal(page({ ...good, dismissed: 'x' }), undefined);
	assert.equal(page({ ...good, dismissed: 1 }), undefined);
	assert.equal(page({ ...good, unseen: 'x' })?.unseen.size, 0);
	assert.equal(parseSavedAgentWork(undefined, 'page-1'), undefined);
});

test(`saved agent work keeps at most ${MAX_SAVED_AGENT_ENTRIES} entries per map`, () => {
	const known = Object.fromEntries(
		Array.from({ length: MAX_SAVED_AGENT_ENTRIES + 5 }, (_, index) => [`f${index}`, HASH_A]),
	);
	const work = parseSavedAgentWork(
		{ agentWork: { 'page-1': { known, unseen: {}, sequence: 0, dismissed: 0 } } },
		'page-1',
	);
	assert.equal(work?.known.size, MAX_SAVED_AGENT_ENTRIES);
});

test('saved seen pages: page ids and parseable times only; nothing valid reads as undefined', () => {
	// JSON.parse makes `__proto__` an own key, as a structured clone of saved state would.
	const seen = parseSavedSeenPages(
		JSON.parse(
			'{"seenPages":{"page-1":"2026-12-06T10:00:00.000Z","page-2":"not a date","__proto__":"2026-12-06T10:00:00.000Z","other":"2026-12-06T10:00:00.000Z","page-3":5}}',
		),
	);
	assert.deepEqual([...(seen ?? [])], [['page-1', '2026-12-06T10:00:00.000Z']]);
	assert.equal(parseSavedSeenPages({ seenPages: { 'page-2': 'x' } }), undefined);
	assert.equal(parseSavedSeenPages({ seenPages: [] }), undefined);
	assert.equal(parseSavedSeenPages(null), undefined);
});

test('saved panel widths: each field an integer within its limits, else its default', () => {
	assert.deepEqual(parseSavedPanelWidths({ panelWidths: { comments: 500, inspector: 240 } }), {
		comments: 500,
		inspector: 240,
	});
	assert.deepEqual(parseSavedPanelWidths({ panelWidths: { comments: 641, inspector: 239 } }), {
		comments: 320,
		inspector: 296,
	});
	assert.deepEqual(parseSavedPanelWidths({ panelWidths: { comments: 400.5, inspector: '300' } }), {
		comments: 320,
		inspector: 296,
	});
	assert.deepEqual(parseSavedPanelWidths({ panelWidths: { comments: 400 } }), {
		comments: 400,
		inspector: 296,
	});
	for (const state of [undefined, null, 'x', {}, { panelWidths: null }, { panelWidths: [500] }]) {
		assert.deepEqual(parseSavedPanelWidths(state), { comments: 320, inspector: 296 });
	}
});

test('parseSavedRecentColors: a canonical list, else []', () => {
	const list = ['#ff0000', '#11223380'];
	assert.deepEqual(parseSavedRecentColors({ recentColors: list }), list);
	assert.deepEqual(
		parseSavedRecentColors({ recentColors: Array.from({ length: 9 }, () => '#000000') }),
		[],
	);
	assert.deepEqual(parseSavedRecentColors({ recentColors: ['#ABC'] }), []);
	assert.deepEqual(parseSavedRecentColors({ recentColors: ['#ff0000', 5] }), []);
	assert.deepEqual(parseSavedRecentColors({ recentColors: '#ff0000' }), []);
	assert.deepEqual(parseSavedRecentColors({}), []);
	assert.deepEqual(parseSavedRecentColors(undefined), []);
});
