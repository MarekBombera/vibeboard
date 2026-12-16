import { mkdir, writeFile } from 'node:fs/promises';

import {
	type CanvasFrame,
	type CanvasPlacement,
	type PlacementTarget,
	computePlacement,
	frameBoxHeight,
	overlapsOf,
	defaultLabel,
	placeCanvasFrame,
	resolveCanvasFrames,
	serializeCanvasLayout,
} from './canvasLayout';
import { scanArtboardTitles } from './canvasView';
import { conflictFields } from './conflict';
import { effectiveArtboardMeta } from './effectiveMeta';
import { type EmbeddedImageWarning, embeddedImageWarning } from './embeddedImages';
import {
	ArtboardExistsError,
	ArtboardNotFoundError,
	ConflictError,
	DiskError,
	FrameMovedError,
	InvalidArgsError,
	InvalidArtboardIdError,
	PageNotFoundError,
	isErrno,
	logStderr,
	throwDiskError,
} from './errors';
import { hashHtml, normalizeHash } from './hash';
import {
	DEFAULT_ARTBOARD_TITLE,
	DEFAULT_VIEWPORT,
	SCHEMA_VERSION,
	UNMEASURED_FRAME_HEIGHT,
	artboardHtmlPathSegments,
	artboardMetaPathSegments,
	artboardsDirSegments,
	canvasPathSegments,
	ensurePanelPathSegments,
	manifestPathSegments,
} from './layout';
import {
	type PageLocation,
	assertLayoutDirsOwned,
	layoutEntryKind,
	readCanvasLayoutFile,
	readFrameHeightsFile,
	readManifestFile,
	readManifestFileLenient,
	readStoredMeta,
	readUtf8IfExists,
	regularFileRequiredMessage,
	requireActiveManifest,
	requireArtboardHtml,
	requireExactHtmlFileName,
	readExactArtboardHtml,
	requireHtmlFile,
	workspaceJoin,
	workspaceLayoutFile,
	writeFrameHeightsFile,
	writeUtf8,
} from './layoutFs';
import {
	type ActiveSetBy,
	type ArtboardManifest,
	type ArtboardMeta,
	effectiveActiveSetBy,
	parseArtboardId,
	serializeManifest,
	serializeMeta,
} from './parse';
import { withWorkspaceLock } from './workspaceLock';
import type { FramePlacement } from '../webview/hostMessages';

export type CreateArtboardArgs = {
	page: PageLocation;
	artboardId: string;
	html: string;
	title?: string | undefined;
	writeEnsurePanelMarker: boolean;
};

export type CreateArtboardResult = {
	artboardId: string;
	generation: number;
	hash: string;
	title: string;
	active: true;
	panelEnsured: boolean;
};

export type UpdateArtboardArgs = {
	page: PageLocation;
	artboardId: string;
	html: string;
	baseGeneration?: number | undefined;
	baseHash?: string | undefined;
	title?: string | undefined;
};

export type UpdateArtboardResult = {
	artboardId: string;
	generation: number;
	hash: string;
	title: string;
	// Only with `title`: the frame's label after the call (13f2); absent when canvas.json failed.
	label?: string;
	// Images over EMBEDDED_IMAGE_WARN_BYTES this write added (15g1); MCP results only.
	embeddedImages?: EmbeddedImageWarning;
};

export type ReadArtboardArgs = {
	page: PageLocation;
	artboardId?: string | undefined;
};

export type ReadArtboardResult = {
	artboardId: string;
	title: string;
	generation: number;
	hash: string;
	html: string;
	updatedAt: string;
	active: boolean;
	// The page's effectiveActiveSetBy when this is the active artboard, else null (13f2).
	activeSetBy: ActiveSetBy | null;
};

export type PlaceFrameArgs = {
	page: PageLocation;
	id: string;
	x?: number | undefined;
	y?: number | undefined;
	width?: number | undefined;
	label?: string | undefined;
	group?: string | undefined;
	// MCP only: place at the end of this frame's row (not with x / y).
	after?: string | undefined;
	// Panel drag only: the frame's x/y/width when the gesture started; MCP never passes it.
	base?: FramePlacement;
};

