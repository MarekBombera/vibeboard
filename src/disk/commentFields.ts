import * as z from 'zod/mini';

import {
	COMMENT_ID_PATTERN,
	MAX_COMMENT_BODY_CHARS,
	MAX_PICK_TEXT_CHARS,
	MAX_SELECTOR_CHARS,
	REPLY_AUTHORS,
} from './layout';
import { hasControlChars, isTagName } from '../webview/frame/frameMessages';

// Node-free comment field rules, shared by comments.json (lenient z.object), the panel's
// comment:create and the chrome's comments:updated guard (z.strictObject). Never imported by
// layout.ts, frameMessages.ts or the frame runtime: top-level checked schemas are not tree-shaken.

const noControlChars = z.refine<string>((value) => !hasControlChars(value));

export const commentIdString = z.string().check(z.regex(COMMENT_ID_PATTERN));

export const pickTextString = z.string().check(z.maxLength(MAX_PICK_TEXT_CHARS), noControlChars);

export const selectorString = z
	.string()
	.check(z.minLength(1), z.maxLength(MAX_SELECTOR_CHARS), noControlChars);

export const tagNameString = z.string().check(z.refine(isTagName));

export const createdAtString = z
	.string()
	.check(z.refine((value) => !Number.isNaN(Date.parse(value))));

export const commentBodyString = z
	.string()
	.check(z.minLength(1), z.maxLength(MAX_COMMENT_BODY_CHARS));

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
