import assert from 'node:assert/strict';
import { beforeEach, test } from 'vite-plus/test';

import { MAX_ASSET_MB } from '../disk/layout';
import { assetUrl, clearAssets, loadAsset } from './assetUrls';

test('assetUrl resolves under any webview base, normalized, and never above it', () => {
	for (const assetsBase of [
		'https://file%2B.vscode-resource.vscode-cdn.net/Users/me/w/.vibeboard/assets/',
		'https://file%2B.vscode-resource.vscode-cdn.net/Users/me/my work/.vibeboard/assets/',
		'https://file%2B.vscode-resource.vscode-cdn.net/Users/me/projekt-č/.vibeboard/assets/',
		'https://file%2B.vscode-resource.vscode-cdn.net/c%3A/w/.vibeboard/assets/',
	]) {
		const base = new URL(assetsBase).href;
		for (const ref of ['assets/a b.png', ' ./assets/img/č.png\n']) {
			const url = assetUrl(ref, assetsBase);
			assert.ok(url?.startsWith(base), `${assetsBase} ${ref} -> ${url}`);
		}
		for (const ref of ['assets/../pages/x.html', 'assets//x.png', 'assets/https://x.test/a.png']) {
			const url = assetUrl(ref, assetsBase);
			assert.ok(url === undefined || url.startsWith(base), `${ref} -> ${url}`);
		}
		assert.equal(assetUrl('assets/../pages/x.html', assetsBase), undefined);
		assert.equal(assetUrl('assets//x.png', assetsBase), undefined);
		assert.equal(assetUrl('Assets/a.png', assetsBase), undefined);
		assert.equal(assetUrl('/assets/a.png', assetsBase), undefined);
		assert.equal(assetUrl('assets/..%2fpages%2fx.html', assetsBase), undefined);
		assert.equal(assetUrl('assets/..%5Cpages%5Cx.html', assetsBase), undefined);
	}
	assert.equal(assetUrl('assets/a.png', null), undefined);
});

// A fake browser: records fetches, answers 404 for `missing`, and names each copy by its count.
const fakeIo = () => {
	const fetched: string[] = [];
	let fail = false;
	return {
		fetched,
		failNext: () => {
			fail = true;
		},
		io: {
			fetch: async (url: string) => {
				fetched.push(url);
				if (fail) {
					fail = false;
					throw new TypeError('network');
				}
				return new Response('x', { status: url.endsWith('missing.png') ? 404 : 200 });
			},
			toDataUrl: async () => `data:${fetched.length}`,
		},
	};
};

beforeEach(() => {
	clearAssets();
});

test('loadAsset fetches a URL once for two calls', async () => {
	const { io, fetched } = fakeIo();
	const [first, second] = await Promise.all([
		loadAsset('https://w/a.png', io),
		loadAsset('https://w/a.png', io),
	]);
	assert.equal(first, 'data:1');
	assert.equal(second, 'data:1');
	assert.equal(await loadAsset('https://w/a.png', io), 'data:1');
	assert.deepEqual(fetched, ['https://w/a.png']);
});

test('a failed fetch is not cached, a thrown one neither', async () => {
	const { io, fetched, failNext } = fakeIo();
	assert.equal(await loadAsset('https://w/missing.png', io), undefined);
	assert.equal(await loadAsset('https://w/missing.png', io), undefined);
	failNext();
	assert.equal(await loadAsset('https://w/a.png', io), undefined);
	assert.equal(await loadAsset('https://w/a.png', io), 'data:4');
	assert.deepEqual(fetched, [
		'https://w/missing.png',
		'https://w/missing.png',
		'https://w/a.png',
		'https://w/a.png',
	]);
});

test('clearAssets forgets every copy, so the next load refetches', async () => {
	const { io, fetched } = fakeIo();
	assert.equal(await loadAsset('https://w/a.png', io), 'data:1');
	clearAssets();
	assert.equal(await loadAsset('https://w/a.png', io), 'data:2');
	assert.equal(fetched.length, 2);
});

test('a load that fails after a clear never drops the newer cached copy', async () => {
	let failFirst: (() => void) | undefined;
	const slow = {
		fetch: async () =>
			new Promise<Response>((_resolve, reject) => {
				failFirst = () => {
					reject(new TypeError('network'));
				};
			}),
		toDataUrl: async () => 'data:slow',
	};
	const first = loadAsset('https://w/a.png', slow);
	clearAssets();
	const { io, fetched } = fakeIo();
	assert.equal(await loadAsset('https://w/a.png', io), 'data:1');
	failFirst?.();
	assert.equal(await first, undefined);
	assert.equal(await loadAsset('https://w/a.png', io), 'data:1');
	assert.equal(fetched.length, 1);
});

test('an asset over the size cap does not load, by header or by body', async () => {
	const cap = MAX_ASSET_MB * 1024 * 1024;
	const copies: number[] = [];
	const io = (response: Response) => ({
		fetch: async () => response,
		toDataUrl: async (blob: Blob) => {
			copies.push(blob.size);
			return 'data:x';
		},
	});
	const declared = new Response('x', { headers: { 'content-length': String(cap + 1) } });
	assert.equal(await loadAsset('https://w/declared.png', io(declared)), undefined);
	const big = new Response(new Uint8Array(cap + 1));
	assert.equal(await loadAsset('https://w/big.png', io(big)), undefined);
	const atCap = new Response(new Uint8Array(cap));
	assert.equal(await loadAsset('https://w/cap.png', io(atCap)), 'data:x');
	assert.deepEqual(copies, [cap]);
});