export type PlaceFrameResult = {
	frames: CanvasFrame[];
	// Ids whose boxes intersect the placed frame's box, in list order (13f1).
	overlaps: string[];
};

export type PlaceNewFrameArgs = {
	page: PageLocation;
	id: string;
	after?: string | undefined;
	group?: string | undefined;
	width?: number | undefined;
	label: string;
};

export type PlacedFrame = Omit<CanvasFrame, 'id'>;

export type SetActiveArtboardArgs = {
	page: PageLocation;
	artboardId: string;
	setBy: ActiveSetBy;
};

// No page-folder mkdir anywhere else, so no page-scoped write recreates a missing page.
const makeArtboardsDir = async (page: PageLocation): Promise<void> => {
	try {
		await mkdir(workspaceJoin(page.workspaceRoot, artboardsDirSegments(page.pageId)));
	} catch (error: unknown) {
		if (isErrno(error, 'EEXIST')) {
			return;
		}
		if (isErrno(error, 'ENOENT')) {
			throw new PageNotFoundError(page.pageId, { cause: error });
		}
		throwDiskError(error);
	}
};

// Keeps workspaceFolder and lastExport, so handoff staleness survives an active-id change.
export const writeManifestActive = async ({
	page,
	artboardId,
	existing,
	setBy,
}: {
	page: PageLocation;
	artboardId: string;
	existing: ArtboardManifest | undefined;
	setBy: ActiveSetBy;
}): Promise<void> => {
	const manifest: ArtboardManifest = {
		version: SCHEMA_VERSION,
		activeArtboardId: artboardId,
		activeSetBy: setBy,
		workspaceFolder: existing?.workspaceFolder ?? page.workspaceRoot,
		updatedAt: new Date().toISOString(),
	};
	if (existing?.lastExport !== undefined) {
		manifest.lastExport = existing.lastExport;
	}
	await writeUtf8({
		...workspaceLayoutFile(page.workspaceRoot, manifestPathSegments(page.pageId)),
		contents: serializeManifest(manifest),
	});
};

// The host's watcher opens the panel when this marker is written.
export const writeEnsurePanelFile = async (workspaceRoot: string): Promise<void> => {
	await writeUtf8({ ...workspaceLayoutFile(workspaceRoot, ensurePanelPathSegments), contents: '' });
};

export const createArtboard = async ({
	page,
	artboardId,
	html,
	title,
	writeEnsurePanelMarker,
}: CreateArtboardArgs): Promise<CreateArtboardResult> => {
	const resolvedId = parseArtboardId(artboardId);

	await assertLayoutDirsOwned(page);
	const htmlLayout = workspaceLayoutFile(
		page.workspaceRoot,
		artboardHtmlPathSegments(page.pageId, resolvedId),
	);
	const metaLayout = workspaceLayoutFile(
		page.workspaceRoot,
		artboardMetaPathSegments(page.pageId, resolvedId),
	);
	const existingManifest = await readManifestFileLenient(page);

	// ponytail: only this mkdir maps a missing page folder to PAGE_NOT_FOUND; a writeUtf8 into a page
	// folder deleted by hand mid-call surfaces as the generic DISK_ERROR. 10c's delete revisits it.
	await makeArtboardsDir(page);

	const existingHtmlKind = await layoutEntryKind(htmlLayout.filePath);
	if (existingHtmlKind === 'file') {
		throw new ArtboardExistsError(resolvedId);
	}
	if (existingHtmlKind !== 'missing') {
		throw new DiskError(regularFileRequiredMessage(htmlLayout.relativePath));
	}
	try {
		await writeFile(htmlLayout.filePath, html, { encoding: 'utf8', flag: 'wx' });
	} catch (error: unknown) {
		if (isErrno(error, 'EEXIST')) {
			throw new ArtboardExistsError(resolvedId);
		}
		throwDiskError(error);
	}

	const resolvedTitle = title ?? DEFAULT_ARTBOARD_TITLE;
	const htmlHash = hashHtml(html);
	const meta: ArtboardMeta = {
		id: resolvedId,
		title: resolvedTitle,
		generation: 1,
		hash: htmlHash,
		viewport: DEFAULT_VIEWPORT,
		updatedAt: new Date().toISOString(),
	};
	// ponytail: no journal. A failed meta write after the wx HTML leaves default meta
	// (effectiveArtboardMeta); a failed manifest or marker write leaves it inactive and unopened.
	// Upgrade path: unlink the HTML when a later write fails.
	await writeUtf8({ ...metaLayout, contents: serializeMeta(meta) });
	await writeManifestActive({
		page,
		artboardId: resolvedId,
		existing: existingManifest,
		setBy: 'agent',
	});

	let panelEnsured = false;
	if (writeEnsurePanelMarker) {
		await writeEnsurePanelFile(page.workspaceRoot);
		panelEnsured = true;
	}

	return {
		artboardId: resolvedId,
		generation: meta.generation,
		hash: meta.hash,
		title: meta.title,
		active: true,
		panelEnsured,
	};
};

