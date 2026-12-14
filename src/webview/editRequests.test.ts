import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import type { StyleField } from '../disk/editValues';
import { MAX_HISTORY_STEPS } from '../disk/layout';
import {
	answerEdit,
	clearErrorOnPick,
	type EditCommit,
	type EditKey,
	type EditRequestsState,
	enqueueEdit,
	enqueueStep,
	INITIAL_EDIT_REQUESTS,
	nextSend,
	NOT_SAVED_COPY,
	notSaved,
} from './editRequests';

const frame = (
	id: string,
	overrides: {
		hash?: string;
		documentVersion?: number;
		kind?: 'tile' | 'iframe';
		canUndo?: boolean;
		canRedo?: boolean;
	} = {},
) => ({
	id,
	kind: 'iframe' as const,
	hash: `sha256:${id}0`,
	documentVersion: 1,
	canUndo: false,
	canRedo: false,
	...overrides,
});

const editSent = (send: ReturnType<typeof nextSend>['send']) =>
	send?.type === 'artboard:edit' ? send : undefined;

const commit = ({
	key = { frameId: 'a', sourceNumber: 3, documentVersion: 1 },
	field = 'padding',
	value = '8',
}: { key?: EditKey; field?: StyleField; value?: string } = {}): EditCommit => ({
	key,
	styles: [{ field, value }],
});

const sentStyle = (send: ReturnType<typeof nextSend>['send']) => {
	const sent = editSent(send);
	return sent !== undefined && 'styles' in sent ? sent.styles[0] : undefined;
};

let counter = 0;
const newRequestId = (): string => {
	counter += 1;
	return `r${counter}`;
};

const queued = (...commits: EditCommit[]): EditRequestsState =>
	commits.reduce(enqueueEdit, INITIAL_EDIT_REQUESTS);

test('two commits: one in flight, the second goes out after the answer with its hash', () => {
	const first = nextSend({
		state: queued(commit(), commit({ field: 'margin', value: '4' })),
		frames: [frame('a')],
		newRequestId,
	});
	assert.deepEqual(sentStyle(first.send), { field: 'padding', value: '8' });
	assert.equal(editSent(first.send)?.hash, 'sha256:a0');
	assert.equal(editSent(first.send)?.sourceNumber, 3);
	assert.equal('liveText' in (first.send ?? {}), false);
	// Nothing else leaves while one is in flight.
	assert.equal(
		nextSend({ state: first.state, frames: [frame('a')], newRequestId }).send,
		undefined,
	);
	const answered = answerEdit(first.state, {
		type: 'artboard:edited',
		requestId: first.send?.requestId ?? '',
		frameId: 'a',
		hash: 'sha256:a1',
		canUndo: true,
		canRedo: false,
		generation: 2,
		html: '<p>1</p>',
	});
	assert.equal(answered.adopt?.baseHash, 'sha256:a0');
	assert.equal(answered.adopt?.previewed, true);
	// The frame's document at send, so a reload while in flight can be caught after the adopt.
	assert.equal(first.state.inFlight?.baseVersion, frame('a').documentVersion);
	assert.equal(answered.adopt?.baseVersion, frame('a').documentVersion);
	// CanvasState adopts the answer before the next send reads the hash.
	const second = nextSend({
		state: answered.state,
		frames: [frame('a', { hash: 'sha256:a1' })],
		newRequestId,
	});
	assert.equal(sentStyle(second.send)?.field, 'margin');
	assert.equal(editSent(second.send)?.hash, 'sha256:a1');
});

test('a text commit carries its baseline liveText', () => {
	const { send } = nextSend({
		state: queued({
			key: { frameId: 'a', sourceNumber: 3, documentVersion: 1 },
			field: 'text',
			value: 'New',
			liveText: ' Old ',
		}),
		frames: [frame('a')],
		newRequestId,
	});
	assert.deepEqual(send, {
		type: 'artboard:edit',
		requestId: send?.requestId,
		frameId: 'a',
		sourceNumber: 3,
		hash: 'sha256:a0',
		field: 'text',
		value: 'New',
		liveText: ' Old ',
	});
});

