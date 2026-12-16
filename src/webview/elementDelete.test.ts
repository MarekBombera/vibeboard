import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { EditRefusedError } from '../disk/errors';
import {
	deleteRefusal,
	deleteToastText,
	elementLabel,
	isPortOnlyMessage,
	repickPanRect,
} from './elementDelete';

const edit = { sourceNumber: 3, sharedNumber: false } as const;

test('deleteRefusal: a page pick, no number, a null number or a shared one is refused', () => {
	const notRemovable = new EditRefusedError('not-removable').message;
	assert.equal(deleteRefusal({ isPage: false, edit }), undefined);
	assert.match(deleteRefusal({ isPage: true, edit: undefined }) ?? '', /whole frame/u);
	assert.equal(deleteRefusal({ isPage: false, edit: undefined }), notRemovable);
	assert.equal(
		deleteRefusal({ isPage: false, edit: { ...edit, sourceNumber: null } }),
		notRemovable,
	);
	assert.equal(
		deleteRefusal({ isPage: false, edit: { ...edit, sharedNumber: true } }),
		notRemovable,
	);
});

test('elementLabel: the last step first id or class, unescaped, else the tag', () => {
	assert.equal(elementLabel({ tagName: 'button', selector: '#buy' }), 'button#buy');
	assert.equal(
		elementLabel({ tagName: 'section', selector: 'main > section.hero.wide' }),
		'section.hero',
	);
	assert.equal(elementLabel({ tagName: 'div', selector: 'main div.md\\:flex' }), 'div.md:flex');
	assert.equal(elementLabel({ tagName: 'li', selector: 'ul.menu > li:nth-child(2)' }), 'li');
	assert.equal(elementLabel({ tagName: 'h1', selector: 'h1' }), 'h1');
	assert.equal(elementLabel({ tagName: 'a', selector: 'nav > a[href="x.y"]:nth-of-type(1)' }), 'a');
});

test('deleteToastText: the label, plus the lost comments when there are any', () => {
	assert.equal(deleteToastText({ label: 'h1', lostComments: undefined }), 'Deleted h1');
	assert.equal(deleteToastText({ label: 'h1', lostComments: 0 }), 'Deleted h1');
	assert.equal(
		deleteToastText({ label: 'section.hero', lostComments: 1 }),
		'Deleted section.hero · 1 comment lost its target',
	);
	assert.equal(
		deleteToastText({ label: 'h1', lostComments: 2 }),
		'Deleted h1 · 2 comments lost their target',
	);
});

test('repickPanRect: only the restored number, not a re-post, with a non-empty box', () => {
	const pending = { frameId: 'a', sourceNumber: 4 };
	const rect = { x: 0, y: 900, width: 50, height: 20 };
	const pick = { rect, repost: false, edit: { sourceNumber: 4 } };
	assert.deepEqual(repickPanRect(pending, pick), rect);
	// No match in the frame: the user's next pick of another element does not pan.
	assert.equal(repickPanRect(pending, { ...pick, edit: { sourceNumber: 7 } }), undefined);
	assert.equal(repickPanRect(pending, { ...pick, edit: undefined }), undefined);
	assert.equal(repickPanRect(pending, { ...pick, repost: true }), undefined);
	assert.equal(repickPanRect(pending, { ...pick, rect: null }), undefined);
	assert.equal(repickPanRect(pending, { ...pick, rect: { ...rect, height: 0 } }), undefined);
});

test('isPortOnlyMessage: cd:key delete and the moves, and cd:drop; the bridge drops them from the window path', () => {
	for (const key of ['element-delete', 'element-move-earlier', 'element-move-later'] as const) {
		assert.equal(isPortOnlyMessage({ type: 'cd:key', key }), true);
	}
	assert.equal(
		isPortOnlyMessage({ type: 'cd:drop', sourceNumber: 3, targetNumber: 1, position: 'before' }),
		true,
	);
	assert.equal(
		isPortOnlyMessage({ type: 'cd:text-commit', sourceNumber: 1, runs: ['a'], liveRuns: ['b'] }),
		true,
	);
	assert.equal(isPortOnlyMessage({ type: 'cd:key', key: 'undo' }), false);
	assert.equal(isPortOnlyMessage({ type: 'cd:key', key: 'redo' }), false);
	assert.equal(isPortOnlyMessage({ type: 'cd:ready' }), false);
	assert.equal(isPortOnlyMessage({ type: 'cd:pan-capture', active: true }), true);
	// F-415: a window cd:pick is a design's forgery; the runtime sends every pick on the port.
	assert.equal(
		isPortOnlyMessage({
			type: 'cd:pick',
			selector: 'h1',
			tagName: 'h1',
			text: 'Title',
			rect: null,
			point: { x: 0, y: 0 },
			box: { width: 1, height: 1 },
			styles: {},
			isPage: false,
			repost: false,
		}),
		true,
	);
	assert.equal(isPortOnlyMessage({ type: 'cd:paste-request' }), true);
	assert.equal(isPortOnlyMessage({ type: 'cd:drop-indicator', rect: null, refused: false }), false);
});