export const updateArtboard = async ({
	page,
	artboardId,
	html,
	baseGeneration,
	baseHash,
	title,
}: UpdateArtboardArgs): Promise<UpdateArtboardResult> => {
	const resolvedId = parseArtboardId(artboardId);
	// The MCP schema checks each base's format; panel bases are host-computed.
	if (baseGeneration === undefined && baseHash === undefined) {
		throw new InvalidArgsError(
			'update_artboard requires baseGeneration and/or baseHash. Fix args and retry.',
		);
	}

	await assertLayoutDirsOwned(page);
	const htmlLayout = workspaceLayoutFile(
		page.workspaceRoot,
		artboardHtmlPathSegments(page.pageId, resolvedId),
	);
	// Before the lock: a missing artboard must not create .vibeboard/ through the lock's mkdir,
	// and a case variant (`HERO` for hero.html on a case-insensitive disk) must never rename it.
	await requireHtmlFile(page, resolvedId);
	await requireExactHtmlFileName(page, resolvedId);

	// ponytail: a write that skips the lock (a hand edit, an editor save) can land
	// between the compare and the rename and be overwritten. Upgrade path: re-hash right before the
	// rename (narrows the window; writers outside the extension can never be locked out).
	return withWorkspaceLock({
		workspaceRoot: page.workspaceRoot,
		operation: async () => {
			const currentHtml = await readUtf8IfExists(htmlLayout);
			if (currentHtml === undefined) {
				throw new ArtboardNotFoundError(resolvedId);
			}
			const currentMeta = effectiveArtboardMeta({
				html: currentHtml,
				meta: await readStoredMeta(page, resolvedId),
				artboardId: resolvedId,
			});
			const compared = conflictFields({
				baseGeneration,
				baseHash,
				actualGeneration: currentMeta.generation,
				actualHash: currentMeta.hash,
			});
			if (compared !== undefined) {
				throw new ConflictError(resolvedId, compared);
			}

			const htmlHash = hashHtml(html);
			const nextMeta: ArtboardMeta = {
				id: resolvedId,
				title: title ?? currentMeta.title,
				generation:
					htmlHash === normalizeHash(currentMeta.hash)
						? currentMeta.generation
						: currentMeta.generation + 1,
				hash: htmlHash,
				// Meta keeps the stored viewport; no tool sets it since 14e.
				viewport: currentMeta.viewport,
				updatedAt: new Date().toISOString(),
			};
			await writeUtf8({ ...htmlLayout, contents: html });
			await writeUtf8({
				...workspaceLayoutFile(
					page.workspaceRoot,
					artboardMetaPathSegments(page.pageId, resolvedId),
				),
				contents: serializeMeta(nextMeta),
			});
			const result: UpdateArtboardResult = {
				artboardId: resolvedId,
				generation: nextMeta.generation,
				hash: nextMeta.hash,
				title: nextMeta.title,
			};
			// The panel's writes pick their fields and drop it; the scan is one linear pass.
			const embeddedImages = embeddedImageWarning({
				html,
				baseHtml: currentHtml,
				artboardId: resolvedId,
				pageId: page.pageId,
			});
			if (embeddedImages !== undefined) {
				result.embeddedImages = embeddedImages;
			}
			if (title !== undefined) {
				const label = await renameDefaultLabel({
					page,
					artboardId: resolvedId,
					oldTitle: currentMeta.title,
					title,
				});
				if (label !== undefined) {
					result.label = label;
				}
			}
			return result;
		},
	});
};

