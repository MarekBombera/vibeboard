import assert from 'node:assert/strict';
import {
	mkdir,
	mkdtemp,
	readFile,
	readdir,
	rm,
	symlink,
	unlink,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, test, vi } from 'vite-plus/test';

import { createArtboard, placeFrame, setActiveArtboard } from './artboardFs';
import { readCanvasView } from './canvasView';
import {
	ArtboardExistsError,
	ArtboardNotFoundError,
	ConflictError,
	CorruptCanvasError,
	DiskError,
	InvalidArgsError,
} from './errors';
import { deleteArtboard, restoreArtboard } from './frameDelete';
import { hashHtml } from './hash';
import {
	FIRST_PAGE_ID,
	artboardHtmlPathSegments,
	artboardMetaPathSegments,
	canvasPathSegments,
	commentsPathSegments,
	deletedDirSegments,
	manifestPathSegments,
} from './layout';
import { type PageLocation, workspaceJoin } from './layoutFs';
import { resolveOpenPage } from './openPage';
import { withWorkspaceLock } from './workspaceLock';

const NOW = new Date('2026-12-06T12:34:56.789Z');
const HERO_BUNDLE = 'frame-page-1-20261206T123456789Z-hero';

const tempRoots: string[] = [];

afterEach(async () => {
	vi.restoreAllMocks();
	await Promise.all(tempRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

// page-1 with artboards hero (active, placed second) and pricing (placed first) and a comments file.
const makePage = async (): Promise<PageLocation> => {
	const workspaceRoot = await mkdtemp(join(tmpdir(), 'vibeboard-frame-delete-'));
	tempRoots.push(workspaceRoot);
	const { pageId } = await resolveOpenPage({ workspaceRoot, createIfFresh: true });
	const page = { workspaceRoot, pageId };
	for (const artboardId of ['pricing', 'hero']) {
		await createArtboard({
			page,
			artboardId,
			html: `<p>${artboardId}</p>`,
			writeEnsurePanelMarker: false,
		});
		await placeFrame({ page, id: artboardId, x: 0, y: 0, label: `${artboardId} label` });
	}
	await writeFile(workspaceJoin(workspaceRoot, commentsPathSegments(pageId)), '{"keep":1}\n');
	return page;
};

const pageFile = (page: PageLocation, segments: readonly string[]): Promise<string> =>
	readFile(workspaceJoin(page.workspaceRoot, segments), 'utf8');

const snapshot = async (page: PageLocation): Promise<Record<string, string>> => ({
	html: await pageFile(page, artboardHtmlPathSegments(page.pageId, 'hero')),
	meta: await pageFile(page, artboardMetaPathSegments(page.pageId, 'hero')),
	canvas: await pageFile(page, canvasPathSegments(page.pageId)),
	manifest: await pageFile(page, manifestPathSegments(page.pageId)),
	comments: await pageFile(page, commentsPathSegments(page.pageId)),
});

const deletedNames = (page: PageLocation): Promise<string[]> =>
	readdir(workspaceJoin(page.workspaceRoot, deletedDirSegments)).catch(() => []);

const activeId = async (page: PageLocation): Promise<unknown> =>
	(JSON.parse(await pageFile(page, manifestPathSegments(page.pageId))) as Record<string, unknown>)
		.activeArtboardId;

test('delete moves the files into one bundle, drops only that canvas entry, keeps comments; restore puts every byte back', async () => {
	const page = await makePage();
	assert.equal(page.pageId, FIRST_PAGE_ID);
	const before = await snapshot(page);

	const deleted = await deleteArtboard({ page, artboardId: 'hero', now: NOW });
	assert.deepEqual(deleted, {
		artboardId: 'hero',
		deletionId: HERO_BUNDLE,
		deletedTo: `.vibeboard/deleted/${HERO_BUNDLE}/`,
		activeArtboardId: 'pricing',
	});
	const bundle = [...deletedDirSegments, HERO_BUNDLE];
	assert.equal(await pageFile(page, [...bundle, 'hero.html']), before.html);
	assert.equal(await pageFile(page, [...bundle, 'hero.meta.json']), before.meta);
	const record = JSON.parse(await pageFile(page, [...bundle, 'frame.json'])) as Record<
		string,
		unknown
	>;
	assert.equal(record.canvasIndex, 1);
	assert.equal(record.wasActive, true);
	assert.equal(record.activeAfterDelete, 'pricing');
	const canvas = JSON.parse(await pageFile(page, canvasPathSegments(page.pageId))) as {
		frames: { id: string }[];
	};
	assert.deepEqual(
		canvas.frames.map(({ id }) => id),
		['pricing'],
	);
	assert.equal(await pageFile(page, commentsPathSegments(page.pageId)), before.comments);
	assert.equal(await activeId(page), 'pricing');

	assert.deepEqual(await restoreArtboard({ page, deletionId: HERO_BUNDLE }), {
		artboardId: 'hero',
	});
	const after = await snapshot(page);
	assert.deepEqual({ ...after, manifest: '' }, { ...before, manifest: '' });
	assert.equal(await activeId(page), 'hero');
	assert.deepEqual(await deletedNames(page), []);
});

test('deleting the last artboard leaves no active id and an empty canvas view', async () => {
	const page = await makePage();
	await deleteArtboard({ page, artboardId: 'hero', now: NOW });
	const last = await deleteArtboard({ page, artboardId: 'pricing', now: NOW });
	assert.equal(last.activeArtboardId, '');
	assert.equal(await activeId(page), '');
	const view = await readCanvasView({ page });
	assert.deepEqual(view.frames, []);
	assert.equal(view.layoutErrorMessage, undefined);
	assert.equal(view.htmlReadErrors, undefined);
});

test('deleting the active artboard activates the first other file id (sorted) and keeps lastExport', async () => {
	const page = await makePage();
	await createArtboard({ page, artboardId: 'beta', html: '<p/>', writeEnsurePanelMarker: false });
	await mkdir(workspaceJoin(page.workspaceRoot, artboardHtmlPathSegments(page.pageId, 'alpha')));
	const manifestPath = workspaceJoin(page.workspaceRoot, manifestPathSegments(page.pageId));
	const lastExport = {
		exportId: 'hero-20261018T100000000Z',
		artboardId: 'hero',
		artboardHash: hashHtml('<p>hero</p>'),
		exportedAt: '2026-10-18T10:00:00.000Z',
	};
	const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, unknown>;
	await writeFile(manifestPath, JSON.stringify({ ...manifest, lastExport }, null, 2));
	const result = await deleteArtboard({ page, artboardId: 'hero', now: NOW });
	assert.equal(result.activeArtboardId, 'beta');
	const after = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, unknown>;
	assert.equal(after.activeArtboardId, 'beta');
	assert.deepEqual(after.lastExport, lastExport);
});

test('restore keeps a meta the delete left behind for this HTML and drops any other', async () => {
	const page = await makePage();
	const metaPath = workspaceJoin(page.workspaceRoot, artboardMetaPathSegments(page.pageId, 'hero'));
	const before = await readFile(metaPath, 'utf8');
	await deleteArtboard({ page, artboardId: 'hero', now: NOW });
	const bundleMeta = workspaceJoin(page.workspaceRoot, [
		...deletedDirSegments,
		HERO_BUNDLE,
		'hero.meta.json',
	]);
	// As if the meta move had failed: the meta stays in artboards/, the bundle has none.
	await writeFile(metaPath, await readFile(bundleMeta, 'utf8'));
	await unlink(bundleMeta);
	await restoreArtboard({ page, deletionId: HERO_BUNDLE });
	assert.equal(await readFile(metaPath, 'utf8'), before);

	await deleteArtboard({ page, artboardId: 'hero', now: new Date('2026-12-06T12:35:00.000Z') });
	const otherMeta = JSON.parse(before) as Record<string, unknown>;
	const second = 'frame-page-1-20261206T123500000Z-hero';
	await unlink(
		workspaceJoin(page.workspaceRoot, [...deletedDirSegments, second, 'hero.meta.json']),
	);
	await writeFile(metaPath, JSON.stringify({ ...otherMeta, hash: hashHtml('<p>other</p>') }));
	await restoreArtboard({ page, deletionId: second });
	await assert.rejects(readFile(metaPath, 'utf8'), { code: 'ENOENT' });
});

test('a non-active delete keeps the active id; restore leaves an active id set meanwhile', async () => {
	const page = await makePage();
	await deleteArtboard({ page, artboardId: 'pricing', now: NOW });
	assert.equal(await activeId(page), 'hero');
	await deleteArtboard({ page, artboardId: 'hero', now: NOW });
	await createArtboard({ page, artboardId: 'other', html: '<p/>', writeEnsurePanelMarker: false });
	await setActiveArtboard({ page, artboardId: 'other', setBy: 'agent' });
	await restoreArtboard({ page, deletionId: HERO_BUNDLE });
	assert.equal(await activeId(page), 'other');
});

test('deleting the user-set active frame and restoring it both store agent', async () => {
	const page = await makePage();
	const setBy = async (): Promise<unknown> =>
		(JSON.parse(await pageFile(page, manifestPathSegments(page.pageId))) as Record<string, unknown>)
			.activeSetBy;
	await setActiveArtboard({ page, artboardId: 'hero', setBy: 'user' });
	await deleteArtboard({ page, artboardId: 'hero', now: NOW });
	assert.equal(await activeId(page), 'pricing');
	assert.equal(await setBy(), 'agent');
	await setActiveArtboard({ page, artboardId: 'pricing', setBy: 'user' });
	await restoreArtboard({ page, deletionId: HERO_BUNDLE });
	assert.equal(await activeId(page), 'hero');
	assert.equal(await setBy(), 'agent');
});

test('a stale baseHash or a corrupt canvas.json refuses the delete with nothing written', async () => {
	const page = await makePage();
	const before = await snapshot(page);
	await assert.rejects(
		deleteArtboard({ page, artboardId: 'hero', baseHash: hashHtml('<p>old</p>'), now: NOW }),
		ConflictError,
	);
	assert.deepEqual(await snapshot(page), before);
	assert.deepEqual(await deletedNames(page), []);

	await deleteArtboard({
		page,
		artboardId: 'pricing',
		baseHash: hashHtml('<p>pricing</p>'),
		now: NOW,
	});

	await writeFile(workspaceJoin(page.workspaceRoot, canvasPathSegments(page.pageId)), '{nope');
	const corrupt = await snapshot(page);
	await assert.rejects(deleteArtboard({ page, artboardId: 'hero', now: NOW }), CorruptCanvasError);
	assert.deepEqual(await snapshot(page), corrupt);
	assert.equal((await deletedNames(page)).length, 1);
});

test('a symlinked deleted/ refuses the delete; a missing id creates nothing', async () => {
	const page = await makePage();
	const target = await mkdtemp(join(tmpdir(), 'vibeboard-frame-delete-target-'));
	tempRoots.push(target);
	await symlink(target, workspaceJoin(page.workspaceRoot, deletedDirSegments));
	const before = await snapshot(page);
	await assert.rejects(deleteArtboard({ page, artboardId: 'hero', now: NOW }), DiskError);
	assert.deepEqual(await snapshot(page), before);
	assert.deepEqual(await readdir(target), []);

	await unlink(workspaceJoin(page.workspaceRoot, deletedDirSegments));
	await assert.rejects(
		deleteArtboard({ page, artboardId: 'nope', now: NOW }),
		ArtboardNotFoundError,
	);
	assert.deepEqual(await deletedNames(page), []);
});

test('restore never overwrites an artboard that exists again and refuses bundles it cannot trust', async () => {
	const page = await makePage();
	await deleteArtboard({ page, artboardId: 'hero', now: NOW });
	const bundle = workspaceJoin(page.workspaceRoot, [...deletedDirSegments, HERO_BUNDLE]);

	await createArtboard({
		page,
		artboardId: 'hero',
		html: '<p>new</p>',
		writeEnsurePanelMarker: false,
	});
	await assert.rejects(restoreArtboard({ page, deletionId: HERO_BUNDLE }), ArtboardExistsError);
	assert.equal(await pageFile(page, artboardHtmlPathSegments(page.pageId, 'hero')), '<p>new</p>');
	assert.equal((await readdir(bundle)).length, 3);
	await unlink(workspaceJoin(page.workspaceRoot, artboardHtmlPathSegments(page.pageId, 'hero')));

	await assert.rejects(restoreArtboard({ page, deletionId: 'hero' }), InvalidArgsError);
	await assert.rejects(
		restoreArtboard({ page, deletionId: 'frame-page-2-20261206T123456789Z-hero' }),
		InvalidArgsError,
	);
	await assert.rejects(
		restoreArtboard({ page, deletionId: 'frame-page-1-20261206T123456789Z-gone' }),
		DiskError,
	);

	const recordPath = join(bundle, 'frame.json');
	const record = await readFile(recordPath, 'utf8');
	await writeFile(recordPath, record.replace('"artboardId": "hero"', '"artboardId": "pricing"'));
	await assert.rejects(restoreArtboard({ page, deletionId: HERO_BUNDLE }), DiskError);
	await writeFile(recordPath, record);

	const html = await readFile(join(bundle, 'hero.html'), 'utf8');
	const outside = join(page.workspaceRoot, 'outside.html');
	await writeFile(outside, html);
	await unlink(join(bundle, 'hero.html'));
	await symlink(outside, join(bundle, 'hero.html'));
	await assert.rejects(restoreArtboard({ page, deletionId: HERO_BUNDLE }), DiskError);
	await assert.rejects(
		readFile(workspaceJoin(page.workspaceRoot, artboardHtmlPathSegments(page.pageId, 'hero'))),
	);
});

test('a place_frame whose HTML is moved while it waits for the lock writes no canvas entry', async () => {
	const page = await makePage();
	const before = await pageFile(page, canvasPathSegments(page.pageId));
	let pending: Promise<unknown> | undefined;
	await withWorkspaceLock({
		workspaceRoot: page.workspaceRoot,
		operation: async () => {
			pending = placeFrame({ page, id: 'hero', x: 500 });
			// Lets the lock-free checks pass before the HTML goes.
			await sleep(100);
			await unlink(
				workspaceJoin(page.workspaceRoot, artboardHtmlPathSegments(page.pageId, 'hero')),
			);
		},
	});
	await assert.rejects(pending ?? Promise.resolve(), ArtboardNotFoundError);
	assert.equal(await pageFile(page, canvasPathSegments(page.pageId)), before);
});