test('a refusal keeps its copy, drops the queue and names every frame to reload', () => {
	const first = nextSend({
		state: queued(commit(), commit({ key: { frameId: 'b', sourceNumber: 1, documentVersion: 1 } })),
		frames: [frame('a'), frame('b')],
		newRequestId,
	});
	const refused = answerEdit(first.state, {
		type: 'ui:error',
		requestId: first.send?.requestId ?? '',
		message: 'This frame changed on disk. Make the edit again.',
	});
	assert.deepEqual(refused.state.waiting, []);
	assert.equal(refused.state.inFlight, undefined);
	assert.deepEqual(refused.state.error, {
		message: 'This frame changed on disk. Make the edit again.',
		key: { frameId: 'a', sourceNumber: 3, documentVersion: 1 },
	});
	assert.deepEqual([...refused.reloadFrameIds].sort(), ['a', 'b']);
	// The reload ends drafts in the same event: the refusal copy wins.
	assert.equal(
		notSaved(refused.state, { key: undefined }).error?.message,
		refused.state.error?.message,
	);
});

test('answers for another request or frame are ignored', () => {
	const first = nextSend({ state: queued(commit()), frames: [frame('a')], newRequestId });
	for (const message of [
		{ type: 'ui:error', requestId: 'other', message: 'x' },
		{
			type: 'artboard:edited',
			requestId: first.send?.requestId ?? '',
			frameId: 'b',
			hash: 'sha256:b1',
			generation: 2,
			html: '',
			canUndo: true,
			canRedo: false,
		},
	] as const) {
		const step = answerEdit(first.state, message);
		assert.equal(step.state, first.state);
		assert.equal(step.adopt, undefined);
		assert.deepEqual(step.reloadFrameIds, []);
	}
	assert.equal(
		answerEdit(INITIAL_EDIT_REQUESTS, { type: 'ui:error', message: 'x' }).adopt,
		undefined,
	);
});

test('a commit whose frame reloaded, left or became a tile is dropped and the next still goes', () => {
	const state = queued(
		commit({ value: 'reloaded' }),
		commit({ key: { frameId: 'gone', sourceNumber: 1, documentVersion: 1 }, value: 'gone' }),
		commit({ key: { frameId: 't', sourceNumber: 1, documentVersion: 1 }, value: 'tile' }),
		commit({ key: { frameId: 'b', sourceNumber: 1, documentVersion: 1 }, value: 'sent' }),
	);
	const step = nextSend({
		state,
		frames: [frame('a', { documentVersion: 2 }), frame('t', { kind: 'tile' }), frame('b')],
		newRequestId,
	});
	assert.equal(sentStyle(step.send)?.value, 'sent');
	// The first dropped edit's copy, keyed to it.
	assert.deepEqual(step.state.error, {
		message: NOT_SAVED_COPY,
		key: { frameId: 'a', sourceNumber: 3, documentVersion: 1 },
	});
	assert.deepEqual(step.state.waiting, []);
	// All dropped: nothing sent, the queue is empty, the copy shows.
	const none = nextSend({ state: queued(commit()), frames: [], newRequestId });
	assert.equal(none.send, undefined);
	assert.deepEqual(none.state.waiting, []);
	assert.equal(none.state.error?.message, NOT_SAVED_COPY);
});

test('the copy clears on a new pick of another element only; a commit clears it too', () => {
	const failed = notSaved(INITIAL_EDIT_REQUESTS, {
		key: { frameId: 'a', sourceNumber: 3, documentVersion: 1 },
	});
	const pick = { frameId: 'a', sourceNumber: 4, repost: false };
	assert.equal(clearErrorOnPick(INITIAL_EDIT_REQUESTS, pick), INITIAL_EDIT_REQUESTS);
	assert.equal(clearErrorOnPick(failed, { frameId: 'a', sourceNumber: 3, repost: false }), failed);
	assert.equal(clearErrorOnPick(failed, { ...pick, repost: true }), failed);
	// Clearing keeps the queue: a waiting step still goes out.
	const busy = { ...enqueueStep(failed, { frameId: 'a', step: 'undo' }), error: failed.error };
	assert.deepEqual(clearErrorOnPick(busy, pick), { ...busy, error: undefined });
	assert.equal(
		clearErrorOnPick(failed, { frameId: 'b', sourceNumber: 3, repost: false }).error,
		undefined,
	);
	assert.equal(enqueueEdit(failed, commit()).error, undefined);
});

// Undo / redo steps share the queue.
const edited = (requestId: string, frameId = 'a') =>
	({
		type: 'artboard:edited',
		requestId,
		frameId,
		hash: `sha256:${frameId}1`,
		generation: 2,
		html: '<p>1</p>',
		canUndo: true,
		canRedo: false,
	}) as const;

