import { type ReadArtboardResult } from './artboardFs';
import { type ArtboardDocument } from './commentTarget';
import { elementSourceRange, sourceOccurrences } from './elementSource';
import { InvalidArgsError, SelectorAmbiguousError, SelectorNotFoundError } from './errors';
import { normalizeHash } from './hash';
import { MAX_READ_UNITS } from './layout';
import { selectMatches } from './selectorMatch';

type PageArtboardReadArgs = {
	read: ReadArtboardResult;
	offset: number | undefined;
	limit: number | undefined;
};

type ReadMeta = Omit<ReadArtboardResult, 'html'> & { size: number };

type PagedArtboardRead =
	| (ReadMeta & { html: string; offset: number; nextOffset: number | null })
	| (ReadMeta & { tooLarge: true; next: string });

type SelectedArtboardRead = ReadMeta & { selector: string; start: number; end: number } & (
		| { html: string; occurrences: number }
		| { tooLarge: true; next: string }
	);

/** The read cap as every message, description and skill line states it. */
export const MAX_READ_TEXT = MAX_READ_UNITS.toLocaleString('en-US');

const isHighSurrogate = (code: number): boolean => code >= 0xd8_00 && code <= 0xdb_ff;
const isLowSurrogate = (code: number): boolean => code >= 0xdc_00 && code <= 0xdf_ff;

const changedHint = 'If you were paging, the artboard may have changed: read again from offset 0.';

const sliceEnd = ({ html, offset, limit }: { html: string; offset: number; limit: number }) => {
	const size = html.length;
	let end = Math.min(offset + limit, size);
	if (end >= size) {
		return end;
	}
	const newline = html.lastIndexOf('\n', end - 1);
	if (newline >= offset + Math.ceil(limit / 2)) {
		return newline + 1;
	}
	if (isHighSurrogate(html.charCodeAt(end - 1))) {
		end -= 1;
		if (end === offset) {
			end = offset + 2;
		}
	}
	return end;
};

// Both read shapes carry the same meta: everything but html, the hash normalized, the whole size.
const readMeta = (read: ReadArtboardResult): ReadMeta => {
	const { html, ...meta } = read;
	return { ...meta, hash: normalizeHash(read.hash), size: html.length };
};

/** The one slice rule of read_artboard (13d): one slice, or no html over the cap without limit. */
export const pageArtboardRead = ({
	read,
	offset,
	limit,
}: PageArtboardReadArgs): PagedArtboardRead => {
	const { html } = read;
	const base = readMeta(read);
	const { size } = base;
	if (limit === undefined) {
		if (offset !== undefined) {
			throw new InvalidArgsError(
				`read_artboard takes offset only with limit. Add limit (at most ${MAX_READ_TEXT}) and retry.`,
			);
		}
		if (size > MAX_READ_UNITS) {
			return {
				...base,
				tooLarge: true,
				next: `Artboard "${read.artboardId}" is ${size} UTF-16 units, over the read cap of ${MAX_READ_TEXT}. Read it in slices: read_artboard with the same artboardId and pageId, offset 0 and limit (at most ${MAX_READ_TEXT}), then each nextOffset until it is null. If hash changes between slices, start again from offset 0.`,
			};
		}
		return { ...base, html, offset: 0, nextOffset: null };
	}
	const start = offset ?? 0;
	if (start > size) {
		throw new InvalidArgsError(
			`offset ${start} is past the end of artboard "${read.artboardId}" (size ${size}). ${changedHint}`,
		);
	}
	if (
		start > 0 &&
		isHighSurrogate(html.charCodeAt(start - 1)) &&
		isLowSurrogate(html.charCodeAt(start))
	) {
		throw new InvalidArgsError(
			`offset ${start} splits a character in artboard "${read.artboardId}". ${changedHint}`,
		);
	}
	const end = sliceEnd({ html, offset: start, limit });
	return {
		...base,
		html: html.slice(start, end),
		offset: start,
		nextOffset: end < size ? end : null,
	};
};

/** read_artboard's selector read (15g3): one element's exact source, `document` parsed from read.html. */
export const selectArtboardRead = ({
	read,
	document,
	selector,
}: {
	read: ReadArtboardResult;
	document: ArtboardDocument;
	selector: string;
}): SelectedArtboardRead => {
	const { artboardId, html } = read;
	const matches = selectMatches(document, selector);
	if (matches === null) {
		// ponytail: one message for every null (outside the grammar, a NUL or lone surrogate, past
		// MAX_MATCH_WORK). Upgrade path: a parse-only export from selectorMatch.ts if agents trip the
		// work cap.
		throw new InvalidArgsError(
			`selector ${JSON.stringify(selector)} is outside the supported grammar (tag, #id, .class, [attr="value"], :nth-child(n), :nth-of-type(n), joined by " " or " > ") or too costly to match in artboard "${artboardId}". Use a simpler selector, or read_artboard without selector.`,
		);
	}
	const [element] = matches;
	if (element === undefined) {
		throw new SelectorNotFoundError({ artboardId, selector, reason: 'no-match' });
	}
	if (matches.length > 1) {
		throw new SelectorAmbiguousError({ artboardId, selector, count: matches.length });
	}
	const range = elementSourceRange({ html, element });
	if (range === undefined) {
		throw new SelectorNotFoundError({ artboardId, selector, reason: 'no-range' });
	}
	const { start, end } = range;
	const base = { ...readMeta(read), selector, start, end };
	if (end - start > MAX_READ_UNITS) {
		return {
			...base,
			tooLarge: true,
			next: `The element matched by selector is ${end - start} UTF-16 units, over the read cap of ${MAX_READ_TEXT}. Read it in slices: read_artboard with the same artboardId and pageId, no selector, offset ${start} and limit (at most ${MAX_READ_TEXT}), then each nextOffset until a slice reaches offset ${end}; text past ${end} is not part of the element. If hash changes between slices, read the selector again.`,
		};
	}
	const text = html.slice(start, end);
	return { ...base, html: text, occurrences: sourceOccurrences({ html, text, start }).count };
};
