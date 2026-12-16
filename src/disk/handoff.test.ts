import assert from 'node:assert/strict';
import {
	access,
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rm,
	symlink,
	writeFile,
	chmod,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, expect, test, vi } from 'vite-plus/test';

import { createArtboard, placeFrame, setActiveArtboard, updateArtboard } from './artboardFs';
import { assetReferences } from './assetReferences';
import { readAssetBytes } from './assets';
import { serializeCanvasLayout } from './canvasLayout';
import {
	CorruptCanvasError,
	CorruptManifestError,
	CorruptMetaError,
	DiskError,
	NoArtboardsToExportError,
} from './errors';
import { readCanvasView } from './canvasView';
import { exportArtboard } from './exportFs';
import { assignGroupFolders, buildCanvasImplementMarkdown, compareCanvasHandoff } from './handoff';
import { hashHtml } from './hash';
import {
	FIRST_PAGE_ID,
	CANVAS_PREVIEW_FILE,
	CANVAS_SCHEMA_VERSION,
	IMPLEMENT_FILE,
	TOKENS_FILE,
	artboardHtmlPathSegments,
	artboardMetaPathSegments,
	artboardsDirSegments,
	canvasPathSegments,
	commentsPathSegments,
	handoffDirSegments,
	handoffRootSegments,
	manifestPathSegments,
	projectPathSegments,
	workspaceTokensPathSegments,
} from './layout';
import { resolveOpenPage } from './openPage';
import {
	type ArtboardManifest,
	type ArtboardMeta,
	type LastExport,
	parseManifest,
	parseMeta,
	serializeManifest,
	serializeMeta,
} from './parse';
import { withWorkspaceLock } from './workspaceLock';

// A spy on the asset read, to prove one read per distinct name per export.
vi.mock('./assets', async (importOriginal) => {
	const original = await importOriginal<typeof import('./assets')>();
	return { ...original, readAssetBytes: vi.fn(original.readAssetBytes) };
});

// A spy on the reference parse, to prove one parse per frame per export (F-602).
vi.mock('./assetReferences', async (importOriginal) => {
	const original = await importOriginal<typeof import('./assetReferences')>();
	return { ...original, assetReferences: vi.fn(original.assetReferences) };
});

const tempRoots: string[] = [];

const makeTempRoot = async (): Promise<string> => {
	const workspaceRoot = await mkdtemp(join(tmpdir(), 'vibeboard-handoff-'));
	tempRoots.push(workspaceRoot);
	await resolveOpenPage({ workspaceRoot, createIfFresh: true });
	return workspaceRoot;
};

afterEach(async () => {
	await Promise.all(
		tempRoots.splice(0).map((workspaceRoot) => rm(workspaceRoot, { recursive: true, force: true })),
	);
});

const FIXED_NOW = new Date('2026-09-11T17:39:00.123Z');
const FIXED_EXPORT_ID = 'canvas-20260911T173900123Z';
const LATER_NOW = new Date('2026-09-11T17:40:00.456Z');
const HERO_HTML = '<p>hero</p>';

const FRAME_HTML: Record<string, string> = {
	a: '<!DOCTYPE html><html><head><title>a</title></head><body>"a" &amp;</body></html>',
	b: '<p>b</p>',
	c: '',
	d: '<script>console.log("</script>")</script>',
};

const readManifestJson = async (workspaceRoot: string): Promise<ArtboardManifest> =>
	parseManifest(
		JSON.parse(
			await readFile(join(workspaceRoot, ...manifestPathSegments(FIRST_PAGE_ID)), 'utf8'),
		) as unknown,
		FIRST_PAGE_ID,
	);

const createFrame = async (workspaceRoot: string, artboardId: string, html: string) =>
	createArtboard({
		page: { workspaceRoot, pageId: FIRST_PAGE_ID },
		artboardId,
		html,
		writeEnsurePanelMarker: false,
	});

// The panel badge's rule (compareScannedHandoff), the one export_artboard's reuse checks.
const isStale = async (workspaceRoot: string): Promise<boolean> =>
	(await readCanvasView({ page: { workspaceRoot, pageId: FIRST_PAGE_ID } })).handoffStale;

const writeCanvas = async (
	workspaceRoot: string,
	frames: { id: string; label: string; x: number; y: number; width: number; group?: string }[],
): Promise<void> => {
	await writeFile(
		join(workspaceRoot, ...canvasPathSegments(FIRST_PAGE_ID)),
		serializeCanvasLayout({ version: CANVAS_SCHEMA_VERSION, frames }),
		'utf8',
	);
};

// a, b in Desktop; c with a row and no group; d auto-placed. Active ends on d (last created).
const createFourFrameCanvas = async (
	workspaceRoot: string,
	{ withCanvas }: { withCanvas: boolean } = { withCanvas: true },
): Promise<void> => {
	for (const id of ['a', 'b', 'c', 'd']) {
		await createFrame(workspaceRoot, id, FRAME_HTML[id] ?? '');
	}
	if (withCanvas) {
		await writeCanvas(workspaceRoot, [
			{ id: 'a', label: 'A', x: 0, y: 0, width: 1280, group: 'Desktop' },
			{ id: 'b', label: 'B', x: 1304, y: 0, width: 1280, group: 'Desktop' },
			{ id: 'c', label: 'C', x: 0, y: 1000, width: 390 },
		]);
	}
};

const listTree = async (dir: string, prefix = ''): Promise<string[]> => {
	const entries = await readdir(dir, { withFileTypes: true });
	const files: string[] = [];
	for (const entry of entries) {
		const relative = `${prefix}${entry.name}`;
		if (entry.isDirectory()) {
			files.push(...(await listTree(join(dir, entry.name), `${relative}/`)));
		} else {
			files.push(relative);
		}
	}
	return files.sort();
};

const handoffLeaves = async (workspaceRoot: string): Promise<string[]> => {
	try {
		return await readdir(join(workspaceRoot, ...handoffRootSegments));
	} catch {
		return [];
	}
};

const scrubHandoffSnapshot = ({ text, exportId }: { text: string; exportId: string }): string => {
	const prefixes = [...new Set([tmpdir(), '/var/folders/', '/tmp/'])].sort(
		(left, right) => right.length - left.length,
	);
	let scrubbed = text;
	for (const prefix of prefixes) {
		scrubbed = scrubbed.split(prefix).join('<tmp>');
	}
	return scrubbed
		.split(exportId)
		.join('<exportId>')
		.replaceAll(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g, '<exportedAt>');
};

const lastExportOf = (
	frames: { artboardId: string; artboardHash: string }[] | undefined,
	legacy = { artboardId: 'a', artboardHash: hashHtml('<p>a</p>') },
): LastExport => {
	const lastExport: LastExport = {
		exportId: 'canvas-x',
		...legacy,
		exportedAt: FIXED_NOW.toISOString(),
	};
	if (frames !== undefined) {
		lastExport.frames = frames;
	}
	return lastExport;
};

const spyStderr = () => vi.spyOn(process.stderr, 'write').mockReturnValue(true);

const readFailedLines = (stderr: ReturnType<typeof spyStderr>, fileName: string): number =>
	stderr.mock.calls.filter(([line]) => String(line).includes(`${fileName} read failed`)).length;

test('assignGroupFolders slugs, caps, falls back, reserves ungrouped, and suffixes', () => {
	const folders = assignGroupFolders([
		{ id: 'f1', group: 'Desktop' },
		{ id: 'f2', group: 'desktop' },
		{ id: 'f3', group: 'Desktop' },
		{ id: 'f4' },
		{ id: 'f5', group: 'Ungrouped' },
		{ id: 'f6', group: '  --Mobile / Tablet!!--  ' },
		{ id: 'f7', group: '   ' },
		{ id: 'f8', group: '!!!' },
		{ id: 'f9', group: `${'x'.repeat(63)} y` },
		{ id: 'f10', group: 'Desktop!' },
	]);
	assert.deepEqual(Object.fromEntries(folders), {
		f1: 'desktop',
		f2: 'desktop-2',
		f3: 'desktop',
		f4: 'ungrouped',
		f5: 'ungrouped-2',
		f6: 'mobile-tablet',
		f7: 'group',
		f8: 'group-2',
		f9: 'x'.repeat(63),
		f10: 'desktop-3',
	});
});