test('a step waits behind an in-flight edit and goes out after its answer, with no hash', () => {
	const first = nextSend({
		state: enqueueStep(queued(commit()), { frameId: 'a', step: 'undo' }),
		frames: [frame('a')],
		newRequestId,
	});
	assert.equal(first.send?.type, 'artboard:edit');
	const blocked = nextSend({ state: first.state, frames: [frame('a')], newRequestId });
	assert.equal(blocked.send, undefined);
	assert.equal(blocked.state, first.state);
	const answered = answerEdit(first.state, edited(first.send?.requestId ?? ''));
	assert.equal(answered.stepDone, undefined);
	// The edit's answer set canUndo: the step is sent with that flag, after the adopt.
	const second = nextSend({
		state: answered.state,
		frames: [frame('a', { hash: 'sha256:a1', canUndo: true })],
		newRequestId,
	});
	assert.deepEqual(second.send, {
		type: 'artboard:history',
		requestId: second.send?.requestId,
		frameId: 'a',
		step: 'undo',
	});
	assert.equal(second.state.inFlight?.baseHash, 'sha256:a1');
	// The sent step left the queue: never sent twice.
	assert.deepEqual(second.state.waiting, []);
});

test('a step whose flag is false or whose frame is gone is dropped with no copy', () => {
	const state = [
		{ frameId: 'a', step: 'redo' },
		{ frameId: 'gone', step: 'undo' },
	].reduce(
		(queue, request) => enqueueStep(queue, request as { frameId: string; step: 'undo' | 'redo' }),
		INITIAL_EDIT_REQUESTS,
	);
	const step = nextSend({
		state,
		frames: [frame('a', { canUndo: true })],
		newRequestId,
	});
	assert.equal(step.send, undefined);
	assert.deepEqual(step.state, INITIAL_EDIT_REQUESTS);
});

test('a tile holding a placement change sends its step; artboard:placed ends it with the flags', () => {
	const sent = nextSend({
		state: enqueueStep(INITIAL_EDIT_REQUESTS, { frameId: 't', step: 'undo' }),
		frames: [frame('t', { kind: 'tile', canUndo: true })],
		newRequestId,
	});
	assert.equal(sent.send?.type, 'artboard:history');
	const placed = {
		type: 'artboard:placed',
		requestId: sent.send?.requestId ?? '',
		frameId: 't',
		canUndo: false,
		canRedo: true,
	} as const;
	// Another frame's answer to the same id is ignored.
	assert.equal(answerEdit(sent.state, { ...placed, frameId: 'b' }).state, sent.state);
	const answered = answerEdit(sent.state, placed);
	assert.deepEqual(answered.placeDone, {
		frameId: 't',
		step: 'undo',
		canUndo: false,
		canRedo: true,
	});
	assert.equal(answered.adopt, undefined);
	assert.equal(answered.stepDone, undefined);
	assert.deepEqual(answered.reloadFrameIds, []);
	assert.equal(answered.state.inFlight, undefined);
});

test('artboard:placed never answers an edit', () => {
	const sent = nextSend({ state: queued(commit()), frames: [frame('a')], newRequestId });
	const answered = answerEdit(sent.state, {
		type: 'artboard:placed',
		requestId: sent.send?.requestId ?? '',
		frameId: 'a',
		canUndo: true,
		canRedo: false,
	});
	assert.equal(answered.state, sent.state);
});

test('a written step adopts, names the step and asks for no reload by itself', () => {
	const sent = nextSend({
		state: enqueueStep(INITIAL_EDIT_REQUESTS, { frameId: 'a', step: 'redo' }),
		frames: [frame('a', { canRedo: true })],
		newRequestId,
	});
	const answered = answerEdit(sent.state, edited(sent.send?.requestId ?? ''));
	assert.equal(answered.adopt?.baseHash, 'sha256:a0');
	// The iframe shows the step only after its reload.
	assert.equal(answered.adopt?.previewed, false);
	assert.deepEqual(answered.stepDone, { frameId: 'a', step: 'redo', baseHash: 'sha256:a0' });
	assert.deepEqual(answered.reloadFrameIds, []);
	assert.equal(answered.state.inFlight, undefined);
	// Another frame's answer to the same id is ignored.
	assert.equal(answerEdit(sent.state, edited(sent.send?.requestId ?? '', 'b')).state, sent.state);
});

