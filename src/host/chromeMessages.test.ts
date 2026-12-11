import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import type { CommentView } from '../disk/commentViews';
import type { StyleChange } from '../disk/editValues';
import {
	MAX_EDIT_TEXT_CHARS,
	MAX_FRAME_COORDINATE,
	MAX_FRAME_HEIGHT,
	MAX_POSTED_FRAME_HEIGHTS,
	MAX_PAGE_TITLE_CHARS,
	MAX_PICK_TEXT_CHARS,
} from '../disk/layout';
import {
	claimedRequestId,
	isArtboardEditAttempt,
	commentRequestType,
	frameRequestType,
	isFrameActivateAttempt,
	isFrameHeightsAttempt,
	isAssetReadAttempt,
	isFramePlaceAttempt,
	pageRequestType,
	parseChromeMessage,
	toArtboardEdit,
	toNewComment,
	toPostedComment,
	isArtboardHistoryAttempt,
} from './chromeMessages';
import type { ChromeMessage, CommentCreateMessage } from '../webview/hostMessages';

// The parsed message, or undefined when the parse fails.
const parsed = (value: unknown): ChromeMessage | undefined => {
	const result = parseChromeMessage(value);
	return result.success ? result.data : undefined;
};

const validPlace = {
	type: 'frame:place',
	pageId: 'page-1',
	id: 'hero',
	x: -16,
	y: 64,
	width: 480,
	base: { x: 0, y: 64, width: 400 },
};

test('accepts artboard:ready and a valid frame:place', () => {
	assert.deepEqual(parsed({ type: 'artboard:ready' }), { type: 'artboard:ready' });
	assert.deepEqual(parsed(validPlace), validPlace);
});

test('frame:place takes any finite x / y: the disk does not cap a frame position', () => {
	const far = {
		...validPlace,
		x: 150_005,
		y: -150_000,
		base: { x: 150_000, y: -150_000, width: 400 },
	};
	assert.deepEqual(parsed(far), far);
});

test('rejects non-finite and out-of-range numbers', () => {
	for (const broken of [
		{ x: Number.NaN },
		{ y: Number.POSITIVE_INFINITY },
		{ width: Number.NEGATIVE_INFINITY },
		{ width: 0 },
		{ width: 100_001 },
		{ base: { ...validPlace.base, x: Number.NaN } },
		{ base: { ...validPlace.base, width: 0 } },
	]) {
		assert.equal(parsed({ ...validPlace, ...broken }), undefined, JSON.stringify(broken));
	}
});

test('rejects malformed shapes', () => {
	const { base: _base, ...withoutBase } = validPlace;
	for (const value of [
		withoutBase,
		{ ...validPlace, base: { ...validPlace.base, y: '64' } },
		{ ...validPlace, id: 7 },
		{ ...validPlace, type: 'frame:nope' },
		[validPlace],
		null,
		'frame:place',
		3,
	]) {
		assert.equal(parsed(value), undefined, JSON.stringify(value));
	}
});

test('isFramePlaceAttempt flags any frame:place, valid or not, and nothing else', () => {
	assert.equal(isFramePlaceAttempt(validPlace), true);
	assert.equal(isFramePlaceAttempt({ type: 'frame:place', x: 'left' }), true);
	assert.equal(isFramePlaceAttempt({ type: 'artboard:ready' }), false);
	assert.equal(isFramePlaceAttempt(null), false);
	assert.equal(isFramePlaceAttempt('frame:place'), false);
});

const validCreate: CommentCreateMessage = {
	type: 'comment:create',
	requestId: 'a1b2-C3_d4',
	pageId: 'page-1',
	frameId: 'hero',
	generation: 2,
	hash: `sha256:${'a'.repeat(64)}`,
	selector: '.card:nth-of-type(3)',
	tagName: 'div',
	text: 'Card',
	rect: { x: -4, y: 8, width: 100, height: 40 },
	point: { x: 50, y: 20 },
	box: { width: 100, height: 40 },
	styles: { color: 'rgb(0, 0, 0)' },
	isPage: false,
	body: 'Make it bolder',
};

