import { constants } from 'node:fs';
import { copyFile, mkdir, rename, rmdir, unlink } from 'node:fs/promises';

import * as z from 'zod/mini';

import { writeManifestActive } from './artboardFs';
import { type CanvasFrame, canvasFrameSchema, serializeCanvasLayout } from './canvasLayout';
import { conflictFields } from './conflict';
import {
	ArtboardExistsError,
	ArtboardNotFoundError,
	ConflictError,
	DiskError,
	InvalidArgsError,
	PageNotFoundError,
	isErrno,
	logStderr,
	throwDiskError,
} from './errors';
import { compactIsoTime } from './handoff';
import { hashHtml, normalizeHash } from './hash';
import {
	DELETED_FRAME_NAME_PATTERN,
	DELETED_FRAME_RECORD_FILE,
	DELETED_FRAME_RECORD_VERSION,
	CANVAS_SCHEMA_VERSION,
	artboardHtmlFileName,
	artboardHtmlPathSegments,
	artboardMetaFileName,
	artboardMetaPathSegments,
	artboardsDirSegments,
	canvasPathSegments,
	deletedDirSegments,
	deletedFrameDirSegments,
	deletedFrameName,
	isPageId,
} from './layout';
import {
	type PageLocation,
	assertDirOwned,
	assertLayoutDirsOwned,
	layoutEntryKind,
	pageFolderExists,
	readCanvasLayoutFile,
	readManifestFileLenient,
	readUtf8IfExists,
	readdirOrEmpty,
	requireExactHtmlFileName,
	requireHtmlFile,
	workspaceJoin,
	workspaceLayoutFile,
	writeUtf8,
} from './layoutFs';
import { makeLayoutDir } from './openPage';
import { artboardIdString, parseArtboardId, parseMeta } from './parse';
import { withWorkspaceLock } from './workspaceLock';

// Person copy as well as Agent copy: the panel shows both as they are (panelRequestCopy).
export const DELETE_RETRY_MESSAGE = 'Could not delete the frame. Retry in a moment.';

export const NOT_RESTORABLE_MESSAGE = 'That frame can no longer be restored.';

// frame.json: what a restore needs to put the frame back exactly.
const deletedFrameRecordSchema = z.strictObject({
	version: z.literal(DELETED_FRAME_RECORD_VERSION),
	pageId: z.string().check(z.refine(isPageId)),
	artboardId: artboardIdString,
	deletedAt: z.string(),
	frame: z.nullable(canvasFrameSchema),
	canvasIndex: z.int().check(z.gte(-1)),
	wasActive: z.boolean(),
	activeAfterDelete: z.string(),
});

type DeletedFrameRecord = z.output<typeof deletedFrameRecordSchema>;

export type DeleteArtboardResult = {
	artboardId: string;
	deletionId: string;
	deletedTo: string;
	activeArtboardId: string;
};

// The first other artboard id on the page (sorted, as list_artboards orders them), else ''.
const nextActiveId = async (page: PageLocation, artboardId: string): Promise<string> => {
	const fileNames = await readdirOrEmpty(
		workspaceJoin(page.workspaceRoot, artboardsDirSegments(page.pageId)),
	);
	const ids = fileNames
		.filter((name) => name.endsWith('.html'))
		.map((name) => name.slice(0, -'.html'.length))
		.filter((id) => id !== artboardId && artboardIdString.safeParse(id).success)
		.sort((left, right) => left.localeCompare(right));
	// Only a regular file counts, as in scanArtboards.
	for (const id of ids) {
		const filePath = workspaceJoin(page.workspaceRoot, artboardHtmlPathSegments(page.pageId, id));
		if ((await layoutEntryKind(filePath)) === 'file') {
			return id;
		}
	}
	return '';
};

const metaMatchesHtml = async (
	file: { filePath: string; relativePath: string },
	pageId: string,
	html: string,
): Promise<boolean> => {
	try {
		const meta = parseMeta(JSON.parse((await readUtf8IfExists(file)) ?? '') as unknown, pageId);
		return normalizeHash(meta.hash) === hashHtml(html);
	} catch {
		return false;
	}
};

