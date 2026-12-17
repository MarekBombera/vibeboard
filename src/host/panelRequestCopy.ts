import {
	ArtboardExistsError,
	ArtboardNotFoundError,
	CommentNotFoundError,
	ConflictError,
	CorruptCanvasError,
	DiskError,
	EditRefusedError,
	FrameMovedError,
	InvalidArgsError,
	InvalidArtboardIdError,
	LockTimeoutError,
	NoArtboardsToExportError,
	PageNotFoundError,
	UnsupportedCanvasVersionError,
	VibeboardError,
	toSafeArtboardErrorMessage,
} from '../disk/errors';
import { DELETE_RETRY_MESSAGE, NOT_RESTORABLE_MESSAGE } from '../disk/frameDelete';
import { MAX_PAGES, MAX_PAGE_TITLE_CHARS } from '../disk/layout';
import type {
	CommentRequestMessage,
	FrameRequestMessage,
	PageRequestMessage,
} from '../webview/hostMessages';

// Allowlists that keep the disk lib's Agent copy out of the panel.

const CHECK_OUTPUT = 'Check the Output panel: Vibeboard.';

const EDIT_FRAME_GONE_MESSAGE = 'This frame no longer exists.';

const COMMENT_GONE_MESSAGE = 'This comment no longer exists.';

// 13j-D9: a disk error a person sees reads this copy by code; its own message is Agent copy (tool
// names, ids, paths) and goes only to the log. conflict, FIND_NOT_FOUND, FIND_AMBIGUOUS,
// SELECTOR_NOT_FOUND and SELECTOR_AMBIGUOUS stay unmapped: only edit_artboard raises the Find codes,
// only read_artboard the Selector ones, and every panel path maps conflict itself.
const PANEL_ERROR_COPY: Partial<Record<string, string>> = {
	INVALID_ARTBOARD_ID: "This frame's id is invalid.",
	CORRUPT_MANIFEST: `This page's frame list can't be read. ${CHECK_OUTPUT}`,
	UNSUPPORTED_SCHEMA_VERSION: `This page's frame list can't be read. ${CHECK_OUTPUT}`,
	CORRUPT_META: `This frame's settings file can't be read. ${CHECK_OUTPUT}`,
	ARTBOARD_EXISTS: 'A frame with this id already exists.',
	ARTBOARD_NOT_FOUND: EDIT_FRAME_GONE_MESSAGE,
	UNSUPPORTED_PROJECT_VERSION:
		'This design folder was written by a newer Vibeboard. Update the extension.',
	// Not in the spec's table: their Agent copy names a tool or an artboards/ path (13j notes).
	COMMENT_NOT_FOUND: COMMENT_GONE_MESSAGE,
	COMMENT_RESOLVED: 'This comment is already resolved.',
	MIGRATION_CONFLICT:
		'This design folder holds two copies of some files. Check the Output panel: Vibeboard for the steps.',
};

const NOTHING_TO_EXPORT_MESSAGE = 'No frames to export yet. Ask your agent to make one.';

const DISK_ERROR_MESSAGE =
	"Could not read or write the design files. Check the Output panel: Vibeboard and the folder's permissions. Try again.";

const PERSON_DISK_MESSAGES = new Set([DELETE_RETRY_MESSAGE, NOT_RESTORABLE_MESSAGE]);

// The one panel copy for a disk error; anything unmapped falls back to toSafeArtboardErrorMessage.
export const toPanelErrorMessage = (error: unknown, fallback?: string): string => {
	if (error instanceof NoArtboardsToExportError) {
		return NOTHING_TO_EXPORT_MESSAGE;
	}
	// A DiskError's own message is Agent copy (tool names, paths), except the frame delete copy.
	if (error instanceof DiskError) {
		return PERSON_DISK_MESSAGES.has(error.message) ? error.message : DISK_ERROR_MESSAGE;
	}
	const copy = error instanceof VibeboardError ? PANEL_ERROR_COPY[error.code] : undefined;
	return copy ?? toSafeArtboardErrorMessage(error, fallback);
};

const CREATE_FALLBACK_MESSAGE = 'Could not add the comment. Check the Output panel: Vibeboard.';

