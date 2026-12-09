import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { type ArtboardEdit, type EditResult, editArtboardHtml } from './artboardEdit';
import { parseArtboardDocument } from './commentTarget';
import type { EditRefusal, StyleChange, StyleField } from './editValues';
import { MAX_EDIT_TEXT_CHARS } from './layout';

const edited = (html: string, edit: ArtboardEdit): EditResult =>
	editArtboardHtml({ html, document: parseArtboardDocument(html), edit });

const text = (html: string, sourceNumber: number, value: string, liveText: string): EditResult =>
	edited(html, { sourceNumber, field: 'text', value, liveText });

const style = (html: string, sourceNumber: number, field: StyleField, value: string): EditResult =>
	edited(html, { sourceNumber, styles: [{ field, value }] });

const styles = (html: string, changes: StyleChange[]): EditResult =>
	edited(html, { sourceNumber: 0, styles: changes });

const ok = (html: string): EditResult => ({ ok: true, html });

const refused = (refusal: EditRefusal): EditResult => ({ ok: false, refusal });

test('a text edit replaces only the trimmed middle of the one text node', () => {
	assert.deepEqual(text('<div><p>Old</p></div>', 1, 'New', 'Old'), ok('<div><p>New</p></div>'));
	assert.deepEqual(text('<p>\n  Old\n</p>', 0, 'New', '\n  Old\n'), ok('<p>\n  New\n</p>'));
	// Other references in the node come back as characters.
	assert.deepEqual(text('<p>&copy; Old</p>', 0, '© New', '© Old'), ok('<p>© New</p>'));
});

test('a text edit encodes & < > and no-break space, and turns newlines into spaces', () => {
	assert.deepEqual(
		text('<p>a</p>', 0, ` a & <b> c${String.fromCodePoint(0xa0)}d\r\ne\nf `, 'a'),
		ok('<p>a &amp; &lt;b&gt; c&nbsp;d e f</p>'),
	);
});

test('an empty element gets its text before the end tag, or after a start tag with none', () => {
	assert.deepEqual(text('<p></p>', 0, 'Hi', ''), ok('<p>Hi</p>'));
	assert.deepEqual(text('<pre>\n</pre>', 0, 'Hi', ''), ok('<pre>\nHi</pre>'));
	assert.deepEqual(text('<ul><li><li>b</ul>', 1, 'Hi', ''), ok('<ul><li>Hi<li>b</ul>'));
	assert.deepEqual(text('<p></p>', 0, '  ', ''), ok('<p></p>'));
	// Clearing an element's text is a plain edit, not a refusal.
	assert.deepEqual(text('<p>Hi</p>', 0, '', 'Hi'), ok('<p></p>'));
});

test('CRLF files and a pre leading newline are edited byte-exactly', () => {
	assert.deepEqual(
		text('<div>\r\n<p>\r\n Old\r\n</p>\r\n</div>', 1, 'New', '\n Old\n'),
		ok('<div>\r\n<p>\r\n New\r\n</p>\r\n</div>'),
	);
	assert.deepEqual(text('<pre>\nx</pre>', 0, 'y', 'x'), ok('<pre>\ny</pre>'));
	// The newline HTML drops after <pre> sits inside the text location when whitespace follows.
	assert.deepEqual(text('<pre>\n  Old\n</pre>', 0, 'New', '  Old\n'), ok('<pre>\n  New\n</pre>'));
	assert.deepEqual(text('<pre>\r\n  Old</pre>', 0, 'New', '  Old'), ok('<pre>\r\n  New</pre>'));
	assert.deepEqual(
		text('<listing>\n\nOld</listing>', 0, 'New', '\nOld'),
		ok('<listing>\n\nNew</listing>'),
	);
});

test('an unknown or shared number is refused before any field rule', () => {
	for (const sourceNumber of [-1, 1.5, 1, Number.NaN]) {
		assert.deepEqual(text('<p>a</p>', sourceNumber, 'b', 'a'), refused('unknown-number'));
	}
	assert.deepEqual(text('<p><b>x</p><p>y</p>', 1, 'z', 'x'), refused('shared-number'));
	assert.deepEqual(style('<p><b>x</p><p>y</p>', 1, 'color', '#000000'), refused('shared-number'));
});

