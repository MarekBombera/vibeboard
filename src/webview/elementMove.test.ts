import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { EditRefusedError } from '../disk/errors';
import { DRAG_REFUSED_COPY, moveAnnouncement, moveRefusal } from './elementMove';

const edit = { sourceNumber: 3, sharedNumber: false } as const;

test('moveRefusal: a page pick, no number, a null number or a shared one is refused', () => {
	const notMovable = new EditRefusedError('not-movable').message;
	assert.equal(notMovable, 'This element cannot be moved here. Ask the Agent to move it.');
	assert.equal(moveRefusal({ isPage: false, edit }), undefined);
	assert.equal(
		moveRefusal({ isPage: true, edit: undefined }),
		'The whole frame cannot be moved here. Drag its title to move it.',
	);
	assert.equal(moveRefusal({ isPage: false, edit: undefined }), notMovable);
	assert.equal(moveRefusal({ isPage: false, edit: { ...edit, sourceNumber: null } }), notMovable);
	assert.equal(moveRefusal({ isPage: false, edit: { ...edit, sharedNumber: true } }), notMovable);
});

test('moveAnnouncement names the element and the direction', () => {
	assert.equal(
		moveAnnouncement({ label: 'section.hero', direction: 'earlier' }),
		'Moved section.hero earlier.',
	);
	assert.equal(moveAnnouncement({ label: 'h1', direction: 'later' }), 'Moved h1 later.');
});

test('moveAnnouncement without a direction (a drop) and the drag refusal copy', () => {
	assert.equal(moveAnnouncement({ label: 'p#intro' }), 'Moved p#intro.');
	assert.equal(
		DRAG_REFUSED_COPY,
		"This element's place is set by its CSS, so it cannot be dragged. Use Move earlier or Move later.",
	);
});
