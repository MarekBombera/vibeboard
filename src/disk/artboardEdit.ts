import { type DefaultTreeAdapterMap, defaultTreeAdapter, html as parse5Html } from 'parse5';

import {
	type ArtboardDocument,
	type ArtboardElement,
	parseArtboardDocument,
} from './commentTarget';
import { leadingWhitespaceLength, trailingWhitespaceLength } from './inlineStyle';
import {
	applyStyleChanges,
	type EditChange,
	type EditRefusal,
	hasLoneSurrogate,
	isRefusedEditText,
	normalizeEditText,
	type StyleChange,
} from './editValues';
import { EDIT_STYLE_FIELDS, MAX_EDIT_TEXT_CHARS, RAW_TEXT_ELEMENTS, VOID_ELEMENTS } from './layout';
import { isJsonRecord } from './parse';
import { entryOffset, numberedElements, tagNameEnd } from './sourceTags';

// One Edit-mode change to disk HTML, by source number: string splices at parse5 offsets change
// only the element's text or its inline style properties, or remove the whole element (its range),
// or moves the whole element past its adjacent element sibling (the two ranges swap); every other
// byte stays. Pure.

export type ArtboardEdit = { sourceNumber: number } & EditChange;

// movedTo: only a move sets it, the element's source number in the new document.
export type EditResult =
	| { ok: true; html: string; movedTo?: number }
	| { ok: false; refusal: EditRefusal };

type MoveDirection = 'earlier' | 'later';

type TargetArgs = { html: string; element: ArtboardElement };

type SourceRange = { start: number; end: number };

const LEADING_NEWLINE_DROPPED = new Set(['pre', 'listing']);

const NOT_REMOVABLE = new Set(['html', 'head', 'body']);

const ASCII_WHITESPACE_ONLY = /^[\t\n\f\r ]*$/;

const EMPTY_VALUE = /[\t\n\f\r ]*=/y;

// Spelled as a code point: the formatter would turn a \u00a0 escape into an invisible character.
const NO_BREAK_SPACE = String.fromCodePoint(0xa0);

const refuse = (refusal: EditRefusal): EditResult => ({ ok: false, refusal });

const isStyleChange = (entry: unknown): entry is StyleChange => {
	if (!isJsonRecord(entry)) {
		return false;
	}
	const { field, value } = entry;
	return EDIT_STYLE_FIELDS.some((styleField) => styleField === field) && typeof value === 'string';
};

// The untrusted edit's checked shape: `field: 'text'` selects the text variant, `field: 'delete'`
// the delete, `field: 'move'` the move, anything else must be the styles shape. undefined: none of
// them.
const checkedEdit = (
	edit: Record<string, unknown>,
):
	| { value: string; liveText: string }
	| { styles: readonly StyleChange[] }
	| { remove: { tagName: string } }
	| { move: { tagName: string; direction: MoveDirection } }
	| undefined => {
	const { field, value, liveText, styles, tagName, direction } = edit;
	if (field === 'delete') {
		return typeof tagName === 'string' ? { remove: { tagName } } : undefined;
	}
	if (field === 'move') {
		return typeof tagName === 'string' && (direction === 'earlier' || direction === 'later')
			? { move: { tagName, direction } }
			: undefined;
	}
	if (field === 'text') {
		return typeof value === 'string' && typeof liveText === 'string'
			? { value, liveText }
			: undefined;
	}
	if (!Array.isArray(styles)) {
		return undefined;
	}
	// Array.from fills holes with undefined: `every` skips holes, so a sparse list would pass.
	const changes: unknown[] = Array.from(styles);
	return changes.every(isStyleChange) ? { styles: changes } : undefined;
};

