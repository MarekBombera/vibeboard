import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import type { CommentView } from '../disk/commentViews';
import { parseHostMessage } from '../webview/hostMessageGuard';
import type { HostMessage } from '../webview/hostMessages';
import type { CanvasSnapshot } from './canvasSnapshot';
import { toPostedComment } from './chromeMessages';
import type { HistoryFlags } from './editHistory';
import { createPanelOutbox } from './panelOutbox';

const setup = () => {
	const posted: HostMessage[] = [];
	const nonce = { value: 'nonce-1' };
	const assetsBase: { value: string | null } = { value: 'webview:/w/.vibeboard/assets/' };
	// A stand-in for the history store: flags per `pageId/frameId`, and every page and frame list
	// it was asked to check.
	const flags = new Map<string, HistoryFlags>();
	const checked: string[][] = [];
	const outbox = createPanelOutbox({
		post: (message) => posted.push(message),
		readCspNonce: () => nonce.value,
		readAssetsBase: () => assetsBase.value,
		readHistoryFlags: ({ pageId, frameId }) =>
			flags.get(`${pageId}/${frameId}`) ?? { canUndo: false, canRedo: false },
		keepUnchangedHistories: ({ pageId, frames }) => {
			checked.push(frames.map((frame) => `${pageId}/${frame.id}@${frame.hash}`));
		},
	});
	const types = (): string[] => posted.map(({ type }) => type);
	return { outbox, posted, nonce, assetsBase, types, flags, checked };
};

const frame = (id: string, hash: string): CanvasSnapshot['frames'][number] => ({
	id,
	label: id,
	x: 0,
	y: 0,
	width: 400,
	generation: 1,
	hash,
	html: '<p>x</p>',
});

const snapshot = (overrides: Partial<CanvasSnapshot> = {}): CanvasSnapshot => ({
	pageId: 'page-1',
	activeArtboardId: 'hero',
	generation: 3,
	frames: [],
	handoffStale: false,
	pages: [],
	...overrides,
});

const pages = [
	{ id: 'page-1', title: 'Page 1', updatedAt: '2026-11-21T10:00:00.000Z' },
	{ id: 'page-2', title: 'Checkout', updatedAt: null },
];

test('posts nothing before artboard:ready, then flushes view and status', () => {
	const { outbox, types } = setup();
	outbox.postUiStatus({ mcpAvailable: true });
	outbox.postSnapshot(snapshot({ errorMessage: 'broken' }));
	assert.deepEqual(types(), []);
	outbox.markReady();
	assert.deepEqual(types(), ['canvas:updated', 'artboard:error', 'ui:status']);
});

test('a second artboard:ready (webview reload) re-sends the last view, error and status', () => {
	const { outbox, posted } = setup();
	outbox.postUiStatus({ mcpAvailable: true });
	outbox.postSnapshot(snapshot({ generation: 1 }));
	outbox.postSnapshot(
		snapshot({
			pageId: 'page-2',
			generation: 2,
			errorMessage: 'broken',
			handoffStale: true,
			pages,
		}),
	);
	outbox.markReady();
	const first = posted.splice(0);
	outbox.markReady();
	assert.deepEqual(posted, first);
	assert.deepEqual(posted, [
		{
			type: 'canvas:updated',
			pageId: 'page-2',
			activeArtboardId: 'hero',
			generation: 2,
			frames: [],
			pages,
			cspNonce: 'nonce-1',
			assetsBase: 'webview:/w/.vibeboard/assets/',
		},
		{ type: 'artboard:error', message: 'broken' },
		{ type: 'ui:status', mcpAvailable: true, handoffStale: true, agentStatus: null },
	]);
});

test('canvas:updated without an error is not followed by artboard:error', () => {
	const { outbox, types } = setup();
	outbox.markReady();
	outbox.postSnapshot(snapshot());
	assert.deepEqual(types(), ['canvas:updated']);
});

test('canvas:updated carries reload only when the snapshot was posted with it', () => {
	const { outbox, posted } = setup();
	outbox.markReady();
	outbox.postSnapshot(snapshot());
	outbox.postSnapshot(snapshot(), { reload: true });
	outbox.postSnapshot(snapshot(), {});
	const reloads = posted
		.filter((message) => message.type === 'canvas:updated')
		.map((message) => ('reload' in message ? message.reload : 'absent'));
	assert.deepEqual(reloads, ['absent', true, 'absent']);
});

