import type { FrameRect } from './frame/frameMessages';
import type { FrameGesture } from './frameGesture';
import type { ArtboardEditedMessage, PostedCanvasFrame } from './hostMessages';
import type { SavedFrameHeight, SavedFrameHeights } from './savedState';
import {
	type ChromeFrame,
	type FrameHeightGuard,
	frameRectToScreen,
	nextFrameHeight,
	PROVISIONAL_FRAME_HEIGHT,
	type StageView,
} from './stageGeometry';

// generation: sent with comment:create for the pick check. html: the latest known tagged copy,
// posted or adopted from an edit answer.
export type StageFrame = Pick<
	PostedCanvasFrame,
	'id' | 'label' | 'x' | 'y' | 'width' | 'generation' | 'hash' | 'canUndo' | 'canRedo' | 'html'
> & {
	height: number;
	// False until the first cd:frame-height of this record: measuredHeight is still the seed or
	// PROVISIONAL_FRAME_HEIGHT, and Stage keeps the iframe concealed.
	heightReported: boolean;
	kind: 'tile' | 'iframe';
	// Read only while kind is 'tile'.
	tileKind: 'empty' | 'error';
	tileText: string;
	// What the iframe was built from; Frame's blob effect reads only these two, so adopting an
	// edit answer never reloads. The version bumps on every reload.
	documentHtml: string;
	documentVersion: number;
};

export type FrameRecord = StageFrame & {
	// Bases of the user's own adopted saves since the last outside change.
	replacedHashes: readonly string[];
	group: string | undefined;
	// Measured iframe height, or until heightReported its seed or PROVISIONAL_FRAME_HEIGHT; the
	// wrapper uses TILE_HEIGHT while kind is 'tile'.
	measuredHeight: number;
	// The disk hash measuredHeight belongs to ('' for PROVISIONAL_FRAME_HEIGHT): only a height of
	// the current content is saved, so an edit that keeps the height still re-saves it.
	measuredHash: string;
	// The width measuredHeight was measured (or seeded) at, saved with it.
	measuredWidth: number;
	guard: FrameHeightGuard;
};

const TILE_HEIGHT = 160;
const EMPTY_ARTBOARD_COPY = "This frame's file is empty.";
const RENDER_ERROR_COPY = 'Could not render this frame.';

const resetGuard = (): FrameHeightGuard => ({ lastGrowth: 0, frozen: false });

// The seed only for the content and width it was measured at. ponytail: a document sized by its
// viewport (`html, body { height: 100% }`) never reports smaller than its frame, so after a shrink
// while the panel is open (an Agent edit, an undo of a growth, a refused edit's reload, a live
// draft preview discarded by a tab switch, a width resize in the panel) its taller height is
// re-measured and saved, and sticks across remounts; before seeding, a remount restarted at 800.
// Upgrade: a runtime height that does not depend on the viewport.
// Within 1 px: the runtime reports an integer clientWidth, while a width resized at a zoom may be
// fractional on disk; a sub-pixel difference changes no layout that matters.
const seedFor = (
	entry: PostedCanvasFrame,
	seed: SavedFrameHeight | undefined,
): number | undefined =>
	seed?.hash === entry.hash && Math.abs(seed.width - entry.width) < 1 ? seed.height : undefined;

const newRecord = (entry: PostedCanvasFrame, seedHeight: number | undefined): FrameRecord => ({
	id: entry.id,
	label: entry.label,
	x: entry.x,
	y: entry.y,
	width: entry.width,
	group: entry.group,
	generation: entry.generation,
	hash: '',
	canUndo: false,
	canRedo: false,
	height: TILE_HEIGHT,
	measuredHeight: seedHeight ?? PROVISIONAL_FRAME_HEIGHT,
	measuredHash: seedHeight === undefined ? '' : entry.hash,
	measuredWidth: entry.width,
	heightReported: false,
	guard: resetGuard(),
	kind: 'tile',
	tileKind: 'empty',
	tileText: '',
	html: '',
	documentHtml: '',
	documentVersion: 0,
	replacedHashes: [],
});

