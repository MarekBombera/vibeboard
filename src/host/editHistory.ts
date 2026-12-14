import { MAX_HISTORY_STEPS } from '../disk/layout';
import type { HistoryStep } from '../webview/hostMessages';

// Undo / redo for the panel's own writes: one stack per frame shared by Edit-mode HTML writes and
// frame placements (moves, resizes), in extension memory for the panel session, never on disk.
// ponytail: up to 40 whole files per frame (20 html changes, each a before and an after), each at
// most MAX_POSTED_ARTBOARD_HTML_CHARS, and no cap on frames. Upgrade path: per-element inverses,
// or a global byte budget that evicts the oldest changes.

// hash = hashHtml(html): sha256: plus lowercase hex.
export type HistoryEntry = { html: string; hash: string };

export type Placement = { x: number; y: number; width: number };

// One change on one axis. Undo writes `before`, redo `after`.
export type HistoryChange =
	| { kind: 'html'; before: HistoryEntry; after: HistoryEntry }
	| { kind: 'place'; before: Placement; after: Placement };

type ChangeKind = HistoryChange['kind'];

// undo.length + redo.length ≤ MAX_HISTORY_STEPS: a change grows undo by one (capped) and empties
// redo; a step moves the top change between them. The top of each list is its last element.
type FrameHistory = {
	undo: readonly HistoryChange[];
	redo: readonly HistoryChange[];
};

export type HistoryFlags = { canUndo: boolean; canRedo: boolean };

// One frame's history on one page: the same frame id on two pages is two histories.
export type HistoryKey = { pageId: string; frameId: string };

// A page id has no '/' (PAGE_ID_PATTERN), so the first one splits the key unambiguously.
const keyText = ({ pageId, frameId }: HistoryKey): string => `${pageId}/${frameId}`;

const histories = new Map<string, FrameHistory>();

// Bumped by every clear: a request that read the epoch before its awaited write records nothing
// once the panel closed or the folders changed meanwhile.
let epoch = 0;

export const historyEpoch = (): number => epoch;

const samePlacement = (left: Placement, right: Placement): boolean =>
	left.x === right.x && left.y === right.y && left.width === right.width;

type HtmlChange = Extract<HistoryChange, { kind: 'html' }>;

type PlaceChange = Extract<HistoryChange, { kind: 'place' }>;

const isHtml = (change: HistoryChange): change is HtmlChange => change.kind === 'html';

const isPlace = (change: HistoryChange): change is PlaceChange => change.kind === 'place';

// An axis is held while a change of its kind sits in either list. Its current value is what the
// last write or step left on disk: the newest undo change's after, else the next redo's before.
const htmlCurrent = (history: FrameHistory): HistoryEntry | undefined =>
	history.undo.filter(isHtml).at(-1)?.after ?? history.redo.filter(isHtml).at(-1)?.before;

const placeCurrent = (history: FrameHistory): Placement | undefined =>
	history.undo.filter(isPlace).at(-1)?.after ?? history.redo.filter(isPlace).at(-1)?.before;

const setHistory = (key: HistoryKey, history: FrameHistory): void => {
	if (history.undo.length === 0 && history.redo.length === 0) {
		histories.delete(keyText(key));
	} else {
		histories.set(keyText(key), history);
	}
};

// Drops one axis's changes and keeps the other axis's in their order: the axes are independent.
const withoutAxis = (history: FrameHistory, kind: ChangeKind): FrameHistory => ({
	undo: history.undo.filter((change) => change.kind !== kind),
	redo: history.redo.filter((change) => change.kind !== kind),
});

export const forgetAxis = (key: HistoryKey, kind: ChangeKind): void => {
	const history = histories.get(keyText(key));
	if (history !== undefined) {
		setHistory(key, withoutAxis(history, kind));
	}
};

// True when the axis is not held, or its current value is the change's before.
const startsAtCurrent = (history: FrameHistory, change: HistoryChange): boolean => {
	if (change.kind === 'html') {
		const current = htmlCurrent(history);
		return current === undefined || current.hash === change.before.hash;
	}
	const current = placeCurrent(history);
	return current === undefined || samePlacement(current, change.before);
};

// A new change: when its axis is held at another value than the change's before, that axis's
// changes no longer describe disk and are dropped first.
const pushChange = ({
	key,
	change,
	requestEpoch,
}: {
	key: HistoryKey;
	change: HistoryChange;
	requestEpoch: number;
}): void => {
	if (requestEpoch !== epoch) {
		return;
	}
	const stored = histories.get(keyText(key)) ?? { undo: [], redo: [] };
	const history = startsAtCurrent(stored, change) ? stored : withoutAxis(stored, change.kind);
	setHistory(key, {
		undo: [...history.undo, change].slice(-MAX_HISTORY_STEPS),
		redo: [],
	});
};

