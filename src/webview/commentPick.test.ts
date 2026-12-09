import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import {
	applyDropMessage,
	applyPickMessage,
	type ChromePick,
	chooseMode,
	clearPick,
	type CommentPickState,
	INITIAL_COMMENT_PICK,
	keepLiveFrames,
	pickCounts,
	pressedMode,
} from './commentPick';
import { type FrameMode, type PickEditFields } from './frame/frameMessages';

// Every FrameMode, by type: a new mode fails the type check here until the matrix covers it.
const MODES: Record<FrameMode, true> = { interact: true, comment: true, edit: true };
const FRAME_MODES = Object.keys(MODES) as FrameMode[];

const rect = { x: 1, y: 2, width: 3, height: 4 };
const pickFields = {
	selector: '.card:nth-of-type(3)',
	tagName: 'div',
	text: 'Card',
	rect,
	point: { x: 5, y: 6 },
	box: { width: 3, height: 4 },
	styles: { color: 'rgb(0, 0, 0)' },
	isPage: false,
	repost: false,
};
const pickIn = (frameId: string): ChromePick => ({
	frameId,
	sequence: 1,
	...pickFields,
});
const edit: PickEditFields = {
	sourceNumber: 3,
	sharedNumber: false,
	textState: 'plain',
	text: 'Card',
	style: null,
	computed: {},
};
const commenting = (overrides: Partial<CommentPickState> = {}): CommentPickState => ({
	mode: 'comment',
	hover: undefined,
	pick: undefined,
	drop: undefined,
	...overrides,
});

test('a reload clears only that frame and re-sends the current mode', () => {
	const state = commenting({ hover: { frameId: 'b', rect }, pick: pickIn('a') });
	const step = applyPickMessage({ state, frameId: 'a', message: { type: 'cd:ready' } });
	assert.equal(step.state.pick, undefined);
	assert.deepEqual(step.state.hover, { frameId: 'b', rect });
	assert.deepEqual(step.sends, [{ frameId: 'a', message: { type: 'cd:mode', mode: 'comment' } }]);
	// Another frame's reload keeps a's pick.
	const other = applyPickMessage({ state, frameId: 'b', message: { type: 'cd:ready' } });
	assert.equal(other.state.pick, state.pick);
	// Interact mode still answers cd:ready, with interact.
	const interact = applyPickMessage({
		state: INITIAL_COMMENT_PICK,
		frameId: 'a',
		message: { type: 'cd:ready' },
	});
	assert.deepEqual(interact.sends, [
		{ frameId: 'a', message: { type: 'cd:mode', mode: 'interact' } },
	]);
});

test('pickCounts: a pick counts only when its edit fields match the mode', () => {
	const hover = { type: 'cd:hover', rect } as const;
	const commentPick = { type: 'cd:pick', ...pickFields } as const;
	const editPick = { type: 'cd:pick', ...pickFields, edit } as const;
	const table: Array<[FrameMode, boolean, boolean, boolean]> = [
		// mode, hover, pick without edit, pick with edit
		['interact', false, false, false],
		['comment', true, true, false],
		['edit', true, false, true],
	];
	for (const [mode, hoverCounts, commentCounts, editCounts] of table) {
		assert.equal(pickCounts({ mode, message: hover }), hoverCounts, `${mode} hover`);
		assert.equal(pickCounts({ mode, message: commentPick }), commentCounts, `${mode} pick`);
		assert.equal(pickCounts({ mode, message: editPick }), editCounts, `${mode} edit pick`);
	}
});

test('Edit mode keeps hover and an edit pick, drops a pick without edit; Comment drops one with', () => {
	const editing = commenting({ mode: 'edit' });
	const hovered = applyPickMessage({
		state: editing,
		frameId: 'a',
		message: { type: 'cd:hover', rect },
	});
	assert.deepEqual(hovered.state.hover, { frameId: 'a', rect });
	const picked = applyPickMessage({
		state: editing,
		frameId: 'a',
		message: { type: 'cd:pick', ...pickFields, edit },
	});
	assert.deepEqual(picked.state.pick, { frameId: 'a', sequence: 1, ...pickFields, edit });
	// A Comment-mode pick still in flight after the switch to Edit mode, and the reverse.
	const stale = applyPickMessage({
		state: editing,
		frameId: 'a',
		message: { type: 'cd:pick', ...pickFields },
	});
	assert.equal(stale.state, editing);
	assert.deepEqual(stale.sends, []);
	const forged = applyPickMessage({
		state: commenting(),
		frameId: 'a',
		message: { type: 'cd:pick', ...pickFields, edit },
	});
	assert.equal(forged.state.pick, undefined);
	assert.deepEqual(forged.sends, []);
	// The previous frame forgets its path with the current mode.
	const other = applyPickMessage({
		state: picked.state,
		frameId: 'b',
		message: { type: 'cd:pick', ...pickFields, edit },
	});
	assert.deepEqual(other.sends, [{ frameId: 'a', message: { type: 'cd:mode', mode: 'edit' } }]);
	// A reload in Edit mode re-sends edit.
	assert.deepEqual(
		applyPickMessage({ state: picked.state, frameId: 'a', message: { type: 'cd:ready' } }).sends,
		[{ frameId: 'a', message: { type: 'cd:mode', mode: 'edit' } }],
	);
});

