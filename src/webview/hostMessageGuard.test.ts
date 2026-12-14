import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { MAX_FRAME_WIDTH, MIN_FRAME_WIDTH } from '../disk/layout';
import { parseHostMessage, routeMessage } from './hostMessageGuard';

const validFrame = {
	id: 'a',
	label: 'A',
	x: 0,
	y: 10,
	width: 400,
	generation: 2,
	hash: 'sha256:aa',
	html: '<p>a</p>',
	canUndo: true,
	canRedo: false,
};
const validUpdate = {
	type: 'canvas:updated',
	pageId: 'page-1',
	activeArtboardId: 'a',
	generation: 3,
	cspNonce: 'n',
	frames: [validFrame],
	pages: [{ id: 'page-1', title: 'Page 1', updatedAt: '2026-11-21T10:00:00.000Z' }],
};

test('a valid canvas:updated parses with its frames', () => {
	assert.deepEqual(parseHostMessage(validUpdate), validUpdate);
	const withOptional = { ...validFrame, group: 'Desktop', errorMessage: 'broken' };
	assert.deepEqual(parseHostMessage({ ...validUpdate, frames: [withOptional] }), {
		...validUpdate,
		frames: [withOptional],
	});
});

test('canvas:updated takes reload: true only', () => {
	assert.deepEqual(parseHostMessage({ ...validUpdate, reload: true }), {
		...validUpdate,
		reload: true,
	});
	assert.equal(parseHostMessage({ ...validUpdate, reload: false }), undefined);
});

test("ui:error takes action: 'reload' only", () => {
	const answer = { type: 'ui:error', message: 'x', requestId: 'r1', action: 'reload' };
	assert.deepEqual(parseHostMessage(answer), answer);
	assert.equal(parseHostMessage({ ...answer, action: 'retry' }), undefined);
});

test('canvas:updated with any top-level field wrong is rejected', () => {
	for (const broken of [
		{ pageId: undefined },
		{ pageId: '../x' },
		{ pageId: 'page-0' },
		{ activeArtboardId: 1 },
		{ cspNonce: undefined },
		{ generation: Number.NaN },
		{ generation: '3' },
		{ frames: 'a' },
		{ frames: { 0: validFrame } },
		{ pages: undefined },
		{ pages: { 0: validUpdate.pages[0] } },
	]) {
		assert.equal(
			parseHostMessage({ ...validUpdate, ...broken }),
			undefined,
			JSON.stringify(broken),
		);
	}
});

test("canvas:updated accepts pageId '' (no page resolved)", () => {
	assert.deepEqual(parseHostMessage({ ...validUpdate, pageId: '', frames: [] }), {
		...validUpdate,
		pageId: '',
		frames: [],
	});
});

test('one bad frame entry rejects the whole canvas:updated', () => {
	const { label: _label, ...withoutLabel } = validFrame;
	for (const frame of [
		null,
		'a',
		withoutLabel,
		{ ...validFrame, id: 7 },
		{ ...validFrame, html: 1 },
		{ ...validFrame, x: Number.POSITIVE_INFINITY },
		{ ...validFrame, y: '0' },
		{ ...validFrame, width: Number.NaN },
		{ ...validFrame, width: MIN_FRAME_WIDTH - 1 },
		{ ...validFrame, width: MAX_FRAME_WIDTH + 1 },
		{ ...validFrame, generation: undefined },
		{ ...validFrame, generation: -1 },
		{ ...validFrame, generation: 1.5 },
		{ ...validFrame, group: 1 },
		{ ...validFrame, errorMessage: false },
		{ ...validFrame, hash: 5 },
		{ ...validFrame, canUndo: undefined },
		{ ...validFrame, canRedo: 'false' },
		{ ...validFrame, extra: 1 },
	]) {
		assert.equal(
			parseHostMessage({ ...validUpdate, frames: [validFrame, frame] }),
			undefined,
			JSON.stringify(frame),
		);
	}
});