test('a refused step keeps its copy, drops steps silently and reloads only dropped edits', () => {
	let state = enqueueStep(INITIAL_EDIT_REQUESTS, { frameId: 'a', step: 'undo' });
	state = enqueueEdit(
		state,
		commit({ key: { frameId: 'b', sourceNumber: 1, documentVersion: 1 } }),
	);
	state = enqueueStep(state, { frameId: 'c', step: 'undo' });
	const sent = nextSend({ state, frames: [frame('a', { canUndo: true })], newRequestId });
	const refused = answerEdit(sent.state, {
		type: 'ui:error',
		requestId: sent.send?.requestId ?? '',
		message: 'This frame changed on disk, so its undo history was cleared.',
	});
	assert.deepEqual(refused.reloadFrameIds, ['b']);
	assert.deepEqual(refused.state.waiting, []);
	assert.deepEqual(refused.state.error, {
		message: 'This frame changed on disk, so its undo history was cleared.',
		key: undefined,
	});
	assert.equal(refused.stepDone, undefined);
	// Any new pick clears a step's copy.
	assert.equal(
		clearErrorOnPick(refused.state, { frameId: 'a', sourceNumber: 1, repost: false }).error,
		undefined,
	);
});

test('an edit committed while a step is in flight is not saved once the step reloads its frame', () => {
	const sent = nextSend({
		state: enqueueStep(INITIAL_EDIT_REQUESTS, { frameId: 'a', step: 'undo' }),
		frames: [frame('a', { canUndo: true })],
		newRequestId,
	});
	const withEdit = enqueueEdit(sent.state, commit());
	const answered = answerEdit(withEdit, edited(sent.send?.requestId ?? ''));
	// EditState reloaded the frame: its documentVersion moved past the draft's.
	const next = nextSend({
		state: answered.state,
		frames: [frame('a', { documentVersion: 2, hash: 'sha256:a1' })],
		newRequestId,
	});
	assert.equal(next.send, undefined);
	assert.equal(next.state.error?.message, NOT_SAVED_COPY);
});

test('enqueueStep clears the copy', () => {
	const failed = notSaved(INITIAL_EDIT_REQUESTS, { key: undefined });
	assert.equal(enqueueStep(failed, { frameId: 'a', step: 'undo' }).error, undefined);
});

test('at most MAX_HISTORY_STEPS steps wait; a further one is ignored', () => {
	let state = INITIAL_EDIT_REQUESTS;
	for (let index = 0; index < MAX_HISTORY_STEPS + 5; index += 1) {
		state = enqueueStep(state, { frameId: 'a', step: index % 2 === 0 ? 'undo' : 'redo' });
	}
	assert.equal(state.waiting.length, MAX_HISTORY_STEPS);
	// Edits still queue behind a full step queue.
	assert.equal(enqueueEdit(state, commit()).waiting.length, MAX_HISTORY_STEPS + 1);
});

const deleteCommit = (documentVersion = 1): EditCommit => ({
	key: { frameId: 'a', sourceNumber: 2, documentVersion },
	field: 'delete',
	tagName: 'section',
	label: 'section.hero',
});

test('13m: a delete is sent as field delete with its tagName and no text or style keys', () => {
	const sent = nextSend({ state: queued(deleteCommit()), frames: [frame('a')], newRequestId });
	assert.deepEqual(sent.send, {
		type: 'artboard:edit',
		requestId: sent.state.inFlight?.requestId,
		frameId: 'a',
		sourceNumber: 2,
		hash: 'sha256:a0',
		field: 'delete',
		tagName: 'section',
	});
});

test('13m: a delete answer is adopted unpreviewed with deleteDone', () => {
	const sent = nextSend({ state: queued(deleteCommit()), frames: [frame('a')], newRequestId });
	const answered = answerEdit(sent.state, {
		...edited(sent.send?.requestId ?? ''),
		lostComments: 2,
	});
	assert.equal(answered.adopt?.previewed, false);
	assert.deepEqual(answered.deleteDone, {
		frameId: 'a',
		sourceNumber: 2,
		baseHash: 'sha256:a0',
		label: 'section.hero',
		lostComments: 2,
	});
	assert.equal(answered.stepDone, undefined);
	assert.deepEqual(answered.reloadFrameIds, []);
	// A text or style answer never carries deleteDone.
	const styled = nextSend({ state: queued(commit()), frames: [frame('a')], newRequestId });
	assert.equal(
		answerEdit(styled.state, edited(styled.send?.requestId ?? '')).deleteDone,
		undefined,
	);
});

