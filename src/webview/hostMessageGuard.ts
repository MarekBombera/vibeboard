import * as z from 'zod/mini';

import {
	commentBodyString,
	commentIdString,
	createdAtString,
	pickTextString,
	pinShape,
	rectShape,
	replyShape,
	selectorString,
	tagNameString,
} from '../disk/commentFields';
import {
	COMMENT_STATUSES,
	MAX_COMMENTS,
	MAX_COMMENT_REPLIES,
	MAX_FRAME_WIDTH,
	DELETED_FRAME_NAME_PATTERN,
	MIN_FRAME_WIDTH,
	isPageId,
} from '../disk/layout';
import { MAX_PASTE_CHARS } from './frame/frameMessages';
import type { HostMessage } from './hostMessages';

// DOM-free: the root tsconfig (no DOM lib) type-checks this file through the host's imports.
// hostMessages.ts infers every host → chrome type from hostMessageSchema. Every object is strict:
// one unknown key, or one bad entry in a list, rejects the whole message.

const pageIdField = z.string().check(z.refine(isPageId));

// '' is "no page" on host state messages: no page resolved, so no frames.
const postedPageId = z.union([z.literal(''), pageIdField]);

// 0 when meta is absent (emptyArtboardSnapshot, a frame without meta).
const generation = z.int().check(z.gte(0));

const requestId = z.string();

// x / y stay any finite number: MCP place_frame, canvas.json reads and auto-placement are uncapped,
// so a cap here would blank the canvas. Width is clamped by canvasLayout.ts on read and placement.
const postedFrameSchema = z.strictObject({
	id: z.string(),
	label: z.string(),
	x: z.number(),
	y: z.number(),
	width: z.number().check(z.gte(MIN_FRAME_WIDTH), z.lte(MAX_FRAME_WIDTH)),
	group: z.optional(z.string()),
	// This frame's artboard meta generation.
	generation,
	// hashHtml of the disk HTML (never the tagged copy); '' when the file was not readable. The base
	// an Edit-mode change is checked against.
	hash: z.string(),
	html: z.string(),
	errorMessage: z.optional(z.string()),
	// The host's undo history for the panel's own writes, read at every send (replays too).
	canUndo: z.boolean(),
	canRedo: z.boolean(),
});

// One project.json page. updatedAt: the newest mtime of the page's files (ISO 8601), null when
// unreadable.
const postedPageSchema = z.strictObject({
	id: pageIdField,
	title: z.string(),
	updatedAt: z.nullable(z.string()),
});

// What the chrome gets of a stored comment (toPostedComment): never the artboard label, version,
// styles or fingerprint. Same field rules as comments.json. The flags are get_comment's: `null`
// means unchecked.
const postedCommentSchema = z.strictObject({
	id: commentIdString,
	frameId: z.string(),
	selector: selectorString,
	tagName: tagNameString,
	text: pickTextString,
	rect: z.nullable(z.strictObject(rectShape)),
	pin: z.strictObject(pinShape),
	body: commentBodyString,
	isPage: z.boolean(),
	status: z.enum(COMMENT_STATUSES),
	createdAt: createdAtString,
	replies: z.array(z.strictObject(replyShape)).check(z.maxLength(MAX_COMMENT_REPLIES)),
	stale: z.nullable(z.boolean()),
	targetMissing: z.nullable(z.boolean()),
});

const agentLabel = z.string().check(z.minLength(1), z.maxLength(64));