test('frame x / y are uncapped (MCP and canvas.json are); width at its bounds parses', () => {
	const frames = [
		{ ...validFrame, x: 150_000, y: -150_000 },
		{ ...validFrame, id: 'b', width: MIN_FRAME_WIDTH },
		{ ...validFrame, id: 'c', width: MAX_FRAME_WIDTH },
	];
	assert.deepEqual(parseHostMessage({ ...validUpdate, frames }), { ...validUpdate, frames });
});

test('one bad page entry rejects the whole canvas:updated', () => {
	const first = { id: 'page-1', title: '', updatedAt: null };
	assert.deepEqual(parseHostMessage({ ...validUpdate, pages: [first] }), {
		...validUpdate,
		pages: [first],
	});
	for (const page of [
		null,
		'page-1',
		{ ...first, id: '../x' },
		{ ...first, id: 'page-0' },
		{ ...first, title: 7 },
		{ ...first, updatedAt: 1_700_000_000_000 },
		{ ...first, updatedAt: undefined },
		{ ...first, extra: 1 },
	]) {
		assert.equal(
			parseHostMessage({ ...validUpdate, pages: [first, page] }),
			undefined,
			JSON.stringify(page),
		);
	}
});

test('non-objects and unknown types are ignored', () => {
	for (const value of [null, undefined, 'canvas:updated', 3, { type: 'nope' }, {}]) {
		assert.equal(parseHostMessage(value), undefined);
	}
});

test('artboard:error needs a string message', () => {
	assert.deepEqual(parseHostMessage({ type: 'artboard:error', message: 'Bad canvas.json' }), {
		type: 'artboard:error',
		message: 'Bad canvas.json',
	});
	assert.equal(parseHostMessage({ type: 'artboard:error', message: 4 }), undefined);
	assert.equal(parseHostMessage({ type: 'artboard:error' }), undefined);
});

test('ui:status needs a boolean mcpAvailable and a boolean handoffStale', () => {
	assert.equal(
		parseHostMessage({ type: 'ui:status', mcpAvailable: 'no', handoffStale: false }),
		undefined,
	);
	assert.equal(parseHostMessage({ type: 'ui:status', mcpAvailable: false }), undefined);
	assert.equal(
		parseHostMessage({ type: 'ui:status', mcpAvailable: true, handoffStale: 'yes' }),
		undefined,
	);
	assert.deepEqual(
		parseHostMessage({
			type: 'ui:status',
			mcpAvailable: true,
			handoffStale: true,
			agentStatus: null,
		}),
		{ type: 'ui:status', mcpAvailable: true, handoffStale: true, agentStatus: null },
	);
});

test('routeMessage: the registered window decides, never the payload or a null source', () => {
	const frameWindow = {};
	const iframes = new Map([
		['a', { contentWindow: frameWindow }],
		['detached', { contentWindow: null }],
	]);
	assert.deepEqual(routeMessage({ source: frameWindow, origin: 'null', iframes }), {
		kind: 'frame',
		frameId: 'a',
	});
	// An unregistered (or removed) sandboxed frame never reaches the host parser.
	assert.deepEqual(routeMessage({ source: {}, origin: 'null', iframes }), { kind: 'drop' });
	// A null source must not match the detached iframe's null contentWindow.
	assert.deepEqual(routeMessage({ source: null, origin: 'null', iframes }), { kind: 'drop' });
	assert.deepEqual(routeMessage({ source: null, origin: 'vscode-webview://x', iframes }), {
		kind: 'host',
	});
});

const validComment = {
	id: 'c1',
	frameId: 'a',
	selector: 'h1',
	tagName: 'h1',
	text: 'Hello',
	rect: { x: 0, y: 0, width: 10, height: 10 },
	pin: { x: 0.5, y: 0.25 },
	body: 'Bolder',
	isPage: false,
	status: 'open',
	createdAt: '2026-10-26T10:00:00.000Z',
	replies: [{ id: 'r1', author: 'agent', body: 'Done', createdAt: '2026-10-26T11:00:00.000Z' }],
	stale: true,
	targetMissing: false,
};

