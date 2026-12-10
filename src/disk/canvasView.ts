import { readdir } from 'node:fs/promises';

import { type CanvasFrame, resolveCanvasFrames } from './canvasLayout';
import { effectiveArtboardMeta } from './effectiveMeta';
import {
	CorruptCanvasError,
	CorruptMetaError,
	DiskError,
	UnsupportedCanvasVersionError,
	logStderr,
	throwDiskError,
} from './errors';
import { type HandoffCompare, compareCanvasHandoff } from './handoff';
import { hashHtml } from './hash';
import {
	DEFAULT_ARTBOARD_TITLE,
	artboardHtmlPathSegments,
	artboardMetaPathSegments,
	artboardsDirSegments,
} from './layout';
import {
	type PageLocation,
	assertLayoutDirsOwned,
	layoutEntryKind,
	readCanvasLayoutFile,
	readFrameHeightsFile,
	readManifestFile,
	readdirOrEmpty,
	readStoredMeta,
	readUtf8IfExists,
	workspaceJoin,
	workspaceLayoutFile,
} from './layoutFs';
import {
	type ActiveSetBy,
	type ArtboardManifest,
	type ArtboardMeta,
	effectiveActiveSetBy,
	isArtboardId,
} from './parse';

export type ListArtboardsArgs = {
	page: PageLocation;
};

// One entry per frame: the stage layout, then the file facts (14e). height: the panel's measured
// hint (13f1), absent when unmeasured; size and hash: UTF-16 units and hashHtml of the disk HTML,
// as read_artboard returns them (13d).
type ListedFrame = {
	artboardId: string;
	label: string;
	x: number;
	y: number;
	width: number;
	group?: string;
	height?: number;
	title: string;
	size: number;
	hash: string;
	generation?: number;
};

export type ListArtboardsResult = {
	activeArtboardId: string;
	// Who set activeArtboardId last (effectiveActiveSetBy); null when none is active (13f2).
	activeSetBy: ActiveSetBy | null;
	frames: ListedFrame[];
};

export type CanvasViewFrame = CanvasFrame & {
	generation: number;
	// hashHtml of the disk HTML as read (the panel's edit base); '' when it was not readable.
	hash: string;
	html: string;
	errorMessage?: string;
};

type CanvasViewHtmlReadError = {
	artboardId: string;
	error: DiskError;
};

export type CanvasView = {
	activeArtboardId: string;
	frames: CanvasViewFrame[];
	// Panel badge: frames changed, added, removed, or unreadable since the last export.
	handoffStale: boolean;
	layoutErrorMessage?: string;
	htmlReadErrors?: CanvasViewHtmlReadError[];
};

export type ReadCanvasViewArgs = {
	page: PageLocation;
};

const FRAME_READ_ERROR_MESSAGE =
	"Could not read this frame's file. Check the Output panel: Vibeboard.";

type ScannedArtboard = {
	artboardId: string;
	title: string;
	generation?: number;
	html: string;
	errorMessage?: string;
	htmlReadError?: DiskError;
};

export type ScannedArtboards = {
	activeArtboardId: string;
	artboards: ScannedArtboard[];
	artboardsDirMissing: boolean;
	manifest?: ArtboardManifest;
};

const pushUnreadableMeta = ({
	artboards,
	candidateId,
	html,
	errorMessage,
	htmlReadError,
}: {
	artboards: ScannedArtboard[];
	candidateId: string;
	html: string;
	errorMessage?: string;
	htmlReadError?: DiskError;
}): void => {
	const entry: ScannedArtboard = {
		artboardId: candidateId,
		title: '',
		html,
	};
	if (errorMessage !== undefined) {
		entry.errorMessage = errorMessage;
	}
	if (htmlReadError !== undefined) {
		entry.htmlReadError = htmlReadError;
	}
	artboards.push(entry);
};

