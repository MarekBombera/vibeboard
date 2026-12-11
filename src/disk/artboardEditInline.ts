import { type DefaultTreeAdapterMap, defaultTreeAdapter, html as parse5Html } from 'parse5';

import { type ArtboardElement, parseArtboardDocument } from './commentTarget';
import type { EditRefusal } from './editValues';
import {
	INLINE_EDIT_TAGS,
	MAX_EDIT_TEXT_CHARS,
	MAX_INLINE_DEPTH,
	MAX_INLINE_ELEMENTS,
	RAW_TEXT_ELEMENTS,
} from './layout';
import { entryOffset, numberedElements } from './sourceTags';
import {
	canonicalRuns,
	holdsText,
	NO_BREAK_SPACE,
	runsText,
	sameRuns,
	type TextRun,
	typedRuns,
} from './textRuns';

// An in-place text edit (Edit mode, typed in the frame): the target holds text and inline elements
// only. Each gap of text between kept inline tags that changed is written whole; tags, attributes
// and unchanged gaps stay byte for byte. An inline element missing from the new runs, or emptied of
// its text, is removed with everything inside it. Pure.

type ParentNode = DefaultTreeAdapterMap['parentNode'];

type Splice = { start: number; end: number; text: string };

export type InlineEditResult =
	| { ok: true; html: string; removed: number }
	| { ok: false; refusal: EditRefusal };

const LEADING_NEWLINE_DROPPED = new Set(['pre', 'listing']);

export const encodeText = (text: string): string =>
	text
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll(NO_BREAK_SPACE, '&nbsp;');

const refuse = (refusal: EditRefusal): InlineEditResult => ({ ok: false, refusal });

// Element to number, for elements whose number is theirs alone.
const numbersOf = (entries: ArtboardElement[][]): Map<ArtboardElement, number> => {
	const numbers = new Map<ArtboardElement, number>();
	entries.forEach((entry, index) => {
		const [only] = entry;
		if (entry.length === 1 && only !== undefined) {
			numbers.set(only, index);
		}
	});
	return numbers;
};