const pageComment = {
	...validComment,
	id: 'c4',
	isPage: true,
	selector: 'body',
	tagName: 'body',
	rect: null,
	replies: [],
	stale: null,
	targetMissing: null,
};

test('comments:updated parses fully checked comments', () => {
	const comments = [
		validComment,
		{ ...validComment, id: 'c2', status: 'sent' },
		{ ...validComment, id: 'c3', status: 'resolved' },
		pageComment,
	];
	assert.deepEqual(parseHostMessage({ type: 'comments:updated', pageId: 'page-1', comments }), {
		type: 'comments:updated',
		pageId: 'page-1',
		comments,
	});
	assert.deepEqual(
		parseHostMessage({ type: 'comments:updated', pageId: 'page-1', comments, error: 'x' }),
		{ type: 'comments:updated', pageId: 'page-1', comments, error: 'x' },
	);
});

test('one bad comment rejects the whole comments:updated', () => {
	const { stale: _stale, ...withoutStale } = validComment;
	const [reply] = validComment.replies;
	for (const comment of [
		null,
		withoutStale,
		{ ...validComment, stale: 'no' },
		{ ...validComment, targetMissing: undefined },
		{ ...validComment, status: 'done' },
		{ ...validComment, id: 'a b' },
		{ ...validComment, selector: 'h1\nh2' },
		{ ...validComment, tagName: 'H1' },
		{ ...validComment, body: '' },
		{ ...validComment, createdAt: 'yesterday' },
		{ ...validComment, rect: { ...validComment.rect, width: -1 } },
		{ ...validComment, rect: { ...validComment.rect, extra: 1 } },
		{ ...validComment, pin: { x: 0, y: 0, extra: 1 } },
		{ ...validComment, replies: [{ ...reply, author: 'bot' }] },
		{ ...validComment, replies: [{ ...reply, extra: 1 }] },
		{ ...validComment, styles: {} },
		{ ...validComment, extra: 1 },
	]) {
		assert.equal(
			parseHostMessage({ type: 'comments:updated', pageId: 'page-1', comments: [comment] }),
			undefined,
			JSON.stringify(comment),
		);
	}
});

test('comments:updated with a bad pageId, a non-array list or a non-string error is rejected', () => {
	const list = { type: 'comments:updated', pageId: 'page-1', comments: [] };
	for (const broken of [
		{ pageId: undefined },
		{ pageId: '../x' },
		{ comments: {} },
		{ error: 7 },
	]) {
		assert.equal(parseHostMessage({ ...list, ...broken }), undefined, JSON.stringify(broken));
	}
	// An empty error is kept; Banners hides it. '' is "no page".
	assert.deepEqual(parseHostMessage({ ...list, pageId: '', error: '' }), {
		type: 'comments:updated',
		pageId: '',
		comments: [],
		error: '',
	});
});

test('ui:copied needs a string requestId and a non-negative integer count', () => {
	assert.deepEqual(parseHostMessage({ type: 'ui:copied', requestId: 'r1', count: 0 }), {
		type: 'ui:copied',
		requestId: 'r1',
		count: 0,
	});
	for (const broken of [
		{ count: 1 },
		{ requestId: 7, count: 1 },
		{ requestId: 'r1', count: -1 },
		{ requestId: 'r1', count: 1.5 },
		{ requestId: 'r1', count: '2' },
	]) {
		assert.equal(parseHostMessage({ type: 'ui:copied', ...broken }), undefined);
	}
});

test('comment:saved needs a string requestId', () => {
	assert.deepEqual(parseHostMessage({ type: 'comment:saved', requestId: 'r1' }), {
		type: 'comment:saved',
		requestId: 'r1',
	});
	assert.equal(parseHostMessage({ type: 'comment:saved' }), undefined);
	assert.equal(parseHostMessage({ type: 'comment:saved', requestId: 7 }), undefined);
});

