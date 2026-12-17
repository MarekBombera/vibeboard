import { describe, expect, it } from 'vite-plus/test';

import { type ReadArtboardResult } from './artboardFs';
import { parseArtboardDocument } from './commentTarget';
import { InvalidArgsError, SelectorAmbiguousError, SelectorNotFoundError } from './errors';
import { MAX_READ_UNITS } from './layout';
import { MAX_READ_TEXT, pageArtboardRead, selectArtboardRead } from './readSlice';

const EMOJI = '\u{1F600}';
const HASH = `sha256:${'a'.repeat(64)}`;

const readOf = (html: string, hash = HASH): ReadArtboardResult => ({
	artboardId: 'hero',
	title: 'Hero',
	generation: 3,
	hash,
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

describe('selectArtboardRead', () => {
	const select = (html: string, selector: string, hash = HASH) =>
		selectArtboardRead({
			read: readOf(html, hash),
			document: parseArtboardDocument(html),
			selector,
		});

	const thrown = (run: () => unknown): unknown => {
		try {
			run();
		} catch (error: unknown) {
			return error;
		}
		throw new Error('expected a throw');
	};

	const page = (body: string): string =>
		`<!doctype html>\n<html>\n<head><title>t</title></head>\n<body>\n${body}\n</body>\n</html>\n`;

	const agents = [
		'<section class="agents">',
		'  <h2>Agents</h2>',
		'  <ul>',
		'    <li>One <b>bold</b></li>',
		'    <li>Two</li>',
		'  </ul>',
		'</section>',
	].join('\n');

	it('one match: the exact outer source, its range and occurrences 1', () => {
		const html = page(`<main>\n${agents}\n<p>after</p>\n</main>`);
		const result = select(html, 'section.agents');
		if (!('html' in result)) {
			throw new Error('expected html');
		}
		expect(result.html).toBe(html.slice(result.start, result.end));
		expect(result.html).toBe(agents);
		expect(result.start).toBe(html.indexOf('<section'));
		expect(result).toMatchObject({ occurrences: 1, selector: 'section.agents' });
	});

	it('two identical texts: the matched one with occurrences 2', () => {
		const section = '<section class="s"><p>same</p></section>';
		const html = page(`<div id="a">${section}</div>\n<div id="b">${section}</div>`);
		const result = select(html, '#a > section');
		expect(result).toMatchObject({
			html: section,
			start: html.indexOf(section),
			occurrences: 2,
		});
	});

	it('no match: SELECTOR_NOT_FOUND no-match, naming the source-not-live rule', () => {
		const error = thrown(() => select(page('<p>x</p>'), 'section.agents'));
		expect(error).toBeInstanceOf(SelectorNotFoundError);
		expect(error).toMatchObject({ code: 'SELECTOR_NOT_FOUND', reason: 'no-match' });
		expect((error as Error).message).toContain(
			"The file's source is searched, not the live page: an element a script adds is never found.",
		);
	});

	it('two matches: SELECTOR_AMBIGUOUS with the count', () => {
		const error = thrown(() => select(page('<p>one</p>\n<p>two</p>'), 'p'));
		expect(error).toBeInstanceOf(SelectorAmbiguousError);
		expect(error).toMatchObject({ code: 'SELECTOR_AMBIGUOUS', count: 2 });
		expect((error as Error).message).toBe(
			'Selector "p" matches 2 elements in artboard "hero". Make it match one (add an #id, a class or :nth-of-type(n)) and retry.',
		);
	});

	it('an implied end tag: SELECTOR_NOT_FOUND no-range', () => {
		const error = thrown(() => select(page('<ul><li id="a">one<li>two</ul>'), '#a'));
		expect(error).toMatchObject({ code: 'SELECTOR_NOT_FOUND', reason: 'no-range' });
	});

	it('a table without tbody: SELECTOR_NOT_FOUND no-range naming the implied tag', () => {
		const error = thrown(() => select(page('<table id="t"><tr><td>x</td></tr></table>'), '#t'));
		expect(error).toMatchObject({ code: 'SELECTOR_NOT_FOUND', reason: 'no-range' });
		expect((error as Error).message).toContain('an implied tag such as tbody');
	});

	it('body on a multi-line document: SELECTOR_NOT_FOUND no-range', () => {
		const error = thrown(() => select(page('<p>x</p>'), 'body'));
		expect(error).toMatchObject({ code: 'SELECTOR_NOT_FOUND', reason: 'no-range' });
	});

	it.each(['div:hover', 'a, b', 'section '])(
		'selector %j outside the grammar: INVALID_ARGS naming the grammar',
		(selector) => {
			const error = thrown(() => select(page('<section>x</section>'), selector));
			expect(error).toBeInstanceOf(InvalidArgsError);
			expect((error as Error).message).toBe(
				`selector ${JSON.stringify(selector)} is outside the supported grammar (tag, #id, .class, [attr="value"], :nth-child(n), :nth-of-type(n), joined by " " or " > ") or too costly to match in artboard "hero". Use a simpler selector, or read_artboard without selector.`,
			);
		},
	);

	it('over the cap: tooLarge with the exact range and next, no html or occurrences', () => {
		const div = `<div id="big">${'x'.repeat(MAX_READ_UNITS + 1)}</div>`;
		const html = page(div);
		const result = select(html, '#big');
		const start = html.indexOf('<div');
		const end = start + div.length;
		expect('html' in result).toBe(false);
		expect('occurrences' in result).toBe(false);
		expect(result).toMatchObject({ tooLarge: true, start, end });
		expect('next' in result && result.next).toBe(
			`The element matched by selector is ${end - start} UTF-16 units, over the read cap of 22,528. Read it in slices: read_artboard with the same artboardId and pageId, no selector, offset ${start} and limit (at most 22,528), then each nextOffset until a slice reaches offset ${end}; text past ${end} is not part of the element. If hash changes between slices, read the selector again.`,
		);
	});

	it('the cap is inclusive: exactly MAX_READ_UNITS returns html, one more is tooLarge', () => {
		const open = '<div id="edge">';
		const close = '</div>';
		const atCap = `${open}${'x'.repeat(MAX_READ_UNITS - open.length - close.length)}${close}`;
		const overCap = `${open}${'x'.repeat(MAX_READ_UNITS + 1 - open.length - close.length)}${close}`;
		expect(atCap).toHaveLength(MAX_READ_UNITS);
		expect(select(page(atCap), '#edge')).toMatchObject({ html: atCap, occurrences: 1 });
		expect(select(page(overCap), '#edge')).toMatchObject({ tooLarge: true });
	});

	it('non-ASCII before the element: start and end are UTF-16 offsets', () => {
		const html = page(`<p>${EMOJI}${EMOJI}</p>\n<section id="s">${EMOJI} here</section>`);
		const result = select(html, '#s');
		expect(result).toMatchObject({ html: `<section id="s">${EMOJI} here</section>` });
		expect(html.slice(result.start, result.end)).toBe(`<section id="s">${EMOJI} here</section>`);
	});

	it('meta equals the plain read: size, normalized hash, generation, activeSetBy', () => {
		const html = page('<section id="s">x</section>');
		const upper = `sha256:${'A'.repeat(64)}`;
		const plain = pageArtboardRead({
			read: readOf(html, upper),
			offset: undefined,
			limit: undefined,
		});
		const result = select(html, '#s', upper);
		for (const key of [
			'size',
			'hash',
			'generation',
			'activeSetBy',
			'title',
			'updatedAt',
			'active',
		] as const) {
			expect(result[key]).toBe(plain[key]);
		}
		expect(result.hash).toBe(`sha256:${'a'.repeat(64)}`);
	});
});
