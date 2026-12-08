import { describe, expect, it } from 'vite-plus/test';

import { type ReadArtboardResult } from './artboardFs';
import { InvalidArgsError } from './errors';
import { MAX_READ_UNITS } from './layout';
import { MAX_READ_TEXT, pageArtboardRead } from './readSlice';

const EMOJI = '\u{1F600}';
const HASH = `sha256:${'a'.repeat(64)}`;

const readOf = (html: string, hash = HASH): ReadArtboardResult => ({
	artboardId: 'hero',
	title: 'Hero',
	generation: 3,
	hash,
	viewport: '1280x800',
	html,
	updatedAt: '',
	active: true,
	activeSetBy: 'agent',
});

type Slice = { html: string; offset: number; nextOffset: number | null };

const slice = (html: string, offset: number | undefined, limit: number | undefined): Slice => {
	const result = pageArtboardRead({ read: readOf(html), offset, limit });
	if (!('html' in result)) {
		throw new Error('expected a slice');
	}
	return result;
};

// Limits 1 and 2: an emoji at every index k * limit - 1 while windows stay aligned (limit 2: the
// first window backs off, then every slice is one pair).
const alignedDocument = (limit: number, size: number): string => {
	const units: string[] = [];
	let line = 0;
	while (units.length < size) {
		const index = units.length;
		if ((index + 1) % limit === 0 && units.length + 2 <= size) {
			units.push(EMOJI[0] ?? '', EMOJI[1] ?? '');
			continue;
		}
		line += 1;
		units.push(line % (7 + (index % 13)) === 0 ? '\n' : String.fromCodePoint(97 + (index % 26)));
	}
	return units.join('');
};

// Limit 3 and up: every window [o, o + limit) has lines of varied length only in its front half
// and an emoji across its end (high surrogate at o + limit - 1), so the newline cut never wins and
// every slice but the last backs off one unit; the next window starts at that high surrogate.
const backOffDocument = (limit: number, size: number): string => {
	const units: string[] = [];
	let line = 0;
	let offset = 0;
	while (units.length < size) {
		const frontEnd = offset + Math.ceil(limit / 2);
		const high = offset + limit - 1;
		while (units.length < high) {
			const index = units.length;
			line += 1;
			const newline = index < frontEnd && line % (7 + (index % 13)) === 0;
			units.push(newline ? '\n' : String.fromCodePoint(97 + (index % 26)));
		}
		units.push(EMOJI[0] ?? '', EMOJI[1] ?? '');
		offset = high;
	}
	return units.join('');
};

const isHigh = (code: number): boolean => code >= 0xd8_00 && code <= 0xdb_ff;
const isLow = (code: number): boolean => code >= 0xdc_00 && code <= 0xdf_ff;

const readAll = (html: string, limit: number): Slice[] => {
	const slices: Slice[] = [];
	let offset: number | null = 0;
	while (offset !== null) {
		const next = slice(html, offset, limit);
		slices.push(next);
		offset = next.nextOffset;
	}
	return slices;
};