test('asset:loaded takes a data: URL or null, nothing else', () => {
	for (const dataUrl of ['data:image/png;base64,cG5n', null]) {
		const answer = { type: 'asset:loaded', requestId: 'r1', dataUrl };
		assert.deepEqual(parseHostMessage(answer), answer);
	}
	assert.equal(
		parseHostMessage({ type: 'asset:loaded', requestId: 'r1', dataUrl: 'https://x/a.png' }),
		undefined,
	);
	assert.equal(parseHostMessage({ type: 'asset:loaded', requestId: 'r1' }), undefined);
	assert.equal(
		parseHostMessage({ type: 'asset:loaded', requestId: 'r1', dataUrl: null, extra: 1 }),
		undefined,
	);
});

test('page:saved needs a string requestId', () => {
	assert.deepEqual(parseHostMessage({ type: 'page:saved', requestId: 'r1' }), {
		type: 'page:saved',
		requestId: 'r1',
	});
	assert.equal(parseHostMessage({ type: 'page:saved' }), undefined);
	assert.equal(parseHostMessage({ type: 'page:saved', requestId: 7 }), undefined);
});

test('frame:saved takes an optional deletion name; frame:action a page id and a known action', () => {
	const saved = {
		type: 'frame:saved',
		requestId: 'r1',
		deletionId: 'frame-page-1-20261206T123456789Z-hero',
	};
	assert.deepEqual(parseHostMessage(saved), saved);
	assert.deepEqual(parseHostMessage({ type: 'frame:saved', requestId: 'r1' }), {
		type: 'frame:saved',
		requestId: 'r1',
	});
	assert.equal(parseHostMessage({ ...saved, deletionId: '../x' }), undefined);
	const action = { type: 'frame:action', pageId: 'page-2', frameId: 'hero', action: 'rename' };
	assert.deepEqual(parseHostMessage(action), action);
	assert.equal(parseHostMessage({ ...action, action: 'duplicate' }), undefined);
	assert.equal(parseHostMessage({ ...action, pageId: 'x' }), undefined);
});

test('panel:reveal-frame takes a page id and a string frame id, nothing else', () => {
	const reveal = { type: 'panel:reveal-frame', pageId: 'page-2', frameId: 'hero' };
	assert.deepEqual(parseHostMessage(reveal), reveal);
	assert.equal(parseHostMessage({ ...reveal, extra: 1 }), undefined);
	assert.equal(parseHostMessage({ ...reveal, pageId: '../x' }), undefined);
	assert.equal(parseHostMessage({ ...reveal, frameId: 7 }), undefined);
});

test('panel:command takes one of the seven palette ids, nothing else', () => {
	for (const command of [
		'fit-all',
		'mode-interact',
		'mode-edit',
		'mode-comment',
		'comments-panel',
		'copy-open-comments',
		'shortcuts',
	]) {
		assert.deepEqual(parseHostMessage({ type: 'panel:command', command }), {
			type: 'panel:command',
			command,
		});
	}
	assert.equal(parseHostMessage({ type: 'panel:command', command: 'zoom-in' }), undefined);
	assert.equal(
		parseHostMessage({ type: 'panel:command', command: 'fit-all', extra: 1 }),
		undefined,
	);
});

test('comment:added needs a string requestId; ui:error a string message and optional requestId', () => {
	assert.equal(parseHostMessage({ type: 'comment:added' }), undefined);
	assert.equal(parseHostMessage({ type: 'comment:added', requestId: 7 }), undefined);
	assert.equal(parseHostMessage({ type: 'ui:error', message: 'x', requestId: 7 }), undefined);
	assert.deepEqual(parseHostMessage({ type: 'ui:error', message: 'Copy failed.' }), {
		type: 'ui:error',
		message: 'Copy failed.',
	});
	assert.deepEqual(parseHostMessage({ type: 'comment:added', requestId: 'r1' }), {
		type: 'comment:added',
		requestId: 'r1',
	});
	assert.deepEqual(parseHostMessage({ type: 'ui:error', message: 'x', requestId: 'r1' }), {
		type: 'ui:error',
		message: 'x',
		requestId: 'r1',
	});
});

