// @vitest-environment happy-dom
import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { MAX_EDIT_TEXT_CHARS } from '../../disk/layout';

import { describeEditTarget, inlineRunsOf } from './editTarget';
import type { FrameMessage } from './frameMessages';
import { canEditInPlace, inPlaceTarget, installInlineEdit } from './inlineEdit';

const FAQ =
	'<p data-cd-src="0">Cursor and VS Code. Install it from a <code data-cd-src="1">.vsix</code> file with <strong data-cd-src="2">Extensions</strong>. The <a data-cd-src="3" href="#">install guide</a> has the steps.</p>';

const mount = (markup: string): Element => {
	document.body.innerHTML = markup;
	const element = document.body.firstElementChild;
	assert.ok(element !== null);
	return element;
};

const byNumber = (sourceNumber: number): Element => {
	const element = document.querySelector(`[data-cd-src="${sourceNumber}"]`);
	assert.ok(element !== null);
	return element;
};

test('a sentence of text and numbered inline elements is inline; anything else is mixed', () => {
	assert.equal(describeEditTarget(mount(FAQ)).textState, 'inline');
	assert.deepEqual(inlineRunsOf(byNumber(0)), [
		'Cursor and VS Code. Install it from a ',
		{ src: 1, runs: ['.vsix'] },
		' file with ',
		{ src: 2, runs: ['Extensions'] },
		'. The ',
		{ src: 3, runs: ['install guide'] },
		' has the steps.',
	]);
	assert.equal(
		describeEditTarget(mount('<li data-cd-src="0"><a data-cd-src="1">Docs</a></li>')).textState,
		'inline',
	);
	for (const markup of [
		'<p data-cd-src="0">a <!-- c --> b</p>',
		'<section data-cd-src="0">a <div data-cd-src="1">b</div></section>',
		'<p data-cd-src="0">a <b>made by a script</b></p>',
		'<p data-cd-src="0">a <b data-cd-src="1">x</b> <b data-cd-src="1">copy</b></p>',
		// Never typed in place, so no Edit text.
		'<button data-cd-src="0">Save <b data-cd-src="1">now</b></button>',
		// The design's own editable field, and nothing a save would refuse: no Edit text either.
		'<div data-cd-src="0" contenteditable="true">Save <b data-cd-src="1">now</b></div>',
		'<p data-cd-src="0">a\u000b<b data-cd-src="1">x</b></p>',
	]) {
		assert.equal(describeEditTarget(mount(markup)).textState, 'mixed', markup);
	}
	// Only inline elements with no visible text: a container, as before.
	assert.equal(
		describeEditTarget(mount('<p data-cd-src="0"> <span data-cd-src="1"></span> </p>')).textState,
		'elements',
	);
});

test('a double-click on a link edits its sentence; controls and design fields never start', () => {
	mount(FAQ);
	assert.equal(inPlaceTarget(byNumber(3)), byNumber(0));
	assert.equal(inPlaceTarget(byNumber(0)), byNumber(0));
	assert.ok(canEditInPlace(byNumber(0)));
	assert.ok(canEditInPlace(byNumber(3)));
	mount('<button data-cd-src="0">Save <b data-cd-src="1">now</b></button>');
	assert.ok(!canEditInPlace(byNumber(0)));
	assert.equal(inPlaceTarget(byNumber(1)), byNumber(1));
	assert.ok(!canEditInPlace(byNumber(1)));
	mount('<div data-cd-src="0" contenteditable="true">Notes</div>');
	assert.ok(!canEditInPlace(byNumber(0)));
	mount('<p data-cd-src="0">   </p>');
	assert.ok(!canEditInPlace(byNumber(0)));
});

test('the commit flattens elements the browser made, a br to a space, and sends the runs', () => {
	const sent: FrameMessage[] = [];
	const inline = installInlineEdit({
		sendTrusted: (message) => sent.push(message),
		onInput: () => undefined,
		onEnd: () => undefined,
	});
	const element = mount('<p data-cd-src="0">a <b data-cd-src="1">b</b>e</p>');
	inline.start(element, undefined);
	assert.equal(element.getAttribute('contenteditable'), 'plaintext-only');
	// What Chromium leaves behind while typing: a style span, a bare span, its own <br>, a typed
	// no-break space at a text edge.
	const bold = element.querySelector('b');
	assert.ok(bold !== null);
	const styled = document.createElement('span');
	styled.setAttribute('style', 'font-weight: 700');
	styled.textContent = 'c';
	bold.append(styled);
	const bare = document.createElement('span');
	bare.textContent = 'd';
	bold.after(bare, document.createElement('br'));
	element.lastChild?.replaceWith(document.createTextNode('e\u00a0'));
	inline.commit();
	assert.equal(element.hasAttribute('contenteditable'), false);
	assert.equal(element.querySelectorAll('span, br').length, 0);
	assert.deepEqual(sent, [
		{
			type: 'cd:text-commit',
			sourceNumber: 0,
			runs: ['a ', { src: 1, runs: ['bc'] }, 'd e '],
			liveRuns: ['a ', { src: 1, runs: ['b'] }, 'e'],
		},
	]);
});

test('the page is never typed in place, so it never offers Edit text', () => {
	document.body.innerHTML = 'Hi <b data-cd-src="1">there</b>';
	document.body.setAttribute('data-cd-src', '0');
	assert.equal(describeEditTarget(document.body).textState, 'mixed');
	document.body.removeAttribute('data-cd-src');
});

test('a commit past the text cap is put back, never sent: the frame never shows unsaved words', () => {
	const sent: FrameMessage[] = [];
	const inline = installInlineEdit({
		sendTrusted: (message) => sent.push(message),
		onInput: () => undefined,
		onEnd: () => undefined,
	});
	const element = mount('<p data-cd-src="0">a <b data-cd-src="1">b</b></p>');
	inline.start(element, undefined);
	element.append('x'.repeat(MAX_EDIT_TEXT_CHARS));
	inline.commit();
	assert.deepEqual(sent, []);
	assert.equal(element.innerHTML, 'a <b data-cd-src="1">b</b>');
	assert.equal(element.hasAttribute('contenteditable'), false);
});
