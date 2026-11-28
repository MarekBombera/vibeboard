import * as z from 'zod/mini';

import {
	COMMENT_ID_PATTERN,
	COMMENT_STYLE_KEYS,
	MAX_COMMENT_BODY_CHARS,
	MAX_FRAME_COORDINATE,
	MAX_PICK_TEXT_CHARS,
	MAX_SELECTOR_CHARS,
	REPLY_AUTHORS,
} from './layout';
import { hasControlChars, isSafeStyleValue, isTagName } from '../webview/frame/frameMessages';

// Node-free comment and pick field rules, shared by comments.json (lenient z.object), the panel's
// comment:create, the chrome's comments:updated guard and the frame → chrome cd:pick schema
// (z.strictObject). Never value-imported by layout.ts, frameMessages.ts or the frame runtime:
// top-level checked schemas are not tree-shaken.

const noControlChars = z.refine<string>((value) => !hasControlChars(value));

// Every cap in layout.ts is UTF-16 code units; zod's maxLength counts code points, so it would let
// up to twice the units through. `abort`: an over-cap string from a design's script skips the
// later checks (the full control-char scan) instead of running them anyway.
export const maxUnits = (cap: number): z.core.$ZodCheck<string> =>
	z.refine((value: string) => value.length <= cap, { abort: true });

export const commentIdString = z.string().check(z.regex(COMMENT_ID_PATTERN));

export const pickTextString = z.string().check(maxUnits(MAX_PICK_TEXT_CHARS), noControlChars);

export const selectorString = z
	.string()
	.check(z.minLength(1), maxUnits(MAX_SELECTOR_CHARS), noControlChars);

export const tagNameString = z.string().check(z.refine(isTagName));

export const createdAtString = z
	.string()
	.check(z.refine((value) => !Number.isNaN(Date.parse(value))));

export const commentBodyString = z.string().check(z.minLength(1), maxUnits(MAX_COMMENT_BODY_CHARS));

// Plain shapes: the caller picks z.object (disk) or z.strictObject (wire).
export const rectShape = {
	x: z.number(),
	y: z.number(),
	width: z.number().check(z.gte(0)),
	height: z.number().check(z.gte(0)),
};

export const pinShape = { x: z.number(), y: z.number() };

export const replyShape = {
	id: commentIdString,
	author: z.enum(REPLY_AUTHORS),
	body: commentBodyString,
	createdAt: createdAtString,
};

// Pick fields on the wire (cd:pick, the saved draft, comment:create): capped, used strict.
// z.number() already rejects NaN and ±Infinity.
const frameCoordinate = z.number().check(z.gte(-MAX_FRAME_COORDINATE), z.lte(MAX_FRAME_COORDINATE));

const frameSize = z.number().check(z.gte(0), z.lte(MAX_FRAME_COORDINATE));

// Capped wire twin of rectShape, which stays lenient for comments.json reads (D3).
export const frameRectShape = {
	x: frameCoordinate,
	y: frameCoordinate,
	width: frameSize,
	height: frameSize,
};

// CSS px relative to the target's unclipped border box.
export const framePointShape = { x: frameSize, y: frameSize };

// The target's unclipped border-box size.
export const frameBoxShape = { width: frameSize, height: frameSize };

export const safeStyleValue = z.string().check(z.refine(isSafeStyleValue));

export const commentStylesSchema = z.partialRecord(z.enum(COMMENT_STYLE_KEYS), safeStyleValue);
