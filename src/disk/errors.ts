import type { EditRefusal } from './editValues';
import { toOneLine } from '../webview/frame/frameMessages';
import {
	ARTBOARDS_DIR,
	CANVAS_SCHEMA_VERSION,
	COMMENTS_SCHEMA_VERSION,
	PICK_OUTDATED_MESSAGE,
	PROJECT_SCHEMA_VERSION,
	type PageEntry,
	SCHEMA_VERSION,
	artboardMetaPathSegments,
	canvasPathSegments,
	commentsPathSegments,
	manifestPathSegments,
	pageDirSegments,
	pageEntrySegments,
	projectPathSegments,
	rootEntrySegments,
} from './layout';

export abstract class VibeboardError extends Error {
	abstract readonly code: string;
}

// Our authored copy for a domain error; the fallback for anything else (it may carry a path).
export const toSafeArtboardErrorMessage = (
	error: unknown,
	fallback = 'Could not load the canvas. Check the Output panel: Vibeboard.',
): string => (error instanceof VibeboardError ? error.message : fallback);

export const isErrno = (error: unknown, code: string): boolean =>
	typeof error === 'object' && error !== null && 'code' in error && error.code === code;

export class InvalidArtboardIdError extends VibeboardError {
	readonly code = 'INVALID_ARTBOARD_ID' as const;

	constructor(
		readonly artboardId: string,
		options?: { cause?: unknown },
	) {
		super('Artboard id is invalid. Use only letters, digits, dot, underscore, or hyphen.', options);
		this.name = 'InvalidArtboardIdError';
	}
}

export class CorruptManifestError extends VibeboardError {
	readonly code = 'CORRUPT_MANIFEST' as const;

	readonly pageId: string;

	constructor({ pageId }: { pageId: string }, options?: { cause?: unknown }) {
		super(
			`Artboard manifest is invalid. Fix or restore ${manifestPathSegments(pageId).join('/')} (version ${SCHEMA_VERSION}).`,
			options,
		);
		this.name = 'CorruptManifestError';
		this.pageId = pageId;
	}
}

export class UnsupportedSchemaVersionError extends VibeboardError {
	readonly code = 'UNSUPPORTED_SCHEMA_VERSION' as const;

	readonly pageId: string;

	readonly version: number;

	constructor(
		{ pageId, version }: { pageId: string; version: number },
		options?: { cause?: unknown },
	) {
		super(
			`Artboard manifest version ${version} is unsupported. Expected version ${SCHEMA_VERSION}. Fix or restore ${manifestPathSegments(pageId).join('/')}.`,
			options,
		);
		this.name = 'UnsupportedSchemaVersionError';
		this.pageId = pageId;
		this.version = version;
	}
}

export class CorruptCanvasError extends VibeboardError {
	readonly code = 'CORRUPT_CANVAS' as const;

	readonly pageId: string;

	constructor({ pageId }: { pageId: string }, options?: { cause?: unknown }) {
		super(
			`Canvas layout is invalid. Fix or restore ${canvasPathSegments(pageId).join('/')} (version ${CANVAS_SCHEMA_VERSION}), or delete it to auto-place every frame.`,
			options,
		);
		this.name = 'CorruptCanvasError';
		this.pageId = pageId;
	}
}

export class UnsupportedCanvasVersionError extends VibeboardError {
	readonly code = 'UNSUPPORTED_CANVAS_VERSION' as const;

	readonly pageId: string;

	readonly version: number;

	constructor(
		{ pageId, version }: { pageId: string; version: number },
		options?: { cause?: unknown },
	) {
		super(
			`Canvas layout version ${version} is unsupported (expected ${CANVAS_SCHEMA_VERSION}). Fix ${canvasPathSegments(pageId).join('/')} or delete it to auto-place every frame.`,
			options,
		);
		this.name = 'UnsupportedCanvasVersionError';
		this.pageId = pageId;
		this.version = version;
	}
}

export class CorruptMetaError extends VibeboardError {
	readonly code = 'CORRUPT_META' as const;

	readonly pageId: string;

	readonly artboardId: string;

