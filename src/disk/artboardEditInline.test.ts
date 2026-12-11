import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { type EditResult, editArtboardHtml } from './artboardEdit';
import { parseArtboardDocument } from './commentTarget';
import type { TextRun } from './textRuns';

const NBSP = String.fromCodePoint(0xa0);

const inline = (
	html: string,
	sourceNumber: number,
	runs: TextRun[],
	liveRuns: TextRun[],
): EditResult =>
	editArtboardHtml({
		html,
		document: parseArtboardDocument(html),
		edit: { sourceNumber, field: 'inline', runs, liveRuns },
	});

const ok = (html: string, removed = 0): EditResult => ({ ok: true, html, removed });

const FAQ =
	'<section>\n  <p class="faq">Cursor and VS Code. Vibeboard is not on the Marketplace yet, so for now you install it from a <code>.vsix</code> file with <strong>Extensions: Install from VSIX…</strong>. The <a href="docs/install.html" class="x">install guide</a> has the steps.</p>\n</section>';

// section 0, p 1, code 2, strong 3, a 4.
const faqRuns = ({
	lead = 'Cursor and VS Code. Vibeboard is not on the Marketplace yet, so for now you install it from a ',
	code = ['.vsix'] as TextRun[],
	mid = ' file with ',
	strong = ['Extensions: Install from VSIX…'] as TextRun[],
	link = ['install guide'] as TextRun[],
} = {}): TextRun[] => [
	lead,
	{ src: 2, runs: code },
	mid,
	{ src: 3, runs: strong },
	'. The ',
	{ src: 4, runs: link },
	' has the steps.',
];

const LIVE = faqRuns();

test('a text change between inline tags rewrites only that gap', () => {
	const runs = faqRuns({
		lead: 'Cursor and VS Code. Vibeboard is not on the Marketplace yet, for now, install it from a ',
	});
	assert.deepEqual(
		inline(FAQ, 1, runs, LIVE),
		ok(FAQ.replace('so for now you install it from', 'for now, install it from')),
	);
});

test('a text change inside the link lands in the link; nested inline edits at both levels', () => {
	assert.deepEqual(
		inline(FAQ, 1, faqRuns({ link: ['setup guide'] }), LIVE),
		ok(FAQ.replace('>install guide<', '>setup guide<')),
	);
	const nested = '<p>See <a href="#">the <code>x</code> doc</a>.</p>';
	const live: TextRun[] = [
		'See ',
		{ src: 1, runs: ['the ', { src: 2, runs: ['x'] }, ' doc'] },
		'.',
	];
	assert.deepEqual(
		inline(
			nested,
			0,
			['Read ', { src: 1, runs: ['the ', { src: 2, runs: ['y'] }, ' docs'] }, '.'],
			live,
		),
		ok('<p>Read <a href="#">the <code>y</code> docs</a>.</p>'),
	);
});

test('a space deleted or added at a tag boundary is saved exactly', () => {
	assert.deepEqual(
		inline(
			FAQ,
			1,
			faqRuns({
				lead: 'Cursor and VS Code. Vibeboard is not on the Marketplace yet, so for now you install it from a',
				mid: '  file with ',
			}),
			LIVE,
		),
		ok(FAQ.replace('from a <code>', 'from a<code>').replace('</code> file', '</code>  file')),
	);
});

test('emptying an inline element removes it, descendants counted', () => {
	const runs = faqRuns({ strong: [] });
	assert.deepEqual(
		inline(FAQ, 1, runs, LIVE),
		ok(
			FAQ.replace(
				' file with <strong>Extensions: Install from VSIX…</strong>. The ',
				' file with . The ',
			),
			1,
		),
	);
	// Missing from the runs counts the same.
	const without = LIVE.filter((run) => typeof run === 'string' || run.src !== 3);
	assert.deepEqual(
		inline(FAQ, 1, without, LIVE),
		ok(
			FAQ.replace('<strong>Extensions: Install from VSIX…</strong>', '').replace(
				' file with . The ',
				' file with . The ',
			),
			1,
		),
	);
	const nested = '<p>A <a href="#"><code>x</code></a> b</p>';
	assert.deepEqual(
		inline(
			nested,
			0,
			['A ', { src: 1, runs: [{ src: 2, runs: [] }] }, ' b'],
			['A ', { src: 1, runs: [{ src: 2, runs: ['x'] }] }, ' b'],
		),
		ok('<p>A  b</p>', 2),
	);
});

test('an element that held no text stays', () => {
	const html = '<p><span class="icon"></span> Save now</p>';
	assert.deepEqual(
		inline(html, 0, [{ src: 1, runs: [] }, ' Save later'], [{ src: 1, runs: [] }, ' Save now']),
		ok('<p><span class="icon"></span> Save later</p>'),
	);
});