const MALFORMED_CREATE_MESSAGE = 'Could not add the comment. Pick the element again.';

const CHANGE_FALLBACK_MESSAGE = 'Could not save the change. Check the Output panel: Vibeboard.';

const MALFORMED_CHANGE_MESSAGE = 'Could not save the change. Try again.';

// Every page-bound request for a page that is gone; PageNotFoundError's own text is Agent copy.
export const PAGE_GONE_MESSAGE = 'That page no longer exists.';

// The copy types' fallback (a clipboard rejection lands here) and their malformed copy.
const COPY_FAILED_MESSAGE = 'Could not copy the prompt. Check the Output panel: Vibeboard.';

// The clipboard holds the prompt, but markCommentsSent threw (busy, corrupt, anything).
export const COPIED_NOT_MARKED_MESSAGE =
	'The prompt was copied, but the comment status was not updated. Try again.';

export const NOTHING_OPEN_MESSAGE = 'There are no open comments to copy.';

export const isCopyType = (type: CommentRequestMessage['type']): boolean =>
	type === 'comment:copy' || type === 'comment:copy-open';

const fallbackMessage = (type: CommentRequestMessage['type']): string =>
	type === 'comment:create'
		? CREATE_FALLBACK_MESSAGE
		: isCopyType(type)
			? COPY_FAILED_MESSAGE
			: CHANGE_FALLBACK_MESSAGE;

export const malformedRequestMessage = (type: CommentRequestMessage['type']): string =>
	type === 'comment:create'
		? MALFORMED_CREATE_MESSAGE
		: isCopyType(type)
			? COPY_FAILED_MESSAGE
			: MALFORMED_CHANGE_MESSAGE;

// The panel's own copy: the Agent copy of CommentNotFoundError says to call list_comments.
export const commentRequestErrorMessage = ({
	type,
	error,
}: {
	type: CommentRequestMessage['type'];
	error: unknown;
}): string =>
	error instanceof CommentNotFoundError
		? COMMENT_GONE_MESSAGE
		: error instanceof PageNotFoundError
			? PAGE_GONE_MESSAGE
			: toPanelErrorMessage(error, fallbackMessage(type));

export const MALFORMED_EDIT_MESSAGE = 'Could not save the edit. Try again.';

const EDIT_FALLBACK_MESSAGE = 'Could not save the edit. Check the Output panel: Vibeboard.';

const EDIT_CONFLICT_MESSAGE = 'This frame changed on disk. Make the edit again.';

export const NOTHING_TO_UNDO_MESSAGE = 'Nothing to undo in this frame.';

export const NOTHING_TO_REDO_MESSAGE = 'Nothing to redo in this frame.';

const HISTORY_CLEARED_MESSAGE = 'This frame changed on disk, so its undo history was cleared.';

export const MALFORMED_HISTORY_MESSAGE = 'Could not undo or redo. Try again.';

const HISTORY_FALLBACK_MESSAGE = 'Could not undo or redo. Check the Output panel: Vibeboard.';

// Panel copy for a failed artboard:edit or artboard:history, an allowlist in this order: every
// other domain error's own message is Agent copy (ConflictError says to read it again,
// CorruptMetaError to set_artboard), so it gets the fallback. Conflict, malformed and fallback
// copy differ by kind; not found, busy and disk copy are shared.
export const editRequestErrorMessage = (error: unknown, kind: 'edit' | 'history'): string => {
	if (error instanceof ConflictError) {
		return kind === 'edit' ? EDIT_CONFLICT_MESSAGE : HISTORY_CLEARED_MESSAGE;
	}
	// A placement step over a frame moved since (its own message is Agent copy).
	if (error instanceof FrameMovedError && kind === 'history') {
		return HISTORY_CLEARED_MESSAGE;
	}
	if (error instanceof ArtboardNotFoundError) {
		return EDIT_FRAME_GONE_MESSAGE;
	}
	if (error instanceof PageNotFoundError) {
		return PAGE_GONE_MESSAGE;
	}
	if (error instanceof InvalidArgsError || error instanceof InvalidArtboardIdError) {
		return kind === 'edit' ? MALFORMED_EDIT_MESSAGE : MALFORMED_HISTORY_MESSAGE;
	}
	if (
		error instanceof EditRefusedError ||
		error instanceof LockTimeoutError ||
		error instanceof DiskError
	) {
		return toPanelErrorMessage(error);
	}
	return kind === 'edit' ? EDIT_FALLBACK_MESSAGE : HISTORY_FALLBACK_MESSAGE;
};