	constructor(
		{ pageId, artboardId }: { pageId: string; artboardId: string },
		options?: { cause?: unknown },
	) {
		super(
			`Artboard "${artboardId}" meta is invalid. Restore ${artboardMetaPathSegments(pageId, artboardId).join('/')} or set_artboard a new id.`,
			options,
		);
		this.name = 'CorruptMetaError';
		this.pageId = pageId;
		this.artboardId = artboardId;
	}
}

export class InvalidArgsError extends VibeboardError {
	readonly code = 'INVALID_ARGS' as const;

	constructor(message: string, options?: { cause?: unknown }) {
		super(message, options);
		this.name = 'InvalidArgsError';
	}
}

export class ArtboardExistsError extends VibeboardError {
	readonly code = 'ARTBOARD_EXISTS' as const;

	constructor(
		readonly artboardId: string,
		options?: { cause?: unknown },
	) {
		super(
			`Artboard "${artboardId}" already exists. Call update_artboard or use a new id.`,
			options,
		);
		this.name = 'ArtboardExistsError';
	}
}

export class ArtboardNotFoundError extends VibeboardError {
	readonly code = 'ARTBOARD_NOT_FOUND' as const;

	constructor(
		readonly artboardId: string,
		options?: { cause?: unknown },
	) {
		super(
			artboardId.length === 0
				? 'Artboard not found. Call list_artboards, then set_artboard or set_active_artboard.'
				: `Artboard "${artboardId}" not found. Call list_artboards, then set_artboard or set_active_artboard.`,
			options,
		);
		this.name = 'ArtboardNotFoundError';
	}
}

// Export has nothing to write: no artboards dir, or no artboard files. Same code as not-found.
export class NoArtboardsToExportError extends VibeboardError {
	readonly code = 'ARTBOARD_NOT_FOUND' as const;

	constructor(options?: { cause?: unknown }) {
		super(
			'No artboards to export. Create an artboard first (your agent does this with `set_artboard`).',
			options,
		);
		this.name = 'NoArtboardsToExportError';
	}
}

export class NoWorkspaceError extends VibeboardError {
	readonly code = 'NO_WORKSPACE' as const;

	constructor(options?: { message?: string; cause?: unknown }) {
		super(
			options?.message ?? 'No workspace folder is available. Open a workspace folder.',
			options,
		);
		this.name = 'NoWorkspaceError';
	}
}

export class InvalidRootError extends VibeboardError {
	readonly code = 'INVALID_ROOT' as const;

	constructor(
		readonly roots: readonly string[],
		options?: { cause?: unknown },
	) {
		super(
			'rootPath is not an open workspace folder. Retry with rootPath set to one of roots.',
			options,
		);
		this.name = 'InvalidRootError';
	}
}

export class DiskError extends VibeboardError {
	readonly code = 'DISK_ERROR' as const;

	constructor(message?: string | { cause?: unknown }, options?: { cause?: unknown }) {
		const authoredMessage =
			typeof message === 'string'
				? message
				: 'Could not read or write artboard files. Check Output/stderr; fix folder permissions.';
		super(authoredMessage, typeof message === 'string' ? options : message);
		this.name = 'DiskError';
	}
}

export type ConflictCompared = {
	expectedGeneration?: number;
	actualGeneration?: number;
	expectedHash?: string;
	actualHash?: string;
};

export class ConflictError extends VibeboardError {
	readonly code = 'conflict' as const;

	constructor(
		readonly artboardId: string,
		readonly compared: ConflictCompared,
		options?: { cause?: unknown },
	) {
		super(
			`Artboard "${artboardId}" changed since your base or while this edit ran. Read it again (read_artboard; for edit_artboard also the file at path), then redo your change against the new version.`,
			options,
		);
		this.name = 'ConflictError';
	}
}

// edit_artboard copy names the index (0-based, like the array), never the HTML or the find text.
export class FindNotFoundError extends VibeboardError {
	readonly code = 'FIND_NOT_FOUND' as const;

	readonly artboardId: string;

	readonly index: number;