// update_artboard's title rename (13f2): the stored label follows the title only while it still
// equals the label the old title gave. Maps the parsed entries, so no other frame is touched or
// pinned. Runs under updateArtboard's lock. Returns the label after the call.
const renameDefaultLabel = async ({
	page,
	artboardId,
	oldTitle,
	title,
}: {
	page: PageLocation;
	artboardId: string;
	oldTitle: string;
	title: string;
}): Promise<string | undefined> => {
	const nextLabel = defaultLabel(title, artboardId);
	try {
		const layout = await readCanvasLayoutFile(page);
		const stored = layout.frames.find(({ id }) => id === artboardId);
		if (stored === undefined) {
			return nextLabel;
		}
		if (stored.label !== defaultLabel(oldTitle, artboardId) || stored.label === nextLabel) {
			return stored.label;
		}
		await writeUtf8({
			...workspaceLayoutFile(page.workspaceRoot, canvasPathSegments(page.pageId)),
			contents: serializeCanvasLayout({
				...layout,
				frames: layout.frames.map((frame) =>
					frame.id === artboardId ? { ...frame, label: nextLabel } : frame,
				),
			}),
		});
		return nextLabel;
	} catch (error: unknown) {
		// ponytail: the HTML and meta are written, so a bad canvas.json never fails the update; the
		// label stays stale until a place_frame({ label }). Upgrade path: report it as a warning.
		logStderr(`${canvasPathSegments(page.pageId).join('/')} label rename`, error);
		return undefined;
	}
};

export const readArtboardWithStoredMeta = async ({
	page,
	artboardId,
}: ReadArtboardArgs): Promise<{
	read: ReadArtboardResult;
	storedMeta: ArtboardMeta | undefined;
}> => {
	await assertLayoutDirsOwned(page);
	const manifest =
		artboardId === undefined ? await readManifestFile(page) : await readManifestFileLenient(page);
	const resolvedId =
		artboardId === undefined
			? requireActiveManifest(manifest).activeArtboardId
			: parseArtboardId(artboardId);

	const html = await requireArtboardHtml(page, resolvedId);
	const storedMeta = await readStoredMeta(page, resolvedId);
	const meta = effectiveArtboardMeta({ html, meta: storedMeta, artboardId: resolvedId });
	const active = manifest?.activeArtboardId === resolvedId;
	return {
		read: {
			artboardId: resolvedId,
			title: meta.title,
			generation: meta.generation,
			hash: meta.hash,
			html,
			updatedAt: meta.updatedAt,
			active,
			activeSetBy: active ? effectiveActiveSetBy(manifest) : null,
		},
		storedMeta,
	};
};

// read_artboard only: an explicit id gets the exact-case name check first (the active id is exact
// already), so a case variant never returns a path to a file name that does not exist (14b F-486).
// ponytail: that check reads the HTML once more. Upgrade path: return it from the checked read.
export const readArtboard = async (args: ReadArtboardArgs): Promise<ReadArtboardResult> => {
	if (args.artboardId !== undefined) {
		await readExactArtboardHtml(args.page, args.artboardId);
	}
	return (await readArtboardWithStoredMeta(args)).read;
};

