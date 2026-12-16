import { mkdir } from 'node:fs/promises';

import { type AssetReference, assetReferences } from './assetReferences';
import { readAssetBytes } from './assets';
import { type CanvasFrame, resolveCanvasFrames } from './canvasLayout';
import { type ScannedArtboards, compareScannedHandoff, scanArtboardFiles } from './canvasView';
import { effectiveArtboardMeta } from './effectiveMeta';
import { DiskError, NoArtboardsToExportError, isErrno, logStderr, throwDiskError } from './errors';
import {
	CANVAS_EXPORT_ID_PATTERN,
	STUB_TOKENS_JSON,
	assignGroupFolders,
	buildCanvasImplementMarkdown,
	makeCanvasExportId,
} from './handoff';
import { type CanvasPreviewFrame, buildCanvasPreviewHtml } from './handoffCanvasHtml';
import { normalizeHash } from './hash';
import {
	ASSETS_DIR,
	CANVAS_PREVIEW_FILE,
	HANDOFF_INDEX_FILE,
	IMPLEMENT_FILE,
	SCHEMA_VERSION,
	TOKENS_FILE,
	UNGROUPED_FOLDER,
	artboardHtmlPathSegments,
	artboardMetaPathSegments,
	handoffDirSegments,
	handoffRootSegments,
	manifestPathSegments,
	workspaceTokensPathSegments,
} from './layout';
import {
	type PageLocation,
	assertLayoutDirsOwned,
	ensureDir,
	lstatOrUndefined,
	readCanvasLayoutFile,
	readManifestFile,
	readBytesIfExists,
	readProjectFile,
	readStoredMeta,
	readUtf8IfExists,
	workspaceJoin,
	workspaceLayoutFile,
	writeUtf8,
} from './layoutFs';
import { pageTitle } from './openPage';
import {
	type ArtboardManifest,
	type ArtboardMeta,
	type ExportedFrame,
	type LastExport,
	serializeManifest,
	serializeMeta,
} from './parse';
import { withWorkspaceLock } from './workspaceLock';

export type ExportArtboardArgs = {
	page: PageLocation;
	now?: Date;
	// MCP export_artboard only: return the last export when it is still fresh (14e). The panel's
	// Export Handoff always writes a new one.
	reuseFresh?: boolean;
};

type ExportedFrameResult = ExportedFrame & {
	path: string;
};

// A reused export's frames carry no path: the paths are in its IMPLEMENT.md.
export type ExportArtboardResult = {
	exportId: string;
	exportedAt: string;
	handoffPath: string;
} & ({ reused: false; frames: ExportedFrameResult[] } | { reused: true; frames: ExportedFrame[] });

type HandoffLeafFile = {
	segments: readonly string[];
	contents: string | Uint8Array;
};

type FrameAsset = NonNullable<CanvasPreviewFrame['assets']>[number];

type LeafFrame = CanvasPreviewFrame & { artboardHash: string; assets: readonly FrameAsset[] };

// Each frame's assets/ references (parsed once per export, F-602) and assets, every distinct name
// read once for the whole export (15g1). A missing or refused asset is logged once and left out:
// the reference stays, with no copy.
// ponytail: every export reads each distinct asset in full, a reused one too, and holds them in
// memory (plus the images' base64 in canvas.html). Upgrade path: compare copies by size and hash, stream
// the copy.
const readFrameAssets = async ({
	workspaceRoot,
	frames,
}: {
	workspaceRoot: string;
	frames: readonly { id: string; html: string }[];
}): Promise<Map<string, { assets: FrameAsset[]; references: AssetReference[] }>> => {
	const reads = new Map<string, FrameAsset | undefined>();
	const byFrame = new Map<string, { assets: FrameAsset[]; references: AssetReference[] }>();
	for (const { id, html } of frames) {
		const references = assetReferences(html);
		const names = [...new Set(references.map(({ name }) => name))];
		for (const name of names) {
			if (reads.has(name)) {
				continue;
			}
			const read = await readAssetBytes({ workspaceRoot, name });
			if ('refused' in read) {
				logStderr('handoff asset copy', read.refused);
				reads.set(name, undefined);
			} else {
				reads.set(name, { name, ...read });
			}
		}
		byFrame.set(id, { assets: names.flatMap((name) => reads.get(name) ?? []), references });
	}
	return byFrame;
};

