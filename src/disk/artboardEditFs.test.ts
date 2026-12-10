import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, test, vi } from 'vite-plus/test';

import type { ArtboardEdit } from './artboardEdit';
import { editArtboard, patchArtboard, readCopySource } from './artboardEditFs';
import { createArtboard, readArtboard } from './artboardFs';
import {
	ArtboardNotFoundError,
	ConflictError,
	EditRefusedError,
	type EditRefusedReason,
	FindAmbiguousError,
	FindNotFoundError,
	InvalidArgsError,
} from './errors';
import { hashHtml } from './hash';
import {
	FIRST_PAGE_ID,
	MAX_POSTED_ARTBOARD_HTML_CHARS,
	artboardHtmlPathSegments,
	artboardMetaPathSegments,
} from './layout';
import { resolveOpenPage } from './openPage';

// Test seam: rewrite the file once, synchronously, between the pre-read and the lock updateArtboard
// takes: after editArtboard's parse, or after patchArtboard's edits.
const seam = vi.hoisted(() => ({ rewrite: undefined as (() => void) | undefined }));

vi.mock('./commentViews', async (importOriginal) => {
	const original = await importOriginal<typeof import('./commentViews')>();
	return {
		...original,
		cachedArtboardDocument: (args: Parameters<typeof original.cachedArtboardDocument>[0]) => {
			const document = original.cachedArtboardDocument(args);
			const rewrite = seam.rewrite;
			seam.rewrite = undefined;
			rewrite?.();
			return document;
		},
	};
});

vi.mock('./patchEdits', async (importOriginal) => {
	const original = await importOriginal<typeof import('./patchEdits')>();
	return {
		...original,
		applyFindReplaceEdits: (...args: Parameters<typeof original.applyFindReplaceEdits>) => {
			const result = original.applyFindReplaceEdits(...args);
			const rewrite = seam.rewrite;
			seam.rewrite = undefined;
			rewrite?.();
			return result;
		},
	};
});

const tempRoots: string[] = [];