// A programming error, not a refusal: the caller passed a document parsed from other HTML. The
// start tag's own bounds anchor it, not its name: parse5 renames some tags (`<image>` is `img`).
const assertParsedFrom = (html: string, element: ArtboardElement): void => {
	const location = element.sourceCodeLocation;
	const startTag = location?.startTag;
	if (
		location === undefined ||
		location === null ||
		startTag === undefined ||
		location.endOffset > html.length ||
		html.charAt(startTag.startOffset) !== '<' ||
		html.charAt(startTag.endOffset - 1) !== '>'
	) {
		throw new Error('Edit core: the document was not parsed from this HTML.');
	}
};

const encodeText = (text: string): string =>
	text
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll(NO_BREAK_SPACE, '&nbsp;');

const normalizeNewlines = (text: string): string => text.replaceAll(/\r\n?/g, '\n');

type TextSplice = { html: string; spliceStart: number; expectedText: string };

// Where the encoded text goes: the trimmed middle of the element's one text node (its edge
// whitespace kept), or, with no text node, before the end tag (after the start tag if none).
const spliceText = ({
	html,
	element,
	value,
}: {
	html: string;
	element: ArtboardElement;
	value: string;
}): TextSplice | undefined => {
	const location = element.sourceCodeLocation;
	const startTagEnd = location?.startTag?.endOffset ?? 0;
	const contentEnd = location?.endTag?.startOffset ?? location?.endOffset ?? 0;
	const [textNode] = element.childNodes;
	if (textNode === undefined) {
		const insertAt = location?.endTag?.startOffset ?? startTagEnd;
		return {
			html: `${html.slice(0, insertAt)}${encodeText(value)}${html.slice(insertAt)}`,
			spliceStart: insertAt,
			expectedText: value,
		};
	}
	const textLocation = textNode.sourceCodeLocation;
	if (
		textLocation === undefined ||
		textLocation === null ||
		textLocation.startOffset < startTagEnd ||
		textLocation.endOffset > contentEnd
	) {
		return undefined;
	}
	const span = html.slice(textLocation.startOffset, textLocation.endOffset);
	const leading = span.slice(0, leadingWhitespaceLength(span));
	const trailing = span.slice(span.length - trailingWhitespaceLength(span.slice(leading.length)));
	// HTML drops one newline right after <pre> / <listing>; when parse5 tokenizes it with the
	// whitespace after it, the text location includes it but the node's value does not.
	const droppedNewline =
		element.namespaceURI === parse5Html.NS.HTML &&
		LEADING_NEWLINE_DROPPED.has(element.tagName) &&
		textLocation.startOffset === startTagEnd &&
		normalizeNewlines(leading).startsWith('\n');
	const middleStart = textLocation.startOffset + leading.length;
	const middleEnd = textLocation.endOffset - trailing.length;
	return {
		html: `${html.slice(0, middleStart)}${encodeText(value)}${html.slice(middleEnd)}`,
		spliceStart: middleStart,
		expectedText: `${normalizeNewlines(leading).slice(droppedNewline ? 1 : 0)}${value}${normalizeNewlines(trailing)}`,
	};
};

// Re-parse: every source number must stay on its element (offsets after the splice shift by the
// length change) and the text inside it. Catches text that restructures the page: <head> (the
// implied <body> takes over), empty table parts (foster-parenting), void elements, template,
// self-closing foreign elements.
// ponytail: one full re-parse per text edit (up to MAX_POSTED_ARTBOARD_HTML_CHARS). Upgrade path:
// seed cachedArtboardDocument's cache with the new document instead of discarding it.
const keepsStructure = ({
	html,
	entries,
	sourceNumber,
	splice,
}: {
	html: string;
	entries: ArtboardElement[][];
	sourceNumber: number;
	splice: TextSplice;
}): boolean => {
	const lengthChange = splice.html.length - html.length;
	const nextEntries = numberedElements(parseArtboardDocument(splice.html));
	const numbersKept =
		nextEntries.length === entries.length &&
		entries.every((entry, index) => {
			const offset = entryOffset(entry);
			const expected = offset < splice.spliceStart ? offset : offset + lengthChange;
			return entryOffset(nextEntries[index]) === expected;
		});
	const target = nextEntries[sourceNumber];
	const [edited] = target ?? [];
	if (!numbersKept || target?.length !== 1 || edited === undefined) {
		return false;
	}
	const [child, ...others] = edited.childNodes;
	if (splice.expectedText === '') {
		return child === undefined;
	}
	return (
		child !== undefined &&
		others.length === 0 &&
		defaultTreeAdapter.isTextNode(child) &&
		child.value === splice.expectedText
	);
};