test('a malformed edit shape is refused without throwing', () => {
	const html = '<p>a</p>';
	const document = parseArtboardDocument(html);
	for (const edit of [
		{ sourceNumber: 0, field: 'text', value: 'b' },
		{ sourceNumber: 0, field: 'color', value: '#000000' },
		{ sourceNumber: 0, styles: [{ field: 'border', value: '1px' }] },
		{ sourceNumber: 0, styles: [{ field: 'color', value: 1 }] },
		{ sourceNumber: 0, styles: [null] },
		// A hole at 0: `every` skips holes.
		{ sourceNumber: 0, styles: Object.assign([], { 1: { field: 'color', value: '#000000' } }) },
		{ sourceNumber: 0, styles: [['color', '#000000']] },
		{ sourceNumber: 0, styles: { field: 'color', value: '#000000' } },
	]) {
		assert.deepEqual(
			editArtboardHtml({ html, document, edit: edit as unknown as ArtboardEdit }),
			refused('invalid-value'),
		);
	}
});

test('text is refused on an element that holds more than one text node', () => {
	assert.deepEqual(text('<p>a<b>b</b></p>', 0, 'c', 'ab'), refused('not-plain-text'));
	assert.deepEqual(text('<p>a<!-- c --></p>', 0, 'c', 'a'), refused('not-plain-text'));
	assert.deepEqual(text('<noscript>a</noscript>', 0, 'c', 'a'), refused('not-plain-text'));
});

test('text is refused when the live text, the value or their size is not safe', () => {
	assert.deepEqual(text('<p>Old</p>', 0, 'New', 'Other'), refused('text-changed'));
	assert.deepEqual(
		text('<p>Old</p>', 0, 'New', 'x'.repeat(MAX_EDIT_TEXT_CHARS + 1)),
		refused('invalid-value'),
	);
	assert.deepEqual(text('<p>Old</p>', 0, 'a\u0000b', 'Old'), refused('invalid-value'));
	assert.deepEqual(text('<p>Old</p>', 0, 'a\u007fb', 'Old'), refused('invalid-value'));
	assert.deepEqual(text('<p>Old</p>', 0, 'New', 'a\ud800'), refused('invalid-value'));
	assert.deepEqual(text('<p>Old</p>', 0, 'a\ud800b', 'Old'), refused('invalid-value'));
	assert.deepEqual(
		text('<p>Old</p>', 0, 'x'.repeat(MAX_EDIT_TEXT_CHARS + 1), 'Old'),
		refused('invalid-value'),
	);
	assert.deepEqual(text('<p>Old</p>', 0, 'a\tb', 'Old'), ok('<p>a\tb</p>'));
});

test('the re-parse check refuses text that would change the structure or land outside', () => {
	// head: the implied body takes over and the explicit <body> loses its number.
	assert.deepEqual(
		text('<html><head></head><body class=a><p>x</p>', 1, 'Hi', ''),
		refused('not-plain-text'),
	);
	assert.deepEqual(text('<table></table>', 0, 'Hi', ''), refused('not-plain-text'));
	assert.deepEqual(text('<p>a<br>b</p>', 1, 'Hi', ''), refused('not-plain-text'));
	assert.deepEqual(text('<param>', 0, 'Hi', ''), refused('not-plain-text'));
	assert.deepEqual(text('<svg><circle/></svg>', 1, 'Hi', ''), refused('not-plain-text'));
	// Text after </body> belongs to body but sits outside its tags: refused, never spliced there.
	assert.deepEqual(text('<body></body>Old', 0, 'New', 'Old'), refused('not-plain-text'));
});

test('a tag parse5 renames is edited, not mistaken for another document', () => {
	assert.deepEqual(
		style('<p>a</p><image>', 1, 'color', '#000000'),
		ok('<p>a</p><image style="color: #000000">'),
	);
	assert.deepEqual(
		style('<IMAGE src=x>', 0, 'margin', '1'),
		ok('<IMAGE style="margin: 1px" src=x>'),
	);
});

test('a document parsed from other HTML throws', () => {
	assert.throws(() =>
		editArtboardHtml({
			html: '<div>x</div>',
			document: parseArtboardDocument('<p>x</p>'),
			edit: { sourceNumber: 0, field: 'text', value: 'y', liveText: 'x' },
		}),
	);
});