// Backs place_frame and the panel drag commit; writes this frame's canvas.json entry and pins
// every frame never placed where it stands. With after, the position comes from computePlacement.
export const placeFrame = async ({
	page,
	id,
	x,
	y,
	width,
	label,
	group,
	after,
	base,
}: PlaceFrameArgs): Promise<PlaceFrameResult> => {
	const resolvedId = parseArtboardId(id);
	if (after !== undefined && (x !== undefined || y !== undefined)) {
		throw new InvalidArgsError('place_frame takes after or x / y, not both. Fix args and retry.');
	}
	checkAfterArg({ after, id: resolvedId });

	await assertLayoutDirsOwned(page);
	await requireHtmlFile(page, resolvedId);
	await requireExactHtmlFileName(page, resolvedId);

	// The listing, the canvas.json read-modify-write and overlaps share one lock hold, so a frame
	// added or deleted meanwhile is never pinned as an orphan or left out.
	return withWorkspaceLock({
		workspaceRoot: page.workspaceRoot,
		operation: async () => {
			const listed = await scanArtboardTitles(page);
			// 13l: a delete may have moved the HTML since the checks above; never pin a gone id.
			if (!listed.some(({ artboardId }) => artboardId === resolvedId)) {
				throw new ArtboardNotFoundError(resolvedId);
			}
			requireAfterListed({ after, listed });
			const stored = await readCanvasLayoutFile(page);
			const resolved = resolveCanvasFrames({ stored: stored.frames, artboards: listed });
			const current = resolved.find((frame) => frame.id === resolvedId);
			const anchor = resolved.find((frame) => frame.id === after);
			if (current === undefined) {
				throw new ArtboardNotFoundError(resolvedId);
			}
			if (
				base !== undefined &&
				(base.x !== current.x || base.y !== current.y || base.width !== current.width)
			) {
				throw new FrameMovedError(resolvedId);
			}
			const heights = await readFrameHeightsFile(page);
			let placement: CanvasPlacement = { x, y, width, label, group };
			if (anchor !== undefined) {
				// Never regroups by itself: the given group, else its own (never the anchor's).
				const computed = computePlacement({
					frames: resolved.filter((frame) => frame.id !== resolvedId),
					heights,
					target: {
						kind: 'after',
						anchor,
						height: frameBoxHeight(current, heights),
						width: width ?? current.width,
						group: group ?? current.group ?? '',
					},
				});
				placement = { ...computed, label, group: computed.group ?? '' };
			}
			const placed = placeCanvasFrame({ layout: stored, resolved, current, placement });
			await writeUtf8({
				...workspaceLayoutFile(page.workspaceRoot, canvasPathSegments(page.pageId)),
				contents: serializeCanvasLayout(placed),
			});
			const frames = resolveCanvasFrames({ stored: placed.frames, artboards: listed });
			const placedFrame = frames.find((frame) => frame.id === resolvedId) ?? current;
			return { frames, overlaps: overlapsOf({ frames, heights, frame: placedFrame }) };
		},
	});
};

const AFTER_NOT_FOUND_MESSAGE = 'after names no artboard on this page. Fix args and retry.';

// The checks on `after` that need no listing: its charset, and never the frame itself.
export const checkAfterArg = ({ after, id }: { after: string | undefined; id: string }): void => {
	if (after === undefined) {
		return;
	}
	try {
		parseArtboardId(after);
	} catch (error: unknown) {
		if (error instanceof InvalidArtboardIdError) {
			throw new InvalidArgsError(AFTER_NOT_FOUND_MESSAGE, { cause: error });
		}
		throw error;
	}
	if (after === id) {
		throw new InvalidArgsError(AFTER_NOT_FOUND_MESSAGE);
	}
};