test('assignGroupFolders does not reserve ungrouped when every frame has a group', () => {
	assert.deepEqual(Object.fromEntries(assignGroupFolders([{ id: 'a', group: 'Ungrouped' }])), {
		a: 'ungrouped',
	});
});

test('buildCanvasImplementMarkdown orders sections and frames, collapses newlines, lists paths', () => {
	const hash = hashHtml('x');
	const markdown = buildCanvasImplementMarkdown({
		exportId: 'canvas-1',
		exportedAt: FIXED_NOW.toISOString(),
		pageId: FIRST_PAGE_ID,
		pageTitle: 'Check\nout',
		frames: [
			{ id: 'c', label: 'Card\r\nAlt', width: 390, folder: 'ungrouped', artboardHash: hash },
			{
				id: 'a',
				label: 'A',
				width: 1280,
				group: 'Desk\ntop',
				folder: 'desk-top',
				artboardHash: hash,
			},
			{ id: 'd', label: 'D', width: 1280, folder: 'ungrouped', artboardHash: hash },
			{
				id: 'b',
				label: 'B',
				width: 1280,
				group: 'Desk\ntop',
				folder: 'desk-top',
				artboardHash: hash,
			},
		],
	});
	assert.match(
		markdown,
		/^# Implement this canvas\n\nexportId: canvas-1\nexportedAt: \S+\npage: page-1\npageTitle: Check out\nframes: 4\n/,
	);
	const headings = markdown.split('\n').filter((line) => line.startsWith('### '));
	assert.deepEqual(headings, ['### (no group) (`ungrouped/`)', '### Desk top (`desk-top/`)']);
	const frameLines = markdown.split('\n').filter((line) => / - id `/.test(line));
	assert.deepEqual(frameLines, [
		`- Card Alt - id \`c\`, width 390, hash \`${hash}\`, file \`ungrouped/c/index.html\``,
		`- D - id \`d\`, width 1280, hash \`${hash}\`, file \`ungrouped/d/index.html\``,
		`- A - id \`a\`, width 1280, hash \`${hash}\`, file \`desk-top/a/index.html\``,
		`- B - id \`b\`, width 1280, hash \`${hash}\`, file \`desk-top/b/index.html\``,
	]);
	assert.ok(markdown.includes('- `<folder>/<id>/index.html` - one complete document per frame'));
	// Each frame's file is listed once, in Frames.
	assert.equal(markdown.split('desk-top/a/index.html').length - 1, 1);
	assert.ok(markdown.includes('- canvas.html - view-only preview'));
	const instructionsStart = markdown.indexOf('## Instructions\n');
	assert.ok(instructionsStart >= 0);
	assert.equal(
		markdown.slice(instructionsStart),
		[
			'## Instructions',
			'',
			'1. Call `export_artboard({ pageId: "page-1" })` before implementing: it returns this export when nothing changed and writes a new one when the design changed.',
			"2. If MCP is unavailable, compare each frame's `hash` above with `.vibeboard/pages/page-1/artboards/<id>.meta.json` `hash`, and the frame list with `.vibeboard/pages/page-1/artboards/*.html`. On any difference, re-export, or ask the user to run **Export Handoff**.",
			'3. Implement each frame from its own `index.html` (HTML+CSS+JS inline), not from screenshots or `canvas.html`.',
			"4. Each frame is a complete design at its `width`. Frames that show one page at different widths (usually one `group`) are variants: build one responsive page matching each at its width, combining their styles with media queries, not pasting each frame's CSS and JS side by side; keep their classes and JS behavior. Unsure which frames are variants: ask the user. A frame with no narrow variant should still adapt to small screens in the app. Never hard-code a frame's width on `body`.",
			"5. Target the user's app entry files. Never copy `.vibeboard/` into the app.",
			'6. Keep semantic structure, classes, and behavior.',
			"7. Each frame's `assets/...` files are copied into `<folder>/<id>/assets/` next to its `index.html`. Copy those files (not the `.vibeboard/` folder) into the app's own assets. A reference with no file there was missing or refused in `.vibeboard/assets/`.",
			"8. System fonts, inline icons and placeholder boxes are there only because of the design sandbox: use the project's real fonts, images and icons.",
			'',
		].join('\n'),
	);
	assert.ok(!markdown.includes('Never merge their CSS or JS'));
	expect(scrubHandoffSnapshot({ text: markdown, exportId: 'canvas-1' })).toMatchSnapshot();
});

test('compareCanvasHandoff covers never exported, unchanged, changed, added, removed, unreadable, order', () => {
	const hashA = hashHtml('<p>a</p>');
	const hashB = hashHtml('<p>b</p>');
	const recorded = lastExportOf([
		{ artboardId: 'a', artboardHash: hashA },
		{ artboardId: 'b', artboardHash: hashB },
	]);
	const current = [
		{ artboardId: 'a', hash: hashA },
		{ artboardId: 'b', hash: hashB },
	];
	assert.deepEqual(compareCanvasHandoff({ lastExport: undefined, frames: current }), {
		exported: false,
		stale: false,
	});
	assert.deepEqual(compareCanvasHandoff({ lastExport: recorded, frames: current }), {
		exported: true,
		stale: false,
	});
	const [first, second] = current;
	assert.ok(first && second);
	const staleOf = (frames: { artboardId: string; hash: string | undefined }[]): boolean =>
		compareCanvasHandoff({ lastExport: recorded, frames }).stale;
	assert.equal(staleOf([...current].reverse()), false);
	assert.equal(
		staleOf([{ artboardId: 'a', hash: hashA.toUpperCase().replace('SHA256:', 'sha256:') }, second]),
		false,
	);
	assert.equal(staleOf([{ artboardId: 'a', hash: hashHtml('changed') }, second]), true);
	assert.equal(staleOf([...current, { artboardId: 'c', hash: hashA }]), true);
	assert.equal(staleOf([first]), true);
	assert.equal(staleOf([{ artboardId: 'a', hash: undefined }, second]), true);
	assert.equal(staleOf([first, { artboardId: 'c', hash: hashB }]), true);
});

test('compareCanvasHandoff treats legacy lastExport as a one-frame set', () => {
	const hashA = hashHtml('<p>a</p>');
	const legacy = lastExportOf(undefined, { artboardId: 'a', artboardHash: hashA });
	const staleOf = (frames: { artboardId: string; hash: string | undefined }[]): boolean =>
		compareCanvasHandoff({ lastExport: legacy, frames }).stale;
	assert.equal(staleOf([{ artboardId: 'a', hash: hashA }]), false);
	assert.equal(staleOf([{ artboardId: 'a', hash: hashHtml('changed') }]), true);
	assert.equal(
		staleOf([
			{ artboardId: 'a', hash: hashA },
			{ artboardId: 'b', hash: hashA },
		]),
		true,
	);
});

