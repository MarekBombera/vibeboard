import {
	isArtboardHash,
	isPageId,
	MAX_COMMENT_BODY_CHARS,
	MAX_COMMENTS,
	MAX_FRAME_HEIGHT,
	MAX_FRAME_WIDTH,
	MIN_FRAME_WIDTH,
} from '../disk/layout';
import {
	type FrameWork,
	MAX_SAVED_AGENT_ENTRIES,
	type PageWork,
	type SeenPages,
} from './agentWork';
import { canonicalHex, MAX_RECENT_COLORS } from './colorMath';
import type { CommentDraft, CommentDraftSlot } from './commentPopover';
import {
	type FrameMode,
	isCommentId,
	isFiniteNumber,
	isFrameMode,
	isRecord,
} from './frame/frameMessages';
import { pickFieldsSchema } from './frame/frameMessageSchema';
import { PANEL_LIMITS, type PanelId, type PanelWidths } from './panelWidths';
import { MAX_STAGE_ZOOM, MIN_FRAME_HEIGHT, MIN_STAGE_ZOOM, type StageView } from './stageGeometry';

// Webview state (getState / setState) survives a tab switch, which reloads the webview. Read it
// through these parsers only; the host never sees it.

// The view of one page: only that page restores it.
export type SavedStageView = StageView & { pageId: string };

// Malformed, out of the stage zoom range or without a page: rejected, so the first layout fits
// instead.
export const parseSavedStageView = (value: unknown): SavedStageView | undefined => {
	if (
		!isRecord(value) ||
		!isFiniteNumber(value.x) ||
		!isFiniteNumber(value.y) ||
		!isFiniteNumber(value.zoom) ||
		value.zoom < MIN_STAGE_ZOOM ||
		value.zoom > MAX_STAGE_ZOOM ||
		!isPageId(value.pageId)
	) {
		return undefined;
	}
	return { x: value.x, y: value.y, zoom: value.zoom, pageId: value.pageId };
};

// One page's last measured frame heights, frame id → px plus the disk `hash` and frame `width` it
// was measured at: a seed applies only to unchanged content at an unchanged width. A Map, never a
// plain-object lookup: an artboard id may be `constructor` or `__proto__`.
export type SavedFrameHeight = { height: number; hash: string; width: number };
export type SavedFrameHeights = ReadonlyMap<string, SavedFrameHeight>;

const parseSavedFrameHeight = (value: unknown): SavedFrameHeight | undefined =>
	isRecord(value) &&
	isFiniteNumber(value.height) &&
	value.height >= MIN_FRAME_HEIGHT &&
	value.height <= MAX_FRAME_HEIGHT &&
	typeof value.hash === 'string' &&
	value.hash !== '' &&
	isFiniteNumber(value.width) &&
	value.width >= MIN_FRAME_WIDTH &&
	value.width <= MAX_FRAME_WIDTH
		? { height: value.height, hash: value.hash, width: value.width }
		: undefined;

// Only `pageId`'s entry of the `frameHeights` key
// ({ [pageId]: { [frameId]: { height, hash, width } } });
// a bad pair drops alone, and anything malformed reads as no heights. `isPageId` admits no
// prototype name, so the page lookup needs no own-key check.
export const parseSavedFrameHeights = (state: unknown, pageId: string): SavedFrameHeights => {
	const all = isRecord(state) ? state.frameHeights : undefined;
	const page = isPageId(pageId) && isRecord(all) ? all[pageId] : undefined;
	if (!isRecord(page) || Array.isArray(page)) {
		return new Map();
	}
	return new Map(
		Object.entries(page).flatMap(([frameId, value]): [string, SavedFrameHeight][] => {
			const saved = parseSavedFrameHeight(value);
			return frameId === '' || saved === undefined ? [] : [[frameId, saved]];
		}),
	);
};

export type SavedCommentUi = {
	mode: FrameMode;
	// The one draft slot, with its page. Never pending and never with an error.
	commentDraft?: CommentDraftSlot;
	openThreadId?: string;
	// Comment id → reply text; '' is an open, empty composer.
	replyDrafts: Readonly<Record<string, string>>;
};

const isSavedBody = (value: unknown): value is string =>
	typeof value === 'string' && value.length <= MAX_COMMENT_BODY_CHARS;

// The frame id is only compared against live frame ids, so any non-empty string will do.
const parseSavedDraft = (
	value: unknown,
): Omit<CommentDraft, 'pendingRequestId' | 'error' | 'errorAction'> | undefined => {
	if (!isRecord(value) || !isRecord(value.target)) {
		return undefined;
	}
	const { frameId, generation, body } = value;
	// A 0.5.1 draft has no hash: '' reads as outdated against any live record, so it asks for a click.
	const hash = typeof value.hash === 'string' && isArtboardHash(value.hash) ? value.hash : '';
	if (
		typeof frameId !== 'string' ||
		frameId === '' ||
		typeof generation !== 'number' ||
		!Number.isSafeInteger(generation) ||
		generation < 0 ||
		!isSavedBody(body)
	) {
		return undefined;
	}
	const target = pickFieldsSchema.safeParse(value.target);
	return target.success ? { frameId, generation, hash, target: target.data, body } : undefined;
};

// Rebuilt entry by entry, so a bad entry drops alone. Object.fromEntries defines own keys, so an
// id like `__proto__` stays a plain key.
const parseReplyDrafts = (value: unknown): Record<string, string> => {
	if (!isRecord(value) || Object.getPrototypeOf(value) !== Object.prototype) {
		return {};
	}
	const entries = Object.entries(value)
		.filter((entry): entry is [string, string] => isCommentId(entry[0]) && isSavedBody(entry[1]))
		.slice(0, MAX_COMMENTS);
	return Object.fromEntries(entries);
};

