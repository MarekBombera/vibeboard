import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { beforeEach, test } from 'vite-plus/test';

import { hashHtml } from '../disk/hash';
import { MAX_HISTORY_STEPS } from '../disk/layout';
import {
	type HistoryEntry,
	type HistoryKey,
	type HistoryChange,
	clearEditHistories,
	forgetHistory,
	forgetPageHistories,
	historyEpoch,
	historyFlags,
	historyStepTarget,
	keepUnchangedHistories,
	type Placement,
	forgetAxis,
	recordEdit,
	recordPlace,
	recordStep,
} from './editHistory';

const FRAME = 'hero';

const PAGE_A = 'page-1';

const PAGE_B = 'page-2';

const key = (frameId = FRAME, pageId = PAGE_A): HistoryKey => ({ pageId, frameId });

const entry = (html: string): HistoryEntry => ({ html, hash: hashHtml(html) });

const page = (index: number): HistoryEntry => entry(`<p>${index}</p>`);

const edit = (base: HistoryEntry, next: HistoryEntry, at = key()): void => {
	recordEdit({ ...at, base, next, epoch: historyEpoch() });
};

const AT: Placement = { x: 0, y: 0, width: 400 };

const place = (before: Placement, after: Placement, at = key()): void => {
	recordPlace({ ...at, before, after, epoch: historyEpoch() });
};

// A posted frame: its hash and placement.
const posted = (hash: string, placement: Placement = AT, id = FRAME) => ({
	id,
	hash,
	...placement,
});

// What a step writes (undo: the change's before; redo: its after).
const written = (change: HistoryChange, stepName: 'undo' | 'redo'): HistoryEntry | Placement =>
	stepName === 'undo' ? change.before : change.after;

// What a step writes, then the record after its write succeeded.
const step = (stepName: 'undo' | 'redo', at = key()): HistoryEntry | Placement | undefined => {
	const change = historyStepTarget({ ...at, step: stepName });
	if (change === undefined) {
		return undefined;
	}
	recordStep({ ...at, step: stepName, change, epoch: historyEpoch() });
	return written(change, stepName);
};

beforeEach(() => {
	clearEditHistories();
});

test('a first edit starts a history whose undo is the base', () => {
	edit(page(0), page(1));
	assert.deepEqual(historyFlags(key()), { canUndo: true, canRedo: false });
	assert.deepEqual(historyStepTarget({ ...key(), step: 'undo' }), {
		kind: 'html',
		before: page(0),
		after: page(1),
	});
	assert.equal(historyStepTarget({ ...key(), step: 'redo' }), undefined);
});

test('a chained edit pushes the current copy; another base starts fresh', () => {
	edit(page(0), page(1));
	edit(page(1), page(2));
	assert.deepEqual(step('undo'), page(1));
	assert.deepEqual(step('undo'), page(0));
	assert.equal(step('undo'), undefined);

	clearEditHistories();
	edit(page(0), page(1));
	edit(page(7), page(8));
	assert.deepEqual(step('undo'), page(7));
	assert.equal(step('undo'), undefined);
});

test('21 chained edits keep 20 undo steps and drop the very first base', () => {
	for (let index = 0; index <= MAX_HISTORY_STEPS; index += 1) {
		edit(page(index), page(index + 1));
	}
	const undone: (HistoryEntry | Placement)[] = [];
	for (let target = step('undo'); target !== undefined; target = step('undo')) {
		undone.push(target);
	}
	assert.equal(undone.length, MAX_HISTORY_STEPS);
	assert.deepEqual(undone.at(-1), page(1));
});

test('undo then redo move one entry each way; a new edit empties redo', () => {
	edit(page(0), page(1));
	assert.deepEqual(step('undo'), page(0));
	assert.deepEqual(historyFlags(key()), { canUndo: false, canRedo: true });
	assert.deepEqual(step('redo'), page(1));
	assert.deepEqual(historyFlags(key()), { canUndo: true, canRedo: false });
	assert.deepEqual(step('undo'), page(0));
	edit(page(0), page(2));
	assert.deepEqual(historyFlags(key()), { canUndo: true, canRedo: false });
	assert.deepEqual(step('undo'), page(0));
});

