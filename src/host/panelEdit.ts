import { panelFrameHtml } from './canvasSnapshot';
import { toArtboardEdit } from './chromeMessages';
import {
	type HistoryKey,
	forgetAxis,
	forgetHistory,
	historyEpoch,
	historyFlags,
	historyStepTarget,
	recordEdit,
	recordStep,
} from './editHistory';
import { checkedPanelMessage, panelRequest } from './panelRequest';
import { refreshPanel } from './refreshPanel';
import {
	MALFORMED_EDIT_MESSAGE,
	MALFORMED_HISTORY_MESSAGE,
	NOTHING_TO_REDO_MESSAGE,
	NOTHING_TO_UNDO_MESSAGE,
	editRequestErrorMessage,
} from './panelRequestCopy';
import { editArtboard } from '../disk/artboardEditFs';
import { placeFrame, updateArtboard } from '../disk/artboardFs';
import { lostTargetCount } from '../disk/commentTarget';
import { cachedArtboardDocument } from '../disk/commentViews';
import { type CommentsFile, readCommentsFile } from '../disk/commentsFile';
import {
	ArtboardNotFoundError,
	ConflictError,
	FrameMovedError,
	InvalidArgsError,
} from '../disk/errors';
import type { PageLocation } from '../disk/layoutFs';
import { resolveRequestedPage } from '../disk/openPage';
import { parseArtboardId } from '../disk/parse';
import { numberedElements } from '../disk/sourceTags';
import type { PanelPorts } from '../panel/openArtboardPanel';

// Panel edit and undo/redo handlers; all I/O through ports. Neither export ever rejects.
// ponytail: no host guard against two requests in flight (the chrome sends one at a time). A
// webview reload while a step awaits the lock lets the new chrome send a second step on the same
// target; it conflicts and forgets a valid history ("changed on disk" copy), no data loss. Upgrade
// path: a per-frame in-flight latch here.

const EDIT_SCOPE = 'panelEdit.answer';
const HISTORY_SCOPE = 'panelEdit.history';
const COMMENTS_SCOPE = 'panelEdit.comments';

// The answer to a written (or same-bytes) change: the tagged copy the echo will post, and the
// history flags after it. editArtboard refuses a result over the preview cap and an undo or redo
// writes a file that was under it, so panelFrameHtml returns no too-large errorMessage here.
const postEdited = ({
	requestId,
	page,
	written,
	ports,
	lostComments,
	movedTo,
	removed,
}: {
	requestId: string;
	page: PageLocation;
	written: { artboardId: string; hash: string; generation: number; html: string };
	ports: PanelPorts;
	lostComments?: number | undefined;
	movedTo?: number | undefined;
	removed?: number | undefined;
}): void => {
	const posted = panelFrameHtml({
		workspaceRoot: page.workspaceRoot,
		pageId: page.pageId,
		frameId: written.artboardId,
		html: written.html,
		onTagError: (frameId, error) => {
			ports.log(`panelEdit.sourceTags:${frameId}`, error);
		},
	});
	ports.postAnswer({
		type: 'artboard:edited',
		requestId,
		frameId: written.artboardId,
		hash: written.hash,
		generation: written.generation,
		html: posted.html,
		...historyFlags({ pageId: page.pageId, frameId: written.artboardId }),
		...(lostComments === undefined ? {} : { lostComments }),
		...(movedTo === undefined ? {} : { movedTo }),
		...(removed === undefined ? {} : { removed }),
	});
};

// The pre-delete parse is the edit core's cached one (a cache hit, no new parse).
const deletedCommentCount = ({
	page,
	edited,
	sourceNumber,
	commentsFile,
}: {
	page: PageLocation;
	edited: { artboardId: string; baseHtml: string };
	sourceNumber: number;
	commentsFile: CommentsFile;
}): number | undefined => {
	const document = cachedArtboardDocument({
		workspaceRoot: page.workspaceRoot,
		pageId: page.pageId,
		frameId: edited.artboardId,
		html: edited.baseHtml,
	});
	const [element] = numberedElements(document)[sourceNumber] ?? [];
	// ponytail: synchronous selector matching on the extension host, up to CHECK_BUDGET_MS (200 ms)
	// per delete with many open comments; then the count is omitted. Upgrade path: count in a worker.
	return element === undefined
		? undefined
		: lostTargetCount({
				comments: commentsFile.comments,
				frameId: edited.artboardId,
				document,
				element,
			});
};

