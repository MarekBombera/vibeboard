import assert from 'node:assert/strict';
import {
	link,
	mkdir,
	mkdtemp,
	open,
	readdir,
	readFile,
	realpath,
	rm,
	stat,
	symlink,
	truncate,
	writeFile,
} from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test, vi } from 'vite-plus/test';

import { fake } from '../testing/fake';
import { quoteAssetName, readAsset, readAssetBytes, writeAsset } from './assets';
import { AssetRefusedError, DiskError } from './errors';
import { MAX_ASSET_MB } from './layout';

// realpath stays real unless a test swaps it, to reach the checks the lstat walk shadows.
vi.mock('node:fs/promises', async (importOriginal) => {
	const actual = await importOriginal<typeof import('node:fs/promises')>();
	return { ...actual, open: vi.fn(actual.open), realpath: vi.fn(actual.realpath) };
});

let root = '';
let assetsDir = '';
let outside = '';

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'vibeboard-assets-'));
	assetsDir = join(root, '.vibeboard', 'assets');
	outside = join(root, 'outside');
	await mkdir(assetsDir, { recursive: true });
	await mkdir(outside);
	await writeFile(join(outside, 'secret.png'), 'secret');
});

afterEach(async () => {
	vi.mocked(realpath).mockRestore();
	vi.mocked(open).mockRestore();
	await rm(root, { recursive: true, force: true });
});

const read = async (name: string) => readAsset({ workspaceRoot: root, name });

const assertRefused = async (name: string): Promise<void> => {
	const result = await read(name);
	assert.ok('refused' in result, `${JSON.stringify(name)} must be refused`);
	assert.ok(result.refused instanceof AssetRefusedError);
	assert.equal(result.refused.code, 'ASSET_REFUSED');
};

test('reads an asset as a data: URL typed by its extension, in a sub-folder too', async () => {
	await writeFile(join(assetsDir, 'Hero.PNG'), 'png-bytes');
	await mkdir(join(assetsDir, 'icons'));
	await writeFile(join(assetsDir, 'icons', 'logo.svg'), '<svg/>');
	assert.deepEqual(await read('Hero.PNG'), {
		dataUrl: `data:image/png;base64,${Buffer.from('png-bytes').toString('base64')}`,
	});
	assert.deepEqual(await read('icons/logo.svg'), {
		dataUrl: `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`,
	});
});

test('refuses a symlink at every level', async () => {
	await symlink(join(outside, 'secret.png'), join(assetsDir, 'key.png'));
	await assertRefused('key.png');
	await symlink(outside, join(assetsDir, 'linked'));
	await assertRefused('linked/secret.png');

	await rm(assetsDir, { recursive: true });
	await symlink(outside, assetsDir);
	await assertRefused('secret.png');

	await rm(join(root, '.vibeboard'), { recursive: true });
	await mkdir(join(outside, 'assets'));
	await writeFile(join(outside, 'assets', 'secret.png'), 'secret');
	await symlink(outside, join(root, '.vibeboard'));
	await assertRefused('secret.png');
});

test('refuses a name that is not a plain path under assets/', async () => {
	await writeFile(join(assetsDir, 'a.png'), 'x');
	for (const name of [
		'',
		'../outside/secret.png',
		'/etc/a.png',
		'a\\b.png',
		'a\0.png',
		'a.png::$DATA',
		'C:a.png',
		'a.png.',
		'a.png ',
		'dir./a.png',
		'a//a.png',
		'./a.png',
		'1/2/3/4/5/6/7/8/a.png',
	]) {
		await assertRefused(name);
	}
});

test('refuses a control character in a name, even when that file exists', async () => {
	for (const name of ['a\n[error] forged.png', 'a\u007f.png']) {
		await writeFile(join(assetsDir, name), 'x');
		await assertRefused(name);
	}
});

test('a refusal names the asset quoted, so a hostile name stays one log line', async () => {
	const result = await read('missing\u2028\u0085\u202e.png');
	assert.ok('refused' in result);
	assert.ok(
		result.refused.message.startsWith(String.raw`Asset "missing\u2028\u0085\u202e.png" refused: `),
		result.refused.message,
	);
});

test('quoteAssetName escapes every format character, C1 and the grapheme joiner (F-536)', () => {
	assert.equal(
		quoteAssetName('a\u0085\u061c\u00ad\u034f\u180e\u{e0041}.png'),
		String.raw`"a\u0085\u061c\u00ad\u034f\u180e\udb40\udc41.png"`,
	);
	assert.equal(quoteAssetName('plain-é.png'), '"plain-é.png"');
});

test('refuses an unknown type, a folder, a missing file and a file used as a folder', async () => {
	await writeFile(join(assetsDir, 'page.html'), '<p>');
	await mkdir(join(assetsDir, 'folder.png'));
	await writeFile(join(assetsDir, 'a.png'), 'x');
	await assertRefused('page.html');
	// Own keys only: a prototype key is no type.
	await writeFile(join(assetsDir, 'a.constructor'), 'x');
	await writeFile(join(assetsDir, 'a.__proto__'), 'x');
	await assertRefused('a.constructor');
	await assertRefused('a.__proto__');
	await assertRefused('folder.png');
	await assertRefused('missing.png');
	// ENOTDIR: refused, never thrown.
	await assertRefused('a.png/b.png');
});

