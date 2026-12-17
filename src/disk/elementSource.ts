import { elementOwnRange } from './artboardEdit';
import { type ArtboardElement } from './commentTarget';

// A parsed element's exact source in the file, for get_comment's source and read_artboard's
// selector read.

// The element's children cover exactly the file text between its tags. A misnested tag the parser
// repaired (`<b>one<p>two</b>`) or a template's content leaves a gap: its tags enclose markup of
// another element, so a find on that span would rewrite it too. No end tag: nothing between.
// ponytail: a `pre` / `textarea` whose first newline the parser drops also fails, so it gets no
// source. Upgrade path: allow that one leading newline for those tags.
// ponytail: a child the parser made up (the tbody of a table written without one) or moved (a
// foster-parented div) has no source location, so its parent gets no source. Upgrade path: skip
// location-less element children whose own children fill the gap.
// ponytail: stray markup the parser drops or merges (`<p>a<body onload=x>b</p>`) sits inside a text
// child's range, so it passes and a find on it drops that attribute from body. Upgrade path:
// refuse a text child whose source holds a `<` its value does not.
const childrenFillTags = (element: ArtboardElement): boolean => {
	const location = element.sourceCodeLocation;
	const startTag = location?.startTag;
	const endTag = location?.endTag;
	if (startTag === undefined || endTag === undefined) {
		return true;
	}
	let offset = startTag.endOffset;
	for (const child of element.childNodes) {
		const childLocation = child.sourceCodeLocation;
		if (childLocation === undefined || childLocation === null) {
			return false;
		}
		if (childLocation.startOffset !== offset) {
			return false;
		}
		offset = childLocation.endOffset;
	}
	return offset === endTag.startOffset;
};

/** The element's outer markup range in `html`, or undefined when the file has no exact one. */
export const elementSourceRange = ({
	html,
	element,
}: {
	html: string;
	element: ArtboardElement;
}): { start: number; end: number } | undefined => {
	const range = elementOwnRange({ html, element });
	return range === undefined || !childrenFillTags(element) ? undefined : range;
};

// How often `text` occurs in `html` (overlaps counted, as edit_artboard's "find occurs once" rule
// counts them) and which of those, 1-based in file order, starts at `start`.
export const sourceOccurrences = ({
	html,
	text,
	start,
}: {
	html: string;
	text: string;
	start: number;
}): { count: number; occurrence: number } => {
	let count = 0;
	let occurrence = 0;
	for (let index = html.indexOf(text); index !== -1; index = html.indexOf(text, index + 1)) {
		count += 1;
		if (index === start) {
			occurrence = count;
		}
	}
	return { count, occurrence };
};