// One written edit: base = the disk file it replaced, next = the file written.
export const recordEdit = ({
	pageId,
	frameId,
	base,
	next,
	epoch: requestEpoch,
}: HistoryKey & {
	base: HistoryEntry;
	next: HistoryEntry;
	epoch: number;
}): void => {
	pushChange({
		key: { pageId, frameId },
		change: { kind: 'html', before: base, after: next },
		requestEpoch,
	});
};

// One written frame:place: before = its checked base, after = the placement as stored.
export const recordPlace = ({
	pageId,
	frameId,
	before,
	after,
	epoch: requestEpoch,
}: HistoryKey & {
	before: Placement;
	after: Placement;
	epoch: number;
}): void => {
	pushChange({
		key: { pageId, frameId },
		change: { kind: 'place', before, after },
		requestEpoch,
	});
};

// The change a step would apply: undo writes its before, redo its after.
export const historyStepTarget = ({
	pageId,
	frameId,
	step,
}: HistoryKey & {
	step: HistoryStep;
}): HistoryChange | undefined => {
	const history = histories.get(keyText({ pageId, frameId }));
	return (step === 'undo' ? history?.undo : history?.redo)?.at(-1);
};

// After a step's checked write succeeded. If the top change is no longer the one written (the
// history changed meanwhile): an undone change still on the undo list sits under a newer change
// of the other axis (a frame:place is not in the chrome's one-in-flight queue), so it is dropped,
// as a new change ends redo; otherwise that axis no longer describes disk and is forgotten.
// ponytail: a redo under a newer change (its redo list was cleared) forgets the whole axis, though
// disk holds the redone change's after. Lossy, never inconsistent. Upgrade path: push the redone
// change under the newer one on undo.
export const recordStep = ({
	pageId,
	frameId,
	step,
	change,
	epoch: requestEpoch,
}: HistoryKey & {
	step: HistoryStep;
	change: HistoryChange;
	epoch: number;
}): void => {
	const key = { pageId, frameId };
	const history = histories.get(keyText(key));
	if (requestEpoch !== epoch || history === undefined) {
		return;
	}
	const from = step === 'undo' ? history.undo : history.redo;
	if (from.at(-1) !== change) {
		setHistory(
			key,
			step === 'undo' && from.includes(change)
				? { ...history, undo: from.filter((held) => held !== change) }
				: withoutAxis(history, change.kind),
		);
		return;
	}
	const rest = from.slice(0, -1);
	setHistory(
		key,
		step === 'undo'
			? { undo: rest, redo: [...history.redo, change] }
			: { undo: [...history.undo, change], redo: rest },
	);
};

export const forgetHistory = (key: HistoryKey): void => {
	histories.delete(keyText(key));
};

// A deleted page: every history whose key's page part is exactly pageId (page-1 never matches
// page-10).
// ponytail: an artboard:edit on that page whose write finished just before the delete can record
// after this forget and leave one orphan history (ids are never reused, so it only holds memory
// until the panel closes). Upgrade path: bump a per-page epoch.
export const forgetPageHistories = (pageId: string): void => {
	for (const key of histories.keys()) {
		if (key.slice(0, key.indexOf('/')) === pageId) {
			histories.delete(key);
		}
	}
};

// The outside-change rule, per posted frame and per held axis: a value the axis holds (its
// current, or any of its changes' before / after) is its own write or a refresh that read disk
// before it; any other value, hash '' (unreadable) included, is a change from elsewhere and
// forgets that axis. Frames not listed, and every other page's histories, are left alone.
// ponytail: an outside write that recreates exactly a held state (an editor undo in the .html, a
// git checkout, an Agent move back) is caught only by the next step's checked write, which then
// forgets that axis. Upgrade path: store each change's generation; a held value at a newer
// generation is outside.
export const keepUnchangedHistories = ({
	pageId,
	frames,
}: {
	pageId: string;
	frames: ReadonlyArray<{ id: string; hash: string } & Placement>;
}): void => {
	for (const frame of frames) {
		const key = { pageId, frameId: frame.id };
		let history = histories.get(keyText(key));
		if (history === undefined) {
			continue;
		}
		const changes = [...history.undo, ...history.redo];
		const htmlHeld = changes
			.filter(isHtml)
			.flatMap((change) => [change.before.hash, change.after.hash]);
		if (htmlHeld.length > 0 && !htmlHeld.includes(frame.hash)) {
			history = withoutAxis(history, 'html');
		}
		const placeHeld = changes.filter(isPlace).flatMap((change) => [change.before, change.after]);
		if (placeHeld.length > 0 && !placeHeld.some((held) => samePlacement(held, frame))) {
			history = withoutAxis(history, 'place');
		}
		setHistory(key, history);
	}
};

// Panel closed or workspace folders changed.
export const clearEditHistories = (): void => {
	histories.clear();
	epoch += 1;
};

export const historyFlags = (key: HistoryKey): HistoryFlags => {
	const history = histories.get(keyText(key));
	return {
		canUndo: history !== undefined && history.undo.length > 0,
		canRedo: history !== undefined && history.redo.length > 0,
	};
};