	constructor(
		{ artboardId, index }: { artboardId: string; index: number },
		options?: { cause?: unknown },
	) {
		super(
			`edits[${index}].find was not found in artboard "${artboardId}" (each find is matched against the document after the edits before it). Nothing was written. Read the artboard again and copy the text exactly: whitespace and line endings (\\r\\n or \\n) count.`,
			options,
		);
		this.name = 'FindNotFoundError';
		this.artboardId = artboardId;
		this.index = index;
	}
}

export class FindAmbiguousError extends VibeboardError {
	readonly code = 'FIND_AMBIGUOUS' as const;

	readonly artboardId: string;

	readonly index: number;

	readonly offsets: readonly [number, number];

	constructor(
		{
			artboardId,
			index,
			offsets,
		}: { artboardId: string; index: number; offsets: readonly [number, number] },
		options?: { cause?: unknown },
	) {
		super(
			`edits[${index}].find occurs more than once in artboard "${artboardId}" (at offsets ${offsets[0]} and ${offsets[1]} of the document after the edits before it). Nothing was written. Add surrounding text so it occurs exactly once.`,
			options,
		);
		this.name = 'FindAmbiguousError';
		this.artboardId = artboardId;
		this.index = index;
		this.offsets = offsets;
	}
}

// read_artboard's selector read: the selector is JSON-quoted, so any text it holds stays one value.
export class SelectorNotFoundError extends VibeboardError {
	readonly code = 'SELECTOR_NOT_FOUND' as const;

	readonly artboardId: string;

	readonly selector: string;

	readonly reason: 'no-match' | 'no-range';

	constructor(
		{
			artboardId,
			selector,
			reason,
		}: { artboardId: string; selector: string; reason: 'no-match' | 'no-range' },
		options?: { cause?: unknown },
	) {
		const quoted = JSON.stringify(selector);
		super(
			reason === 'no-match'
				? `No element in artboard "${artboardId}" matches selector ${quoted}. The file's source is searched, not the live page: an element a script adds is never found. Check the selector against the file at path, or read_artboard without selector.`
				: `Selector ${quoted} matches one element in artboard "${artboardId}", but its markup has no exact range in the file (an implied tag such as tbody, an implied end tag, a misnested tag, or text the parser moved, as around body and html). Search the file at path, or read_artboard without selector.`,
			options,
		);
		this.name = 'SelectorNotFoundError';
		this.artboardId = artboardId;
		this.selector = selector;
		this.reason = reason;
	}
}

export class SelectorAmbiguousError extends VibeboardError {
	readonly code = 'SELECTOR_AMBIGUOUS' as const;

	readonly artboardId: string;

	readonly selector: string;

	readonly count: number;

	constructor(
		{ artboardId, selector, count }: { artboardId: string; selector: string; count: number },
		options?: { cause?: unknown },
	) {
		super(
			`Selector ${JSON.stringify(selector)} matches ${count} elements in artboard "${artboardId}". Make it match one (add an #id, a class or :nth-of-type(n)) and retry.`,
			options,
		);
		this.name = 'SelectorAmbiguousError';
		this.artboardId = artboardId;
		this.selector = selector;
		this.count = count;
	}
}

export class LockTimeoutError extends VibeboardError {
	readonly code = 'WORKSPACE_BUSY' as const;

	constructor(options?: { cause?: unknown }) {
		super('Another Vibeboard write is in progress. Retry in a moment.', options);
		this.name = 'LockTimeoutError';
	}
}

// The panel's frame:place base no longer matches disk (the Agent or another write moved it).
export class FrameMovedError extends VibeboardError {
	readonly code = 'FRAME_MOVED' as const;

	constructor(
		readonly frameId: string,
		options?: { cause?: unknown },
	) {
		super('This frame moved while you were dragging it. Showing its current position.', options);
		this.name = 'FrameMovedError';
	}
}

export class CorruptCommentsError extends VibeboardError {
	readonly code = 'CORRUPT_COMMENTS' as const;

	readonly pageId: string;

	constructor({ pageId }: { pageId: string }, options?: { cause?: unknown }) {
		super(
			`Comments file is invalid. Fix or restore ${commentsPathSegments(pageId).join('/')} (version ${COMMENTS_SCHEMA_VERSION}), or delete it to drop every comment.`,
			options,
		);
		this.name = 'CorruptCommentsError';
		this.pageId = pageId;
	}
}

