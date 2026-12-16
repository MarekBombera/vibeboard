import * as z from 'zod/mini';

import {
	commentIdString,
	commentStylesSchema,
	frameBoxShape,
	framePointShape,
	frameRectShape,
	maxUnits,
	pickTextString,
	selectorString,
	tagNameString,
} from '../disk/commentFields';
import { checkTextRuns, type TextRun } from '../disk/textRuns';
import {
	EDIT_STYLE_FIELDS,
	HISTORY_STEPS,
	MAX_EDIT_TEXT_CHARS,
	MAX_FRAME_COORDINATE,
	MAX_FRAME_HEIGHT,
	MAX_POSTED_FRAME_HEIGHTS,
	DELETED_FRAME_NAME_PATTERN,
	MAX_PAGE_TITLE_CHARS,
	ARTBOARD_ID_PATTERN,
	isArtboardHash,
	isPageId,
} from '../disk/layout';
import { isRecord } from '../webview/frame/frameMessages';

// Node-free, so hostMessages.ts can `import type` the inferred message types into the chrome
// (webview tsconfig, `types: []`). Every object is strict: an unknown key makes the message
// malformed.

const width = z.number().check(z.gt(0), z.lte(MAX_FRAME_COORDINATE));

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

// 13f1: the panel's measured heights, a placement hint. No requestId (like frame:place), never
// answered or refreshed; the host checks each id against the page's artboards. z.custom, not
// z.record: zod's record skips an own __proto__ key (neither checked nor kept), and __proto__ is a
// legal artboard id. z.custom passes the checked object through as is.
const frameHeightsSchema = z.strictObject({
	type: z.literal('frame:heights'),
	pageId: pageIdField,
	heights: z.custom<Record<string, number>>(
		(heights) =>
			isRecord(heights) &&
			!Array.isArray(heights) &&
			Object.keys(heights).length <= MAX_POSTED_FRAME_HEIGHTS &&
			Object.values(heights).every(
				(height) => typeof height === 'number' && height >= 1 && height <= MAX_FRAME_HEIGHT,
			),
	),
});

// 13f2: the user's title click, Enter on a title or new pick makes that frame the page's active
// artboard. No requestId and never answered (like frame:heights); the host refreshes only when the
// manifest changed.
const frameActivateSchema = z.strictObject({
	type: z.literal('frame:activate'),
	pageId: pageIdField,
	id: z.string().check(z.regex(ARTBOARD_ID_PATTERN)),
});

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
	hash: z.string().check(z.refine(isArtboardHash)),
	selector: selectorString,
	tagName: tagNameString,
	text: pickTextString,
	rect: z.nullable(z.strictObject(frameRectShape)),
	point: z.strictObject(framePointShape),
	box: z.strictObject(frameBoxShape),
	styles: commentStylesSchema,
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
const sourceNumberInt = z.int().check(z.gte(0), z.lte(Number.MAX_SAFE_INTEGER));

const artboardEditShape = {
	type: z.literal('artboard:edit'),
	requestId: requestIdField,
	pageId: pageIdField,
	frameId: z.string(),
	sourceNumber: sourceNumberInt,
	hash: z.string().check(z.refine(isArtboardHash)),
};

const editValue = z.string().check(maxUnits(MAX_EDIT_TEXT_CHARS));

const artboardEditTextSchema = z.strictObject({
	...artboardEditShape,
	field: z.literal('text'),
	value: editValue,
	liveText: editValue,
});

// An in-place text edit (typed in the frame): the target's new runs and the runs it started from.
// z.custom passes the array through; the edit core re-checks and canonicalizes it.
const textRuns = z.custom<TextRun[]>((value) => checkTextRuns(value) !== undefined);

