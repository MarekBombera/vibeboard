import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import {
	dragWidth,
	fitPanels,
	PANEL_LIMITS,
	type PanelWidths,
	stepWidth,
	type WidthStep,
} from './panelWidths';

const BOTH = { commentsOpen: true, inspectorOpen: true };
// panelWidths.ts's STAGE_FLOOR.
const STAGE_FLOOR = 320;
const DEFAULTS: PanelWidths = { comments: 320, inspector: 296 };

test('closed panels are 0 wide; one open panel keeps its width when there is room', () => {
	const closed = fitPanels({
		workspace: 1280,
		widths: DEFAULTS,
		commentsOpen: false,
		inspectorOpen: false,
	});
	assert.equal(closed.comments, 0);
	assert.equal(closed.inspector, 0);
	const one = fitPanels({
		workspace: 1280,
		widths: { comments: 500, inspector: 400 },
		commentsOpen: true,
		inspectorOpen: false,
	});
	assert.equal(one.comments, 500);
	assert.equal(one.inspector, 0);
});

test('a narrow workspace shrinks the comments panel first, then the inspector', () => {
	const widths = { comments: 500, inspector: 400 };
	// Room 580: the comments panel keeps its 280 min, so the inspector gets 300.
	assert.deepEqual(fitPanels({ workspace: 900, widths, ...BOTH }), {
		comments: 280,
		inspector: 300,
		commentsMax: 280,
		inspectorMax: 300,
	});
	// Room 780: the inspector keeps 400, comments yields to 380.
	const wider = fitPanels({ workspace: 1100, widths, ...BOTH });
	assert.equal(wider.inspector, 400);
	assert.equal(wider.comments, 380);
	assert.equal(wider.commentsMax, 380);
});

test('the stage keeps the floor whenever the open mins fit; below that both sit at their mins', () => {
	const mins = PANEL_LIMITS.comments.min + PANEL_LIMITS.inspector.min;
	for (let workspace = STAGE_FLOOR + mins; workspace <= 2000; workspace += 37) {
		const fit = fitPanels({ workspace, widths: { comments: 640, inspector: 480 }, ...BOTH });
		assert.ok(workspace - fit.comments - fit.inspector >= STAGE_FLOOR, `workspace ${workspace}`);
	}
	assert.deepEqual(
		fitPanels({ workspace: 700, widths: { comments: 640, inspector: 480 }, ...BOTH }),
		{
			comments: 280,
			inspector: 240,
			commentsMax: 280,
			inspectorMax: 240,
		},
	);
});

test('commentsMax follows the inspector fitted width', () => {
	const open = fitPanels({ workspace: 1280, widths: { comments: 300, inspector: 480 }, ...BOTH });
	assert.equal(open.commentsMax, 1280 - STAGE_FLOOR - 480);
	const closed = fitPanels({
		workspace: 1280,
		widths: { comments: 300, inspector: 480 },
		commentsOpen: true,
		inspectorOpen: false,
	});
	assert.equal(closed.commentsMax, 640);
});

test('an unmeasured workspace applies only the limits', () => {
	const widths = { comments: 700, inspector: 100 };
	assert.deepEqual(fitPanels({ workspace: 0, widths, ...BOTH }), {
		comments: 640,
		inspector: 240,
		commentsMax: 640,
		inspectorMax: 480,
	});
	assert.equal(
		fitPanels({ workspace: 0, widths, commentsOpen: true, inspectorOpen: false }).inspector,
		0,
	);
});

test('stepWidth: each step, clamped at the min and the effective max', () => {
	const at = (width: number, step: WidthStep, max = 640): number =>
		stepWidth({ width, max, panel: 'comments', step });
	assert.equal(at(320, 'grow'), 328);
	assert.equal(at(320, 'shrink'), 312);
	assert.equal(at(320, 'grow-large'), 384);
	assert.equal(at(320, 'shrink-large'), 280);
	assert.equal(at(320, 'min'), 280);
	assert.equal(at(320, 'max', 500), 500);
	assert.equal(at(284, 'shrink'), 280);
	assert.equal(at(280, 'shrink-large'), 280);
	assert.equal(at(636, 'grow'), 640);
	assert.equal(at(496, 'grow-large', 500), 500);
	assert.equal(at(500, 'max', 500), 500);
	assert.equal(stepWidth({ width: 300, max: 480, panel: 'inspector', step: 'min' }), 240);
});

test('dragWidth: left grows, right shrinks, clamped', () => {
	const drag = (x: number, max = 640): number =>
		dragWidth({ startWidth: 320, startX: 500, x, max, panel: 'comments' });
	assert.equal(drag(400), 420);
	assert.equal(drag(540), 280);
	assert.equal(drag(560), 280);
	assert.equal(drag(0), 640);
	assert.equal(drag(0, 450), 450);
	assert.equal(drag(499.6), 320);
});