export class UnsupportedCommentsVersionError extends VibeboardError {
	readonly code = 'UNSUPPORTED_COMMENTS_VERSION' as const;

	readonly pageId: string;

	readonly version: number;

	constructor(
		{ pageId, version }: { pageId: string; version: number },
		options?: { cause?: unknown },
	) {
		super(
			`Comments file version ${version} is unsupported (expected ${COMMENTS_SCHEMA_VERSION}). Update the vibeboard extension, or fix ${commentsPathSegments(pageId).join('/')}.`,
			options,
		);
		this.name = 'UnsupportedCommentsVersionError';
		this.pageId = pageId;
		this.version = version;
	}
}

export class CommentNotFoundError extends VibeboardError {
	readonly code = 'COMMENT_NOT_FOUND' as const;

	constructor(options?: { cause?: unknown }) {
		super('Comment not found. Call list_comments to see current comment ids.', options);
		this.name = 'CommentNotFoundError';
	}
}

export class CommentResolvedError extends VibeboardError {
	readonly code = 'COMMENT_RESOLVED' as const;

	constructor(options?: { cause?: unknown }) {
		super(
			"Comment is already resolved. Call list_comments({ status: 'open' }) for open work.",
			options,
		);
		this.name = 'CommentResolvedError';
	}
}

// The panel's comment pick no longer matches the artboard's generation on disk.
export class PickOutdatedError extends VibeboardError {
	readonly code = 'PICK_OUTDATED' as const;

	constructor(
		readonly frameId: string,
		options?: { cause?: unknown },
	) {
		super(PICK_OUTDATED_MESSAGE, options);
		this.name = 'PickOutdatedError';
	}
}

// Why an Edit-mode change was refused: the edit core's refusal, or the file is (or the edit would
// make it) larger than the panel previews.
export type EditRefusedReason = EditRefusal | 'too-large';

// Panel copy: only the panel's edit path throws EditRefusedError.
const EDIT_REFUSED_MESSAGES: Record<EditRefusedReason, string> = {
	'unknown-number': 'This element cannot be edited here. Ask the Agent to change it.',
	'shared-number': 'This element cannot be edited here. Ask the Agent to change it.',
	'not-plain-text': 'This element contains other elements. Ask the Agent to change its text.',
	'not-inline-text': "This text can't be edited here. Ask the Agent to change it.",
	'text-changed': 'A script on the page changed this text. Ask the Agent to change it.',
	'invalid-value': 'That value cannot be saved. Check it and try again.',
	'unsupported-style': "This element's style cannot be edited here. Ask the Agent to change it.",
	'too-large': 'This frame is too large to edit here. Ask the Agent to change it.',
	'not-removable': 'This element cannot be deleted here. Ask the Agent to remove it.',
	'not-movable': 'This element cannot be moved here. Ask the Agent to move it.',
	'no-sibling': 'There is no element to move past in that direction.',
};

export class EditRefusedError extends VibeboardError {
	readonly code = 'EDIT_REFUSED' as const;

	constructor(
		readonly reason: EditRefusedReason,
		options?: { cause?: unknown },
	) {
		super(EDIT_REFUSED_MESSAGES[reason], options);
		this.name = 'EditRefusedError';
	}
}

// A frame's asset the host will not read (asset:read): a bad name or type, a symlink, too big, or
// unreadable. Host log only; the frame shows a broken image.
export class AssetRefusedError extends VibeboardError {
	readonly code = 'ASSET_REFUSED' as const;

	constructor(message: string, options?: { cause?: unknown }) {
		super(message, options);
		this.name = 'AssetRefusedError';
	}
}

export class PageNotFoundError extends VibeboardError {
	readonly code = 'PAGE_NOT_FOUND' as const;

	// noFolder: indexed but its folder is gone; unlisted: project.json does not list the id.
	readonly reason: 'noFolder' | 'unlisted';