test('a style edit adds, sets or removes one declaration in any attribute form', () => {
	assert.deepEqual(style('<p>a</p>', 0, 'font-size', '12'), ok('<p style="font-size: 12px">a</p>'));
	assert.deepEqual(
		style('<p style="">a</p>', 0, 'color', '#ff0000'),
		ok('<p style="color: #ff0000">a</p>'),
	);
	assert.deepEqual(
		style('<p style="color: red">a</p>', 0, 'padding', '8 16'),
		ok('<p style="color: red; padding: 8px 16px">a</p>'),
	);
	assert.deepEqual(
		style('<p style = "color: red">a</p>', 0, 'margin', '0'),
		ok('<p style = "color: red; margin: 0px">a</p>'),
	);
	assert.deepEqual(
		style("<p style='color: red'>a</p>", 0, 'color', '#ABCDEF'),
		ok("<p style='color: #ABCDEF'>a</p>"),
	);
	assert.deepEqual(
		style('<p STYLE="color: red">a</p>', 0, 'color', '#00ff00'),
		ok('<p STYLE="color: #00ff00">a</p>'),
	);
	assert.deepEqual(
		style('<p style=color:red>a</p>', 0, 'margin', '0'),
		ok('<p style="color:red; margin: 0px">a</p>'),
	);
	assert.deepEqual(style('<p style=>a</p>', 0, 'margin', '4'), ok('<p style="margin: 4px">a</p>'));
	assert.deepEqual(style('<p style>a</p>', 0, 'margin', '4'), ok('<p style="margin: 4px">a</p>'));
});

test('a multi-field edit applies every change in one splice', () => {
	const changes: StyleChange[] = [
		{ field: 'font-weight', value: '700' },
		{ field: 'gap', value: '8' },
	];
	assert.deepEqual(
		styles('<p class="x" style="color: #000000">a</p>', changes),
		ok('<p class="x" style="color: #000000; font-weight: 700; gap: 8px">a</p>'),
	);
	assert.deepEqual(
		styles('<p class="x">a</p>', changes),
		ok('<p style="font-weight: 700; gap: 8px" class="x">a</p>'),
	);
	assert.deepEqual(
		styles('<p>a</p>', [
			{ field: 'gap', value: '' },
			{ field: 'opacity', value: ' ' },
		]),
		ok('<p>a</p>'),
	);
	assert.deepEqual(
		styles('<p style="color: #000000">a</p>', [
			{ field: 'gap', value: '8' },
			{ field: 'opacity', value: '2' },
		]),
		refused('invalid-value'),
	);
});

test('a clear removes the declaration, with its longhands for padding and margin', () => {
	assert.deepEqual(
		style('<p style="color: red; margin: 0">a</p>', 0, 'color', ''),
		ok('<p style="margin: 0">a</p>'),
	);
	assert.deepEqual(
		style('<p style="padding: 1px; padding-left: 2px; color: red">a</p>', 0, 'padding', '  '),
		ok('<p style="color: red">a</p>'),
	);
	assert.deepEqual(style('<p>a</p>', 0, 'color', ''), ok('<p>a</p>'));
	assert.deepEqual(
		style('<p style=color:red>a</p>', 0, 'margin', ''),
		ok('<p style=color:red>a</p>'),
	);
});

test('bare numbers outside parentheses get px; anything else is kept as typed', () => {
	assert.deepEqual(
		style('<p>a</p>', 0, 'margin', 'calc(8px + 2px)'),
		ok('<p style="margin: calc(8px + 2px)">a</p>'),
	);
	assert.deepEqual(
		style('<p>a</p>', 0, 'margin', 'calc(8 + 2px)  1.5rem'),
		ok('<p style="margin: calc(8 + 2px) 1.5rem">a</p>'),
	);
	assert.deepEqual(style('<p>a</p>', 0, 'font-size', 'abc'), ok('<p style="font-size: abc">a</p>'));
});