// The element's content as runs, or undefined when anything in it is not inline text: a comment,
// a non-inline or foreign element, one without its own number or without its end tag in the
// source, or past the depth and count caps.
const sourceRunsOf = (
	element: ParentNode,
	numbers: Map<ArtboardElement, number>,
): TextRun[] | undefined => {
	let count = 0;
	const walk = (parent: ParentNode, depth: number): TextRun[] | undefined => {
		const out: TextRun[] = [];
		for (const child of parent.childNodes) {
			if (defaultTreeAdapter.isTextNode(child)) {
				out.push(child.value);
				continue;
			}
			if (!defaultTreeAdapter.isElementNode(child)) {
				return undefined;
			}
			count += 1;
			const src = numbers.get(child);
			const location = child.sourceCodeLocation;
			const closed =
				child.tagName === 'br' ? child.childNodes.length === 0 : location?.endTag !== undefined;
			if (
				src === undefined ||
				child.namespaceURI !== parse5Html.NS.HTML ||
				!INLINE_EDIT_TAGS.has(child.tagName) ||
				depth > MAX_INLINE_DEPTH ||
				count > MAX_INLINE_ELEMENTS ||
				location === undefined ||
				location === null ||
				!closed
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

type Placed = { parent: number; order: number; runs: TextRun[] };

// Every numbered element in the tree: its parent's number (-1: the target), its pre-order place
// and its runs. undefined: a number twice.
const placesOf = (runs: readonly TextRun[]): Map<number, Placed> | undefined => {
	const places = new Map<number, Placed>();
	let order = 0;
	const walk = (list: readonly TextRun[], parent: number): boolean =>
		list.every((run) => {
			if (typeof run === 'string') {
				return true;
			}
			if (places.has(run.src)) {
				return false;
			}
			places.set(run.src, { parent, order, runs: run.runs });
			order += 1;
			return walk(run.runs, run.src);
		});
	return walk(runs, -1) ? places : undefined;
};

// Removed elements become their text, so a gap reads as one string.
const dropRemoved = (runs: readonly TextRun[], removed: ReadonlySet<number>): TextRun[] =>
	canonicalRuns(
		runs.map((run) =>
			typeof run === 'string'
				? run
				: removed.has(run.src)
					? runsText(run.runs)
					: { src: run.src, runs: dropRemoved(run.runs, removed) },
		),
	);

// The text between kept children: texts.length is kids.length + 1.
const gapsOf = (runs: readonly TextRun[]): { texts: string[]; kids: number[] } => {
	const texts = [''];
	const kids: number[] = [];
	for (const run of runs) {
		if (typeof run === 'string') {
			texts[texts.length - 1] = `${texts.at(-1) ?? ''}${run}`;
		} else {
			kids.push(run.src);
			texts.push('');
		}
	}
	return { texts, kids };
};

const runsOfNumber = (runs: readonly TextRun[], src: number): TextRun[] | undefined => {
	for (const run of runs) {
		if (typeof run !== 'string') {
			if (run.src === src) {
				return run.runs;
			}
			const inner = runsOfNumber(run.runs, src);
			if (inner !== undefined) {
				return inner;
			}
		}
	}
	return undefined;
};

const renumbered = (runs: readonly TextRun[], to: ReadonlyMap<number, number>): TextRun[] =>
	runs.map((run) =>
		typeof run === 'string' ? run : { src: to.get(run.src) ?? -1, runs: renumbered(run.runs, to) },
	);

// The new runs' kept elements and the removed numbers, or a refusal: an unknown number, a number
// twice, a new parent, a new order, or a kept child of a removed element.
const skeleton = ({
	source,
	live,
	typed,
}: {
	source: Map<number, Placed>;
	live: readonly TextRun[];
	typed: readonly TextRun[];
}): { removed: Set<number> } | undefined => {
	const kept = placesOf(typed);
	if (kept === undefined) {
		return undefined;
	}
	let lastOrder = -1;
	for (const [src, place] of kept) {
		const from = source.get(src);
		if (from === undefined || from.parent !== place.parent || from.order <= lastOrder) {
			return undefined;
		}
		lastOrder = from.order;
	}
	const absent = new Set([...source.keys()].filter((src) => !kept.has(src)));
	if ([...kept.values()].some((place) => absent.has(place.parent))) {
		return undefined;
	}
	const removed = new Set(absent);
	const liveRuns = placesOf(live);
	for (const [src, place] of kept) {
		const before = liveRuns?.get(src)?.runs ?? [];
		// Emptied: it held text, now holds none. Its own children go with it.
		if (holdsText(before) && !holdsText(place.runs)) {
			removed.add(src);
		}
	}
	// Source pre-order: a parent comes before its children, so one pass carries removals down.
	for (const [src, place] of [...source].sort(([, left], [, right]) => left.order - right.order)) {
		if (removed.has(place.parent)) {
			removed.add(src);
		}
	}
	return { removed };
};

export const editInline = ({
	html,
	element,
	sourceNumber,
	entries,
	runs: typedInput,
	liveRuns,
}: {
	html: string;
	element: ArtboardElement;
	sourceNumber: number;
	entries: ArtboardElement[][];
	runs: readonly TextRun[];
	liveRuns: readonly TextRun[];
}): InlineEditResult => {
	const location = element.sourceCodeLocation;
	const startTagEnd = location?.startTag?.endOffset;
	const numbers = numbersOf(entries);
	const sourceRuns =
		element.namespaceURI === parse5Html.NS.HTML && !RAW_TEXT_ELEMENTS.has(element.tagName)
			? sourceRunsOf(element, numbers)
			: undefined;
	const source = sourceRuns === undefined ? undefined : placesOf(sourceRuns);
	if (
		sourceRuns === undefined ||
		source === undefined ||
		location === undefined ||
		location === null ||
		startTagEnd === undefined ||
		!holdsText(sourceRuns) ||
		runsText(sourceRuns).length > MAX_EDIT_TEXT_CHARS
	) {
		return refuse('not-inline-text');
	}
	if (!sameRuns(canonicalRuns(liveRuns), sourceRuns)) {
		return refuse('text-changed');
	}
	const typed = typedRuns({ live: sourceRuns, typed: typedInput });
	const shape = skeleton({ source, live: sourceRuns, typed });
	if (shape === undefined) {
		return refuse('not-inline-text');
	}
	const { removed } = shape;
	const elementOf = (src: number): ArtboardElement | undefined => entries[src]?.[0];
	const sourceKept = dropRemoved(sourceRuns, removed);
	const typedKept = dropRemoved(typed, removed);
	const splices: Splice[] = [];
	for (const src of [-1, ...[...source.keys()].filter((key) => !removed.has(key))]) {
		const container = src === -1 ? element : elementOf(src);
		const own = container?.sourceCodeLocation;
		const contentStart = own?.startTag?.endOffset;
		if (
			container === undefined ||
			own === undefined ||
			own === null ||
			contentStart === undefined
		) {
			return refuse('not-inline-text');
		}
		const contentEnd = own.endTag?.startOffset ?? own.endOffset;
		const rawSource = src === -1 ? sourceRuns : (runsOfNumber(sourceRuns, src) ?? []);
		const before = gapsOf(src === -1 ? sourceKept : (runsOfNumber(sourceKept, src) ?? []));
		const after = gapsOf(src === -1 ? typedKept : (runsOfNumber(typedKept, src) ?? []));
		if (before.kids.join() !== after.kids.join()) {
			return refuse('not-inline-text');
		}
		// Which gaps held a removed element.
		const hadRemoved = new Set<number>();
		let gap = 0;
		for (const run of rawSource) {
			if (typeof run !== 'string') {
				if (removed.has(run.src)) {
					hadRemoved.add(gap);
				} else {
					gap += 1;
				}
			}
		}
		for (const [index, text] of after.texts.entries()) {
			if (text === before.texts[index] && !hadRemoved.has(index)) {
				continue;
			}
			const previous = elementOf(after.kids[index - 1] ?? -1)?.sourceCodeLocation;
			const next = elementOf(after.kids[index] ?? -1)?.sourceCodeLocation;
			let start = index === 0 ? contentStart : (previous?.endOffset ?? -1);
			const end = index === after.kids.length ? contentEnd : (next?.startOffset ?? -1);
			if (start < 0 || end < start) {
				return refuse('not-inline-text');
			}
			// HTML drops one newline right after <pre> / <listing>: it is not in the text, so it stays.
			if (
				src === -1 &&
				index === 0 &&
				start === startTagEnd &&
				LEADING_NEWLINE_DROPPED.has(element.tagName)
			) {
				start += html.startsWith('\r\n', start) ? 2 : html.charAt(start) === '\n' ? 1 : 0;
			}
			const encoded = encodeText(text);
			splices.push({
				start,
				end,
				text: html.slice(start, end).includes('\r\n') ? encoded.replaceAll('\n', '\r\n') : encoded,
			});
		}
	}
	if (splices.length === 0) {
		return { ok: true, html, removed: 0 };
	}
	let next = html;
	for (const splice of [...splices].sort((left, right) => right.start - left.start)) {
		next = `${next.slice(0, splice.start)}${splice.text}${next.slice(splice.end)}`;
	}
	// Re-parse: every kept numbered element must sit where the splices before it moved it, and the
	// target must read back as the typed runs.
	// ponytail: one full re-parse per edit, as the plain text save. Upgrade path: seed
	// cachedArtboardDocument with the new document.
	const nextEntries = numberedElements(parseArtboardDocument(next));
	const keptNumbers = entries.map((_, index) => index).filter((index) => !removed.has(index));
	const shiftAt = (offset: number): number =>
		splices
			.filter((splice) => splice.end <= offset)
			.reduce((sum, splice) => sum + splice.text.length - (splice.end - splice.start), 0);
	if (
		nextEntries.length !== keptNumbers.length ||
		!keptNumbers.every((old, index) => {
			const offset = entryOffset(entries[old]);
			return entryOffset(nextEntries[index]) === offset + shiftAt(offset);
		})
	) {
		return refuse('not-inline-text');
	}
	const [nextTarget] = nextEntries[sourceNumber] ?? [];
	const readBack =
		nextTarget === undefined ? undefined : sourceRunsOf(nextTarget, numbersOf(nextEntries));
	const toNext = new Map(keptNumbers.map((old, index) => [old, index]));
	if (readBack === undefined || !sameRuns(readBack, renumbered(typedKept, toNext))) {
		return refuse('not-inline-text');
	}
	return { ok: true, html: next, removed: removed.size };
};
