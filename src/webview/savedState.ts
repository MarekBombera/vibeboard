import {
	isArtboardHash,
	isPageId,
	MAX_COMMENT_BODY_CHARS,
	MAX_COMMENTS,
	MAX_FRAME_HEIGHT,
	MAX_FRAME_WIDTH,
	MIN_FRAME_WIDTH,
} from '../disk/layout';
import type { CommentDraft, CommentDraftSlot } from './commentPopover';
import {
	type FrameMode,
	isCommentId,
	isFiniteNumber,
	isFrameMode,
	isRecord,
} from './frame/frameMessages';
import { pickFieldsSchema } from './frame/frameMessageSchema';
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
