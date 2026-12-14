import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import {
	CHECK_BUDGET_MS,
	commentFlags,
	lostTargetCount,
	matchCommentTarget,
	parseArtboardDocument,
	targetAgrees,
} from './commentTarget';
import type { Comment } from './commentsFile';
import { numberedElements } from './sourceTags';

// Pinned values: the module keeps these private.
const HINT_FRAME_MISSING = "The frame's artboard no longer exists.";
const HINT_FRAME_UNREADABLE = "The frame's artboard file cannot be read.";
const HINT_UNCHECKED =
	'The target is generated or changed by script; it cannot be checked from disk.';
const HINT_NO_SINGLE_MATCH = 'The selector now matches no element or several elements.';
const HINT_CONTAINER =
	'The target contains other elements; edits inside it (including fixes for nested comments) mark it stale.';

const fingerprintOf = (html: string, selector: string): string => {
	const match = matchCommentTarget({ document: parseArtboardDocument(html), selector });
	assert.equal(match.checkable, true);
	assert.equal(match.matches, 1);
	assert.ok(match.fingerprint);
	return match.fingerprint;
};

test('re-indenting between tags keeps the fingerprint', () => {
	const compact = '<main><p>Hi</p></main>';
	const indented = '<main>\n  <p>Hi</p>\n</main>';
	assert.equal(fingerprintOf(compact, 'p'), fingerprintOf(indented, 'p'));
});

test('re-indenting a text leaf keeps the fingerprint', () => {
	assert.equal(fingerprintOf('<p>Hi</p>', 'p'), fingerprintOf('<p>\n  Hi\n</p>', 'p'));
});

test('editing text inside the target changes the fingerprint', () => {
	assert.notEqual(fingerprintOf('<p>Hi</p>', 'p'), fingerprintOf('<p>Hey</p>', 'p'));
});

test('reordering attributes changes the fingerprint', () => {
	assert.notEqual(
		fingerprintOf('<p class="a" id="x">Hi</p>', 'p'),
		fingerprintOf('<p id="x" class="a">Hi</p>', 'p'),
	);
});

test('editing a sibling leaves the target fresh', () => {
	const before = '<section><p>Keep</p><p>Other</p></section>';
	const after = '<section><p>Keep</p><p>Changed</p></section>';
	const selector = 'p:nth-of-type(1)';
	const target = {
		isPage: false,
		selector,
		targetFingerprint: fingerprintOf(before, selector),
	};
	assert.deepEqual(commentFlags({ target, document: parseArtboardDocument(after) }), {
		stale: false,
		targetMissing: false,
	});
});

test('editing inside a container target is stale and carries HINT_CONTAINER', () => {
	const before = '<section><p>Keep</p></section>';
	const after = '<section><p>Changed</p></section>';
	const target = {
		isPage: false,
		selector: 'section',
		targetFingerprint: fingerprintOf(before, 'section'),
	};
	assert.deepEqual(commentFlags({ target, document: parseArtboardDocument(after) }), {
		stale: true,
		targetMissing: false,
		hint: HINT_CONTAINER,
	});
});

test('a card inserted before the target makes the :nth-child hit stale', () => {
	const before = '<div><article>One</article><article>Two</article></div>';
	const after = '<div><article>New</article><article>One</article><article>Two</article></div>';
	const selector = 'article:nth-child(2)';
	const target = {
		isPage: false,
		selector,
		targetFingerprint: fingerprintOf(before, selector),
	};
	const flags = commentFlags({ target, document: parseArtboardDocument(after) });
	assert.equal(flags.stale, true);
	assert.equal(flags.targetMissing, false);
});

test('0 matches is targetMissing', () => {
	const html = '<p>Hi</p>';
	const target = { isPage: false, selector: 'h1', targetFingerprint: fingerprintOf(html, 'p') };
	assert.deepEqual(commentFlags({ target, document: parseArtboardDocument(html) }), {
		stale: null,
		targetMissing: true,
		hint: HINT_NO_SINGLE_MATCH,
	});
});

test('2+ matches is targetMissing', () => {
	const html = '<div><p>A</p><p>B</p></div>';
	const target = {
		isPage: false,
		selector: 'p',
		targetFingerprint: fingerprintOf('<p>A</p>', 'p'),
	};
	assert.deepEqual(commentFlags({ target, document: parseArtboardDocument(html) }), {
		stale: null,
		targetMissing: true,
		hint: HINT_NO_SINGLE_MATCH,
	});
});