test('13m: a delete or edit queued against the pre-delete document is dropped, not sent', () => {
	// The delete's answer reloaded the frame: its document version moved on.
	for (const queuedCommit of [deleteCommit(1), commit()]) {
		const sent = nextSend({
			state: queued(queuedCommit),
			frames: [frame('a', { documentVersion: 2 })],
			newRequestId,
		});
		assert.equal(sent.send, undefined);
		assert.equal(sent.state.error?.message, NOT_SAVED_COPY);
	}
});

test('13m: two deletes in a row each keep their own label', () => {
	const other: EditCommit = {
		key: { frameId: 'b', sourceNumber: 5, documentVersion: 1 },
		field: 'delete',
		tagName: 'button',
		label: 'button#buy',
	};
	const first = nextSend({
		state: queued(deleteCommit(), other),
		frames: [frame('a'), frame('b')],
		newRequestId,
	});
	const firstDone = answerEdit(first.state, edited(first.send?.requestId ?? ''));
	assert.equal(firstDone.deleteDone?.label, 'section.hero');
	const second = nextSend({
		state: firstDone.state,
		frames: [frame('a'), frame('b')],
		newRequestId,
	});
	assert.equal(
		answerEdit(second.state, edited(second.send?.requestId ?? '', 'b')).deleteDone?.label,
		'button#buy',
	);
});

test('13m: a refused delete reloads no frame; a waiting style edit still reloads its own', () => {
	const sent = nextSend({
		state: queued(
			deleteCommit(),
			commit({ key: { frameId: 'b', sourceNumber: 1, documentVersion: 1 } }),
		),
		frames: [frame('a'), frame('b')],
		newRequestId,
	});
	const refused = answerEdit(sent.state, {
		type: 'ui:error',
		requestId: sent.send?.requestId ?? '',
		message: 'This element cannot be deleted here. Ask the Agent to remove it.',
	});
	assert.deepEqual(refused.reloadFrameIds, ['b']);
});

test('13m: the toast Undo step goes only while the frame holds the delete hash', () => {
	// A draft saved on blur by the toast click went first and changed the frame's hash.
	const step = { frameId: 'a', step: 'undo' as const, expectedHash: 'sha256:a1' };
	const moved = nextSend({
		state: enqueueStep(INITIAL_EDIT_REQUESTS, step),
		frames: [frame('a', { hash: 'sha256:a2', canUndo: true })],
		newRequestId,
	});
	assert.equal(moved.send, undefined);
	assert.equal(moved.state.error?.message, 'Not undone: the frame changed after the delete.');
	assert.deepEqual(moved.state.waiting, []);
	const held = nextSend({
		state: enqueueStep(INITIAL_EDIT_REQUESTS, step),
		frames: [frame('a', { hash: 'sha256:a1', canUndo: true })],
		newRequestId,
	});
	assert.equal(held.send?.type, 'artboard:history');
});

const sentField = (send: ReturnType<typeof nextSend>['send']) => {
	const sent = editSent(send);
	return sent !== undefined && 'field' in sent ? sent.field : undefined;
};

const moveCommit = (direction: 'earlier' | 'later' = 'later'): EditCommit => ({
	key: { frameId: 'a', sourceNumber: 3, documentVersion: 1 },
	field: 'move',
	tagName: 'p',
	direction,
	label: 'p',
});

test('13n1: a move is sent as field move with its tagName and direction only', () => {
	const sent = nextSend({ state: queued(moveCommit()), frames: [frame('a')], newRequestId });
	assert.deepEqual(sent.send, {
		type: 'artboard:edit',
		requestId: sent.state.inFlight?.requestId,
		frameId: 'a',
		sourceNumber: 3,
		hash: 'sha256:a0',
		field: 'move',
		tagName: 'p',
		direction: 'later',
	});
});