test('reads the CSP nonce at flush time, not when the view was queued', () => {
	const { outbox, posted, nonce } = setup();
	outbox.postSnapshot(snapshot());
	nonce.value = 'nonce-2';
	outbox.markReady();
	assert.equal(posted[0]?.type === 'canvas:updated' && posted[0].cspNonce, 'nonce-2');
});

test('every canvas:updated carries the assets base, a string or null', () => {
	const { outbox, posted, assetsBase } = setup();
	outbox.markReady();
	outbox.postSnapshot(snapshot());
	assetsBase.value = null;
	outbox.postSnapshot(snapshot());
	assert.deepEqual(
		posted.map((message) => message.type === 'canvas:updated' && message.assetsBase),
		['webview:/w/.vibeboard/assets/', null],
	);
});

test('withholds ui:status until mcpAvailable is known, then sends the latest stale flag', () => {
	const { outbox, posted, types } = setup();
	outbox.markReady();
	outbox.postSnapshot(snapshot({ handoffStale: true }));
	outbox.postUiStatus({ handoffStale: true });
	assert.deepEqual(types(), ['canvas:updated']);
	outbox.postUiStatus({ mcpAvailable: false });
	assert.deepEqual(posted.at(-1), {
		type: 'ui:status',
		mcpAvailable: false,
		handoffStale: true,
		agentStatus: null,
	});
	posted.length = 0;
	outbox.postSnapshot(snapshot());
	assert.deepEqual(types(), ['ui:status', 'canvas:updated']);
});

test('reset (dispose) drops the view and stale flag and waits for ready, keeping mcpAvailable', () => {
	const { outbox, posted } = setup();
	outbox.postUiStatus({ mcpAvailable: true });
	outbox.postSnapshot(snapshot({ handoffStale: true }));
	outbox.markReady();
	outbox.reset();
	posted.length = 0;
	outbox.postUiStatus({});
	assert.deepEqual(posted, []);
	outbox.markReady();
	assert.deepEqual(posted, [
		{ type: 'ui:status', mcpAvailable: true, handoffStale: false, agentStatus: null },
	]);
});

test('comments queued before ready flush after the view and status, and every ready re-sends them', () => {
	const { outbox, posted, types } = setup();
	outbox.postComments({ pageId: 'page-2', comments: [], error: 'broken' });
	outbox.postSnapshot(snapshot());
	outbox.postUiStatus({ mcpAvailable: true });
	outbox.markReady();
	assert.deepEqual(types(), ['canvas:updated', 'ui:status', 'comments:updated']);
	const comments = { type: 'comments:updated', pageId: 'page-2', comments: [], error: 'broken' };
	assert.deepEqual(posted.at(-1), comments);
	posted.length = 0;
	outbox.markReady();
	assert.deepEqual(types(), ['canvas:updated', 'ui:status', 'comments:updated']);
	assert.deepEqual(posted.at(-1), comments);
});

test('an answer before ready is dropped and never replayed; after ready it posts once', () => {
	const { outbox, posted, types } = setup();
	outbox.postAnswer({ type: 'comment:added', requestId: 'r1' });
	outbox.postAnswer({ type: 'page:saved', requestId: 'p1' });
	outbox.markReady();
	assert.deepEqual(types(), []);
	outbox.postAnswer({
		type: 'ui:error',
		requestId: 'r2',
		message: 'Another Vibeboard write is in progress. Retry in a moment.',
	});
	outbox.postAnswer({ type: 'page:saved', requestId: 'p2' });
	outbox.markReady();
	assert.deepEqual(posted, [
		{
			type: 'ui:error',
			requestId: 'r2',
			message: 'Another Vibeboard write is in progress. Retry in a moment.',
		},
		{ type: 'page:saved', requestId: 'p2' },
	]);
});

test('reset drops the cached comments', () => {
	const { outbox, types } = setup();
	outbox.postComments({ pageId: 'page-1', comments: [] });
	outbox.reset();
	outbox.markReady();
	assert.deepEqual(types(), []);
});