const editText = ({
	html,
	element,
	sourceNumber,
	entries,
	value,
	liveText,
}: TargetArgs & {
	sourceNumber: number;
	entries: ArtboardElement[][];
	value: string;
	liveText: string;
}): EditResult => {
	const children = element.childNodes;
	if (
		(element.namespaceURI === parse5Html.NS.HTML && RAW_TEXT_ELEMENTS.has(element.tagName)) ||
		children.length > 1 ||
		(children[0] !== undefined && !defaultTreeAdapter.isTextNode(children[0]))
	) {
		return refuse('not-plain-text');
	}
	if (liveText.length > MAX_EDIT_TEXT_CHARS || hasLoneSurrogate(liveText)) {
		return refuse('invalid-value');
	}
	const text = normalizeEditText(value);
	if (isRefusedEditText(text)) {
		return refuse('invalid-value');
	}
	const [textNode] = children;
	const sourceText =
		textNode !== undefined && defaultTreeAdapter.isTextNode(textNode) ? textNode.value : '';
	if (liveText !== sourceText) {
		return refuse('text-changed');
	}
	const splice = spliceText({ html, element, value: text });
	if (splice === undefined) {
		return refuse('not-plain-text');
	}
	if (splice.html === html) {
		return { ok: true, html };
	}
	return keepsStructure({ html, entries, sourceNumber, splice })
		? { ok: true, html: splice.html }
		: refuse('not-plain-text');
};

type StyleAttribute = {
	start: number;
	end: number;
	name: string;
	styleText: string;
	// Where the style text sits in `html` when it is quoted; unquoted and valueless attributes
	// are rewritten whole, double-quoted.
	quoted?: { start: number; end: number };
};

const readStyleAttribute = (
	html: string,
	location: { startOffset: number; endOffset: number },
): StyleAttribute => {
	const { startOffset: start, endOffset: end } = location;
	const name = html.slice(start, start + 'style'.length);
	let index = start + name.length;
	// parse5 ends an empty unquoted value's location at the name (`style=>`); take the `=` too.
	if (end === index) {
		EMPTY_VALUE.lastIndex = index;
		return {
			start,
			end: EMPTY_VALUE.test(html) ? EMPTY_VALUE.lastIndex : end,
			name,
			styleText: '',
		};
	}
	index += leadingWhitespaceLength(html.slice(index, end));
	if (html.charAt(index) !== '=') {
		return { start, end, name, styleText: '' };
	}
	index += 1;
	index += leadingWhitespaceLength(html.slice(index, end));
	const quote = html.charAt(index);
	if ((quote === '"' || quote === "'") && end - index >= 2 && html.charAt(end - 1) === quote) {
		return {
			start,
			end,
			name,
			styleText: html.slice(index + 1, end - 1),
			quoted: { start: index + 1, end: end - 1 },
		};
	}
	return { start, end, name, styleText: html.slice(index, end) };
};

