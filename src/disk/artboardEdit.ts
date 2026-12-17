import { type DefaultTreeAdapterMap, defaultTreeAdapter, html as parse5Html } from 'parse5';

import {
	type ArtboardDocument,
	type ArtboardElement,
	parseArtboardDocument,
} from './commentTarget';
import { leadingWhitespaceLength, trailingWhitespaceLength } from './inlineStyle';
import { editInline, encodeText } from './artboardEditInline';
import {
	applyStyleChanges,
	type EditChange,
	type EditRefusal,
	isRefusedEditText,
	normalizeEditText,
	type StyleChange,
} from './editValues';
import { EDIT_STYLE_FIELDS, MAX_EDIT_TEXT_CHARS, RAW_TEXT_ELEMENTS, VOID_ELEMENTS } from './layout';
import { isJsonRecord } from './parse';
import { entryOffset, numberedElements, tagNameEnd } from './sourceTags';
import { checkTextRuns, hasLoneSurrogate, type TextRun } from './textRuns';

// One Edit-mode change to disk HTML, by source number: string splices at parse5 offsets change
// only the element's text or its inline style properties, or remove the whole element (its range),
// or moves the whole element to before or after an element sibling (the run of sibling ranges
// between them rotates; the gaps stay); every other byte stays. Pure.

export type ArtboardEdit = { sourceNumber: number } & EditChange;

// movedTo: only a move sets it, the element's source number in the new document. removed: only an
// inline text edit sets it, the numbered elements it removed (descendants included).
export type EditResult =
	| { ok: true; html: string; movedTo?: number; removed?: number }
	| { ok: false; refusal: EditRefusal };

type MoveDirection = 'earlier' | 'later';

type MovePosition = 'before' | 'after';

// 13n1's one step, or 13n2's drop next to a named sibling.
type MoveTo = { direction: MoveDirection } | { targetNumber: number; position: MovePosition };

type TargetArgs = { html: string; element: ArtboardElement };

type SourceRange = { start: number; end: number };

const LEADING_NEWLINE_DROPPED = new Set(['pre', 'listing']);

const NOT_REMOVABLE = new Set(['html', 'head', 'body']);

const ASCII_WHITESPACE_ONLY = /^[\t\n\f\r ]*$/;

