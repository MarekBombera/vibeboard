import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import {
	answerDraft,
	canSubmit,
	type CommentDraft,
	draftFromPick,
	editDraftBody,
	keepLiveDraft,
	keptCommentDraft,
	placePopover,
	popoverAnchor,
	popoverKeyAction,
	popoverStatus,
	resolveHeldDraft,
	savedDraft,
	submitDraft,
	targetChipText,
} from './commentPopover';
import { fake } from '../testing/fake';
import type { FrameRecord } from './canvasFrames';
import type { FramePickMessage } from './frame/frameMessages';
import { PICK_OUTDATED_MESSAGE } from '../disk/layout';

const HASH_A = `sha256:${'a'.repeat(64)}`;
const HASH_B = `sha256:${'b'.repeat(64)}`;
// The draft frame's committed record as draftOf picked it.
const LIVE = { generation: 2, hash: HASH_A };

const userPick = (overrides: Partial<FramePickMessage> = {}): FramePickMessage => ({
	type: 'cd:pick',
	selector: 'h1',
	tagName: 'h1',
	text: 'Hello',
	rect: { x: 10, y: 20, width: 100, height: 40 },
	point: { x: 5, y: 6 },
	box: { width: 100, height: 40 },
	styles: {},
	isPage: false,
	repost: false,
	...overrides,
});

// The status line's copy (blockedTargetCopy is module-private; a draft here carries no error).
const statusText = (...args: Parameters<typeof popoverStatus>): string | undefined =>
	popoverStatus(...args)?.text;

const draftOf = (overrides: Partial<CommentDraft> = {}): CommentDraft => ({
	...(draftFromPick({
		draft: undefined,
		frameId: 'a',
		pick: userPick(),
		generation: 2,
		hash: HASH_A,
	}) as CommentDraft),
	...overrides,
});

const keys = {
	shiftKey: false,
	ctrlKey: false,
	metaKey: false,
	altKey: false,
	isComposing: false,
	bodyEmpty: true,
	inTextarea: true,
};

test('Enter adds from the textarea only, never during IME, and Shift+Enter is a newline', () => {
	assert.equal(popoverKeyAction({ ...keys, key: 'Enter' }), 'add');
	assert.equal(popoverKeyAction({ ...keys, key: 'Enter', bodyEmpty: false }), 'add');
	assert.equal(popoverKeyAction({ ...keys, key: 'Enter', isComposing: true }), undefined);
	// On a button Enter activates the button natively.
	assert.equal(popoverKeyAction({ ...keys, key: 'Enter', inTextarea: false }), undefined);
	assert.equal(popoverKeyAction({ ...keys, key: 'Enter', shiftKey: true }), undefined);
	assert.equal(popoverKeyAction({ ...keys, key: 'Escape' }), 'cancel');
	assert.equal(popoverKeyAction({ ...keys, key: 'Escape', isComposing: true }), undefined);
});

test('↑/↓ step only while the box is empty, from the textarea or a button', () => {
	assert.equal(popoverKeyAction({ ...keys, key: 'ArrowUp' }), 'parent');
	assert.equal(popoverKeyAction({ ...keys, key: 'ArrowDown' }), 'child');
	assert.equal(popoverKeyAction({ ...keys, key: 'ArrowUp', inTextarea: false }), 'parent');
	assert.equal(popoverKeyAction({ ...keys, key: 'ArrowUp', bodyEmpty: false }), undefined);
	assert.equal(popoverKeyAction({ ...keys, key: 'ArrowUp', shiftKey: true }), undefined);
});

test('canSubmit needs a trimmed body in range, a usable target and no pending request', () => {
	assert.equal(canSubmit(draftOf(), ' Bolder ', LIVE), true);
	assert.equal(canSubmit(draftOf(), 'a', LIVE), true);
	// A fresh artboard (generation 1) takes comments.
	assert.equal(canSubmit(draftOf({ generation: 1 }), 'Bolder', { ...LIVE, generation: 1 }), true);
	assert.equal(canSubmit(draftOf(), '  \n ', LIVE), false);
	assert.equal(canSubmit(draftOf(), ` ${'a'.repeat(2000)} `, LIVE), true);
	assert.equal(canSubmit(draftOf(), 'a'.repeat(2001), LIVE), false);
	assert.equal(canSubmit(draftOf({ pendingRequestId: 'r1' }), 'Bolder', LIVE), false);
	for (const blocked of [
		draftOf({ generation: 0 }),
		draftOf({ target: { ...draftOf().target, selector: null } }),
		draftOf({ target: { ...draftOf().target, rect: null } }),
	]) {
		assert.notEqual(statusText(blocked, undefined), undefined);
		assert.equal(canSubmit(blocked, 'Bolder', LIVE), false);
	}
	// A page pick has no rect and is fine.
	const page = draftOf({ target: { ...draftOf().target, rect: null, isPage: true } });
	assert.equal(statusText(page, LIVE), undefined);
});