afterEach(async () => {
	seam.rewrite = undefined;
	await Promise.all(tempRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const seed = async (html: string): Promise<{ workspaceRoot: string; htmlPath: string }> => {
	const workspaceRoot = await mkdtemp(join(tmpdir(), 'vibeboard-edit-'));
	tempRoots.push(workspaceRoot);
	await resolveOpenPage({ workspaceRoot, createIfFresh: true });
	await createArtboard({
		page: { workspaceRoot, pageId: FIRST_PAGE_ID },
		artboardId: 'hero',
		html,
		writeEnsurePanelMarker: false,
	});
	return {
		workspaceRoot,
		htmlPath: join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'hero')),
	};
};

const fontSize = (sourceNumber: number, value: string): ArtboardEdit => ({
	sourceNumber,
	styles: [{ field: 'font-size', value }],
});

const assertRefused = async (run: Promise<unknown>, reason: EditRefusedReason): Promise<void> => {
	await assert.rejects(run, (error: unknown) => {
		assert.ok(error instanceof EditRefusedError);
		assert.equal(error.reason, reason);
		return true;
	});
};

test('a style edit writes only that declaration and returns the new hash and generation', async () => {
	const html = '<main>\n  <h1 style="color: red">Hi</h1>\n  <p>x</p>\n</main>\n';
	const { workspaceRoot, htmlPath } = await seed(html);
	const result = await editArtboard({
		page: { workspaceRoot, pageId: FIRST_PAGE_ID },
		artboardId: 'hero',
		baseHash: hashHtml(html),
		edit: fontSize(1, '24'),
	});
	const expected =
		'<main>\n  <h1 style="color: red; font-size: 24px">Hi</h1>\n  <p>x</p>\n</main>\n';
	assert.equal(await readFile(htmlPath, 'utf8'), expected);
	assert.deepEqual(result, {
		artboardId: 'hero',
		generation: 2,
		hash: hashHtml(expected),
		html: expected,
		baseHtml: html,
		baseHash: hashHtml(html),
	});
});

test('a stale base hash is a conflict and the file is untouched', async () => {
	const { workspaceRoot, htmlPath } = await seed('<p>a</p>');
	await assert.rejects(
		editArtboard({
			page: { workspaceRoot, pageId: FIRST_PAGE_ID },
			artboardId: 'hero',
			baseHash: hashHtml('<p>other</p>'),
			edit: fontSize(0, '12'),
		}),
		ConflictError,
	);
	assert.equal(await readFile(htmlPath, 'utf8'), '<p>a</p>');
});

test('each edit core refusal surfaces as EditRefusedError with its reason', async () => {
	const cases: { html: string; edit: ArtboardEdit; reason: EditRefusedReason }[] = [
		{ html: '<p>a</p>', edit: fontSize(9, '12'), reason: 'unknown-number' },
		{ html: '<p><b>x</p><p>y</p>', edit: fontSize(1, '12'), reason: 'shared-number' },
		{
			html: '<p>a<b>b</b></p>',
			edit: { sourceNumber: 0, field: 'text', value: 'c', liveText: 'ab' },
			reason: 'not-plain-text',
		},
		{
			html: '<p>Old</p>',
			edit: { sourceNumber: 0, field: 'text', value: 'New', liveText: 'Other' },
			reason: 'text-changed',
		},
		{ html: '<p>a</p>', edit: fontSize(0, '1px; color: red'), reason: 'invalid-value' },
		{ html: '<p style=a"b>x</p>', edit: fontSize(0, '12'), reason: 'unsupported-style' },
	];
	for (const { html, edit, reason } of cases) {
		const { workspaceRoot, htmlPath } = await seed(html);
		await assertRefused(
			editArtboard({
				page: { workspaceRoot, pageId: FIRST_PAGE_ID },
				artboardId: 'hero',
				baseHash: hashHtml(html),
				edit,
			}),
			reason,
		);
		assert.equal(await readFile(htmlPath, 'utf8'), html, reason);
	}
});

test('a file over the preview cap, or an edit that would cross it, is refused unwritten', async () => {
	const over = `<p>${'x'.repeat(MAX_POSTED_ARTBOARD_HTML_CHARS)}</p>`;
	const overSeed = await seed(over);
	// Number 9 does not exist: without the pre-parse size check this is unknown-number instead.
	await assertRefused(
		editArtboard({
			page: { workspaceRoot: overSeed.workspaceRoot, pageId: FIRST_PAGE_ID },
			artboardId: 'hero',
			baseHash: hashHtml(over),
			edit: fontSize(9, '12'),
		}),
		'too-large',
	);
	assert.equal(await readFile(overSeed.htmlPath, 'utf8'), over);
	const atCap = `<p>a</p>${'x'.repeat(MAX_POSTED_ARTBOARD_HTML_CHARS - 8)}`;
	const atCapSeed = await seed(atCap);
	await assertRefused(
		editArtboard({
			page: { workspaceRoot: atCapSeed.workspaceRoot, pageId: FIRST_PAGE_ID },
			artboardId: 'hero',
			baseHash: hashHtml(atCap),
			edit: fontSize(0, '12'),
		}),
		'too-large',
	);
	assert.equal(await readFile(atCapSeed.htmlPath, 'utf8'), atCap);
});

test('a same-value edit returns the current state without writing', async () => {
	const html = '<p style="font-size: 12px">a</p>';
	const { workspaceRoot, htmlPath } = await seed(html);
	const metaPath = join(workspaceRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, 'hero'));
	const metaBefore = await readFile(metaPath, 'utf8');
	const mtimeBefore = (await stat(htmlPath)).mtimeMs;
	const result = await editArtboard({
		page: { workspaceRoot, pageId: FIRST_PAGE_ID },
		artboardId: 'hero',
		baseHash: hashHtml(html),
		edit: fontSize(0, '12px'),
	});
	assert.deepEqual(result, {
		artboardId: 'hero',
		generation: 1,
		hash: hashHtml(html),
		html,
		baseHtml: html,
		baseHash: hashHtml(html),
	});
	assert.equal(await readFile(metaPath, 'utf8'), metaBefore);
	assert.equal((await stat(htmlPath)).mtimeMs, mtimeBefore);
});

// The same-bytes path never reaches updateArtboard, so the pre-parse hash check is its only guard.
test('a same-value edit on a stale base is a conflict, not a success', async () => {
	const html = '<p style="font-size: 12px">a</p>';
	const { workspaceRoot } = await seed(html);
	await assert.rejects(
		editArtboard({
			page: { workspaceRoot, pageId: FIRST_PAGE_ID },
			artboardId: 'hero',
			baseHash: hashHtml('<p>older</p>'),
			edit: fontSize(0, '12px'),
		}),
		ConflictError,
	);
});