test('accepts a valid comment:create; a 2001-character body is addComment’s to refuse', () => {
	assert.deepEqual(parsed(validCreate), validCreate);
	const styled = {
		...validCreate,
		styles: { 'font-family': '"Inter", sans-serif', 'font-size': '16px', gap: '8px' },
	};
	assert.deepEqual(parsed(styled), styled);
	const long = { ...validCreate, body: 'a'.repeat(2001) };
	assert.deepEqual(parsed(long), long);
});

test('comment:create rejects bad ids, tags, text, numbers, styles and shapes', () => {
	const { box: _box, ...withoutBox } = validCreate;
	const { hash: _hash, ...withoutHash } = validCreate;
	for (const broken of [
		withoutHash,
		{ ...validCreate, hash: 'sha256:abc' },
		{ ...validCreate, hash: 'a'.repeat(64) },
		{ ...validCreate, requestId: 'a b' },
		{ ...validCreate, requestId: 'a'.repeat(65) },
		{ ...validCreate, selector: 'a'.repeat(1001) },
		{ ...validCreate, selector: '.a\n.b' },
		{ ...validCreate, tagName: 'DIV' },
		{ ...validCreate, text: 'a'.repeat(MAX_PICK_TEXT_CHARS + 1) },
		{ ...validCreate, text: 'a\u2028b' },
		{ ...validCreate, generation: -1 },
		{ ...validCreate, generation: 1.5 },
		{ ...validCreate, rect: { ...validCreate.rect, x: Number.NaN } },
		{ ...validCreate, rect: { ...validCreate.rect, width: -1 } },
		{ ...validCreate, rect: { ...validCreate.rect, height: -1 } },
		{ ...validCreate, point: { x: -1, y: 0 } },
		{ ...validCreate, point: { x: MAX_FRAME_COORDINATE + 1, y: 0 } },
		{ ...validCreate, box: { width: MAX_FRAME_COORDINATE + 1, height: 40 } },
		{ ...validCreate, styles: { color: 1 } },
		{ ...validCreate, styles: { border: '1px solid' } },
		{ ...validCreate, styles: { color: 'red;x' } },
		{ ...validCreate, styles: { color: 'url(x)\n' } },
		{ ...validCreate, frameId: 7 },
		{ ...validCreate, body: 7 },
		withoutBox,
		{ ...validCreate, isPage: 'false' },
	]) {
		assert.equal(parsed(broken), undefined, JSON.stringify(broken));
	}
});

test('start:action parses each action; an unknown action, extra key or missing action is refused', () => {
	for (const action of ['connect', 'copy-prompt', 'tour'] as const) {
		assert.deepEqual(parsed({ type: 'start:action', action }), { type: 'start:action', action });
	}
	assert.equal(parsed({ type: 'start:action', action: 'delete' }), undefined);
	assert.equal(parsed({ type: 'start:action', action: 'tour', pageId: 'page-1' }), undefined);
	assert.equal(parsed({ type: 'start:action' }), undefined);
});

test('panel:go-to parses; any other key is refused (13g2)', () => {
	assert.deepEqual(parsed({ type: 'panel:go-to' }), { type: 'panel:go-to' });
	assert.equal(parsed({ type: 'panel:go-to', pageId: 'page-1' }), undefined);
});

test('panel:reload parses; any other key is refused', () => {
	assert.deepEqual(parsed({ type: 'panel:reload' }), { type: 'panel:reload' });
	assert.equal(parsed({ type: 'panel:reload', requestId: 'r-1' }), undefined);
	assert.equal(parsed({ type: 'panel:reload', pageId: 'page-1' }), undefined);
});

test('asset:read parses; a long name, a bad requestId or an extra key is refused', () => {
	const read = { type: 'asset:read', requestId: 'r-1', name: 'img/hero.png' };
	assert.deepEqual(parsed(read), read);
	assert.equal(parsed({ ...read, name: 'x'.repeat(1025) }), undefined);
	assert.equal(parsed({ ...read, requestId: 'a b' }), undefined);
	assert.equal(parsed({ ...read, pageId: 'page-1' }), undefined);
	// Claimed malformed or not, so every attempt gets its asset:loaded.
	assert.equal(isAssetReadAttempt({ type: 'asset:read' }), true);
	assert.equal(isAssetReadAttempt({ type: 'frame:place' }), false);
});