test('recordStep forgets the axis of a change no longer on top, and never creates one', () => {
	place(AT, { ...AT, x: 8 });
	edit(page(0), page(1));
	const stale: HistoryChange = { kind: 'html', before: page(0), after: page(1) };
	recordStep({ ...key(), step: 'undo', change: stale, epoch: historyEpoch() });
	assert.equal(historyStepTarget({ ...key(), step: 'undo' })?.kind, 'place');
	assert.deepEqual(historyFlags(key()), { canUndo: true, canRedo: false });

	recordStep({ ...key('other'), step: 'redo', change: stale, epoch: historyEpoch() });
	assert.equal(historyStepTarget({ ...key('other'), step: 'undo' }), undefined);
});

test('an undo under a newer change of the other axis drops only that change', () => {
	edit(page(0), page(1));
	edit(page(1), page(2));
	const undone = historyStepTarget({ ...key(), step: 'undo' });
	assert.ok(undone !== undefined);
	// A frame:place landed while the html undo's write (to page 1) was in flight.
	place(AT, { ...AT, x: 8 });
	recordStep({ ...key(), step: 'undo', change: undone, epoch: historyEpoch() });
	assert.deepEqual(step('undo'), AT);
	// The older html change still matches disk, so it stays.
	assert.deepEqual(step('undo'), page(0));
	assert.equal(step('undo'), undefined);
});

test('an edit over another base drops only the html changes', () => {
	place(AT, { ...AT, x: 8 });
	edit(page(0), page(1));
	edit(page(7), page(8));
	assert.deepEqual(step('undo'), page(7));
	assert.deepEqual(step('undo'), AT);
	assert.equal(step('undo'), undefined);
});

test('a clear between reading the epoch and recording leaves the store empty', () => {
	const staleEpoch = historyEpoch();
	clearEditHistories();
	recordEdit({ ...key(), base: page(0), next: page(1), epoch: staleEpoch });
	assert.deepEqual(historyFlags(key()), { canUndo: false, canRedo: false });

	edit(page(0), page(1));
	const target = historyStepTarget({ ...key(), step: 'undo' });
	assert.ok(target !== undefined);
	const stepEpoch = historyEpoch();
	clearEditHistories();
	recordStep({ ...key(), step: 'undo', change: target, epoch: stepEpoch });
	assert.deepEqual(historyFlags(key()), { canUndo: false, canRedo: false });
});

test('keepUnchangedHistories keeps held hashes and forgets any other', () => {
	edit(page(0), page(1));
	edit(page(1), page(2));
	step('undo');
	// current page(1), undo [page(0)], redo [page(2)]
	for (const held of [page(0), page(1), page(2)]) {
		keepUnchangedHistories({ pageId: PAGE_A, frames: [posted(held.hash)] });
		assert.deepEqual(historyFlags(key()), { canUndo: true, canRedo: true });
	}
	edit(page(5), page(6), key('other'));
	keepUnchangedHistories({ pageId: PAGE_A, frames: [posted('', AT, 'untracked')] });
	assert.equal(historyFlags(key('other')).canUndo, true);

	keepUnchangedHistories({ pageId: PAGE_A, frames: [posted(page(9).hash)] });
	assert.deepEqual(historyFlags(key()), { canUndo: false, canRedo: false });
	keepUnchangedHistories({ pageId: PAGE_A, frames: [posted('', AT, 'other')] });
	assert.deepEqual(historyFlags(key('other')), { canUndo: false, canRedo: false });
});