test('every new snapshot is checked against the history; a replay is not', () => {
	const { outbox, checked } = setup();
	outbox.postSnapshot(snapshot({ frames: [frame('hero', 'sha256:a')] }));
	outbox.markReady();
	outbox.markReady();
	outbox.postSnapshot(
		snapshot({ pageId: 'page-2', frames: [frame('hero', 'sha256:b'), frame('card', '')] }),
	);
	assert.deepEqual(checked, [['page-1/hero@sha256:a'], ['page-2/hero@sha256:b', 'page-2/card@']]);
});

test('canvas:updated reads the history flags when sent, so a replay sees later changes', () => {
	const { outbox, posted, flags } = setup();
	const sentFlags = (): unknown =>
		posted
			.filter((message) => message.type === 'canvas:updated')
			.map((message) =>
				message.frames.map(({ id, canUndo, canRedo }) => ({ id, canUndo, canRedo })),
			);
	outbox.postSnapshot(snapshot({ frames: [frame('hero', 'sha256:a'), frame('card', 'sha256:c')] }));
	flags.set('page-1/hero', { canUndo: true, canRedo: false });
	outbox.markReady();
	flags.set('page-1/hero', { canUndo: false, canRedo: true });
	outbox.markReady();
	assert.deepEqual(sentFlags(), [
		[
			{ id: 'hero', canUndo: true, canRedo: false },
			{ id: 'card', canUndo: false, canRedo: false },
		],
		[
			{ id: 'hero', canUndo: false, canRedo: true },
			{ id: 'card', canUndo: false, canRedo: false },
		],
	]);
});

test('canvas:updated reads the flags of the posted page only', () => {
	const { outbox, posted, flags } = setup();
	flags.set('page-1/hero', { canUndo: true, canRedo: true });
	outbox.markReady();
	outbox.postSnapshot(snapshot({ pageId: 'page-2', frames: [frame('hero', 'sha256:a')] }));
	const [sent] = posted;
	assert.ok(sent?.type === 'canvas:updated');
	assert.deepEqual(sent.frames[0] && [sent.frames[0].canUndo, sent.frames[0].canRedo], [
		false,
		false,
	]);
});

const elementComment: CommentView = {
	id: 'c1',
	frameId: 'hero',
	artboard: 'Landing',
	version: 3,
	selector: 'h1',
	tagName: 'h1',
	text: 'Hello',
	rect: { x: 0, y: 0, width: 10, height: 10 },
	pin: { x: 0.5, y: 0.25 },
	styles: { color: 'rgb(0, 0, 0)' },
	body: 'Bolder',
	isPage: false,
	targetFingerprint: `sha256:${'a'.repeat(64)}`,
	status: 'open',
	createdAt: '2026-10-26T10:00:00.000Z',
	replies: [],
	stale: true,
	targetMissing: false,
	hint: 'Agent copy',
};

const pageComment: CommentView = {
	...elementComment,
	id: 'c2',
	selector: 'body',
	tagName: 'body',
	text: '',
	rect: null,
	isPage: true,
	targetFingerprint: undefined,
	status: 'sent',
	replies: [
		{ id: 'r1', author: 'user', body: 'More', createdAt: '2026-10-26T11:00:00.000Z' },
		{ id: 'r2', author: 'agent', body: 'Done', createdAt: '2026-10-26T12:00:00.000Z' },
	],
	stale: null,
	targetMissing: null,
};