const editStyle = ({
	html,
	element,
	changes,
}: TargetArgs & { changes: readonly StyleChange[] }): EditResult => {
	const startTag = element.sourceCodeLocation?.startTag;
	const styleLocation = element.sourceCodeLocation?.attrs?.style;
	if (styleLocation === undefined) {
		// A <body> or <html> style merged in from a later duplicate start tag.
		if (element.attrs.some((attribute) => attribute.name === 'style')) {
			return refuse('unsupported-style');
		}
		const applied = applyStyleChanges({ styleText: '', changes });
		if (!applied.ok) {
			return refuse(applied.refusal);
		}
		if (applied.styleText === '') {
			return { ok: true, html };
		}
		const insertAt = tagNameEnd(html, startTag?.startOffset ?? 0);
		return {
			ok: true,
			html: `${html.slice(0, insertAt)} style="${applied.styleText}"${html.slice(insertAt)}`,
		};
	}
	const attribute = readStyleAttribute(html, styleLocation);
	if (attribute.quoted === undefined && attribute.styleText.includes('"')) {
		return refuse('unsupported-style');
	}
	const applied = applyStyleChanges({ styleText: attribute.styleText, changes });
	if (!applied.ok) {
		return refuse(applied.refusal);
	}
	const { styleText } = applied;
	if (styleText === attribute.styleText) {
		return { ok: true, html };
	}
	const { quoted } = attribute;
	return quoted === undefined
		? {
				ok: true,
				html: `${html.slice(0, attribute.start)}${attribute.name}="${styleText}"${html.slice(attribute.end)}`,
			}
		: { ok: true, html: `${html.slice(0, quoted.start)}${styleText}${html.slice(quoted.end)}` };
};

type TreeNode = DefaultTreeAdapterMap['node'];
type TextNode = DefaultTreeAdapterMap['textNode'];

const CRLF = /\r\n/g;

// The tree as tokens in document order, each with its depth: elements (namespace, tag, attributes,
// start offset), comments, doctypes, and each run of adjacent text siblings as one decoded value.
// Equal token lists = the same DOM. Template content is skipped (it is never numbered). Explicit
// stack, as numberedElements.
const treeTokens = (
	document: ArtboardDocument,
	{
		skip,
		swap,
		offset,
		text,
	}: {
		skip?: ArtboardElement;
		// Two siblings emitted in each other's place (a move); their subtrees travel with them.
		swap?: readonly [ArtboardElement, ArtboardElement];
		offset: (value: number) => number;
		text: (node: TextNode) => string;
	},
): string[] => {
	const tokens: string[] = [];
	const stack: [TreeNode | string, number][] = [[document, 0]];
	for (let item = stack.pop(); item !== undefined; item = stack.pop()) {
		const [node, depth] = item;
		if (typeof node === 'string') {
			tokens.push(`${depth}"${node}`);
			continue;
		}
		if (defaultTreeAdapter.isElementNode(node)) {
			const start = node.sourceCodeLocation?.startTag?.startOffset;
			const attrs = node.attrs.map(({ name, value }) => `${name}=${value}`).join('\u0000');
			tokens.push(
				`${depth}<${node.namespaceURI} ${node.tagName} ${start === undefined ? '' : offset(start)} ${attrs}`,
			);
		} else if (defaultTreeAdapter.isCommentNode(node)) {
			tokens.push(`${depth}!${node.data}`);
		} else if (defaultTreeAdapter.isDocumentTypeNode(node)) {
			tokens.push(`${depth}doctype ${node.name}`);
		}
		const children: (TreeNode | string)[] = [];
		for (const child of 'childNodes' in node ? node.childNodes : []) {
			if (child === skip) {
				continue;
			}
			const last = children.at(-1);
			if (!defaultTreeAdapter.isTextNode(child)) {
				// Siblings, so both sit in this one child list.
				children.push(child === swap?.[0] ? swap[1] : child === swap?.[1] ? swap[0] : child);
			} else if (typeof last === 'string') {
				children[children.length - 1] = `${last}${text(child)}`;
			} else {
				children.push(text(child));
			}
		}
		for (let index = children.length - 1; index >= 0; index -= 1) {
			const child = children[index];
			if (child !== '' && child !== undefined) {
				stack.push([child, depth + 1]);
			}
		}
	}
	return tokens;
};

