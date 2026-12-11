// Frames load images and videos only as data: copies the chrome fetched from .vibeboard/assets/
// (through the webview's service worker). The frame itself never requests the vscode-resource URL:
// its host has a `+` no CSP source can name, and an opaque-origin frame's requests would skip the
// worker. Not blob: copies: Chromium refuses a chrome-made blob: URL in the sandboxed frame ("Not
// allowed to load local resource"; the frameCsp browser test proves the data: path).

import { MAX_ASSET_MB } from '../disk/layout';

const ASSET_PREFIX = /^(?:\.\/)?assets\//;

// An encoded separator stays under the base for URL, but a resource loader may decode it.
const ENCODED_SEPARATOR = /%2f|%5c/i;

const MAX_ASSET_BYTES = MAX_ASSET_MB * 1024 * 1024;

// A fetch that never answers would hold the frame back: every asset is awaited before it renders.
const ASSET_TIMEOUT_MS = 30_000;

const ASCII_WHITESPACE_EDGES = /^[\t\n\f\r ]+|[\t\n\f\r ]+$/g;

/** The absolute URL an `assets/` reference names under `assetsBase`, or undefined. */
export const assetUrl = (ref: string, assetsBase: string | null): string | undefined => {
	const value = ref.replace(ASCII_WHITESPACE_EDGES, '');
	const prefix = ASSET_PREFIX.exec(value)?.[0];
	if (assetsBase === null || prefix === undefined || ENCODED_SEPARATOR.test(value)) {
		return undefined;
	}
	try {
		const base = new URL(assetsBase).href;
		const url = new URL(value.slice(prefix.length), base).href;
		// Closes `..` escapes out of the assets folder.
		return url.startsWith(base) ? url : undefined;
	} catch {
		return undefined;
	}
};

type AssetIo = {
	// No HTTP cache: Reload from disk must see a replaced or finished file.
	fetch: (url: string) => Promise<Response>;
	toDataUrl: (blob: Blob) => Promise<string>;
};

const browserIo: AssetIo = {
	fetch: async (url) =>
		fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(ASSET_TIMEOUT_MS) }),
	toDataUrl: async (blob) =>
		new Promise((resolve, reject) => {
			const reader = new FileReader();
			// readAsDataURL always yields a string.
			reader.addEventListener('load', () => {
				resolve(reader.result as string);
			});
			reader.addEventListener('error', () => {
				reject(reader.error ?? new Error('The asset could not be read.'));
			});
			reader.readAsDataURL(blob);
		}),
};

// ponytail: no eviction within a panel's life, so memory is the sum of the distinct assets used (as
// base64 strings, a third larger than the files), and each frame's document and blob hold another
// copy of every asset it uses; MAX_ASSET_MB bounds one asset. Upgrade path: an LRU with a byte
// budget.
const assets = new Map<string, Promise<string | undefined>>();

/** A data: URL for one asset URL, fetched once per chrome; undefined when it cannot load. */
export const loadAsset = async (
	url: string,
	io: AssetIo = browserIo,
): Promise<string | undefined> => {
	const cached = assets.get(url);
	if (cached !== undefined) {
		return cached;
	}
	// ponytail: a missing or unreadable asset shows the browser's broken image and is never logged
	// (the chrome has no log channel). Upgrade: post it to the host's Output channel.
	const load = (async (): Promise<string | undefined> => {
		try {
			const response = await io.fetch(url);
			if (!response.ok || Number(response.headers.get('content-length')) > MAX_ASSET_BYTES) {
				return undefined;
			}
			const blob = await response.blob();
			return blob.size > MAX_ASSET_BYTES ? undefined : await io.toDataUrl(blob);
		} catch {
			return undefined;
		}
	})();
	assets.set(url, load);
	const dataUrl = await load;
	// Not cached, so a later stamp retries; only this load's entry (a clear may have replaced it).
	if (dataUrl === undefined && assets.get(url) === load) {
		assets.delete(url);
	}
	return dataUrl;
};

/** Reload from disk: forgets every copy, so the next stamp refetches. */
export const clearAssets = (): void => {
	assets.clear();
};