test('unsafe style values are refused', () => {
	for (const value of ['red', '#12345', '#ff00001', 'rgb(0,0,0)']) {
		assert.deepEqual(style('<p>a</p>', 0, 'color', value), refused('invalid-value'), value);
	}
	const overCapAfterPx = '1 '.repeat(60).trim();
	for (const value of [
		'1px;x',
		'1px"',
		"1px'",
		'(1px',
		'1px)',
		')1px(',
		'1px/*x*/',
		'1px*/',
		'1px:2',
		overCapAfterPx,
	]) {
		assert.deepEqual(style('<p>a</p>', 0, 'font-size', value), refused('invalid-value'), value);
	}
});

test('a style attribute the core cannot edit safely is refused', () => {
	assert.deepEqual(
		style('<p style=a"b>x</p>', 0, 'color', '#000000'),
		refused('unsupported-style'),
	);
	// Valid declarations, but rewriting them inside new double quotes would break the markup.
	assert.deepEqual(
		style('<p style=font-family:"x">a</p>', 0, 'color', '#000000'),
		refused('unsupported-style'),
	);
	assert.deepEqual(
		style('<p style="content: \'abc">x</p>', 0, 'font-size', '12'),
		refused('unsupported-style'),
	);
	// The second <body>'s style merges into the first, which has no style location.
	assert.deepEqual(
		style('<body><p>x</p><body style="color:red">', 0, 'color', '#000000'),
		refused('unsupported-style'),
	);
});

const remove = (html: string, sourceNumber: number, tagName: string): EditResult =>
	edited(html, { sourceNumber, field: 'delete', tagName });

const cut = (html: string, start: number, end: number): EditResult =>
	ok(`${html.slice(0, start)}${html.slice(end)}`);

test('a delete cuts the element range, widened to its own line when it stood alone', () => {
	const section =
		'<main>\n  <section class="hero">\n    <h1>Hi</h1>\n  </section>\n  <p>x</p>\n</main>';
	const sectionStart = section.indexOf('  <section');
	const sectionEnd = section.indexOf('  <p>');
	assert.deepEqual(remove(section, 1, 'section'), cut(section, sectionStart, sectionEnd));
	const h1Start = section.indexOf('    <h1>');
	assert.deepEqual(
		remove(section, 2, 'H1'),
		cut(section, h1Start, section.indexOf('</h1>') + '</h1>\n'.length),
	);
	const crlf = '<div>\r\n\t<button>Buy</button> \r\n</div>';
	assert.deepEqual(remove(crlf, 1, 'button'), cut(crlf, 7, crlf.indexOf('</div>')));
	// Shares its line with text: exact range.
	const inline = '<p>Hi <button>Buy</button> now</p>';
	assert.deepEqual(remove(inline, 1, 'button'), cut(inline, 6, 26));
	// Inside pre the whitespace renders: exact range.
	const pre = '<pre>\n  <b>x</b>\n</pre>';
	assert.deepEqual(remove(pre, 1, 'b'), cut(pre, 8, 16));
});

test('a delete of void, stray-end and self-closing foreign elements', () => {
	assert.deepEqual(remove('<div><img src="a.png"></div>', 1, 'img'), ok('<div></div>'));
	// The parser ignores a stray </img>; it stays.
	assert.deepEqual(remove('<div><img></img></div>', 1, 'img'), ok('<div></img></div>'));
	assert.deepEqual(
		remove('<svg><path d="M0"/><circle r="1"></circle></svg>', 1, 'path'),
		ok('<svg><circle r="1"></circle></svg>'),
	);
});

test('a delete at the end of the file takes the preceding newline; a lone line empties it', () => {
	assert.deepEqual(remove('<p>a</p>\n<p>b</p>', 1, 'p'), ok('<p>a</p>'));
	assert.deepEqual(remove('<p>a</p>\r\n  <p>b</p>  ', 1, 'p'), ok('<p>a</p>'));
	assert.deepEqual(remove('<p>a</p>', 0, 'p'), ok(''));
});