test('canvas export writes one tree, pristine frames, and lastExport.frames', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFourFrameCanvas(workspaceRoot);
	const beforeManifest = await readManifestJson(workspaceRoot);
	const projectPath = join(workspaceRoot, ...projectPathSegments);
	const project = JSON.parse(await readFile(projectPath, 'utf8')) as {
		pages: { id: string; title: string }[];
	};
	await writeFile(
		projectPath,
		JSON.stringify({ ...project, pages: [{ id: FIRST_PAGE_ID, title: 'Checkout' }] }),
	);
	const exported = await exportArtboard({
		page: { workspaceRoot, pageId: FIRST_PAGE_ID },
		now: FIXED_NOW,
	});
	assert.equal(exported.exportId, FIXED_EXPORT_ID);
	assert.equal(exported.exportedAt, FIXED_NOW.toISOString());
	assert.equal(exported.handoffPath, handoffDirSegments(FIXED_EXPORT_ID).join('/'));
	// Pages: the handoff stays at the root, lastExport lands in the open page's manifest, and
	// IMPLEMENT.md's MCP-unavailable step names the page's artboards folder.
	assert.equal(exported.handoffPath, `.vibeboard/handoff/${FIXED_EXPORT_ID}`);
	const pageManifest = JSON.parse(
		await readFile(join(workspaceRoot, '.vibeboard/pages/page-1/manifest.json'), 'utf8'),
	) as { lastExport?: { exportId?: string } };
	assert.equal(pageManifest.lastExport?.exportId, FIXED_EXPORT_ID);
	const implementText = await readFile(
		join(workspaceRoot, '.vibeboard/handoff', FIXED_EXPORT_ID, IMPLEMENT_FILE),
		'utf8',
	);
	assert.ok(
		implementText.includes(
			'`.vibeboard/pages/page-1/artboards/<id>.meta.json` `hash`, and the frame list with `.vibeboard/pages/page-1/artboards/*.html`',
		),
	);
	assert.ok(!implementText.includes('.vibeboard/artboards/'));
	assert.ok(
		implementText.includes(
			`exportedAt: ${FIXED_NOW.toISOString()}\npage: page-1\npageTitle: Checkout\n`,
		),
	);

	const leafDir = join(workspaceRoot, ...handoffDirSegments(FIXED_EXPORT_ID));
	assert.deepEqual(
		await listTree(leafDir),
		[
			CANVAS_PREVIEW_FILE,
			IMPLEMENT_FILE,
			TOKENS_FILE,
			'desktop/a/index.html',
			'desktop/b/index.html',
			'ungrouped/c/index.html',
			'ungrouped/d/index.html',
		].sort(),
	);
	const expectedPaths: Record<string, string> = {
		a: 'desktop/a/index.html',
		b: 'desktop/b/index.html',
		c: 'ungrouped/c/index.html',
		d: 'ungrouped/d/index.html',
	};
	for (const [id, path] of Object.entries(expectedPaths)) {
		const exportedHtml = await readFile(join(leafDir, path), 'utf8');
		const diskHtml = await readFile(
			join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, id)),
			'utf8',
		);
		assert.equal(exportedHtml, diskHtml);
		assert.equal(exportedHtml, FRAME_HTML[id]);
		assert.ok(!exportedHtml.includes('data-cd-'));
		assert.ok(!exportedHtml.includes('cd:frame-'));
	}
	for (const file of [IMPLEMENT_FILE, TOKENS_FILE]) {
		assert.ok(!(await readFile(join(leafDir, file), 'utf8')).includes('cd:frame-height'));
	}
	assert.ok(
		(await readFile(join(leafDir, CANVAS_PREVIEW_FILE), 'utf8')).includes('cd:frame-height'),
	);

	const expectedFrames = ['a', 'b', 'c', 'd'].map((id) => ({
		artboardId: id,
		artboardHash: hashHtml(FRAME_HTML[id] ?? ''),
	}));
	assert.deepEqual(
		exported.frames,
		expectedFrames.map((frame) => ({ ...frame, path: expectedPaths[frame.artboardId] })),
	);
	const manifest = await readManifestJson(workspaceRoot);
	assert.equal(manifest.activeArtboardId, beforeManifest.activeArtboardId);
	assert.equal(manifest.updatedAt, FIXED_NOW.toISOString());
	assert.deepEqual(manifest.lastExport, {
		exportId: FIXED_EXPORT_ID,
		artboardId: 'd',
		artboardHash: hashHtml(FRAME_HTML.d ?? ''),
		exportedAt: FIXED_NOW.toISOString(),
		frames: expectedFrames,
	});
	assert.deepEqual(JSON.parse(await readFile(join(leafDir, TOKENS_FILE), 'utf8')), {
		version: 1,
		tokens: {},
	});
});

test('legacy lastExport frame falls back to the first frame when active is not exported', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFourFrameCanvas(workspaceRoot);
	const existing = await readManifestJson(workspaceRoot);
	await writeFile(
		join(workspaceRoot, ...manifestPathSegments(FIRST_PAGE_ID)),
		serializeManifest({ ...existing, activeArtboardId: '' }),
	);
	await exportArtboard({ page: { workspaceRoot, pageId: FIRST_PAGE_ID }, now: FIXED_NOW });
	const manifest = await readManifestJson(workspaceRoot);
	assert.equal(manifest.lastExport?.artboardId, 'a');
	assert.equal(manifest.activeArtboardId, 'a');
});

test('export without canvas.json puts every frame under ungrouped', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFourFrameCanvas(workspaceRoot, { withCanvas: false });
	const exported = await exportArtboard({
		page: { workspaceRoot, pageId: FIRST_PAGE_ID },
		now: FIXED_NOW,
	});
	assert.deepEqual(
		await listTree(join(workspaceRoot, ...handoffDirSegments(exported.exportId))),
		[
			CANVAS_PREVIEW_FILE,
			IMPLEMENT_FILE,
			TOKENS_FILE,
			'ungrouped/a/index.html',
			'ungrouped/b/index.html',
			'ungrouped/c/index.html',
			'ungrouped/d/index.html',
		].sort(),
	);
});

test('export with a missing meta succeeds and creates that meta', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFourFrameCanvas(workspaceRoot);
	const metaPath = join(workspaceRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, 'd'));
	await rm(metaPath);
	await exportArtboard({ page: { workspaceRoot, pageId: FIRST_PAGE_ID }, now: FIXED_NOW });
	const meta = JSON.parse(await readFile(metaPath, 'utf8')) as Record<string, unknown>;
	assert.deepEqual(meta, {
		id: 'd',
		title: 'Frame',
		generation: 1,
		hash: hashHtml(FRAME_HTML.d ?? ''),
		viewport: '1280x800',
		updatedAt: FIXED_NOW.toISOString(),
	});
	assert.equal(await isStale(workspaceRoot), false);
});

test('export with no manifest creates it active on the legacy frame', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFourFrameCanvas(workspaceRoot);
	await rm(join(workspaceRoot, ...manifestPathSegments(FIRST_PAGE_ID)));
	await exportArtboard({ page: { workspaceRoot, pageId: FIRST_PAGE_ID }, now: FIXED_NOW });
	const manifest = await readManifestJson(workspaceRoot);
	assert.equal(manifest.activeArtboardId, 'a');
	assert.equal(manifest.lastExport?.artboardId, 'a');
	assert.equal(manifest.lastExport?.frames?.length, 4);
});

test('export titles the page by its default name when project.json has no entry for it', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFourFrameCanvas(workspaceRoot);
	await rm(join(workspaceRoot, ...projectPathSegments));
	const exported = await exportArtboard({
		page: { workspaceRoot, pageId: FIRST_PAGE_ID },
		now: FIXED_NOW,
	});
	const implementText = await readFile(
		join(workspaceRoot, ...handoffDirSegments(exported.exportId), IMPLEMENT_FILE),
		'utf8',
	);
	assert.ok(implementText.includes('\npage: page-1\npageTitle: Page 1\n'));
});

const STALE_HERO_HTML = '<p>hero edited</p>';
const HERO_LEAF_HTML = 'ungrouped/hero/index.html';

const readMetaFile = async (workspaceRoot: string, artboardId: string): Promise<ArtboardMeta> =>
	parseMeta(
		JSON.parse(
			await readFile(
				join(workspaceRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, artboardId)),
				'utf8',
			),
		) as unknown,
		FIRST_PAGE_ID,
	);

const writeMetaFile = async (workspaceRoot: string, meta: ArtboardMeta): Promise<void> => {
	await writeFile(
		join(workspaceRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, meta.id)),
		serializeMeta(meta),
	);
};

