import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { afterEach, test, vi } from 'vite-plus/test';

import {
	FIRST_PAGE_ID,
	MAX_FRAME_HEIGHT,
	VIBEBOARD_DIR,
	frameHeightsPathSegments,
	pageDirSegments,
} from './layout';
import {
	LEGACY_DESIGN_DIR,
	artboardFilePath,
	migrateLegacyDesignDir,
	readFrameHeightsFile,
	writeFrameHeightsFile,
} from './layoutFs';

// TODO(1.0): remove the .cursor-design migration test below.
const tempRoots: string[] = [];

afterEach(async () => {
	await Promise.all(
		tempRoots.splice(0).map((workspaceRoot) => rm(workspaceRoot, { recursive: true, force: true })),
	);
});

const makeWorkspace = async (folders: readonly string[]): Promise<string> => {
	const workspaceRoot = await mkdtemp(join(tmpdir(), 'vibeboard-legacy-dir-'));
	tempRoots.push(workspaceRoot);
	for (const folder of folders) {
		await mkdir(join(workspaceRoot, folder));
		await writeFile(join(workspaceRoot, folder, 'project.json'), folder, 'utf8');
	}
	return workspaceRoot;
};

test('migrateLegacyDesignDir moves only the old folder, never over a new one', async () => {
	const onlyLegacy = await makeWorkspace([LEGACY_DESIGN_DIR]);
	assert.equal(await migrateLegacyDesignDir(onlyLegacy), 'moved');
	assert.deepEqual(await readdir(onlyLegacy), [VIBEBOARD_DIR]);
	assert.deepEqual(await readdir(join(onlyLegacy, VIBEBOARD_DIR)), ['project.json']);

	const both = await makeWorkspace([LEGACY_DESIGN_DIR, VIBEBOARD_DIR]);
	assert.equal(await migrateLegacyDesignDir(both), 'both');
	assert.deepEqual((await readdir(both)).sort(), [LEGACY_DESIGN_DIR, VIBEBOARD_DIR].sort());

	const neither = await makeWorkspace([]);
	assert.equal(await migrateLegacyDesignDir(neither), 'none');
	assert.deepEqual(await readdir(neither), []);
});

const makePage = async (): Promise<{ workspaceRoot: string; pageId: string; file: string }> => {
	const workspaceRoot = await makeWorkspace([]);
	await mkdir(join(workspaceRoot, ...pageDirSegments(FIRST_PAGE_ID)), { recursive: true });
	return {
		workspaceRoot,
		pageId: FIRST_PAGE_ID,
		file: join(workspaceRoot, ...frameHeightsPathSegments(FIRST_PAGE_ID)),
	};
};

test('readFrameHeightsFile: missing is empty; corrupt, wrong-shape or symlinked is empty and logged; a bad entry drops alone', async () => {
	const page = await makePage();
	const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	try {
		assert.deepEqual(await readFrameHeightsFile(page), new Map());
		assert.equal(stderr.mock.calls.length, 0);

		for (const text of [
			'{ not json',
			'{"version":2,"heights":{"a":10}}',
			'{"version":1,"heights":[]}',
		]) {
			await writeFile(page.file, text);
			stderr.mockClear();
			assert.deepEqual(await readFrameHeightsFile(page), new Map(), text);
			assert.equal(stderr.mock.calls.length, 1, text);
		}

		await writeFile(
			page.file,
			JSON.stringify({
				version: 1,
				heights: {
					ok: 640,
					__proto__: 12,
					zero: 0,
					big: MAX_FRAME_HEIGHT + 1,
					frac: 1.5,
					'bad id': 5,
					text: '9',
				},
			}),
		);
		stderr.mockClear();
		assert.deepEqual(await readFrameHeightsFile(page), new Map([['ok', 640]]));
		assert.equal(stderr.mock.calls.length, 1);

		// JSON.parse keeps a "__proto__" key as an own entry.
		await writeFile(page.file, '{"version":1,"heights":{"__proto__":12}}');
		assert.deepEqual(await readFrameHeightsFile(page), new Map([['__proto__', 12]]));

		await rm(page.file);
		const target = join(page.workspaceRoot, 'elsewhere.json');
		await writeFile(target, '{"version":1,"heights":{"a":10}}');
		await symlink(target, page.file);
		stderr.mockClear();
		assert.deepEqual(await readFrameHeightsFile(page), new Map());
		assert.equal(stderr.mock.calls.length, 1);
	} finally {
		stderr.mockRestore();
	}
});

test('writeFrameHeightsFile: sorted keys, ceiled and capped values, __proto__ kept, unchanged bytes skip the write', async () => {
	const page = await makePage();
	await writeFrameHeightsFile(
		page,
		new Map([
			['b', 100.2],
			['__proto__', 7],
			['B', 50],
			['a', 0.1],
			['huge', MAX_FRAME_HEIGHT + 1],
			['gone', 0],
		]),
	);
	const text = await readFile(page.file, 'utf8');
	assert.equal(
		text,
		'{\n  "version": 1,\n  "heights": {\n    "B": 50,\n    "__proto__": 7,\n    "a": 1,\n    "b": 101\n  }\n}\n',
	);
	assert.deepEqual(Object.keys((JSON.parse(text) as { heights: object }).heights), [
		'B',
		'__proto__',
		'a',
		'b',
	]);
	assert.deepEqual(
		await readFrameHeightsFile(page),
		new Map([
			['B', 50],
			['__proto__', 7],
			['a', 1],
			['b', 101],
		]),
	);
	const before = (await stat(page.file)).mtimeMs;
	await new Promise((resolve) => setTimeout(resolve, 20));
	await writeFrameHeightsFile(page, await readFrameHeightsFile(page));
	assert.equal((await stat(page.file)).mtimeMs, before);
});

test('writeFrameHeightsFile never creates a missing page folder', async () => {
	const workspaceRoot = await makeWorkspace([]);
	const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	try {
		await writeFrameHeightsFile({ workspaceRoot, pageId: FIRST_PAGE_ID }, new Map([['a', 10]]));
		assert.equal(stderr.mock.calls.length, 1);
	} finally {
		stderr.mockRestore();
	}
	assert.deepEqual(await readdir(workspaceRoot), []);
});

test('artboardFilePath resolves a relative workspace root against the cwd', () => {
	const path = artboardFilePath({ workspaceRoot: 'some/root', pageId: 'page-2' }, 'hero');
	assert.ok(isAbsolute(path));
	assert.equal(
		path,
		resolve(process.cwd(), 'some/root', '.vibeboard', 'pages', 'page-2', 'artboards', 'hero.html'),
	);
});