test('an untouched gap keeps its entities; a changed one writes characters', () => {
	const html = '<p>It&rsquo;s <b>bold</b> and &rsquo;this&rsquo;</p>';
	const live: TextRun[] = ['It’s ', { src: 1, runs: ['bold'] }, ' and ’this’'];
	assert.deepEqual(
		inline(html, 0, ['It’s ', { src: 1, runs: ['bold'] }, ' and ’that’'], live),
		ok('<p>It&rsquo;s <b>bold</b> and ’that’</p>'),
	);
});

test('a typed no-break space is a space unless the sentence held one', () => {
	const html = '<p>a <b>b</b> c</p>';
	const live: TextRun[] = ['a ', { src: 1, runs: ['b'] }, ' c'];
	assert.deepEqual(
		inline(html, 0, ['a ', { src: 1, runs: ['b'] }, ` c d${NBSP}`], live),
		ok('<p>a <b>b</b> c d </p>'),
	);
	const kept = '<p>a&nbsp;<b>b</b> c</p>';
	assert.deepEqual(
		inline(
			kept,
			0,
			[`a${NBSP}`, { src: 1, runs: ['b'] }, ' cd'],
			[`a${NBSP}`, { src: 1, runs: ['b'] }, ' c'],
		),
		ok('<p>a&nbsp;<b>b</b> cd</p>'),
	);
});

test('a CRLF gap keeps CRLF; a pre keeps its dropped newline', () => {
	const crlf = '<p>one\r\n  two <b>x</b></p>';
	assert.deepEqual(
		inline(
			crlf,
			0,
			['one\n  three ', { src: 1, runs: ['x'] }],
			['one\n  two ', { src: 1, runs: ['x'] }],
		),
		ok('<p>one\r\n  three <b>x</b></p>'),
	);
	const pre = '<pre>\nfoo <b>x</b></pre>';
	assert.deepEqual(
		inline(pre, 0, ['bar ', { src: 1, runs: ['x'] }], ['foo ', { src: 1, runs: ['x'] }]),
		ok('<pre>\nbar <b>x</b></pre>'),
	);
});

test('a plain element edits through the inline variant, encoding markup', () => {
	assert.deepEqual(
		inline('<p>Hi</p>', 0, ['Hi <there> & you'], ['Hi']),
		ok('<p>Hi &lt;there&gt; &amp; you</p>'),
	);
	assert.deepEqual(inline('<p>Hi</p>', 0, ['Hi'], ['Hi']), ok('<p>Hi</p>'));
	// A <br> stays where it was.
	assert.deepEqual(
		inline('<p>a<br>b</p>', 0, ['a', { src: 1, runs: [] }, 'c'], ['a', { src: 1, runs: [] }, 'b']),
		ok('<p>a<br>c</p>'),
	);
});

test('non-inline content, a moved number or a re-parented one is refused', () => {
	const refusedInline = { ok: false, refusal: 'not-inline-text' };
	for (const html of [
		'<p>a <!-- c --> b</p>',
		'<div>a <div>b</div></div>',
		'<p>a <svg><a>b</a></svg></p>',
		'<p>a <b>b</p>',
	]) {
		assert.deepEqual(inline(html, 0, ['a'], ['a']), refusedInline, html);
	}
	const html = '<p>a <b>b</b> <i>c</i></p>';
	const live: TextRun[] = ['a ', { src: 1, runs: ['b'] }, ' ', { src: 2, runs: ['c'] }];
	assert.deepEqual(
		inline(html, 0, ['a ', { src: 2, runs: ['c'] }, ' ', { src: 1, runs: ['b'] }], live),
		refusedInline,
	);
	assert.deepEqual(
		inline(html, 0, ['a ', { src: 1, runs: ['b', { src: 2, runs: ['c'] }] }], live),
		refusedInline,
	);
	assert.deepEqual(inline(html, 0, ['a ', { src: 7, runs: ['b'] }], live), refusedInline);
	// A kept child of a removed parent.
	const nested = '<p><a href="#">x <code>y</code></a></p>';
	assert.deepEqual(
		inline(
			nested,
			0,
			[{ src: 2, runs: ['y'] }],
			[{ src: 1, runs: ['x ', { src: 2, runs: ['y'] }] }],
		),
		refusedInline,
	);
});

test('live runs that differ from the source are refused as text-changed', () => {
	assert.deepEqual(inline(FAQ, 1, LIVE, faqRuns({ mid: ' file via ' })), {
		ok: false,
		refusal: 'text-changed',
	});
});

test('malformed runs are refused before any rule', () => {
	assert.deepEqual(
		editArtboardHtml({
			html: '<p>a</p>',
			document: parseArtboardDocument('<p>a</p>'),
			edit: { sourceNumber: 0, field: 'inline', runs: [{ src: -1, runs: [] }], liveRuns: ['a'] },
		}),
		{ ok: false, refusal: 'invalid-value' },
	);
});

test('a tag flattened away with its text unchanged is removed, not a no-op', () => {
	const html = '<p>a<b>x</b>c</p>';
	assert.deepEqual(
		inline(html, 0, ['axc'], ['a', { src: 1, runs: ['x'] }, 'c']),
		ok('<p>axc</p>', 1),
	);
});