test('a re-post never opens, never moves frames, and keeps the error; a user pick retargets', () => {
	const repost = userPick({ repost: true, point: { x: 50, y: 7 } });
	assert.equal(
		draftFromPick({ draft: undefined, frameId: 'a', pick: repost, generation: 2, hash: HASH_A }),
		undefined,
	);
	const failed = draftOf({ error: 'Another Vibeboard write is in progress. Retry in a moment.' });
	assert.equal(
		draftFromPick({ draft: failed, frameId: 'b', pick: repost, generation: 2, hash: HASH_A }),
		failed,
	);
	const moved = draftFromPick({
		draft: failed,
		frameId: 'a',
		pick: repost,
		generation: 9,
		hash: HASH_B,
	});
	assert.equal(moved?.error, 'Another Vibeboard write is in progress. Retry in a moment.');
	assert.equal(moved?.generation, 2);
	assert.equal(moved?.hash, HASH_A);
	assert.deepEqual(moved?.target.point, { x: 50, y: 7 });

	const pending = draftOf({ pendingRequestId: 'r1', error: 'old' });
	const retargeted = draftFromPick({
		draft: pending,
		frameId: 'b',
		pick: userPick({ selector: 'p', tagName: 'p', text: 'Other' }),
		generation: 5,
		hash: HASH_B,
	});
	assert.equal(retargeted?.frameId, 'b');
	assert.equal(retargeted?.generation, 5);
	assert.equal(retargeted?.hash, HASH_B);
	assert.equal(retargeted?.target.selector, 'p');
	assert.equal(retargeted?.pendingRequestId, 'r1');
	assert.equal(retargeted?.error, undefined);
});

test('submit carries the pick fields; answers match only the pending request', () => {
	const submitted = submitDraft({ draft: draftOf(), body: 'Bolder', requestId: 'r1', frame: LIVE });
	assert.ok(submitted !== undefined);
	assert.equal(submitted.draft.pendingRequestId, 'r1');
	assert.deepEqual(submitted.message, {
		type: 'comment:create',
		requestId: 'r1',
		frameId: 'a',
		generation: 2,
		hash: HASH_A,
		selector: 'h1',
		tagName: 'h1',
		text: 'Hello',
		rect: { x: 10, y: 20, width: 100, height: 40 },
		point: { x: 5, y: 6 },
		box: { width: 100, height: 40 },
		styles: {},
		isPage: false,
		body: 'Bolder',
	});
	assert.equal(
		submitDraft({ draft: submitted.draft, body: 'Again', requestId: 'r2', frame: LIVE }),
		undefined,
	);

	const pending = submitted.draft;
	assert.equal(answerDraft(pending, { type: 'comment:added', requestId: 'r0' }), pending);
	assert.equal(answerDraft(pending, { type: 'ui:error', message: 'x' }), pending);
	// A standing ui:error never attaches to a draft with nothing in flight.
	const idle = draftOf();
	assert.equal(answerDraft(idle, { type: 'ui:error', message: 'x' }), idle);
	assert.equal(answerDraft(pending, { type: 'comment:added', requestId: 'r1' }), undefined);
	const failed = answerDraft(pending, {
		type: 'ui:error',
		requestId: 'r1',
		message: 'Another Vibeboard write is in progress. Retry in a moment.',
	});
	assert.equal(failed?.error, 'Another Vibeboard write is in progress. Retry in a moment.');
	assert.equal(failed?.pendingRequestId, undefined);
	assert.deepEqual(failed?.target, pending.target);
	assert.equal(failed?.errorAction, undefined);
});