// hero's HTML edited directly, so its stored meta is stale and export refreshes it.
const createStaleHero = async (workspaceRoot: string): Promise<ArtboardMeta> => {
	await createFrame(workspaceRoot, 'hero', HERO_HTML);
	await writeFile(
		join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'hero')),
		STALE_HERO_HTML,
	);
	return readMetaFile(workspaceRoot, 'hero');
};

// Holds the lock while the export writes its leaf, checks the export left `targetPath` alone,
// then plays a locked writer (direct writes; the lock is not re-entrant) and awaits the export.
// An in-lock failure is reported before the export's own error. The 5 s leaf deadline cannot
// cause WORKSPACE_BUSY: the export's lock wait starts only after its leaf is written.
const exportAroundLockedWrite = async ({
	workspaceRoot,
	leafLastFile,
	targetPath,
	lockedWrite,
}: {
	workspaceRoot: string;
	leafLastFile: string;
	targetPath: string;
	lockedWrite: () => Promise<void>;
}): Promise<void> => {
	const targetBefore = await readFile(targetPath, 'utf8');
	const leafLastPath = join(workspaceRoot, ...handoffDirSegments(FIXED_EXPORT_ID), leafLastFile);
	let exporting: Promise<unknown> = Promise.resolve();
	let exportSettled: Promise<unknown> = Promise.resolve();
	await withWorkspaceLock({
		workspaceRoot,
		operation: async () => {
			exporting = exportArtboard({
				page: { workspaceRoot, pageId: FIRST_PAGE_ID },
				now: FIXED_NOW,
			});
			// Handled at once, so an export that rejects while this still polls is never unhandled.
			exportSettled = exporting.catch(() => undefined);
			const deadline = Date.now() + 5000;
			while (
				!(await access(leafLastPath).then(
					() => true,
					() => false,
				))
			) {
				assert.ok(Date.now() < deadline, `${leafLastFile} was never written`);
				await sleep(5);
			}
			await sleep(50);
			assert.equal(await readFile(targetPath, 'utf8'), targetBefore);
			await lockedWrite();
		},
	}).finally(() => exportSettled);
	await exporting;
};

test('export keeps a locked HTML + meta write that lands before its tail', async () => {
	const workspaceRoot = await makeTempRoot();
	const storedMeta = await createStaleHero(workspaceRoot);
	// Same hash and generation as the scanned meta, so only the HTML re-read can tell.
	const lockedMeta = { ...storedMeta, updatedAt: '2026-09-11T18:00:00.000Z' };
	await exportAroundLockedWrite({
		workspaceRoot,
		leafLastFile: HERO_LEAF_HTML,
		targetPath: join(workspaceRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, 'hero')),
		lockedWrite: async () => {
			await writeFile(
				join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'hero')),
				HERO_HTML,
			);
			await writeMetaFile(workspaceRoot, lockedMeta);
		},
	});
	assert.deepEqual(await readMetaFile(workspaceRoot, 'hero'), lockedMeta);
});

test('export keeps a locked meta-only write that lands before its tail', async () => {
	const workspaceRoot = await makeTempRoot();
	const storedMeta = await createStaleHero(workspaceRoot);
	const lockedMeta = {
		...storedMeta,
		title: 'Renamed',
		hash: hashHtml(STALE_HERO_HTML),
		generation: storedMeta.generation + 1,
	};
	await exportAroundLockedWrite({
		workspaceRoot,
		leafLastFile: HERO_LEAF_HTML,
		targetPath: join(workspaceRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, 'hero')),
		lockedWrite: async () => writeMetaFile(workspaceRoot, lockedMeta),
	});
	assert.deepEqual(await readMetaFile(workspaceRoot, 'hero'), lockedMeta);
});

test('export keeps a meta that a locked write creates for a frame that had none', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFrame(workspaceRoot, 'hero', HERO_HTML);
	const lockedMeta = { ...(await readMetaFile(workspaceRoot, 'hero')), title: 'Renamed' };
	await rm(join(workspaceRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, 'hero')));
	await exportAroundLockedWrite({
		workspaceRoot,
		leafLastFile: HERO_LEAF_HTML,
		targetPath: join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'hero')),
		lockedWrite: async () => writeMetaFile(workspaceRoot, lockedMeta),
	});
	assert.deepEqual(await readMetaFile(workspaceRoot, 'hero'), lockedMeta);
});

test('export re-reads the manifest so a write before its tail keeps activeArtboardId', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFrame(workspaceRoot, 'hero', HERO_HTML);
	await createFrame(workspaceRoot, 'side', '<p>side</p>');
	const manifestPath = join(workspaceRoot, ...manifestPathSegments(FIRST_PAGE_ID));
	const scannedManifest = await readManifestJson(workspaceRoot);
	assert.equal(scannedManifest.activeArtboardId, 'side');
	const { lastExport: _dropped, ...withoutLastExport } = scannedManifest;
	await exportAroundLockedWrite({
		workspaceRoot,
		leafLastFile: 'ungrouped/side/index.html',
		targetPath: manifestPath,
		lockedWrite: async () =>
			writeFile(
				manifestPath,
				serializeManifest({ ...withoutLastExport, activeArtboardId: 'hero' }),
			),
	});
	const manifest = await readManifestJson(workspaceRoot);
	assert.equal(manifest.activeArtboardId, 'hero');
	assert.equal(manifest.lastExport?.exportId, FIXED_EXPORT_ID);
	assert.equal(manifest.lastExport?.artboardId, 'side');
	assert.equal(manifest.lastExport?.frames?.length, 2);
});

test('export reads every meta before any write, so a corrupt second meta writes nothing', async () => {
	const workspaceRoot = await makeTempRoot();
	await createStaleHero(workspaceRoot);
	await createFrame(workspaceRoot, 'side', '<p>side</p>');
	await writeFile(
		join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'side')),
		'<p>side edited</p>',
	);
	const heroMetaPath = join(workspaceRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, 'hero'));
	const manifestPath = join(workspaceRoot, ...manifestPathSegments(FIRST_PAGE_ID));
	const heroMetaBefore = await readFile(heroMetaPath, 'utf8');
	const manifestBefore = await readFile(manifestPath, 'utf8');
	await assert.rejects(
		exportAroundLockedWrite({
			workspaceRoot,
			leafLastFile: 'ungrouped/side/index.html',
			targetPath: heroMetaPath,
			lockedWrite: async () =>
				writeFile(
					join(workspaceRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, 'side')),
					'{ not json',
				),
		}),
		(error: unknown) => {
			assert.ok(error instanceof CorruptMetaError);
			assert.equal(error.code, 'CORRUPT_META');
			assert.equal(error.artboardId, 'side');
			return true;
		},
	);
	assert.equal(await readFile(heroMetaPath, 'utf8'), heroMetaBefore);
	assert.equal(await readFile(manifestPath, 'utf8'), manifestBefore);
});

test('export with no competing write refreshes a stale meta', async () => {
	const workspaceRoot = await makeTempRoot();
	const storedMeta = await createStaleHero(workspaceRoot);
	await exportArtboard({ page: { workspaceRoot, pageId: FIRST_PAGE_ID }, now: FIXED_NOW });
	assert.deepEqual(await readMetaFile(workspaceRoot, 'hero'), {
		...storedMeta,
		hash: hashHtml(STALE_HERO_HTML),
		generation: storedMeta.generation + 1,
		updatedAt: FIXED_NOW.toISOString(),
	});
});