const artboardEditInlineSchema = z.strictObject({
	...artboardEditShape,
	field: z.literal('inline'),
	runs: textRuns,
	liveRuns: textRuns,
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

// Remove the whole element; tagName is the pick's, re-checked against the source by the edit core.
const artboardEditDeleteSchema = z.strictObject({
	...artboardEditShape,
	field: z.literal('delete'),
	tagName: tagNameString,
});

// Move the whole element past its adjacent element sibling; tagName as for a delete.
const artboardEditMoveSchema = z.strictObject({
	...artboardEditShape,
	field: z.literal('move'),
	tagName: tagNameString,
	direction: z.enum(['earlier', 'later']),
});

// Move the whole element to before or after the sibling numbered `targetNumber` (a drop).
const artboardEditTargetMoveSchema = z.strictObject({
	...artboardEditShape,
	field: z.literal('move'),
	tagName: tagNameString,
	targetNumber: sourceNumberInt,
	position: z.enum(['before', 'after']),
});

// Undo or redo the panel's own last change to the frame (HTML or placement). The host writes only
// values it holds, so nothing else crosses this boundary; the frame id charset is the disk lib's.
// Answered once: artboard:edited, artboard:placed or ui:error { requestId }.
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

// 13l frame requests, each answered once: frame:saved or ui:error { requestId }. The artboard id
// charset is the disk lib's parseArtboardId. `label` is the raw draft: a size cap only; the trim and
// title rule are parsePageTitle's. `hash` is the frame's posted hash, absent only for a frame posted
// with hash ''.
const frameRenameSchema = z.strictObject({
	type: z.literal('frame:rename'),
	requestId: requestIdField,
	pageId: pageIdField,
	id: z.string(),
	label: z.string().check(z.maxLength(MAX_PAGE_TITLE_CHARS * 4)),
});

const frameDeleteSchema = z.strictObject({
	type: z.literal('frame:delete'),
	requestId: requestIdField,
	pageId: pageIdField,
	id: z.string(),
	hash: z.optional(z.string().check(z.refine(isArtboardHash))),
});

const frameRestoreSchema = z.strictObject({
	type: z.literal('frame:restore'),
	requestId: requestIdField,
	pageId: pageIdField,
	deletionId: z.string().check(z.regex(DELETED_FRAME_NAME_PATTERN)),
});

// An image or video under .vibeboard/assets/ for a frame (panelAssets.ts). Not page-bound: assets
// are a root folder. Answered once: asset:loaded, with a null dataUrl on any failure. `name` is
// shape and size only; readAsset owns the path rules.
const assetReadSchema = z.strictObject({
	type: z.literal('asset:read'),
	requestId: requestIdField,
	name: z.string().check(z.maxLength(1024)),
});

// 15d: a trusted Cmd/Ctrl+V in a frame's editable field (panelClipboard.ts). Answered once:
// clipboard:text, with null text on any failure.
const clipboardReadSchema = z.strictObject({
	type: z.literal('clipboard:read'),
	requestId: requestIdField,
});

// Both edit variants share `type`, so they sit beside the discriminated union (zod throws on a
// union nested inside one). Both are strict, so a message with the text fields and `styles` fails
// both and is malformed.
export const chromeMessageSchema = z.union([
	z.discriminatedUnion('type', [
		z.strictObject({ type: z.literal('artboard:ready') }),
		// Reload from disk: not a request (no requestId, no answer); the refresh is the reply.
		z.strictObject({ type: z.literal('panel:reload') }),
		// 13g2: G (or the forwarded chord) asks the host for Go to; not page-bound, no answer.
		z.strictObject({ type: z.literal('panel:go-to') }),
		// 13p empty-state buttons: fire-and-forget, the host runs one command.
		z.strictObject({
			type: z.literal('start:action'),
			action: z.enum(['connect', 'copy-prompt', 'tour']),
		}),
		framePlaceSchema,
		frameHeightsSchema,
		clipboardReadSchema,
		frameActivateSchema,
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
		frameRenameSchema,
		frameDeleteSchema,
		frameRestoreSchema,
		assetReadSchema,
	]),
	artboardEditTextSchema,
	artboardEditInlineSchema,
	artboardEditStylesSchema,
	artboardEditDeleteSchema,
	artboardEditMoveSchema,
	artboardEditTargetMoveSchema,
]);
