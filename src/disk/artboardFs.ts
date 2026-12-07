import { mkdir, writeFile } from 'node:fs/promises';

import {
	type CanvasFrame,
	placeCanvasFrame,
	resolveCanvasFrames,
	serializeCanvasLayout,
} from './canvasLayout';
import { listArtboards } from './canvasView';
import { conflictFields } from './conflict';
import { effectiveArtboardMeta } from './effectiveMeta';
import {
	ArtboardExistsError,
	ArtboardNotFoundError,
	ConflictError,
	DiskError,
	FrameMovedError,
	InvalidArgsError,
	PageNotFoundError,
	isErrno,
	throwDiskError,
} from './errors';
import { hashHtml, normalizeHash } from './hash';
import {
	DEFAULT_ARTBOARD_TITLE,
	DEFAULT_VIEWPORT,
	SCHEMA_VERSION,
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
	readManifestFile,
	readManifestFileLenient,
	readStoredMeta,
	readUtf8IfExists,
	regularFileRequiredMessage,
	requireActiveManifest,
	requireArtboardHtml,
	requireExactHtmlFileName,
	requireHtmlFile,
	workspaceJoin,
	workspaceLayoutFile,
	writeUtf8,
} from './layoutFs';
import {
	type ArtboardManifest,
	type ArtboardMeta,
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
	viewport?: string | undefined;
	writeEnsurePanelMarker: boolean;
};

export type CreateArtboardResult = {
	artboardId: string;
	generation: number;
	hash: string;
	title: string;
	viewport: string;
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
	viewport?: string | undefined;
};

export type UpdateArtboardResult = {
	artboardId: string;
	generation: number;
	hash: string;
	title: string;
	viewport: string;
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
	viewport: string;
	html: string;
	updatedAt: string;
	active: boolean;
};

export type PlaceFrameArgs = {
	page: PageLocation;
	id: string;
	x?: number | undefined;
	y?: number | undefined;
	width?: number | undefined;
	label?: string | undefined;
	group?: string | undefined;
	// Panel drag only: the frame's x/y/width when the gesture started; MCP never passes it.
	base?: FramePlacement;
};

export type PlaceFrameResult = {
	frames: CanvasFrame[];
};

export type SetActiveArtboardArgs = {
	page: PageLocation;
	artboardId: string;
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
}: {
	page: PageLocation;
	artboardId: string;
	existing: ArtboardManifest | undefined;
}): Promise<void> => {
	const manifest: ArtboardManifest = {
		version: SCHEMA_VERSION,
		activeArtboardId: artboardId,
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
	viewport,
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
	const resolvedViewport = viewport ?? DEFAULT_VIEWPORT;
	const htmlHash = hashHtml(html);
	const meta: ArtboardMeta = {
		id: resolvedId,
		title: resolvedTitle,
		generation: 1,
		hash: htmlHash,
		viewport: resolvedViewport,
		updatedAt: new Date().toISOString(),
	};
	// ponytail: no journal. A failed meta write after the wx HTML leaves default meta
	// (effectiveArtboardMeta); a failed manifest or marker write leaves it inactive and unopened.
	// Upgrade path: unlink the HTML when a later write fails.
	await writeUtf8({ ...metaLayout, contents: serializeMeta(meta) });
	await writeManifestActive({ page, artboardId: resolvedId, existing: existingManifest });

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
		viewport: meta.viewport,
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
	viewport,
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
				viewport: viewport ?? currentMeta.viewport,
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
			return {
				artboardId: resolvedId,
				generation: nextMeta.generation,
				hash: nextMeta.hash,
				title: nextMeta.title,
				viewport: nextMeta.viewport,
			};
		},
	});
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
	return {
		read: {
			artboardId: resolvedId,
			title: meta.title,
			generation: meta.generation,
			hash: meta.hash,
			viewport: meta.viewport,
			html,
			updatedAt: meta.updatedAt,
			active: manifest?.activeArtboardId === resolvedId,
		},
		storedMeta,
	};
};

export const readArtboard = async (args: ReadArtboardArgs): Promise<ReadArtboardResult> =>
	(await readArtboardWithStoredMeta(args)).read;

// Backs place_frame and the panel drag commit; writes this frame's canvas.json entry and pins
// every frame never placed where it stands.
export const placeFrame = async ({
	page,
	id,
	x,
	y,
	width,
	label,
	group,
	base,
}: PlaceFrameArgs): Promise<PlaceFrameResult> => {
	const resolvedId = parseArtboardId(id);
	const placement = { x, y, width, label, group };

	await assertLayoutDirsOwned(page);
	await requireHtmlFile(page, resolvedId);
	await requireExactHtmlFileName(page, resolvedId);
	const listed = await listArtboards({ page });
	if (!listed.artboards.some(({ artboardId }) => artboardId === resolvedId)) {
		throw new ArtboardNotFoundError(resolvedId);
	}

	// Only the canvas.json read-modify-write runs under the lock, so the hold stays tiny.
	const next = await withWorkspaceLock({
		workspaceRoot: page.workspaceRoot,
		operation: async () => {
			// 13l: a delete may have moved the HTML since the checks above; never pin a gone id.
			const htmlKind = await layoutEntryKind(
				workspaceJoin(page.workspaceRoot, artboardHtmlPathSegments(page.pageId, resolvedId)),
			);
			if (htmlKind !== 'file') {
				throw new ArtboardNotFoundError(resolvedId);
			}
			const stored = await readCanvasLayoutFile(page);
			const resolved = resolveCanvasFrames({
				stored: stored.frames,
				artboards: listed.artboards,
			});
			const current = resolved.find((frame) => frame.id === resolvedId);
			if (current === undefined) {
				throw new ArtboardNotFoundError(resolvedId);
			}
			if (
				base !== undefined &&
				(base.x !== current.x || base.y !== current.y || base.width !== current.width)
			) {
				throw new FrameMovedError(resolvedId);
			}
			// ponytail: listArtboards runs before the lock, so a frame whose HTML vanishes in between
			// is pinned as an orphan, one added in between stays unplaced, and frames listed after it
			// are pinned where they stood without it. Unplaced frames resolve ignoring orphans, so a
			// frame pinned over an orphan's slot overlaps it if that HTML comes back. Ceiling: an
			// artboard file removed or restored between the list and the lock (by hand, or a
			// delete_artboard or panel Undo racing this call); upgrade: list inside the lock and
			// count orphans when resolving (13f owns placement).
			const placed = placeCanvasFrame({ layout: stored, resolved, current, placement });
			await writeUtf8({
				...workspaceLayoutFile(page.workspaceRoot, canvasPathSegments(page.pageId)),
				contents: serializeCanvasLayout(placed),
			});
			return placed;
		},
	});
	return {
		frames: resolveCanvasFrames({ stored: next.frames, artboards: listed.artboards }),
	};
};

export const setActiveArtboard = async ({
	page,
	artboardId,
}: SetActiveArtboardArgs): Promise<{ activeArtboardId: string }> => {
	const resolvedId = parseArtboardId(artboardId);
	await assertLayoutDirsOwned(page);
	await requireHtmlFile(page, resolvedId);
	await requireExactHtmlFileName(page, resolvedId);
	const existing = await readManifestFileLenient(page);
	await writeManifestActive({ page, artboardId: resolvedId, existing });
	return { activeArtboardId: resolvedId };
};