test('read failures write no handoff leaf and keep their codes', async () => {
	const emptyRoot = await makeTempRoot();
	await mkdir(join(emptyRoot, ...artboardsDirSegments(FIRST_PAGE_ID)), { recursive: true });
	await assert.rejects(
		exportArtboard({ page: { workspaceRoot: emptyRoot, pageId: FIRST_PAGE_ID }, now: FIXED_NOW }),
		(error: unknown) => {
			assert.ok(error instanceof NoArtboardsToExportError);
			assert.equal(error.code, 'ARTBOARD_NOT_FOUND');
			assert.equal(
				error.message,
				'No artboards to export. Create an artboard first (your agent does this with `set_artboard`).',
			);
			return true;
		},
	);
	assert.deepEqual(await handoffLeaves(emptyRoot), []);

	const missingDirRoot = await makeTempRoot();
	await assert.rejects(
		exportArtboard({
			page: { workspaceRoot: missingDirRoot, pageId: FIRST_PAGE_ID },
			now: FIXED_NOW,
		}),
		(error: unknown) => error instanceof NoArtboardsToExportError,
	);

	const corruptCanvasRoot = await makeTempRoot();
	await createFourFrameCanvas(corruptCanvasRoot);
	await writeFile(
		join(corruptCanvasRoot, ...canvasPathSegments(FIRST_PAGE_ID)),
		'{ not json',
		'utf8',
	);
	await assert.rejects(
		exportArtboard({
			page: { workspaceRoot: corruptCanvasRoot, pageId: FIRST_PAGE_ID },
			now: FIXED_NOW,
		}),
		(error: unknown) => {
			assert.ok(error instanceof CorruptCanvasError);
			assert.equal(error.code, 'CORRUPT_CANVAS');
			return true;
		},
	);
	assert.deepEqual(await handoffLeaves(corruptCanvasRoot), []);

	const corruptMetaRoot = await makeTempRoot();
	await createFourFrameCanvas(corruptMetaRoot);
	const bMetaPath = join(corruptMetaRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, 'b'));
	const bMeta = JSON.parse(await readFile(bMetaPath, 'utf8')) as Record<string, unknown>;
	await writeFile(bMetaPath, JSON.stringify({ ...bMeta, id: 'other' }), 'utf8');
	const stderr = spyStderr();
	try {
		await assert.rejects(
			exportArtboard({
				page: { workspaceRoot: corruptMetaRoot, pageId: FIRST_PAGE_ID },
				now: FIXED_NOW,
			}),
			(error: unknown) => {
				assert.ok(error instanceof CorruptMetaError);
				assert.equal(error.code, 'CORRUPT_META');
				return true;
			},
		);
		// The scan logs the foreign id once before the strict read throws.
		assert.equal(readFailedLines(stderr, 'b.meta.json'), 1);
	} finally {
		stderr.mockRestore();
	}
	assert.deepEqual(await handoffLeaves(corruptMetaRoot), []);

	// `.` and `..` pass the id charset but would become `ungrouped/./` and `ungrouped/../`.
	for (const dotId of ['.', '..']) {
		const dotIdRoot = await makeTempRoot();
		await createFourFrameCanvas(dotIdRoot);
		await writeFile(
			join(dotIdRoot, ...artboardsDirSegments(FIRST_PAGE_ID), `${dotId}.html`),
			'<p>dot</p>',
			'utf8',
		);
		await assert.rejects(
			exportArtboard({ page: { workspaceRoot: dotIdRoot, pageId: FIRST_PAGE_ID }, now: FIXED_NOW }),
			(error: unknown) => {
				assert.ok(error instanceof DiskError);
				assert.equal(error.code, 'DISK_ERROR');
				assert.equal(
					error.message,
					`Artboard id "${dotId}" cannot be exported as a folder. Rename .vibeboard/pages/page-1/artboards/${dotId}.html.`,
				);
				return true;
			},
		);
		assert.deepEqual(await handoffLeaves(dotIdRoot), []);
	}
});

test('missing tokens writes stub; present tokens are copied byte-for-byte', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFrame(workspaceRoot, 'hero', HERO_HTML);
	const first = await exportArtboard({
		page: { workspaceRoot, pageId: FIRST_PAGE_ID },
		now: FIXED_NOW,
	});
	const stubTokens = await readFile(
		join(workspaceRoot, ...handoffDirSegments(first.exportId), TOKENS_FILE),
		'utf8',
	);
	assert.deepEqual(JSON.parse(stubTokens), { version: 1, tokens: {} });

	const tokensBytes = '{\n  "version": 1,\n  "tokens": { "color": " #fff " }\n}';
	await writeFile(join(workspaceRoot, ...workspaceTokensPathSegments), tokensBytes, 'utf8');
	const second = await exportArtboard({
		page: { workspaceRoot, pageId: FIRST_PAGE_ID },
		now: new Date('2026-09-11T17:40:00.000Z'),
	});
	assert.equal(
		await readFile(
			join(workspaceRoot, ...handoffDirSegments(second.exportId), TOKENS_FILE),
			'utf8',
		),
		tokensBytes,
	);
});

test('tokens.json that is not a regular file is authored DiskError', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFrame(workspaceRoot, 'hero', HERO_HTML);
	await mkdir(join(workspaceRoot, ...workspaceTokensPathSegments));
	await assert.rejects(
		exportArtboard({ page: { workspaceRoot, pageId: FIRST_PAGE_ID }, now: FIXED_NOW }),
		(error: unknown) => {
			assert.ok(error instanceof DiskError);
			assert.equal(
				error.message,
				`${workspaceTokensPathSegments.join('/')} must be a regular file (symlinks rejected).`,
			);
			return true;
		},
	);
	assert.deepEqual(await handoffLeaves(workspaceRoot), []);
});

test('export collision on an existing handoff dir is authored DiskError', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFrame(workspaceRoot, 'hero', HERO_HTML);
	await mkdir(join(workspaceRoot, ...handoffDirSegments(FIXED_EXPORT_ID)), { recursive: true });
	await assert.rejects(
		exportArtboard({ page: { workspaceRoot, pageId: FIRST_PAGE_ID }, now: FIXED_NOW }),
		(error: unknown) => {
			assert.ok(error instanceof DiskError);
			assert.equal(error.message, 'Handoff folder already exists. Retry export_artboard.');
			return true;
		},
	);
	assert.deepEqual(await readdir(join(workspaceRoot, ...handoffDirSegments(FIXED_EXPORT_ID))), []);
});

test('unparsable or invalid meta fails export with CORRUPT_META and writes nothing', async () => {
	const corruptMetas = ['{ not json', JSON.stringify({ id: 'b', title: 'B', generation: 0 })];
	for (const metaText of corruptMetas) {
		const workspaceRoot = await makeTempRoot();
		await createFourFrameCanvas(workspaceRoot);
		const bMetaPath = join(workspaceRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, 'b'));
		await writeFile(bMetaPath, metaText, 'utf8');
		const stderr = spyStderr();
		try {
			await assert.rejects(
				exportArtboard({ page: { workspaceRoot, pageId: FIRST_PAGE_ID }, now: FIXED_NOW }),
				(error: unknown) => {
					assert.ok(error instanceof CorruptMetaError);
					assert.equal(error.code, 'CORRUPT_META');
					assert.equal(error.artboardId, 'b');
					return true;
				},
			);
			// The scan's tolerant read logs once; the strict read that throws adds none.
			assert.equal(readFailedLines(stderr, 'b.meta.json'), 1);
		} finally {
			stderr.mockRestore();
		}
		assert.deepEqual(await handoffLeaves(workspaceRoot), []);
		assert.equal(await readFile(bMetaPath, 'utf8'), metaText);
	}
});

test('setActiveArtboard and updateArtboard preserve lastExport.frames byte-for-byte', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFourFrameCanvas(workspaceRoot);
	await exportArtboard({ page: { workspaceRoot, pageId: FIRST_PAGE_ID }, now: FIXED_NOW });
	const lastExportText = async (): Promise<string> =>
		JSON.stringify((await readManifestJson(workspaceRoot)).lastExport);
	const before = await lastExportText();
	await setActiveArtboard({
		page: { workspaceRoot, pageId: FIRST_PAGE_ID },
		artboardId: 'b',
		setBy: 'agent',
	});
	assert.equal(await lastExportText(), before);
	await updateArtboard({
		page: { workspaceRoot, pageId: FIRST_PAGE_ID },
		artboardId: 'a',
		html: '<p>a2</p>',
		baseGeneration: 1,
	});
	assert.equal(await lastExportText(), before);
	const raw = await readFile(join(workspaceRoot, ...manifestPathSegments(FIRST_PAGE_ID)), 'utf8');
	assert.ok(raw.includes('"frames": ['));
});

