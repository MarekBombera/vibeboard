import {
	canonicalRuns,
	checkTextRuns,
	holdsText,
	NOT_ASCII_WHITESPACE,
	type TextRun,
} from '../../disk/textRuns';
import {
	EDIT_STYLE_FIELDS,
	INLINE_EDIT_TAGS,
	MAX_EDIT_TEXT_CHARS,
	MAX_INLINE_DEPTH,
	MAX_INLINE_ELEMENTS,
	MAX_PICK_STYLE_CHARS,
	SOURCE_TAG_ATTRIBUTE,
} from '../../disk/layout';
import type { PickEditFields } from './frameMessages';
import { readStyles } from './selector';

// Part of the frame runtime, embedded in the exported canvas.html, so it stays small and only reads
// the design DOM: attributes through getAttribute, children through childNodes. Never a setter,
// `.style` or `.dataset`.

const CANONICAL_NUMBER = /^(?:0|[1-9]\d*)$/;

// Native activation or form behaviour fights typing in these: their text stays with the Content box,
// and text with inline elements inside them is not typed in place.
const NO_IN_PLACE = 'button, summary, option, select, label, textarea, input';

const sourceNumberOf = (element: Element): number | null => {
	const value = element.getAttribute(SOURCE_TAG_ATTRIBUTE);
	if (value === null || !CANONICAL_NUMBER.test(value)) {
		return null;
	}
	const number = Number(value);
	return Number.isSafeInteger(number) ? number : null;
};

// A comment counts as other content: it is a node, not text (the edit core agrees).
export const hasOtherContent = (element: Element): boolean => {
	const children = element.childNodes;
	const [only] = children;
	return children.length > 1 || (only !== undefined && !(only instanceof Text));
};

const XHTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';

// The element's own number when no other element carries it (a script copy shares it).
export const uniqueSourceNumber = (element: Element): number | undefined => {
	const sourceNumber = element.isConnected ? sourceNumberOf(element) : null;
	return sourceNumber !== null &&
		element.ownerDocument.querySelectorAll(`[${SOURCE_TAG_ATTRIBUTE}="${sourceNumber}"]`).length ===
			1
		? sourceNumber
		: undefined;
};

export const isInlineTag = (element: Element): boolean =>
	element.namespaceURI === XHTML_NAMESPACE && INLINE_EDIT_TAGS.has(element.localName);

// The element's content as runs when it holds only text and numbered inline elements (each with its
// own number, within the depth and count caps), else undefined. A `br` holds nothing.
export const inlineRunsOf = (element: Element): TextRun[] | undefined => {
	let count = 0;
	const walk = (parent: Element, depth: number): TextRun[] | undefined => {
		const out: TextRun[] = [];
		for (const child of parent.childNodes) {
			if (child instanceof Text) {
				out.push(child.data);
				continue;
			}
			count += 1;
			const src = child instanceof Element ? uniqueSourceNumber(child) : undefined;
			if (
				!(child instanceof Element) ||
				src === undefined ||
				!isInlineTag(child) ||
				depth > MAX_INLINE_DEPTH ||
				count > MAX_INLINE_ELEMENTS ||
				(child.localName === 'br' && child.childNodes.length > 0)
			) {
				return undefined;
			}
			const runs = walk(child, depth + 1);
			if (runs === undefined) {
				return undefined;
			}
			out.push({ src, runs });
		}
		return out;
	};
	const runs = walk(element, 1);
	return runs === undefined ? undefined : canonicalRuns(runs);
};

// The element being typed in now: its contenteditable is the panel's, not the design's.
export const typingIn = new WeakSet<Element>();

// The element's runs when it can be typed in place, else undefined: its own number, only text and
// numbered inline elements with some visible text that pass checkTextRuns (the commit's own check),
// not the page, not a form or activation control, not already editable by the design.
export const inPlaceRuns = (element: Element): TextRun[] | undefined => {
	if (
		!(element instanceof HTMLElement) ||
		(element.isContentEditable && !typingIn.has(element)) ||
		element.closest(NO_IN_PLACE) !== null ||
		element === element.ownerDocument.body ||
		element === element.ownerDocument.documentElement ||
		uniqueSourceNumber(element) === undefined
	) {
		return undefined;
	}
	const runs = inlineRunsOf(element);
	return runs !== undefined && holdsText(runs) && checkTextRuns(runs) !== undefined
		? runs
		: undefined;
};

const textOf = (element: Element): Pick<PickEditFields, 'textState' | 'text'> => {
	if (hasOtherContent(element)) {
		// Inline content that cannot be typed in place gets the hint, never an Edit text that does
		// nothing.
		if (inPlaceRuns(element) !== undefined) {
			return { textState: 'inline', text: '' };
		}
		const mixed = [...element.childNodes].some(
			(node) => node instanceof Text && NOT_ASCII_WHITESPACE.test(node.data),
		);
		return { textState: mixed ? 'mixed' : 'elements', text: '' };
	}
	const [only] = element.childNodes;
	const text = only instanceof Text ? only.data : '';
	return text.length > MAX_EDIT_TEXT_CHARS
		? { textState: 'too-long', text: '' }
		: { textState: 'plain', text };
};

// Every edit field's current value, as Chromium serializes it.
const computedOf = (element: Element): PickEditFields['computed'] => {
	if (!element.isConnected) {
		return {};
	}
	const computed = window.getComputedStyle(element);
	return readStyles((property) => computed.getPropertyValue(property), EDIT_STYLE_FIELDS);
};

export const describeEditTarget = (element: Element): PickEditFields => {
	const style = element.getAttribute('style');
	const sourceNumber = element.isConnected ? sourceNumberOf(element) : null;
	return {
		sourceNumber,
		// The number is a validated integer, so the selector cannot be injected.
		sharedNumber:
			sourceNumber !== null &&
			element.ownerDocument.querySelectorAll(`[${SOURCE_TAG_ATTRIBUTE}="${sourceNumber}"]`).length >
				1,
		...textOf(element),
		style: style === null ? '' : style.length > MAX_PICK_STYLE_CHARS ? null : style,
		computed: computedOf(element),
	};
};