// Every file of one handoff leaf, for a new export and for the reuse comparison alike.
const buildLeafFiles = ({
	exportId,
	exportedAt,
	page,
	pageTitle: leafPageTitle,
	tokensJson,
	frames,
}: {
	exportId: string;
	exportedAt: string;
	page: PageLocation;
	pageTitle: string;
	tokensJson: string;
	frames: readonly LeafFrame[];
}): HandoffLeafFile[] => [
	{
		segments: [IMPLEMENT_FILE],
		contents: buildCanvasImplementMarkdown({
			exportId,
			exportedAt,
			pageId: page.pageId,
			pageTitle: leafPageTitle,
			frames: frames.map(({ id, label, width, group, folder, artboardHash }) => {
				const implementFrame = { id, label, width, folder, artboardHash };
				return group === undefined ? implementFrame : { ...implementFrame, group };
			}),
		}),
	},
	{ segments: [CANVAS_PREVIEW_FILE], contents: buildCanvasPreviewHtml({ exportId, frames }) },
	{ segments: [TOKENS_FILE], contents: tokensJson },
	...frames.map(({ id, folder, html }) => ({
		segments: [folder, id, HANDOFF_INDEX_FILE],
		contents: html,
	})),
	// Only names readAssetBytes accepted get here, so each segment is a plain path part.
	...frames.flatMap(({ id, folder, assets }) =>
		assets.map(({ name, bytes }) => ({
			segments: [folder, id, ASSETS_DIR, ...name.split('/')],
			contents: bytes,
		})),
	),
];

// The leaf is a real folder holding, byte for byte, every file a new export would write now. Any
// read failure (a symlink, a permission error) counts as not current: a new export is written.
const isLeafCurrent = async ({
	workspaceRoot,
	exportId,
	expected,
}: {
	workspaceRoot: string;
	exportId: string;
	expected: readonly HandoffLeafFile[];
}): Promise<boolean> => {
	const leafSegments = handoffDirSegments(exportId);
	try {
		const leafStats = await lstatOrUndefined(workspaceJoin(workspaceRoot, leafSegments));
		if (leafStats?.isDirectory() !== true) {
			return false;
		}
		for (const { segments, contents } of expected) {
			const file = workspaceLayoutFile(workspaceRoot, [...leafSegments, ...segments]);
			if (typeof contents === 'string') {
				if ((await readUtf8IfExists(file)) !== contents) {
					return false;
				}
				continue;
			}
			// A wrong size is never read in full.
			if ((await lstatOrUndefined(file.filePath))?.size !== contents.length) {
				return false;
			}
			if ((await readBytesIfExists(file))?.equals(contents) !== true) {
				return false;
			}
		}
		return true;
	} catch (error: unknown) {
		if (error instanceof DiskError) {
			return false;
		}
		throw error;
	}
};

// The last export, when it may be returned again: it lists its frames, has the shape
// makeCanvasExportId writes, no frame HTML changed and no frame came or went (the cheap check
// first), and its leaf holds exactly what a new export would write now, so a layout, tokens.json,
// asset, page title or IMPLEMENT.md template change writes a new one. Lock-free like the scan.
// ponytail: a write landing after this check is not in the returned export (the same race
// handoff_status then export_artboard had). Upgrade path: re-check under the lock.
const reusableExport = async ({
	page,
	scanned,
	exportFrames,
	pageTitle: leafPageTitle,
	tokensJson,
}: {
	page: PageLocation;
	scanned: ScannedArtboards;
	exportFrames: readonly (CanvasPreviewFrame & { assets: readonly FrameAsset[] })[];
	pageTitle: string;
	tokensJson: string;
}): Promise<(LastExport & { frames: ExportedFrame[] }) | undefined> => {
	const lastExport = scanned.manifest?.lastExport;
	if (
		lastExport?.frames === undefined ||
		!CANVAS_EXPORT_ID_PATTERN.test(lastExport.exportId) ||
		compareScannedHandoff(scanned).stale
	) {
		return undefined;
	}
	// The recorded hashes are the ones the leaf's IMPLEMENT.md holds (same normalized value, as
	// written then).
	const recordedHash = new Map(
		lastExport.frames.map(({ artboardId, artboardHash }) => [artboardId, artboardHash]),
	);
	const expected = buildLeafFiles({
		exportId: lastExport.exportId,
		exportedAt: lastExport.exportedAt,
		page,
		pageTitle: leafPageTitle,
		tokensJson,
		frames: exportFrames.map((frame) => ({
			...frame,
			artboardHash: recordedHash.get(frame.id) ?? '',
		})),
	});
	return (await isLeafCurrent({
		workspaceRoot: page.workspaceRoot,
		exportId: lastExport.exportId,
		expected,
	}))
		? { ...lastExport, frames: lastExport.frames }
		: undefined;
};

