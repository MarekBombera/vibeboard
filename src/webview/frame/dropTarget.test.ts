import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { MAX_FRAME_COORDINATE } from '../../disk/layout';
import { dropAxis, dropSlot, orderDecoupled } from './dropTarget';

const rect = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

// Three 100 x 20 boxes stacked at y 0, 40, 80; the middle one is dragged.
const stack = [rect(0, 0, 100, 20), rect(0, 40, 100, 20), rect(0, 80, 100, 20)].map((box) => ({
	box,
	visible: box,
}));
const middle = { box: rect(0, 40, 100, 20), visible: rect(0, 40, 100, 20) };
const stackZone = rect(0, 0, 100, 100);

const inStack = (x: number, y: number, draggedIndex = 1) =>
	dropSlot({ candidates: stack, draggedIndex, axis: 'y', point: { x, y }, zone: stackZone });

test('a vertical stack: before the first, after the last, the line on that edge', () => {
	assert.deepEqual(inStack(50, 5), {
		targetIndex: 0,
		position: 'before',
		line: rect(0, 0, 100, 0),
	});
	assert.deepEqual(inStack(50, 95), {
		targetIndex: 2,
		position: 'after',
		line: rect(0, 100, 100, 0),
	});
});

test('a vertical stack: the dragged box and the two unchanged-order slots give no slot', () => {
	assert.equal(inStack(50, 50), undefined);
	// After the previous one, before the next one: the dragged element stays where it is.
	assert.equal(inStack(50, 15), undefined);
	assert.equal(inStack(50, 85), undefined);
});

test('a point in a gap goes to the nearest box; outside the zone gives no slot', () => {
	// y 25 is 5 px below the first box, 15 px above the dragged one.
	assert.equal(inStack(50, 25, 2)?.targetIndex, 0);
	assert.equal(inStack(50, 25, 2)?.position, 'after');
	assert.equal(inStack(150, 5), undefined);
});

test('a clipped target spans only its visible extent; a fully clipped one has no line', () => {
	const clipped = [{ box: rect(0, 0, 100, 20), visible: rect(20, 0, 50, 10) }, middle];
	assert.deepEqual(
		dropSlot({
			candidates: clipped,
			draggedIndex: 1,
			axis: 'y',
			point: { x: 50, y: 5 },
			zone: stackZone,
		})?.line,
		rect(20, 0, 50, 0),
	);
	const hidden = [{ box: rect(0, 0, 100, 20), visible: null }, middle];
	assert.deepEqual(
		dropSlot({
			candidates: hidden,
			draggedIndex: 1,
			axis: 'y',
			point: { x: 50, y: 5 },
			zone: stackZone,
		}),
		{ targetIndex: 0, position: 'before', line: null },
	);
});

test('a line far outside the frame is clamped to the coordinate cap', () => {
	const huge = [rect(0, -10, 100, 5), rect(0, 0, 100, 3 * MAX_FRAME_COORDINATE)].map((box) => ({
		box,
		visible: box,
	}));
	const slot = dropSlot({
		candidates: huge,
		draggedIndex: 0,
		axis: 'y',
		point: { x: 50, y: 2 * MAX_FRAME_COORDINATE },
		zone: rect(0, -10, 100, 4 * MAX_FRAME_COORDINATE),
	});
	assert.deepEqual(slot?.line, rect(0, MAX_FRAME_COORDINATE, 100, 0));
});

test('a row: left of the first, right of the last, unchanged slots and the dragged one', () => {
	const row = [rect(0, 0, 40, 20), rect(60, 0, 40, 20), rect(120, 0, 40, 20)].map((box) => ({
		box,
		visible: box,
	}));
	const inRow = (x: number) =>
		dropSlot({
			candidates: row,
			draggedIndex: 1,
			axis: 'x',
			point: { x, y: 10 },
			zone: rect(0, 0, 160, 20),
		});
	assert.deepEqual(inRow(5), { targetIndex: 0, position: 'before', line: rect(0, 0, 0, 20) });
	assert.deepEqual(inRow(155), { targetIndex: 2, position: 'after', line: rect(160, 0, 0, 20) });
	assert.equal(inRow(80), undefined);
	assert.equal(inRow(35), undefined);
	assert.equal(inRow(125), undefined);
	assert.equal(inRow(170), undefined);
});

const axisOf = (overrides: Partial<Parameters<typeof dropAxis>[0]>) =>
	dropAxis({
		parentDisplay: 'block',
		flexDirection: 'row',
		elementDisplay: 'block',
		boxes: [rect(0, 0, 100, 20), rect(0, 40, 100, 20)],
		...overrides,
	});

