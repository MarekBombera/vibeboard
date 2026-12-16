import { type Stats } from 'node:fs';
import { lstat, mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { type CanvasLayout, parseCanvasLayout } from './canvasLayout';
import {
	ArtboardNotFoundError,
	CorruptCanvasError,
	CorruptManifestError,
	CorruptMetaError,
	CorruptProjectError,
	DiskError,
	InvalidArtboardIdError,
	isErrno,
	logStderr,
	throwDiskError,
} from './errors';
import {
	CANVAS_SCHEMA_VERSION,
	MAX_FRAME_HEIGHT,
	VIBEBOARD_DIR,
	artboardHtmlFileName,
	artboardHtmlPathSegments,
	artboardMetaPathSegments,
	artboardsDirSegments,
	canvasPathSegments,
	frameHeightsPathSegments,
	handoffRootSegments,
	manifestPathSegments,
	pageDirSegments,
	pagesDirSegments,
	projectPathSegments,
} from './layout';
import {
	type ArtboardManifest,
	type ArtboardMeta,
	type Project,
	isArtboardId,
	isJsonRecord,
	parseArtboardId,
	parseManifest,
	parseMeta,
	parseProject,
} from './parse';

// The page a call works on: per-page files live under it, root files use workspaceRoot.
export type PageLocation = { workspaceRoot: string; pageId: string };

export const workspaceJoin = (workspaceRoot: string, segments: readonly string[]): string =>
	join(workspaceRoot, ...segments);

export const workspaceLayoutFile = (
	workspaceRoot: string,
	segments: readonly string[],
): { filePath: string; relativePath: string } => ({
	filePath: workspaceJoin(workspaceRoot, segments),
	relativePath: segments.join('/'),
});

// D1 (14b): the artboard's HTML file as an absolute path, for the agent's own read and search tools.
// list_artboards gives the folder once, not a path per entry (14b audit follow-up: result size).
export const artboardsDirPath = (page: PageLocation): string =>
	resolve(workspaceJoin(page.workspaceRoot, artboardsDirSegments(page.pageId)));

export const artboardFilePath = (page: PageLocation, artboardId: string): string =>
	resolve(
		workspaceLayoutFile(page.workspaceRoot, artboardHtmlPathSegments(page.pageId, artboardId))
			.filePath,
	);

export const regularFileRequiredMessage = (relativePath: string): string =>
	`${relativePath} must be a regular file (symlinks rejected).`;

export const directoryRequiredMessage = (relativePath: string): string =>
	`${relativePath} must be a directory (symlinks rejected).`;

type LayoutEntryKind = 'missing' | 'symlink' | 'file' | 'other';

// lstat (never stat) at every level: the id charset already blocks `..`, so rejecting
// symlinks here keeps layout I/O under {workspaceRoot}/.vibeboard/ without realpath.
// ponytail: reads check then act, so a symlink swapped in between is followed. Writes are safe:
// writeUtf8 unlinks the tmp then wx-writes (a leftover symlink tmp cannot redirect the payload),
// and rename replaces the name without following it. Upgrade path: open reads with O_NOFOLLOW and
// fstat the handle.
export const layoutEntryKind = async (filePath: string): Promise<LayoutEntryKind> => {
	const fileStats = await lstatOrUndefined(filePath);
	if (fileStats === undefined) {
		return 'missing';
	}
	if (fileStats.isSymbolicLink()) {
		return 'symlink';
	}
	return fileStats.isFile() ? 'file' : 'other';
};

export const lstatOrUndefined = async (filePath: string): Promise<Stats | undefined> => {
	try {
		return await lstat(filePath);
	} catch (error: unknown) {
		if (isErrno(error, 'ENOENT')) {
			return undefined;
		}
		return throwDiskError(error);
	}
};

// A missing layout folder lists nothing; any other failure throws.
export const readdirOrEmpty = async (dirPath: string): Promise<string[]> => {
	try {
		return await readdir(dirPath, { encoding: 'utf8' });
	} catch (error: unknown) {
		if (isErrno(error, 'ENOENT')) {
			return [];
		}
		return throwDiskError(error);
	}
};

// The one page-folder check: a real directory (a symlink or a file there is no page folder).
export const pageFolderExists = async (workspaceRoot: string, pageId: string): Promise<boolean> =>
	(await lstatOrUndefined(workspaceJoin(workspaceRoot, pageDirSegments(pageId))))?.isDirectory() ===
	true;

// A layout directory is a real directory or missing; a symlink or a file there throws.
export const assertDirOwned = async (
	workspaceRoot: string,
	segments: readonly string[],
): Promise<void> => {
	const dirStats = await lstatOrUndefined(workspaceJoin(workspaceRoot, segments));
	if (dirStats === undefined) {
		return;
	}
	if (dirStats.isSymbolicLink() || !dirStats.isDirectory()) {
		throw new DiskError(directoryRequiredMessage(segments.join('/')));
	}
};

export const assertLayoutDirsOwned = async (page: PageLocation): Promise<void> => {
	// Never root artboards: there it is the 0.4 tombstone file.
	const dirLayouts: readonly (readonly string[])[] = [
		[VIBEBOARD_DIR],
		pagesDirSegments,
		pageDirSegments(page.pageId),
		artboardsDirSegments(page.pageId),
		handoffRootSegments,
	];
	for (const segments of dirLayouts) {
		await assertDirOwned(page.workspaceRoot, segments);
	}
};

export const requireHtmlFile = async (page: PageLocation, artboardId: string): Promise<void> => {
	const htmlLayout = workspaceLayoutFile(
		page.workspaceRoot,
		artboardHtmlPathSegments(page.pageId, artboardId),
	);
	const entryKind = await layoutEntryKind(htmlLayout.filePath);
	if (entryKind === 'missing') {
		throw new ArtboardNotFoundError(artboardId);
	}
	if (entryKind !== 'file') {
		throw new DiskError(regularFileRequiredMessage(htmlLayout.relativePath));
	}
};

export const requireExactHtmlFileName = async (
	page: PageLocation,
	artboardId: string,
): Promise<void> => {
	const artboardsDirectory = workspaceJoin(page.workspaceRoot, artboardsDirSegments(page.pageId));
	let fileNames: string[];
	try {
		fileNames = await readdir(artboardsDirectory, { encoding: 'utf8' });
	} catch (error: unknown) {
		// The page's folder went after the file read (a page deleted mid-copy, F-479): not found.
		if (isErrno(error, 'ENOENT')) {
			throw new ArtboardNotFoundError(artboardId, { cause: error });
		}
		return throwDiskError(error);
	}
	if (!fileNames.includes(artboardHtmlFileName(artboardId))) {
		throw new ArtboardNotFoundError(artboardId);
	}
};

export const readUtf8IfExists = async ({
	filePath,
	relativePath,
}: {
	filePath: string;
	relativePath: string;
}): Promise<string | undefined> => {
	const entryKind = await layoutEntryKind(filePath);
	if (entryKind === 'missing') {
		return undefined;
	}
	if (entryKind !== 'file') {
		throw new DiskError(regularFileRequiredMessage(relativePath));
	}
	try {
		return await readFile(filePath, 'utf8');
	} catch (error: unknown) {
		if (isErrno(error, 'ENOENT')) {
			return undefined;
		}
		return throwDiskError(error);
	}
};

// readUtf8IfExists for bytes (handoff asset copies, 15g1).
export const readBytesIfExists = async ({
	filePath,
	relativePath,
}: {
	filePath: string;
	relativePath: string;
}): Promise<Buffer | undefined> => {
	const entryKind = await layoutEntryKind(filePath);
	if (entryKind === 'missing') {
		return undefined;
	}
	if (entryKind !== 'file') {
		throw new DiskError(regularFileRequiredMessage(relativePath));
	}
	try {
		return await readFile(filePath);
	} catch (error: unknown) {
		if (isErrno(error, 'ENOENT')) {
			return undefined;
		}
		return throwDiskError(error);
	}
};

// Also writes bytes (asset copies, 15g1): the name predates them, and Node ignores the encoding there.
export const writeUtf8 = async ({
	filePath,
	contents,
	relativePath,
}: {
	filePath: string;
	contents: string | Uint8Array;
	relativePath: string;
}): Promise<void> => {
	const entryKind = await layoutEntryKind(filePath);
	if (entryKind === 'symlink' || entryKind === 'other') {
		throw new DiskError(regularFileRequiredMessage(relativePath));
	}
	// ponytail: the tmp name is per pid and only this pid unlinks it, so a crash between the write
	// and the rename leaves an orphan *.tmp (the watcher and readers skip it). Upgrade path: sweep
	// stale *.tmp files on startup.
	const tempFilePath = `${filePath}.${process.pid}.tmp`;
	try {
		await unlink(tempFilePath);
	} catch (error: unknown) {
		if (!isErrno(error, 'ENOENT')) {
			throwDiskError(error);
		}
	}
	try {
		await writeFile(tempFilePath, contents, { encoding: 'utf8', flag: 'wx' });
		await rename(tempFilePath, filePath);
	} catch (error: unknown) {
		throwDiskError(error);
	}
};

export const ensureDir = async (dirPath: string): Promise<void> => {
	try {
		await mkdir(dirPath, { recursive: true });
	} catch (error: unknown) {
		throwDiskError(error);
	}
};

const parseManifestText = (text: string, pageId: string): ArtboardManifest => {
	let parsedJson: unknown;
	try {
		parsedJson = JSON.parse(text) as unknown;
	} catch (error: unknown) {
		throw new CorruptManifestError({ pageId }, { cause: error });
	}
	return parseManifest(parsedJson, pageId);
};

export const readManifestFile = async (
	page: PageLocation,
): Promise<ArtboardManifest | undefined> => {
	const text = await readUtf8IfExists(
		workspaceLayoutFile(page.workspaceRoot, manifestPathSegments(page.pageId)),
	);
	if (text === undefined) {
		return undefined;
	}
	return parseManifestText(text, page.pageId);
};

// ponytail: a corrupt manifest reads as missing; callers that write (createArtboard,
// setActiveArtboard) then overwrite it and drop its lastExport (git can restore it). Logs on every
// such read. Upgrade path: keep a .bak copy before overwriting; log once per path and mtime.
export const readManifestFileLenient = async (
	page: PageLocation,
): Promise<ArtboardManifest | undefined> => {
	try {
		return await readManifestFile(page);
	} catch (error: unknown) {
		if (error instanceof CorruptManifestError) {
			logStderr(`${manifestPathSegments(page.pageId).join('/')} read`, error.cause ?? error);
			return undefined;
		}
		throw error;
	}
};

export const readProjectFile = async (workspaceRoot: string): Promise<Project | undefined> => {
	const text = await readUtf8IfExists(workspaceLayoutFile(workspaceRoot, projectPathSegments));
	if (text === undefined) {
		return undefined;
	}
	let parsedJson: unknown;
	try {
		parsedJson = JSON.parse(text) as unknown;
	} catch (error: unknown) {
		throw new CorruptProjectError({ cause: error });
	}
	return parseProject(parsedJson);
};

// A missing file is an empty layout; a bad one throws and is never overwritten.
export const readCanvasLayoutFile = async (page: PageLocation): Promise<CanvasLayout> => {
	const text = await readUtf8IfExists(
		workspaceLayoutFile(page.workspaceRoot, canvasPathSegments(page.pageId)),
	);
	if (text === undefined) {
		return { version: CANVAS_SCHEMA_VERSION, frames: [] };
	}
	let parsedJson: unknown;
	try {
		parsedJson = JSON.parse(text) as unknown;
	} catch (error: unknown) {
		throw new CorruptCanvasError({ pageId: page.pageId }, { cause: error });
	}
	return parseCanvasLayout(parsedJson, page.pageId);
};

const FRAME_HEIGHTS_VERSION = 1;

const isFrameHeightEntry = ([artboardId, height]: [string, unknown]): boolean =>
	isArtboardId(artboardId) &&
	Number.isInteger(height) &&
	Number(height) >= 1 &&
	Number(height) <= MAX_FRAME_HEIGHT;

// The panel's height hint (13f1): never an error. A missing file is empty; an unreadable or
// wrong-shape one reads as empty and a bad entry drops alone, logged once per read.
export const readFrameHeightsFile = async (page: PageLocation): Promise<Map<string, number>> => {
	const file = workspaceLayoutFile(page.workspaceRoot, frameHeightsPathSegments(page.pageId));
	let parsed: unknown;
	try {
		const text = await readUtf8IfExists(file);
		if (text === undefined) {
			return new Map();
		}
		parsed = JSON.parse(text) as unknown;
	} catch (error: unknown) {
		if (error instanceof DiskError || error instanceof SyntaxError) {
			logStderr(`${file.relativePath} read`, error.cause ?? error);
			return new Map();
		}
		throw error;
	}
	const entries =
		isJsonRecord(parsed) && parsed.version === FRAME_HEIGHTS_VERSION && isJsonRecord(parsed.heights)
			? Object.entries(parsed.heights)
			: undefined;
	const kept = (entries ?? []).filter(isFrameHeightEntry);
	if (entries === undefined || kept.length < entries.length) {
		logStderr(`${file.relativePath} read`, new Error('Dropped a malformed frame height hint.'));
	}
	return new Map(kept.map(([artboardId, height]) => [artboardId, Number(height)]));
};

// Writes only when the bytes change. Never creates the page folder: a missing one is logged and
// dropped.
// ponytail: lock-free, last writer wins, so a stale hint can win over a newer one (placement then
// counts the old height until the panel's next post). Upgrade path: write under withWorkspaceLock.
// ponytail: two overlapping writers in one process share writeUtf8's per-pid tmp name and can
// collide; the loser logs and the panel's next post repairs it. Upgrade path: a unique tmp name.
export const writeFrameHeightsFile = async (
	page: PageLocation,
	heights: ReadonlyMap<string, number>,
): Promise<void> => {
	const file = workspaceLayoutFile(page.workspaceRoot, frameHeightsPathSegments(page.pageId));
	const sorted = [...heights]
		.map(([artboardId, height]): [string, number] => [artboardId, Math.ceil(height)])
		.filter(([, height]) => height >= 1 && height <= MAX_FRAME_HEIGHT)
		.sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
	const contents = `${JSON.stringify(
		{ version: FRAME_HEIGHTS_VERSION, heights: Object.fromEntries(sorted) },
		null,
		2,
	)}\n`;
	if ((await readUtf8IfExists(file)) === contents) {
		return;
	}
	try {
		await writeUtf8({ ...file, contents });
	} catch (error: unknown) {
		if (error instanceof DiskError && isErrno(error.cause, 'ENOENT')) {
			logStderr(`${file.relativePath} write`, error.cause);
			return;
		}
		throw error;
	}
};

const isBenignMetaParseError = (error: unknown): boolean =>
	error instanceof SyntaxError ||
	error instanceof CorruptMetaError ||
	error instanceof InvalidArtboardIdError;

const parseMetaFromJsonText = (text: string, pageId: string): ArtboardMeta =>
	parseMeta(JSON.parse(text) as unknown, pageId);

// Tolerant by default: an unparsable meta reads as missing. Export passes rejectUnparsable so a
// broken meta fails before any write instead of being silently restamped.
export const readStoredMeta = async (
	page: PageLocation,
	artboardId: string,
	{ rejectUnparsable = false }: { rejectUnparsable?: boolean } = {},
): Promise<ArtboardMeta | undefined> => {
	const metaFile = workspaceLayoutFile(
		page.workspaceRoot,
		artboardMetaPathSegments(page.pageId, artboardId),
	);
	const text = await readUtf8IfExists(metaFile);
	if (text === undefined) {
		return undefined;
	}
	let meta: ArtboardMeta;
	try {
		meta = parseMetaFromJsonText(text, page.pageId);
	} catch (error: unknown) {
		if (isBenignMetaParseError(error)) {
			if (rejectUnparsable) {
				throw new CorruptMetaError({ pageId: page.pageId, artboardId }, { cause: error });
			}
			// ponytail: logs on every read of a corrupt meta (each list, refresh or read); upgrade
			// path: log once per path and mtime.
			logStderr(
				`${metaFile.relativePath} read`,
				error instanceof Error ? (error.cause ?? error) : error,
			);
			return undefined;
		}
		return throwDiskError(error);
	}
	if (meta.id !== artboardId) {
		throw new CorruptMetaError({ pageId: page.pageId, artboardId });
	}
	return meta;
};

export const requireArtboardHtml = async (
	page: PageLocation,
	artboardId: string,
): Promise<string> => {
	const html = await readUtf8IfExists(
		workspaceLayoutFile(page.workspaceRoot, artboardHtmlPathSegments(page.pageId, artboardId)),
	);
	if (html === undefined) {
		throw new ArtboardNotFoundError(artboardId);
	}
	return html;
};

/** The one checked read of an artboard's HTML: owned dirs, the file, then its exact-case name. */
export const readExactArtboardHtml = async (
	page: PageLocation,
	artboardId: unknown,
): Promise<{ artboardId: string; html: string }> => {
	const resolvedId = parseArtboardId(artboardId);
	await assertLayoutDirsOwned(page);
	// Read first: a missing file (or artboards dir) is ArtboardNotFoundError, never a readdir
	// DiskError. Then the name: on a case-insensitive disk `HERO` reads hero.html.
	const html = await requireArtboardHtml(page, resolvedId);
	await requireExactHtmlFileName(page, resolvedId);
	return { artboardId: resolvedId, html };
};

export const requireActiveManifest = (manifest: ArtboardManifest | undefined): ArtboardManifest => {
	if (manifest === undefined || manifest.activeArtboardId.length === 0) {
		throw new ArtboardNotFoundError('');
	}
	return manifest;
};

// TODO(1.0): remove .cursor-design migration
export const LEGACY_DESIGN_DIR = '.cursor-design';

// Moves the pre-rename design folder to VIBEBOARD_DIR; never over an existing one ('both').
export const migrateLegacyDesignDir = async (
	workspaceRoot: string,
): Promise<'moved' | 'both' | 'none'> => {
	const legacyPath = join(workspaceRoot, LEGACY_DESIGN_DIR);
	if ((await lstatOrUndefined(legacyPath)) === undefined) {
		return 'none';
	}
	const currentPath = join(workspaceRoot, VIBEBOARD_DIR);
	if ((await lstatOrUndefined(currentPath)) !== undefined) {
		return 'both';
	}
	await rename(legacyPath, currentPath);
	return 'moved';
};