test('forgetHistory drops one frame; clearEditHistories drops all', () => {
	edit(page(0), page(1));
	edit(page(0), page(1), key('other'));
	forgetHistory(key());
	assert.equal(historyFlags(key()).canUndo, false);
	assert.equal(historyFlags(key('other')).canUndo, true);
	clearEditHistories();
	assert.deepEqual(historyFlags(key('other')), { canUndo: false, canRedo: false });
	assert.deepEqual(historyFlags(key('never-edited')), { canUndo: false, canRedo: false });
});

test("forgetPageHistories drops every frame of that page only, never page-10's or page-2's", () => {
	edit(page(0), page(1), key(FRAME, 'page-1'));
	edit(page(0), page(1), key('other', 'page-1'));
	edit(page(0), page(1), key(FRAME, 'page-10'));
	edit(page(0), page(1), key(FRAME, 'page-2'));
	forgetPageHistories('page-1');
	assert.equal(historyFlags(key(FRAME, 'page-1')).canUndo, false);
	assert.equal(historyFlags(key('other', 'page-1')).canUndo, false);
	assert.equal(historyFlags(key(FRAME, 'page-10')).canUndo, true);
	assert.equal(historyFlags(key(FRAME, 'page-2')).canUndo, true);
});

test('the same frame id on two pages keeps two independent histories', () => {
	edit(page(0), page(1));
	edit(page(5), page(6), key(FRAME, PAGE_B));
	assert.deepEqual(step('undo', key(FRAME, PAGE_B)), page(5));
	assert.deepEqual(historyFlags(key(FRAME, PAGE_B)), { canUndo: false, canRedo: true });
	assert.deepEqual(historyFlags(key()), { canUndo: true, canRedo: false });
	forgetHistory(key(FRAME, PAGE_B));
	assert.deepEqual(step('undo'), page(0));
});

test("a snapshot of page B neither forgets nor reads page A's history", () => {
	edit(page(0), page(1));
	// B posts the same frame id with a hash A's history does not hold.
	keepUnchangedHistories({ pageId: PAGE_B, frames: [posted(page(9).hash)] });
	assert.deepEqual(historyFlags(key()), { canUndo: true, canRedo: false });
	assert.deepEqual(historyFlags(key(FRAME, PAGE_B)), { canUndo: false, canRedo: false });
});

test("A's history survives an A → B → A round trip when A's hashes are unchanged", () => {
	edit(page(0), page(1));
	keepUnchangedHistories({ pageId: PAGE_A, frames: [posted(page(1).hash)] });
	keepUnchangedHistories({ pageId: PAGE_B, frames: [posted(page(7).hash)] });
	keepUnchangedHistories({ pageId: PAGE_A, frames: [posted(page(1).hash)] });
	assert.deepEqual(step('undo'), page(0));
});

test('random edit / undo / redo sequences keep the cap and round-trip', () => {
	fc.assert(
		fc.property(fc.array(fc.constantFrom('edit', 'undo', 'redo'), { maxLength: 80 }), (actions) => {
			clearEditHistories();
			let disk = page(0);
			let fresh = 1;
			let undoCount = 0;
			let redoCount = 0;
			for (const action of actions) {
				if (action === 'edit') {
					// Every edit writes fresh, unique bytes, so no step is vacuous.
					const next = page(fresh);
					fresh += 1;
					edit(disk, next);
					disk = next;
					undoCount = Math.min(undoCount + 1, MAX_HISTORY_STEPS);
					redoCount = 0;
				} else {
					const target = step(action) as HistoryEntry | undefined;
					if (target !== undefined) {
						const before = disk;
						disk = target;
						if (action === 'undo') {
							undoCount -= 1;
							redoCount += 1;
							// An undo followed by a redo returns the same current hash.
							assert.deepEqual(step('redo'), before);
							assert.deepEqual(step('undo'), target);
						} else {
							undoCount += 1;
							redoCount -= 1;
						}
					}
				}
				const flags = historyFlags(key());
				assert.equal(flags.canUndo, undoCount > 0);
				assert.equal(flags.canRedo, redoCount > 0);
				assert.ok(undoCount + redoCount <= MAX_HISTORY_STEPS);
				const top = historyStepTarget({ ...key(), step: 'undo' });
				assert.equal(top?.kind === 'html' ? top.after.hash : disk.hash, disk.hash);
			}
		}),
	);
});