const parseSavedSlot = (value: unknown): CommentDraftSlot | undefined => {
	if (!isRecord(value) || !isPageId(value.pageId)) {
		return undefined;
	}
	const draft = parseSavedDraft(value.draft);
	return draft === undefined ? undefined : { pageId: value.pageId, draft };
};

// Each key is checked on its own: a bad key is dropped and the rest still restore. A draft and a
// thread are both kept: they may belong to different pages, so the draft wins only when its page
// mounts (App.svelte).
export const parseSavedCommentUi = (state: unknown): SavedCommentUi => {
	const record = isRecord(state) ? state : {};
	const commentDraft = parseSavedSlot(record.commentDraft);
	const openThreadId = isCommentId(record.openThreadId) ? record.openThreadId : undefined;
	return {
		mode: isFrameMode(record.mode) ? record.mode : 'interact',
		...(commentDraft === undefined ? {} : { commentDraft }),
		...(openThreadId === undefined ? {} : { openThreadId }),
		replyDrafts: parseReplyDrafts(record.replyDrafts),
	};
};

const isSavedCount = (value: unknown): value is number =>
	typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

// Own entries of a plain saved object, at most MAX_SAVED_AGENT_ENTRIES; anything else reads as none.
const savedEntries = (value: unknown): [string, unknown][] =>
	isRecord(value) && !Array.isArray(value)
		? Object.entries(value).slice(0, MAX_SAVED_AGENT_ENTRIES)
		: [];

const parseFrameWork = (value: unknown, sequence: number): FrameWork | undefined =>
	isRecord(value) &&
	(value.kind === 'added' || value.kind === 'updated') &&
	isSavedCount(value.sequence) &&
	value.sequence <= sequence
		? { kind: value.kind, sequence: value.sequence }
		: undefined;

// Only `pageId`'s entry of the `agentWork` key
// ({ [pageId]: { known: { [frameId]: hash }, unseen: { [frameId]: { kind, sequence } }, sequence,
// dismissed } }). A bad frame entry drops alone; an entry without a valid `known` or counts reads
// as no saved work (a baseline). Maps, never plain-object lookups: a frame id may be `__proto__`.
export const parseSavedAgentWork = (state: unknown, pageId: string): PageWork | undefined => {
	const all = isRecord(state) ? state.agentWork : undefined;
	const page = isPageId(pageId) && isRecord(all) ? all[pageId] : undefined;
	if (
		!isRecord(page) ||
		!isRecord(page.known) ||
		Array.isArray(page.known) ||
		!isSavedCount(page.sequence) ||
		!isSavedCount(page.dismissed) ||
		page.dismissed > page.sequence
	) {
		return undefined;
	}
	const { sequence, dismissed } = page;
	const known = new Map(
		savedEntries(page.known).filter(
			(entry): entry is [string, string] =>
				entry[0] !== '' && typeof entry[1] === 'string' && isArtboardHash(entry[1]),
		),
	);
	const unseen = new Map(
		savedEntries(page.unseen).flatMap(([frameId, value]): [string, FrameWork][] => {
			const work = parseFrameWork(value, sequence);
			return frameId === '' || work === undefined ? [] : [[frameId, work]];
		}),
	);
	return { known, unseen, sequence, dismissed };
};

// The `seenPages` key ({ [pageId]: updatedAt }); undefined when nothing valid was saved (the
// next page list then sets a baseline).
export const parseSavedSeenPages = (state: unknown): SeenPages | undefined => {
	const saved = isRecord(state) ? state.seenPages : undefined;
	if (!isRecord(saved) || Array.isArray(saved)) {
		return undefined;
	}
	const seen = new Map(
		savedEntries(saved).filter(
			(entry): entry is [string, string] =>
				isPageId(entry[0]) && typeof entry[1] === 'string' && !Number.isNaN(Date.parse(entry[1])),
		),
	);
	return seen.size === 0 ? undefined : seen;
};

const parsePanelWidth = (value: unknown, panel: PanelId): number => {
	const limits = PANEL_LIMITS[panel];
	return typeof value === 'number' &&
		Number.isSafeInteger(value) &&
		value >= limits.min &&
		value <= limits.max
		? value
		: limits.default;
};

// The `panelWidths` key ({ comments, inspector }, integer px). Per field: an integer within that
// panel's limits is kept, anything else (missing, corrupt) reads as its default.
export const parseSavedPanelWidths = (state: unknown): PanelWidths => {
	const saved: Record<string, unknown> =
		isRecord(state) && isRecord(state.panelWidths) ? state.panelWidths : {};
	return {
		comments: parsePanelWidth(saved.comments, 'comments'),
		inspector: parsePanelWidth(saved.inspector, 'inspector'),
	};
};

// The `recentColors` key: at most MAX_RECENT_COLORS canonical hex strings, newest first. A
// convenience: anything else reads as [], never an error or a partial list.
export const parseSavedRecentColors = (state: unknown): readonly string[] => {
	const saved = isRecord(state) ? state.recentColors : undefined;
	return Array.isArray(saved) &&
		saved.length <= MAX_RECENT_COLORS &&
		saved.every(
			(entry: unknown): entry is string =>
				typeof entry === 'string' && canonicalHex(entry) === entry,
		)
		? saved
		: [];
};