// A cut of [start, end) must leave the same DOM minus the element: same nodes under the same
// parents, every later offset shifted back, the text around the cut joined to exactly the old
// characters (no new entity, `&am` + `p;`; no new tag, `<` + `/p>`; no leading newline a <pre>
// drops). Catches a cut that lets the parser re-nest what follows (`<p>a<div>b</div><span>c`: the
// div closes the p), text or untagged elements included.
// ponytail: one full re-parse per delete, as for text; same upgrade path as keepsStructure.
const keepsTreeAfterCut = ({
	html,
	document,
	element,
	next,
	start,
	end,
}: TargetArgs & {
	document: ArtboardDocument;
	next: string;
	start: number;
	end: number;
}): boolean => {
	// The cut takes only the element and whitespace around it, so a text node loses the raw
	// whitespace it shares with [start, end): its decoded length, \r\n read as one \n.
	const keptText = (node: TextNode): string => {
		const location = node.sourceCodeLocation;
		if (location === undefined || location === null) {
			return node.value;
		}
		const { startOffset, endOffset } = location;
		if (endOffset <= start || startOffset >= end) {
			return node.value;
		}
		if (startOffset >= start && endOffset <= end) {
			return '';
		}
		const shared = html.slice(Math.max(startOffset, start), Math.min(endOffset, end));
		const removed = shared.length - (shared.match(CRLF)?.length ?? 0);
		return startOffset < start
			? node.value.slice(0, node.value.length - removed)
			: node.value.slice(removed);
	};
	const before = treeTokens(document, {
		skip: element,
		offset: (value) => (value >= end ? value - (end - start) : value),
		text: keptText,
	});
	return sameTokens(before, parseArtboardDocument(next));
};

const sameTokens = (before: readonly string[], nextDocument: ArtboardDocument): boolean => {
	const after = treeTokens(nextDocument, { offset: (value) => value, text: (node) => node.value });
	return before.length === after.length && before.every((token, index) => token === after[index]);
};

const SPACES_OR_TABS = /^[\t ]*$/;

// The element's own line too when it stood alone on it (not inside pre / listing, where the
// whitespace renders): no blank indented line stays. At the end of the file the preceding newline
// goes instead, so no blank line and no lone \r remain.
// ponytail: only the parent's tag says whitespace renders; under CSS `white-space: pre` (any
// element) the removed line break shows. Upgrade path: the frame reports the parent's computed
// white-space with the pick.
const cutRange = ({
	html,
	start,
	end,
	keepWhitespace,
}: {
	html: string;
	start: number;
	end: number;
	keepWhitespace: boolean;
}): { start: number; end: number } => {
	const lineStart = html.lastIndexOf('\n', start - 1) + 1;
	if (keepWhitespace || !SPACES_OR_TABS.test(html.slice(lineStart, start))) {
		return { start, end };
	}
	let after = end;
	while (html.charAt(after) === ' ' || html.charAt(after) === '\t') {
		after += 1;
	}
	if (html.charAt(after) === '\r') {
		after += 1;
	}
	if (html.charAt(after) === '\n') {
		return { start: lineStart, end: after + 1 };
	}
	if (after < html.length) {
		return { start, end };
	}
	if (lineStart === 0) {
		return { start: 0, end: after };
	}
	const newlineLength = html.charAt(lineStart - 2) === '\r' ? 2 : 1;
	return { start: lineStart - newlineLength, end: after };
};

// The one own-range rule of delete and move: the element's start tag to its end tag, or to the
// start tag's end for an HTML void element or a self-closed foreign one. undefined: an implied
// start or end tag, so the element has no range of its own.
const ownRange = ({ html, element }: TargetArgs): SourceRange | undefined => {
	const location = element.sourceCodeLocation;
	const startTag = location?.startTag;
	if (location === undefined || location === null || startTag === undefined) {
		return undefined;
	}
	const isHtml = element.namespaceURI === parse5Html.NS.HTML;
	const selfClosed = !isHtml && html.slice(startTag.endOffset - 2, startTag.endOffset) === '/>';
	const end =
		location.endTag?.endOffset ??
		((isHtml && VOID_ELEMENTS.has(element.tagName)) || selfClosed ? startTag.endOffset : undefined);
	return end === undefined ? undefined : { start: startTag.startOffset, end };
};