// The leaf is never reused: an existing handoff/<exportId>/ fails the export.
const writeHandoffLeaf = async ({
	workspaceRoot,
	exportId,
	files,
}: {
	workspaceRoot: string;
	exportId: string;
	files: readonly HandoffLeafFile[];
}): Promise<void> => {
	await ensureDir(workspaceJoin(workspaceRoot, handoffRootSegments));

	const leafSegments = handoffDirSegments(exportId);
	try {
		await mkdir(workspaceJoin(workspaceRoot, leafSegments), { recursive: false });
	} catch (error: unknown) {
		if (isErrno(error, 'EEXIST')) {
			throw new DiskError('Handoff folder already exists. Retry export_artboard.');
		}
		throwDiskError(error);
	}

	for (const { segments, contents } of files) {
		if (segments.length > 1) {
			await ensureDir(workspaceJoin(workspaceRoot, [...leafSegments, ...segments.slice(0, -1)]));
		}
		await writeUtf8({
			...workspaceLayoutFile(workspaceRoot, [...leafSegments, ...segments]),
			contents,
		});
	}
	// ponytail: no rollback; a failed write (asset copies included) leaves an orphan leaf (harmless,
	// never deleted).
	// Upgrade path: remove the leaf when a write fails.
};

const writeManifestLastExport = async ({
	page,
	existing,
	artboardId,
	lastExport,
}: {
	page: PageLocation;
	existing: ArtboardManifest | undefined;
	artboardId: string;
	lastExport: LastExport;
}): Promise<void> => {
	const keepsActive = existing !== undefined && existing.activeArtboardId !== '';
	const manifest: ArtboardManifest = {
		version: SCHEMA_VERSION,
		activeArtboardId: keepsActive ? existing.activeArtboardId : artboardId,
		// Kept with the kept id; filling an empty id is the agent's choice (13f2).
		activeSetBy: keepsActive ? existing.activeSetBy : 'agent',
		workspaceFolder: existing?.workspaceFolder ?? page.workspaceRoot,
		updatedAt: lastExport.exportedAt,
		lastExport,
	};
	await writeUtf8({
		...workspaceLayoutFile(page.workspaceRoot, manifestPathSegments(page.pageId)),
		contents: serializeManifest(manifest),
	});
};

// `.` and `..` pass the artboard-id charset but cannot be a handoff folder name.
const requireExportableFolderId = (page: PageLocation, artboardId: string): void => {
	if (artboardId === '.' || artboardId === '..') {
		throw new DiskError(
			`Artboard id "${artboardId}" cannot be exported as a folder. Rename ${artboardHtmlPathSegments(page.pageId, artboardId).join('/')}.`,
		);
	}
};

type ExportPlanFrame = CanvasFrame & {
	folder: string;
	html: string;
	assets: readonly FrameAsset[];
	storedMeta: ArtboardMeta | undefined;
	effective: ArtboardMeta;
	refreshMeta: boolean;
};

// Both scans saw no meta, or both saw the same hash and generation (same file format, so no
// normalizeHash).
const isSameStoredMeta = (
	scanned: ArtboardMeta | undefined,
	current: ArtboardMeta | undefined,
): boolean =>
	scanned === undefined || current === undefined
		? scanned === current
		: scanned.hash === current.hash && scanned.generation === current.generation;

