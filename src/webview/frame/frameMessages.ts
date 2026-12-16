// No DOM types: the disk and host code import this under the root tsconfig, which has no DOM lib.

import type * as z from 'zod/mini';

import {
	COMMENT_ID_PATTERN,
	MAX_COMMENTS,
	MAX_EDIT_TEXT_CHARS,
	MAX_PICK_STYLE_CHARS,
	MAX_SELECTOR_CHARS,
	MAX_STYLE_VALUE_CHARS,
} from '../../disk/layout';
import type { frameMessageSchema, pickFieldsSchema } from './frameMessageSchema';

export const CANVAS_RUNTIME_ATTRIBUTE = 'data-cd-canvas-runtime';

// On the panel's runtime script (stampArtboardHtml): the mode a new document starts in. Without it
// (the exported canvas.html) the runtime starts in Interact.
export const FRAME_MODE_ATTRIBUTE = 'data-cd-mode';

export const FRAME_WHEEL_MESSAGE = 'cd:frame-wheel';

export const FRAME_HEIGHT_MESSAGE = 'cd:frame-height';

// Frame → chrome: a middle-button drag inside the frame pans the stage (13j).
export const FRAME_PAN_MESSAGE = 'cd:pan';
// The private port pairs a real middle press with moves delivered outside that iframe.
export const PAN_CAPTURE_MESSAGE = 'cd:pan-capture';
export const PAN_MOVE_MESSAGE = 'cd:pan-move';

// Chrome → frame: the release of that drag, at its screen point, when the browser delivered the
// pointerup to the chrome (over the iframe element) instead of into the frame (F-429).
export const PAN_RELEASE_MESSAGE = 'cd:pan-release';

// Chrome → frame (13n2, F-480, F-481): a primary release the chrome received in Edit mode, or an
// Edit hover from another frame, sent to the pick's frame, whose element drag it ends with no drop
// (the frame never sees that release, nor the pointer leaving it with the button down).
export const DROP_RELEASE_MESSAGE = 'cd:drop-release';

// Chrome → frame (13n2 Step 7): stage zoom and screen calibration, on ready and change.
// The frame takes it only as a trusted message from the host, clamped to the stage zoom range
// (F-471), so a design script cannot change the drag threshold or the middle pan's speed.
export const FRAME_ZOOM_MESSAGE = 'cd:zoom';

export const FRAME_READY_MESSAGE = 'cd:ready';

export const FRAME_HOVER_MESSAGE = 'cd:hover';

export const FRAME_PICK_MESSAGE = 'cd:pick';

export const FRAME_KEY_MESSAGE = 'cd:key';

// Frame → chrome, Edit mode (13n2): the drag's drop line, geometry only (window postMessage).
export const FRAME_DROP_INDICATOR_MESSAGE = 'cd:drop-indicator';

// Frame → chrome (13n2): a trusted drag's release, only over the key port.
export const FRAME_DROP_MESSAGE = 'cd:drop';

export const FRAME_MODE_MESSAGE = 'cd:mode';

export const PICK_PARENT_MESSAGE = 'cd:pick-parent';

export const PICK_CHILD_MESSAGE = 'cd:pick-child';

// Chrome → frame, Edit and Comment: pick the first rendered element (Enter on a frame stop).
export const PICK_FIRST_MESSAGE = 'cd:pick-first';

// Chrome → frame, Edit mode only: pick the one element with this data-cd-src (13m: the element an
// undo of a delete restored). None or several: nothing, no answer.
export const PICK_SOURCE_MESSAGE = 'cd:pick-source';

// Chrome → frame, Edit mode only: preview one element's whole text node or style attribute.
export const EDIT_APPLY_MESSAGE = 'cd:edit-apply';

// Chrome → frame: start typing in place in the element numbered sourceNumber (Inspector Edit text).
export const EDIT_TEXT_MESSAGE = 'cd:edit-text';

// Frame → chrome, key port only: an in-place text edit's new runs and the runs it started from.
export const FRAME_TEXT_COMMIT_MESSAGE = 'cd:text-commit';

// Frame → chrome, key port only (15d): a trusted Cmd/Ctrl+V with focus in an editable field. The
// editor's paste never reaches a nested frame, so the chrome asks the host for the clipboard.
export const FRAME_PASTE_REQUEST_MESSAGE = 'cd:paste-request';