test('a delete refuses html, head, body, implied end tags, tag mismatches and bad numbers', () => {
	const page = '<html><head><title>t</title></head><body><p>a</p></body></html>';
	assert.deepEqual(remove(page, 0, 'html'), refused('not-removable'));
	assert.deepEqual(remove(page, 1, 'head'), refused('not-removable'));
	assert.deepEqual(remove(page, 2, 'body'), refused('not-removable'));
	assert.deepEqual(remove('<ul><li>a<li>b</ul>', 1, 'li'), refused('not-removable'));
	assert.deepEqual(remove('<div><p>a</p></div>', 1, 'span'), refused('not-removable'));
	assert.deepEqual(remove('<p><b>x</p><p>y</p>', 1, 'b'), refused('not-removable'));
	assert.deepEqual(remove('<p>a</p>', 4, 'p'), refused('not-removable'));
	assert.deepEqual(remove('<p>a</p>', -1, 'p'), refused('not-removable'));
	// Text and styles keep their own number refusals.
	assert.deepEqual(text('<p>a</p>', 4, 'b', 'a'), refused('unknown-number'));
	assert.deepEqual(
		edited('<p>a</p>', { sourceNumber: 0, field: 'delete' } as unknown as ArtboardEdit),
		refused('invalid-value'),
	);
});

test('a delete that would re-nest what follows is refused', () => {
	// The div closes the p, so the span sits in body; without the div it would move into the p.
	assert.deepEqual(
		remove('<p>a<div>b</div><span>c</span></p>', 1, 'div'),
		refused('not-removable'),
	);
	// Text after the div would move into the p.
	assert.deepEqual(
		remove('<section><p>Intro<div class=card>b</div>\n  Big tail text</section>', 2, 'div'),
		refused('not-removable'),
	);
	// An untagged element (never numbered) would move into the p.
	assert.deepEqual(
		remove('<div><p>a<div>b</div><textarea>c</textarea></div>', 2, 'div'),
		refused('not-removable'),
	);
	// The text around the cut would join into a new reference or a new end tag.
	assert.deepEqual(remove('<p>a &am<b>x</b>p; c</p>', 1, 'b'), refused('not-removable'));
	assert.deepEqual(
		remove('<div><p>a <<b>x</b>/p> tail</p></div>', 2, 'b'),
		refused('not-removable'),
	);
	// A <pre> would drop the newline that now follows its start tag.
	assert.deepEqual(remove('<pre><b>x</b>\nfoo</pre>', 1, 'b'), refused('not-removable'));
	// Joined text that reads the same is kept: a plain join, and \r\n on the cut line.
	assert.deepEqual(remove('<p>a &amp;<b>x</b> c</p>', 1, 'b'), ok('<p>a &amp; c</p>'));
	assert.deepEqual(
		remove('<div>\r\n  <span>x</span>\r\n  tail\r\n</div>', 1, 'span'),
		ok('<div>\r\n  tail\r\n</div>'),
	);
});

const move = (
	html: string,
	sourceNumber: number,
	tagName: string,
	direction: 'earlier' | 'later',
): EditResult => edited(html, { sourceNumber, field: 'move', tagName, direction });

const moved = (html: string, movedTo: number): EditResult => ({ ok: true, html, movedTo });

test('a move swaps the element with its adjacent sibling; the gap between them stays', () => {
	const hero = '<div class="hero">\n  <h1>Hi</h1>\n  <p>Text</p>\n  <button>Go</button>\n</div>';
	assert.deepEqual(
		move(hero, 2, 'p', 'earlier'),
		moved('<div class="hero">\n  <p>Text</p>\n  <h1>Hi</h1>\n  <button>Go</button>\n</div>', 1),
	);
	assert.deepEqual(
		move(hero, 2, 'P', 'later'),
		moved('<div class="hero">\n  <h1>Hi</h1>\n  <button>Go</button>\n  <p>Text</p>\n</div>', 3),
	);
	assert.deepEqual(
		move(hero, 3, 'button', 'earlier'),
		moved('<div class="hero">\n  <h1>Hi</h1>\n  <button>Go</button>\n  <p>Text</p>\n</div>', 2),
	);
	assert.deepEqual(
		move('<ul><li>a</li><!-- x --><li>b</li></ul>', 2, 'li', 'earlier'),
		moved('<ul><li>b</li><!-- x --><li>a</li></ul>', 1),
	);
	assert.deepEqual(
		move('<div>\r\n\t<p>a</p>\r\n\t<p>b</p>\r\n</div>', 2, 'p', 'earlier'),
		moved('<div>\r\n\t<p>b</p>\r\n\t<p>a</p>\r\n</div>', 1),
	);
});