test('a reload answer sets the action; a later answer without one removes it; saving drops both', () => {
	const pending = { ...draftOf(), pendingRequestId: 'r1' };
	const outdated = answerDraft(pending, {
		type: 'ui:error',
		requestId: 'r1',
		message: PICK_OUTDATED_MESSAGE,
		action: 'reload',
	});
	assert.equal(outdated?.errorAction, 'reload');
	assert.equal(outdated?.error, PICK_OUTDATED_MESSAGE);
	const busy = answerDraft(
		{ ...outdated, pendingRequestId: 'r2' },
		{ type: 'ui:error', requestId: 'r2', message: 'Busy.' },
	);
	assert.equal(busy?.errorAction, undefined);
	assert.equal(busy?.error, 'Busy.');
	const saved = savedDraft(outdated);
	assert.equal(saved?.errorAction, undefined);
	assert.equal(saved?.error, undefined);
	assert.equal(saved?.body, pending.body);
	assert.equal(savedDraft(pending), undefined);
});

test('a draft whose frame moved to another generation or hash is outdated and cannot be added', () => {
	const draft = draftOf();
	assert.equal(statusText(draft, LIVE), undefined);
	// No committed record (the frame is gone): keepLiveDraft's to close, never outdated.
	assert.equal(statusText(draft, undefined), undefined);
	assert.equal(statusText(draft, { ...LIVE, generation: 3 }), PICK_OUTDATED_MESSAGE);
	// Two hand edits: the same generation, another hash.
	assert.equal(statusText(draft, { ...LIVE, hash: HASH_B }), PICK_OUTDATED_MESSAGE);
	assert.equal(canSubmit(draft, 'Bolder', { ...LIVE, hash: HASH_B }), false);
	assert.equal(
		submitDraft({ draft, body: 'Bolder', requestId: 'r1', frame: { ...LIVE, generation: 3 } }),
		undefined,
	);
	// Order: no version first; outdated before the selector and out-of-view rules.
	assert.notEqual(
		statusText(draftOf({ generation: 0 }), { ...LIVE, hash: HASH_B }),
		PICK_OUTDATED_MESSAGE,
	);
	for (const target of [
		{ ...draft.target, selector: null },
		{ ...draft.target, rect: null },
	]) {
		assert.equal(statusText(draftOf({ target }), { ...LIVE, hash: HASH_B }), PICK_OUTDATED_MESSAGE);
	}
});

test('the draft closes when the mode ends or its frame is no longer a live iframe', () => {
	const draft = draftOf();
	assert.equal(keepLiveDraft({ draft, commentMode: true, liveFrameIds: new Set(['a']) }), draft);
	assert.equal(
		keepLiveDraft({ draft, commentMode: true, liveFrameIds: new Set(['b']) }),
		undefined,
	);
	assert.equal(
		keepLiveDraft({ draft, commentMode: false, liveFrameIds: new Set(['a']) }),
		undefined,
	);
});

test('a retarget keeps the body, a new draft starts empty, and a pending draft ignores edits', () => {
	assert.equal(draftOf().body, '');
	const typed = editDraftBody(draftOf(), 'Bolder');
	assert.equal(typed.body, 'Bolder');
	const retargeted = draftFromPick({
		draft: typed,
		frameId: 'b',
		pick: userPick({ selector: 'p', tagName: 'p' }),
		generation: 5,
		hash: HASH_B,
	});
	assert.equal(retargeted?.body, 'Bolder');
	const pending = { ...typed, pendingRequestId: 'r1' };
	assert.equal(editDraftBody(pending, 'Other'), pending);
});

const iframeRecord = (id: string, kind: FrameRecord['kind']): FrameRecord =>
	fake<FrameRecord>({ id, kind });

test('a held draft comes back only in Comment mode on a live iframe frame', () => {
	const held = editDraftBody(draftOf(), 'Bolder');
	const live = [iframeRecord('a', 'iframe')];
	assert.deepEqual(resolveHeldDraft({ held, commentMode: true, frames: live }), { draft: held });
	assert.deepEqual(resolveHeldDraft({ held, commentMode: false, frames: live }), {});
	assert.deepEqual(
		resolveHeldDraft({ held, commentMode: true, frames: [iframeRecord('b', 'iframe')] }),
		{},
	);
	assert.deepEqual(
		resolveHeldDraft({ held, commentMode: true, frames: [iframeRecord('a', 'tile')] }),
		{},
	);
	assert.deepEqual(resolveHeldDraft({ held: undefined, commentMode: true, frames: live }), {});
});

test('the chip reads Whole frame, the element text, or its tag', () => {
	const { target } = draftOf();
	assert.equal(targetChipText(target), 'Hello');
	assert.equal(targetChipText({ ...target, text: '' }), '<h1>');
	assert.equal(targetChipText({ ...target, isPage: true }), 'Whole frame');
});