	constructor(
		readonly pageId: string,
		{ reason = 'noFolder', ...options }: { reason?: 'noFolder' | 'unlisted'; cause?: unknown } = {},
	) {
		super(
			reason === 'unlisted'
				? `Page "${pageId}" does not exist. Call list_artboards() without pageId for the page ids.`
				: `Page "${pageId}" has no folder. Restore ${pageDirSegments(pageId).join('/')}/, or delete ${projectPathSegments.join('/')} to rebuild the page list from the page folders.`,
			options,
		);
		this.reason = reason;
		this.name = 'PageNotFoundError';
	}
}

export class CorruptProjectError extends VibeboardError {
	readonly code = 'CORRUPT_PROJECT' as const;

	constructor(options?: { cause?: unknown }) {
		super(
			`Project index is invalid. Fix ${projectPathSegments.join('/')} (version ${PROJECT_SCHEMA_VERSION}), or delete it to rebuild the page list from the page folders. Page titles then reset to "Page <n>".`,
			options,
		);
		this.name = 'CorruptProjectError';
	}
}

export class UnsupportedProjectVersionError extends VibeboardError {
	readonly code = 'UNSUPPORTED_PROJECT_VERSION' as const;

	constructor(
		readonly version: number,
		options?: { cause?: unknown },
	) {
		super(
			`Project index version ${version} is unsupported (expected ${PROJECT_SCHEMA_VERSION}). Update the vibeboard extension, or fix ${projectPathSegments.join('/')}.`,
			options,
		);
		this.name = 'UnsupportedProjectVersionError';
	}
}

const migrationConflictMessage = (pageId: string, names: readonly PageEntry[]): string => {
	const rootArtboards = rootEntrySegments(ARTBOARDS_DIR).join('/');
	const pageArtboards = pageEntrySegments(pageId, ARTBOARDS_DIR).join('/');
	const clauses = names.map((name) =>
		name === ARTBOARDS_DIR
			? `${rootArtboards}/ is a folder, but artboards now live in ${pageArtboards}/`
			: `${rootEntrySegments(name).join('/')} and ${pageEntrySegments(pageId, name).join('/')} both exist`,
	);
	const artboardsStep = names.includes(ARTBOARDS_DIR)
		? ` Move the files you want from ${rootArtboards}/ into ${pageArtboards}/, then delete ${rootArtboards}/ (quit and reopen your editor or restart your agent first if an older vibeboard MCP server may still be running).`
		: '';
	const jsonStep = names.some((name) => name !== ARTBOARDS_DIR)
		? ' Keep one copy of each JSON file: move or delete the other by hand.'
		: '';
	return `Cannot move the existing design into ${pageDirSegments(pageId).join('/')}/: ${clauses.join('; ')}.${artboardsStep}${jsonStep} Then retry.`;
};

// A 0.4 entry and its page-folder twin both exist: the migration never picks one, the user does.
export class MigrationConflictError extends VibeboardError {
	readonly code = 'MIGRATION_CONFLICT' as const;

	readonly pageId: string;

	readonly names: readonly PageEntry[];

	constructor(
		{ pageId, names }: { pageId: string; names: readonly PageEntry[] },
		options?: { cause?: unknown },
	) {
		super(migrationConflictMessage(pageId, names), options);
		this.name = 'MigrationConflictError';
		this.pageId = pageId;
		this.names = names;
	}
}

// The disk lib has no OutputChannel, so disk-lib failures (and the MCP's ROOTS parse) go to stderr.
// One line per call (a zod error's message is multi-line JSON), with no control or ANSI escape
// bytes: a JSON SyntaxError quotes the corrupt file.
export const logStderr = (scope: string, error: unknown): void => {
	try {
		const message = String(error instanceof Error ? error.message : error);
		process.stderr.write(`vibeboard: ${scope} failed: ${toOneLine(message, message.length)}\n`);
	} catch {
		// ponytail: a sync throw (a throwing message getter or toString, a sync write failure) is
		// dropped so the caller's original failure wins; an async EPIPE is a stream 'error' event and is
		// not covered. In the extension host this lands in the Extension Host log, not the Vibeboard
		// Output channel. Upgrade path: host callers log through logDiskError.
	}
};

// Rethrows a domain error as is; any other fs failure becomes DISK_ERROR with the cause kept.
export const throwDiskError = (error: unknown): never => {
	if (error instanceof VibeboardError) {
		throw error;
	}
	throw new DiskError({ cause: error });
};