const EMPTY_VALUE = /[\t\n\f\r ]*=/y;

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
	| { inline: { runs: TextRun[]; liveRuns: TextRun[] } }
	| { styles: readonly StyleChange[] }
	| { remove: { tagName: string } }
	| { move: { tagName: string } & MoveTo }
	| undefined => {
	const { field, value, liveText, styles, tagName, direction, targetNumber, position } = edit;
	if (field === 'inline') {
		const runs = checkTextRuns(edit.runs);
		const liveRuns = checkTextRuns(edit.liveRuns);
		return runs !== undefined && liveRuns !== undefined
			? { inline: { runs, liveRuns } }
			: undefined;
	}
	if (field === 'delete') {
		return typeof tagName === 'string' ? { remove: { tagName } } : undefined;
	}
	if (field === 'move') {
		if (typeof tagName !== 'string') {
			return undefined;
		}
		const targetForm = targetNumber !== undefined || position !== undefined;
		if (direction === 'earlier' || direction === 'later') {
			return targetForm ? undefined : { move: { tagName, direction } };
		}
		return direction === undefined &&
			typeof targetNumber === 'number' &&
			Number.isSafeInteger(targetNumber) &&
			targetNumber >= 0 &&
			(position === 'before' || position === 'after')
			? { move: { tagName, targetNumber, position } }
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
		reorder,
		offset,
		text,
	}: {
		skip?: ArtboardElement;
		// A move: the child at a slot -> the sibling emitted there; subtrees travel with them.
		reorder?: ReadonlyMap<TreeNode, ArtboardElement>;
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
				// Siblings, so every reordered one sits in this one child list.
				children.push(reorder?.get(child) ?? child);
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

// The one own-range rule of delete, move, comment source and read_artboard's selector read: the
// element's start tag to its end tag, or to the start tag's end for an HTML void element or a
// self-closed foreign one. undefined: an implied start or end tag, so the element has no range of
// its own.
export const elementOwnRange = ({ html, element }: TargetArgs): SourceRange | undefined => {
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
	return elementOwnRange({ html, element });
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

// The one sibling rule of move: an element with its own range whose source number names exactly
// it. undefined: no own range (implied tags), untagged, or a shared start.
// ponytail: a linear scan of `entries` per sibling (O(siblings x elements) for a long run).
// Upgrade path: index entries by start offset once per move.
const qualifiedSibling = ({
	html,
	node,
	entries,
}: {
	html: string;
	node: ArtboardElement;
	entries: ArtboardElement[][];
}): SourceRange | undefined => {
	const range = elementOwnRange({ html, element: node });
	const entry =
		range === undefined
			? undefined
			: entries.find((candidate) => entryOffset(candidate) === range.start);
	return range !== undefined && entry?.length === 1 && entry[0] === node ? range : undefined;
};

const isPassableGap = (node: TreeNode): boolean =>
	defaultTreeAdapter.isCommentNode(node) ||
	(defaultTreeAdapter.isTextNode(node) && ASCII_WHITESPACE_ONLY.test(node.value));

// The adjacent element sibling in `direction` (comments and whitespace-only text skipped), when
// it qualifies. undefined: none in that direction; 'blocked': visible text or an element without
// its own range or number (untagged, SVG text, implied, shared start) sits there.
const adjacentSibling = ({
	html,
	element,
	entries,
	direction,
}: TargetArgs & { entries: ArtboardElement[][]; direction: MoveDirection }):
	| ArtboardElement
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
		if (node === undefined || isPassableGap(node)) {
			continue;
		}
		return defaultTreeAdapter.isElementNode(node) &&
			qualifiedSibling({ html, node, entries }) !== undefined
			? node
			: 'blocked';
	}
	return undefined;
};

// The sibling the element goes next to, and on which side. A refusal: the target is missing,
// shared, unqualified or in another parent, or is the element itself.
const moveTarget = ({
	html,
	element,
	entries,
	to,
}: TargetArgs & { entries: ArtboardElement[][]; to: MoveTo }):
	| { target: ArtboardElement; position: MovePosition }
	| EditRefusal => {
	if ('direction' in to) {
		const sibling = adjacentSibling({ html, element, entries, direction: to.direction });
		if (sibling === undefined) {
			return 'no-sibling';
		}
		if (sibling === 'blocked') {
			return 'not-movable';
		}
		return { target: sibling, position: to.direction === 'earlier' ? 'before' : 'after' };
	}
	const entry = entries[to.targetNumber];
	const [target] = entry ?? [];
	if (entry === undefined || target === undefined || entry.length > 1) {
		return 'not-movable';
	}
	if (target === element) {
		return 'invalid-value';
	}
	return target.parentNode === element.parentNode &&
		qualifiedSibling({ html, node: target, entries }) !== undefined
		? { target, position: to.position }
		: 'not-movable';
};

type MovePiece = { from: SourceRange; to: SourceRange };

// The run's elements re-ordered and its gaps (whitespace, comments) kept in their slots: the
// re-parse must be the old tree with each slot's child replaced by the element now there, every
// offset in a piece mapped to its new place, and the text unchanged. Catches a move that re-nests
// (an open formatting element rebuilt around the siblings after it).
const keepsTreeAfterMove = ({
	document,
	reorder,
	pieces,
	nextDocument,
}: {
	document: ArtboardDocument;
	reorder: ReadonlyMap<TreeNode, ArtboardElement>;
	pieces: readonly MovePiece[];
	nextDocument: ArtboardDocument;
}): boolean => {
	const offset = (value: number): number => {
		const piece = pieces.find(({ from }) => value >= from.start && value < from.end);
		return piece === undefined ? value : piece.to.start + (value - piece.from.start);
	};
	const before = treeTokens(document, { reorder, offset, text: (node) => node.value });
	return sameTokens(before, nextDocument);
};

// ponytail: an element hidden by CSS counts as a sibling, so a one-step move past it changes
// nothing visible (the frame's ← / → skip such elements; a drop names its rendered target), and a
// move reorders any <script> inside the moved ranges, so design scripts run in the new order after
// the reload.
// ponytail: one full re-parse per move, as for delete and text; it also yields movedTo.
const moveElement = ({
	html,
	document,
	entries,
	element,
	sourceNumber,
	tagName,
	to,
}: TargetArgs & {
	document: ArtboardDocument;
	entries: ArtboardElement[][];
	sourceNumber: number;
	tagName: string;
	to: MoveTo;
}): EditResult => {
	const own = targetRange({ html, element, tagName });
	const parent = element.parentNode;
	if (own === undefined || parent === null || !defaultTreeAdapter.isElementNode(parent)) {
		return refuse('not-movable');
	}
	const found = moveTarget({ html, element, entries, to });
	if (typeof found === 'string') {
		return refuse(found);
	}
	const { target, position } = found;
	// The run: the element, the target and every node between, in source order.
	const siblings = parent.childNodes;
	const ends = [siblings.indexOf(element), siblings.indexOf(target)];
	const run: { node: ArtboardElement; range: SourceRange }[] = [];
	for (const node of siblings.slice(Math.min(...ends), Math.max(...ends) + 1)) {
		if (node === element) {
			run.push({ node, range: own });
			continue;
		}
		if (isPassableGap(node)) {
			continue;
		}
		if (!defaultTreeAdapter.isElementNode(node)) {
			return refuse('not-movable');
		}
		const range = qualifiedSibling({ html, node, entries });
		if (range === undefined) {
			return refuse('not-movable');
		}
		run.push({ node, range });
	}
	// A foster-parented sibling sits inside its tree neighbour's range.
	if (run.some((item, index) => index > 0 && (run[index - 1]?.range.end ?? 0) > item.range.start)) {
		return refuse('not-movable');
	}
	const order = run.filter((item) => item.node !== element);
	order.splice(
		order.findIndex((item) => item.node === target) + (position === 'after' ? 1 : 0),
		0,
		{ node: element, range: own },
	);
	if (order.every((item, index) => item.node === run[index]?.node)) {
		return { ok: true, html, movedTo: sourceNumber };
	}
	const first = run[0]?.range.start ?? 0;
	const last = run.at(-1)?.range.end ?? 0;
	// Each slot: the element now there, then the gap that followed the slot's old element.
	const pieces: MovePiece[] = [];
	let cursor = first;
	let newStart = first;
	order.forEach((item, index) => {
		const gapEnd = run[index + 1]?.range.start;
		const gap =
			gapEnd === undefined ? [] : [{ start: run[index]?.range.end ?? gapEnd, end: gapEnd }];
		if (item.node === element) {
			newStart = cursor;
		}
		for (const from of [item.range, ...gap]) {
			const length = from.end - from.start;
			pieces.push({ from, to: { start: cursor, end: cursor + length } });
			cursor += length;
		}
	});
	const next = `${html.slice(0, first)}${pieces.map(({ from }) => html.slice(from.start, from.end)).join('')}${html.slice(last)}`;
	const nextDocument = parseArtboardDocument(next);
	const reorder = new Map(
		run.flatMap((item, index) => {
			const now = order[index]?.node;
			return now === undefined ? [] : [[item.node, now] as const];
		}),
	);
	if (!keepsTreeAfterMove({ document, reorder, pieces, nextDocument })) {
		return refuse('not-movable');
	}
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
		const { tagName, ...to } = checked.move;
		return moveElement({ html, document, entries, element, sourceNumber, tagName, to });
	}
	if ('inline' in checked) {
		return editInline({ html, element, sourceNumber, entries, ...checked.inline });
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