// Answered exactly once unless it has no usable requestId.
export const answerEditRequest = async ({
	value,
	ports,
}: {
	value: unknown;
	ports: PanelPorts;
}): Promise<void> => {
	const request = panelRequest({ value, type: 'artboard:edit', scope: EDIT_SCOPE, ports });
	if (request === undefined) {
		return;
	}
	const { requestId, refuse } = request;
	try {
		const checked = checkedPanelMessage({
			value,
			type: 'artboard:edit',
			malformedMessage: MALFORMED_EDIT_MESSAGE,
			refuse,
			ports,
		});
		if (checked === undefined) {
			return;
		}
		const { workspaceRoot, message } = checked;
		const epoch = historyEpoch();
		const page = await resolveRequestedPage({ workspaceRoot, pageId: message.pageId });
		const edit = toArtboardEdit(message);
		const isDelete = 'field' in edit && edit.field === 'delete';
		// Before the write: the count needs no awaited I/O between the write and the post. Any read
		// failure only drops the count; the delete still runs.
		let commentsFile: CommentsFile | undefined;
		if (isDelete) {
			commentsFile = await readCommentsFile(page).catch((error: unknown) => {
				ports.log(COMMENTS_SCOPE, error);
				return undefined;
			});
		}
		const edited = await editArtboard({
			page,
			artboardId: message.frameId,
			baseHash: message.hash,
			edit,
		});
		// ponytail: no await from here to the post, so the answer beats the watcher echo's 200 ms
		// debounce. None of these ceilings loses data: a write plus lock release over 200 ms lets
		// the echo arrive first (the chrome reloads; the answer is a no-op); a refresh that read
		// disk before the write can post the old hash after it (the chrome skips it via
		// replacedHashes); an echo before recordEdit forgets older undo steps, so this edit starts
		// a fresh history. Upgrade path: keepUnchangedHistories skips a frame mid-edit.
		if (edited.html !== edited.baseHtml) {
			recordEdit({
				pageId: message.pageId,
				frameId: edited.artboardId,
				base: { html: edited.baseHtml, hash: edited.baseHash },
				next: { html: edited.html, hash: edited.hash },
				epoch,
			});
		}
		postEdited({
			requestId,
			page,
			written: edited,
			ports,
			lostComments:
				isDelete && commentsFile !== undefined && edited.html !== edited.baseHtml
					? deletedCommentCount({ page, edited, sourceNumber: edit.sourceNumber, commentsFile })
					: undefined,
			// Only a move's result carries it, written or same bytes.
			movedTo: edited.movedTo,
			// Only an in-place text edit's result carries it.
			removed: edited.removed,
		});
	} catch (error: unknown) {
		refuse(editRequestErrorMessage(error, 'edit'), error);
	}
};

// Answered exactly once like an edit. Writes only values the history holds, never HTML or a
// placement from the chrome: an html change through updateArtboard over its current hash, a place
// change through placeFrame over its current placement (both take the lock: never wrap them). A
// conflict forgets that axis, a missing frame its whole history; busy or a disk error keeps it.
// ponytail: after a conflict (or a FrameMovedError) whose disk state the last snapshot already
// carried, no new post arrives, so Undo stays enabled and answers "Nothing to undo" until the next
// post. Upgrade path: post a refresh after forgetting.
export const answerHistoryRequest = async ({
	value,
	ports,
}: {
	value: unknown;
	ports: PanelPorts;
}): Promise<void> => {
	const request = panelRequest({ value, type: 'artboard:history', scope: HISTORY_SCOPE, ports });
	if (request === undefined) {
		return;
	}
	const { requestId, refuse } = request;
	let key: HistoryKey | undefined;
	let kind: 'html' | 'place' | undefined;
	try {
		const checked = checkedPanelMessage({
			value,
			type: 'artboard:history',
			malformedMessage: MALFORMED_HISTORY_MESSAGE,
			refuse,
			ports,
		});
		if (checked === undefined) {
			return;
		}
		const { workspaceRoot, message } = checked;
		// Its InvalidArtboardIdError maps to the same malformed copy, by design.
		const frameId = parseArtboardId(message.frameId);
		key = { pageId: message.pageId, frameId };
		// Before the resolve, so "Nothing to undo" does no I/O.
		const change = historyStepTarget({ ...key, step: message.step });
		if (change === undefined) {
			refuse(
				message.step === 'undo' ? NOTHING_TO_UNDO_MESSAGE : NOTHING_TO_REDO_MESSAGE,
				new InvalidArgsError(`artboard:history ${message.step} with no step held.`),
			);
			return;
		}
		kind = change.kind;
		const epoch = historyEpoch();
		const page = await resolveRequestedPage({ workspaceRoot, pageId: message.pageId });
		const undo = message.step === 'undo';
		if (change.kind === 'place') {
			await placeFrame({
				page,
				id: frameId,
				...(undo ? change.before : change.after),
				base: undo ? change.after : change.before,
			});
			recordStep({ ...key, step: message.step, change, epoch });
			ports.postAnswer({
				type: 'artboard:placed',
				requestId,
				frameId,
				...historyFlags(key),
			});
			// The stage shows the placement now, not after the watcher's debounce.
			void refreshPanel({ ports });
			return;
		}
		const target = undo ? change.before : change.after;
		const written = await updateArtboard({
			page,
			artboardId: frameId,
			html: target.html,
			baseHash: (undo ? change.after : change.before).hash,
		});
		// No await from here to the post (answerEditRequest's ceilings apply).
		recordStep({ ...key, step: message.step, change, epoch });
		postEdited({
			requestId,
			page,
			written: { ...written, html: target.html },
			ports,
		});
	} catch (error: unknown) {
		if (key !== undefined && error instanceof ArtboardNotFoundError) {
			forgetHistory(key);
		} else if (
			key !== undefined &&
			((kind === 'html' && error instanceof ConflictError) ||
				(kind === 'place' && error instanceof FrameMovedError))
		) {
			forgetAxis(key, kind);
		}
		refuse(editRequestErrorMessage(error, 'history'), error);
	}
};