test('13n1: a move answer is adopted unpreviewed with moveDone, with or without movedTo', () => {
	for (const movedTo of [4, undefined]) {
		const sent = nextSend({ state: queued(moveCommit()), frames: [frame('a')], newRequestId });
		const answered = answerEdit(sent.state, {
			...edited(sent.send?.requestId ?? ''),
			...(movedTo === undefined ? {} : { movedTo }),
		});
		assert.equal(answered.adopt?.previewed, false);
		assert.deepEqual(answered.moveDone, {
			frameId: 'a',
			sourceNumber: 3,
			movedTo,
			baseHash: 'sha256:a0',
			direction: 'later',
			label: 'p',
		});
		assert.equal(answered.deleteDone, undefined);
	}
	// A delete answer never carries moveDone.
	const deleted = nextSend({ state: queued(deleteCommit()), frames: [frame('a')], newRequestId });
	assert.equal(
		answerEdit(deleted.state, edited(deleted.send?.requestId ?? '')).moveDone,
		undefined,
	);
});

test('13n2: a target move is sent with targetNumber and position only, adopted unpreviewed', () => {
	const drop: EditCommit = {
		key: { frameId: 'a', sourceNumber: 3, documentVersion: 1 },
		field: 'move',
		tagName: 'p',
		targetNumber: 1,
		position: 'before',
		label: 'p#intro',
	};
	const sent = nextSend({ state: queued(drop), frames: [frame('a')], newRequestId });
	assert.deepEqual(sent.send, {
		type: 'artboard:edit',
		requestId: sent.state.inFlight?.requestId,
		frameId: 'a',
		sourceNumber: 3,
		hash: 'sha256:a0',
		field: 'move',
		tagName: 'p',
		targetNumber: 1,
		position: 'before',
	});
	const answered = answerEdit(sent.state, { ...edited(sent.send?.requestId ?? ''), movedTo: 1 });
	assert.equal(answered.adopt?.previewed, false);
	assert.deepEqual(answered.moveDone, {
		frameId: 'a',
		sourceNumber: 3,
		movedTo: 1,
		baseHash: 'sha256:a0',
		direction: undefined,
		label: 'p#intro',
	});
});

test('13n1: a refused move reloads no frame', () => {
	const sent = nextSend({ state: queued(moveCommit()), frames: [frame('a')], newRequestId });
	const refused = answerEdit(sent.state, {
		type: 'ui:error',
		requestId: sent.send?.requestId ?? '',
		message: 'There is no element to move past in that direction.',
	});
	assert.deepEqual(refused.reloadFrameIds, []);
	assert.equal(refused.state.error?.message, 'There is no element to move past in that direction.');
});

test('13n1: a move queued behind a text save of the same element sends after it, on its hash', () => {
	const text: EditCommit = {
		key: { frameId: 'a', sourceNumber: 3, documentVersion: 1 },
		field: 'text',
		value: 'New',
		liveText: 'Old',
	};
	const first = nextSend({ state: queued(text, moveCommit()), frames: [frame('a')], newRequestId });
	assert.equal(sentField(first.send), 'text');
	const answered = answerEdit(first.state, edited(first.send?.requestId ?? ''));
	// The text answer is adopted with its preview: the frame's document version stays.
	const second = nextSend({
		state: answered.state,
		frames: [frame('a', { hash: 'sha256:a1' })],
		newRequestId,
	});
	assert.equal(sentField(second.send), 'move');
	assert.equal(editSent(second.send)?.hash, 'sha256:a1');
});

test('an in-place text commit is sent as field inline with both run trees; its answer carries textDone', () => {
	const runs = ['Hi ', { src: 4, runs: ['there'] }];
	const liveRuns = ['Hello ', { src: 4, runs: ['there'] }];
	const inlineCommit: EditCommit = {
		key: { frameId: 'a', sourceNumber: 3, documentVersion: 1 },
		field: 'inline',
		runs,
		liveRuns,
	};
	for (const removed of [1, undefined]) {
		const sent = nextSend({ state: queued(inlineCommit), frames: [frame('a')], newRequestId });
		assert.deepEqual(sent.send, {
			type: 'artboard:edit',
			requestId: sent.state.inFlight?.requestId,
			frameId: 'a',
			sourceNumber: 3,
			hash: 'sha256:a0',
			field: 'inline',
			runs,
			liveRuns,
		});
		const answered = answerEdit(sent.state, {
			...edited(sent.send?.requestId ?? ''),
			...(removed === undefined ? {} : { removed }),
		});
		assert.deepEqual(answered.textDone, { frameId: 'a', sourceNumber: 3, removed: removed ?? 0 });
	}
	// Any other answer carries none.
	const style = nextSend({ state: queued(commit()), frames: [frame('a')], newRequestId });
	assert.equal(answerEdit(style.state, edited(style.send?.requestId ?? '')).textDone, undefined);
});