// A refresh that read disk before the user's own save (it carries a hash that save replaced, and
// an older generation): keep the adopted copy. A reload post skips this check (mergeRecord).
const isStalePreWrite = (record: FrameRecord, entry: PostedCanvasFrame): boolean =>
	entry.errorMessage === undefined &&
	record.kind === 'iframe' &&
	record.replacedHashes.includes(entry.hash) &&
	entry.generation < record.generation;

// `reload` (Reload from disk): disk wins over any adopted copy, and every iframe reloads.
const mergeRecord = (
	record: FrameRecord,
	entry: PostedCanvasFrame,
	reload: boolean,
): FrameRecord => {
	const placement = {
		label: entry.label,
		x: entry.x,
		y: entry.y,
		width: entry.width,
		group: entry.group,
	};
	if (!reload && isStalePreWrite(record, entry)) {
		return { ...record, ...placement };
	}
	const placed: FrameRecord = {
		...record,
		...placement,
		generation: entry.generation,
		hash: entry.hash,
		html: entry.html,
		canUndo: entry.canUndo,
		canRedo: entry.canRedo,
		// The echo of the user's own save keeps the list; any other change ends it.
		replacedHashes: !reload && entry.hash === record.hash ? record.replacedHashes : [],
	};
	if (entry.errorMessage !== undefined || entry.html.trim() === '') {
		return {
			...placed,
			kind: 'tile',
			tileKind: entry.errorMessage === undefined ? 'empty' : 'error',
			tileText: entry.errorMessage ?? EMPTY_ARTBOARD_COPY,
			height: TILE_HEIGHT,
		};
	}
	// A new document (Frame's blob effect reloads on kind and html) restarts height tracking but
	// keeps the measured height. The nonce also reloads it, but it is fixed per webview.
	const reloads = reload || record.kind !== 'iframe' || entry.html !== record.html;
	return {
		...placed,
		kind: 'iframe',
		guard: reloads ? resetGuard() : record.guard,
		height: record.measuredHeight,
		documentHtml: reloads ? entry.html : record.documentHtml,
		documentVersion: reloads ? record.documentVersion + 1 : record.documentVersion,
	};
};

// The host's answer to the user's own edit. Taken only while the record still holds the
// HTML the edit was based on: otherwise a newer post (the echo, or an outside change) already
// won. The iframe already shows the edit (its preview), so nothing reloads.
export const adoptEditAnswer = ({
	record,
	answer,
	baseHash,
	previewed,
}: {
	record: FrameRecord;
	answer: Pick<ArtboardEditedMessage, 'html' | 'hash' | 'generation' | 'canUndo' | 'canRedo'>;
	baseHash: string;
	// True for an edit the iframe already previews; false for undo / redo, which reloads after.
	previewed: boolean;
}): FrameRecord =>
	record.kind === 'iframe' && record.hash === baseHash
		? {
				...record,
				html: answer.html,
				hash: answer.hash,
				// A previewed edit: the live document already shows it, so a height measured on the base
				// is the answer's height too. Undo / redo shows it only after its reload reports.
				measuredHash:
					previewed && record.measuredHash === baseHash ? answer.hash : record.measuredHash,
				generation: answer.generation,
				canUndo: answer.canUndo,
				canRedo: answer.canRedo,
				replacedHashes: [...record.replacedHashes, baseHash],
			}
		: record;

// A placement step's answer: only the history flags change; the placement comes with the next
// canvas:updated.
export const withHistoryFlags = (
	record: FrameRecord,
	flags: Pick<FrameRecord, 'canUndo' | 'canRedo'>,
): FrameRecord => ({ ...record, canUndo: flags.canUndo, canRedo: flags.canRedo });

