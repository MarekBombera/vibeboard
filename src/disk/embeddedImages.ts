import { createHash } from 'node:crypto';

import { defaultTreeAdapter, html as parse5Html } from 'parse5';

import {
	assetReferences,
	attributeValueRange,
	cssUrlRanges,
	isAssetPosition,
	isEncodedForeignStyle,
	rawTextRange,
	type SourceRange,
	spliceRanges,
	walkSourceNodes,
} from './assetReferences';
import { parseArtboardDocument } from './commentTarget';
import { ASSET_MIME_TYPES, EMBEDDED_IMAGE_WARN_BYTES, MAX_ASSET_BYTES } from './layout';

// 15g1: base64 images inside artboard HTML. The warning is a text scan of an MCP write; the
// extraction plan reads the stamper's positions from the raw source (assetReferences.ts) so a
// rewrite changes only those bytes.

const WARN_IMAGES_LISTED = 5;

const HEADER = String.raw`data:image\/([a-z0-9.+-]+)((?:;[^;,=\s]+=[^;,\s]*)*);base64,`;

// A run of base64 characters that may wrap over lines; it starts and ends on a base64 character.
// Whitespace continues the run only across a line break, so the next word on the line (` 1x`,
// ` alt=a`, prose) stays out of the image's identity (F-601).
const WARN_SCAN = new RegExp(
	String.raw`${HEADER}([A-Za-z0-9+/=]+(?:[\t\f\r ]*\n[\t\n\f\r ]*[A-Za-z0-9+/=]+)*)`,
	'gi',
);

// A whole value at an extractable position; the payload runs to the value's end.
const VALUE_SHAPE = new RegExp(String.raw`^${HEADER}(.*)$`, 'is');

const OCCURRENCE = /data:image\//gi;

const ASCII_WHITESPACE_RUN = /[\t\n\f\r ]+/g;

const STRICT_BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** A write's warning about images it added (15g1); on MCP write results as `embeddedImages`. */
export type EmbeddedImageWarning = {
	count: number;
	images: { mime: string; bytes: number }[];
	next: string;
};

/** Why an embedded image stays in the HTML; the order is the order results list them in. */
export const SKIP_REASONS = [
	'template',
	'script',
	'comment',
	'srcset',
	'style-attribute',
	'other-place',
	'encoded',
	'not-base64',
	'too-large',
	'unlisted-type',
	'bad-base64',
	'type-mismatch',
	'asset-cap',
	'name-conflict',
] as const;

export type SkipReason = (typeof SKIP_REASONS)[number];

type PlannedImage = {
	// '<16 hex of the SHA-256>.<ext>'
	name: string;
	mime: string;
	bytes: Uint8Array;
	// One per reference, ascending, never overlapping.
	ranges: SourceRange[];
};

export type ExtractionPlan = {
	// In order of first reference.
	images: PlannedImage[];
	skipped: Map<SkipReason, number>;
	// The distinct names of assetReferences(html), for the frame's asset cap.
	existingAssetNames: Set<string>;
};

// The first extension per image type, so a name never takes its extension from HTML text.
const EXTENSION_BY_MIME = new Map<string, string>();
for (const [extension, mime] of Object.entries(ASSET_MIME_TYPES)) {
	if (mime.startsWith('image/') && !EXTENSION_BY_MIME.has(mime)) {
		EXTENSION_BY_MIME.set(mime, extension);
	}
}

const stripWhitespace = (payload: string): string => payload.replaceAll(ASCII_WHITESPACE_RUN, '');

// The payload before its last line break, or undefined on one line. A run may end in the next
// line's first word (`\nalt=a`, prose): a text scan cannot tell it from a short last base64 line.
const headBeforeLastLine = (payload: string): string | undefined => {
	const lastBreak = payload.lastIndexOf('\n');
	return lastBreak === -1 ? undefined : stripWhitespace(payload.slice(0, lastBreak));
};

// Decoded size from the base64 length alone, so no write has to decode.
const estimatedBytes = (stripped: string): number => {
	const padding = stripped.endsWith('==') ? 2 : stripped.endsWith('=') ? 1 : 0;
	return Math.floor((stripped.length * 3) / 4) - padding;
};

const hasBytes = (bytes: Uint8Array, expected: readonly number[], offset = 0): boolean =>
	expected.every((byte, index) => bytes[offset + index] === byte);

const ascii = (text: string): number[] => [...Buffer.from(text, 'latin1')];