// Each size is past a cap an earlier matcher needed (64 deep, 20,000 elements, 5,000 siblings,
// 2 descendant steps).
// ponytail: about 80 ms alone, but once 5.8 s right after a browser run (F-461), so it gets 20 s
// instead of the 5 s default; if it creeps past that alone, shrink the pages.
test(
	'deep, wide and large pages and longer descendant chains are checkable',
	{ timeout: 20_000 },
	() => {
		const deep = parseArtboardDocument(`${'<div>'.repeat(100)}leaf${'</div>'.repeat(100)}`);
		assert.deepEqual(matchCommentTarget({ document: deep, selector: 'p div div div' }), {
			checkable: true,
			matches: 0,
		});
		assert.deepEqual(matchCommentTarget({ document: deep, selector: 'div div div div div' }), {
			checkable: true,
			matches: 96,
		});
		const list = (count: number): string => `<ul>${'<li>x</li>'.repeat(count)}</ul>`;
		const wide = matchCommentTarget({
			document: parseArtboardDocument(list(6000)),
			selector: 'li:nth-child(3)',
		});
		assert.equal(wide.checkable && wide.matches, 1);
		const large = matchCommentTarget({
			document: parseArtboardDocument(list(4000).repeat(6)),
			selector: 'ul:nth-child(1) > li:nth-child(2)',
		});
		assert.equal(large.checkable && large.matches, 1);
		const chained = matchCommentTarget({
			document: parseArtboardDocument(`${'<div>'.repeat(60)}leaf${'</div>'.repeat(60)}`),
			selector: Array.from({ length: 60 }, () => 'div').join(' > '),
		});
		assert.equal(chained.checkable && chained.matches, 1);
	},
);

// Skipped under Stryker: a work budget instrumentation slows past the timeout.
test.skipIf(process.env.STRYKER_MUTATOR_WORKER !== undefined)(
	'a selector outside the grammar or past MAX_MATCH_WORK reads unchecked',
	() => {
		const html = `${'<div>'.repeat(50_000)}leaf${'</div>'.repeat(50_000)}`;
		const selector = `${'div '.repeat(249)}div`;
		const target = { isPage: false, selector, targetFingerprint: 'sha256:x' };
		assert.deepEqual(commentFlags({ target, document: parseArtboardDocument(html) }), {
			stale: null,
			targetMissing: null,
			hint: HINT_UNCHECKED,
		});
		assert.deepEqual(
			matchCommentTarget({ document: parseArtboardDocument('<p>x</p>'), selector: '[' }),
			{ checkable: false },
		);
	},
);

// Spreading this many children into one push() overflows the call stack (RangeError).
test('a target with a very wide subtree is read without throwing', () => {
	const html = `<div id="w"><ul>${'<li>x</li>'.repeat(200_000)}</ul></div>`;
	const match = matchCommentTarget({ document: parseArtboardDocument(html), selector: '#w' });
	assert.equal(match.checkable && match.matches, 1);
	assert.equal(match.checkable && match.text?.length, 200_000);
});

// Attributes keyed by local name alone keep only one of xlink:href and href, so an edit to the
// other would not change the fingerprint.
test('editing a namespaced SVG attribute inside the target changes the fingerprint', () => {
	assert.notEqual(
		fingerprintOf('<svg><a xlink:href="#x" href="#y">l</a></svg>', 'svg'),
		fingerprintOf('<svg><a xlink:href="#z" href="#y">l</a></svg>', 'svg'),
	);
});

test('a one-match result carries the element; zero and many matches do not', () => {
	const document = parseArtboardDocument('<p>one</p><a>x</a><a>y</a>');
	const one = matchCommentTarget({ document, selector: 'p' });
	assert.equal(one.checkable && one.element?.tagName, 'p');
	const many = matchCommentTarget({ document, selector: 'a' });
	assert.deepEqual(many, { checkable: true, matches: 2 });
});

test('match results are cached per document and selector, never shared across documents', () => {
	const first = parseArtboardDocument('<p>one</p>');
	const second = parseArtboardDocument('<p>two</p>');
	const firstMatch = matchCommentTarget({ document: first, selector: 'p' });
	const secondMatch = matchCommentTarget({ document: second, selector: 'p' });
	assert.equal(firstMatch.checkable && firstMatch.text, 'one');
	assert.equal(secondMatch.checkable && secondMatch.text, 'two');
	assert.equal(matchCommentTarget({ document: first, selector: 'p' }), firstMatch);
	assert.notEqual(matchCommentTarget({ document: first, selector: 'body > p' }), firstMatch);
});

test('page comment with a missing frame is targetMissing and not stale', () => {
	assert.deepEqual(
		commentFlags({ target: { isPage: true, selector: 'body' }, document: 'missing' }),
		{ stale: false, targetMissing: true, hint: HINT_FRAME_MISSING },
	);
});

test('page comment with a present frame is never stale', () => {
	assert.deepEqual(
		commentFlags({
			target: { isPage: true, selector: 'body' },
			document: parseArtboardDocument('<p>changed</p>'),
		}),
		{ stale: false, targetMissing: false },
	);
});

test('element comment with a missing frame is targetMissing', () => {
	assert.deepEqual(
		commentFlags({
			target: { isPage: false, selector: 'p', targetFingerprint: 'sha256:'.padEnd(71, '0') },
			document: 'missing',
		}),
		{ stale: null, targetMissing: true, hint: HINT_FRAME_MISSING },
	);
});