export const scanArtboardFiles = async ({
	page,
	tolerateHtmlDiskError,
}: {
	page: PageLocation;
	tolerateHtmlDiskError: boolean;
}): Promise<ScannedArtboards> => {
	await assertLayoutDirsOwned(page);
	const artboardsDirectory = workspaceJoin(page.workspaceRoot, artboardsDirSegments(page.pageId));
	if ((await layoutEntryKind(artboardsDirectory)) === 'missing') {
		return { activeArtboardId: '', artboards: [], artboardsDirMissing: true };
	}

	let fileNames: string[];
	try {
		fileNames = await readdir(artboardsDirectory, { encoding: 'utf8' });
	} catch (error: unknown) {
		return throwDiskError(error);
	}

	const manifest = await readManifestFile(page);
	const activeArtboardId = manifest?.activeArtboardId ?? '';
	const artboards: ScannedArtboard[] = [];
	for (const fileName of fileNames) {
		if (!fileName.endsWith('.html')) {
			continue;
		}
		const candidateId = fileName.slice(0, -'.html'.length);
		if (!isArtboardId(candidateId)) {
			continue;
		}

		const htmlLayout = workspaceLayoutFile(
			page.workspaceRoot,
			artboardHtmlPathSegments(page.pageId, candidateId),
		);
		if ((await layoutEntryKind(htmlLayout.filePath)) !== 'file') {
			continue;
		}

		let html: string | undefined;
		let htmlErrorMessage: string | undefined;
		let htmlReadError: DiskError | undefined;
		try {
			html = await readUtf8IfExists(htmlLayout);
		} catch (error: unknown) {
			if (tolerateHtmlDiskError && error instanceof DiskError) {
				html = '';
				htmlErrorMessage = FRAME_READ_ERROR_MESSAGE;
				htmlReadError = error;
			} else {
				throw error;
			}
		}
		if (html === undefined) {
			continue;
		}

		let storedMeta: ArtboardMeta | undefined;
		try {
			storedMeta = await readStoredMeta(page, candidateId);
		} catch (error: unknown) {
			if (error instanceof DiskError || error instanceof CorruptMetaError) {
				// ponytail: a symlinked or foreign-id meta lists the artboard without a generation
				// instead of failing the list; read_artboard still errors on it (a corrupt meta reads
				// as defaults and never gets here). Upgrade path: carry the meta error on the entry.
				logStderr(
					`${artboardMetaPathSegments(page.pageId, candidateId).join('/')} read`,
					error.cause ?? error,
				);
				pushUnreadableMeta({
					artboards,
					candidateId,
					html,
					errorMessage: htmlErrorMessage,
					htmlReadError,
				});
				continue;
			}
			throw error;
		}

		if (htmlErrorMessage !== undefined) {
			const entry: ScannedArtboard = {
				artboardId: candidateId,
				title: storedMeta?.title ?? '',
				html,
				errorMessage: htmlErrorMessage,
			};
			if (storedMeta !== undefined) {
				entry.generation = storedMeta.generation;
			}
			if (htmlReadError !== undefined) {
				entry.htmlReadError = htmlReadError;
			}
			artboards.push(entry);
			continue;
		}

		const effective = effectiveArtboardMeta({
			html,
			meta: storedMeta,
			artboardId: candidateId,
		});
		artboards.push({
			artboardId: candidateId,
			title: effective.title,
			generation: effective.generation,
			html,
		});
	}
	artboards.sort((left, right) => left.artboardId.localeCompare(right.artboardId));
	const scanned: ScannedArtboards = { activeArtboardId, artboards, artboardsDirMissing: false };
	if (manifest !== undefined) {
		scanned.manifest = manifest;
	}
	return scanned;
};

// Placement's listing (13f1): each artboard id with the title listArtboards reports, in its order,
// reading only the folder and the metas (never HTML or canvas.json), so it fits under the lock.
export const scanArtboardTitles = async (
	page: PageLocation,
): Promise<{ artboardId: string; title: string }[]> => {
	await assertLayoutDirsOwned(page);
	const fileNames = await readdirOrEmpty(
		workspaceJoin(page.workspaceRoot, artboardsDirSegments(page.pageId)),
	);
	const artboards: { artboardId: string; title: string }[] = [];
	for (const fileName of fileNames) {
		const artboardId = fileName.slice(0, -'.html'.length);
		if (
			!fileName.endsWith('.html') ||
			!isArtboardId(artboardId) ||
			(await layoutEntryKind(
				workspaceJoin(page.workspaceRoot, artboardHtmlPathSegments(page.pageId, artboardId)),
			)) !== 'file'
		) {
			continue;
		}
		let title: string;
		try {
			title = (await readStoredMeta(page, artboardId))?.title ?? DEFAULT_ARTBOARD_TITLE;
		} catch (error: unknown) {
			if (error instanceof DiskError || error instanceof CorruptMetaError) {
				// As scanArtboardFiles: an unreadable meta lists with no title.
				title = '';
			} else {
				throw error;
			}
		}
		artboards.push({ artboardId, title });
	}
	return artboards.sort((left, right) => left.artboardId.localeCompare(right.artboardId));
};

// hashHtml of the disk HTML as read, never the stored meta hash (its hex case is as written);
// undefined when the file was not readable.
const scannedHashes = (scanned: ScannedArtboards): Map<string, string | undefined> =>
	new Map(
		scanned.artboards.map(({ artboardId, html, errorMessage }) => [
			artboardId,
			errorMessage === undefined ? hashHtml(html) : undefined,
		]),
	);