export const requireAfterListed = ({
	after,
	listed,
}: {
	after: string | undefined;
	listed: readonly { artboardId: string }[];
}): void => {
	if (after !== undefined && !listed.some(({ artboardId }) => artboardId === after)) {
		throw new InvalidArgsError(AFTER_NOT_FOUND_MESSAGE);
	}
};

// set_artboard's placement (13f1), after the lock-free createArtboard: one locked canvas.json
// read-modify-write that places the new frame and pins every other unplaced frame where it stood.
export const placeNewFrame = async ({
	page,
	id,
	after,
	group,
	width,
	label,
}: PlaceNewFrameArgs): Promise<PlacedFrame> =>
	withWorkspaceLock({
		workspaceRoot: page.workspaceRoot,
		operation: async () => {
			const listed = await scanArtboardTitles(page);
			// A delete racing this call.
			if (!listed.some(({ artboardId }) => artboardId === id)) {
				throw new ArtboardNotFoundError(id);
			}
			const stored = await readCanvasLayoutFile(page);
			// The new id is left out, so every other unplaced frame keeps the slot it had before the
			// create; a stored entry or height hint under a reused id is ignored (a new frame).
			const resolved = resolveCanvasFrames({
				stored: stored.frames,
				artboards: listed.filter(({ artboardId }) => artboardId !== id),
			});
			const heights = await readFrameHeightsFile(page);
			const anchor = after === undefined ? undefined : resolved.find((frame) => frame.id === after);
			const groupRow =
				group === undefined || group === ''
					? []
					: resolved.filter((frame) => frame.group === group);
			let target: PlacementTarget;
			if (anchor !== undefined) {
				target = { kind: 'after', anchor, height: frameBoxHeight(anchor, heights), width, group };
			} else if (group !== undefined && groupRow.length > 0) {
				target = {
					kind: 'group',
					group,
					height: Math.max(...groupRow.map((frame) => frameBoxHeight(frame, heights))),
					width,
				};
			} else {
				target = { kind: 'newRow', height: UNMEASURED_FRAME_HEIGHT, width, group };
			}
			const placement = computePlacement({ frames: resolved, heights, target });
			const current: CanvasFrame = { id, label, ...placement };
			const placed = placeCanvasFrame({ layout: stored, resolved, current, placement: {} });
			// A reused id is a new frame: drop its stale hint so list_artboards and later placements
			// never use the deleted frame's height. One write only when there is one to drop.
			// A hint: a failed rewrite is logged and never blocks the placement.
			if (heights.delete(id)) {
				await writeFrameHeightsFile(page, heights).catch((error: unknown) =>
					logStderr('frame-heights.json rewrite', error),
				);
			}
			await writeUtf8({
				...workspaceLayoutFile(page.workspaceRoot, canvasPathSegments(page.pageId)),
				contents: serializeCanvasLayout(placed),
			});
			return { label, ...placement };
		},
	});

// Takes the lock: never call it inside withWorkspaceLock. The checks before the lock refuse fast
// and keep a missing id from creating .vibeboard/ through the lock's mkdir.
export const setActiveArtboard = async ({
	page,
	artboardId,
	setBy,
}: SetActiveArtboardArgs): Promise<{ activeArtboardId: string; changed: boolean }> => {
	const resolvedId = parseArtboardId(artboardId);
	await assertLayoutDirsOwned(page);
	await requireHtmlFile(page, resolvedId);
	await requireExactHtmlFileName(page, resolvedId);
	return withWorkspaceLock({
		workspaceRoot: page.workspaceRoot,
		operation: async () => {
			// A delete may have landed since the checks above.
			await requireHtmlFile(page, resolvedId);
			const existing = await readManifestFileLenient(page);
			if (existing?.activeArtboardId === resolvedId && effectiveActiveSetBy(existing) === setBy) {
				return { activeArtboardId: resolvedId, changed: false };
			}
			await writeManifestActive({ page, artboardId: resolvedId, existing, setBy });
			return { activeArtboardId: resolvedId, changed: true };
		},
	});
};
