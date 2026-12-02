import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'vite-plus/test';

import { STABLE_SERVER_SYMLINK_LINE, newerStableServerLine } from './agentConnect';
import { syncStableServer } from './stableServer';

const tempDirs: string[] = [];

afterEach(async () => {
	await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const makeTemp = async (): Promise<string> => {
	const dir = await mkdtemp(join(tmpdir(), 'vibeboard-stable-'));
	tempDirs.push(dir);
	return dir;
};

const setup = async ({ withServer = true } = {}) => {
	const extensionRoot = await makeTemp();
	const home = await makeTemp();
	if (withServer) {
		await mkdir(join(extensionRoot, 'dist'));
		await writeFile(join(extensionRoot, 'dist', 'mcp.js'), 'server bytes\n');
	}
	await mkdir(join(extensionRoot, 'skills', 'vibeboard'), { recursive: true });
	await writeFile(join(extensionRoot, 'skills', 'vibeboard', 'SKILL.md'), '# skill\n');
	const lines: string[] = [];
	const args = { extensionRoot, home, bundled: '0.5.0', log: (line: string) => lines.push(line) };
	return { extensionRoot, home, lines, args };
};

const serverDir = (home: string, ...names: string[]): string =>
	join(home, '.vibeboard', 'server', ...names);

const TARGETS = [['dist', 'mcp.cjs'], ['skills', 'vibeboard', 'SKILL.md'], ['version']] as const;

const listTmp = async (dir: string): Promise<string[]> =>
	(await readdir(dir, { recursive: true })).filter((name) => name.endsWith('.tmp'));

const assertCopied = async (home: string): Promise<void> => {
	assert.equal(await readFile(serverDir(home, 'dist', 'mcp.cjs'), 'utf8'), 'server bytes\n');
	assert.equal(
		await readFile(serverDir(home, 'skills', 'vibeboard', 'SKILL.md'), 'utf8'),
		'# skill\n',
	);
	assert.equal(await readFile(serverDir(home, 'version'), 'utf8'), '0.5.0\n');
	assert.deepEqual(await listTmp(home), []);
};

test('first sync copies all three targets; a second rewrites nothing', async () => {
	const { home, args } = await setup();
	await syncStableServer(args);
	await assertCopied(home);
	const mtimes = await Promise.all(
		TARGETS.map(async (target) => (await stat(serverDir(home, ...target))).mtimeMs),
	);
	await syncStableServer(args);
	assert.deepEqual(
		await Promise.all(
			TARGETS.map(async (target) => (await stat(serverDir(home, ...target))).mtimeMs),
		),
		mtimes,
	);
});

test('a symlinked ~/.vibeboard/server or ~/.vibeboard is left alone', async () => {
	for (const linkAt of [['.vibeboard', 'server'], ['.vibeboard']]) {
		const { home, lines, args } = await setup();
		const elsewhere = await makeTemp();
		await mkdir(join(home, ...linkAt.slice(0, -1)), { recursive: true });
		await symlink(elsewhere, join(home, ...linkAt));
		await syncStableServer(args);
		assert.deepEqual(await readdir(elsewhere), [], linkAt.join('/'));
		assert.deepEqual(lines, [STABLE_SERVER_SYMLINK_LINE]);
	}
});

test('a newer installed version is never overwritten', async () => {
	const { home, lines, args } = await setup();
	await mkdir(serverDir(home), { recursive: true });
	await writeFile(serverDir(home, 'version'), '9.9.9\n');
	await syncStableServer(args);
	assert.deepEqual(await readdir(serverDir(home)), ['version']);
	assert.deepEqual(lines, [newerStableServerLine({ installed: '9.9.9', bundled: '0.5.0' })]);
});

test('a missing source rejects before the version file is written; a later sync still runs', async () => {
	const { extensionRoot, home, args } = await setup({ withServer: false });
	await assert.rejects(syncStableServer(args));
	await assert.rejects(stat(serverDir(home, 'version')));
	await mkdir(join(extensionRoot, 'dist'));
	await writeFile(join(extensionRoot, 'dist', 'mcp.js'), 'server bytes\n');
	await syncStableServer(args);
	await assertCopied(home);
});

test('two syncs started together both resolve and leave no temp file', async () => {
	const { home, args } = await setup();
	await Promise.all([syncStableServer(args), syncStableServer(args)]);
	await assertCopied(home);
});

test('a symlink below ~/.vibeboard/server is never written through', async () => {
	const { home, lines, args } = await setup();
	const elsewhere = await makeTemp();
	await mkdir(serverDir(home), { recursive: true });
	await symlink(elsewhere, serverDir(home, 'dist'));
	await syncStableServer(args);
	assert.deepEqual(await readdir(elsewhere), []);
	assert.deepEqual(lines, [STABLE_SERVER_SYMLINK_LINE]);
});
