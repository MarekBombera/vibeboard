import { REQUEST_ID_PATTERN, chromeMessageSchema } from './chromeMessageSchema';
import type { ArtboardEdit } from '../disk/artboardEdit';
import type { CommentView } from '../disk/commentViews';
import type { NewComment } from '../disk/commentsFile';
import { isRecord } from '../webview/frame/frameMessages';
import type {
	ArtboardEditMessage,
	ChromeMessage,
	CommentCreateMessage,
	CommentRequestMessage,
	FrameRequestMessage,
	PageRequestMessage,
	PostedComment,
} from '../webview/hostMessages';

// No `vscode` import, so parsing the panel's untrusted input stays unit-testable.

// Unknown `type`, a non-object, an unknown key or any failing field is `success: false`, with
// zod's error for the log; never throws.
export const parseChromeMessage = (
	value: unknown,
): ReturnType<typeof chromeMessageSchema.safeParse> => chromeMessageSchema.safeParse(value);

const claimsType = (
	value: unknown,
	type: ChromeMessage['type'],
): value is Record<string, unknown> =>
	value !== null && typeof value === 'object' && 'type' in value && value.type === type;

// Valid or not: every claimed attempt gets an answer.
export const isFramePlaceAttempt = (value: unknown): boolean => claimsType(value, 'frame:place');

// Never answered; claimed by type so a malformed one is still logged.
export const isFrameHeightsAttempt = (value: unknown): boolean =>
	claimsType(value, 'frame:heights');

// Never answered (13f2); claimed by type so a malformed one is still logged.
export const isFrameActivateAttempt = (value: unknown): boolean =>
	claimsType(value, 'frame:activate');

export const isArtboardEditAttempt = (value: unknown): boolean =>
	claimsType(value, 'artboard:edit');

export const isArtboardHistoryAttempt = (value: unknown): boolean =>
	claimsType(value, 'artboard:history');

// Valid or not: every claimed attempt gets one asset:loaded.
export const isAssetReadAttempt = (value: unknown): boolean => claimsType(value, 'asset:read');

// Read before any parse, so a request that fails it can still be answered. Undefined: nothing to
// answer to.
export const claimedRequestId = (value: unknown): string | undefined => {
	const requestId =
		value !== null && typeof value === 'object' && 'requestId' in value
			? value.requestId
			: undefined;
	return typeof requestId === 'string' && REQUEST_ID_PATTERN.test(requestId)
		? requestId
		: undefined;
};

// Records, not lists: `satisfies` fails the build when a request type is added to or removed from
// the message union without this table.
const COMMENT_REQUEST_TYPES = {
	'comment:create': true,
	'comment:reply': true,
	'comment:set-status': true,
	'comment:copy': true,
	'comment:copy-open': true,
} satisfies Record<CommentRequestMessage['type'], true>;

const PAGE_REQUEST_TYPES = {
	'page:open': true,
	'page:create': true,
	'page:rename': true,
	'page:delete': true,
} satisfies Record<PageRequestMessage['type'], true>;

const FRAME_REQUEST_TYPES = {
	'frame:rename': true,
	'frame:delete': true,
	'frame:restore': true,
} satisfies Record<FrameRequestMessage['type'], true>;

const claimedTypeIn = <Type extends string>(
	types: Record<Type, true>,
	type: unknown,
): type is Type => typeof type === 'string' && Object.hasOwn(types, type);

// Valid or not, read before any parse, so every attempt gets an answer. Undefined: not a comment
// request.
export const commentRequestType = (value: unknown): CommentRequestMessage['type'] | undefined => {
	const type = isRecord(value) ? value.type : undefined;
	return claimedTypeIn(COMMENT_REQUEST_TYPES, type) ? type : undefined;
};

// Valid or not, read before any parse, so every attempt gets an answer. Undefined: not a page
// request.
export const pageRequestType = (value: unknown): PageRequestMessage['type'] | undefined => {
	const type = isRecord(value) ? value.type : undefined;
	return claimedTypeIn(PAGE_REQUEST_TYPES, type) ? type : undefined;
};

// Valid or not, read before any parse, so every attempt gets an answer. Undefined: not a frame
// request.
export const frameRequestType = (value: unknown): FrameRequestMessage['type'] | undefined => {
	const type = isRecord(value) ? value.type : undefined;
	return claimedTypeIn(FRAME_REQUEST_TYPES, type) ? type : undefined;
};

// The edit core's union, built key by key: nothing else of the message reaches it.
export const toArtboardEdit = (message: ArtboardEditMessage): ArtboardEdit => {
	if ('field' in message && message.field === 'delete') {
		return { sourceNumber: message.sourceNumber, field: 'delete', tagName: message.tagName };
	}
	if ('field' in message && message.field === 'move') {
		const { sourceNumber, tagName } = message;
		return 'direction' in message
			? { sourceNumber, field: 'move', tagName, direction: message.direction }
			: {
					sourceNumber,
					field: 'move',
					tagName,
					targetNumber: message.targetNumber,
					position: message.position,
				};
	}
	if ('field' in message && message.field === 'inline') {
		return {
			sourceNumber: message.sourceNumber,
			field: 'inline',
			runs: message.runs,
			liveRuns: message.liveRuns,
		};
	}
	return 'styles' in message
		? { sourceNumber: message.sourceNumber, styles: message.styles }
		: {
				sourceNumber: message.sourceNumber,
				field: 'text',
				value: message.value,
				liveText: message.liveText,
			};
};

// Pin = point / unclipped box, never the (maybe clipped or null) rect. A zero-size box pins at 0,
// not NaN (addComment clamps 0..1 but leaves NaN). A non-page null rect is left for addComment to
// reject; the chrome never sends one.
export const toNewComment = (message: CommentCreateMessage): NewComment => ({
	frameId: message.frameId,
	generation: message.generation,
	hash: message.hash,
	selector: message.selector,
	tagName: message.tagName,
	text: message.text,
	rect: message.isPage ? null : message.rect,
	pin: {
		x: message.box.width > 0 ? message.point.x / message.box.width : 0,
		y: message.box.height > 0 ? message.point.y / message.box.height : 0,
	},
	styles: message.styles,
	body: message.body,
	isPage: message.isPage,
});

// An explicit pick, never a spread: artboard, version, styles and targetFingerprint stay on disk,
// and the flag hint is Agent copy, not panel copy.
export const toPostedComment = (comment: CommentView): PostedComment => ({
	id: comment.id,
	frameId: comment.frameId,
	selector: comment.selector,
	tagName: comment.tagName,
	text: comment.text,
	rect:
		comment.rect === null
			? null
			: {
					x: comment.rect.x,
					y: comment.rect.y,
					width: comment.rect.width,
					height: comment.rect.height,
				},
	pin: { x: comment.pin.x, y: comment.pin.y },
	body: comment.body,
	isPage: comment.isPage,
	status: comment.status,
	createdAt: comment.createdAt,
	replies: comment.replies.map((reply) => ({
		id: reply.id,
		author: reply.author,
		body: reply.body,
		createdAt: reply.createdAt,
	})),
	stale: comment.stale,
	targetMissing: comment.targetMissing,
});