const isSvgText = (bytes: Uint8Array): boolean => {
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes).toLowerCase().includes('<svg');
	} catch {
		return false;
	}
};

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const MAGIC: Readonly<Record<string, (bytes: Uint8Array) => boolean>> = {
	'image/png': (bytes) => hasBytes(bytes, PNG),
	'image/apng': (bytes) => hasBytes(bytes, PNG),
	'image/jpeg': (bytes) => hasBytes(bytes, [0xff, 0xd8, 0xff]),
	'image/gif': (bytes) => hasBytes(bytes, ascii('GIF87a')) || hasBytes(bytes, ascii('GIF89a')),
	'image/webp': (bytes) => hasBytes(bytes, ascii('RIFF')) && hasBytes(bytes, ascii('WEBP'), 8),
	'image/avif': (bytes) =>
		hasBytes(bytes, ascii('ftyp'), 4) &&
		(hasBytes(bytes, ascii('avif'), 8) || hasBytes(bytes, ascii('avis'), 8)),
	'image/bmp': (bytes) => hasBytes(bytes, ascii('BM')),
	'image/x-icon': (bytes) => hasBytes(bytes, [0x00, 0x00, 0x01, 0x00]),
	'image/svg+xml': isSvgText,
};

/** The warning for images this write added over EMBEDDED_IMAGE_WARN_BYTES, or undefined. */
export const embeddedImageWarning = ({
	html,
	baseHtml,
	artboardId,
	pageId,
}: {
	html: string;
	baseHtml: string;
	artboardId: string;
	pageId: string;
}): EmbeddedImageWarning | undefined => {
	// Each image counts as itself and as its payload without its last line (F-607): an image matches
	// the base when either form does, so the word after a wrapped run never makes it new.
	// ponytail: an image equal to a base one up to its last line counts as already there, and its
	// bytes may include that next word (a few bytes). Upgrade path: parse, as the plan does.
	const identities = (match: RegExpMatchArray): string[] => {
		const mime = (match[1] ?? '').toLowerCase();
		const payload = match[3] ?? '';
		const head = headBeforeLastLine(payload);
		return [stripWhitespace(payload), ...(head === undefined ? [] : [head])].map(
			(stripped) => `${mime};${stripped}`,
		);
	};
	const inBase = new Set([...baseHtml.matchAll(WARN_SCAN)].flatMap(identities));
	const images: { mime: string; bytes: number }[] = [];
	for (const match of html.matchAll(WARN_SCAN)) {
		const mime = `image/${(match[1] ?? '').toLowerCase()}`;
		const bytes = estimatedBytes(stripWhitespace(match[3] ?? ''));
		if (
			bytes > EMBEDDED_IMAGE_WARN_BYTES &&
			!identities(match).some((identity) => inBase.has(identity))
		) {
			images.push({ mime, bytes });
		}
	}
	if (images.length === 0) {
		return undefined;
	}
	return {
		count: images.length,
		images: images.slice(0, WARN_IMAGES_LISTED),
		next: `Embedded images over ${EMBEDDED_IMAGE_WARN_BYTES / 1024} KB cost tokens on every read. Call extract_images({ artboardId: "${artboardId}", pageId: "${pageId}" }) to move those in src, poster or <style> url() into .vibeboard/assets/.`,
	};
};

type ValueCheck = { image: Omit<PlannedImage, 'ranges'> } | { skip: SkipReason };

// Steps 3-7 of the decision order for one whole value at an extractable position. Exported for
// tests: a too-large value is cheap to check here and slow to parse in a document.
/** @internal */
export const checkEmbeddedImageValue = (value: string): ValueCheck => {
	const shape = VALUE_SHAPE.exec(value);
	if (shape === null) {
		return { skip: 'not-base64' };
	}
	const mime = `image/${(shape[1] ?? '').toLowerCase()}`;
	const stripped = stripWhitespace(shape[3] ?? '');
	if (estimatedBytes(stripped) > MAX_ASSET_BYTES) {
		return { skip: 'too-large' };
	}
	const extension = EXTENSION_BY_MIME.get(mime);
	if (extension === undefined) {
		return { skip: 'unlisted-type' };
	}
	// Node's decoder drops bad characters silently, so the bytes must re-encode to the same text.
	if (!STRICT_BASE64.test(stripped) || stripped.length % 4 !== 0) {
		return { skip: 'bad-base64' };
	}
	const bytes = Buffer.from(stripped, 'base64');
	if (bytes.toString('base64') !== stripped) {
		return { skip: 'bad-base64' };
	}
	if (MAGIC[mime]?.(bytes) !== true) {
		return { skip: 'type-mismatch' };
	}
	const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
	return { image: { name: `${hash}.${extension}`, mime, bytes: new Uint8Array(bytes) } };
};