// Chrome → frame, key port only (15d): the clipboard's plain text for that paste.
export const PASTE_TEXT_MESSAGE = 'cd:paste-text';

// ponytail: a larger clipboard pastes nothing (the host answers null). Upgrade path: stream it.
export const MAX_PASTE_CHARS = 1_000_000;

// Chrome → frame, Edit mode only: re-describe the current pick and re-post it.
export const PICK_REFRESH_MESSAGE = 'cd:pick-refresh';

// Chrome → frame: the element comments of this frame to measure for pins.
export const FRAME_ANCHORS_MESSAGE = 'cd:anchors';

// Frame → chrome: where those comments' targets are now.
export const FRAME_ANCHOR_RECTS_MESSAGE = 'cd:anchor-rects';

// Frame → chrome types are inferred from frameMessageSchema.ts (type-only: no zod in the runtime).
export type FrameMessage = z.output<typeof frameMessageSchema>;

type FrameMessageOf<Type extends FrameMessage['type']> = Extract<FrameMessage, { type: Type }>;

export type FrameHeightMessage = FrameMessageOf<typeof FRAME_HEIGHT_MESSAGE>;
export type FrameWheelMessage = FrameMessageOf<typeof FRAME_WHEEL_MESSAGE>;

export type FrameReadyMessage = FrameMessageOf<typeof FRAME_READY_MESSAGE>;

export type FrameHoverMessage = FrameMessageOf<typeof FRAME_HOVER_MESSAGE>;

export type FramePickMessage = FrameMessageOf<typeof FRAME_PICK_MESSAGE>;

// What a comment keeps of a pick: cd:pick and a saved comment draft share these fields.
export type PickFields = z.output<typeof pickFieldsSchema>;

export type PickEditFields = NonNullable<FramePickMessage['edit']>;

// Frame-local CSS px (the frame's client coordinates). The stage reuses the shapes in stage px.
export type FrameRect = NonNullable<PickFields['rect']>;

export type FramePoint = PickFields['point'];

export type FrameSize = PickFields['box'];

export type CommentStyles = PickFields['styles'];

export type AnchorRect = FrameMessageOf<typeof FRAME_ANCHOR_RECTS_MESSAGE>['anchors'][number];

const FRAME_MODES = ['interact', 'comment', 'edit'] as const;

export type FrameMode = (typeof FRAME_MODES)[number];

export const isFrameMode = (value: unknown): value is FrameMode =>
	(FRAME_MODES as readonly unknown[]).includes(value);

export const PICK_TEXT_STATES = ['plain', 'inline', 'mixed', 'elements', 'too-long'] as const;

export type AnchorRequest = { id: string; selector: string };

type FrameAnchorsMessage = { type: typeof FRAME_ANCHORS_MESSAGE; anchors: AnchorRequest[] };

// Live preview: exactly one of `text` (the element's whole new text node) or `style` (its whole
// new style attribute). Display only: nothing reaches disk from it.
export type EditApplyMessage =
	| { type: typeof EDIT_APPLY_MESSAGE; sourceNumber: number; text: string }
	| { type: typeof EDIT_APPLY_MESSAGE; sourceNumber: number; style: string };

export type ChromeFrameMessage =
	| { type: typeof FRAME_MODE_MESSAGE; mode: FrameMode }
	| { type: typeof PICK_PARENT_MESSAGE }
	| { type: typeof PICK_CHILD_MESSAGE }
	| { type: typeof PICK_FIRST_MESSAGE }
	| { type: typeof PICK_SOURCE_MESSAGE; sourceNumber: number }
	| { type: typeof EDIT_TEXT_MESSAGE; sourceNumber: number }
	| { type: typeof PICK_REFRESH_MESSAGE }
	| {
			type: typeof PAN_MOVE_MESSAGE;
			x: number;
			y: number;
			screenX: number;
			screenY: number;
			time: number;
	  }
	| { type: typeof PAN_RELEASE_MESSAGE; screenX: number; screenY: number }
	| { type: typeof DROP_RELEASE_MESSAGE }
	| { type: typeof PASTE_TEXT_MESSAGE; text: string }
	| { type: typeof FRAME_ZOOM_MESSAGE; zoom: number; ratio: number; calibrated: boolean }
	| EditApplyMessage
	| FrameAnchorsMessage;