// Guards the exact-name check only on a case-insensitive disk (macOS, Windows), like the
// updateArtboard case test: on Linux `HERO` is simply not found.
test('a case variant id is ARTBOARD_NOT_FOUND, even for a same-value edit', async () => {
	const html = '<p style="font-size: 12px">a</p>';
	const { workspaceRoot } = await seed(html);
	await assert.rejects(
		editArtboard({
			page: { workspaceRoot, pageId: FIRST_PAGE_ID },
			artboardId: 'HERO',
			baseHash: hashHtml(html),
			edit: fontSize(0, '12px'),
		}),
		ArtboardNotFoundError,
	);
});

test('a workspace whose artboards dir is gone is ARTBOARD_NOT_FOUND, not a disk error', async () => {
	const { workspaceRoot, htmlPath } = await seed('<p>a</p>');
	await rm(dirname(htmlPath), { recursive: true });
	await assert.rejects(
		editArtboard({
			page: { workspaceRoot, pageId: FIRST_PAGE_ID },
			artboardId: 'hero',
			baseHash: hashHtml('<p>a</p>'),
			edit: fontSize(0, '12'),
		}),
		ArtboardNotFoundError,
	);
});

test('a malformed baseHash is InvalidArgsError before any read', async () => {
	await assert.rejects(
		editArtboard({
			page: {
				workspaceRoot: join(tmpdir(), 'vibeboard-edit-never-created'),
				pageId: FIRST_PAGE_ID,
			},
			artboardId: 'hero',
			baseHash: 'sha256:xyz',
			edit: fontSize(0, '12'),
		}),
		InvalidArgsError,
	);
});

test('a write between the pre-read and the lock is a conflict and keeps the outside bytes', async () => {
	const { workspaceRoot, htmlPath } = await seed('<p>a</p>');
	seam.rewrite = () => {
		writeFileSync(htmlPath, '<p>outside</p>', 'utf8');
	};
	await assert.rejects(
		editArtboard({
			page: { workspaceRoot, pageId: FIRST_PAGE_ID },
			artboardId: 'hero',
			baseHash: hashHtml('<p>a</p>'),
			edit: fontSize(0, '12'),
		}),
		ConflictError,
	);
	assert.equal(await readFile(htmlPath, 'utf8'), '<p>outside</p>');
	assert.equal(
		(await readArtboard({ page: { workspaceRoot, pageId: FIRST_PAGE_ID }, artboardId: 'hero' }))
			.html,
		'<p>outside</p>',
	);
});

const page = (workspaceRoot: string) => ({ workspaceRoot, pageId: FIRST_PAGE_ID });

const metaPathOf = (workspaceRoot: string): string =>
	join(workspaceRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, 'hero'));

const readOrNull = async (path: string): Promise<string | null> => {
	try {
		return await readFile(path, 'utf8');
	} catch {
		return null;
	}
};

test('patch: a write between the pre-read and the lock is a conflict and keeps the outside bytes', async () => {
	const { workspaceRoot, htmlPath } = await seed('<p>a</p>');
	seam.rewrite = () => {
		writeFileSync(htmlPath, '<p>outside</p>', 'utf8');
	};
	await assert.rejects(
		patchArtboard({
			page: page(workspaceRoot),
			artboardId: 'hero',
			baseHash: hashHtml('<p>a</p>'),
			edits: [{ find: 'a', replace: 'b' }],
		}),
		ConflictError,
	);
	assert.equal(await readFile(htmlPath, 'utf8'), '<p>outside</p>');
});

test('patch: a stale baseHash is a conflict, before any find runs, and writes nothing', async () => {
	const html = '<p>a</p>';
	const { workspaceRoot, htmlPath } = await seed(html);
	const metaBefore = await readOrNull(metaPathOf(workspaceRoot));
	for (const find of ['a', 'absent']) {
		await assert.rejects(
			patchArtboard({
				page: page(workspaceRoot),
				artboardId: 'hero',
				baseHash: hashHtml('<p>older</p>'),
				edits: [{ find, replace: 'b' }],
			}),
			ConflictError,
		);
	}
	assert.equal(await readFile(htmlPath, 'utf8'), html);
	assert.equal(await readOrNull(metaPathOf(workspaceRoot)), metaBefore);
});

