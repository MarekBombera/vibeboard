import * as z from 'zod/mini';

import {
	commentIdString,
	commentStylesSchema,
	frameBoxShape,
	framePointShape,
	frameRectShape,
	maxUnits,
	pickTextString,
	safeStyleValue,
	selectorString,
	tagNameString,
} from '../../disk/commentFields';
import { checkTextRuns, type TextRun } from '../../disk/textRuns';
import {
	EDIT_STYLE_FIELDS,
	MAX_COMMENTS,
	MAX_EDIT_TEXT_CHARS,
	MAX_PICK_STYLE_CHARS,
} from '../../disk/layout';
import {
	FRAME_ANCHOR_RECTS_MESSAGE,
	FRAME_DROP_INDICATOR_MESSAGE,
	FRAME_DROP_MESSAGE,
	FRAME_PASTE_REQUEST_MESSAGE,
	FRAME_TEXT_COMMIT_MESSAGE,
	FRAME_HEIGHT_MESSAGE,
	FRAME_HOVER_MESSAGE,
	FRAME_KEY_MESSAGE,
	FRAME_PAN_MESSAGE,
	PAN_CAPTURE_MESSAGE,
	FRAME_PICK_MESSAGE,
	FRAME_READY_MESSAGE,
	FRAME_WHEEL_MESSAGE,
	type FrameMessage,
	PICK_TEXT_STATES,
} from './frameMessages';
import { FRAME_FORWARD_IDS } from './forwardKeys';

// Frame → chrome, chrome-only: the frame runtime never value-imports this module (zod would ride
// into every artboard copy; runtime.test.ts guards it). frameMessages.ts infers its frame → chrome
// types from these schemas via `import type`. DOM-free: the root tsconfig checks it through that
// type import. Every object is strict: one unknown key, or one bad list entry, rejects the message.

// Frame-local CSS px.
const frameRect = z.strictObject(frameRectShape);

// A page pick is labelled body; its pin comes from `point`, never the selector.
const isPageLabelled = (pick: { isPage: boolean; selector: string | null; tagName: string }) =>
	!pick.isPage || (pick.selector === 'body' && pick.tagName === 'body');

// What a comment keeps of a pick: cd:pick and a saved comment draft share these fields.
const pickFieldsShape = {
	// null: no unique selector within the cap, or a disconnected target.
	selector: z.nullable(selectorString),
	tagName: tagNameString,
	text: pickTextString,
	rect: z.nullable(frameRect),
	// CSS px relative to the current target's unclipped border box.
	point: z.strictObject(framePointShape),
	// That unclipped border box's size, so the pin fraction is right for a clipped target.
	box: z.strictObject(frameBoxShape),
	styles: commentStylesSchema,
	isPage: z.boolean(),
};

export const pickFieldsSchema = z.strictObject(pickFieldsShape).check(z.refine(isPageLabelled));

// A data-cd-src number: pickEdit.sourceNumber and the drop's numbers.
const sourceNumber = z.int().check(z.gte(0));

// `text` and `style` may hold control characters: both are the page's own text, shown only as
// field values and never put in an Agent prompt.
const pickEdit = z
	.strictObject({
		// The target's data-cd-src as a canonical non-negative integer (z.int() is safe-integer
		// bounded); null when absent, malformed or the target is disconnected. The host's artboard:edit
		// takes the same range.
		sourceNumber: z.nullable(sourceNumber),
		// Another element in the target's document carries the same number (a script cloned it).
		sharedNumber: z.boolean(),
		// 'plain': no child nodes or exactly one text node; 'too-long': plain, but over
		// MAX_EDIT_TEXT_CHARS. Anything else is 'mixed' when a child text node holds a character other
		// than ASCII whitespace, else 'elements'.
		textState: z.enum(PICK_TEXT_STATES),
		// The text node's full, unmodified data iff 'plain'; '' otherwise.
		text: z.string().check(maxUnits(MAX_EDIT_TEXT_CHARS)),
		// The style attribute as the live page holds it: '' when absent, null only over
		// MAX_PICK_STYLE_CHARS.
		style: z.nullable(z.string().check(maxUnits(MAX_PICK_STYLE_CHARS))),
		// The edit target's computed value per EDIT_STYLE_FIELDS key, the one source of every edit
		// field's current value; empty and unsafe values are omitted. Shown only as field values and
		// placeholders, never in an Agent prompt. The comment record stays the pick's `styles`.
		computed: z.partialRecord(z.enum(EDIT_STYLE_FIELDS), safeStyleValue),
	})
	.check(
		z.refine((edit) => !edit.sharedNumber || edit.sourceNumber !== null),
		z.refine((edit) => edit.textState === 'plain' || edit.text === ''),
	);