test('a move carries the subtree; movedTo skips the numbers the neighbour holds', () => {
	// section 1, h2 2, p 3, nav 4, a 5, a 6: section moves past nav and its two links.
	assert.deepEqual(
		move(
			'<div><section><h2>A</h2><p>a</p></section>\n<nav><a>1</a><a>2</a></nav></div>',
			1,
			'section',
			'later',
		),
		moved('<div><nav><a>1</a><a>2</a></nav>\n<section><h2>A</h2><p>a</p></section></div>', 4),
	);
});

test('a move of void and self-closing foreign elements; identical siblings change no byte', () => {
	assert.deepEqual(
		move('<div><img src="a.png"><p>x</p></div>', 1, 'img', 'later'),
		moved('<div><p>x</p><img src="a.png"></div>', 2),
	);
	assert.deepEqual(
		move('<svg><rect width="1"/><circle r="1"></circle></svg>', 2, 'circle', 'earlier'),
		moved('<svg><circle r="1"></circle><rect width="1"/></svg>', 1),
	);
	const twins = '<ul><li>a</li><li>a</li></ul>';
	assert.deepEqual(move(twins, 1, 'li', 'later'), moved(twins, 2));
});

test('a move refuses no sibling, text, untagged or implied neighbours and bad targets', () => {
	const hero = '<div class="hero">\n  <h1>Hi</h1>\n  <p>Text</p>\n  <button>Go</button>\n</div>';
	assert.deepEqual(move(hero, 1, 'h1', 'earlier'), refused('no-sibling'));
	assert.deepEqual(move(hero, 3, 'button', 'later'), refused('no-sibling'));
	assert.deepEqual(
		move('<p><span>a</span> and <span>b</span></p>', 1, 'span', 'later'),
		refused('not-movable'),
	);
	assert.deepEqual(
		move('<div><p>a</p><script>x()</script></div>', 1, 'p', 'later'),
		refused('not-movable'),
	);
	assert.deepEqual(
		move('<svg><rect/><text>t</text></svg>', 1, 'rect', 'later'),
		refused('not-movable'),
	);
	assert.deepEqual(move('<ul><li>a<li>b</ul>', 1, 'li', 'later'), refused('not-movable'));
	assert.deepEqual(move('<ul><li>a</li><li>b</ul>', 1, 'li', 'later'), refused('not-movable'));
	// parse5 foster-parents the p before the table, inside the table's range.
	const foster = '<div><table><tr><td>x</td></tr><p>y</p></table></div>';
	assert.deepEqual(move(foster, 4, 'p', 'later'), refused('not-movable'));
	const page = '<html><head><title>t</title></head><body><p>a</p></body></html>';
	assert.deepEqual(move(page, 2, 'body', 'later'), refused('not-movable'));
	assert.deepEqual(move('<div><p>a</p><p>b</p></div>', 1, 'span', 'later'), refused('not-movable'));
	assert.deepEqual(move('<p>a</p>', 9, 'p', 'later'), refused('not-movable'));
	assert.deepEqual(move('<p><b>x</p><p>y</p>', 1, 'b', 'later'), refused('not-movable'));
	for (const edit of [
		{ sourceNumber: 1, field: 'move', tagName: 'p', direction: 'up' },
		{ sourceNumber: 1, field: 'move', direction: 'later' },
	]) {
		assert.deepEqual(
			edited('<div><p>a</p><p>b</p></div>', edit as unknown as ArtboardEdit),
			refused('invalid-value'),
		);
	}
});

test('moving the span earlier re-wraps the em in a rebuilt b', () => {
	// The swap gives <div><span><b>bold</span>\n<em>e</em></div>: the open b is rebuilt around em.
	assert.deepEqual(
		move('<div><em>e</em>\n<span><b>bold</span></div>', 2, 'span', 'earlier'),
		refused('not-movable'),
	);
});

const moveTo = (
	html: string,
	sourceNumber: number,
	tagName: string,
	targetNumber: number,
	position: 'before' | 'after',
): EditResult => edited(html, { sourceNumber, field: 'move', tagName, targetNumber, position });