test('patch: an ambiguous find, or a missing second find, writes nothing', async () => {
	const html = '<p>a</p><p>a</p>';
	const { workspaceRoot, htmlPath } = await seed(html);
	const metaPath = metaPathOf(workspaceRoot);
	await rm(metaPath, { force: true });
	await assert.rejects(
		patchArtboard({
			page: page(workspaceRoot),
			artboardId: 'hero',
			baseHash: hashHtml(html),
			edits: [{ find: 'a', replace: 'b' }],
		}),
		(error: unknown) => {
			assert.ok(error instanceof FindAmbiguousError);
			assert.equal(error.code, 'FIND_AMBIGUOUS');
			assert.deepEqual([error.index, error.offsets], [0, [3, 11]]);
			return true;
		},
	);
	await assert.rejects(
		patchArtboard({
			page: page(workspaceRoot),
			artboardId: 'hero',
			baseHash: hashHtml(html),
			edits: [
				{ find: '<p>a</p><p>', replace: '<p>b</p><p>' },
				{ find: 'absent', replace: 'x' },
			],
		}),
		(error: unknown) => {
			assert.ok(error instanceof FindNotFoundError);
			assert.equal(error.code, 'FIND_NOT_FOUND');
			assert.equal(error.index, 1);
			return true;
		},
	);
	assert.equal(await readFile(htmlPath, 'utf8'), html);
	assert.equal(await readOrNull(metaPath), null);
});

test('patch: the same bytes write nothing and keep the generation', async () => {
	const html = '<p>a</p>';
	const { workspaceRoot, htmlPath } = await seed(html);
	const metaBefore = await readFile(metaPathOf(workspaceRoot), 'utf8');
	const mtimeBefore = (await stat(htmlPath)).mtimeMs;
	const result = await patchArtboard({
		page: page(workspaceRoot),
		artboardId: 'hero',
		baseHash: hashHtml(html),
		edits: [{ find: 'a', replace: 'a' }],
	});
	assert.deepEqual(result, {
		artboardId: 'hero',
		generation: 1,
		hash: hashHtml(html),
		changed: false,
	});
	assert.equal(await readFile(metaPathOf(workspaceRoot), 'utf8'), metaBefore);
	assert.equal((await stat(htmlPath)).mtimeMs, mtimeBefore);
});

test('patch: a change bumps the generation once and returns the hash of the file', async () => {
	const html = '<p class="a">a</p>';
	const { workspaceRoot, htmlPath } = await seed(html);
	const result = await patchArtboard({
		page: page(workspaceRoot),
		artboardId: 'hero',
		baseHash: hashHtml(html),
		edits: [
			{ find: 'class="a"', replace: 'class="b"' },
			{ find: '>a<', replace: '>b<' },
		],
	});
	const onDisk = await readFile(htmlPath, 'utf8');
	assert.equal(onDisk, '<p class="b">b</p>');
	assert.deepEqual(result, {
		artboardId: 'hero',
		generation: 2,
		hash: hashHtml(onDisk),
		changed: true,
	});
});

test('patch without baseHash applies to the bytes on disk now (14b D2)', async () => {
	const { workspaceRoot, htmlPath } = await seed('<p>a</p>');
	const result = await patchArtboard({
		page: page(workspaceRoot),
		artboardId: 'hero',
		baseHash: undefined,
		edits: [{ find: 'a', replace: 'b' }],
	});
	const onDisk = await readFile(htmlPath, 'utf8');
	assert.equal(onDisk, '<p>b</p>');
	assert.deepEqual(result, {
		artboardId: 'hero',
		generation: 2,
		hash: hashHtml(onDisk),
		changed: true,
	});
});

test('patch without baseHash: a write between its read and the lock is a conflict, never lost', async () => {
	const { workspaceRoot, htmlPath } = await seed('<p>a</p>');
	seam.rewrite = () => {
		writeFileSync(htmlPath, '<p>outside a</p>', 'utf8');
	};
	await assert.rejects(
		patchArtboard({
			page: page(workspaceRoot),
			artboardId: 'hero',
			baseHash: undefined,
			edits: [{ find: '<p>a', replace: '<p>b' }],
		}),
		ConflictError,
	);
	assert.equal(await readFile(htmlPath, 'utf8'), '<p>outside a</p>');
});