const validReply = {
	type: 'comment:reply',
	requestId: 'r-2',
	pageId: 'page-1',
	id: 'c_1',
	body: 'More detail',
};
const validStatus = {
	type: 'comment:set-status',
	requestId: 'r-3',
	pageId: 'page-1',
	id: 'c_1',
	status: 'resolved',
};

test('comment:reply and comment:set-status parse', () => {
	assert.deepEqual(parsed(validReply), validReply);
	assert.deepEqual(parsed(validStatus), validStatus);
	assert.deepEqual(parsed({ ...validStatus, status: 'open' }), {
		...validStatus,
		status: 'open',
	});
});

test('comment:reply and comment:set-status reject sent, bad ids, missing body and bad requestIds', () => {
	const { body: _body, ...withoutBody } = validReply;
	for (const broken of [
		{ ...validStatus, status: 'sent' },
		{ ...validStatus, status: undefined },
		{ ...validStatus, id: 'a b' },
		{ ...validReply, id: '' },
		{ ...validReply, id: 'a'.repeat(65) },
		withoutBody,
		{ ...validReply, body: 7 },
		{ ...validReply, requestId: 'a b' },
		{ ...validStatus, requestId: 'a'.repeat(65) },
	]) {
		assert.equal(parsed(broken), undefined, JSON.stringify(broken));
	}
});

test('comment:copy and comment:copy-open parse; bad ids and requestIds are rejected but answerable', () => {
	const copy = { type: 'comment:copy', requestId: 'r-4', pageId: 'page-1', id: 'c-1' };
	const copyOpen = { type: 'comment:copy-open', requestId: 'r-5', pageId: 'page-1' };
	assert.equal(parsed({ ...copy, extra: 1 }), undefined);
	assert.deepEqual(parsed(copy), copy);
	assert.deepEqual(parsed(copyOpen), copyOpen);
	for (const broken of [
		{ ...copy, id: 'a b' },
		{ ...copy, id: undefined },
		{ ...copyOpen, requestId: undefined },
		{ ...copyOpen, requestId: 'a b' },
	]) {
		assert.equal(parsed(broken), undefined, JSON.stringify(broken));
	}
	assert.equal(commentRequestType({ ...copy, id: 'a b' }), 'comment:copy');
	assert.equal(claimedRequestId({ ...copy, id: 'a b' }), 'r-4');
	assert.equal(commentRequestType(copyOpen), 'comment:copy-open');
	assert.equal(claimedRequestId(copyOpen), 'r-5');
});

test('a malformed comment request is still an attempt with an answerable requestId', () => {
	const malformed = { type: 'comment:create', requestId: 'req-1', selector: 7 };
	assert.equal(parsed(malformed), undefined);
	assert.equal(commentRequestType(malformed), 'comment:create');
	assert.equal(claimedRequestId(malformed), 'req-1');
	assert.equal(claimedRequestId({ ...malformed, requestId: 'a b' }), undefined);
	assert.equal(commentRequestType({ ...validReply, body: 7 }), 'comment:reply');
	assert.equal(claimedRequestId({ ...validReply, body: 7 }), 'r-2');
	assert.equal(commentRequestType({ ...validStatus, status: 'sent' }), 'comment:set-status');
	assert.equal(claimedRequestId(validStatus), 'r-3');
	for (const other of [validPlace, null, 'comment:reply', 7, undefined]) {
		assert.equal(commentRequestType(other), undefined);
	}
});

test('toNewComment pins by the unclipped box, never by the rect', () => {
	assert.deepEqual(toNewComment(validCreate).pin, { x: 0.5, y: 0.5 });
	assert.equal(toNewComment(validCreate).hash, validCreate.hash);
	// Zero-width box: no NaN.
	assert.deepEqual(toNewComment({ ...validCreate, box: { width: 0, height: 40 } }).pin, {
		x: 0,
		y: 0.5,
	});
	// A point past the box passes through; addComment clamps the stored pin (comments.test.ts).
	assert.equal(toNewComment({ ...validCreate, point: { x: 500, y: 20 } }).pin.x, 5);
	// A clipped target: the visible rect is 40 high, the box 200; the point is below the rect.
	const clipped = toNewComment({
		...validCreate,
		point: { x: 50, y: 120 },
		box: { width: 100, height: 200 },
	});
	assert.equal(clipped.pin.y, 0.6);
	// A page pick never stores a rect; a null rect maps without throwing.
	assert.equal(toNewComment({ ...validCreate, isPage: true }).rect, null);
	const nullRect = toNewComment({ ...validCreate, rect: null });
	assert.equal(nullRect.rect, null);
	assert.deepEqual(nullRect.pin, { x: 0.5, y: 0.5 });
});