test('dropAxis: block and column flex stack on y; row flex, inline and a two-column grid on x', () => {
	assert.equal(axisOf({}), 'y');
	assert.equal(axisOf({ parentDisplay: 'flex' }), 'x');
	assert.equal(axisOf({ parentDisplay: 'inline-flex', flexDirection: 'column' }), 'y');
	assert.equal(
		axisOf({ elementDisplay: 'inline-block', boxes: [rect(0, 0, 40, 20), rect(60, 0, 40, 20)] }),
		'x',
	);
	// An inline-block on its own line between blocks stacks on y.
	assert.equal(axisOf({ elementDisplay: 'inline-block' }), 'y');
	assert.equal(axisOf({ parentDisplay: 'grid' }), 'y');
	assert.equal(
		axisOf({ parentDisplay: 'grid', boxes: [rect(0, 0, 40, 20), rect(60, 0, 40, 20)] }),
		'x',
	);
	// F-490: table cells in one row flow on x; table rows stack on y.
	const cells = [rect(0, 0, 100, 20), rect(100, 0, 100, 20), rect(200, 0, 100, 20)];
	assert.equal(
		axisOf({ parentDisplay: 'table-row', elementDisplay: 'table-cell', boxes: cells }),
		'x',
	);
	assert.equal(axisOf({ parentDisplay: 'table-row-group', elementDisplay: 'table-row' }), 'y');
	// The pointer past the last cell lands after it, on its right edge.
	assert.deepEqual(
		dropSlot({
			candidates: cells.map((box) => ({ box, visible: box })),
			draggedIndex: 0,
			axis: 'x',
			point: { x: 290, y: 5 },
			zone: rect(0, 0, 300, 20),
		}),
		{ targetIndex: 2, position: 'after', line: rect(300, 0, 0, 20) },
	);
});

const plainSibling = {
	order: '0',
	position: 'static',
	float: 'none',
	gridRowStart: 'auto',
	gridRowEnd: 'auto',
	gridColumnStart: 'auto',
	gridColumnEnd: 'auto',
};

const plainParent = {
	display: 'block',
	flexDirection: 'row',
	flexWrap: 'nowrap',
	gridAutoFlow: 'row',
	direction: 'ltr',
};

const decoupled = ({
	parent = {},
	sibling = {},
	axis = 'y',
}: {
	parent?: Partial<typeof plainParent>;
	sibling?: Partial<typeof plainSibling>;
	axis?: 'x' | 'y';
}) =>
	orderDecoupled({
		parent: { ...plainParent, ...parent },
		siblings: [plainSibling, { ...plainSibling, ...sibling }],
		axis,
	});

test('orderDecoupled: each CSS that reorders the siblings visually', () => {
	for (const [name, args] of [
		['row-reverse', { parent: { display: 'flex', flexDirection: 'row-reverse' } }],
		['column-reverse', { parent: { display: 'flex', flexDirection: 'column-reverse' } }],
		['wrap-reverse', { parent: { display: 'flex', flexWrap: 'wrap-reverse' } }],
		['dense grid', { parent: { display: 'grid', gridAutoFlow: 'row dense' } }],
		['column grid', { parent: { display: 'grid', gridAutoFlow: 'column' } }],
		['grid placement', { parent: { display: 'grid' }, sibling: { gridColumnStart: '2' } }],
		['named line', { parent: { display: 'grid' }, sibling: { gridRowEnd: 'main' } }],
		['flex order', { parent: { display: 'flex' }, sibling: { order: '-1' } }],
		['grid order', { parent: { display: 'grid' }, sibling: { order: '2' } }],
		['absolute', { sibling: { position: 'absolute' } }],
		['fixed', { sibling: { position: 'fixed' } }],
		['float', { sibling: { float: 'left' } }],
		['contents order', { parent: { display: 'contents' }, sibling: { order: '-1' } }],
		['contents float', { parent: { display: 'contents' }, sibling: { float: 'left' } }],
		['rtl row', { parent: { direction: 'rtl' }, axis: 'x' }],
	] as const) {
		assert.equal(decoupled(args), true, name);
	}
});

test('orderDecoupled: plain column, row flex, auto grid, a span and an rtl column pass', () => {
	assert.equal(decoupled({}), false);
	assert.equal(decoupled({ parent: { display: 'flex' }, axis: 'x' }), false);
	assert.equal(decoupled({ parent: { display: 'grid' } }), false);
	assert.equal(
		decoupled({ parent: { display: 'grid' }, sibling: { gridColumnStart: 'span 2' } }),
		false,
	);
	assert.equal(decoupled({ parent: { direction: 'rtl' } }), false);
	// F-495: `order` is inert in block layout, `float` on flex and grid items.
	assert.equal(decoupled({ sibling: { order: '-1' } }), false);
	assert.equal(decoupled({ parent: { display: 'flex' }, sibling: { float: 'left' } }), false);
	assert.equal(decoupled({ parent: { display: 'grid' }, sibling: { float: 'right' } }), false);
});