test('artboard:edited needs every field with its canvas:updated guard', () => {
	const edited = {
		type: 'artboard:edited',
		requestId: 'r1',
		frameId: 'hero',
		hash: 'sha256:abc',
		generation: 4,
		html: '<p>x</p>',
		canUndo: true,
		canRedo: false,
	} as const;
	assert.deepEqual(parseHostMessage(edited), edited);
	assert.deepEqual(parseHostMessage({ ...edited, movedTo: 0 }), { ...edited, movedTo: 0 });
	assert.deepEqual(parseHostMessage({ ...edited, removed: 2 }), { ...edited, removed: 2 });
	for (const broken of [
		{ requestId: 1 },
		{ frameId: null },
		{ hash: undefined },
		{ generation: '4' },
		{ generation: Number.NaN },
		{ generation: -1 },
		{ html: 3 },
		{ canUndo: undefined },
		{ canRedo: 1 },
		{ movedTo: -1 },
		{ movedTo: 1.5 },
		{ removed: -1 },
		{ removed: '1' },
	]) {
		assert.equal(parseHostMessage({ ...edited, ...broken }), undefined, JSON.stringify(broken));
	}
});

test('every host message type with one unknown key is rejected', () => {
	for (const message of [
		validUpdate,
		{ type: 'artboard:error', message: 'x' },
		{ type: 'ui:status', mcpAvailable: true, handoffStale: false, agentStatus: null },
		{ type: 'comments:updated', pageId: 'page-1', comments: [validComment, pageComment] },
		{ type: 'comment:added', requestId: 'r1' },
		{ type: 'comment:saved', requestId: 'r1' },
		{ type: 'page:saved', requestId: 'r1' },
		{ type: 'ui:error', message: 'x', requestId: 'r1' },
		{ type: 'ui:copied', requestId: 'r1', count: 2 },
		{
			type: 'artboard:edited',
			requestId: 'r1',
			frameId: 'hero',
			hash: 'sha256:abc',
			generation: 0,
			html: '<p>x</p>',
			canUndo: false,
			canRedo: false,
		},
	]) {
		assert.deepEqual(parseHostMessage(message), message, message.type);
		assert.equal(parseHostMessage({ ...message, extra: 1 }), undefined, message.type);
	}
});

test('ui:status agentStatus: null or a strict object of 1..64-unit names, at most 16 connected', () => {
	const status = (agentStatus: unknown): unknown => ({
		type: 'ui:status',
		mcpAvailable: true,
		handoffStale: false,
		agentStatus,
	});
	const good = { editor: 'Cursor', connected: ['Claude Code', 'Codex'] };
	assert.deepEqual(parseHostMessage(status(null)), status(null));
	assert.deepEqual(parseHostMessage(status(good)), status(good));
	assert.deepEqual(
		parseHostMessage(status({ editor: null, connected: [] })),
		status({ editor: null, connected: [] }),
	);
	assert.equal(
		parseHostMessage({ type: 'ui:status', mcpAvailable: true, handoffStale: false }),
		undefined,
	);
	for (const bad of [
		{ editor: '', connected: [] },
		{ editor: 'x'.repeat(65), connected: [] },
		{ editor: null, connected: [''] },
		{ editor: null, connected: Array.from({ length: 17 }, (_, index) => `Agent ${index}`) },
		{ ...good, extra: true },
		{ connected: [] },
	]) {
		assert.equal(parseHostMessage(status(bad)), undefined, JSON.stringify(bad));
	}
	assert.notEqual(parseHostMessage(status({ editor: 'x'.repeat(64), connected: [] })), undefined);
});

test('artboard:placed carries only the flags; an extra or missing key rejects it', () => {
	const placed = {
		type: 'artboard:placed',
		requestId: 'step-1',
		frameId: 'hero',
		canUndo: false,
		canRedo: true,
	};
	assert.deepEqual(parseHostMessage(placed), placed);
	assert.equal(parseHostMessage({ ...placed, html: '<p></p>' }), undefined);
	const { canRedo: _dropped, ...missing } = placed;
	assert.equal(parseHostMessage(missing), undefined);
});
