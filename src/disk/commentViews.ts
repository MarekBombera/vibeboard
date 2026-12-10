import { elementOwnRange } from './artboardEdit';
import {
	type ArtboardDocument,
	type ArtboardElement,
	type CommentDocument,
	type CommentFlags,
	CHECK_BUDGET_MS,
	HINT_CHECK_BUDGET,
	commentFlags,
	matchCommentTarget,
	parseArtboardDocument,
} from './commentTarget';
import type { Comment } from './commentsFile';
import { DiskError, logStderr } from './errors';
import { MAX_COMMENT_SOURCE_CHARS, artboardHtmlPathSegments } from './layout';
import {
	type PageLocation,
	layoutEntryKind,
	readUtf8IfExists,
	workspaceJoin,
	workspaceLayoutFile,
} from './layoutFs';

// Each comment's stale / targetMissing flags, checked against its frame's HTML on disk.

export type CommentView = Comment & CommentFlags;

// One parse per workspace, page and frame, reused while the HTML text is identical (which also keeps
// matchCommentTarget's per-document match cache, so an unchanged frame runs no match).
// ponytail: FIFO at MAX_PARSED_DOCUMENTS; source tags and edits insert here too, so more than 32
// changed frames evict comment trees and re-parse. A tree with locations is about 34 MB per
// realistic 1.5M-char frame, 134 MB for bare tiny tags: 1.1 to 4.3 GB at the cap. Upgrade path:
// LRU, plus a cap on total HTML chars.
const MAX_PARSED_DOCUMENTS = 32;
const parsedDocuments = new Map<string, { html: string; document: ArtboardDocument }>();

export const frameCacheKey = ({
	workspaceRoot,
	pageId,
	frameId,
}: {
	workspaceRoot: string;
	pageId: string;
	frameId: string;
}): string => `${workspaceRoot}\0${pageId}\0${frameId}`;

export const cachedArtboardDocument = ({
	workspaceRoot,
	pageId,
	frameId,
	html,
}: {
	workspaceRoot: string;
	pageId: string;
	frameId: string;
	html: string;
}): ArtboardDocument => {
	const key = frameCacheKey({ workspaceRoot, pageId, frameId });
	const cached = parsedDocuments.get(key);
	if (cached?.html === html) {
		return cached.document;
	}
	const document = parseArtboardDocument(html);
	parsedDocuments.set(key, { html, document });
	for (const oldest of parsedDocuments.keys()) {
		if (parsedDocuments.size <= MAX_PARSED_DOCUMENTS) {
			break;
		}
		parsedDocuments.delete(oldest);
	}
	return document;
};

const loadArtboardDocument = async (
	page: PageLocation,
	frameId: string,
): Promise<CommentDocument> => {
	const key = frameCacheKey({ workspaceRoot: page.workspaceRoot, pageId: page.pageId, frameId });
	try {
		const html = await readUtf8IfExists(
			workspaceLayoutFile(page.workspaceRoot, artboardHtmlPathSegments(page.pageId, frameId)),
		);
		if (html === undefined) {
			parsedDocuments.delete(key);
			return 'missing';
		}
		return cachedArtboardDocument({
			workspaceRoot: page.workspaceRoot,
			pageId: page.pageId,
			frameId,
			html,
		});
	} catch (error: unknown) {
		if (error instanceof DiskError) {
			logStderr('comment target read', error);
			parsedDocuments.delete(key);
			return 'unreadable';
		}
		throw error;
	}
};

const loadFramePresence = async (page: PageLocation, frameId: string): Promise<CommentDocument> => {
	try {
		const kind = await layoutEntryKind(
			workspaceJoin(page.workspaceRoot, artboardHtmlPathSegments(page.pageId, frameId)),
		);
		if (kind === 'missing') {
			return 'missing';
		}
		if (kind === 'file') {
			return 'present';
		}
		return 'unreadable';
	} catch (error: unknown) {
		if (error instanceof DiskError) {
			logStderr('comment target read', error);
			return 'unreadable';
		}
		throw error;
	}
};

// Parse only frames a fingerprinted element comment needs; the rest need only existence.
// ponytail: a whole-file parse on the extension host thread, once per HTML change per frame; no
// byte cap. Upgrade path: a worker thread for the host read.
const documentsFor = async (
	page: PageLocation,
	comments: readonly Comment[],
): Promise<Map<string, CommentDocument>> => {
	const parseIds = new Set<string>();
	const presenceIds = new Set<string>();
	for (const comment of comments) {
		if (!comment.isPage && comment.targetFingerprint !== undefined) {
			parseIds.add(comment.frameId);
		} else {
			presenceIds.add(comment.frameId);
		}
	}
	const documents = new Map<string, CommentDocument>();
	for (const frameId of parseIds) {
		documents.set(frameId, await loadArtboardDocument(page, frameId));
	}
	for (const frameId of presenceIds) {
		if (!documents.has(frameId)) {
			documents.set(frameId, await loadFramePresence(page, frameId));
		}
	}
	return documents;
};