const writeCanvasFrames = async (page: PageLocation, frames: CanvasFrame[]): Promise<void> => {
	await writeUtf8({
		...workspaceLayoutFile(page.workspaceRoot, canvasPathSegments(page.pageId)),
		contents: serializeCanvasLayout({ version: CANVAS_SCHEMA_VERSION, frames }),
	});
};

const bundleLayout = ({
	page,
	deletionId,
	name,
}: {
	page: PageLocation;
	deletionId: string;
	name: string;
}): { filePath: string; relativePath: string } =>
	workspaceLayoutFile(page.workspaceRoot, [...deletedFrameDirSegments(deletionId), name]);

// Runs after a commit point: the op has already succeeded, so a failed tidy-up step only logs.
const afterCommit = async (scope: string, step: () => Promise<void>): Promise<void> => {
	try {
		await step();
	} catch (error: unknown) {
		logStderr(scope, error);
	}
};

// 13l: moves one artboard's HTML and meta to deleted/frame-<pageId>-<stamp>-<id>/ with a frame.json
// record, drops its canvas.json entry and hands the active id on. Comments stay (13l-D2).
export const deleteArtboard = async ({
	page,
	artboardId,
	baseHash,
	now,
}: {
	page: PageLocation;
	artboardId: string;
	baseHash?: string | undefined;
	now: Date;
}): Promise<DeleteArtboardResult> => {
	const resolvedId = parseArtboardId(artboardId);
	await assertLayoutDirsOwned(page);
	// Before the lock: a missing id or a case variant creates nothing.
	await requireHtmlFile(page, resolvedId);
	await requireExactHtmlFileName(page, resolvedId);

	return withWorkspaceLock({
		workspaceRoot: page.workspaceRoot,
		operation: async () => {
			const htmlLayout = workspaceLayoutFile(
				page.workspaceRoot,
				artboardHtmlPathSegments(page.pageId, resolvedId),
			);
			const html = await readUtf8IfExists(htmlLayout);
			if (html === undefined) {
				throw new ArtboardNotFoundError(resolvedId);
			}
			if (baseHash !== undefined) {
				const compared = conflictFields({
					baseHash,
					actualGeneration: 0,
					actualHash: hashHtml(html),
				});
				if (compared !== undefined) {
					throw new ConflictError(resolvedId, compared);
				}
			}
			// Strict: a corrupt canvas.json refuses the delete before anything is written.
			const layout = await readCanvasLayoutFile(page);
			const manifest = await readManifestFileLenient(page);
			const wasActive = manifest?.activeArtboardId === resolvedId;
			const activeAfterDelete = wasActive
				? await nextActiveId(page, resolvedId)
				: (manifest?.activeArtboardId ?? '');
			const canvasIndex = layout.frames.findIndex(({ id }) => id === resolvedId);

			await makeLayoutDir({
				workspaceRoot: page.workspaceRoot,
				segments: deletedDirSegments,
				recursive: false,
			});
			const deletionId = deletedFrameName({
				pageId: page.pageId,
				stamp: compactIsoTime(now),
				artboardId: resolvedId,
			});
			const bundleSegments = deletedFrameDirSegments(deletionId);
			try {
				await mkdir(workspaceJoin(page.workspaceRoot, bundleSegments));
			} catch (error: unknown) {
				if (isErrno(error, 'EEXIST')) {
					throw new DiskError(DELETE_RETRY_MESSAGE, { cause: error });
				}
				throwDiskError(error);
			}
			const record: DeletedFrameRecord = {
				version: DELETED_FRAME_RECORD_VERSION,
				pageId: page.pageId,
				artboardId: resolvedId,
				deletedAt: now.toISOString(),
				frame: layout.frames[canvasIndex] ?? null,
				canvasIndex,
				wasActive,
				activeAfterDelete,
			};
			const bundleFile = (name: string): string =>
				bundleLayout({ page, deletionId, name }).filePath;
			await writeUtf8({
				...bundleLayout({ page, deletionId, name: DELETED_FRAME_RECORD_FILE }),
				contents: `${JSON.stringify(record, null, 2)}\n`,
			});
			// Commit point: before it the page is unchanged (a bundle holding only frame.json is an
			// orphan nobody restores).
			try {
				await rename(htmlLayout.filePath, bundleFile(artboardHtmlFileName(resolvedId)));
			} catch (error: unknown) {
				throwDiskError(error);
			}

			// ponytail: a failed step below leaves an orphan meta or canvas entry (readers ignore both;
			// a later artboard with this id inherits the canvas entry's place and label) or an active id
			// naming no file (the not-found banner until one is set). A lock-free set_artboard of this
			// id between the HTML move and the meta move has its new meta moved too (it reads as
			// default meta). Upgrade path: retry the tidy-up on the next delete; move the meta only
			// when its hash matches the moved HTML.
			const metaPath = workspaceJoin(
				page.workspaceRoot,
				artboardMetaPathSegments(page.pageId, resolvedId),
			);
			await afterCommit(`frame ${resolvedId} meta move`, async () => {
				if ((await layoutEntryKind(metaPath)) === 'file') {
					await rename(metaPath, bundleFile(artboardMetaFileName(resolvedId)));
				}
			});
			if (canvasIndex !== -1) {
				await afterCommit(`frame ${resolvedId} canvas.json`, () =>
					writeCanvasFrames(
						page,
						layout.frames.filter(({ id }) => id !== resolvedId),
					),
				);
			}
			if (wasActive) {
				await afterCommit(`frame ${resolvedId} manifest`, () =>
					writeManifestActive({
						page,
						artboardId: activeAfterDelete,
						existing: manifest,
						setBy: 'agent',
					}),
				);
			}
			return {
				artboardId: resolvedId,
				deletionId,
				deletedTo: `${bundleSegments.join('/')}/`,
				activeArtboardId: activeAfterDelete,
			};
		},
	});
};