// `box`: the target's unclipped border box; null when the selector matched 0 or 2+ elements or
// threw. `visible`: that box after visibleRect's clipping; null when fully clipped, zero-area, or
// `box` is null.
const anchorRect = z
	.strictObject({
		id: commentIdString,
		box: z.nullable(frameRect),
		visible: z.nullable(frameRect),
	})
	.check(z.refine((anchor) => anchor.box !== null || anchor.visible === null));

// A blob: URL is about 60 units; anything near this cap is not one the chrome made.
const MAX_READY_URL_UNITS = 2048;

export const frameMessageSchema = z.discriminatedUnion('type', [
	z.strictObject({ type: z.literal(FRAME_HEIGHT_MESSAGE), height: z.number(), width: z.number() }),
	z.strictObject({
		type: z.literal(FRAME_WHEEL_MESSAGE),
		deltaX: z.number(),
		deltaY: z.number(),
		ctrlKey: z.boolean(),
		x: z.number(),
		y: z.number(),
	}),
	// Screen px with the drag-pan sign (pointer 80 px left: deltaX +80), straight to handleDragPan.
	z.strictObject({ type: z.literal(PAN_CAPTURE_MESSAGE), active: z.boolean() }),
	z.strictObject({ type: z.literal(FRAME_PAN_MESSAGE), deltaX: z.number(), deltaY: z.number() }),
	// `url`: the runtime's location.href, which the chrome matches against the blob it loaded before
	// it takes the key port the message transfers (13m, F-447). A forged cd:ready may omit it.
	z.strictObject({
		type: z.literal(FRAME_READY_MESSAGE),
		url: z.optional(z.string().check(maxUnits(MAX_READY_URL_UNITS))),
	}),
	z.strictObject({ type: z.literal(FRAME_HOVER_MESSAGE), rect: z.nullable(frameRect) }),
	z
		.strictObject({
			type: z.literal(FRAME_PICK_MESSAGE),
			...pickFieldsShape,
			// True for a scroll or resize re-post of the same pick; false for a click or ↑/↓ step.
			repost: z.boolean(),
			// Present iff the frame is in Edit mode.
			edit: z.optional(pickEdit),
		})
		.check(z.refine(isPageLabelled)),
	// A key pressed with focus inside the frame, by key table row id (forwardKeys.ts), so the
	// table's keys work there too. The chrome checks focus and mode again.
	z.strictObject({
		type: z.literal(FRAME_KEY_MESSAGE),
		key: z.enum(FRAME_FORWARD_IDS),
	}),
	// The drag's drop line: zero thickness on the drop axis, null for none. `refused` (the CSS
	// decouples visual from source order) comes only with no line.
	z
		.strictObject({
			type: z.literal(FRAME_DROP_INDICATOR_MESSAGE),
			rect: z.nullable(frameRect),
			refused: z.boolean(),
		})
		.check(z.refine((message) => !message.refused || message.rect === null)),
	// Port only (13n2): move the element numbered sourceNumber before or after targetNumber.
	z
		.strictObject({
			type: z.literal(FRAME_DROP_MESSAGE),
			sourceNumber,
			targetNumber: sourceNumber,
			position: z.enum(['before', 'after']),
		})
		.check(z.refine((message) => message.targetNumber !== message.sourceNumber)),
	// Port only: an in-place text edit. The edit core re-checks and canonicalizes the runs.
	z.strictObject({
		type: z.literal(FRAME_TEXT_COMMIT_MESSAGE),
		sourceNumber,
		runs: z.custom<TextRun[]>((value) => checkTextRuns(value) !== undefined),
		liveRuns: z.custom<TextRun[]>((value) => checkTextRuns(value) !== undefined),
	}),
	// Port only (15d): a trusted Cmd/Ctrl+V in an editable field; the chrome answers cd:paste-text.
	z.strictObject({ type: z.literal(FRAME_PASTE_REQUEST_MESSAGE) }),
	// zod checks the maxLength cap before parsing any entry, so an oversized list costs nothing.
	z.strictObject({
		type: z.literal(FRAME_ANCHOR_RECTS_MESSAGE),
		anchors: z.array(anchorRect).check(z.maxLength(MAX_COMMENTS)),
	}),
]);

// Untrusted. The bridge already matched event.source to a live frame. Unknown `type`, a
// non-object, an unknown key or any bad field returns undefined. No try/catch: frame data arrives
// by structured clone, which carries no getters or proxies.
export const parseFrameMessage = (data: unknown): FrameMessage | undefined => {
	const parsed = frameMessageSchema.safeParse(data);
	return parsed.success ? parsed.data : undefined;
};