/** Where each embedded image can move to assets/, and why each other one stays (pure). */
export const planImageExtraction = (html: string): ExtractionPlan => {
	const skipped = new Map<SkipReason, number>();
	const images = new Map<string, PlannedImage>();
	const occurrences = [...html.matchAll(OCCURRENCE)].map((match) => match.index);
	const accounted = new Set<number>();
	const skip = (reason: SkipReason): void => {
		skipped.set(reason, (skipped.get(reason) ?? 0) + 1);
	};
	// ponytail: every visited node scans every occurrence, O(nodes x occurrences): about 600 ms for a
	// 744 KB document with 3,000 images (F-584). Upgrade path: binary-search the sorted offsets.
	const each = (range: SourceRange, classify: (offset: number) => void): void => {
		for (const offset of occurrences) {
			if (offset >= range.start && offset < range.end && !accounted.has(offset)) {
				accounted.add(offset);
				classify(offset);
			}
		}
	};
	const candidate = ({ offset, value }: { offset: number; value: SourceRange }): void => {
		if (value.start !== offset) {
			skip('other-place');
			return;
		}
		const checked = checkEmbeddedImageValue(html.slice(value.start, value.end));
		if ('skip' in checked) {
			skip(checked.skip);
			return;
		}
		const planned = images.get(checked.image.name);
		if (planned === undefined) {
			images.set(checked.image.name, { ...checked.image, ranges: [value] });
		} else {
			planned.ranges.push(value);
		}
	};
	if (occurrences.length > 0) {
		for (const { node, inTemplate } of walkSourceNodes(parseArtboardDocument(html))) {
			const placed =
				(reason: SkipReason): ((offset: number) => void) =>
				() => {
					skip(inTemplate ? 'template' : reason);
				};
			if (defaultTreeAdapter.isCommentNode(node)) {
				const location = node.sourceCodeLocation;
				if (location !== undefined && location !== null) {
					each({ start: location.startOffset, end: location.endOffset }, placed('comment'));
				}
				continue;
			}
			if (defaultTreeAdapter.isTextNode(node)) {
				const location = node.sourceCodeLocation;
				const parent = node.parentNode;
				// <script> and <style> text is read from their raw range below.
				const rawParent =
					parent !== null &&
					defaultTreeAdapter.isElementNode(parent) &&
					(parent.tagName === 'script' || parent.tagName === 'style');
				if (!rawParent && location !== undefined && location !== null) {
					each({ start: location.startOffset, end: location.endOffset }, placed('other-place'));
				}
				continue;
			}
			if (!defaultTreeAdapter.isElementNode(node)) {
				continue;
			}
			for (const [name, span] of Object.entries(node.sourceCodeLocation?.attrs ?? {})) {
				each({ start: span.startOffset, end: span.endOffset }, (offset) => {
					if (inTemplate) {
						skip('template');
					} else if (name === 'srcset') {
						skip('srcset');
					} else if (name === 'style') {
						skip('style-attribute');
					} else if ((name === 'src' || name === 'poster') && isAssetPosition(node, name)) {
						const value = attributeValueRange(html, {
							start: span.startOffset,
							end: span.endOffset,
						});
						if (value === undefined || value.start !== offset) {
							skip('other-place');
						} else if (html.slice(value.start, value.end).includes('&')) {
							skip('encoded');
						} else {
							candidate({ offset, value });
						}
					} else {
						skip('other-place');
					}
				});
			}
			if (node.tagName !== 'script' && node.tagName !== 'style') {
				continue;
			}
			const text = rawTextRange(node);
			if (text === undefined) {
				continue;
			}
			if (inTemplate || node.tagName === 'script') {
				each(text, placed('script'));
				continue;
			}
			if (
				node.namespaceURI !== parse5Html.NS.HTML &&
				isEncodedForeignStyle(html.slice(text.start, text.end))
			) {
				each(text, () => {
					skip('encoded');
				});
				continue;
			}
			const urls = cssUrlRanges(html, text);
			each(text, (offset) => {
				const value = urls.find((range) => range.start === offset);
				if (value === undefined) {
					skip('other-place');
				} else {
					candidate({ offset, value });
				}
			});
		}
	}
	// Attributes parse5 dropped (a duplicate, one on an end tag) belong to no visited node.
	for (const offset of occurrences) {
		if (!accounted.has(offset)) {
			skip('other-place');
		}
	}
	for (const image of images.values()) {
		image.ranges.sort((left, right) => left.start - right.start);
	}
	return {
		images: [...images.values()],
		skipped,
		existingAssetNames: new Set(assetReferences(html).map(({ name }) => name)),
	};
};

/** The HTML with each range replaced by `assets/<name>`; every other byte stays. */
export const spliceImageReferences = ({
	html,
	ranges,
}: {
	html: string;
	ranges: readonly { range: SourceRange; name: string }[];
}): string =>
	spliceRanges(
		html,
		ranges.map(({ range, name }) => ({ range, text: `assets/${name}` })),
	);