const notRestorable = (cause?: unknown): DiskError =>
	new DiskError(NOT_RESTORABLE_MESSAGE, cause === undefined ? undefined : { cause });

const readDeletedFrameRecord = async ({
	page,
	deletionId,
	artboardId,
}: {
	page: PageLocation;
	deletionId: string;
	artboardId: string;
}): Promise<DeletedFrameRecord> => {
	const text = await readUtf8IfExists(
		bundleLayout({ page, deletionId, name: DELETED_FRAME_RECORD_FILE }),
	);
	if (text === undefined) {
		throw notRestorable();
	}
	let parsedJson: unknown;
	try {
		parsedJson = JSON.parse(text) as unknown;
	} catch (error: unknown) {
		throw notRestorable(error);
	}
	const parsed = deletedFrameRecordSchema.safeParse(parsedJson);
	if (
		!parsed.success ||
		parsed.data.pageId !== page.pageId ||
		parsed.data.artboardId !== artboardId ||
		(parsed.data.frame !== null && parsed.data.frame.id !== artboardId)
	) {
		throw notRestorable(parsed.error);
	}
	return parsed.data;
};

// Puts a deleteArtboard bundle back: HTML (never over an existing file), meta, canvas entry at its
// old index and, unless something else became active since, the active id. Then removes the bundle.
export const restoreArtboard = async ({
	page,
	deletionId,
}: {
	page: PageLocation;
	deletionId: string;
}): Promise<{ artboardId: string }> => {
	const match = DELETED_FRAME_NAME_PATTERN.exec(deletionId);
	if (match === null) {
		throw new InvalidArgsError('deletionId must name a deleted frame folder.');
	}
	const [, namePageId, , nameArtboardId] = match;
	if (namePageId !== page.pageId) {
		throw new InvalidArgsError('deletionId names a frame from another page.');
	}
	const artboardId = parseArtboardId(nameArtboardId);
	const bundleSegments = deletedFrameDirSegments(deletionId);
	await assertDirOwned(page.workspaceRoot, deletedDirSegments);
	await assertDirOwned(page.workspaceRoot, bundleSegments);

	return withWorkspaceLock({
		workspaceRoot: page.workspaceRoot,
		operation: async () => {
			const record = await readDeletedFrameRecord({ page, deletionId, artboardId });
			const bundleFile = (name: string): string =>
				bundleLayout({ page, deletionId, name }).filePath;
			const bundleHtml = bundleFile(artboardHtmlFileName(artboardId));
			const bundleMeta = bundleLayout({ page, deletionId, name: artboardMetaFileName(artboardId) });
			const bundleMetaKind = await layoutEntryKind(bundleMeta.filePath);
			if (
				(await layoutEntryKind(bundleHtml)) !== 'file' ||
				(bundleMetaKind !== 'file' && bundleMetaKind !== 'missing')
			) {
				throw notRestorable();
			}
			if (!(await pageFolderExists(page.workspaceRoot, page.pageId))) {
				throw new PageNotFoundError(page.pageId);
			}
			await assertLayoutDirsOwned(page);
			const targetHtml = workspaceJoin(
				page.workspaceRoot,
				artboardHtmlPathSegments(page.pageId, artboardId),
			);
			if ((await layoutEntryKind(targetHtml)) !== 'missing') {
				throw new ArtboardExistsError(artboardId);
			}
			// A hand-removed artboards/ comes back, so ENOENT below can only mean the bundle went.
			await makeLayoutDir({
				workspaceRoot: page.workspaceRoot,
				segments: artboardsDirSegments(page.pageId),
				recursive: false,
			});
			// Commit point. EXCL: never clobbers a file a lock-free set_artboard wrote meanwhile.
			try {
				await copyFile(bundleHtml, targetHtml, constants.COPYFILE_EXCL);
			} catch (error: unknown) {
				if (isErrno(error, 'EEXIST')) {
					throw new ArtboardExistsError(artboardId, { cause: error });
				}
				// The page folder was just checked: a missing source means the bundle went meanwhile.
				if (isErrno(error, 'ENOENT')) {
					throw notRestorable();
				}
				throwDiskError(error);
			}

			// ponytail: a failed step below logs and the restore still succeeds; a leftover bundle
			// makes a second restore answer ARTBOARD_EXISTS. Upgrade path: retry the tidy-up later.
			const targetMeta = workspaceLayoutFile(
				page.workspaceRoot,
				artboardMetaPathSegments(page.pageId, artboardId),
			);
			await afterCommit(`frame ${artboardId} meta restore`, async () => {
				const metaText = bundleMetaKind === 'file' ? await readUtf8IfExists(bundleMeta) : undefined;
				if (metaText !== undefined) {
					await writeUtf8({ ...targetMeta, contents: metaText });
				} else if ((await layoutEntryKind(targetMeta.filePath)) === 'file') {
					// A meta left behind by a failed meta move belongs to this HTML: keep it. Any other
					// would pin the restored HTML to another document's title and generation.
					const html =
						(await readUtf8IfExists(
							bundleLayout({ page, deletionId, name: artboardHtmlFileName(artboardId) }),
						)) ?? '';
					if (!(await metaMatchesHtml(targetMeta, page.pageId, html))) {
						await unlink(targetMeta.filePath);
					}
				}
			});
			const { frame } = record;
			if (frame !== null) {
				await afterCommit(`frame ${artboardId} canvas.json restore`, async () => {
					const others = (await readCanvasLayoutFile(page)).frames.filter(
						({ id }) => id !== artboardId,
					);
					const index = Math.min(Math.max(record.canvasIndex, 0), others.length);
					await writeCanvasFrames(page, [...others.slice(0, index), frame, ...others.slice(index)]);
				});
			}
			await afterCommit(`frame ${artboardId} manifest restore`, async () => {
				const manifest = await readManifestFileLenient(page);
				const activeId = manifest?.activeArtboardId ?? '';
				if (
					manifest === undefined ||
					activeId === '' ||
					(record.wasActive && activeId === record.activeAfterDelete)
				) {
					// Never user-set, even after an Undo: the user's own click sets that (13f2).
					await writeManifestActive({ page, artboardId, existing: manifest, setBy: 'agent' });
				}
			});
			await afterCommit(`frame ${artboardId} bundle removal`, async () => {
				for (const name of [
					artboardHtmlFileName(artboardId),
					artboardMetaFileName(artboardId),
					DELETED_FRAME_RECORD_FILE,
				]) {
					try {
						await unlink(bundleFile(name));
					} catch (error: unknown) {
						if (!isErrno(error, 'ENOENT')) {
							throw error;
						}
					}
				}
				await rmdir(workspaceJoin(page.workspaceRoot, bundleSegments));
			});
			return { artboardId };
		},
	});
};