test('every message the outbox posts passes the chrome guard unchanged', () => {
	const { outbox, posted, flags } = setup();
	flags.set('page-1/hero', { canUndo: true, canRedo: false });
	outbox.postUiStatus({ mcpAvailable: true });
	outbox.postSnapshot(
		snapshot({
			frames: [
				frame('hero', 'sha256:a'),
				{ ...frame('card', ''), group: 'Desktop', errorMessage: 'Could not read card.' },
			],
			pages,
			errorMessage: 'Could not load artboard.',
		}),
	);
	outbox.postComments({
		pageId: 'page-1',
		comments: [elementComment, pageComment].map(toPostedComment),
	});
	outbox.markReady();
	// A webview reload replays the view, status and comments.
	outbox.markReady();
	outbox.postUiStatus({ handoffStale: true });
	outbox.postComments({ pageId: 'page-1', comments: [] });
	outbox.postComments({ pageId: '', comments: [], error: 'Could not read comments.json.' });
	for (const answer of [
		{ type: 'comment:added', requestId: 'r1' },
		{ type: 'comment:saved', requestId: 'r2' },
		{ type: 'page:saved', requestId: 'r3' },
		{ type: 'ui:copied', requestId: 'r4', count: 2 },
		{ type: 'ui:error', message: 'Could not save.', requestId: 'r5' },
		{ type: 'ui:error', message: 'Could not save.' },
		{
			type: 'artboard:edited',
			requestId: 'r6',
			frameId: 'hero',
			hash: 'sha256:b',
			generation: 4,
			html: '<p>y</p>',
			canUndo: true,
			canRedo: false,
		},
	] as const) {
		outbox.postAnswer(answer);
	}
	assert.equal(posted.length, 18);
	for (const message of posted) {
		assert.deepEqual(parseHostMessage(message), message, message.type);
	}
});

test('agentStatus: held before ready, replayed on ready, null stored over a value, kept by reset', () => {
	const { outbox, posted } = setup();
	const status = { editor: 'Cursor', connected: ['Claude Code'] };
	outbox.postUiStatus({ mcpAvailable: true, agentStatus: status });
	assert.deepEqual(posted, []);
	outbox.markReady();
	assert.deepEqual(posted.at(-1), {
		type: 'ui:status',
		mcpAvailable: true,
		handoffStale: false,
		agentStatus: status,
	});
	outbox.postUiStatus({ agentStatus: null });
	assert.deepEqual(posted.at(-1), {
		type: 'ui:status',
		mcpAvailable: true,
		handoffStale: false,
		agentStatus: null,
	});
	outbox.postUiStatus({ agentStatus: status });
	outbox.reset();
	posted.length = 0;
	outbox.markReady();
	assert.deepEqual(posted, [
		{ type: 'ui:status', mcpAvailable: true, handoffStale: false, agentStatus: status },
	]);
});

const reveal = (frameId: string) =>
	({ type: 'panel:reveal-frame', pageId: 'page-1', frameId }) as const;

const comments = { pageId: 'page-1', comments: [] };

test('a reveal is held before ready, sent last after view, status and comments, latest wins', () => {
	const { outbox, posted, types } = setup();
	outbox.postRevealFrame(reveal('a'));
	outbox.postRevealFrame(reveal('b'));
	outbox.postUiStatus({ mcpAvailable: true });
	outbox.postSnapshot(snapshot());
	outbox.postComments(comments);
	assert.deepEqual(types(), []);
	outbox.markReady();
	assert.deepEqual(types(), [
		'canvas:updated',
		'ui:status',
		'comments:updated',
		'panel:reveal-frame',
	]);
	assert.deepEqual(posted.at(-1), reveal('b'));
	// Sent once: a second ready (webview reload) never replays it.
	posted.length = 0;
	outbox.markReady();
	assert.deepEqual(types(), ['canvas:updated', 'ui:status', 'comments:updated']);
});

test('ready, hidden, a reveal, then ready again: the reveal is sent once, after the view', () => {
	const { outbox, types } = setup();
	outbox.postSnapshot(snapshot());
	outbox.markReady();
	outbox.markHidden();
	outbox.postSnapshot(snapshot({ pageId: 'page-2' }));
	outbox.postRevealFrame(reveal('a'));
	assert.deepEqual(types(), ['canvas:updated']);
	outbox.markReady();
	assert.deepEqual(types(), ['canvas:updated', 'canvas:updated', 'panel:reveal-frame']);
	outbox.markReady();
	assert.deepEqual(types(), [
		'canvas:updated',
		'canvas:updated',
		'panel:reveal-frame',
		'canvas:updated',
	]);
});

test('a ready chrome gets a reveal at once; reset drops a held one', () => {
	const { outbox, types } = setup();
	outbox.markReady();
	outbox.postRevealFrame(reveal('a'));
	assert.deepEqual(types(), ['panel:reveal-frame']);
	outbox.reset();
	outbox.postRevealFrame(reveal('b'));
	outbox.reset();
	outbox.markReady();
	assert.deepEqual(types(), ['panel:reveal-frame']);
});