test('toPostedComment emits exactly the posted fields, flags included, never the hint', () => {
	const comment: CommentView = {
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
		status: 'resolved',
		createdAt: '2026-10-26T10:00:00.000Z',
		replies: [{ id: 'r1', author: 'agent', body: 'Done', createdAt: '2026-10-26T11:00:00.000Z' }],
		stale: null,
		targetMissing: false,
		hint: 'Agent copy',
	};
	const posted = toPostedComment(comment);
	assert.deepEqual(Object.keys(posted), [
		'id',
		'frameId',
		'selector',
		'tagName',
		'text',
		'rect',
		'pin',
		'body',
		'isPage',
		'status',
		'createdAt',
		'replies',
		'stale',
		'targetMissing',
	]);
	assert.equal(posted.stale, null);
	assert.equal(posted.targetMissing, false);
	assert.deepEqual(posted.replies, comment.replies);
});

const HASH = `sha256:${'a'.repeat(64)}`;

const textEdit = {
	type: 'artboard:edit',
	requestId: 'edit-1',
	pageId: 'page-1',
	frameId: 'hero',
	sourceNumber: 3,
	hash: HASH,
	field: 'text',
	value: 'New',
	liveText: 'Old',
};

const styleEdit = {
	type: 'artboard:edit',
	requestId: 'edit-2',
	pageId: 'page-1',
	frameId: 'hero',
	sourceNumber: 0,
	hash: HASH,
	styles: [
		{ field: 'padding', value: '8' },
		{ field: 'border-color', value: '' },
	],
};

test('artboard:edit parses a text and a styles edit', () => {
	assert.deepEqual(parsed(textEdit), textEdit);
	assert.deepEqual(parsed(styleEdit), styleEdit);
	// Both variants are strict, so text fields plus styles fail both.
	assert.equal(parsed({ ...textEdit, styles: styleEdit.styles }), undefined);
});

const inlineEdit = {
	type: 'artboard:edit',
	requestId: 'edit-9',
	pageId: 'page-1',
	frameId: 'hero',
	sourceNumber: 1,
	hash: HASH,
	field: 'inline',
	runs: ['See ', { src: 2, runs: ['the guide'] }, '.'],
	liveRuns: ['Read ', { src: 2, runs: ['the guide'] }, '.'],
};

const nestRuns = (depth: number): unknown[] =>
	depth === 0 ? ['x'] : [{ src: depth, runs: nestRuns(depth - 1) }];
const wideRuns = (count: number): unknown[] =>
	Array.from({ length: count }, (_, src) => ({ src, runs: [] }));

test('artboard:edit parses an in-place text edit; bad runs or another key are malformed', () => {
	assert.deepEqual(parsed(inlineEdit), inlineEdit);
	assert.deepEqual(toArtboardEdit(inlineEdit as never), {
		sourceNumber: 1,
		field: 'inline',
		runs: inlineEdit.runs,
		liveRuns: inlineEdit.liveRuns,
	});
	for (const broken of [
		{ extra: 1 },
		{ runs: nestRuns(9) },
		{ liveRuns: wideRuns(257) },
		{ runs: [{ src: -1, runs: [] }] },
		{ runs: 'text' },
		{ runs: ['a\u0000'] },
	]) {
		assert.equal(parsed({ ...inlineEdit, ...broken }), undefined, JSON.stringify(broken));
	}
	assert.deepEqual(parsed({ ...inlineEdit, runs: nestRuns(8) })?.type, 'artboard:edit');
});