test('the anchor is the pick point on the drawn frame, clamped into the visible rect', () => {
	const view = { x: 100, y: 50, zoom: 2 };
	const frame = { x: 10, y: 0 };
	const rect = { x: 10, y: 20, width: 100, height: 40 };
	assert.deepEqual(popoverAnchor({ view, frame, target: { rect, point: { x: 5, y: 6 } } }), {
		x: (10 + 10 + 5) * 2 + 100,
		y: (0 + 20 + 6) * 2 + 50,
	});
	// A point past the visible rect (a clipped target) lands on its nearest visible spot.
	assert.deepEqual(popoverAnchor({ view, frame, target: { rect, point: { x: 500, y: 90 } } }), {
		x: (10 + 10 + 100) * 2 + 100,
		y: (0 + 20 + 40) * 2 + 50,
	});
	assert.deepEqual(popoverAnchor({ view, frame, target: { rect: null, point: { x: 5, y: 6 } } }), {
		x: 10 * 2 + 100,
		y: 50,
	});
});

test('the popover flips at the right and bottom edges and stays inside a small viewport', () => {
	const size = { width: 200, height: 100, viewportWidth: 800, viewportHeight: 600 };
	assert.deepEqual(placePopover({ ...size, anchor: { x: 100, y: 100 } }), { x: 108, y: 108 });
	assert.deepEqual(placePopover({ ...size, anchor: { x: 700, y: 100 } }), { x: 492, y: 108 });
	assert.deepEqual(placePopover({ ...size, anchor: { x: 100, y: 560 } }), { x: 108, y: 452 });
	assert.deepEqual(
		placePopover({ ...size, viewportWidth: 150, viewportHeight: 80, anchor: { x: 100, y: 60 } }),
		{ x: 8, y: 8 },
	);
});

test('the draft slot: a page writes its own draft and clears only its own slot', () => {
	const draftA = draftOf({ body: 'On A' });
	const draftB = draftOf({ body: 'On B' });
	const slotA = { pageId: 'page-1', draft: draftA };
	// A new draft on B replaces A's slot.
	assert.deepEqual(keptCommentDraft({ slot: slotA, page: { pageId: 'page-2', draft: draftB } }), {
		pageId: 'page-2',
		draft: draftB,
	});
	// B with no draft leaves A's slot alone; A with no draft clears it (added, cancelled, dropped).
	assert.equal(
		keptCommentDraft({ slot: slotA, page: { pageId: 'page-2', draft: undefined } }),
		slotA,
	);
	assert.equal(
		keptCommentDraft({ slot: slotA, page: { pageId: 'page-1', draft: undefined } }),
		undefined,
	);
	// The common save: no slot yet and no draft on the page.
	assert.equal(
		keptCommentDraft({ slot: undefined, page: { pageId: 'page-1', draft: undefined } }),
		undefined,
	);
	// No page mounted, or the '' page (even with a draft), never writes the slot.
	assert.equal(keptCommentDraft({ slot: slotA, page: undefined }), slotA);
	assert.equal(keptCommentDraft({ slot: slotA, page: { pageId: '', draft: draftB } }), slotA);
	assert.equal(
		keptCommentDraft({ slot: undefined, page: { pageId: '', draft: draftB } }),
		undefined,
	);
});

test('the status shows the host answer, except that an outdated draft always says so', () => {
	const failed = draftOf({ error: 'Busy.' });
	assert.deepEqual(popoverStatus(failed, LIVE), { tone: 'error', text: 'Busy.' });
	// An Agent write after the busy answer: the copy that names the fix wins.
	assert.deepEqual(popoverStatus(failed, { ...LIVE, hash: HASH_B }), {
		tone: 'info',
		text: PICK_OUTDATED_MESSAGE,
	});
	// The host's PICK_OUTDATED answer, then its reload refresh moves the frame on: the answer stays.
	const refused = draftOf({ error: PICK_OUTDATED_MESSAGE, errorAction: 'reload' });
	assert.deepEqual(popoverStatus(refused, { ...LIVE, generation: 3, hash: HASH_B }), {
		tone: 'error',
		text: PICK_OUTDATED_MESSAGE,
	});
	// Other blocked copy never hides an error.
	assert.deepEqual(popoverStatus(draftOf({ generation: 0, error: 'Busy.' }), undefined), {
		tone: 'error',
		text: 'Busy.',
	});
	assert.deepEqual(popoverStatus(draftOf({ generation: 0 }), undefined)?.tone, 'info');
	assert.equal(popoverStatus(draftOf(), LIVE), undefined);
});
