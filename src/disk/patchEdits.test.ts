import { describe, expect, it } from 'vite-plus/test';

import { applyFindReplaceEdits } from './patchEdits';

const EMOJI = '\u{1F600}';

describe('applyFindReplaceEdits', () => {
	it('replaces exactly the matched range and keeps every other byte', () => {
		const html = '<style>.a{color:red}</style><p>red</p>';
		expect(applyFindReplaceEdits(html, [{ find: 'color:red', replace: 'color:green' }])).toEqual({
			ok: true,
			html: '<style>.a{color:green}</style><p>red</p>',
		});
	});

	it('applies edits in order, each against the result of the ones before it', () => {
		expect(
			applyFindReplaceEdits('<p>one</p>', [
				{ find: 'one', replace: 'two three' },
				{ find: 'three', replace: 'four' },
			]),
		).toEqual({ ok: true, html: '<p>two four</p>' });
		expect(
			applyFindReplaceEdits('<p>one</p>', [
				{ find: 'one', replace: 'two' },
				{ find: 'one', replace: 'x' },
			]),
		).toEqual({ ok: false, refusal: 'not-found', index: 1 });
	});

	it('refuses a missing find with its index and runs no later edit', () => {
		expect(
			applyFindReplaceEdits('<p>a</p>', [
				{ find: 'zzz', replace: 'x' },
				{ find: 'a', replace: 'b' },
			]),
		).toEqual({ ok: false, refusal: 'not-found', index: 0 });
	});

	it('refuses a repeated find with both offsets, overlaps included', () => {
		expect(applyFindReplaceEdits('<p>x</p><p>x</p>', [{ find: 'x', replace: 'y' }])).toEqual({
			ok: false,
			refusal: 'ambiguous',
			index: 0,
			offsets: [3, 11],
		});
		expect(applyFindReplaceEdits('aaa', [{ find: 'aa', replace: 'b' }])).toEqual({
			ok: false,
			refusal: 'ambiguous',
			index: 0,
			offsets: [0, 1],
		});
		// Edit 0 grows the text before the repeats by 4 units: offsets are in the edited document.
		expect(
			applyFindReplaceEdits('ab-cd-cd-', [
				{ find: 'ab', replace: 'abcdef' },
				{ find: 'cd-', replace: 'x' },
			]),
		).toEqual({ ok: false, refusal: 'ambiguous', index: 1, offsets: [7, 10] });
	});

	it('lands replace text literally, $ patterns included', () => {
		for (const replace of ['$&', '$1', '$$', "$'", '$`']) {
			expect(applyFindReplaceEdits('<p>(a)</p>', [{ find: '(a)', replace }])).toEqual({
				ok: true,
				html: `<p>${replace}</p>`,
			});
		}
	});

	it('deletes with an empty replace and returns the same string when find equals replace', () => {
		expect(applyFindReplaceEdits('<p>ab</p>', [{ find: 'b', replace: '' }])).toEqual({
			ok: true,
			html: '<p>a</p>',
		});
		expect(applyFindReplaceEdits('<p>ab</p>', [{ find: 'ab', replace: 'ab' }])).toEqual({
			ok: true,
			html: '<p>ab</p>',
		});
	});

	it('joins surrogate pairs next to the match exactly as written', () => {
		expect(
			applyFindReplaceEdits(`${EMOJI}red${EMOJI}`, [{ find: 'red', replace: `${EMOJI}x` }]),
		).toEqual({ ok: true, html: `${EMOJI}${EMOJI}x${EMOJI}` });
	});

	it('counts line endings: \\n does not match \\r\\n', () => {
		expect(applyFindReplaceEdits('<p>a\r\nb</p>', [{ find: 'a\nb', replace: 'c' }])).toEqual({
			ok: false,
			refusal: 'not-found',
			index: 0,
		});
	});
});