const deleteEdit = {
	type: 'artboard:edit',
	requestId: 'edit-3',
	pageId: 'page-1',
	frameId: 'hero',
	sourceNumber: 2,
	hash: HASH,
	field: 'delete',
	tagName: 'section',
};

test('artboard:edit parses a delete; any other key or a bad tagName is malformed', () => {
	assert.deepEqual(parsed(deleteEdit), deleteEdit);
	const { tagName: _tagName, ...noTag } = deleteEdit;
	for (const broken of [
		{ ...deleteEdit, value: 'x' },
		{ ...deleteEdit, liveText: 'x' },
		{ ...deleteEdit, styles: styleEdit.styles },
		noTag,
		{ ...deleteEdit, tagName: '' },
		{ ...deleteEdit, tagName: 1 },
		{ ...deleteEdit, field: 'remove' },
	]) {
		assert.equal(parsed(broken), undefined, JSON.stringify(broken));
	}
});

const moveEdit = { ...deleteEdit, field: 'move', direction: 'later' };

test('artboard:edit parses a move; any other key, a bad tagName or direction is malformed', () => {
	assert.deepEqual(parsed(moveEdit), moveEdit);
	const { tagName: _tagName, ...noTag } = moveEdit;
	const { direction: _direction, ...noDirection } = moveEdit;
	for (const broken of [
		{ ...moveEdit, value: 'x' },
		{ ...moveEdit, liveText: 'x' },
		{ ...moveEdit, styles: styleEdit.styles },
		noTag,
		{ ...moveEdit, tagName: '' },
		noDirection,
		{ ...moveEdit, direction: 'up' },
	]) {
		assert.equal(parsed(broken), undefined, JSON.stringify(broken));
	}
});

const targetMoveEdit = { ...deleteEdit, field: 'move', targetNumber: 4, position: 'before' };

test('artboard:edit parses a target move; a mixed, partial or bad target is malformed', () => {
	assert.deepEqual(parsed(targetMoveEdit), targetMoveEdit);
	const { position: _position, ...noPosition } = targetMoveEdit;
	for (const broken of [
		{ ...targetMoveEdit, direction: 'later' },
		noPosition,
		{ ...targetMoveEdit, position: 'middle' },
		{ ...targetMoveEdit, targetNumber: 1.5 },
		{ ...targetMoveEdit, targetNumber: -1 },
	]) {
		assert.equal(parsed(broken), undefined, JSON.stringify(broken));
	}
});

test('artboard:edit rejects bad fields, sizes, numbers, hashes and request ids', () => {
	const over = 'x'.repeat(MAX_EDIT_TEXT_CHARS + 1);
	const { styles: _styles, ...styleBase } = styleEdit;
	for (const broken of [
		{ ...styleBase, field: 'padding', value: '8' },
		{ ...styleBase, field: 'color', value: '#000000' },
		{ ...styleEdit, styles: [] },
		{ ...styleEdit, styles: Array.from({ length: 20 }, () => ({ field: 'gap', value: '1' })) },
		{
			...styleEdit,
			styles: [
				{ field: 'gap', value: '1' },
				{ field: 'gap', value: '2' },
			],
		},
		{ ...styleEdit, styles: [{ field: 'border', value: '1px' }] },
		{ ...styleEdit, styles: [{ field: 'gap', value: over }] },
		{ ...styleEdit, styles: [null] },
		{ ...styleEdit, styles: { field: 'gap', value: '1' } },
		{ ...textEdit, liveText: undefined },
		{ ...textEdit, value: over },
		{ ...textEdit, liveText: over },
		{ ...styleEdit, sourceNumber: -1 },
		{ ...styleEdit, sourceNumber: 1.5 },
		{ ...styleEdit, sourceNumber: Number.MAX_SAFE_INTEGER + 2 },
		{ ...styleEdit, hash: 'sha256:xyz' },
		{ ...styleEdit, hash: 'a'.repeat(64) },
		{ ...styleEdit, requestId: 'bad id' },
	]) {
		assert.equal(parsed(broken), undefined, JSON.stringify(broken).slice(0, 120));
	}
});

