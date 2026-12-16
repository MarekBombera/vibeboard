// @vitest-environment happy-dom
import assert from 'node:assert/strict';
import { afterEach, test } from 'vite-plus/test';

import { acceptsText, hasSelection, isCopyKey, isPasteKey } from './frameClipboard';

const key = (overrides: Partial<Parameters<typeof isCopyKey>[0]> = {}) => ({
	key: 'c',
	code: 'KeyC',
	shiftKey: false,
	altKey: false,
	ctrlKey: false,
	metaKey: true,
	repeat: false,
	isComposing: false,
	isTrusted: true,
	...overrides,
});

afterEach(() => {
	document.getSelection()?.removeAllRanges();
	document.body.replaceChildren();
});

test('a trusted Cmd+V or Ctrl+V is the paste key, never on repeat or untrusted', () => {
	const paste = (overrides: Partial<Parameters<typeof isPasteKey>[0]> = {}) =>
		isPasteKey(key({ key: 'v', code: 'KeyV', ...overrides }));
	assert.equal(paste(), true);
	assert.equal(paste({ metaKey: false, ctrlKey: true }), true);
	assert.equal(paste({ key: 'V' }), true);
	assert.equal(paste({ repeat: true }), false);
	assert.equal(paste({ isTrusted: false }), false);
	assert.equal(paste({ isComposing: true }), false);
	assert.equal(paste({ shiftKey: true }), false);
	assert.equal(paste({ metaKey: false }), false);
	assert.equal(isPasteKey(key()), false);
});

test('a trusted Cmd+C or Ctrl+C is the copy key, also with Caps Lock', () => {
	assert.equal(isCopyKey(key()), true);
	assert.equal(isCopyKey(key({ metaKey: false, ctrlKey: true })), true);
	assert.equal(isCopyKey(key({ key: 'C' })), true);
	assert.equal(isCopyKey(key({ repeat: true })), true);
});

test('an untrusted, composing, shifted, alt, unmodified or other key is not', () => {
	assert.equal(isCopyKey(key({ isTrusted: false })), false);
	assert.equal(isCopyKey(key({ isComposing: true })), false);
	assert.equal(isCopyKey(key({ shiftKey: true })), false);
	assert.equal(isCopyKey(key({ altKey: true })), false);
	assert.equal(isCopyKey(key({ metaKey: false })), false);
	assert.equal(isCopyKey(key({ key: 'v' })), false);
});

test('no selection and a collapsed field caret are not a selection', () => {
	assert.equal(hasSelection(document), false);
	const input = document.createElement('input');
	input.type = 'text';
	input.value = 'hello';
	document.body.append(input);
	input.focus();
	input.setSelectionRange(2, 2);
	assert.equal(hasSelection(document), false);
});

test('selected body text and a selected field range are a selection', () => {
	const paragraph = document.createElement('p');
	paragraph.textContent = 'Copy me';
	document.body.append(paragraph);
	const range = document.createRange();
	range.selectNodeContents(paragraph);
	document.getSelection()?.addRange(range);
	assert.equal(hasSelection(document), true);
	document.getSelection()?.removeAllRanges();

	const area = document.createElement('textarea');
	area.value = 'some text';
	document.body.append(area);
	area.focus();
	area.setSelectionRange(0, 3);
	assert.equal(hasSelection(document), true);
});

test('an email field holding text has no selection range', () => {
	const email = document.createElement('input');
	email.type = 'email';
	email.value = 'a@b.c';
	document.body.append(email);
	email.focus();
	assert.equal(hasSelection(document), false);
});

test('only a field that takes typed text accepts a paste', () => {
	document.body.innerHTML = `<input id="text"><input id="box" type="checkbox"><input id="ro" readonly>
		<textarea id="area"></textarea><textarea id="off" disabled></textarea><select id="pick"></select>
		<p id="plain">x</p>`;
	const accepts = (id: string): boolean => {
		const element = document.querySelector(`#${id}`);
		assert.ok(element !== null);
		let result = false;
		element.addEventListener('keydown', (event) => {
			result = acceptsText(event);
		});
		element.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, composed: true }));
		return result;
	};
	assert.equal(accepts('text'), true);
	assert.equal(accepts('area'), true);
	assert.equal(accepts('box'), false);
	assert.equal(accepts('ro'), false);
	assert.equal(accepts('off'), false);
	assert.equal(accepts('pick'), false);
	assert.equal(accepts('plain'), false);
});