test('a target move rotates the run: the elements shift, the gaps keep their slots', () => {
	// div 0, h1 1, p 2, button 3.
	const hero = '<div class="hero">\n  <h1>Hi</h1>\n  <p>Text</p>\n  <button>Go</button>\n</div>';
	assert.deepEqual(
		moveTo(hero, 3, 'button', 1, 'before'),
		moved('<div class="hero">\n  <button>Go</button>\n  <h1>Hi</h1>\n  <p>Text</p>\n</div>', 1),
	);
	assert.deepEqual(
		moveTo(hero, 1, 'h1', 3, 'after'),
		moved('<div class="hero">\n  <p>Text</p>\n  <button>Go</button>\n  <h1>Hi</h1>\n</div>', 3),
	);
	assert.deepEqual(
		moveTo(hero, 2, 'p', 3, 'after'),
		moved('<div class="hero">\n  <h1>Hi</h1>\n  <button>Go</button>\n  <p>Text</p>\n</div>', 3),
	);
	// Unchanged order: before its own next, after its own previous.
	assert.deepEqual(moveTo(hero, 1, 'h1', 2, 'before'), moved(hero, 1));
	assert.deepEqual(moveTo(hero, 2, 'p', 1, 'after'), moved(hero, 2));
	assert.deepEqual(
		moveTo('<ul><li>a</li><!-- x --><li>b</li>\n<li>c</li></ul>', 3, 'li', 1, 'before'),
		moved('<ul><li>c</li><!-- x --><li>a</li>\n<li>b</li></ul>', 1),
	);
	// div 0, p 1, section 2, h2 3, p 4, nav 5, a 6: the p lands after the nav's link.
	assert.deepEqual(
		moveTo(
			'<div><p>x</p><section><h2>A</h2><p>a</p></section><nav><a>1</a></nav></div>',
			1,
			'p',
			5,
			'after',
		),
		moved('<div><section><h2>A</h2><p>a</p></section><nav><a>1</a></nav><p>x</p></div>', 6),
	);
});

test('a target move refuses other parents, blocked runs, bad targets and malformed forms', () => {
	const hero = '<div class="hero">\n  <h1>Hi</h1>\n  <p>Text</p>\n  <button>Go</button>\n</div>';
	assert.deepEqual(
		moveTo('<div><p>a</p><section><p>b</p></section></div>', 1, 'p', 3, 'before'),
		refused('not-movable'),
	);
	assert.deepEqual(
		moveTo('<p><span>a</span> and <b>x</b><i>c</i></p>', 1, 'span', 3, 'after'),
		refused('not-movable'),
	);
	assert.deepEqual(
		moveTo('<div><p>a</p><script>x()</script><p>b</p></div>', 1, 'p', 2, 'after'),
		refused('not-movable'),
	);
	assert.deepEqual(moveTo(hero, 1, 'h1', 9, 'after'), refused('not-movable'));
	// div 0, p 1, em 2, b 3: b 3 is shared by the b the parser rebuilds in the div. The first sits in
	// em's parent, so the parent rule passes it; the shared number (and its missing end tag) refuse.
	assert.deepEqual(
		moveTo('<div><p><em>e</em><b>x</p>y</div>', 2, 'em', 3, 'after'),
		refused('not-movable'),
	);
	assert.deepEqual(moveTo(hero, 1, 'h1', 1, 'after'), refused('invalid-value'));
	const base = { sourceNumber: 1, field: 'move', tagName: 'h1' };
	for (const edit of [
		{ ...base, direction: 'later', targetNumber: 3, position: 'after' },
		{ ...base, targetNumber: 3, position: 'middle' },
		{ ...base, targetNumber: -1, position: 'after' },
	]) {
		assert.deepEqual(edited(hero, edit as unknown as ArtboardEdit), refused('invalid-value'));
	}
});

test('a target move whose rotation re-wraps the run in a rebuilt b is refused', () => {
	// div 0, em 1, i 2, span 3: <span><b>bold</span> first leaves the b open over em and i.
	assert.deepEqual(
		moveTo('<div><em>e</em>\n<i>i</i>\n<span><b>bold</span></div>', 3, 'span', 1, 'before'),
		refused('not-movable'),
	);
});