test('the panel edit without baseHash is InvalidArgsError and writes nothing', async () => {
	const { workspaceRoot, htmlPath } = await seed('<p>a</p>');
	await assert.rejects(
		editArtboard({
			page: page(workspaceRoot),
			artboardId: 'hero',
			baseHash: undefined,
			edit: fontSize(0, '12'),
		}),
		InvalidArgsError,
	);
	assert.equal(await readFile(htmlPath, 'utf8'), '<p>a</p>');
});

test('patch: an artboard over the preview cap patches (no too-large)', async () => {
	const over = `<p>a</p>${'x'.repeat(MAX_POSTED_ARTBOARD_HTML_CHARS)}`;
	const { workspaceRoot, htmlPath } = await seed(over);
	const result = await patchArtboard({
		page: page(workspaceRoot),
		artboardId: 'hero',
		baseHash: hashHtml(over),
		edits: [{ find: '<p>a</p>', replace: '<p>b</p>' }],
	});
	assert.equal(result.changed, true);
	assert.equal(
		await readFile(htmlPath, 'utf8'),
		`<p>b</p>${'x'.repeat(MAX_POSTED_ARTBOARD_HTML_CHARS)}`,
	);
});

// The hash compare now runs before the panel's size check: a stale base on an over-cap file is a
// conflict, not too-large.
test('edit: a stale base on an over-cap artboard is a conflict before too-large', async () => {
	const over = `<p>${'x'.repeat(MAX_POSTED_ARTBOARD_HTML_CHARS)}</p>`;
	const { workspaceRoot } = await seed(over);
	await assert.rejects(
		editArtboard({
			page: page(workspaceRoot),
			artboardId: 'hero',
			baseHash: hashHtml('<p>older</p>'),
			edit: fontSize(9, '12'),
		}),
		ConflictError,
	);
});

const pageFiles = async (workspaceRoot: string): Promise<Record<string, string>> => {
	const pageDir = join(workspaceRoot, '.vibeboard', 'pages', FIRST_PAGE_ID);
	const entries = await readdir(pageDir, { recursive: true, withFileTypes: true });
	const files: Record<string, string> = {};
	for (const entry of entries.filter((item) => item.isFile())) {
		const path = join(entry.parentPath, entry.name);
		files[path] = await readFile(path, 'utf8');
	}
	return files;
};

test('copy source: no edits returns the source string as is, CRLF and non-ASCII included', async () => {
	const html = '<!doctype html>\r\n<p>Žluťoučký kůň 🐴</p>\r\n';
	const { workspaceRoot } = await seed(html);
	const before = await pageFiles(workspaceRoot);
	assert.equal(await readCopySource({ page: page(workspaceRoot), artboardId: 'hero' }), html);
	assert.deepEqual(await pageFiles(workspaceRoot), before);
});

test('copy source: edits apply in order against the document the edits before left', async () => {
	const { workspaceRoot } = await seed('<p>a</p><i>b</i>');
	const copy = await readCopySource({
		page: page(workspaceRoot),
		artboardId: 'hero',
		edits: [
			{ find: '<p>a</p>', replace: '<p>c</p>' },
			{ find: 'c</p><i>', replace: 'd</p><i>' },
		],
	});
	assert.equal(copy, '<p>d</p><i>b</i>');
});

test('copy source: a refused edit, a missing or case-variant source write nothing', async () => {
	const { workspaceRoot } = await seed('<p>a</p><p>a</p>');
	const before = await pageFiles(workspaceRoot);
	await assert.rejects(
		readCopySource({
			page: page(workspaceRoot),
			artboardId: 'hero',
			edits: [{ find: '<b>', replace: '' }],
		}),
		(error: unknown) =>
			error instanceof FindNotFoundError &&
			error.index === 0 &&
			error.message.startsWith('edits[0].find was not found in artboard "hero"'),
	);
	await assert.rejects(
		readCopySource({
			page: page(workspaceRoot),
			artboardId: 'hero',
			edits: [{ find: '<p>a</p>', replace: '' }],
		}),
		(error: unknown) => error instanceof FindAmbiguousError && error.code === 'FIND_AMBIGUOUS',
	);
	await assert.rejects(
		readCopySource({ page: page(workspaceRoot), artboardId: 'gone' }),
		ArtboardNotFoundError,
	);
	// Through the readdir name check, so this holds on a case-sensitive disk too.
	await assert.rejects(
		readCopySource({ page: page(workspaceRoot), artboardId: 'HERO' }),
		ArtboardNotFoundError,
	);
	assert.deepEqual(await pageFiles(workspaceRoot), before);
});
