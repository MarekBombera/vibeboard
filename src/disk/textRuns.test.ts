import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { MAX_EDIT_TEXT_CHARS, MAX_INLINE_DEPTH, MAX_INLINE_ELEMENTS } from './layout';
import { checkTextRuns, type TextRun, typedRuns } from './textRuns';

test('checkTextRuns caps depth, element count, length and control characters', () => {
	const nest = (depth: number): TextRun[] =>
		depth === 0 ? ['x'] : [{ src: depth, runs: nest(depth - 1) }];
	assert.deepEqual(checkTextRuns(nest(MAX_INLINE_DEPTH)), nest(MAX_INLINE_DEPTH));
	assert.equal(checkTextRuns(nest(MAX_INLINE_DEPTH + 1)), undefined);
	const wide = (count: number): TextRun[] =>
		Array.from({ length: count }, (_, src) => ({ src, runs: [] }));
	assert.equal(checkTextRuns(wide(MAX_INLINE_ELEMENTS))?.length, MAX_INLINE_ELEMENTS);
	assert.equal(checkTextRuns(wide(MAX_INLINE_ELEMENTS + 1)), undefined);
	assert.deepEqual(checkTextRuns(['a'.repeat(MAX_EDIT_TEXT_CHARS)])?.length, 1);
	assert.equal(
		checkTextRuns(['a'.repeat(MAX_EDIT_TEXT_CHARS), { src: 0, runs: ['b'] }]),
		undefined,
	);
	assert.deepEqual(checkTextRuns(['a\tb\nc']), ['a\tb\nc']);
	for (const bad of [
		['a\u0000'],
		['a\u0007'],
		['\uD800'],
		[{ src: -1, runs: [] }],
		[{ src: 1.5, runs: [] }],
		[{ src: 1, runs: [], extra: 1 }],
		[{ src: 1 }],
		[1],
		'a',
		[null],
	]) {
		assert.equal(checkTextRuns(bad), undefined, JSON.stringify(bad));
	}
	// Canonical: strings merged, empty ones dropped.
	assert.deepEqual(checkTextRuns(['a', '', 'b', { src: 0, runs: ['', 'c'] }]), [
		'ab',
		{ src: 0, runs: ['c'] },
	]);
});

test('typedRuns turns a typed no-break space into a space unless the text held one', () => {
	const nbsp = String.fromCodePoint(0xa0);
	assert.deepEqual(
		typedRuns({ live: ['a b'], typed: [`a b${nbsp}`, { src: 0, runs: [`${nbsp}c`] }] }),
		['a b ', { src: 0, runs: [' c'] }],
	);
	assert.deepEqual(typedRuns({ live: [`a${nbsp}b`], typed: [`a${nbsp}bc${nbsp}`] }), [
		`a${nbsp}bc${nbsp}`,
	]);
});
