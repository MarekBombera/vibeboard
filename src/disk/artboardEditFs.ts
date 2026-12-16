import { type ArtboardEdit, editArtboardHtml } from './artboardEdit';
import { updateArtboard } from './artboardFs';
import { cachedArtboardDocument } from './commentViews';
import { effectiveArtboardMeta } from './effectiveMeta';
import { writeAsset } from './assets';
import {
	type EmbeddedImageWarning,
	SKIP_REASONS,
	type SkipReason,
	planImageExtraction,
	spliceImageReferences,
} from './embeddedImages';
import {
	ConflictError,
	EditRefusedError,
	FindAmbiguousError,
	FindNotFoundError,
	InvalidArgsError,
} from './errors';
import { hashHtml, normalizeHash } from './hash';
import { MAX_FRAME_ASSETS, MAX_POSTED_ARTBOARD_HTML_CHARS, isArtboardHash } from './layout';
import { type PageLocation, readExactArtboardHtml, readStoredMeta } from './layoutFs';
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
	// An in-place text edit's removed numbered elements (0 included); absent for other edits.
	removed?: number;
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
	// Images over EMBEDDED_IMAGE_WARN_BYTES the edits added (15g1).
	embeddedImages?: EmbeddedImageWarning;
};

type RewriteArtboardArgs = {
	page: PageLocation;
	artboardId: unknown;
	baseHash: unknown;
	// Gets the read HTML and the resolved id; may throw a VibeboardError (nothing is written then).
	rewrite: (read: { html: string; artboardId: string }) => string;
	// edit_artboard only (14b D2): a missing baseHash takes the hash of the bytes read here, so the
	// under-lock re-check still catches a write that lands between this read and the lock.
	baseHashOptional?: boolean;
};

type RewriteArtboardResult = EditArtboardResult & {
	changed: boolean;
	embeddedImages?: EmbeddedImageWarning;
};

// The one compare-and-write of the panel's Edit mode and edit_artboard: the hash check, then the
// rewrite of those exact bytes before the lock; updateArtboard re-checks the same hash under the
// lock, so equal hash = the rewritten bytes. Never call this while holding withWorkspaceLock:
// updateArtboard takes it and the lock is not re-entrant.
const rewriteArtboard = async ({
	page,
	artboardId,
	baseHash,
	rewrite,
	baseHashOptional = false,
}: RewriteArtboardArgs): Promise<RewriteArtboardResult> => {
	const resolvedId = parseArtboardId(artboardId);
	const hashOmitted = baseHashOptional && baseHash === undefined;
	if (!hashOmitted && (typeof baseHash !== 'string' || !isArtboardHash(baseHash))) {
		throw new InvalidArgsError('baseHash must be sha256: plus 64 hex characters.');
	}
	// The exact-case check matters here: the same-bytes path below never reaches updateArtboard's.
	const { html } = await readExactArtboardHtml(page, resolvedId);
	const actualHash = hashHtml(html);
	const expectedHash = typeof baseHash === 'string' ? normalizeHash(baseHash) : actualHash;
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
		...(written.embeddedImages === undefined ? {} : { embeddedImages: written.embeddedImages }),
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
	let removed: number | undefined;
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
			({ movedTo, removed } = edited);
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
		...(removed === undefined ? {} : { removed }),
	};
};

// patchEdits.ts stays node-free (the chrome imports it), so the typed disk errors are mapped here.
/** Applies find/replace edits to one artboard's HTML, or throws FIND_NOT_FOUND / FIND_AMBIGUOUS. */
const applyArtboardEdits = ({
	artboardId,
	html,
	edits,
}: {
	artboardId: string;
	html: string;
	edits: readonly FindReplaceEdit[];
}): string => {
	const patched = applyFindReplaceEdits(html, edits);
	if (patched.ok) {
		return patched.html;
	}
	if (patched.refusal === 'not-found') {
		throw new FindNotFoundError({ artboardId, index: patched.index });
	}
	throw new FindAmbiguousError({ artboardId, index: patched.index, offsets: patched.offsets });
};