describe('pageArtboardRead', () => {
	it.each([1, 2, 3, 1000, MAX_READ_UNITS])(
		'limit %i: slices join exactly, stay within limit and never split a pair',
		(limit) => {
			const size = Math.min(3 * MAX_READ_UNITS + 17, limit * 40 + 17);
			const html = limit < 3 ? alignedDocument(limit, size) : backOffDocument(limit, size);
			const slices = readAll(html, limit);
			expect(slices.map((part) => part.html).join('')).toBe(html);
			for (const part of slices) {
				expect(part.html.length).toBeGreaterThan(0);
				const pairAtStart =
					limit === 1 && part.html.length === 2 && isHigh(part.html.charCodeAt(0));
				expect(part.html.length <= limit || pairAtStart).toBe(true);
				expect(isHigh(part.html.charCodeAt(part.html.length - 1))).toBe(false);
				expect(isLow(part.html.charCodeAt(0))).toBe(false);
			}
			// A backed-off slice ends one unit short, just before a pair that the full window would split.
			const backedOff = slices.filter(
				(part) =>
					part.nextOffset === part.offset + limit - 1 &&
					isHigh(html.charCodeAt(part.nextOffset)) &&
					!html.slice(part.offset, part.nextOffset).includes('\n', Math.ceil(limit / 2)),
			).length;
			const expected = limit === 1 ? 0 : limit === 2 ? 1 : slices.length - 1;
			expect(backedOff).toBe(expected);
		},
	);

	it('ends just after the last newline in the back half of the window', () => {
		// window [0, 10), back half [5, 10): newlines at 2, 6, 8 -> end 9
		expect(slice('ab\ndef\ng\nijklmnop', 0, 10)).toMatchObject({
			html: 'ab\ndef\ng\n',
			nextOffset: 9,
		});
		// a newline exactly at end - 1 ends at the window end
		expect(slice('abcdefghi\nxyz', 0, 10)).toMatchObject({ html: 'abcdefghi\n', nextOffset: 10 });
		// a newline only in the front half is ignored: window end
		expect(slice('a\ncdefghijklmn', 0, 10)).toMatchObject({ nextOffset: 10 });
		// no newline and a pair across the window end: one unit less
		expect(slice(`abcdefghi${EMOJI}z`, 0, 10)).toMatchObject({ html: 'abcdefghi', nextOffset: 9 });
		// the back half starts at offset + ceil(limit / 2): limit 5 from 2 -> [5, 7); newline at 4 ignored
		expect(slice('xxab\ncdefg', 2, 5)).toMatchObject({ html: 'ab\ncd', nextOffset: 7 });
	});

	it('limit 1 at a high surrogate returns the whole pair', () => {
		expect(slice(`a${EMOJI}b`, 1, 1)).toMatchObject({ html: EMOJI, nextOffset: 3 });
	});

	it('no limit, within the cap: the whole document', () => {
		const html = 'x'.repeat(MAX_READ_UNITS);
		expect(slice(html, undefined, undefined)).toMatchObject({ html, offset: 0, nextOffset: null });
	});

	it('no limit, over the cap: no html, tooLarge and the next step', () => {
		const html = 'x'.repeat(3 * MAX_READ_UNITS + 17);
		const result = pageArtboardRead({ read: readOf(html), offset: undefined, limit: undefined });
		expect('html' in result).toBe(false);
		expect('offset' in result || 'nextOffset' in result).toBe(false);
		expect(result).toMatchObject({ tooLarge: true, size: html.length, generation: 3 });
		expect('next' in result && result.next).toContain('"hero"');
	});

	const changedHint =
		'If you were paging, the artboard may have changed: read again from offset 0.';

	it.each([
		[
			0,
			undefined,
			`read_artboard takes offset only with limit. Add limit (at most ${MAX_READ_TEXT}) and retry.`,
		],
		[
			5,
			undefined,
			`read_artboard takes offset only with limit. Add limit (at most ${MAX_READ_TEXT}) and retry.`,
		],
		[4, 2, `offset 4 is past the end of artboard "hero" (size 3). ${changedHint}`],
		[2, 2, `offset 2 splits a character in artboard "hero". ${changedHint}`],
	])(
		'offset %i with limit %s throws INVALID_ARGS with the authored message',
		(offset, limit, message) => {
			const html = `a${EMOJI}`;
			expect(() => pageArtboardRead({ read: readOf(html), offset, limit })).toThrow(
				new InvalidArgsError(message),
			);
			expect(() => pageArtboardRead({ read: readOf(html), offset, limit })).toThrow(
				InvalidArgsError,
			);
		},
	);

	it('offset at the end is an empty last slice; a limit past the end returns the rest', () => {
		expect(slice('abc', 3, 2)).toMatchObject({ html: '', nextOffset: null });
		expect(slice('abcdef', 2, 100)).toMatchObject({ html: 'cdef', nextOffset: null });
	});

	it('returns the hash lowercase', () => {
		const result = pageArtboardRead({
			read: readOf('x', `sha256:${'A'.repeat(64)}`),
			offset: undefined,
			limit: undefined,
		});
		expect(result.hash).toBe(`sha256:${'a'.repeat(64)}`);
	});
});
