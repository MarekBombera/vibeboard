// Frames load images and videos only as data: copies of .vibeboard/assets/ files the host read
// (asset:read, panelAssets.ts): the webview serves no workspace folder, since its roots check
// follows symlinks. Not blob: copies: Chromium refuses a chrome-made blob: URL in the sandboxed frame
// ("Not allowed to load local resource"; the frameCsp browser test proves the data: path).

const ASSET_PREFIX = /^(?:\.\/)?assets\//;

// An encoded separator stays under the base for URL, but decoding the name would split it.
const ENCODED_SEPARATOR = /%2f|%5c/i;

const ASCII_WHITESPACE_EDGES = /^[\t\n\f\r ]+|[\t\n\f\r ]+$/g;

// Any fixed base works: it only resolves `..` and drops a query or hash; the host re-checks the name.
const NAME_BASE = 'https://assets.invalid/assets/';
const NAME_BASE_PATH = '/assets/';

/** The path under .vibeboard/assets/ an `assets/` reference names, decoded, or undefined. */
export const assetName = (ref: string): string | undefined => {
	const value = ref.replace(ASCII_WHITESPACE_EDGES, '');
	const prefix = ASSET_PREFIX.exec(value)?.[0];
	if (prefix === undefined || ENCODED_SEPARATOR.test(value)) {
		return undefined;
	}
	try {
		const { pathname } = new URL(value.slice(prefix.length), NAME_BASE);
		// Closes `..` escapes out of the assets folder; `?v=2` and `#x` are dropped with the URL.
		if (!pathname.startsWith(NAME_BASE_PATH)) {
			return undefined;
		}
		const name = decodeURIComponent(pathname.slice(NAME_BASE_PATH.length));
		return name === '' ? undefined : name;
	} catch {
		return undefined;
	}
};

// ponytail: no eviction within a panel's life, so memory is the sum of the distinct assets used (as
// base64 strings, a third larger than the files), and each frame's document and blob hold another
// copy of every asset it uses; MAX_ASSET_MB bounds one asset. Upgrade path: an LRU with a byte
// budget.
const assets = new Map<string, Promise<string | undefined>>();

/** A data: URL for one asset name, asked of the host once per chrome; undefined when it cannot load. */
export const loadAsset = async (
	name: string,
	request: (name: string) => Promise<string | undefined>,
): Promise<string | undefined> => {
	const cached = assets.get(name);
	if (cached !== undefined) {
		return cached;
	}
	// The host logs why an asset was refused (panel.asset); the frame shows a broken image.
	const load = request(name).catch(() => undefined);
	assets.set(name, load);
	const dataUrl = await load;
	// Not cached, so a later stamp retries; only this load's entry (a clear may have replaced it).
	if (dataUrl === undefined && assets.get(name) === load) {
		assets.delete(name);
	}
	return dataUrl;
};

/** Reload from disk: forgets every copy, so the next stamp asks again. */
export const clearAssets = (): void => {
	assets.clear();
};