test(`refuses a file over ${MAX_ASSET_MB} MB`, async () => {
	const big = join(assetsDir, 'big.webm');
	await writeFile(big, '');
	// Sparse: nothing is written.
	await truncate(big, MAX_ASSET_MB * 1024 * 1024 + 1);
	await assertRefused('big.webm');
});

test('refuses a file whose real path leaves assets/ or is another file (a swap after the walk)', async () => {
	await writeFile(join(assetsDir, 'a.png'), 'a');
	await writeFile(join(assetsDir, 'b.png'), 'b');
	const realRealpath = (
		await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
	).realpath;
	const swapTo = (target: string) => {
		vi.mocked(realpath).mockImplementation(async (path) =>
			String(path).endsWith('a.png') ? realRealpath(target) : realRealpath(path),
		);
	};
	// Same inode, path outside: only the assets/ prefix check refuses it.
	await link(join(assetsDir, 'a.png'), join(outside, 'a-link.png'));
	swapTo(join(outside, 'a-link.png'));
	await assertRefused('a.png');
	// Path inside, another inode: only the dev/ino match refuses it.
	swapTo(join(assetsDir, 'b.png'));
	await assertRefused('a.png');
});

test('refuses a file that shrinks or grows while it is read', async () => {
	await writeFile(join(assetsDir, 'a.png'), 'abcd');
	const realOpen = (await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises'))
		.open;
	// The real handle, but each read gives `bytesRead` bytes: 0 is a file cut short, a full request
	// one that keeps growing.
	const readAs = (bytesRead: (length: number) => number) => {
		vi.mocked(open).mockImplementationOnce(async (...args) => {
			const handle = await realOpen(...args);
			return fake<FileHandle>({
				stat: handle.stat.bind(handle),
				close: async () => handle.close(),
				// `fake`: read's overloads take no single test double.
				read: fake<FileHandle['read']>(
					async (_buffer: Buffer, _offset: number, length: number) => ({
						bytesRead: bytesRead(length),
					}),
				),
			});
		});
	};
	readAs(() => 0);
	await assertRefused('a.png');
	readAs((length) => length);
	await assertRefused('a.png');
	assert.ok('dataUrl' in (await read('a.png')));
});

test('a read whose caller gave up is refused, not encoded', async () => {
	await writeFile(join(assetsDir, 'a.png'), 'a');
	const result = await readAsset({
		workspaceRoot: root,
		name: 'a.png',
		signal: AbortSignal.abort(),
	});
	assert.ok('refused' in result);
});

const NAME = '0123456789abcdef.png';
const BYTES = Buffer.from('png-bytes');
const write = async (bytes: Uint8Array = BYTES, name = NAME) =>
	writeAsset({ workspaceRoot: root, name, bytes });

test('writeAsset writes once, then reuses identical bytes without touching the file', async () => {
	assert.equal(await write(), 'written');
	const read = await readAssetBytes({ workspaceRoot: root, name: NAME });
	assert.ok('bytes' in read);
	assert.deepEqual([read.bytes, read.mimeType], [BYTES, 'image/png']);
	const before = (await stat(join(assetsDir, NAME))).mtimeMs;
	await new Promise((resolve) => setTimeout(resolve, 20));
	assert.equal(await write(), 'reused');
	assert.equal((await stat(join(assetsDir, NAME))).mtimeMs, before);
});

test('writeAsset never overwrites other bytes, a symlink or a folder at the name', async () => {
	await writeFile(join(assetsDir, NAME), 'other');
	assert.equal(await write(), 'conflict');
	assert.equal(await readFile(join(assetsDir, NAME), 'utf8'), 'other');

	const linked = 'aaaaaaaaaaaaaaaa.png';
	await symlink(join(outside, 'secret.png'), join(assetsDir, linked));
	assert.equal(await write(BYTES, linked), 'conflict');
	assert.equal(await readFile(join(outside, 'secret.png'), 'utf8'), 'secret');

	const folder = 'bbbbbbbbbbbbbbbb.png';
	await mkdir(join(assetsDir, folder));
	assert.equal(await write(BYTES, folder), 'conflict');
	assert.deepEqual(await readdir(join(assetsDir, folder)), []);
});

test('writeAsset refuses a symlinked or file assets/ folder and writes nothing', async () => {
	await rm(assetsDir, { recursive: true });
	await symlink(outside, assetsDir);
	await assert.rejects(
		write(),
		(error: unknown) => error instanceof DiskError && error.message.includes('.vibeboard/assets/'),
	);
	assert.deepEqual((await readdir(outside)).sort(), ['secret.png']);

	await rm(assetsDir);
	await writeFile(assetsDir, '');
	await assert.rejects(write(), DiskError);
});

test('writeAsset creates a missing assets/ folder, also when two writes race to make it', async () => {
	await rm(assetsDir, { recursive: true });
	const results = await Promise.all([write(), write(BYTES, 'cccccccccccccccc.png')]);
	assert.deepEqual(results, ['written', 'written']);
	assert.deepEqual((await readdir(assetsDir)).sort(), [
		'0123456789abcdef.png',
		'cccccccccccccccc.png',
	]);
});