test('reuse over a corrupt meta reads no meta to plan and logs one read failed line', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFourFrameCanvas(workspaceRoot);
	await exportArtboard({ page: { workspaceRoot, pageId: FIRST_PAGE_ID }, now: FIXED_NOW });
	await writeFile(join(workspaceRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, 'd')), '{');
	const stderr = spyStderr();
	try {
		const again = await exportArtboard({
			page: { workspaceRoot, pageId: FIRST_PAGE_ID },
			now: LATER_NOW,
			reuseFresh: true,
		});
		assert.equal(again.reused, true);
		assert.equal(again.exportId, FIXED_EXPORT_ID);
		assert.equal(readFailedLines(stderr, 'd.meta.json'), 1);
	} finally {
		stderr.mockRestore();
	}
});

test('status turns stale on any frame HTML change, add, or delete', async () => {
	const cases: { name: string; change: (workspaceRoot: string) => Promise<void> }[] = [
		{
			name: 'update_artboard on one frame',
			change: async (workspaceRoot) => {
				await updateArtboard({
					page: { workspaceRoot, pageId: FIRST_PAGE_ID },
					artboardId: 'b',
					html: '<p>b2</p>',
					baseGeneration: 1,
				});
			},
		},
		{
			name: 'set_artboard of a new id',
			change: async (workspaceRoot) => {
				await createFrame(workspaceRoot, 'e', '<p>e</p>');
			},
		},
		{
			name: 'deleting one artboard file',
			change: async (workspaceRoot) => {
				await rm(join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'c')));
			},
		},
		{
			name: 'direct HTML write without meta',
			change: async (workspaceRoot) => {
				await writeFile(
					join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'a')),
					'<p>hand</p>',
					'utf8',
				);
			},
		},
	];
	for (const { name, change } of cases) {
		const workspaceRoot = await makeTempRoot();
		await createFourFrameCanvas(workspaceRoot);
		await exportArtboard({ page: { workspaceRoot, pageId: FIRST_PAGE_ID }, now: FIXED_NOW });
		await change(workspaceRoot);
		assert.equal(await isStale(workspaceRoot), true, name);
	}
});

test('status stays fresh after place_frame and set_active_artboard', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFourFrameCanvas(workspaceRoot);
	await exportArtboard({ page: { workspaceRoot, pageId: FIRST_PAGE_ID }, now: FIXED_NOW });
	await placeFrame({
		page: { workspaceRoot, pageId: FIRST_PAGE_ID },
		id: 'a',
		x: 5000,
		y: 300,
		label: 'Moved',
	});
	await placeFrame({ page: { workspaceRoot, pageId: FIRST_PAGE_ID }, id: 'd', group: 'Mobile' });
	assert.equal(await isStale(workspaceRoot), false);
	await setActiveArtboard({
		page: { workspaceRoot, pageId: FIRST_PAGE_ID },
		artboardId: 'a',
		setBy: 'agent',
	});
	assert.equal(await isStale(workspaceRoot), false);
});

test('legacy lastExport without frames is stale once a second artboard exists', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFrame(workspaceRoot, 'hero', HERO_HTML);
	const existing = await readManifestJson(workspaceRoot);
	await writeFile(
		join(workspaceRoot, ...manifestPathSegments(FIRST_PAGE_ID)),
		serializeManifest({
			...existing,
			lastExport: {
				exportId: 'hero-20260911T173900123Z',
				artboardId: 'hero',
				artboardHash: hashHtml(HERO_HTML),
				exportedAt: FIXED_NOW.toISOString(),
			},
		}),
	);
	assert.equal(await isStale(workspaceRoot), false);
	await createFrame(workspaceRoot, 'other', '<p>other</p>');
	assert.equal(await isStale(workspaceRoot), true);
});

test('malformed lastExport hash or date is CorruptManifestError', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFrame(workspaceRoot, 'hero', HERO_HTML);
	const validBase = await readManifestJson(workspaceRoot);
	const badHash = {
		...validBase,
		lastExport: {
			exportId: 'hero-x',
			artboardId: 'hero',
			artboardHash: 'sha256:dead',
			exportedAt: FIXED_NOW.toISOString(),
		},
	};
	assert.throws(
		() => parseManifest(badHash, FIRST_PAGE_ID),
		(error: unknown) => error instanceof CorruptManifestError,
	);
	await writeFile(
		join(workspaceRoot, ...manifestPathSegments(FIRST_PAGE_ID)),
		`${JSON.stringify(badHash)}\n`,
		'utf8',
	);
	await assert.rejects(
		exportArtboard({ page: { workspaceRoot, pageId: FIRST_PAGE_ID }, reuseFresh: true }),
		(error: unknown) => error instanceof CorruptManifestError,
	);
	assert.throws(
		() =>
			parseManifest(
				{
					...validBase,
					lastExport: {
						...badHash.lastExport,
						artboardHash: hashHtml(HERO_HTML),
						exportedAt: 'not-a-date',
					},
				},
				FIRST_PAGE_ID,
			),
		(error: unknown) => error instanceof CorruptManifestError,
	);
});

const readHandoffBytes = async (leafDir: string): Promise<Record<string, string>> => {
	const files = await listTree(leafDir);
	const bytes: Record<string, string> = {};
	for (const file of files) {
		bytes[file] = await readFile(join(leafDir, file), 'utf8');
	}
	return bytes;
};

// Skipped under Stryker: the export embeds the bundled frame runtime, which instrumentation changes.
test.skipIf(process.env.STRYKER_MUTATOR_WORKER !== undefined)(
	'comments.json does not change export files or bytes',
	async () => {
		const marker = 'UNIQUE_COMMENT_MARKER_not_in_design';
		const withoutComments = await makeTempRoot();
		const withComments = await makeTempRoot();
		await createFourFrameCanvas(withoutComments);
		await createFourFrameCanvas(withComments);
		await writeFile(
			join(withComments, ...commentsPathSegments(FIRST_PAGE_ID)),
			`${JSON.stringify({
				version: 1,
				comments: [
					{
						id: 'c1',
						frameId: 'a',
						artboard: 'a',
						version: 1,
						selector: 'body',
						tagName: 'body',
						text: '',
						rect: null,
						pin: { x: 0, y: 0 },
						styles: {},
						body: marker,
						isPage: true,
						status: 'open',
						createdAt: '2026-10-26T10:00:00.000Z',
						replies: [],
					},
				],
			})}\n`,
			'utf8',
		);
		const exportedWithout = await exportArtboard({
			page: { workspaceRoot: withoutComments, pageId: FIRST_PAGE_ID },
			now: FIXED_NOW,
		});
		const exportedWith = await exportArtboard({
			page: { workspaceRoot: withComments, pageId: FIRST_PAGE_ID },
			now: FIXED_NOW,
		});
		const withoutDir = join(withoutComments, ...handoffDirSegments(exportedWithout.exportId));
		const withDir = join(withComments, ...handoffDirSegments(exportedWith.exportId));
		assert.deepEqual(await listTree(withDir), await listTree(withoutDir));
		const withoutBytes = await readHandoffBytes(withoutDir);
		const withBytes = await readHandoffBytes(withDir);
		assert.deepEqual(withBytes, withoutBytes);
		for (const contents of Object.values(withBytes)) {
			assert.equal(contents.includes(marker), false);
			// The embedded frame runtime names one key table row `comments-panel` (13g1); nothing else
			// may mention comments.
			assert.equal(
				contents.toLowerCase().replaceAll('comments-panel', '').includes('comments'),
				false,
			);
		}
	},
);

const reuseExport = (workspaceRoot: string, now: Date) =>
	exportArtboard({ page: { workspaceRoot, pageId: FIRST_PAGE_ID }, now, reuseFresh: true });