const moved = (x: number, width = AT.width): Placement => ({ x, y: 0, width });

test('html edits and placements share one stack: undo newest first, redo forward', () => {
	edit(page(0), page(1));
	place(AT, moved(40));
	place(moved(40), moved(40, 600));
	assert.deepEqual(step('undo'), moved(40));
	assert.deepEqual(step('undo'), AT);
	assert.deepEqual(step('undo'), page(0));
	assert.equal(step('undo'), undefined);
	assert.deepEqual(step('redo'), page(1));
	assert.deepEqual(step('redo'), moved(40));
	assert.deepEqual(step('redo'), moved(40, 600));
	assert.deepEqual(historyFlags(key()), { canUndo: true, canRedo: false });
});

test('a new change of either kind empties redo; the cap counts both kinds', () => {
	edit(page(0), page(1));
	step('undo');
	place(AT, moved(8));
	assert.deepEqual(historyFlags(key()), { canUndo: true, canRedo: false });

	clearEditHistories();
	edit(page(0), page(1));
	for (let index = 0; index < MAX_HISTORY_STEPS; index += 1) {
		place(moved(index * 8), moved((index + 1) * 8));
	}
	// The html change was evicted, so the html axis is no longer held: any hash keeps the rest.
	keepUnchangedHistories({ pageId: PAGE_A, frames: [posted(page(9).hash, moved(160))] });
	let count = 0;
	for (let target = step('undo'); target !== undefined; target = step('undo')) {
		count += 1;
		assert.ok(!('hash' in target));
	}
	assert.equal(count, MAX_HISTORY_STEPS);
});

test('recordPlace over another base drops only the place changes', () => {
	edit(page(0), page(1));
	place(AT, moved(8));
	place(moved(100), moved(108));
	assert.deepEqual(step('undo'), moved(100));
	assert.deepEqual(step('undo'), page(0));
	assert.equal(step('undo'), undefined);
});

test('the outside rule forgets per axis, and an axis it does not hold is ignored', () => {
	place(AT, moved(8));
	// A place-only history survives any hash.
	keepUnchangedHistories({ pageId: PAGE_A, frames: [posted(page(9).hash, moved(8))] });
	assert.equal(historyFlags(key()).canUndo, true);
	// The pre-write placement (a refresh that read disk before the write) is held.
	keepUnchangedHistories({ pageId: PAGE_A, frames: [posted(page(9).hash, AT)] });
	assert.equal(historyFlags(key()).canUndo, true);

	edit(page(0), page(1));
	// An outside move forgets only the place change.
	keepUnchangedHistories({ pageId: PAGE_A, frames: [posted(page(1).hash, moved(300))] });
	assert.equal(historyStepTarget({ ...key(), step: 'undo' })?.kind, 'html');
	assert.deepEqual(step('undo'), page(0));
	assert.equal(step('undo'), undefined);

	clearEditHistories();
	edit(page(0), page(1));
	place(AT, moved(8));
	// An outside html write forgets only the html change; an html-only axis ignores placement.
	keepUnchangedHistories({ pageId: PAGE_A, frames: [posted(page(9).hash, moved(8))] });
	assert.deepEqual(step('undo'), AT);
	assert.equal(step('undo'), undefined);
});

test('forgetAxis keeps the other axis in order; an empty history is deleted', () => {
	edit(page(0), page(1));
	place(AT, moved(8));
	edit(page(1), page(2));
	forgetAxis(key(), 'html');
	assert.deepEqual(step('undo'), AT);
	assert.equal(step('undo'), undefined);
	forgetAxis(key(), 'place');
	assert.deepEqual(historyFlags(key()), { canUndo: false, canRedo: false });
});