// Rebuild the iframe from the latest known copy (a refused edit drops its preview), keeping every
// edit already adopted.
export const reloadFrame = (record: FrameRecord): FrameRecord =>
	record.kind === 'iframe'
		? {
				...record,
				documentHtml: record.html,
				documentVersion: record.documentVersion + 1,
				guard: resetGuard(),
				// The old height belongs to the dropped document: nothing is saved for this frame
				// until the new one reports, and that report always saves (even at the same height).
				measuredHash: '',
			}
		: record;

// Existing records keep their order (moving an iframe in the DOM reloads it); new frames are
// appended in the host's order. The host re-posts the whole canvas on every tab switch, so an
// identical post must reload nothing, unless it is a reload post.
export const mergeCanvasFrames = ({
	records,
	frames,
	seedHeights = new Map(),
	reload = false,
}: {
	records: readonly FrameRecord[];
	frames: readonly PostedCanvasFrame[];
	// A new record's last height from webview state: a page seen before mounts at its real layout.
	seedHeights?: SavedFrameHeights;
	// canvas:updated `reload`: every existing iframe record reloads and takes disk's copy.
	reload?: boolean;
}): FrameRecord[] => {
	const entries = new Map(frames.map((entry) => [entry.id, entry]));
	const kept = records.flatMap((record) => {
		const entry = entries.get(record.id);
		return entry === undefined ? [] : [mergeRecord(record, entry, reload)];
	});
	const known = new Set(records.map((record) => record.id));
	const added = frames
		.filter((entry) => !known.has(entry.id))
		.map((entry) =>
			mergeRecord(newRecord(entry, seedFor(entry, seedHeights.get(entry.id))), entry, false),
		);
	return [...kept, ...added];
};

// Frames that can hold a hover or pick: a tile has no document, so no runtime to clear them.
export const liveIframeIds = (records: readonly FrameRecord[]): Set<string> =>
	new Set(records.filter((record) => record.kind === 'iframe').map((record) => record.id));

// Always tracked in `measuredHeight` (a tile restores it when the frame recovers); only an iframe
// draws it.
export const applyFrameHeight = ({
	record,
	reported,
	measuredAt,
}: {
	record: FrameRecord;
	reported: number;
	// The width the document measured at (cd:frame-height `width`), not record.width: a resize drag
	// draws a preview width, and its last report may land after the drag ended.
	measuredAt: number;
}): FrameRecord => {
	const next = nextFrameHeight({
		current: record.measuredHeight,
		reported,
		state: record.guard,
	});
	return {
		...record,
		measuredHeight: next.height,
		measuredHash: record.hash,
		measuredWidth: measuredAt,
		heightReported: true,
		guard: next.state,
		height: record.kind === 'iframe' ? next.height : record.height,
	};
};

// The page's map for webview state: each current record's height of its current content (a
// removed frame drops out; a reloaded one waits for its new report). A frozen guard's height is a
// runaway artefact: seeding it would grow the frame one step per remount.
export const frameHeightsToSave = (records: readonly FrameRecord[]): SavedFrameHeights =>
	new Map(
		records.flatMap((record): [string, SavedFrameHeight][] =>
			record.guard.frozen || record.measuredHash === '' || record.measuredHash !== record.hash
				? []
				: [
						[
							record.id,
							{
								height: record.measuredHeight,
								hash: record.measuredHash,
								width: record.measuredWidth,
							},
						],
					],
		),
	);

// A report that changed none of what frameHeightsToSave reads saves nothing (the runtime re-posts
// on every resize). A new hash or width at the same height still saves; the frozen flip drops a
// runaway frame from the map.
export const heightSaveNeeded = ({
	before,
	after,
}: {
	before: FrameRecord | undefined;
	after: FrameRecord | undefined;
}): boolean =>
	after !== undefined &&
	(before === undefined ||
		before.measuredHeight !== after.measuredHeight ||
		before.measuredHash !== after.measuredHash ||
		before.measuredWidth !== after.measuredWidth ||
		before.guard.frozen !== after.guard.frozen);

