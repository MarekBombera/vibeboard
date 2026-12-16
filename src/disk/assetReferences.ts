import { type DefaultTreeAdapterMap, defaultTreeAdapter, html as parse5Html } from 'parse5';

import {
	ASSET_REFERENCE_POSITIONS,
	type AssetReferenceAttribute,
	assetName,
	CSS_URL,
	cssUrlValue,
	srcsetCandidates,
} from '../webview/assetUrls';
import { parseArtboardDocument } from './commentTarget';
import { MAX_FRAME_ASSETS } from './layout';

// The disk side of the stamper's static asset references (stampArtboardHtml.ts): the same
// positions, read from the raw source so a range can be spliced with every other byte unchanged.
// ponytail: parse5 parses with scripting on, so <noscript> content is text and its references are
// not found, while the stamper's DOMParser resolves them. Upgrade path: a second parse with
// scripting off.

type TreeNode = DefaultTreeAdapterMap['node'];
type TreeElement = DefaultTreeAdapterMap['element'];

/** UTF-16 offsets into the HTML, end exclusive. */
export type SourceRange = { start: number; end: number };

export type AssetReference = { name: string; range: SourceRange };

const ASCII_WHITESPACE = new Set(['\t', '\n', '\f', '\r', ' ']);

/** Every node with its template flag, in document order; template content is walked too. */
export const walkSourceNodes = function* (
	document: DefaultTreeAdapterMap['document'],
): Generator<{ node: TreeNode; inTemplate: boolean }> {
	// Explicit stack (deep files cannot overflow); children pushed in reverse for document order.
	const stack: { node: TreeNode; inTemplate: boolean }[] = [{ node: document, inTemplate: false }];
	for (let entry = stack.pop(); entry !== undefined; entry = stack.pop()) {
		yield entry;
		const { node, inTemplate } = entry;
		const children: { node: TreeNode; inTemplate: boolean }[] = [];
		if ('childNodes' in node) {
			for (const child of node.childNodes) {
				children.push({ node: child, inTemplate });
			}
		}
		if (defaultTreeAdapter.isElementNode(node) && 'content' in node) {
			for (const child of node.content.childNodes) {
				children.push({ node: child, inTemplate: true });
			}
		}
		for (let index = children.length - 1; index >= 0; index -= 1) {
			const child = children[index];
			if (child !== undefined) {
				stack.push(child);
			}
		}
	}
};

/** The raw value range inside one attribute's source span (`name="value"`), edges trimmed. */
export const attributeValueRange = (html: string, span: SourceRange): SourceRange | undefined => {
	const equals = html.indexOf('=', span.start);
	if (equals === -1 || equals >= span.end) {
		return undefined;
	}
	let start = equals + 1;
	while (start < span.end && ASCII_WHITESPACE.has(html.charAt(start))) {
		start += 1;
	}
	let end = span.end;
	const quote = html.charAt(start);
	if (quote === '"' || quote === "'") {
		start += 1;
		end = html.lastIndexOf(quote, span.end - 1);
		if (end < start) {
			return undefined;
		}
	}
	while (start < end && ASCII_WHITESPACE.has(html.charAt(start))) {
		start += 1;
	}
	while (end > start && ASCII_WHITESPACE.has(html.charAt(end - 1))) {
		end -= 1;
	}
	return { start, end };
};

const isHtmlElement = (node: TreeNode): node is TreeElement =>
	defaultTreeAdapter.isElementNode(node) && node.namespaceURI === parse5Html.NS.HTML;

/** Whether `element`'s `attribute` is one of the stamper's positions. */
export const isAssetPosition = (element: TreeElement, attribute: string): boolean => {
	if (!isHtmlElement(element)) {
		return false;
	}
	const parent = element.parentNode;
	return ASSET_REFERENCE_POSITIONS.some(
		(position) =>
			position.attribute === attribute &&
			position.tag === element.tagName &&
			(position.parents === undefined ||
				(parent !== null && isHtmlElement(parent) && position.parents.includes(parent.tagName))),
	);
};

/** The raw text between a <style> or <script>'s tags. */
export const rawTextRange = (element: TreeElement): SourceRange | undefined => {
	const location = element.sourceCodeLocation;
	const start = location?.startTag?.endOffset;
	if (location === undefined || location === null || start === undefined) {
		return undefined;
	}
	return { start, end: location.endTag?.startOffset ?? location.endOffset };
};