test('a null hover from another frame does not clear the current hover', () => {
	const state = commenting({ hover: { frameId: 'b', rect } });
	const fromA = applyPickMessage({
		state,
		frameId: 'a',
		message: { type: 'cd:hover', rect: null },
	});
	assert.deepEqual(fromA.state.hover, { frameId: 'b', rect });
	const fromB = applyPickMessage({
		state,
		frameId: 'b',
		message: { type: 'cd:hover', rect: null },
	});
	assert.equal(fromB.state.hover, undefined);
});

test('picking in another frame resets the old frame; re-picking the same frame sends nothing', () => {
	const state = commenting({ pick: pickIn('a') });
	const fields = { ...pickFields, selector: null, tagName: 'p', rect: null };
	const message = { type: 'cd:pick', ...fields } as const;
	const other = applyPickMessage({ state, frameId: 'b', message });
	assert.deepEqual(other.sends, [{ frameId: 'a', message: { type: 'cd:mode', mode: 'comment' } }]);
	// A null rect keeps the chip: the pick is stored, only the outline is gone. A null selector
	// is stored as is.
	assert.deepEqual(other.state.pick, { frameId: 'b', sequence: 2, ...fields });
	// The sequence counts picks, so the chrome can re-announce two equal picks in a row.
	assert.equal(
		applyPickMessage({ state: other.state, frameId: 'b', message }).state.pick?.sequence,
		3,
	);
	assert.deepEqual(applyPickMessage({ state, frameId: 'a', message }).sends, []);
});

test('a re-post moves only a pick chrome still holds for that frame', () => {
	const message = {
		type: 'cd:pick',
		...pickFields,
		repost: true,
		rect: { ...rect, y: 9 },
	} as const;
	// No pick (the draft closed and clearPick dropped it): the in-flight re-post changes nothing.
	const cleared = commenting();
	const afterClose = applyPickMessage({ state: cleared, frameId: 'a', message });
	assert.equal(afterClose.state, cleared);
	assert.deepEqual(afterClose.sends, []);
	// Another frame holds the pick: a re-post never moves it.
	const elsewhere = commenting({ pick: pickIn('b') });
	assert.equal(applyPickMessage({ state: elsewhere, frameId: 'a', message }).state, elsewhere);
	// The same frame: the rect follows.
	const same = applyPickMessage({
		state: commenting({ pick: pickIn('a') }),
		frameId: 'a',
		message,
	});
	assert.deepEqual(same.state.pick?.rect, { ...rect, y: 9 });
});

test('a re-post keeps the pick sequence, so the toolbar does not re-announce it', () => {
	const held = commenting({ pick: { ...pickIn('a'), sequence: 4 } });
	const reposted = applyPickMessage({
		state: held,
		frameId: 'a',
		message: { type: 'cd:pick', ...pickFields, repost: true, text: 'Edited' },
	});
	assert.equal(reposted.state.pick?.sequence, 4);
	assert.equal(reposted.state.pick?.text, 'Edited');
	const clicked = applyPickMessage({
		state: held,
		frameId: 'a',
		message: { type: 'cd:pick', ...pickFields },
	});
	assert.equal(clicked.state.pick?.sequence, 5);
});

test('choosing a mode forgets hover and pick and tells every frame', () => {
	const step = chooseMode({ mode: 'edit', frameIds: ['a', 'b'] });
	assert.deepEqual(step.state, {
		mode: 'edit',
		hover: undefined,
		pick: undefined,
		drop: undefined,
	});
	assert.deepEqual(step.sends, [
		{ frameId: 'a', message: { type: 'cd:mode', mode: 'edit' } },
		{ frameId: 'b', message: { type: 'cd:mode', mode: 'edit' } },
	]);
});

test('pressing the active mode returns to Interact; any other press chooses that mode', () => {
	for (const current of FRAME_MODES) {
		for (const pressed of FRAME_MODES) {
			assert.equal(
				pressedMode(current, pressed),
				pressed === current ? 'interact' : pressed,
				`${current} + ${pressed}`,
			);
		}
	}
});

