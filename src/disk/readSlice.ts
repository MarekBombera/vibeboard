import { type ReadArtboardResult } from './artboardFs';
import { InvalidArgsError } from './errors';
import { normalizeHash } from './hash';
import { MAX_READ_UNITS } from './layout';

type PageArtboardReadArgs = {
	read: ReadArtboardResult;
	offset: number | undefined;
	limit: number | undefined;
};

type ReadMeta = Omit<ReadArtboardResult, 'html'> & { size: number };

type PagedArtboardRead =
	| (ReadMeta & { html: string; offset: number; nextOffset: number | null })
	| (ReadMeta & { tooLarge: true; next: string });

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

/** The one slice rule of read_artboard (13d): one slice, or no html over the cap without limit. */
export const pageArtboardRead = ({
	read,
	offset,
	limit,
}: PageArtboardReadArgs): PagedArtboardRead => {
	const { html, ...meta } = read;
	const size = html.length;
	const base = { ...meta, hash: normalizeHash(read.hash), size };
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