export const hostMessageSchema = z.discriminatedUnion('type', [
	// pageId: the page the snapshot was read from. pages: every page in project.json order; []
	// when no page resolved or the list read failed.
	z.strictObject({
		type: z.literal('canvas:updated'),
		pageId: postedPageId,
		activeArtboardId: z.string(),
		generation,
		cspNonce: z.string(),
		frames: z.array(postedFrameSchema),
		pages: z.array(postedPageSchema),
		// Reload from disk: every iframe frame reloads, even an unchanged one.
		reload: z.optional(z.literal(true)),
	}),
	z.strictObject({ type: z.literal('artboard:error'), message: z.string() }),
	z.strictObject({
		type: z.literal('ui:status'),
		mcpAvailable: z.boolean(),
		handoffStale: z.boolean(),
		// 13p: `editor` is registered, not connected; `connected` the CLI agents with a current entry.
		agentStatus: z.nullable(
			z.strictObject({
				editor: z.nullable(agentLabel),
				connected: z.array(agentLabel).check(z.maxLength(16)),
			}),
		),
	}),
	// `error` is safe copy for the comments banner; the list is then empty and the canvas
	// unaffected. pageId as on canvas:updated.
	z.strictObject({
		type: z.literal('comments:updated'),
		pageId: postedPageId,
		comments: z.array(postedCommentSchema).check(z.maxLength(MAX_COMMENTS)),
		error: z.optional(z.string()),
	}),
	// Success answer to comment:create.
	z.strictObject({ type: z.literal('comment:added'), requestId }),
	// Success answer to comment:reply and comment:set-status.
	z.strictObject({ type: z.literal('comment:saved'), requestId }),
	// The answer to asset:read: the asset as a data: URL, null on any failure (never a ui:error).
	z.strictObject({
		type: z.literal('asset:loaded'),
		requestId,
		dataUrl: z.nullable(z.string().check(z.startsWith('data:'))),
	}),
	// 15d: the answer to clipboard:read, the clipboard's plain text; null on any failure or past
	// MAX_PASTE_CHARS.
	z.strictObject({
		type: z.literal('clipboard:text'),
		requestId,
		text: z.nullable(z.string().check(z.maxLength(MAX_PASTE_CHARS))),
	}),
	// Success answer to any page:* request, a cancelled delete included.
	z.strictObject({ type: z.literal('page:saved'), requestId }),
	// 13l: success answer to frame:rename, frame:delete (with the deleted/ folder its Undo restores)
	// and frame:restore.
	z.strictObject({
		type: z.literal('frame:saved'),
		requestId,
		deletionId: z.optional(z.string().check(z.regex(DELETED_FRAME_NAME_PATTERN))),
	}),
	// 13l: the frame title's context menu (Rename Frame, Delete Frame); not an answer.
	z.strictObject({
		type: z.literal('frame:action'),
		pageId: pageIdField,
		frameId: z.string(),
		action: z.enum(['rename', 'delete']),
	}),
	// 13g2: Go to's frame jump. The chrome acts only on an id in its own frame list.
	z.strictObject({
		type: z.literal('panel:reveal-frame'),
		pageId: pageIdField,
		frameId: z.string(),
	}),
	// 13g2: a palette command; the page runs what its key runs, under the key's rules. Not an answer.
	z.strictObject({
		type: z.literal('panel:command'),
		command: z.enum([
			'fit-all',
			'mode-interact',
			'mode-edit',
			'mode-comment',
			'comments-panel',
			'copy-open-comments',
			'shortcuts',
		]),
	}),
	z.strictObject({
		type: z.literal('ui:error'),
		message: z.string(),
		requestId: z.optional(requestId),
		// Only on a PICK_OUTDATED answer: the popover offers Reload from disk.
		action: z.optional(z.literal('reload')),
	}),
	// Success answer to comment:copy and comment:copy-open. `count` = comments this copy moved from
	// open to sent (0 for a re-copy, or when the Agent resolved them first).
	z.strictObject({
		type: z.literal('ui:copied'),
		requestId,
		count: z.int().check(z.gte(0)),
	}),
	// Success answer to artboard:edit and artboard:history. `html` is the new tagged frame copy, the
	// exact string the watcher echo's canvas:updated will carry. The chrome adopts it; after a step
	// it also reloads the frame. The flags are the frame's history after this write.
	z.strictObject({
		type: z.literal('artboard:edited'),
		requestId,
		frameId: z.string(),
		hash: z.string(),
		generation,
		html: z.string(),
		canUndo: z.boolean(),
		canRedo: z.boolean(),
		// Only on a written delete: open comments that targeted the element or something inside it.
		lostComments: z.optional(z.int().check(z.gte(0))),
		// Only on a successful move (same bytes included): the element's number in the new document.
		movedTo: z.optional(z.int().check(z.gte(0))),
		// Only on an in-place text edit: the numbered elements it removed (later numbers shifted).
		removed: z.optional(z.int().check(z.gte(0))),
	}),
	// Success answer to an artboard:history step of a frame placement (move or resize). The chrome
	// takes the flags and reloads nothing; the placement arrives in the refresh's canvas:updated.
	z.strictObject({
		type: z.literal('artboard:placed'),
		requestId,
		frameId: z.string(),
		canUndo: z.boolean(),
		canRedo: z.boolean(),
	}),
]);

// Unknown `type`, a non-object, an unknown key or any bad field (a list entry included) returns
// undefined; never throws.
export const parseHostMessage = (data: unknown): HostMessage | undefined => {
	const parsed = hostMessageSchema.safeParse(data);
	return parsed.success ? parsed.data : undefined;
};

export type MessageRoute = { kind: 'frame'; frameId: string } | { kind: 'host' } | { kind: 'drop' };

// Who sent a window message. A registered frame's window wins, whatever the payload claims. An
// opaque-origin sender that is not (or no longer) registered never reaches the host parser.
// `source` null never matches: a detached iframe's contentWindow is null too.
export const routeMessage = ({
	source,
	origin,
	iframes,
}: {
	source: unknown;
	origin: string;
	iframes: ReadonlyMap<string, { contentWindow: unknown }>;
}): MessageRoute => {
	if (source !== null) {
		for (const [frameId, iframe] of iframes) {
			if (iframe.contentWindow === source) {
				return { kind: 'frame', frameId };
			}
		}
	}
	return origin === 'null' ? { kind: 'drop' } : { kind: 'host' };
};