export const withCommentViews = async (
	page: PageLocation,
	comments: Comment[],
): Promise<CommentView[]> => {
	const documents = await documentsFor(page, comments);
	// After the parse: the budget bounds matching only, so a slow parse never skips a match.
	const started = performance.now();
	return comments.map((comment) => {
		const document = documents.get(comment.frameId) ?? 'missing';
		// Page and presence-only comments cost no match, so the budget never skips them.
		const needsMatch =
			typeof document === 'object' && !comment.isPage && comment.targetFingerprint !== undefined;
		if (needsMatch && performance.now() - started > CHECK_BUDGET_MS) {
			return { ...comment, stale: null, targetMissing: null, hint: HINT_CHECK_BUDGET };
		}
		return { ...comment, ...commentFlags({ target: comment, document }) };
	});
};

// get_comment's (MCP) target markup: whole or absent, never cut short.
export type CommentSource =
	| { source: string; sourceCount: number; sourceOccurrence: number }
	| { noSource: string };

const NO_SOURCE_PAGE = 'The comment is on the whole frame. Search the file at path.';

const NO_SOURCE_UNCONFIRMED =
	'The target is not confirmed on disk; see stale, targetMissing and hint.';

const NO_SOURCE_NO_RANGE =
	"The target's markup has no exact range in the file now. Search the file at path.";

const NO_SOURCE_FRAME_GONE = 'The frame file is gone or unreadable now; call get_comment again.';

const NO_SOURCE_CONTAINER =
	'The target contains other elements. Search the file at path for the part to change.';

const NO_SOURCE_TOO_LONG = `The target's markup is over ${MAX_COMMENT_SOURCE_CHARS} characters. Search the file at path.`;

// How often `text` occurs in `html` (overlaps counted, as edit_artboard's "find occurs once" rule
// counts them) and which of those, 1-based in file order, starts at `start`.
const occurrences = ({
	html,
	text,
	start,
}: {
	html: string;
	text: string;
	start: number;
}): { count: number; occurrence: number } => {
	let count = 0;
	let occurrence = 0;
	for (let index = html.indexOf(text); index !== -1; index = html.indexOf(text, index + 1)) {
		count += 1;
		if (index === start) {
			occurrence = count;
		}
	}
	return { count, occurrence };
};

// The element's children cover exactly the file text between its tags. A misnested tag the parser
// repaired (`<b>one<p>two</b>`) or a template's content leaves a gap: its tags enclose markup of
// another element, so a find on that span would rewrite it too. No end tag: nothing between.
// ponytail: a `pre` / `textarea` whose first newline the parser drops also fails, so it gets no
// source. Upgrade path: allow that one leading newline for those tags.
// ponytail: stray markup the parser drops or merges (`<p>a<body onload=x>b</p>`) sits inside a text
// child's range, so it passes and a find on it drops that attribute from body. Upgrade path:
// refuse a text child whose source holds a `<` its value does not.
const childrenFillTags = (element: ArtboardElement): boolean => {
	const location = element.sourceCodeLocation;
	const startTag = location?.startTag;
	const endTag = location?.endTag;
	if (startTag === undefined || endTag === undefined) {
		return true;
	}
	let offset = startTag.endOffset;
	for (const child of element.childNodes) {
		const childLocation = child.sourceCodeLocation;
		if (childLocation === undefined || childLocation === null) {
			return false;
		}
		if (childLocation.startOffset !== offset) {
			return false;
		}
		offset = childLocation.endOffset;
	}
	return offset === endTag.startOffset;
};

const readFrameHtml = async (page: PageLocation, frameId: string): Promise<string | undefined> => {
	try {
		return await readUtf8IfExists(
			workspaceLayoutFile(page.workspaceRoot, artboardHtmlPathSegments(page.pageId, frameId)),
		);
	} catch (error: unknown) {
		if (error instanceof DiskError) {
			logStderr('comment source read', error);
			return undefined;
		}
		throw error;
	}
};

// Re-reads the frame and re-matches, so a source never comes from bytes the flags did not approve.
export const commentSource = async ({
	page,
	comment,
}: {
	page: PageLocation;
	comment: CommentView;
}): Promise<CommentSource> => {
	if (comment.isPage) {
		return { noSource: NO_SOURCE_PAGE };
	}
	if (comment.stale !== false || comment.targetMissing !== false) {
		return { noSource: NO_SOURCE_UNCONFIRMED };
	}
	const html = await readFrameHtml(page, comment.frameId);
	if (html === undefined) {
		return { noSource: NO_SOURCE_FRAME_GONE };
	}
	const document = cachedArtboardDocument({
		workspaceRoot: page.workspaceRoot,
		pageId: page.pageId,
		frameId: comment.frameId,
		html,
	});
	const match = matchCommentTarget({ document, selector: comment.selector });
	if (
		!match.checkable ||
		match.matches !== 1 ||
		match.element === undefined ||
		match.fingerprint !== comment.targetFingerprint
	) {
		return { noSource: NO_SOURCE_NO_RANGE };
	}
	if (match.hasElementChildren === true) {
		return { noSource: NO_SOURCE_CONTAINER };
	}
	const range = elementOwnRange({ html, element: match.element });
	if (range === undefined || !childrenFillTags(match.element)) {
		return { noSource: NO_SOURCE_NO_RANGE };
	}
	if (range.end - range.start > MAX_COMMENT_SOURCE_CHARS) {
		return { noSource: NO_SOURCE_TOO_LONG };
	}
	const source = html.slice(range.start, range.end);
	const { count, occurrence } = occurrences({ html, text: source, start: range.start });
	return { source, sourceCount: count, sourceOccurrence: occurrence };
};