test('frames leaving the stage take their hover and pick; an empty stage leaves Comment or Edit mode', () => {
	const state = commenting({ hover: { frameId: 'gone', rect }, pick: pickIn('kept') });
	const kept = keepLiveFrames({ state, liveFrameIds: new Set(['kept']) });
	assert.deepEqual(kept, {
		mode: 'comment',
		hover: undefined,
		pick: pickIn('kept'),
		drop: undefined,
	});
	assert.deepEqual(keepLiveFrames({ state, liveFrameIds: new Set() }), INITIAL_COMMENT_PICK);
	assert.deepEqual(
		keepLiveFrames({ state: commenting({ mode: 'edit' }), liveFrameIds: new Set() }),
		INITIAL_COMMENT_PICK,
	);
});

test('clearPick drops the pick and resets only the picked frame', () => {
	const step = clearPick(commenting({ hover: { frameId: 'b', rect }, pick: pickIn('a') }));
	assert.equal(step.state.pick, undefined);
	assert.deepEqual(step.state.hover, { frameId: 'b', rect });
	assert.deepEqual(step.sends, [{ frameId: 'a', message: { type: 'cd:mode', mode: 'comment' } }]);
	assert.deepEqual(clearPick(commenting()).sends, []);
});

test('13n2: the drop line is set in Edit mode and cleared by each rule', () => {
	const editing = commenting({ mode: 'edit' });
	const indicator = (line: typeof rect | null) =>
		({ type: 'cd:drop-indicator', rect: line, refused: false }) as const;
	const shown = applyDropMessage({ state: editing, frameId: 'a', message: indicator(rect) });
	assert.deepEqual(shown.drop, { frameId: 'a', rect });
	// Not outside Edit mode.
	for (const mode of ['interact', 'comment'] as const) {
		const other = commenting({ mode });
		assert.equal(applyDropMessage({ state: other, frameId: 'a', message: indicator(rect) }), other);
	}
	// A null rect clears that frame's line only.
	assert.equal(
		applyDropMessage({ state: shown, frameId: 'a', message: indicator(null) }).drop,
		undefined,
	);
	assert.equal(applyDropMessage({ state: shown, frameId: 'b', message: indicator(null) }), shown);
	// That frame's cd:drop clears it.
	const drop = { type: 'cd:drop', sourceNumber: 3, targetNumber: 1, position: 'before' } as const;
	assert.equal(applyDropMessage({ state: shown, frameId: 'a', message: drop }).drop, undefined);
	assert.equal(applyDropMessage({ state: shown, frameId: 'b', message: drop }), shown);
	// That frame's cd:ready, a mode change and the frame leaving clear it.
	const ready = { type: 'cd:ready' } as const;
	assert.equal(
		applyPickMessage({ state: shown, frameId: 'a', message: ready }).state.drop,
		undefined,
	);
	assert.deepEqual(
		applyPickMessage({ state: shown, frameId: 'b', message: ready }).state.drop,
		shown.drop,
	);
	assert.equal(chooseMode({ mode: 'interact', frameIds: ['a'] }).state.drop, undefined);
	assert.equal(keepLiveFrames({ state: shown, liveFrameIds: new Set(['b']) }).drop, undefined);
	assert.deepEqual(keepLiveFrames({ state: shown, liveFrameIds: new Set(['a']) }).drop, shown.drop);
});

test('F-481: an Edit hover from another frame ends the pick frame drag and clears the line', () => {
	const dragging = commenting({
		mode: 'edit',
		pick: { ...pickIn('a'), edit },
		drop: { frameId: 'a', rect },
	});
	for (const hoverRect of [rect, null]) {
		const fromB = applyPickMessage({
			state: dragging,
			frameId: 'b',
			message: { type: 'cd:hover', rect: hoverRect },
		});
		assert.deepEqual(fromB.sends, [{ frameId: 'a', message: { type: 'cd:drop-release' } }]);
		assert.equal(fromB.state.drop, undefined);
	}
	// The pick's own frame, or Comment mode, sends nothing and keeps the line.
	const fromA = applyPickMessage({
		state: dragging,
		frameId: 'a',
		message: { type: 'cd:hover', rect },
	});
	assert.deepEqual(fromA.sends, []);
	assert.deepEqual(fromA.state.drop, dragging.drop);
	const comment = applyPickMessage({
		state: commenting({ pick: pickIn('a') }),
		frameId: 'b',
		message: { type: 'cd:hover', rect },
	});
	assert.deepEqual(comment.sends, []);
});