/** Each url() value range in a <style>'s raw text, without its quotes, trimmed like assetName. */
export const cssUrlRanges = (html: string, text: SourceRange): SourceRange[] =>
	[...html.slice(text.start, text.end).matchAll(CSS_URL)].map((match) => {
		const value = cssUrlValue(match.slice(1));
		const prefix = /^url\(\s*["']?/i.exec(match[0])?.[0].length ?? 0;
		let start = text.start + match.index + prefix;
		let end = start + value.length;
		while (start < end && ASCII_WHITESPACE.has(html.charAt(start))) {
			start += 1;
		}
		while (end > start && ASCII_WHITESPACE.has(html.charAt(end - 1))) {
			end -= 1;
		}
		return { start, end };
	});

// Character references and CDATA decode in foreign content, so raw text there is not the value.
export const isEncodedForeignStyle = (raw: string): boolean =>
	raw.includes('&') || raw.includes('<');

const ORDER: readonly (AssetReferenceAttribute | 'style')[] = ['src', 'poster', 'srcset', 'style'];

/**
 * Every static `assets/` reference the stamper loads, in its order (src, poster, srcset, then
 * <style> url(), each in document order), limited to the first MAX_FRAME_ASSETS distinct names.
 */
export const assetReferences = (html: string): AssetReference[] => {
	const byKind = new Map<AssetReferenceAttribute | 'style', AssetReference[]>(
		ORDER.map((kind) => [kind, []]),
	);
	const add = (kind: AssetReferenceAttribute | 'style', range: SourceRange): void => {
		const name = assetName(html.slice(range.start, range.end));
		if (name !== undefined) {
			byKind.get(kind)?.push({ name, range });
		}
	};
	for (const { node, inTemplate } of walkSourceNodes(parseArtboardDocument(html))) {
		if (inTemplate || !defaultTreeAdapter.isElementNode(node)) {
			continue;
		}
		if (node.tagName === 'style') {
			const text = rawTextRange(node);
			const foreign = node.namespaceURI !== parse5Html.NS.HTML;
			if (
				text !== undefined &&
				!(foreign && isEncodedForeignStyle(html.slice(text.start, text.end)))
			) {
				for (const range of cssUrlRanges(html, text)) {
					add('style', range);
				}
			}
			continue;
		}
		for (const attribute of ['src', 'poster', 'srcset'] as const) {
			const span = node.sourceCodeLocation?.attrs?.[attribute];
			if (span === undefined || !isAssetPosition(node, attribute)) {
				continue;
			}
			const value = attributeValueRange(html, { start: span.startOffset, end: span.endOffset });
			if (value === undefined || html.slice(value.start, value.end).includes('&')) {
				continue;
			}
			if (attribute === 'srcset') {
				for (const { url, start } of srcsetCandidates(html.slice(value.start, value.end))) {
					add('srcset', { start: value.start + start, end: value.start + start + url.length });
				}
			} else {
				add(attribute, value);
			}
		}
	}
	const names = new Set<string>();
	return ORDER.flatMap((kind) => byKind.get(kind) ?? []).filter(({ name }) => {
		if (!names.has(name) && names.size >= MAX_FRAME_ASSETS) {
			return false;
		}
		names.add(name);
		return true;
	});
};

/** Replaces each range with its text; ranges must not overlap. */
export const spliceRanges = (
	html: string,
	replacements: readonly { range: SourceRange; text: string }[],
): string => {
	const sorted = [...replacements].sort((left, right) => left.range.start - right.range.start);
	const parts: string[] = [];
	let cursor = 0;
	for (const { range, text } of sorted) {
		if (range.start < cursor || range.end > html.length || range.start > range.end) {
			throw new RangeError('spliceRanges: overlapping or out-of-bounds ranges.');
		}
		parts.push(html.slice(cursor, range.start), text);
		cursor = range.end;
	}
	parts.push(html.slice(cursor));
	return parts.join('');
};

/** The preview copy: each reference whose name has a data: URL gets it; the rest stays. */
export const inlineAssetReferences = ({
	html,
	references = assetReferences(html),
	dataUrls,
}: {
	html: string;
	// The html's assetReferences when the caller has them already (one parse per export, F-602).
	references?: readonly AssetReference[];
	dataUrls: ReadonlyMap<string, string>;
}): string =>
	spliceRanges(
		html,
		references.flatMap(({ name, range }) => {
			const text = dataUrls.get(name);
			return text === undefined ? [] : [{ range, text }];
		}),
	);