// Pass the drawn frame (resize preview included). A tile shows none: its last measured height
// would be stale.
export const frameSizeText = (frame: FrameRecord): string => {
	if (frame.kind !== 'iframe') {
		return '';
	}
	return frame.heightReported ? `${frame.width} × ${frame.measuredHeight}` : String(frame.width);
};

const TITLE_TAIL_GRAPHEMES = 8;
// Control and line-break characters, not toOneLine's set: its \p{Cf} would break emoji ZWJ
// sequences.
const TITLE_BREAKERS = /[\p{Cc}\u2028\u2029]+/gu;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

// The one title split (13j-D6): the head truncates, the tail (last 8 graphemes) always shows, so
// "…v3" and "…v4" stay apart.
export const titleParts = (text: string): { head: string; tail: string } => {
	const parts = Array.from(
		graphemes.segment(text.replace(TITLE_BREAKERS, ' ')),
		(part) => part.segment,
	);
	const split = Math.max(0, parts.length - TITLE_TAIL_GRAPHEMES);
	return { head: parts.slice(0, split).join(''), tail: parts.slice(split).join('') };
};

export const demoteToTile = (record: FrameRecord): FrameRecord => ({
	...record,
	kind: 'tile',
	tileKind: 'error',
	tileText: RENDER_ERROR_COPY,
	height: TILE_HEIGHT,
});

export const withGestureOverride = ({
	frames,
	gesture,
}: {
	frames: readonly FrameRecord[];
	gesture: FrameGesture | undefined;
}): FrameRecord[] =>
	frames.map((frame) =>
		gesture?.override !== undefined && frame.id === gesture.id
			? { ...frame, ...gesture.override }
			: frame,
	);

// layoutCanvasChrome input; an absent or empty group stays a key-less ungrouped frame.
export const toChromeFrames = (frames: readonly FrameRecord[]): ChromeFrame[] =>
	frames.map(({ id, x, y, width, height, group }) => {
		const box = { id, x, y, width, height };
		return group !== undefined && group.length > 0 ? { ...box, group } : box;
	});

// A frame-local hover or pick rect in viewport px.
export const frameOutline = ({
	view,
	frames,
	target,
}: {
	view: StageView | undefined;
	frames: readonly FrameRecord[];
	target: { frameId: string; rect: FrameRect | null } | undefined;
}): FrameRect | undefined => {
	if (target === undefined || target.rect === null || view === undefined) {
		return undefined;
	}
	const frame = frames.find((candidate) => candidate.id === target.frameId);
	return frame === undefined ? undefined : frameRectToScreen({ view, frame, rect: target.rect });
};

// Reading order: top to bottom, then left to right, then id.
// ponytail: frames a few px apart in y read top first, even when side by side; upgrade is row
// bands (a y tolerance).
export const readingOrder = <Frame extends { id: string; x: number; y: number }>(
	frames: readonly Frame[],
): Frame[] =>
	[...frames].sort(
		(first, second) => first.y - second.y || first.x - second.x || (first.id < second.id ? -1 : 1),
	);

// N / Shift+N: the next or previous frame in reading order, wrapping. An unknown `fromId` starts
// at the first (next) or last (previous) frame.
export const nextFrameId = ({
	frames,
	fromId,
	direction,
}: {
	frames: readonly { id: string; x: number; y: number }[];
	fromId: string | undefined;
	direction: 'next' | 'previous';
}): string | undefined => {
	const ordered = readingOrder(frames);
	const from = ordered.findIndex((frame) => frame.id === fromId);
	if (from === -1) {
		return (direction === 'next' ? ordered[0] : ordered.at(-1))?.id;
	}
	const step = direction === 'next' ? 1 : -1;
	return ordered[(from + step + ordered.length) % ordered.length]?.id;
};