test('a malformed artboard:edit is still an attempt with an answerable requestId', () => {
	const broken = { ...styleEdit, styles: [{ field: 'border', value: '1px' }] };
	assert.equal(isArtboardEditAttempt(broken), true);
	assert.equal(isArtboardEditAttempt({ type: 'comment:copy-open', requestId: 'x' }), false);
	assert.equal(claimedRequestId(broken), 'edit-2');
	assert.equal(claimedRequestId({ ...styleEdit, requestId: 'bad id' }), undefined);
	assert.equal(commentRequestType(styleEdit), undefined);
});

test('artboard:history parses its shape only; every claim is an attempt', () => {
	const undo = {
		type: 'artboard:history',
		requestId: 'step-1',
		pageId: 'page-1',
		frameId: 'hero',
		step: 'undo',
	};
	assert.deepEqual(parsed(undo), undo);
	assert.deepEqual(parsed({ ...undo, step: 'redo' }), { ...undo, step: 'redo' });
	assert.equal(parsed({ ...undo, extra: 1 }), undefined);
	for (const broken of [
		{ step: 'sideways' },
		{ step: undefined },
		{ requestId: 'bad id' },
		{ frameId: 7 },
	]) {
		assert.equal(parsed({ ...undo, ...broken }), undefined, JSON.stringify(broken));
		assert.equal(isArtboardHistoryAttempt({ ...undo, ...broken }), true);
	}
	assert.equal(isArtboardHistoryAttempt({ type: 'artboard:edit' }), false);
	assert.equal(isArtboardEditAttempt(undo), false);
});

test('every page-bound request needs a valid pageId; a missing or bad one is malformed', () => {
	const requests: Record<string, unknown>[] = [
		validPlace,
		validCreate,
		validReply,
		validStatus,
		{ type: 'comment:copy', requestId: 'r-4', pageId: 'page-1', id: 'c-1' },
		{ type: 'comment:copy-open', requestId: 'r-5', pageId: 'page-1' },
		textEdit,
		{
			type: 'artboard:history',
			requestId: 'step-1',
			pageId: 'page-2',
			frameId: 'hero',
			step: 'undo',
		},
	];
	for (const request of requests) {
		assert.deepEqual(parsed(request), request, String(request.type));
		const { pageId: _pageId, ...withoutPageId } = request;
		for (const broken of [
			withoutPageId,
			{ ...request, pageId: '../x' },
			{ ...request, pageId: '' },
		]) {
			assert.equal(parsed(broken), undefined, JSON.stringify(broken).slice(0, 120));
		}
	}
});

const pageRequests = [
	{ type: 'page:open', requestId: 'p-1', pageId: 'page-2' },
	{ type: 'page:create', requestId: 'p-2' },
	{ type: 'page:rename', requestId: 'p-3', pageId: 'page-2', title: '  raw draft ' },
	{ type: 'page:delete', requestId: 'p-4', pageId: 'page-12' },
] as const;

test('page requests parse; a bad target pageId or requestId is malformed', () => {
	for (const request of pageRequests) {
		assert.deepEqual(parsed(request), request, request.type);
		const { requestId: _requestId, ...withoutRequestId } = request;
		const broken: unknown[] = [withoutRequestId, { ...request, requestId: 'a b' }];
		if ('pageId' in request) {
			const { pageId: _pageId, ...withoutPageId } = request;
			broken.push(withoutPageId, { ...request, pageId: '../x' }, { ...request, pageId: 'page-0' });
		}
		for (const message of broken) {
			assert.equal(parsed(message), undefined, JSON.stringify(message));
		}
	}
});

test('page:rename takes any title up to the size cap; the title rule is the disk lib’s', () => {
	const [, , rename] = pageRequests;
	const atCap = { ...rename, title: 'x'.repeat(MAX_PAGE_TITLE_CHARS * 4) };
	assert.deepEqual(parsed(atCap), atCap);
	assert.deepEqual(parsed({ ...rename, title: '' }), { ...rename, title: '' });
	for (const title of ['x'.repeat(MAX_PAGE_TITLE_CHARS * 4 + 1), 7, null, undefined]) {
		assert.equal(parsed({ ...rename, title }), undefined, String(title));
	}
});