test('unreadable frame is unchecked', () => {
	assert.deepEqual(
		commentFlags({
			target: { isPage: false, selector: 'p', targetFingerprint: 'sha256:'.padEnd(71, '0') },
			document: 'unreadable',
		}),
		{ stale: null, targetMissing: null, hint: HINT_FRAME_UNREADABLE },
	);
});

test('page comment on an unreadable frame is unchecked, not fresh', () => {
	assert.deepEqual(
		commentFlags({ target: { isPage: true, selector: 'body' }, document: 'unreadable' }),
		{ stale: null, targetMissing: null, hint: HINT_FRAME_UNREADABLE },
	);
});

test('no fingerprint is unchecked', () => {
	assert.deepEqual(
		commentFlags({
			target: { isPage: false, selector: 'p' },
			document: parseArtboardDocument('<p>Hi</p>'),
		}),
		{ stale: null, targetMissing: null, hint: HINT_UNCHECKED },
	);
});

test('an uncheckable selector is unchecked', () => {
	assert.deepEqual(
		commentFlags({
			target: {
				isPage: false,
				selector: 'div:has(p)',
				targetFingerprint: fingerprintOf('<div><p>x</p></div>', 'p'),
			},
			document: parseArtboardDocument('<div><p>x</p></div>'),
		}),
		{ stale: null, targetMissing: null, hint: HINT_UNCHECKED },
	);
});

test('targetAgrees is false on a tag mismatch', () => {
	const match = matchCommentTarget({
		document: parseArtboardDocument('<h1>Hi</h1>'),
		selector: 'h1',
	});
	assert.equal(targetAgrees({ match, tagName: 'p', text: 'Hi' }), false);
});

test('targetAgrees is false on a text mismatch', () => {
	const match = matchCommentTarget({
		document: parseArtboardDocument('<h1>Hi</h1>'),
		selector: 'h1',
	});
	assert.equal(targetAgrees({ match, tagName: 'h1', text: 'Bye' }), false);
});

test('targetAgrees is true for empty pick text with a matching tag', () => {
	const match = matchCommentTarget({
		document: parseArtboardDocument('<h1>Hi</h1>'),
		selector: 'h1',
	});
	assert.equal(targetAgrees({ match, tagName: 'h1', text: '' }), true);
});

test('targetAgrees ignores case and whitespace in text', () => {
	const match = matchCommentTarget({
		document: parseArtboardDocument('<h1>hello world</h1>'),
		selector: 'h1',
	});
	assert.equal(targetAgrees({ match, tagName: 'h1', text: 'HELLO  WORLD' }), true);
});

test('a tbody selector matches source written without tbody', () => {
	const match = matchCommentTarget({
		document: parseArtboardDocument('<table><tr><td>x</td></tr></table>'),
		selector: 'table > tbody > tr',
	});
	assert.equal(match.checkable, true);
	assert.equal(match.matches, 1);
	assert.equal(match.tagName, 'tr');
});

const LOST_HTML = '<main><section><h1>Hi</h1><p>a</p><p>b</p></section><p>c</p><p>d</p></main>';

const commentOn = (selector: string, extra: Partial<Comment> = {}): Comment => ({
	id: 'c-1',
	frameId: 'hero',
	artboard: 'Hero',
	version: 1,
	selector,
	tagName: 'p',
	text: '',
	rect: null,
	pin: { x: 0, y: 0 },
	styles: {},
	body: 'Fix',
	isPage: false,
	status: 'open',
	createdAt: '2026-12-08T00:00:00.000Z',
	replies: [],
	...extra,
});

// The section is number 1 in LOST_HTML.
const lostOf = (comments: Comment[], now?: () => number): number | undefined => {
	const document = parseArtboardDocument(LOST_HTML);
	const [element] = numberedElements(document)[1] ?? [];
	assert.ok(element);
	return lostTargetCount({ comments, frameId: 'hero', document, element, now });
};

test('lostTargetCount counts open comments on the element or inside it, nothing else', () => {
	assert.equal(lostOf([commentOn('section')]), 1);
	assert.equal(lostOf([commentOn('h1')]), 1);
	assert.equal(lostOf([commentOn('section > p:nth-of-type(2)'), commentOn('section')]), 2);
	assert.equal(lostOf([commentOn('main')]), 0);
	// A sibling with a positional selector keeps a target (it shifts; the stale flag shows it).
	assert.equal(lostOf([commentOn('main > p:nth-of-type(1)')]), 0);
	assert.equal(lostOf([commentOn('section', { isPage: true })]), 0);
	assert.equal(lostOf([commentOn('section', { status: 'resolved' })]), 0);
	assert.equal(lostOf([commentOn('section', { frameId: 'other' })]), 0);
	// Several matches never count.
	assert.equal(lostOf([commentOn('p')]), 0);
});

test('lostTargetCount gives up past the check budget', () => {
	let clock = 0;
	const now = (): number => {
		clock += CHECK_BUDGET_MS;
		return clock;
	};
	assert.equal(lostOf([commentOn('section'), commentOn('h1')], now), undefined);
});
