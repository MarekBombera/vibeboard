import { type ArtboardEdit, editArtboardHtml } from './artboardEdit';
import { updateArtboard } from './artboardFs';
import { cachedArtboardDocument } from './commentViews';
import { effectiveArtboardMeta } from './effectiveMeta';
import {
	ConflictError,
	EditRefusedError,
	FindAmbiguousError,
	FindNotFoundError,
	InvalidArgsError,
} from './errors';
import { hashHtml, normalizeHash } from './hash';
import { MAX_POSTED_ARTBOARD_HTML_CHARS, isArtboardHash } from './layout';
import {
	type PageLocation,
	assertLayoutDirsOwned,
	readStoredMeta,
	requireArtboardHtml,
	requireExactHtmlFileName,
} from './layoutFs';
import { parseArtboardId } from './parse';
import { type FindReplaceEdit, applyFindReplaceEdits } from './patchEdits';

// Not re-exported from artboardFs.ts: this module imports updateArtboard from there.

export type EditArtboardArgs = {
	page: PageLocation;
	artboardId: unknown;
	// The hash of the disk HTML the panel's frame was built from (canvas:updated `hash`).
	baseHash: unknown;
	edit: ArtboardEdit;
};

export type EditArtboardResult = {
	artboardId: string;
	generation: number;
	hash: string;
	// The disk HTML after the edit (never tagged).
	html: string;
	// The disk HTML the edit was checked against (the string already read, never a re-read) and its
	// normalized hash, for the undo history. Equal to `html` when the edit changed no byte.
	baseHtml: string;
	baseHash: string;
	// A move's element number in the new document (same bytes included); absent for other edits.
	movedTo?: number;
};

export type PatchArtboardArgs = {
	page: PageLocation;
	artboardId: unknown;
	baseHash: unknown;
	edits: readonly FindReplaceEdit[];
};

export type PatchArtboardResult = {
	artboardId: string;
	generation: number;
	hash: string;
	// false when the edits produced the same bytes: nothing was written.
	changed: boolean;
};

type RewriteArtboardArgs = {
	page: PageLocation;
	artboardId: unknown;
	baseHash: unknown;
	// Gets the read HTML and the resolved id; may throw a VibeboardError (nothing is written then).
	rewrite: (read: { html: string; artboardId: string }) => string;
};

type RewriteArtboardResult = EditArtboardResult & { changed: boolean };

// The one compare-and-write of the panel's Edit mode and edit_artboard: the hash check, then the
// rewrite of those exact bytes before the lock; updateArtboard re-checks the same hash under the
// lock, so equal hash = the rewritten bytes. Never call this while holding withWorkspaceLock:
// updateArtboard takes it and the lock is not re-entrant.
const rewriteArtboard = async ({
	page,
	artboardId,
	baseHash,
	rewrite,
}: RewriteArtboardArgs): Promise<RewriteArtboardResult> => {
	const resolvedId = parseArtboardId(artboardId);
	if (typeof baseHash !== 'string' || !isArtboardHash(baseHash)) {
		throw new InvalidArgsError('baseHash must be sha256: plus 64 hex characters.');
	}
	await assertLayoutDirsOwned(page);
	// Read first: a missing file (or artboards dir) is ArtboardNotFoundError, never a readdir
	// DiskError. Then the same refusal as updateArtboard: on a case-insensitive disk `HERO` reads
	// hero.html, and the same-bytes path below never reaches updateArtboard's own check.
	const html = await requireArtboardHtml(page, resolvedId);
	await requireExactHtmlFileName(page, resolvedId);
	const actualHash = hashHtml(html);
	const expectedHash = normalizeHash(baseHash);
	if (actualHash !== expectedHash) {
		throw new ConflictError(resolvedId, { expectedHash, actualHash });
	}
	const nextHtml = rewrite({ html, artboardId: resolvedId });
	if (nextHtml === html) {
		// Same bytes: no write, so no watcher echo and no meta bump.
		const meta = effectiveArtboardMeta({
			html,
			meta: await readStoredMeta(page, resolvedId),
			artboardId: resolvedId,
		});
		return {
			artboardId: resolvedId,
			generation: meta.generation,
			hash: actualHash,
			html,
			baseHtml: html,
			baseHash: expectedHash,
			changed: false,
		};
	}
	const written = await updateArtboard({
		page,
		artboardId: resolvedId,
		html: nextHtml,
		baseHash: expectedHash,
	});
	return {
		artboardId: written.artboardId,
		generation: written.generation,
		hash: written.hash,
		html: nextHtml,
		baseHtml: html,
		baseHash: expectedHash,
		changed: true,
	};
};

/** The panel's Edit mode change through the shared compare-and-write. */
export const editArtboard = async ({
	page,
	artboardId,
	baseHash,
	edit,
}: EditArtboardArgs): Promise<EditArtboardResult> => {
	let movedTo: number | undefined;
	const result = await rewriteArtboard({
		page,
		artboardId,
		baseHash,
		rewrite: ({ html, artboardId: resolvedId }) => {
			// Such a frame is a tile in the panel and has no source numbers.
			if (html.length > MAX_POSTED_ARTBOARD_HTML_CHARS) {
				throw new EditRefusedError('too-large');
			}
			const edited = editArtboardHtml({
				html,
				document: cachedArtboardDocument({
					workspaceRoot: page.workspaceRoot,
					pageId: page.pageId,
					frameId: resolvedId,
					html,
				}),
				edit,
			});
			if (!edited.ok) {
				throw new EditRefusedError(edited.refusal);
			}
			if (edited.html.length > MAX_POSTED_ARTBOARD_HTML_CHARS) {
				throw new EditRefusedError('too-large');
			}
			({ movedTo } = edited);
			return edited.html;
		},
	});
	return {
		artboardId: result.artboardId,
		generation: result.generation,
		hash: result.hash,
		html: result.html,
		baseHtml: result.baseHtml,
		baseHash: result.baseHash,
		...(movedTo === undefined ? {} : { movedTo }),
	};
};

/** edit_artboard: exact find-and-replace edits, all or nothing, one write at most. */
export const patchArtboard = async ({
	page,
	artboardId,
	baseHash,
	edits,
}: PatchArtboardArgs): Promise<PatchArtboardResult> => {
	const result = await rewriteArtboard({
		page,
		artboardId,
		baseHash,
		rewrite: ({ html, artboardId: resolvedId }) => {
			const patched = applyFindReplaceEdits(html, edits);
			if (patched.ok) {
				return patched.html;
			}
			if (patched.refusal === 'not-found') {
				throw new FindNotFoundError({ artboardId: resolvedId, index: patched.index });
			}
			throw new FindAmbiguousError({
				artboardId: resolvedId,
				index: patched.index,
				offsets: patched.offsets,
			});
		},
	});
	return {
		artboardId: result.artboardId,
		generation: result.generation,
		hash: result.hash,
		changed: result.changed,
	};
};