// The range of an element delete or move may act on: its tag matches the pick's, it is not the
// page's html / head / body, and it has its own range.
const targetRange = ({
	html,
	element,
	tagName,
}: TargetArgs & { tagName: string }): SourceRange | undefined => {
	if (element.tagName.toLowerCase() !== tagName.toLowerCase()) {
		return undefined;
	}
	if (element.namespaceURI === parse5Html.NS.HTML && NOT_REMOVABLE.has(element.tagName)) {
		return undefined;
	}
	return ownRange({ html, element });
};

const removeElement = ({
	html,
	document,
	element,
	tagName,
}: TargetArgs & { document: ArtboardDocument; tagName: string }): EditResult => {
	const own = targetRange({ html, element, tagName });
	if (own === undefined) {
		return refuse('not-removable');
	}
	const { start, end } = own;
	const parent = element.parentNode;
	const keepWhitespace =
		parent !== null &&
		defaultTreeAdapter.isElementNode(parent) &&
		parent.namespaceURI === parse5Html.NS.HTML &&
		LEADING_NEWLINE_DROPPED.has(parent.tagName);
	const range = cutRange({ html, start, end, keepWhitespace });
	const next = `${html.slice(0, range.start)}${html.slice(range.end)}`;
	return keepsTreeAfterCut({ html, document, element, next, ...range })
		? { ok: true, html: next }
		: refuse('not-removable');
};

// The adjacent element sibling in `direction` (comments and whitespace-only text skipped), when
// it has its own range and its own source number. undefined: none in that direction; 'blocked':
// visible text or an element without its own range or number (untagged, SVG text, implied,
// shared start) sits there.
const adjacentSibling = ({
	html,
	element,
	entries,
	direction,
}: TargetArgs & { entries: ArtboardElement[][]; direction: MoveDirection }):
	| { neighbour: ArtboardElement; range: SourceRange }
	| 'blocked'
	| undefined => {
	const siblings = element.parentNode?.childNodes ?? [];
	const step = direction === 'earlier' ? -1 : 1;
	for (
		let index = siblings.indexOf(element) + step;
		index >= 0 && index < siblings.length;
		index += step
	) {
		const node = siblings[index];
		if (
			node === undefined ||
			defaultTreeAdapter.isCommentNode(node) ||
			(defaultTreeAdapter.isTextNode(node) && ASCII_WHITESPACE_ONLY.test(node.value))
		) {
			continue;
		}
		if (!defaultTreeAdapter.isElementNode(node)) {
			return 'blocked';
		}
		const range = ownRange({ html, element: node });
		const entry = entries.find((candidate) => entryOffset(candidate) === range?.start);
		return range !== undefined && entry?.length === 1 && entry[0] === node
			? { neighbour: node, range }
			: 'blocked';
	}
	return undefined;
};

// The two ranges swap and the gap between them (whitespace, comments) stays: the re-parse must be
// the old tree with the two siblings exchanged, every offset mapped to its new place, and the
// text unchanged. Catches a swap that re-nests (an open formatting element rebuilt around the
// other sibling).
const keepsTreeAfterMove = ({
	document,
	swap,
	first,
	second,
	nextDocument,
}: {
	document: ArtboardDocument;
	swap: readonly [ArtboardElement, ArtboardElement];
	first: SourceRange;
	second: SourceRange;
	nextDocument: ArtboardDocument;
}): boolean => {
	const { start: a1, end: a2 } = first;
	const { start: b1, end: b2 } = second;
	const offset = (value: number): number => {
		if (value >= b1 && value < b2) {
			return a1 + (value - b1);
		}
		if (value >= a2 && value < b1) {
			return a1 + (b2 - b1) + (value - a2);
		}
		if (value >= a1 && value < a2) {
			return b2 - (a2 - a1) + (value - a1);
		}
		return value;
	};
	const before = treeTokens(document, { swap, offset, text: (node) => node.value });
	return sameTokens(before, nextDocument);
};

