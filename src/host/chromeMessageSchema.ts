import * as z from 'zod/mini';

import {
	commentIdString,
	pickTextString,
	selectorString,
	tagNameString,
} from '../disk/commentFields';
import {
	COMMENT_STYLE_KEYS,
	EDIT_STYLE_FIELDS,
	HISTORY_STEPS,
	MAX_EDIT_TEXT_CHARS,
	MAX_FRAME_COORDINATE,
	MAX_PAGE_TITLE_CHARS,
	isArtboardHash,
	isPageId,
} from '../disk/layout';
import { isSafeStyleValue } from '../webview/frame/frameMessages';

// Node-free, so hostMessages.ts can `import type` the inferred message types into the chrome
// (webview tsconfig, `types: []`). Every object is strict: an unknown key makes the message
// malformed.

// z.number() already rejects NaN and ±Infinity.
const coordinate = z.number().check(z.gte(-MAX_FRAME_COORDINATE), z.lte(MAX_FRAME_COORDINATE));

const width = z.number().check(z.gt(0), z.lte(MAX_FRAME_COORDINATE));

const size = z.number().check(z.gte(0), z.lte(MAX_FRAME_COORDINATE));

// x / y any finite number: MCP place_frame, canvas.json reads and auto-placement do not cap a
// frame position either, so the panel can move a frame wherever the disk put it.
const placementShape = { x: z.number(), y: z.number(), width };

export const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const requestIdField = z.string().check(z.regex(REQUEST_ID_PATTERN));

// Untrusted: the page-id pattern is what keeps `../x` out of a path.
const pageIdField = z.string().check(z.refine(isPageId));

// Sent once per drag/resize/nudge on release. `base` is the frame's placement at gesture start.
// The artboard id charset is enforced by placeFrame's parseArtboardId.
const framePlaceSchema = z.strictObject({
	type: z.literal('frame:place'),
	pageId: pageIdField,
	id: z.string(),
	...placementShape,
	base: z.strictObject(placementShape),
});

const safeStyleValue = z.string().check(z.refine(isSafeStyleValue));

// A user pick plus the typed body. `box` is the target's unclipped border-box size, so the host
// can turn `point` into the stored pin fraction even when `rect` is clipped. The pick fields get
// the cd:pick guards; addComment owns the frame id charset, generation ≥ 1 and the body rule
// (trim, 1..MAX_COMMENT_BODY_CHARS) and their copy.
const commentCreateSchema = z.strictObject({
	type: z.literal('comment:create'),
	requestId: requestIdField,
	pageId: pageIdField,
	frameId: z.string(),
	generation: z.int().check(z.gte(0)),
	selector: selectorString,
	tagName: tagNameString,
	text: pickTextString,
	rect: z.nullable(z.strictObject({ x: coordinate, y: coordinate, width: size, height: size })),
	point: z.strictObject({ x: size, y: size }),
	box: z.strictObject({ width: size, height: size }),
	styles: z.partialRecord(z.enum(COMMENT_STYLE_KEYS), safeStyleValue),
	isPage: z.boolean(),
	body: z.string(),
});

// The body rule (trim, 1..MAX_COMMENT_BODY_CHARS) is the disk lib's, before it takes the lock.
const commentReplySchema = z.strictObject({
	type: z.literal('comment:reply'),
	requestId: requestIdField,
	pageId: pageIdField,
	id: commentIdString,
	body: z.string(),
});

// `sent` is the host's to set, so it fails the parse here.
const commentSetStatusSchema = z.strictObject({
	type: z.literal('comment:set-status'),
	requestId: requestIdField,
	pageId: pageIdField,
	id: commentIdString,
	status: z.enum(['open', 'resolved']),
});

const commentCopySchema = z.strictObject({
	type: z.literal('comment:copy'),
	requestId: requestIdField,
	pageId: pageIdField,
	id: commentIdString,
});

// One prompt for every open comment, in comments.json order.
const commentCopyOpenSchema = z.strictObject({
	type: z.literal('comment:copy-open'),
	requestId: requestIdField,
	pageId: pageIdField,
});

// One Edit-mode change to the element numbered `sourceNumber` (data-cd-src) in the frame whose disk
// HTML had `hash`. Answered once: artboard:edited or ui:error { requestId }. Shape and size only:
// text encoding, control characters, style value safety and the live text compare are the edit
// core's; the frame id charset and exact file name the disk lib's.
const artboardEditShape = {
	type: z.literal('artboard:edit'),
	requestId: requestIdField,
	pageId: pageIdField,
	frameId: z.string(),
	sourceNumber: z.int().check(z.gte(0), z.lte(Number.MAX_SAFE_INTEGER)),
	hash: z.string().check(z.refine(isArtboardHash)),
};

const editValue = z.string().check(z.maxLength(MAX_EDIT_TEXT_CHARS));

const artboardEditTextSchema = z.strictObject({
	...artboardEditShape,
	field: z.literal('text'),
	value: editValue,
	liveText: editValue,
});

// A styles change is one write, one undo step.
const artboardEditStylesSchema = z.strictObject({
	...artboardEditShape,
	styles: z.readonly(
		z.array(z.strictObject({ field: z.enum(EDIT_STYLE_FIELDS), value: editValue })).check(
			z.minLength(1),
			z.maxLength(EDIT_STYLE_FIELDS.length),
			z.refine((styles) => new Set(styles.map((change) => change.field)).size === styles.length),
		),
	),
});

// Undo or redo the panel's own last write to the frame. The host writes only bytes it holds, so
// nothing else crosses this boundary; the frame id charset is the disk lib's. Answered once:
// artboard:edited or ui:error { requestId }.
const artboardHistorySchema = z.strictObject({
	type: z.literal('artboard:history'),
	requestId: requestIdField,
	pageId: pageIdField,
	frameId: z.string(),
	step: z.enum(HISTORY_STEPS),
});

// page:* pageId is the target page, not a page-bound staged page.
const pageOpenSchema = z.strictObject({
	type: z.literal('page:open'),
	requestId: requestIdField,
	pageId: pageIdField,
});

// No title: the disk lib names the new page "Page <n>".
const pageCreateSchema = z.strictObject({
	type: z.literal('page:create'),
	requestId: requestIdField,
});

// `title` is the raw draft: a size cap only; the trim and title rule are parsePageTitle's at the
// disk boundary.
const pageRenameSchema = z.strictObject({
	type: z.literal('page:rename'),
	requestId: requestIdField,
	pageId: pageIdField,
	title: z.string().check(z.maxLength(MAX_PAGE_TITLE_CHARS * 4)),
});

const pageDeleteSchema = z.strictObject({
	type: z.literal('page:delete'),
	requestId: requestIdField,
	pageId: pageIdField,
});

// Both edit variants share `type`, so they sit beside the discriminated union (zod throws on a
// union nested inside one). Both are strict, so a message with the text fields and `styles` fails
// both and is malformed.
export const chromeMessageSchema = z.union([
	z.discriminatedUnion('type', [
		z.strictObject({ type: z.literal('artboard:ready') }),
		framePlaceSchema,
		commentCreateSchema,
		commentReplySchema,
		commentSetStatusSchema,
		commentCopySchema,
		commentCopyOpenSchema,
		artboardHistorySchema,
		pageOpenSchema,
		pageCreateSchema,
		pageRenameSchema,
		pageDeleteSchema,
	]),
	artboardEditTextSchema,
	artboardEditStylesSchema,
]);
