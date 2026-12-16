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

// The static references a frame loads from assets/, shared by the stamper and the disk side
// (extraction, export): the stamper rewrites exactly these, so the disk side reads the same ones.
// <audio> stays out (spec): a <source> counts only inside <video> or <picture>.
export type AssetReferenceAttribute = 'src' | 'poster' | 'srcset';

export const ASSET_REFERENCE_POSITIONS: readonly {
	tag: string;
	attribute: AssetReferenceAttribute;
	// The element counts only as a child of one of these (`video > source`).
	parents?: readonly string[];
}[] = [
	{ tag: 'img', attribute: 'src' },
	{ tag: 'video', attribute: 'src' },
	{ tag: 'source', attribute: 'src', parents: ['video', 'picture'] },
	{ tag: 'video', attribute: 'poster' },
	{ tag: 'img', attribute: 'srcset' },
	{ tag: 'source', attribute: 'srcset', parents: ['picture'] },
];

/** The CSS selector for every position of one attribute, in list order. */
export const assetReferenceSelector = (attribute: AssetReferenceAttribute): string =>
	ASSET_REFERENCE_POSITIONS.filter((position) => position.attribute === attribute)
		.flatMap(({ tag, parents }) =>
			parents === undefined
				? [`${tag}[${attribute}]`]
				: parents.map((parent) => `${parent} > ${tag}[${attribute}]`),
		)
		.join(', ');

// `url(...)` inside a <style>. Global: use with matchAll or replace only, never exec or test.
// ponytail: no CSS tokenizer, so CSS escapes in a url() are not decoded and a url() inside a CSS
// string or comment matches too (extract_images rewrites it, F-586). Upgrade path: a CSS tokenizer.
export const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s'"]*))\s*\)/gi;

/** The url() value of one CSS_URL match's three groups (double, single or no quotes). */
export const cssUrlValue = (groups: readonly (string | undefined)[]): string =>
	groups[0] ?? groups[1] ?? groups[2] ?? '';

const ASCII_WHITESPACE = /[\t\n\f\r ]/;

// ponytail: a srcset URL holding a comma splits wrongly. Upgrade path: the HTML srcset parser.
/** A srcset value's candidates, split as the stamper splits them; `start` is the URL's offset. */
export const srcsetCandidates = (
	value: string,
): { url: string; descriptor: string; start: number }[] => {
	const candidates: { url: string; descriptor: string; start: number }[] = [];
	let offset = 0;
	for (const part of value.split(',')) {
		const candidate = part.trim();
		if (candidate !== '') {
			const start = offset + part.indexOf(candidate);
			const space = candidate.search(ASCII_WHITESPACE);
			candidates.push(
				space === -1
					? { url: candidate, descriptor: '', start }
					: {
							url: candidate.slice(0, space),
							descriptor: candidate.slice(space).trim(),
							start,
						},
			);
		}
		offset += part.length + 1;
	}
	return candidates;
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