test('a page request claim is answerable whatever else fails; anything else is not one', () => {
	for (const request of pageRequests) {
		// page:create has no field but requestId to break; its claim is checked all the same.
		const malformed = { ...request, pageId: '../x', title: 7 };
		if (request.type !== 'page:create') {
			assert.equal(parsed(malformed), undefined);
		}
		assert.equal(pageRequestType(malformed), request.type);
		assert.equal(claimedRequestId(malformed), request.requestId);
		assert.equal(claimedRequestId({ ...request, requestId: 'a b' }), undefined);
		assert.equal(claimedRequestId({ ...request, requestId: 7 }), undefined);
	}
	for (const other of [
		validPlace,
		{ type: 'comment:copy-open', requestId: 'r-5', pageId: 'page-1' },
		{ type: 'page:saved', requestId: 'r-1' },
		{ type: 'page:list', requestId: 'r-1' },
		null,
		'page:open',
		7,
		undefined,
		[],
	]) {
		assert.equal(pageRequestType(other), undefined, JSON.stringify(other));
	}
});

test('toArtboardEdit hands the edit core only the edit, never the rest of the message', () => {
	const wire = {
		type: 'artboard:edit',
		requestId: 'edit-1',
		pageId: 'page-2',
		frameId: 'hero',
		sourceNumber: 1,
		hash: `sha256:${'a'.repeat(64)}`,
	} as const;
	const styles: StyleChange[] = [{ field: 'padding', value: '8' }];
	assert.deepEqual(toArtboardEdit({ ...wire, styles }), {
		sourceNumber: 1,
		styles,
	});
	assert.deepEqual(
		toArtboardEdit({
			...wire,
			field: 'text',
			value: 'New',
			liveText: 'Old',
		}),
		{ sourceNumber: 1, field: 'text', value: 'New', liveText: 'Old' },
	);
	assert.deepEqual(toArtboardEdit({ ...wire, field: 'delete', tagName: 'section' }), {
		sourceNumber: 1,
		field: 'delete',
		tagName: 'section',
	});
	assert.deepEqual(
		toArtboardEdit({ ...wire, field: 'move', tagName: 'section', direction: 'earlier' }),
		{ sourceNumber: 1, field: 'move', tagName: 'section', direction: 'earlier' },
	);
	assert.deepEqual(
		toArtboardEdit({
			...wire,
			field: 'move',
			tagName: 'section',
			targetNumber: 3,
			position: 'after',
		}),
		{ sourceNumber: 1, field: 'move', tagName: 'section', targetNumber: 3, position: 'after' },
	);
});

test('every message type with one unknown key is malformed', () => {
	for (const message of [
		{ type: 'artboard:ready' },
		validPlace,
		validCreate,
		validReply,
		validStatus,
		{ type: 'comment:copy', requestId: 'r-4', pageId: 'page-1', id: 'c-1' },
		{ type: 'comment:copy-open', requestId: 'r-5', pageId: 'page-1' },
		textEdit,
		styleEdit,
		deleteEdit,
		moveEdit,
		targetMoveEdit,
		{ type: 'artboard:history', requestId: 's-1', pageId: 'page-1', frameId: 'h', step: 'undo' },
		...pageRequests,
	]) {
		assert.equal(parsed({ ...message, extra: 1 }), undefined, String(message.type));
	}
	for (const nested of [
		{ ...validPlace, base: { ...validPlace.base, extra: 1 } },
		{ ...validCreate, rect: { x: 0, y: 0, width: 1, height: 1, extra: 1 } },
		{ ...validCreate, point: { x: 1, y: 1, extra: 1 } },
		{ ...styleEdit, styles: [{ field: 'gap', value: '1', extra: 1 }] },
	]) {
		assert.equal(parsed(nested), undefined, JSON.stringify(nested));
	}
});

const frameRequests = [
	{ type: 'frame:rename', requestId: 'f-1', pageId: 'page-1', id: 'hero', label: ' raw ' },
	{
		type: 'frame:delete',
		requestId: 'f-2',
		pageId: 'page-1',
		id: 'hero',
		hash: `sha256:${'a'.repeat(64)}`,
	},
	{ type: 'frame:delete', requestId: 'f-3', pageId: 'page-1', id: 'hero' },
	{
		type: 'frame:restore',
		requestId: 'f-4',
		pageId: 'page-1',
		deletionId: 'frame-page-1-20261206T123456789Z-hero',
	},
] as const;