/**
 * set_artboard's `from`: the source artboard's HTML with `edits` applied (`html`) and as read
 * (`sourceHtml`, the base for the embedded-image warning). Lock-free, like readArtboard
 * (updateArtboard writes through temp-plus-rename, so a read is never torn); writes nothing.
 */
export const readCopySource = async ({
	page,
	artboardId,
	edits,
}: {
	page: PageLocation;
	artboardId: unknown;
	edits?: readonly FindReplaceEdit[] | undefined;
}): Promise<{ html: string; sourceHtml: string }> => {
	const source = await readExactArtboardHtml(page, artboardId);
	return {
		html:
			edits === undefined
				? source.html
				: applyArtboardEdits({ artboardId: source.artboardId, html: source.html, edits }),
		sourceHtml: source.html,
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
		rewrite: ({ html, artboardId: resolvedId }) =>
			applyArtboardEdits({ artboardId: resolvedId, html, edits }),
		baseHashOptional: true,
	});
	return {
		artboardId: result.artboardId,
		generation: result.generation,
		hash: result.hash,
		changed: result.changed,
		...(result.embeddedImages === undefined ? {} : { embeddedImages: result.embeddedImages }),
	};
};

export type ExtractImagesResult = {
	artboardId: string;
	changed: boolean;
	generation: number;
	hash: string;
	// Written or reused assets: 'assets/<name>', decoded bytes, references rewritten.
	extracted: { path: string; bytes: number; references: number }[];
	// Reasons with a count, in SKIP_REASONS order.
	skipped: { reason: SkipReason; count: number }[];
};

/**
 * extract_images: moves a frame's embedded base64 images into .vibeboard/assets/ and points the
 * references at them. Assets are written outside the lock (content-named, never over other
 * bytes); the HTML then goes through rewriteArtboard against the hash read, so a write in between
 * is a conflict and the HTML stays untouched.
 */
export const extractImages = async ({
	page,
	artboardId,
}: {
	page: PageLocation;
	artboardId: unknown;
}): Promise<ExtractImagesResult> => {
	const read = await readExactArtboardHtml(page, artboardId);
	const baseHash = hashHtml(read.html);
	const plan = planImageExtraction(read.html);
	const skipped = new Map(plan.skipped);
	const skip = (reason: SkipReason, count: number): void => {
		skipped.set(reason, (skipped.get(reason) ?? 0) + count);
	};
	const assetNames = new Set(plan.existingAssetNames);
	const kept: { range: { start: number; end: number }; name: string }[] = [];
	const extracted: ExtractImagesResult['extracted'] = [];
	for (const image of plan.images) {
		if (!assetNames.has(image.name) && assetNames.size >= MAX_FRAME_ASSETS) {
			skip('asset-cap', image.ranges.length);
			continue;
		}
		const outcome = await writeAsset({
			workspaceRoot: page.workspaceRoot,
			name: image.name,
			bytes: image.bytes,
		});
		if (outcome === 'conflict') {
			skip('name-conflict', image.ranges.length);
			continue;
		}
		assetNames.add(image.name);
		kept.push(...image.ranges.map((range) => ({ range, name: image.name })));
		extracted.push({
			path: `assets/${image.name}`,
			bytes: image.bytes.length,
			references: image.ranges.length,
		});
	}
	kept.sort((left, right) => left.range.start - right.range.start);
	const result = await rewriteArtboard({
		page,
		artboardId: read.artboardId,
		baseHash,
		rewrite: ({ html }) => spliceImageReferences({ html, ranges: kept }),
	});
	return {
		artboardId: result.artboardId,
		changed: result.changed,
		generation: result.generation,
		hash: result.hash,
		extracted,
		skipped: SKIP_REASONS.flatMap((reason) => {
			const count = skipped.get(reason) ?? 0;
			return count > 0 ? [{ reason, count }] : [];
		}),
	};
};