// The frame → chrome send (the runtime's cd:ready, which transfers the key port, posts directly).
// A structural host type keeps this module DOM-free.
export const postToChrome = (
	host: { postMessage: (message: FrameMessage, targetOrigin: string) => void },
	message: FrameMessage,
): void => {
	host.postMessage(message, '*');
};

export const isFiniteNumber = (value: unknown): value is number => Number.isFinite(value);

// Accepts arrays; disk JSON uses `isJsonRecord` (parse.ts), which rejects them.
export const isRecord = (value: unknown): value is Record<string, unknown> =>
	value !== null && typeof value === 'object';

const MAX_TAG_NAME_CHARS = 64;

const TAG_NAME_PATTERN = /^[a-z][a-z0-9-]*$/;

export const isTagName = (value: unknown): value is string =>
	typeof value === 'string' && value.length <= MAX_TAG_NAME_CHARS && TAG_NAME_PATTERN.test(value);

// Control characters (C0, DEL, C1, so newline, carriage return and tab) and the Unicode line and
// paragraph separators: anything that could break a line in an Agent prompt.
const CONTROL_CHARS = /[\p{Cc}\u2028\u2029]/u;

export const hasControlChars = (value: string): boolean => CONTROL_CHARS.test(value);

// Must cover every line breaker CONTROL_CHARS does (\s covers U+2028 / U+2029), plus format
// characters (bidi overrides such as U+202E) that would visually reorder a pasted prompt or log.
const ONE_LINE_BREAKERS = /[\p{Cc}\p{Cf}\s]+/gu;

const isHighSurrogate = (code: number): boolean => code >= 0xd800 && code <= 0xdbff;

// One prompt or log line of at most `cap` UTF-16 units; a cut never leaves a lone high surrogate.
export const toOneLine = (value: string, cap: number): string => {
	const collapsed = value.replace(ONE_LINE_BREAKERS, ' ').trim();
	const cut = collapsed.slice(0, cap);
	const whole = isHighSurrogate(cut.charCodeAt(cut.length - 1)) ? cut.slice(0, -1) : cut;
	return whole.trimEnd();
};

// Letters and digits in any script (CJK font names), plus a short punctuation list. A plain
// space, not \s, so no newline or tab passes; at least one non-space character.
const STYLE_VALUE_PATTERN = /^(?=.*[^ ])[\p{L}\p{N}_ #%.,()'"/+-]+$/u;

export const isSafeStyleValue = (value: string): boolean =>
	value.length <= MAX_STYLE_VALUE_CHARS && STYLE_VALUE_PATTERN.test(value);

const parseSelector = (value: unknown): string | null | undefined => {
	if (value === null) {
		return null;
	}
	return typeof value === 'string' &&
		value.length > 0 &&
		value.length <= MAX_SELECTOR_CHARS &&
		!hasControlChars(value)
		? value
		: undefined;
};

// The host's artboard:edit takes the same range (chromeMessages.ts).
const isSourceNumber = (value: unknown): value is number | null =>
	value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0);

const parseEditApply = (record: Record<string, unknown>): EditApplyMessage | undefined => {
	const { sourceNumber, text, style } = record;
	if (!isSourceNumber(sourceNumber) || sourceNumber === null) {
		return undefined;
	}
	if (typeof text === 'string' && style === undefined && text.length <= MAX_EDIT_TEXT_CHARS) {
		return { type: EDIT_APPLY_MESSAGE, sourceNumber, text };
	}
	if (typeof style === 'string' && text === undefined && style.length <= MAX_PICK_STYLE_CHARS) {
		return { type: EDIT_APPLY_MESSAGE, sourceNumber, style };
	}
	return undefined;
};