const leafPath = (workspaceRoot: string, exportId: string): string =>
	join(workspaceRoot, ...handoffDirSegments(exportId));

const readStateBytes = async (workspaceRoot: string): Promise<Record<string, string>> => {
	const bytes: Record<string, string> = {
		manifest: await readFile(join(workspaceRoot, ...manifestPathSegments(FIRST_PAGE_ID)), 'utf8'),
	};
	for (const id of ['a', 'b', 'c', 'd']) {
		bytes[id] = await readFile(
			join(workspaceRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, id)),
			'utf8',
		);
	}
	return bytes;
};

const rewriteLastExport = async (
	workspaceRoot: string,
	change: (
		lastExport: NonNullable<ArtboardManifest['lastExport']>,
	) => ArtboardManifest['lastExport'],
): Promise<void> => {
	const manifest = await readManifestJson(workspaceRoot);
	assert.ok(manifest.lastExport);
	await writeFile(
		join(workspaceRoot, ...manifestPathSegments(FIRST_PAGE_ID)),
		serializeManifest({ ...manifest, lastExport: change(manifest.lastExport) }),
	);
};

test('reuseFresh with nothing changed returns the last export and writes nothing', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFourFrameCanvas(workspaceRoot);
	const first = await reuseExport(workspaceRoot, FIXED_NOW);
	assert.equal(first.reused, false);
	const before = await readStateBytes(workspaceRoot);
	const again = await reuseExport(workspaceRoot, LATER_NOW);
	assert.deepEqual(again, {
		exportId: first.exportId,
		exportedAt: first.exportedAt,
		handoffPath: first.handoffPath,
		frames: first.frames.map(({ artboardId, artboardHash }) => ({ artboardId, artboardHash })),
		reused: true,
	});
	assert.deepEqual(await handoffLeaves(workspaceRoot), [first.exportId]);
	assert.deepEqual(await readStateBytes(workspaceRoot), before);
});

test('reuseFresh writes a new export whenever the last one cannot be reused', async () => {
	const cases: {
		name: string;
		change: (workspaceRoot: string, exportId: string) => Promise<void>;
	}[] = [
		{
			name: 'an HTML change',
			change: async (workspaceRoot) => {
				await writeFile(
					join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'a')),
					'<p>hand</p>',
				);
			},
		},
		{
			name: 'an added frame',
			change: async (workspaceRoot) => {
				await createFrame(workspaceRoot, 'e', '<p>e</p>');
			},
		},
		{
			name: 'a removed frame',
			change: async (workspaceRoot) => {
				await rm(join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'c')));
			},
		},
		{
			name: 'a lastExport without frames',
			change: async (workspaceRoot) => {
				await rewriteLastExport(workspaceRoot, ({ frames: _frames, ...legacy }) => legacy);
			},
		},
		{
			name: 'an exportId not of the export shape',
			change: async (workspaceRoot, exportId) => {
				// The leaf it names exists and holds IMPLEMENT.md: only the shape check refuses it.
				const target = join(workspaceRoot, ...handoffRootSegments, '..', 'x');
				await mkdir(target);
				await writeFile(
					join(target, IMPLEMENT_FILE),
					await readFile(join(leafPath(workspaceRoot, exportId), IMPLEMENT_FILE)),
				);
				await rewriteLastExport(workspaceRoot, (lastExport) => ({
					...lastExport,
					exportId: '../x',
				}));
			},
		},
		{
			name: 'a deleted leaf folder',
			change: async (workspaceRoot, exportId) => {
				await rm(leafPath(workspaceRoot, exportId), { recursive: true });
			},
		},
		{
			name: 'a leaf without IMPLEMENT.md',
			change: async (workspaceRoot, exportId) => {
				await rm(join(leafPath(workspaceRoot, exportId), IMPLEMENT_FILE));
			},
		},
		{
			name: 'a symlinked leaf',
			change: async (workspaceRoot, exportId) => {
				const leaf = leafPath(workspaceRoot, exportId);
				const moved = join(workspaceRoot, 'moved-leaf');
				await mkdir(moved);
				await writeFile(join(moved, IMPLEMENT_FILE), await readFile(join(leaf, IMPLEMENT_FILE)));
				await rm(leaf, { recursive: true });
				await symlink(moved, leaf, 'dir');
			},
		},
		{
			name: 'a layout change only (width and group)',
			change: async (workspaceRoot) => {
				await placeFrame({
					page: { workspaceRoot, pageId: FIRST_PAGE_ID },
					id: 'd',
					width: 390,
					group: 'Mobile',
				});
			},
		},
		{
			name: 'a moved frame only (the canvas.html preview)',
			change: async (workspaceRoot) => {
				await placeFrame({ page: { workspaceRoot, pageId: FIRST_PAGE_ID }, id: 'a', x: 5000 });
			},
		},
		{
			name: 'a tokens.json change only',
			change: async (workspaceRoot) => {
				await writeFile(join(workspaceRoot, ...workspaceTokensPathSegments), '{"color":"red"}\n');
			},
		},
		{
			name: 'a page title change only',
			change: async (workspaceRoot) => {
				await writeFile(
					join(workspaceRoot, ...projectPathSegments),
					JSON.stringify({
						version: 1,
						openPageId: FIRST_PAGE_ID,
						pages: [{ id: FIRST_PAGE_ID, title: 'Renamed' }],
					}),
				);
			},
		},
		{
			name: 'an IMPLEMENT.md from an older template',
			change: async (workspaceRoot, exportId) => {
				const implement = join(leafPath(workspaceRoot, exportId), IMPLEMENT_FILE);
				const text = await readFile(implement, 'utf8');
				await writeFile(implement, text.replace(/^1\. .*$/m, '1. Call `handoff_status` first.'));
			},
		},
		{
			name: "a frame's handoff index.html deleted",
			change: async (workspaceRoot, exportId) => {
				await rm(join(leafPath(workspaceRoot, exportId), 'ungrouped', 'c', 'index.html'));
			},
		},
		{
			name: "a frame's handoff index.html edited",
			change: async (workspaceRoot, exportId) => {
				await writeFile(join(leafPath(workspaceRoot, exportId), 'desktop', 'a', 'index.html'), 'x');
			},
		},
		// Root ignores chmod, so this case only runs as a normal user (a root CI container skips it).
		...(process.getuid?.() === 0
			? []
			: [
					{
						name: 'an unreadable IMPLEMENT.md (a read error falls through)',
						change: async (workspaceRoot: string, exportId: string): Promise<void> => {
							await chmod(join(leafPath(workspaceRoot, exportId), IMPLEMENT_FILE), 0o000);
						},
					},
				]),
	];
	for (const { name, change } of cases) {
		const workspaceRoot = await makeTempRoot();
		await createFourFrameCanvas(workspaceRoot);
		const first = await reuseExport(workspaceRoot, FIXED_NOW);
		await change(workspaceRoot, first.exportId);
		const again = await reuseExport(workspaceRoot, LATER_NOW);
		assert.equal(again.reused, false, name);
		assert.notEqual(again.exportId, first.exportId, name);
		assert.equal(
			(await readManifestJson(workspaceRoot)).lastExport?.exportId,
			again.exportId,
			name,
		);
	}

	const neverExported = await makeTempRoot();
	await createFourFrameCanvas(neverExported);
	assert.equal((await reuseExport(neverExported, FIXED_NOW)).reused, false);
});

test('reuseFresh on an emptied canvas still refuses; without it every export writes', async () => {
	const workspaceRoot = await makeTempRoot();
	await createFrame(workspaceRoot, 'hero', HERO_HTML);
	await reuseExport(workspaceRoot, FIXED_NOW);
	await rm(join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'hero')));
	await assert.rejects(
		reuseExport(workspaceRoot, LATER_NOW),
		(error: unknown) => error instanceof NoArtboardsToExportError,
	);

	const panelRoot = await makeTempRoot();
	await createFrame(panelRoot, 'hero', HERO_HTML);
	const page = { workspaceRoot: panelRoot, pageId: FIRST_PAGE_ID };
	const first = await exportArtboard({ page, now: FIXED_NOW });
	const second = await exportArtboard({ page, now: LATER_NOW });
	assert.equal(second.reused, false);
	assert.deepEqual(
		(await handoffLeaves(panelRoot)).sort(),
		[first.exportId, second.exportId].sort(),
	);
});