// Scan reads (and their errors) happen before the leaf mkdir; the scan's HTML string is the only
// source for index.html, hashes, and meta.
export const exportArtboard = async ({
	page,
	now,
	reuseFresh = false,
}: ExportArtboardArgs): Promise<ExportArtboardResult> => {
	const exportNow = now ?? new Date();
	await assertLayoutDirsOwned(page);
	const scanned = await scanArtboardFiles({ page, tolerateHtmlDiskError: false });
	const layout = await readCanvasLayoutFile(page);
	const htmlById = new Map(scanned.artboards.map(({ artboardId, html }) => [artboardId, html]));
	const resolved = resolveCanvasFrames({
		stored: layout.frames,
		artboards: scanned.artboards.map(({ artboardId, title }) => ({ artboardId, title })),
	});
	if (resolved.length === 0) {
		throw new NoArtboardsToExportError();
	}
	for (const frame of resolved) {
		requireExportableFolderId(page, frame.id);
	}
	const folders = assignGroupFolders(resolved);
	const framesWithHtml = resolved.map((frame) => ({
		...frame,
		folder: folders.get(frame.id) ?? UNGROUPED_FOLDER,
		html: htmlById.get(frame.id) ?? '',
	}));
	// One read pass before the reuse check, so the check and the write see the same bytes.
	const assetsByFrame = await readFrameAssets({
		workspaceRoot: page.workspaceRoot,
		frames: framesWithHtml,
	});
	const exportFrames = framesWithHtml.map((frame) => ({
		...frame,
		...(assetsByFrame.get(frame.id) ?? { assets: [], references: [] }),
	}));
	const tokensJson =
		(await readUtf8IfExists(
			workspaceLayoutFile(page.workspaceRoot, workspaceTokensPathSegments),
		)) ?? STUB_TOKENS_JSON;
	const project = await readProjectFile(page.workspaceRoot);
	const exportPageTitle =
		project?.pages.find(({ id }) => id === page.pageId)?.title ?? pageTitle(page.pageId);
	if (reuseFresh) {
		const reused = await reusableExport({
			page,
			scanned,
			exportFrames,
			pageTitle: exportPageTitle,
			tokensJson,
		});
		if (reused !== undefined) {
			return {
				exportId: reused.exportId,
				exportedAt: reused.exportedAt,
				handoffPath: handoffDirSegments(reused.exportId).join('/'),
				frames: reused.frames,
				reused: true,
			};
		}
	}

	const planned: ExportPlanFrame[] = [];
	for (const frame of exportFrames) {
		const storedMeta = await readStoredMeta(page, frame.id, { rejectUnparsable: true });
		const effective = effectiveArtboardMeta({
			html: frame.html,
			meta: storedMeta,
			artboardId: frame.id,
		});
		planned.push({
			...frame,
			storedMeta,
			effective,
			refreshMeta: storedMeta === undefined || normalizeHash(storedMeta.hash) !== effective.hash,
		});
	}

	const exportId = makeCanvasExportId({ now: exportNow });
	const exportedAt = exportNow.toISOString();
	const exportedFrames: ExportedFrameResult[] = planned.map(({ id, folder, effective }) => ({
		artboardId: id,
		artboardHash: effective.hash,
		path: `${folder}/${id}/${HANDOFF_INDEX_FILE}`,
	}));
	const activeArtboardId = scanned.manifest?.activeArtboardId ?? '';
	const legacyFrame =
		exportedFrames.find(({ artboardId }) => artboardId === activeArtboardId) ?? exportedFrames[0];
	if (legacyFrame === undefined) {
		throw new NoArtboardsToExportError();
	}
	const lastExport: LastExport = {
		exportId,
		artboardId: legacyFrame.artboardId,
		artboardHash: legacyFrame.artboardHash,
		exportedAt,
		frames: exportedFrames.map(({ artboardId, artboardHash }) => ({ artboardId, artboardHash })),
	};
	await writeHandoffLeaf({
		workspaceRoot: page.workspaceRoot,
		exportId,
		files: buildLeafFiles({
			exportId,
			exportedAt,
			page,
			pageTitle: exportPageTitle,
			tokensJson,
			frames: planned.map((frame) => ({ ...frame, artboardHash: frame.effective.hash })),
		}),
	});
	// The tail re-reads under the lock, all reads before any write, so a locked write that landed
	// since the scan is never overwritten and a read error writes nothing. An unlocked write (an
	// editor save) can still land between the re-read and the meta write.
	await withWorkspaceLock({
		workspaceRoot: page.workspaceRoot,
		operation: async () => {
			const metaWrites: { id: string; contents: string }[] = [];
			for (const { id, html, storedMeta, effective, refreshMeta } of planned) {
				if (!refreshMeta) {
					continue;
				}
				const currentHtml = await readUtf8IfExists(
					workspaceLayoutFile(page.workspaceRoot, artboardHtmlPathSegments(page.pageId, id)),
				);
				if (currentHtml !== html) {
					continue;
				}
				const currentMeta = await readStoredMeta(page, id, { rejectUnparsable: true });
				if (!isSameStoredMeta(storedMeta, currentMeta)) {
					continue;
				}
				metaWrites.push({
					id,
					contents: serializeMeta({ ...effective, updatedAt: exportedAt }),
				});
			}
			const currentManifest = await readManifestFile(page);
			for (const { id, contents } of metaWrites) {
				await writeUtf8({
					...workspaceLayoutFile(page.workspaceRoot, artboardMetaPathSegments(page.pageId, id)),
					contents,
				});
			}
			// ponytail: only set_artboard's createArtboard (artboardFs.ts:writeManifestActive) writes the
			// manifest lock-free (createPage relies on it), so it can land between this re-read and this
			// write, and can write back an older lastExport; two racing exports stay last-writer-wins on
			// lastExport. Upgrade path: take the lock around createArtboard's manifest write.
			await writeManifestLastExport({
				page,
				existing: currentManifest,
				artboardId: legacyFrame.artboardId,
				lastExport,
			});
		},
	});

	return {
		exportId,
		exportedAt,
		handoffPath: handoffDirSegments(exportId).join('/'),
		frames: exportedFrames,
		reused: false,
	};
};
