import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { stepToChild, stepToParent, stepToSibling } from './pickPath';

const parents: Record<string, string | null> = {
	span: 'card',
	card: 'section',
	section: 'body',
	body: 'html',
	removed: null,
};

const up = (path: readonly string[]): readonly string[] =>
	stepToParent({
		path,
		parentOf: (element) => parents[element] ?? null,
		isRoot: (element) => element === 'body' || element === 'html',
	});

const firstChildren: Record<string, string> = { section: 'card', card: 'span' };

const down = (path: readonly string[]): readonly string[] =>
	stepToChild({ path, firstChildOf: (element) => firstChildren[element] ?? null });

test('up, up, down returns the first parent', () => {
	assert.deepEqual(down(up(up(['span']))), ['span', 'card']);
	// One step up is a trail too: down pops it, never descends from the parent.
	assert.deepEqual(down(up(['span'])), ['span']);
});

test('down without a trail descends to the first child; at a leaf it stays', () => {
	assert.deepEqual(down(['section']), ['card']);
	// After a descend, down goes on down (the trail is not a way back up).
	assert.deepEqual(down(down(['section'])), ['span']);
	assert.deepEqual(down(['span']), ['span']);
	assert.deepEqual(down([]), []);
});

// Siblings of the rendered children only: the callback already skips the rest.
const order = ['first', 'second', 'third'];

const sibling = (path: readonly string[], forward: boolean): readonly string[] =>
	stepToSibling({
		path,
		forward,
		siblingOf: (element, ahead) => {
			const index = order.indexOf(element);
			return index === -1 ? null : (order[index + (ahead ? 1 : -1)] ?? null);
		},
	});

test('siblings step without wrapping and drop the trail', () => {
	assert.deepEqual(sibling(['first'], true), ['second']);
	assert.deepEqual(sibling(['span', 'second'], false), ['first']);
	assert.deepEqual(sibling(['third'], true), ['third']);
	assert.deepEqual(sibling(['first'], false), ['first']);
	// The root has no sibling.
	assert.deepEqual(sibling(['body'], true), ['body']);
	assert.deepEqual(sibling([], true), []);
});

test('up at body stays', () => {
	assert.deepEqual(up(up(up(up(['span'])))), ['span', 'card', 'section', 'body']);
	assert.deepEqual(up(['body']), ['body']);
});

test('a node whose parent is gone keeps the path', () => {
	assert.deepEqual(up(['removed']), ['removed']);
	assert.deepEqual(up([]), []);
});