// ponytail: an element hidden by CSS counts as a sibling, so a move past it changes nothing
// visible (the frame's ← / → skip such elements), and a move reorders any <script> inside either
// range, so design scripts run in the new order after the reload. Upgrade path: the pick reports
// the rendered neighbour's number and the move names it (13n2's target variant).
// ponytail: one full re-parse per move, as for delete and text; it also yields movedTo.
const moveElement = ({
	html,
	document,
	entries,
	element,
	tagName,
	direction,
}: TargetArgs & {
	document: ArtboardDocument;
	entries: ArtboardElement[][];
	tagName: string;
	direction: MoveDirection;
}): EditResult => {
	const own = targetRange({ html, element, tagName });
	const parent = element.parentNode;
	if (own === undefined || parent === null || !defaultTreeAdapter.isElementNode(parent)) {
		return refuse('not-movable');
	}
	const sibling = adjacentSibling({ html, element, entries, direction });
	if (sibling === undefined) {
		return refuse('no-sibling');
	}
	if (sibling === 'blocked') {
		return refuse('not-movable');
	}
	const [first, second] =
		own.start < sibling.range.start ? [own, sibling.range] : [sibling.range, own];
	// A foster-parented sibling sits inside its tree neighbour's range.
	if (first.end > second.start) {
		return refuse('not-movable');
	}
	const next = `${html.slice(0, first.start)}${html.slice(second.start, second.end)}${html.slice(first.end, second.start)}${html.slice(first.start, first.end)}${html.slice(second.end)}`;
	const nextDocument = parseArtboardDocument(next);
	if (
		!keepsTreeAfterMove({
			document,
			swap: [element, sibling.neighbour],
			first,
			second,
			nextDocument,
		})
	) {
		return refuse('not-movable');
	}
	const newStart = direction === 'earlier' ? first.start : second.end - (first.end - first.start);
	const movedTo = numberedElements(nextDocument).findIndex(
		(entry) => entryOffset(entry) === newStart,
	);
	return movedTo < 0 ? refuse('not-movable') : { ok: true, html: next, movedTo };
};

// `document` must be parseArtboardDocument(html); another document throws. The first failing
// check wins: input shape, number lookup, then the field's rules. `ok: true` with the input HTML
// unchanged is a no-op; the caller decides whether to write.
export const editArtboardHtml = ({
	html,
	document,
	edit,
}: {
	html: string;
	document: ArtboardDocument;
	edit: ArtboardEdit;
}): EditResult => {
	// Untrusted panel input: re-checked here although parseChromeMessage checks its shape too.
	const untrusted: Record<string, unknown> = edit;
	const checked = checkedEdit(untrusted);
	if (checked === undefined) {
		return refuse('invalid-value');
	}
	// A delete's (a move's) panel copy says "deleted" ("moved"), not "edited", for every number it
	// cannot act on.
	const structural =
		'remove' in checked ? 'not-removable' : 'move' in checked ? 'not-movable' : undefined;
	const { sourceNumber } = untrusted;
	if (typeof sourceNumber !== 'number' || !Number.isSafeInteger(sourceNumber) || sourceNumber < 0) {
		return refuse(structural ?? 'unknown-number');
	}
	const entries = numberedElements(document);
	const entry = entries[sourceNumber];
	const [element] = entry ?? [];
	if (entry === undefined || element === undefined) {
		return refuse(structural ?? 'unknown-number');
	}
	if (entry.length > 1) {
		return refuse(structural ?? 'shared-number');
	}
	assertParsedFrom(html, element);
	if ('remove' in checked) {
		return removeElement({ html, document, element, tagName: checked.remove.tagName });
	}
	if ('move' in checked) {
		return moveElement({ html, document, entries, element, ...checked.move });
	}
	return 'styles' in checked
		? editStyle({ html, element, changes: checked.styles })
		: editText({
				html,
				element,
				sourceNumber,
				entries,
				value: checked.value,
				liveText: checked.liveText,
			});
};
