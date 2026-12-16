import assert from 'node:assert/strict';
import { beforeEach, test } from 'vite-plus/test';

import { assetName, assetReferenceSelector, clearAssets, loadAsset } from './assetUrls';

test('assetName: the decoded path under assets/, never above it', () => {
	const named: [string, string][] = [
		['assets/a b.png', 'a b.png'],
		['assets/a%20b.png', 'a b.png'],
		[' ./assets/img/č.png\n', 'img/č.png'],
		['assets/img/../a.png', 'a.png'],
		// The query and hash are dropped: the file is still hero.png.
		['assets/hero.png?v=2', 'hero.png'],
		['assets/hero.png#x', 'hero.png'],
		// The URL parser reads `\` as `/`.
		['assets/a\\b.png', 'a/b.png'],
	];
	for (const [ref, name] of named) {
		assert.equal(assetName(ref), name, ref);
	}
	for (const ref of [
		'assets/../pages/x.html',
		'assets/..\\pages\\x.html',
		'assets/..%2fpages%2fx.html',
		'assets/..%5Cpages%5Cx.html',
		'Assets/a.png',
		'/assets/a.png',
		'assets/',
		'assets/%E0%A4%A.png',
		'x/assets/a.png',
		// A scheme makes the rest absolute, outside the base.
		'assets/C:/x.png',
		'assets/https://x.test/a.png',
	]) {
		assert.equal(assetName(ref), undefined, ref);
	}
});

// A fake host: records requests, refuses `missing`, and names each copy by its count.
const fakeHost = () => {
	const asked: string[] = [];
	let fail = false;
	return {
		asked,
		failNext: () => {
			fail = true;
		},
		request: async (name: string): Promise<string | undefined> => {
			asked.push(name);
			if (fail) {
				fail = false;
				throw new TypeError('lost');
			}
			return name === 'missing.png' ? undefined : `data:${asked.length}`;
		},
	};
};

beforeEach(() => {
	clearAssets();
});

test('loadAsset asks the host once for two calls', async () => {
	const { request, asked } = fakeHost();
	const [first, second] = await Promise.all([
		loadAsset('a.png', request),
		loadAsset('a.png', request),
	]);
	assert.equal(first, 'data:1');
	assert.equal(second, 'data:1');
	assert.equal(await loadAsset('a.png', request), 'data:1');
	assert.deepEqual(asked, ['a.png']);
});

test('a refused asset is not cached, a thrown request neither', async () => {
	const { request, asked, failNext } = fakeHost();
	assert.equal(await loadAsset('missing.png', request), undefined);
	assert.equal(await loadAsset('missing.png', request), undefined);
	failNext();
	assert.equal(await loadAsset('a.png', request), undefined);
	assert.equal(await loadAsset('a.png', request), 'data:4');
	assert.deepEqual(asked, ['missing.png', 'missing.png', 'a.png', 'a.png']);
});

test('clearAssets forgets every copy, so the next load asks again', async () => {
	const { request, asked } = fakeHost();
	assert.equal(await loadAsset('a.png', request), 'data:1');
	clearAssets();
	assert.equal(await loadAsset('a.png', request), 'data:2');
	assert.equal(asked.length, 2);
});

test('a load that fails after a clear never drops the newer cached copy', async () => {
	let failFirst: (() => void) | undefined;
	const slow = async (): Promise<string | undefined> =>
		new Promise((_resolve, reject) => {
			failFirst = () => {
				reject(new TypeError('lost'));
			};
		});
	const first = loadAsset('a.png', slow);
	clearAssets();
	const { request, asked } = fakeHost();
	assert.equal(await loadAsset('a.png', request), 'data:1');
	failFirst?.();
	assert.equal(await first, undefined);
	assert.equal(await loadAsset('a.png', request), 'data:1');
	assert.equal(asked.length, 1);
});

test("assetReferenceSelector: the stamper's selectors, built from the shared positions", () => {
	assert.equal(
		assetReferenceSelector('src'),
		'img[src], video[src], video > source[src], picture > source[src]',
	);
	assert.equal(assetReferenceSelector('poster'), 'video[poster]');
	assert.equal(assetReferenceSelector('srcset'), 'img[srcset], picture > source[srcset]');
});