// An unreadable frame has no hash, so it counts as changed (fail closed).
export const compareScannedHandoff = (
	scanned: ScannedArtboards,
	hashes: ReadonlyMap<string, string | undefined> = scannedHashes(scanned),
): HandoffCompare =>
	compareCanvasHandoff({
		lastExport: scanned.manifest?.lastExport,
		frames: scanned.artboards.map(({ artboardId }) => ({
			artboardId,
			hash: hashes.get(artboardId),
		})),
	});

const resolveLayoutOrEmpty = async (
	page: PageLocation,
): Promise<{ stored: CanvasFrame[]; layoutErrorMessage?: string }> => {
	try {
		return { stored: (await readCanvasLayoutFile(page)).frames };
	} catch (error: unknown) {
		if (error instanceof CorruptCanvasError || error instanceof UnsupportedCanvasVersionError) {
			return { stored: [], layoutErrorMessage: error.message };
		}
		throw error;
	}
};

export const listArtboards = async ({ page }: ListArtboardsArgs): Promise<ListArtboardsResult> => {
	const scanned = await scanArtboardFiles({ page, tolerateHtmlDiskError: false });
	if (scanned.artboardsDirMissing) {
		return { activeArtboardId: '', activeSetBy: null, frames: [] };
	}
	const layout = await readCanvasLayoutFile(page);
	const heights = await readFrameHeightsFile(page);
	const byId = new Map(scanned.artboards.map((entry) => [entry.artboardId, entry]));
	// resolveCanvasFrames yields exactly one frame per scanned artboard.
	const frames = resolveCanvasFrames({
		stored: layout.frames,
		artboards: scanned.artboards.map(({ artboardId, title }) => ({ artboardId, title })),
	}).map(({ id, label, x, y, width, group }): ListedFrame => {
		const scannedFrame = byId.get(id);
		const html = scannedFrame?.html ?? '';
		const height = heights.get(id);
		// Key order is the contract's: layout, then file facts.
		return {
			artboardId: id,
			label,
			x,
			y,
			width,
			...(group === undefined ? {} : { group }),
			...(height === undefined ? {} : { height }),
			title: scannedFrame?.title ?? '',
			size: html.length,
			hash: hashHtml(html),
			...(scannedFrame?.generation === undefined ? {} : { generation: scannedFrame.generation }),
		};
	});
	return {
		activeArtboardId: scanned.activeArtboardId,
		activeSetBy: effectiveActiveSetBy(scanned.manifest),
		frames,
	};
};

export const readCanvasView = async ({ page }: ReadCanvasViewArgs): Promise<CanvasView> => {
	const scanned = await scanArtboardFiles({ page, tolerateHtmlDiskError: true });
	if (scanned.artboardsDirMissing) {
		return { activeArtboardId: '', frames: [], handoffStale: false };
	}
	const { stored, layoutErrorMessage } = await resolveLayoutOrEmpty(page);
	const byId = new Map(scanned.artboards.map((entry) => [entry.artboardId, entry]));
	const hashes = scannedHashes(scanned);
	const htmlReadErrors: CanvasViewHtmlReadError[] = [];
	const frames = resolveCanvasFrames({
		stored,
		artboards: scanned.artboards.map(({ artboardId, title }) => ({ artboardId, title })),
	}).map((frame) => {
		const scannedFrame = byId.get(frame.id);
		const viewFrame: CanvasViewFrame = {
			...frame,
			generation: scannedFrame?.generation ?? 0,
			hash: hashes.get(frame.id) ?? '',
			html: scannedFrame?.html ?? '',
		};
		if (scannedFrame?.errorMessage !== undefined) {
			viewFrame.errorMessage = scannedFrame.errorMessage;
		}
		if (scannedFrame?.htmlReadError !== undefined) {
			htmlReadErrors.push({ artboardId: frame.id, error: scannedFrame.htmlReadError });
		}
		return viewFrame;
	});
	const view: CanvasView = {
		activeArtboardId: scanned.activeArtboardId,
		frames,
		// Never exported compares as not stale; an emptied canvas keeps the badge off.
		handoffStale: frames.length > 0 && compareScannedHandoff(scanned, hashes).stale,
	};
	if (layoutErrorMessage !== undefined) {
		view.layoutErrorMessage = layoutErrorMessage;
	}
	if (htmlReadErrors.length > 0) {
		view.htmlReadErrors = htmlReadErrors;
	}
	return view;
};