// 15g1: a frame's assets/ references are copied next to its index.html.
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const SVG_BYTES = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');

const seedAssets = async (workspaceRoot: string): Promise<string> => {
	const assetsDir = join(workspaceRoot, '.vibeboard', 'assets');
	await mkdir(join(assetsDir, 'icons'), { recursive: true });
	await writeFile(join(assetsDir, 'a.png'), PNG_BYTES);
	await writeFile(join(assetsDir, 'icons', 'b.svg'), SVG_BYTES);
	await writeFile(join(assetsDir, 's.png'), PNG_BYTES);
	await writeFile(join(assetsDir, 't.png'), PNG_BYTES);
	await writeFile(join(workspaceRoot, 'outside.png'), PNG_BYTES);
	await symlink(join(workspaceRoot, 'outside.png'), join(assetsDir, 'link.png'));
	return assetsDir;
};

const ASSET_FRAME_HTML = [
	'<style>i{background:url(assets/icons/b.svg)}</style>',
	'<img src="assets/a.png"><img src="assets/gone.png"><img src="assets/link.png">',
	'<div style="background:url(assets/s.png)"></div><template><img src="assets/t.png"></template>',
].join('');

test("export copies each frame's readable assets into its folder, read once per name", async () => {
	const workspaceRoot = await makeTempRoot();
	await seedAssets(workspaceRoot);
	await createFrame(workspaceRoot, 'hero', ASSET_FRAME_HTML);
	await createFrame(workspaceRoot, 'other', '<img src="./assets/a.png">');
	const stderr = spyStderr();
	vi.mocked(readAssetBytes).mockClear();

	const result = await exportArtboard({
		page: { workspaceRoot, pageId: FIRST_PAGE_ID },
		now: FIXED_NOW,
	});
	const leaf = leafPath(workspaceRoot, result.exportId);
	const tree = await listTree(leaf);
	assert.deepEqual(
		tree.filter((file) => file.includes('/assets/')),
		[
			'ungrouped/hero/assets/a.png',
			'ungrouped/hero/assets/icons/b.svg',
			'ungrouped/other/assets/a.png',
		],
	);
	assert.deepEqual(await readFile(join(leaf, 'ungrouped/hero/assets/a.png')), PNG_BYTES);
	assert.deepEqual(await readFile(join(leaf, 'ungrouped/hero/assets/icons/b.svg')), SVG_BYTES);
	assert.deepEqual(await readFile(join(leaf, 'ungrouped/other/assets/a.png')), PNG_BYTES);
	const readNames = vi.mocked(readAssetBytes).mock.calls.map(([{ name }]) => name);
	assert.deepEqual([...readNames].sort(), ['a.png', 'gone.png', 'icons/b.svg', 'link.png']);
	assert.equal(stderr.mock.calls.filter(([line]) => String(line).includes('gone.png')).length, 1);

	const canvas = await readFile(join(leaf, CANVAS_PREVIEW_FILE), 'utf8');
	assert.ok(canvas.includes(`data:image/png;base64,${PNG_BYTES.toString('base64')}`));
	assert.equal(canvas.includes('assets/a.png'), false);
	assert.equal(await readFile(join(leaf, 'ungrouped/hero/index.html'), 'utf8'), ASSET_FRAME_HTML);
});

test('a reused export needs every asset copy current: changed bytes or a deleted copy write anew', async () => {
	const workspaceRoot = await makeTempRoot();
	const assetsDir = await seedAssets(workspaceRoot);
	await createFrame(workspaceRoot, 'hero', '<img src="assets/a.png">');
	spyStderr();
	const first = await reuseExport(workspaceRoot, FIXED_NOW);
	assert.equal((await reuseExport(workspaceRoot, LATER_NOW)).reused, true);

	// The byte compare's guard: a same-size edit of the leaf's copy, so canvas.html and the size
	// still match and only the bytes differ.
	const copy = join(leafPath(workspaceRoot, first.exportId), 'ungrouped/hero/assets/a.png');
	await writeFile(copy, Buffer.concat([PNG_BYTES.subarray(0, -1), Buffer.from([9])]));
	const tampered = await reuseExport(workspaceRoot, new Date('2026-09-11T17:39:30.000Z'));
	assert.equal(tampered.reused, false);

	// Same length, other bytes in the source: canvas.html inlines it, so its compare catches this
	// before the copies; the leaf copy edit above is the byte compare's guard.
	await writeFile(
		join(assetsDir, 'a.png'),
		Buffer.concat([PNG_BYTES.subarray(0, -1), Buffer.from([9])]),
	);
	const changed = await reuseExport(workspaceRoot, LATER_NOW);
	assert.equal(changed.reused, false);
	assert.notEqual(changed.exportId, tampered.exportId);

	await rm(join(leafPath(workspaceRoot, changed.exportId), 'ungrouped/hero/assets/a.png'));
	const third = await reuseExport(workspaceRoot, new Date('2026-09-11T17:41:00.789Z'));
	assert.equal(third.reused, false);
});

test('an export that fails reuse and writes parses each frame once (F-602)', async () => {
	const workspaceRoot = await makeTempRoot();
	const assetsDir = await seedAssets(workspaceRoot);
	await createFrame(workspaceRoot, 'hero', '<img src="assets/a.png">');
	await createFrame(workspaceRoot, 'other', '<p>no assets</p>');
	spyStderr();
	await reuseExport(workspaceRoot, FIXED_NOW);
	await writeFile(join(assetsDir, 'a.png'), Buffer.concat([PNG_BYTES, Buffer.from([9])]));
	vi.mocked(assetReferences).mockClear();
	assert.equal((await reuseExport(workspaceRoot, LATER_NOW)).reused, false);
	assert.equal(vi.mocked(assetReferences).mock.calls.length, 2);
});

test('an asset created after an export makes the next export write it, with the HTML unchanged', async () => {
	const workspaceRoot = await makeTempRoot();
	const assetsDir = await seedAssets(workspaceRoot);
	await createFrame(workspaceRoot, 'hero', '<img src="assets/late.png">');
	spyStderr();
	await reuseExport(workspaceRoot, FIXED_NOW);
	await writeFile(join(assetsDir, 'late.png'), PNG_BYTES);
	const next = await reuseExport(workspaceRoot, LATER_NOW);
	assert.equal(next.reused, false);
	assert.deepEqual(
		await readFile(join(leafPath(workspaceRoot, next.exportId), 'ungrouped/hero/assets/late.png')),
		PNG_BYTES,
	);
});

test('a frame video is copied to the leaf but stays a reference in canvas.html (F-583)', async () => {
	const workspaceRoot = await makeTempRoot();
	const assetsDir = await seedAssets(workspaceRoot);
	await writeFile(join(assetsDir, 'clip.webm'), 'webm-bytes');
	await createFrame(
		workspaceRoot,
		'hero',
		'<video src="assets/clip.webm" poster="assets/a.png"></video>',
	);
	spyStderr();
	const result = await exportArtboard({
		page: { workspaceRoot, pageId: FIRST_PAGE_ID },
		now: FIXED_NOW,
	});
	const leaf = leafPath(workspaceRoot, result.exportId);
	assert.equal(await readFile(join(leaf, 'ungrouped/hero/assets/clip.webm'), 'utf8'), 'webm-bytes');
	const canvas = await readFile(join(leaf, CANVAS_PREVIEW_FILE), 'utf8');
	assert.ok(canvas.includes('assets/clip.webm'));
	assert.equal(canvas.includes('data:video/'), false);
	assert.ok(canvas.includes(`data:image/png;base64,${PNG_BYTES.toString('base64')}`));
});