// A page:* request that fails the parse, and a page:open the disk lib refuses as malformed.
export const MALFORMED_PAGE_REQUEST_MESSAGE = 'Could not change the pages. Try again.';

const PAGE_FOLDER_MISSING_MESSAGE =
	"This page's folder is missing. Delete the page to remove it from the list.";

const PAGES_FALLBACK_MESSAGE = 'Could not change the pages. Check the Output panel: Vibeboard.';

const PAGE_REFUSED_MESSAGES: Record<PageRequestMessage['type'], string> = {
	'page:open': MALFORMED_PAGE_REQUEST_MESSAGE,
	'page:create': `This project already has ${MAX_PAGES} pages. Delete one first.`,
	'page:rename': `A page title needs 1 to ${MAX_PAGE_TITLE_CHARS} characters and no control characters.`,
	'page:delete': 'The last page cannot be deleted.',
};

// Panel copy for a failed page:* request, an allowlist: PageNotFoundError and InvalidArgsError
// carry Agent copy (list_artboards), so each gets the panel's own text by reason or type. Corrupt,
// unsupported and migration errors get the fallback: their code and text are in the log, and the
// stage's own snapshot error already shows them.
export const pageRequestErrorMessage = ({
	type,
	error,
}: {
	type: PageRequestMessage['type'];
	error: unknown;
}): string => {
	if (error instanceof PageNotFoundError) {
		// A create names no page.
		if (type === 'page:create') {
			return PAGES_FALLBACK_MESSAGE;
		}
		return error.reason === 'unlisted' ? PAGE_GONE_MESSAGE : PAGE_FOLDER_MISSING_MESSAGE;
	}
	if (error instanceof InvalidArgsError) {
		return PAGE_REFUSED_MESSAGES[type];
	}
	if (error instanceof LockTimeoutError || error instanceof DiskError) {
		return toPanelErrorMessage(error);
	}
	return PAGES_FALLBACK_MESSAGE;
};

// 13l: a frame:* request that fails the parse, or a bad id or deletion name.
export const MALFORMED_FRAME_REQUEST_MESSAGE = 'Could not change the frame. Try again.';

const FRAMES_FALLBACK_MESSAGE = 'Could not change the frame. Check the Output panel: Vibeboard.';

// Panel copy for a failed frame:* request, an allowlist: ConflictError, ArtboardNotFoundError,
// ArtboardExistsError and PageNotFoundError carry Agent copy.
export const frameRequestErrorMessage = ({
	type,
	error,
}: {
	type: FrameRequestMessage['type'];
	error: unknown;
}): string => {
	if (error instanceof InvalidArgsError) {
		return type === 'frame:rename'
			? `A frame name needs 1 to ${MAX_PAGE_TITLE_CHARS} characters and no control characters.`
			: MALFORMED_FRAME_REQUEST_MESSAGE;
	}
	if (error instanceof InvalidArtboardIdError) {
		return MALFORMED_FRAME_REQUEST_MESSAGE;
	}
	if (error instanceof ConflictError) {
		return 'This frame changed since you last saw it. Nothing was deleted.';
	}
	if (error instanceof ArtboardNotFoundError) {
		return 'That frame no longer exists.';
	}
	if (error instanceof ArtboardExistsError) {
		return 'A frame with this id exists again. The deleted copy stays in .vibeboard/deleted/.';
	}
	if (error instanceof PageNotFoundError) {
		return PAGE_GONE_MESSAGE;
	}
	if (
		error instanceof DiskError ||
		error instanceof LockTimeoutError ||
		error instanceof CorruptCanvasError ||
		error instanceof UnsupportedCanvasVersionError
	) {
		return toPanelErrorMessage(error);
	}
	return FRAMES_FALLBACK_MESSAGE;
};