// At most MAX_COMMENTS entries; one bad entry rejects the whole list. Entries are rebuilt, so
// extra fields are dropped and an id like `__proto__` stays a plain string value.
const parseAnchorList = <Entry>(
	value: unknown,
	parseEntry: (record: Record<string, unknown>) => Entry | undefined,
): Entry[] | undefined => {
	if (!Array.isArray(value) || value.length > MAX_COMMENTS) {
		return undefined;
	}
	const entries: Entry[] = [];
	for (const entry of value as unknown[]) {
		const parsed = isRecord(entry) ? parseEntry(entry) : undefined;
		if (parsed === undefined) {
			return undefined;
		}
		entries.push(parsed);
	}
	return entries;
};

export const isCommentId = (value: unknown): value is string =>
	typeof value === 'string' && COMMENT_ID_PATTERN.test(value);

const parseAnchorRequest = (record: Record<string, unknown>): AnchorRequest | undefined => {
	const selector = parseSelector(record.selector);
	return isCommentId(record.id) && typeof selector === 'string'
		? { id: record.id, selector }
		: undefined;
};

// Chrome → frame, checked by the runtime after it matched event.source to its captured parent.
export const parseChromeFrameMessage = (data: unknown): ChromeFrameMessage | undefined => {
	if (!isRecord(data)) {
		return undefined;
	}
	switch (data.type) {
		case FRAME_MODE_MESSAGE:
			return isFrameMode(data.mode) ? { type: FRAME_MODE_MESSAGE, mode: data.mode } : undefined;
		case PICK_PARENT_MESSAGE:
			return { type: PICK_PARENT_MESSAGE };
		case PICK_CHILD_MESSAGE:
			return { type: PICK_CHILD_MESSAGE };
		case PICK_FIRST_MESSAGE:
			return { type: PICK_FIRST_MESSAGE };
		case PICK_SOURCE_MESSAGE: {
			const { sourceNumber } = data;
			return isSourceNumber(sourceNumber) && sourceNumber !== null && Object.keys(data).length === 2
				? { type: PICK_SOURCE_MESSAGE, sourceNumber }
				: undefined;
		}
		case EDIT_TEXT_MESSAGE: {
			const { sourceNumber } = data;
			return isSourceNumber(sourceNumber) && sourceNumber !== null && Object.keys(data).length === 2
				? { type: EDIT_TEXT_MESSAGE, sourceNumber }
				: undefined;
		}
		case PICK_REFRESH_MESSAGE:
			return { type: PICK_REFRESH_MESSAGE };
		case PAN_MOVE_MESSAGE:
			return isFiniteNumber(data.x) &&
				isFiniteNumber(data.y) &&
				isFiniteNumber(data.screenX) &&
				isFiniteNumber(data.screenY) &&
				isFiniteNumber(data.time) &&
				Object.keys(data).length === 6
				? {
						type: PAN_MOVE_MESSAGE,
						x: data.x,
						y: data.y,
						screenX: data.screenX,
						screenY: data.screenY,
						time: data.time,
					}
				: undefined;
		case PAN_RELEASE_MESSAGE:
			return isFiniteNumber(data.screenX) && isFiniteNumber(data.screenY)
				? { type: PAN_RELEASE_MESSAGE, screenX: data.screenX, screenY: data.screenY }
				: undefined;
		case DROP_RELEASE_MESSAGE:
			return { type: DROP_RELEASE_MESSAGE };
		case PASTE_TEXT_MESSAGE:
			return typeof data.text === 'string' &&
				data.text.length <= MAX_PASTE_CHARS &&
				Object.keys(data).length === 2
				? { type: PASTE_TEXT_MESSAGE, text: data.text }
				: undefined;
		case FRAME_ZOOM_MESSAGE:
			return isFiniteNumber(data.zoom) &&
				data.zoom > 0 &&
				isFiniteNumber(data.ratio) &&
				data.ratio > 0 &&
				typeof data.calibrated === 'boolean' &&
				Object.keys(data).length === 4
				? {
						type: FRAME_ZOOM_MESSAGE,
						zoom: data.zoom,
						ratio: data.ratio,
						calibrated: data.calibrated,
					}
				: undefined;
		case EDIT_APPLY_MESSAGE:
			return parseEditApply(data);
		case FRAME_ANCHORS_MESSAGE: {
			const anchors = parseAnchorList(data.anchors, parseAnchorRequest);
			return anchors === undefined ? undefined : { type: FRAME_ANCHORS_MESSAGE, anchors };
		}
		default:
			return undefined;
	}
};