test('13l frame requests parse strictly; every claim is answerable', () => {
	for (const request of frameRequests) {
		assert.deepEqual(parsed(request), request, request.type);
		assert.equal(parsed({ ...request, extra: 1 }), undefined, request.type);
		assert.equal(parsed({ ...request, pageId: '../x' }), undefined, request.type);
		assert.equal(frameRequestType({ ...request, pageId: 7 }), request.type);
	}
	const [rename, withHash, , restore] = frameRequests;
	assert.equal(parsed({ ...rename, label: 'x'.repeat(MAX_PAGE_TITLE_CHARS * 4 + 1) }), undefined);
	assert.equal(parsed({ ...withHash, hash: 'sha256:short' }), undefined);
	for (const deletionId of [
		'hero',
		'page-1-20261206T123456789Z',
		'frame-page-1-2026-hero',
		'../x',
	]) {
		assert.equal(parsed({ ...restore, deletionId }), undefined, deletionId);
	}
	assert.equal(frameRequestType({ type: 'frame:place' }), undefined);
	assert.equal(frameRequestType({ type: 'frame:saved' }), undefined);
});

test('frame:heights parses up to 500 finite heights in 1..MAX_FRAME_HEIGHT, strictly', () => {
	const heights = (count: number, height = 640): Record<string, number> =>
		Object.fromEntries(Array.from({ length: count }, (_, index) => [`f${index}`, height]));
	const valid = {
		type: 'frame:heights',
		pageId: 'page-1',
		heights: { hero: 1, side: MAX_FRAME_HEIGHT, half: 12.5 },
	};
	assert.deepEqual(parsed(valid), valid);
	assert.ok(parsed({ ...valid, heights: heights(MAX_POSTED_FRAME_HEIGHTS) }));
	for (const bad of [
		heights(MAX_POSTED_FRAME_HEIGHTS + 1),
		{ hero: 0 },
		{ hero: MAX_FRAME_HEIGHT + 1 },
		{ hero: Number.POSITIVE_INFINITY },
		{ hero: Number.NaN },
		{ hero: '640' },
		[640],
	]) {
		assert.equal(parsed({ ...valid, heights: bad }), undefined, JSON.stringify(bad));
	}
	// __proto__ is a legal artboard id: its height is checked and kept, never dropped.
	const proto = JSON.parse('{"__proto__": 640}') as Record<string, number>;
	const protoMessage = parsed({ ...valid, heights: proto });
	assert(protoMessage?.type === 'frame:heights');
	assert.deepEqual(Object.entries(protoMessage.heights), [['__proto__', 640]]);
	for (const bad of ['{"__proto__": 0}', '{"__proto__": "640"}']) {
		assert.equal(parsed({ ...valid, heights: JSON.parse(bad) as unknown }), undefined, bad);
	}
	assert.equal(parsed({ ...valid, requestId: 'r-1' }), undefined);
	assert.equal(parsed({ ...valid, pageId: '../x' }), undefined);
	assert.equal(isFrameHeightsAttempt({ type: 'frame:heights', heights: 'x' }), true);
	assert.equal(isFrameHeightsAttempt({ type: 'frame:place' }), false);
});

test('frame:activate is page-bound and strict, never a frame request (13f2)', () => {
	const valid = { type: 'frame:activate', pageId: 'page-1', id: 'hero-v3' };
	assert.deepEqual(parsed(valid), valid);
	assert.equal(parsed({ ...valid, extra: true }), undefined);
	assert.equal(parsed({ ...valid, id: '../x' }), undefined);
	assert.equal(parsed({ ...valid, id: '' }), undefined);
	const { pageId: _pageId, ...noPage } = valid;
	assert.equal(parsed(noPage), undefined);
	assert.equal(parsed({ ...valid, requestId: 'r-1' }), undefined);
	assert.equal(isFrameActivateAttempt({ type: 'frame:activate', id: 7 }), true);
	assert.equal(isFrameActivateAttempt({ type: 'frame:heights' }), false);
	assert.equal(frameRequestType(valid), undefined);
});
