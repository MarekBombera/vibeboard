import { expect, type Page, test } from '@playwright/test';

import { hashHtml } from '../../src/disk/hash';
import { MIN_FRAME_WIDTH } from '../../src/disk/layout';
import { FRAME_HEIGHT_MESSAGE, FRAME_WHEEL_MESSAGE } from '../../src/webview/frame/frameMessages';
import type { PostedCanvasFrame } from '../../src/webview/hostMessages';
import { parseSavedStageView } from '../../src/webview/savedState';
import { NUDGE_STEP, type StageView } from '../../src/webview/stageGeometry';
import { zoomChoices } from '../../src/webview/zoomChoices';
import {
	type Box,
	boxOf,
	canvasUpdated,
	centerOf,
	clickChrome,
	clickAt,
	commentButton,
	editButton,
	enterEditMode,
	expectBoxNear,
	frameBox,
	frameElementBox,
	frameOf,
	inspector,
	isMessageOfType,
	loadsOf,
	messagesOfType,
	nextAnimationFrame,
	openHarness,
	type Point,
	lastRequest,
	popover,
	posted,
	postToChrome,
	requestsOf,
	savedState,
	stageBox,
	untilHeightReported,
	zoomReadout,
	zoomSelect,
} from './harness';

// Frame A's 1200 px body never scrolls internally.
const TALL_PAGE = `<!doctype html><html><head><style>body{margin:0;height:1200px;background:#eef}</style></head><body><p>Frame A</p></body></html>`;
const SHORT_PAGE = `<!doctype html><html><head><style>body{margin:0}</style></head><body><p>Frame B</p></body></html>`;

const frameA = (overrides: Partial<PostedCanvasFrame> = {}): PostedCanvasFrame => ({
	id: 'a',
	label: 'Frame A',
	x: 0,
	y: 0,
	width: 400,
	generation: 1,
	hash: hashHtml('test'),
	canUndo: false,
	canRedo: false,
	html: TALL_PAGE,
	...overrides,
});

const frameB = (overrides: Partial<PostedCanvasFrame> = {}): PostedCanvasFrame => ({
	id: 'b',
	label: 'Frame B',
	x: 1000,
	y: 0,
	width: 400,
	generation: 1,
	hash: hashHtml('test'),
	canUndo: false,
	canRedo: false,
	html: SHORT_PAGE,
	...overrides,
});

test('smoke: secure context, ready handshake, two frames load, network is blocked', async ({
	page,
}) => {
	const harness = await openHarness(page);
	expect(await page.evaluate(() => window.isSecureContext)).toBe(true);
	expect((await posted(page))[0]).toEqual({ type: 'artboard:ready' });

	await postToChrome(page, canvasUpdated([frameA(), frameB()]));
	await expect(page.locator('[data-cd-frame-id="a"] iframe')).toHaveCount(1);
	await expect(page.locator('[data-cd-frame-id="b"] iframe')).toHaveCount(1);
	await expect.poll(() => loadsOf(page, 'a')).toBeGreaterThanOrEqual(1);
	await expect.poll(() => loadsOf(page, 'b')).toBeGreaterThanOrEqual(1);
	await expect(page.getByText('No frames yet', { exact: true })).toBeHidden();
	expect(harness.abortedRequests()).toBe(0);

	const probe = await page.evaluate(() =>
		fetch('https://example.invalid/').then(
			() => 'ok',
			() => 'blocked',
		),
	);
	expect(probe).toBe('blocked');
	expect(harness.abortedRequests()).toBe(1);
});

const SEEDED_VIEW: StageView = { x: 0, y: 0, zoom: 1 };

// ponytail: a fixed quiet window, not an event (a reload loop has no "done" signal). Raise it if
// it flakes; never remove it.
// Its tests and the CDP pan are tagged @serial: playwright.config.ts runs them alone.
const QUIET_WINDOW_MS = 1000;

const savedView = async (page: Page): Promise<StageView | undefined> => {
	const state = await savedState(page);
	return parseSavedStageView(
		typeof state === 'object' && state !== null && 'stageView' in state
			? state.stageView
			: undefined,
	);
};

// Returns the stage viewport's offset in the page.
const openSeededStage = async (page: Page): Promise<Point> => {
	await openHarness(page, { savedView: SEEDED_VIEW });
	await postToChrome(page, canvasUpdated([frameA(), frameB()]));
	await untilHeightReported(page, 'a');
	await untilHeightReported(page, 'b');
	const stage = await stageBox(page);
	await expect(zoomReadout(page)).toHaveText('100%');
	const box = await frameBox(page, 'a');
	expect(box.x).toBeCloseTo(stage.x, 0);
	expect(box.y).toBeCloseTo(stage.y, 0);
	return { x: stage.x, y: stage.y };
};

const quietWindow = (page: Page): Promise<void> => page.waitForTimeout(QUIET_WINDOW_MS);

test(
	'frames load once and reload only when their html changes',
	{ tag: '@serial' },
	async ({ page }) => {
		await openSeededStage(page);
		await quietWindow(page);
		expect(await loadsOf(page, 'a')).toBe(1);
		expect(await loadsOf(page, 'b')).toBe(1);

		await postToChrome(page, canvasUpdated([frameA(), frameB()]));
		await quietWindow(page);
		expect(await loadsOf(page, 'a')).toBe(1);
		expect(await loadsOf(page, 'b')).toBe(1);

		const edited = `${TALL_PAGE}<!-- edited -->`;
		await postToChrome(page, canvasUpdated([frameA({ html: edited, generation: 2 }), frameB()]));
		await quietWindow(page);
		expect(await loadsOf(page, 'a')).toBe(2);
		expect(await loadsOf(page, 'b')).toBe(1);

		await postToChrome(
			page,
			canvasUpdated([
				frameA({ html: edited, generation: 2, x: 40, label: 'Renamed', width: 480 }),
				frameB(),
			]),
		);
		await quietWindow(page);
		expect(await loadsOf(page, 'a')).toBe(2);
		expect(await loadsOf(page, 'b')).toBe(1);
	},
);

test('a wheel over a frame pans like a wheel over the empty stage', async ({ page }) => {
	const stage = await openSeededStage(page);

	const panBy = async (pointer: Point): Promise<number> => {
		const before = await frameBox(page, 'a');
		await page.mouse.move(pointer.x, pointer.y);
		await page.mouse.wheel(0, 120);
		await expect.poll(async () => (await frameBox(page, 'a')).y).not.toBe(before.y);
		return (await frameBox(page, 'a')).y - before.y;
	};

	const overFrame = await panBy({ x: stage.x + 200, y: stage.y + 300 });
	expect(
		(await messagesOfType({ page, frameId: 'a', type: FRAME_WHEEL_MESSAGE })).length,
	).toBeGreaterThan(0);
	// Between frame A (0..400) and frame B (1000..1400): empty stage inside the 1280 px viewport.
	const overEmptyStage = await panBy({ x: stage.x + 700, y: stage.y + 300 });
	expect(Math.abs(overFrame - overEmptyStage)).toBeLessThanOrEqual(1);
	expect(overFrame).toBeLessThan(0);
});

// The point under the cursor, as a fraction of `frameId`'s box, stays under the cursor.
const zoomKeepsPointUnderCursor = async ({
	page,
	frameId,
	pointer,
}: {
	page: Page;
	frameId: string;
	pointer: Point;
}): Promise<void> => {
	const before = await frameBox(page, frameId);
	const fractionX = (pointer.x - before.x) / before.width;
	const fractionY = (pointer.y - before.y) / before.height;
	await page.mouse.move(pointer.x, pointer.y);
	await page.keyboard.down('Control');
	try {
		await page.mouse.wheel(0, -120);
	} finally {
		await page.keyboard.up('Control');
	}
	await expect(zoomReadout(page)).not.toHaveText('100%');
	await expect.poll(async () => (await savedView(page))?.zoom).not.toBe(1);
	const after = await frameBox(page, frameId);
	expect(Math.abs(after.x + fractionX * after.width - pointer.x)).toBeLessThanOrEqual(1);
	expect(Math.abs(after.y + fractionY * after.height - pointer.y)).toBeLessThanOrEqual(1);
};

test('after a ctrl+wheel zoom the zoom select shows the zoom, not a preset', async ({ page }) => {
	const stage = await openSeededStage(page);
	await page.mouse.move(stage.x + 200, stage.y + 300);
	await page.keyboard.down('Control');
	try {
		await page.mouse.wheel(0, -120);
	} finally {
		await page.keyboard.up('Control');
	}
	await expect.poll(async () => (await savedView(page))?.zoom).not.toBe(1);
	const zoom = (await savedView(page))?.zoom ?? 1;
	// zoomChoices at a preset zoom lists exactly the presets.
	const presets = zoomChoices(1).options.map((option) => Math.round(Number(option.value) * 100));
	expect(presets).not.toContain(Math.round(zoom * 100));
	const select = zoomSelect(page);
	await expect(select).toHaveValue(String(zoom));
	await expect(select.locator('option:checked')).toHaveText(`${Math.round(zoom * 100)}%`);
});

// An out-of-process iframe never matches :focus-visible, and the frame clips an outside ring: the
// focused artboard gets an inset ring from the stage's own focus tracking.
test('an artboard iframe with focus draws an inset ring, gone when focus returns to the chrome', async ({
	page,
}) => {
	// The host theme supplies the focus colour the ring is drawn in.
	await openHarness(page, { savedView: SEEDED_VIEW, vscodeHost: 'dark' });
	await postToChrome(page, canvasUpdated([frameA(), frameB()]));
	await untilHeightReported(page, 'a');
	const label = page.locator('[data-cd-frame-label="a"]');
	const iframe = page.locator('[data-cd-frame-id="a"] iframe');
	const ring = (): Promise<string[]> =>
		iframe.evaluate((element) => {
			const style = getComputedStyle(element);
			return [style.outlineStyle, style.outlineWidth, style.outlineOffset];
		});
	const frame = await frameBox(page, 'a');
	await clickAt(page, { x: frame.x + 40, y: frame.y + 40 });
	await expect(iframe).toBeFocused();
	await expect.poll(ring).toEqual(['solid', '2px', '-2px']);
	await label.focus();
	await expect.poll(async () => (await ring())[0]).toBe('none');
});

// Frame to frame fires no chrome event (the chrome window stays blurred), so the ring must
// still follow focus from one artboard into the next. (Tab no longer enters a frame: 13g1.)
test('the artboard ring follows focus from frame to frame by click', async ({ page }) => {
	await openHarness(page, { savedView: SEEDED_VIEW, vscodeHost: 'dark' });
	await postToChrome(page, canvasUpdated([frameA(), frameB()]));
	await untilHeightReported(page, 'a');
	await untilHeightReported(page, 'b');
	const ring = (frameId: string): Promise<string> =>
		page
			.locator(`[data-cd-frame-id="${frameId}"] iframe`)
			.evaluate((element) => getComputedStyle(element).outlineStyle);
	const a = await frameBox(page, 'a');
	const b = await frameBox(page, 'b');

	await clickAt(page, { x: a.x + 40, y: a.y + 40 });
	await expect.poll(() => ring('a')).toBe('solid');
	await clickAt(page, centerOf(b));
	await expect(page.locator('[data-cd-frame-id="b"] iframe')).toBeFocused();
	await expect.poll(() => ring('b')).toBe('solid');
	expect(await ring('a')).toBe('none');
});

// Frame B sits at stage x 1000, and a pan first moves the view off identity, so its frame-local
// wheel point differs from the viewport point: the anchor must add the frame offset and map
// through the view.
test('ctrl+wheel over a frame off the stage origin zooms at the cursor', async ({ page }) => {
	const stage = await openSeededStage(page);
	const panned = await frameBox(page, 'b');
	await page.mouse.move(stage.x + 700, stage.y + 300);
	await page.mouse.wheel(40, -60);
	await expect.poll(async () => (await frameBox(page, 'b')).y).toBeCloseTo(panned.y + 60, 0);
	expect((await frameBox(page, 'b')).x).toBeCloseTo(panned.x - 40, 0);
	const box = await frameBox(page, 'b');
	await zoomKeepsPointUnderCursor({
		page,
		frameId: 'b',
		pointer: { x: box.x + 140, y: box.y + box.height / 2 },
	});
	// The frame path, not the chrome's own wheel listener.
	expect(
		(await messagesOfType({ page, frameId: 'b', type: FRAME_WHEEL_MESSAGE })).length,
	).toBeGreaterThan(0);
});

test('ctrl+wheel over the empty stage zooms at the cursor', async ({ page }) => {
	const stage = await openSeededStage(page);
	await zoomKeepsPointUnderCursor({
		page,
		frameId: 'a',
		pointer: { x: stage.x + 700, y: stage.y + 300 },
	});
});

// mouse.wheel events are hit-tested one by one, so they pass with the sink removed. A synthesized
// precise-scroll gesture latches to the out-of-process frame it starts in, like a trackpad, and
// its remainder reaches the chrome only as root scroll. CDP distance sign is the reverse of wheel
// delta: -600 moves the content left.
test(
	'a trackpad pan keeps panning after the pointer leaves the frame',
	{ tag: '@serial' },
	async ({ page }) => {
		await openSeededStage(page);
		const before = await frameBox(page, 'a');
		const viewBefore = await savedView(page);
		const session = await page.context().newCDPSession(page);
		await session.send('Input.synthesizeScrollGesture', {
			x: before.x + before.width - 50,
			y: before.y + before.height / 2,
			xDistance: -600,
			yDistance: 0,
			speed: 800,
			gestureSourceType: 'mouse',
		});
		await expect
			.poll(async () => (viewBefore?.x ?? 0) - ((await savedView(page))?.x ?? 0))
			.toBeGreaterThanOrEqual(590);
		expect(before.x - (await frameBox(page, 'a')).x).toBeGreaterThanOrEqual(590);
	},
);

const isInside = (box: Box, stage: Box): boolean =>
	box.x >= stage.x - 1 &&
	box.y >= stage.y - 1 &&
	stage.x + stage.width + 1 >= box.x + box.width &&
	stage.y + stage.height + 1 >= box.y + box.height;

test('Fit all brings every frame into the viewport', async ({ page }) => {
	await openSeededStage(page);
	const stage = await stageBox(page);
	// At 100% frame A (1200 px tall) and frame B (stage x 1000..1400) leave the viewport.
	expect(isInside(await frameBox(page, 'b'), stage)).toBe(false);
	await clickChrome(page.getByRole('button', { name: 'Fit all' }));
	await expect.poll(async () => isInside(await frameBox(page, 'a'), stage)).toBe(true);
	expect(isInside(await frameBox(page, 'b'), stage)).toBe(true);
	expect(Number.parseInt((await zoomReadout(page).textContent()) ?? '', 10)).toBeLessThanOrEqual(
		100,
	);
});

const choosePreset = async (page: Page, zoom: number): Promise<void> => {
	await zoomSelect(page).selectOption(String(zoom));
	await expect.poll(async () => (await savedView(page))?.zoom).toBe(zoom);
};

test('a zoom preset sets the zoom about the viewport centre', async ({ page }) => {
	await openSeededStage(page);
	const stage = await stageBox(page);
	const centre = { x: stage.width / 2, y: stage.height / 2 };
	// The stage point under the viewport centre at the seeded view (x 0, y 0, zoom 1).
	const stagePoint = { x: centre.x, y: centre.y };
	await choosePreset(page, 1.5);
	await expect(zoomReadout(page)).toHaveText('150%');
	const view = await savedView(page);
	expect(Math.abs((view?.x ?? 0) + stagePoint.x * 1.5 - centre.x)).toBeLessThanOrEqual(1);
	expect(Math.abs((view?.y ?? 0) + stagePoint.y * 1.5 - centre.y)).toBeLessThanOrEqual(1);
	// The drawn layer follows the saved view.
	expect((await frameBox(page, 'a')).x).toBeCloseTo(stage.x + (view?.x ?? 0), 0);
});

// Gestures land on whole stage px after a 3 px screen threshold (stageGeometry.ts); at zoom 1 a
// stage delta equals the screen delta.

const framePlaces = async (page: Page): Promise<unknown[]> =>
	(await posted(page)).filter((message) => isMessageOfType(message, 'frame:place'));

const labelOf = (frameId: string): string => `[data-cd-frame-label="${frameId}"]`;

// The frame's box relative to the stage viewport, which a banner above it pushes down.
const offsetInStage = async (page: Page, frameId: string): Promise<Point> => {
	const stage = await stageBox(page);
	const box = await frameBox(page, frameId);
	return { x: Math.round(box.x - stage.x), y: Math.round(box.y - stage.y) };
};

// The labels sit 24 px above the frames, so at the seeded view they are clipped by the stage top.
// A wheel over the empty stage pans the content down first.
const openDraggableStage = async (page: Page): Promise<Point> => {
	const stage = await openSeededStage(page);
	await page.mouse.move(stage.x + 700, stage.y + 300);
	await page.mouse.wheel(0, -60);
	await expect.poll(async () => (await frameBox(page, 'a')).y).toBeCloseTo(stage.y + 60, 0);
	return stage;
};

const startLabelDrag = async (page: Page, frameId = 'a'): Promise<void> => {
	const start = centerOf(await boxOf(page.locator(labelOf(frameId))));
	await page.mouse.move(start.x, start.y);
	await page.mouse.down();
	await page.mouse.move(start.x + 53, start.y + 21, { steps: 10 });
};

test(
	'dragging a label posts one whole-pixel frame:place; after the host answer the next drag posts again',
	{ tag: '@serial' },
	async ({ page }) => {
		const stage = await openDraggableStage(page);
		await startLabelDrag(page);
		await page.mouse.up();
		await expect.poll(() => framePlaces(page)).toHaveLength(1);
		expect((await framePlaces(page))[0]).toEqual({
			type: 'frame:place',
			pageId: 'page-1',
			id: 'a',
			x: 53,
			y: 21,
			width: 400,
			base: { x: 0, y: 0, width: 400 },
		});
		expect(await loadsOf(page, 'a')).toBe(1);

		await postToChrome(page, canvasUpdated([frameA({ x: 53, y: 21 }), frameB()]));
		await quietWindow(page);
		const box = await frameBox(page, 'a');
		expect(box.x).toBeCloseTo(stage.x + 53, 0);
		expect(box.y).toBeCloseTo(stage.y + 60 + 21, 0);
		expect(await loadsOf(page, 'a')).toBe(1);
		expect(await framePlaces(page)).toHaveLength(1);

		// The answer settled the gesture, so a second drag starts from the new disk placement.
		await startLabelDrag(page);
		await page.mouse.up();
		await expect.poll(() => framePlaces(page)).toHaveLength(2);
		expect((await framePlaces(page))[1]).toEqual({
			type: 'frame:place',
			pageId: 'page-1',
			id: 'a',
			x: 106,
			y: 42,
			width: 400,
			base: { x: 53, y: 21, width: 400 },
		});
	},
);

test('a posted request names the page of the last canvas:updated', async ({ page }) => {
	await openDraggableStage(page);
	// The same frames, now read from page-2 (as after the open page changed on disk).
	await postToChrome(page, { ...canvasUpdated([frameA(), frameB()]), pageId: 'page-2' });
	await startLabelDrag(page);
	await page.mouse.up();
	await expect.poll(() => framePlaces(page)).toHaveLength(1);
	expect((await framePlaces(page))[0]).toMatchObject({ type: 'frame:place', pageId: 'page-2' });
});

test('resizing below the minimum clamps the width and keeps the position', async ({ page }) => {
	const stage = await openSeededStage(page);
	await enterEditMode(page);
	const handle = centerOf(await boxOf(page.locator('[data-cd-frame-resize="a"]')));
	await page.mouse.move(handle.x, stage.y + 300);
	await page.mouse.down();
	// More than A's width left of its right edge: the raw width is below MIN_FRAME_WIDTH.
	await page.mouse.move(1, stage.y + 300, { steps: 10 });
	await page.mouse.up();
	await expect.poll(() => framePlaces(page)).toHaveLength(1);
	expect((await framePlaces(page))[0]).toEqual({
		type: 'frame:place',
		pageId: 'page-1',
		id: 'a',
		x: 0,
		y: 0,
		width: MIN_FRAME_WIDTH,
		base: { x: 0, y: 0, width: 400 },
	});
});

// At zoom 1 a constant view offset cancels out, so this pins the view the gesture maps through:
// 53 screen px at 50% are 106 stage px.
test('drag and resize at 50% zoom move by stage px, not screen px', async ({ page }) => {
	await openSeededStage(page);
	const zoom = 0.5;
	await choosePreset(page, zoom);
	await startLabelDrag(page);
	await page.mouse.up();
	await expect.poll(() => framePlaces(page)).toHaveLength(1);
	const moved = { x: Math.round(53 / zoom), y: Math.round(21 / zoom), width: 400 };
	expect((await framePlaces(page))[0]).toEqual({
		type: 'frame:place',
		pageId: 'page-1',
		id: 'a',
		...moved,
		base: { x: 0, y: 0, width: 400 },
	});

	await postToChrome(page, canvasUpdated([frameA({ x: moved.x, y: moved.y }), frameB()]));
	await enterEditMode(page);
	const handle = centerOf(await boxOf(page.locator('[data-cd-frame-resize="a"]')));
	await page.mouse.move(handle.x, handle.y);
	await page.mouse.down();
	await page.mouse.move(handle.x + 100, handle.y, { steps: 10 });
	await page.mouse.up();
	await expect.poll(() => framePlaces(page)).toHaveLength(2);
	expect((await framePlaces(page))[1]).toEqual({
		type: 'frame:place',
		pageId: 'page-1',
		id: 'a',
		x: moved.x,
		y: moved.y,
		width: 400 + Math.round(100 / zoom),
		base: moved,
	});
});

test('Escape mid-drag returns the frame and posts nothing on release', async ({ page }) => {
	await openDraggableStage(page);
	const startBox = await frameBox(page, 'a');
	await startLabelDrag(page);
	await expect.poll(async () => (await frameBox(page, 'a')).x).toBeCloseTo(startBox.x + 53, 0);
	await page.keyboard.press('Escape');
	await expect.poll(() => frameBox(page, 'a')).toEqual(startBox);
	await page.mouse.up();
	// A frame:place would be posted synchronously in the pointerup handler.
	await nextAnimationFrame(page);
	expect(await framePlaces(page)).toHaveLength(0);
});

test('an Agent placement mid-drag wins and the release posts nothing', async ({ page }) => {
	const stage = await openDraggableStage(page);
	await startLabelDrag(page);
	// As after an MCP place_frame: canvas.json changed, the artboard (generation) did not.
	await postToChrome(page, canvasUpdated([frameA({ x: 200 }), frameB()]));
	await expect.poll(async () => (await frameBox(page, 'a')).x).toBeCloseTo(stage.x + 200, 0);
	await page.mouse.move(stage.x + 300, stage.y + 10, { steps: 5 });
	await page.mouse.up();
	await nextAnimationFrame(page);
	expect(await framePlaces(page)).toHaveLength(0);
	expect((await frameBox(page, 'a')).x).toBeCloseTo(stage.x + 200, 0);
});

// A failed write: the host answers with canvas:updated at base, then artboard:error.
test('a refused frame:place returns the frame, shows the error, and the next drag posts', async ({
	page,
}) => {
	await openDraggableStage(page);
	await startLabelDrag(page);
	await page.mouse.up();
	await expect.poll(() => framePlaces(page)).toHaveLength(1);
	await postToChrome(page, canvasUpdated([frameA(), frameB()]));
	await postToChrome(page, { type: 'artboard:error', message: 'Could not move frame "a".' });
	await expect(page.getByRole('alert')).toHaveText('Could not move frame "a".');
	await expect.poll(() => offsetInStage(page, 'a')).toEqual({ x: 0, y: 60 });

	await startLabelDrag(page);
	await page.mouse.up();
	await expect.poll(() => framePlaces(page)).toHaveLength(2);
	expect((await framePlaces(page))[1]).toEqual({
		type: 'frame:place',
		pageId: 'page-1',
		id: 'a',
		x: 53,
		y: 21,
		width: 400,
		base: { x: 0, y: 0, width: 400 },
	});
});

// The host re-posts a standing error on every flush; only a committing gesture ends on it.
test('a standing artboard:error mid-drag keeps the drag preview', async ({ page }) => {
	await openDraggableStage(page);
	await startLabelDrag(page);
	await expect.poll(() => offsetInStage(page, 'a')).toEqual({ x: 53, y: 81 });
	await postToChrome(page, { type: 'artboard:error', message: 'Standing error.' });
	await expect(page.getByRole('alert')).toHaveText('Standing error.');
	expect((await offsetInStage(page, 'a')).x).toBe(53);
	await page.mouse.up();
	await expect.poll(() => framePlaces(page)).toHaveLength(1);
	expect((await framePlaces(page))[0]).toMatchObject({
		id: 'a',
		x: 53,
		base: { x: 0, y: 0, width: 400 },
	});
});

test('ui:status shows the MCP banner and the stale-handoff marker', async ({ page }) => {
	await openSeededStage(page);
	const mcpBanner = page.getByText('MCP unavailable. The canvas still loads from disk.');
	const staleMarker = page.getByText('Handoff out of date', { exact: true });
	await expect(mcpBanner).toBeHidden();
	await expect(staleMarker).toBeHidden();
	await postToChrome(page, {
		type: 'ui:status',
		mcpAvailable: false,
		handoffStale: false,
		agentStatus: null,
	});
	await expect(mcpBanner).toBeVisible();
	await expect(staleMarker).toBeHidden();
	await postToChrome(page, {
		type: 'ui:status',
		mcpAvailable: true,
		handoffStale: true,
		agentStatus: null,
	});
	await expect(staleMarker).toBeVisible();
	await expect(mcpBanner).toBeHidden();
});

// Held arrows: the first keydown starts the nudge, Playwright sends the next two as auto-repeat,
// and one release commits.
test('arrow keys on a focused label nudge and commit once on release', async ({ page }) => {
	await openDraggableStage(page);
	await page.locator(labelOf('a')).focus();
	for (let press = 0; press < 3; press += 1) {
		await page.keyboard.down('ArrowRight');
	}
	await page.keyboard.up('ArrowRight');
	await expect.poll(() => framePlaces(page)).toHaveLength(1);
	expect((await framePlaces(page))[0]).toEqual({
		type: 'frame:place',
		pageId: 'page-1',
		id: 'a',
		x: 3 * NUDGE_STEP,
		y: 0,
		width: 400,
		base: { x: 0, y: 0, width: 400 },
	});

	// Two arrows held: releasing one keeps the nudge open.
	await postToChrome(page, canvasUpdated([frameA({ x: 3 * NUDGE_STEP }), frameB()]));
	await page.keyboard.down('ArrowRight');
	await page.keyboard.down('ArrowDown');
	await page.keyboard.up('ArrowDown');
	await nextAnimationFrame(page);
	expect(await framePlaces(page)).toHaveLength(1);
	await page.keyboard.up('ArrowRight');
	await expect.poll(() => framePlaces(page)).toHaveLength(2);
	expect((await framePlaces(page))[1]).toEqual({
		type: 'frame:place',
		pageId: 'page-1',
		id: 'a',
		x: 4 * NUDGE_STEP,
		y: NUDGE_STEP,
		width: 400,
		base: { x: 3 * NUDGE_STEP, y: 0, width: 400 },
	});
});

test('Escape mid-nudge reverts and the release posts nothing', async ({ page }) => {
	await openDraggableStage(page);
	await page.locator(labelOf('a')).focus();
	await nextAnimationFrame(page);
	const startBox = await frameBox(page, 'a');
	await page.keyboard.down('ArrowRight');
	await expect
		.poll(async () => (await frameBox(page, 'a')).x)
		.toBeCloseTo(startBox.x + NUDGE_STEP, 0);
	await page.keyboard.press('Escape');
	await expect.poll(() => frameBox(page, 'a')).toEqual(startBox);
	await page.keyboard.up('ArrowRight');
	await nextAnimationFrame(page);
	expect(await framePlaces(page)).toHaveLength(0);
});

// The removed label or handle never sees its own lostpointercapture, so without the teardown in
// Stage every later drag stayed dead until Escape.
const expectNextDragOnB = async (page: Page): Promise<void> => {
	await expect(page.locator('[data-cd-frame-id="a"]')).toHaveCount(0);
	await page.mouse.up();
	await expect(page.locator('.viewport')).not.toHaveClass(/frame-gesture-/);
	await startLabelDrag(page, 'b');
	await page.mouse.up();
	await expect.poll(() => framePlaces(page)).toHaveLength(1);
	expect((await framePlaces(page))[0]).toMatchObject({
		id: 'b',
		x: 1053,
		y: 21,
		base: { x: 1000, y: 0, width: 400 },
	});
};

test('a frame removed mid-drag does not block the next drag', async ({ page }) => {
	await openDraggableStage(page);
	await startLabelDrag(page);
	await postToChrome(page, canvasUpdated([frameB()]));
	await expectNextDragOnB(page);
});

test('a frame removed mid-resize does not block the next drag', async ({ page }) => {
	const stage = await openDraggableStage(page);
	await enterEditMode(page);
	const handle = centerOf(await boxOf(page.locator('[data-cd-frame-resize="a"]')));
	await page.mouse.move(handle.x, stage.y + 300);
	await page.mouse.down();
	await page.mouse.move(handle.x + 40, stage.y + 300, { steps: 5 });
	await postToChrome(page, canvasUpdated([frameB()]));
	await expect(page.locator('[data-cd-frame-id="a"]')).toHaveCount(0);
	await page.mouse.up();
	await expect(page.locator('.viewport')).not.toHaveClass(/frame-gesture-/);
	// Back to Interact: the inspector covers B's title in Edit.
	await page.keyboard.press('v');
	await expect(editButton(page)).toHaveAttribute('aria-pressed', 'false');
	await startLabelDrag(page, 'b');
	await page.mouse.up();
	await expect.poll(() => framePlaces(page)).toHaveLength(1);
	expect((await framePlaces(page))[0]).toMatchObject({
		id: 'b',
		x: 1053,
		y: 21,
		base: { x: 1000, y: 0, width: 400 },
	});
});

// 15c: width changes by hand only in Edit.
const handleOf = (page: Page, frameId = 'a') => page.locator(`[data-cd-frame-resize="${frameId}"]`);

// Records whether the chrome prevented each Alt+←/→ keydown (bubble, after its own listeners).
const watchAltArrows = (page: Page): Promise<void> =>
	page.evaluate(() => {
		const log: boolean[] = [];
		Object.assign(window, { altArrowLog: log });
		window.addEventListener('keydown', (event) => {
			if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
				log.push(event.defaultPrevented);
			}
		});
	});

const altArrowLog = (page: Page): Promise<unknown> =>
	page.evaluate((): unknown => Reflect.get(window, 'altArrowLog'));

test('15c: in Interact and Comment the right edge and Alt+→ never resize', async ({ page }) => {
	await openSeededStage(page);
	await watchAltArrows(page);
	const start = await frameBox(page, 'a');
	for (const mode of ['interact', 'comment'] as const) {
		if (mode === 'comment') {
			await clickChrome(commentButton(page));
			await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true');
		}
		await expect(handleOf(page)).toHaveCount(0);
		await expect(page.locator(labelOf('a'))).not.toHaveAttribute(
			'aria-keyshortcuts',
			/Alt\+Arrow(Left|Right)/,
		);
		await page.locator(labelOf('a')).focus();
		await page.keyboard.press('Alt+ArrowRight');
		const edge = { x: start.x + start.width - 2, y: start.y + 300 };
		await page.mouse.move(edge.x, edge.y);
		await page.mouse.down();
		await page.mouse.move(edge.x + 100, edge.y, { steps: 8 });
		await page.mouse.up();
		await nextAnimationFrame(page);
		expect((await frameBox(page, 'a')).width).toBeCloseTo(start.width, 0);
	}
	expect(await altArrowLog(page)).toEqual([false, false]);
	expect(await framePlaces(page)).toHaveLength(0);
});

test('15c: in Edit the handle and Alt+→ resize, and a reload keeps the committed width', async ({
	page,
}) => {
	await openSeededStage(page);
	await enterEditMode(page);
	await expect(page.locator(labelOf('a'))).toHaveAttribute('aria-keyshortcuts', /Alt\+ArrowRight/);
	const handle = centerOf(await boxOf(handleOf(page)));
	await page.mouse.move(handle.x, handle.y);
	await page.mouse.down();
	await page.mouse.move(handle.x + 100, handle.y, { steps: 10 });
	await page.mouse.up();
	await expect.poll(() => framePlaces(page)).toHaveLength(1);
	expect((await framePlaces(page))[0]).toMatchObject({ id: 'a', width: 500 });
	await postToChrome(page, canvasUpdated([frameA({ width: 500, generation: 2 }), frameB()]));

	await page.locator(labelOf('a')).focus();
	await page.keyboard.press('Alt+ArrowRight');
	await expect.poll(() => framePlaces(page)).toHaveLength(2);
	expect((await framePlaces(page))[1]).toMatchObject({ id: 'a', width: 500 + NUDGE_STEP });
	await postToChrome(page, {
		...canvasUpdated([frameA({ width: 500 + NUDGE_STEP, generation: 3 }), frameB()]),
		reload: true,
	});
	await nextAnimationFrame(page);
	expect((await frameBox(page, 'a')).width).toBeCloseTo(500 + NUDGE_STEP, 0);
});

test('15c: V during a handle drag reverts the width, posts nothing, and the next drag works', async ({
	page,
}) => {
	await openDraggableStage(page);
	await enterEditMode(page);
	const start = await frameBox(page, 'a');
	const handle = centerOf(await boxOf(handleOf(page)));
	await page.mouse.move(handle.x, handle.y);
	await page.mouse.down();
	await page.mouse.move(handle.x + 60, handle.y, { steps: 6 });
	await expect.poll(async () => (await frameBox(page, 'a')).width).toBeCloseTo(start.width + 60, 0);
	await page.keyboard.press('v');
	await expect(editButton(page)).toHaveAttribute('aria-pressed', 'false');
	await expect.poll(async () => (await frameBox(page, 'a')).width).toBeCloseTo(start.width, 0);
	await page.mouse.up();
	await nextAnimationFrame(page);
	expect(await framePlaces(page)).toHaveLength(0);
	await expect(page.locator('.viewport')).not.toHaveClass(/frame-gesture-resize/);
	await startLabelDrag(page);
	await page.mouse.up();
	await expect.poll(() => framePlaces(page)).toHaveLength(1);
	expect((await framePlaces(page))[0]).toMatchObject({
		id: 'a',
		x: 53,
		y: 21,
		width: 400,
		base: { x: 0, y: 0, width: 400 },
	});
});

test('15c: V during a held Alt+→ reverts the width and the arrow release posts nothing', async ({
	page,
}) => {
	await openSeededStage(page);
	await enterEditMode(page);
	const start = await frameBox(page, 'a');
	await page.locator(labelOf('a')).focus();
	await page.keyboard.down('Alt');
	await page.keyboard.down('ArrowRight');
	await expect
		.poll(async () => (await frameBox(page, 'a')).width)
		.toBeCloseTo(start.width + NUDGE_STEP, 0);
	await page.keyboard.up('Alt');
	await page.keyboard.press('v');
	await expect(editButton(page)).toHaveAttribute('aria-pressed', 'false');
	await expect.poll(async () => (await frameBox(page, 'a')).width).toBeCloseTo(start.width, 0);
	await page.keyboard.up('ArrowRight');
	await nextAnimationFrame(page);
	expect(await framePlaces(page)).toHaveLength(0);
	expect((await frameBox(page, 'a')).width).toBeCloseTo(start.width, 0);
});

test('15c: in Interact an Agent width change applies', async ({ page }) => {
	await openSeededStage(page);
	await postToChrome(page, canvasUpdated([frameA({ width: 640, generation: 2 }), frameB()]));
	await expect.poll(async () => (await frameBox(page, 'a')).width).toBeCloseTo(640, 0);
});

// Moves up-left from the bottom-right corner so the whole path, release included, stays on
// the stage: a release off the page is not reliably delivered.
test('a pointer drag on the empty stage pans, and stops on release', async ({ page }) => {
	await openSeededStage(page);
	const stage = await stageBox(page);
	const start = { x: stage.x + stage.width - 40, y: stage.y + stage.height - 40 };
	const release = { x: start.x - 80, y: start.y - 60 };
	const onViewport = (point: Point): Promise<boolean> =>
		page.evaluate(
			({ x, y }) => document.elementFromPoint(x, y)?.classList.contains('viewport') === true,
			point,
		);
	expect(await onViewport(start)).toBe(true);
	expect(await onViewport(release)).toBe(true);
	const before = await frameBox(page, 'a');
	await page.mouse.move(start.x, start.y);
	await page.mouse.down();
	await page.mouse.move(release.x, release.y, { steps: 8 });
	await page.mouse.up();
	await nextAnimationFrame(page);
	const panned = await frameBox(page, 'a');
	expectBoxNear(panned, { ...before, x: before.x - 80, y: before.y - 60 });
	const after = { x: release.x - 30, y: release.y - 30 };
	expect(await onViewport(after)).toBe(true);
	await page.mouse.move(after.x, after.y, { steps: 4 });
	await nextAnimationFrame(page);
	expectBoxNear(await frameBox(page, 'a'), panned);
});

// Read in one evaluate, right after the post: a height report needs the load plus 100 ms.
const frameAtMount = (page: Page, frameId: string) =>
	page.evaluate((id) => {
		const wrapper = document.querySelector<HTMLElement>(`[data-cd-frame-id="${id}"]`);
		const iframe = wrapper?.querySelector('iframe');
		return {
			concealed: wrapper?.classList.contains('concealed'),
			height: wrapper?.style.height,
			opacity: iframe === null || iframe === undefined ? '' : getComputedStyle(iframe).opacity,
			reports: window.__cdHarness.frameMessages.filter(
				(entry) =>
					entry.frameId === id &&
					typeof entry.data === 'object' &&
					entry.data !== null &&
					(entry.data as { type?: unknown }).type === 'cd:frame-height',
			).length,
		};
	}, frameId);

test('a frame is concealed until its first height report, which reveals it', async ({ page }) => {
	await openHarness(page);
	// The safety reveal cannot fire inside the test, so only the report can reveal.
	await page.evaluate(() => {
		document.body.style.setProperty('--cd-frame-reveal', 'cd-frame-reveal 0s linear 60s forwards');
	});
	await postToChrome(page, canvasUpdated([frameA()]));
	expect(await frameAtMount(page, 'a')).toEqual({
		concealed: true,
		height: '800px',
		opacity: '0',
		reports: 0,
	});
	await untilHeightReported(page, 'a');
	await expect
		.poll(() =>
			page
				.locator('[data-cd-frame-id="a"] iframe')
				.evaluate((iframe) => getComputedStyle(iframe).opacity),
		)
		.toBe('1');
});

test('a page seen before mounts at its saved heights, and a report saves the new one', async ({
	page,
}) => {
	const other = { 'page-9': { x: { height: 500, hash: 'sha256:x', width: 400 } } };
	await openHarness(page, {
		state: {
			commentsPanelOpen: true,
			frameHeights: {
				...other,
				'page-1': {
					a: { height: 1234, hash: frameA().hash, width: frameA().width },
					// Measured on content that has since changed: no seed.
					b: { height: 1500, hash: 'sha256:before-edit', width: frameB().width },
				},
			},
		},
	});
	await postToChrome(page, canvasUpdated([frameA(), frameB()]));
	expect(await frameAtMount(page, 'a')).toMatchObject({ height: '1234px', reports: 0 });
	expect(await frameAtMount(page, 'b')).toMatchObject({ height: '800px', reports: 0 });
	await untilHeightReported(page, 'a');
	const [report] = await messagesOfType({ page, frameId: 'a', type: 'cd:frame-height' });
	const reported = report?.height;
	expect(reported).not.toBe(1234);
	await expect(page.locator('[data-cd-frame-id="a"]')).toHaveCSS('height', `${String(reported)}px`);
	await expect
		.poll(async () => {
			const state = (await savedState(page)) as { frameHeights?: Record<string, unknown> };
			return (state.frameHeights?.['page-1'] as Record<string, unknown> | undefined)?.a;
		})
		.toEqual({ height: reported, hash: frameA().hash, width: frameA().width });
	expect(await savedState(page)).toMatchObject({ commentsPanelOpen: true, frameHeights: other });
});

test('a frame that never reports is revealed by the safety timeout', async ({ page }) => {
	await openHarness(page);
	await page.evaluate(() => {
		document.body.style.setProperty('--cd-frame-reveal', 'cd-frame-reveal 0s linear 0s forwards');
	});
	await postToChrome(page, canvasUpdated([frameA()]));
	expect(await frameAtMount(page, 'a')).toEqual({
		concealed: true,
		height: '800px',
		opacity: '1',
		reports: 0,
	});
});

test('a height is saved at the width the frame measured it at, not the stored width', async ({
	page,
}) => {
	await openHarness(page);
	// Resized at a zoom: a fractional width on disk, an integer clientWidth in the frame.
	await postToChrome(page, canvasUpdated([frameA({ width: 400.6 })]));
	await untilHeightReported(page, 'a');
	const [report] = await messagesOfType({ page, frameId: 'a', type: 'cd:frame-height' });
	expect(Number.isInteger(report?.width)).toBe(true);
	await expect
		.poll(async () => {
			const state = (await savedState(page)) as { frameHeights?: Record<string, unknown> };
			return (state.frameHeights?.['page-1'] as Record<string, { width?: unknown }> | undefined)?.a
				?.width;
		})
		.toBe(report?.width);
});

test('a width change at the same height still reports, and re-labels the saved height', async ({
	page,
}) => {
	await openHarness(page);
	await postToChrome(page, canvasUpdated([frameA()]));
	await untilHeightReported(page, 'a');
	const [first] = await messagesOfType({ page, frameId: 'a', type: 'cd:frame-height' });
	// Frame A's body has a fixed height, so only the width changes.
	await postToChrome(page, canvasUpdated([frameA({ width: 600 })]));
	await expect
		.poll(async () =>
			(await messagesOfType({ page, frameId: 'a', type: 'cd:frame-height' })).map((report) => [
				report.height,
				report.width,
			]),
		)
		.toEqual([
			[first?.height, 400],
			[first?.height, 600],
		]);
	await expect
		.poll(async () => {
			const state = (await savedState(page)) as { frameHeights?: Record<string, unknown> };
			return (state.frameHeights?.['page-1'] as Record<string, { width?: unknown }> | undefined)?.a
				?.width;
		})
		.toBe(600);
});

// 13f1: the host's placement hint. Waits out the 500 ms debounce in the quiet window.
test(
	'a measured frame posts frame:heights once after settling, and not again when nothing changed',
	{ tag: '@serial' },
	async ({ page }) => {
		await openHarness(page);
		await postToChrome(page, canvasUpdated([frameA()]));
		await untilHeightReported(page, 'a');
		const heightsPost = await lastRequest(page, 'frame:heights');
		const reported = (await messagesOfType({ page, frameId: 'a', type: FRAME_HEIGHT_MESSAGE })).at(
			-1,
		);
		expect(heightsPost).toEqual({
			type: 'frame:heights',
			pageId: 'page-1',
			heights: { a: reported?.height },
		});
		await postToChrome(page, canvasUpdated([frameA()]));
		await quietWindow(page);
		expect(await requestsOf(page, 'frame:heights')).toHaveLength(1);
	},
);

// 13j LT-9: the middle button pans from anywhere on the stage, frames included, in every mode.

// Frame A with a design that counts the plain moves it receives.
const COUNTING_PAGE = `<!doctype html><html><head><style>body{margin:0;height:1200px;background:#eef}</style></head><body><p>Frame A</p><script>window.moves = 0; window.addEventListener('pointermove', () => { window.moves += 1; });</script></body></html>`;

const MIDDLE_PAN = { x: -80, y: -60 };

// Moves the held pointer in Playwright's own linear steps, waiting after each for the chrome to
// move the panned frame. Under load a frame here can read `screenX` from before that move and
// `clientX` from after it, and count the applied pan twice.
// ponytail: these drags never send a move before the frame has moved.
const moveHeld = async ({
	page,
	from,
	to,
	steps,
}: {
	page: Page;
	from: Point;
	to: Point;
	steps: number;
}): Promise<void> => {
	for (let step = 1; step <= steps; step += 1) {
		await page.mouse.move(
			from.x + ((to.x - from.x) * step) / steps,
			from.y + ((to.y - from.y) * step) / steps,
		);
		await nextAnimationFrame(page);
		await nextAnimationFrame(page);
	}
};

// A middle drag by MIDDLE_PAN from `from`; the pan moves the stage under the pointer, so the
// pointer stays over what it pressed.
const middleDrag = async (page: Page, from: Point): Promise<void> => {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down({ button: 'middle' });
	const to = { x: from.x + MIDDLE_PAN.x, y: from.y + MIDDLE_PAN.y };
	await moveHeld({ page, from, to, steps: 8 });
	await page.mouse.up({ button: 'middle' });
	await nextAnimationFrame(page);
};

const expectMiddlePan = async (page: Page, from: Point): Promise<Point> => {
	const before = await frameBox(page, 'a');
	await middleDrag(page, from);
	await expect
		.poll(async () => (await frameBox(page, 'a')).x)
		.toBeCloseTo(before.x + MIDDLE_PAN.x, 0);
	const panned = await frameBox(page, 'a');
	expectBoxNear(panned, { ...before, x: before.x + MIDDLE_PAN.x, y: before.y + MIDDLE_PAN.y });
	return { x: from.x + MIDDLE_PAN.x, y: from.y + MIDDLE_PAN.y };
};

// A plain move after the release pans nothing.
const expectNoPanOnMove = async (page: Page, from: Point): Promise<void> => {
	const before = await frameBox(page, 'a');
	await page.mouse.move(from.x - 30, from.y - 30, { steps: 4 });
	await nextAnimationFrame(page);
	expectBoxNear(await frameBox(page, 'a'), before);
};

// Points on frame A, its title and the empty stage between A and B, read now.
const panTargets = async (page: Page): Promise<Record<'frame' | 'title' | 'empty', Point>> => {
	const frame = await frameBox(page, 'a');
	const other = await frameBox(page, 'b');
	return {
		frame: { x: frame.x + 300, y: frame.y + 300 },
		title: centerOf(await boxOf(page.locator(labelOf('a')))),
		empty: { x: (frame.x + frame.width + other.x) / 2, y: frame.y + 300 },
	};
};

// A's resize handle: Edit only (15c).
const handleTarget = async (page: Page): Promise<Point> => ({
	x: centerOf(await boxOf(page.locator('[data-cd-frame-resize="a"]'))).x,
	y: (await frameBox(page, 'a')).y + 300,
});

// Frame A 300 px right and 200 px down the stage: its title and pin stay on screen through a few
// middle pans up and left.
const openPannableStage = async (page: Page, html = TALL_PAGE): Promise<void> => {
	await openHarness(page, { savedView: SEEDED_VIEW });
	await postToChrome(page, canvasUpdated([frameA({ html }), frameB()]));
	await untilHeightReported(page, 'a');
	await untilHeightReported(page, 'b');
	const stage = await stageBox(page);
	await page.mouse.move(stage.x + 700, stage.y + 300);
	await page.mouse.wheel(-300, -200);
	await expect.poll(async () => (await frameBox(page, 'a')).y).toBeCloseTo(stage.y + 200, 0);
	expect((await frameBox(page, 'a')).x).toBeCloseTo(stage.x + 300, 0);
};

const frameRequests = async (page: Page): Promise<number> =>
	(await requestsOf(page, 'frame:activate')).length +
	(await requestsOf(page, 'frame:place')).length;

test('a middle-button drag pans in Interact, over a frame, a title and the empty stage, and stops on release', async ({
	page,
}) => {
	await openPannableStage(page, COUNTING_PAGE);
	await page.evaluate(() => {
		const log: { type: string; prevented: boolean }[] = [];
		Object.assign(window, { middleLog: log });
		for (const type of ['mousedown', 'auxclick']) {
			window.addEventListener(type, (event) => {
				if (event instanceof MouseEvent && event.button === 1) {
					log.push({ type, prevented: event.defaultPrevented });
				}
			});
		}
	});
	const middleLog = (): Promise<unknown> =>
		page.evaluate((): unknown => Reflect.get(window, 'middleLog'));

	const overFrame = await expectMiddlePan(page, (await panTargets(page)).frame);
	await expectNoPanOnMove(page, overFrame);
	const design = await frameOf(page, 'a');
	const movesBefore = Number(await design.evaluate((): unknown => Reflect.get(window, 'moves')));
	await page.mouse.move(overFrame.x + 10, overFrame.y + 10, { steps: 4 });
	await expect
		.poll(async () => Number(await design.evaluate((): unknown => Reflect.get(window, 'moves'))))
		.toBeGreaterThan(movesBefore);
	expect(await middleLog()).toEqual([]);

	for (const target of ['title', 'empty'] as const) {
		const released = await expectMiddlePan(page, (await panTargets(page))[target]);
		await expectNoPanOnMove(page, released);
	}
	expect(await middleLog()).toEqual([
		{ type: 'mousedown', prevented: true },
		{ type: 'auxclick', prevented: true },
		{ type: 'mousedown', prevented: true },
		{ type: 'auxclick', prevented: true },
	]);
	expect(await messagesOfType({ page, frameId: 'a', type: 'cd:pick' })).toEqual([]);
	expect(await frameRequests(page)).toBe(0);
});

test('a middle-button drag pans in Edit and Comment, over a frame, a title, a pin and (Edit) a resize handle', async ({
	page,
}) => {
	await openPannableStage(page);
	await postToChrome(page, {
		type: 'comments:updated',
		pageId: 'page-1',
		comments: [
			{
				id: 'c-page',
				frameId: 'a',
				selector: 'body',
				tagName: 'body',
				text: '',
				rect: null,
				pin: { x: 0.5, y: 0.1 },
				body: 'Whole page',
				isPage: true,
				status: 'open',
				createdAt: '2026-12-08T10:00:00.000Z',
				replies: [],
				stale: false,
				targetMissing: false,
			},
		],
	});
	for (const mode of ['edit', 'comment'] as const) {
		const button = mode === 'edit' ? editButton(page) : commentButton(page);
		await clickChrome(button);
		await expect(button).toHaveAttribute('aria-pressed', 'true');
		const pin = page.locator('[data-cd-pin="c-page"]');
		await expect(pin).toBeVisible();
		// A live pick first: the inspector's element, or the Add comment popover.
		const pickBefore = (await messagesOfType({ page, frameId: 'a', type: 'cd:pick' })).length;
		await clickAt(page, centerOf(await frameElementBox({ page, frameId: 'a', selector: 'p' })));
		await expect
			.poll(async () => (await messagesOfType({ page, frameId: 'a', type: 'cd:pick' })).length)
			.toBe(pickBefore + 1);
		const livePick = (): Promise<void> =>
			mode === 'edit'
				? expect(inspector(page).getByText('No element selected')).toHaveCount(0)
				: expect(popover(page)).toBeVisible();
		await livePick();
		const picks = pickBefore + 1;
		const requests = await frameRequests(page);
		await expectMiddlePan(page, centerOf(await boxOf(pin)));
		for (const target of ['title', 'frame'] as const) {
			await expectMiddlePan(page, (await panTargets(page))[target]);
		}
		if (mode === 'edit') {
			await expectMiddlePan(page, await handleTarget(page));
		}
		expect((await messagesOfType({ page, frameId: 'a', type: 'cd:pick' })).length).toBe(picks);
		expect(await frameRequests(page)).toBe(requests);
		await expect(button).toHaveAttribute('aria-pressed', 'true');
		await livePick();
		// Back to where the mode started, a view that cannot clamp, for the next mode.
		const back = (await panTargets(page)).empty;
		await page.mouse.move(back.x, back.y);
		await page.mouse.down({ button: 'middle' });
		const home = { x: back.x - 4 * MIDDLE_PAN.x, y: back.y - 4 * MIDDLE_PAN.y };
		await moveHeld({ page, from: back, to: home, steps: 8 });
		await page.mouse.up({ button: 'middle' });
	}
});

const observingFrame = TALL_PAGE.replace(
	'</body>',
	`<script>
window.addEventListener('message', event => {
	if (event.source === parent && event.data?.type === 'cd:zoom') window.lastZoom = event.data;
});
window.middleLog = [];
for (const type of ['pointerdown','pointermove','pointerup','mousedown','mouseup','auxclick']) {
	window.addEventListener(type,event=>{
		if(event.isTrusted && (event.button===1 || (event.buttons & 4))) window.middleLog.push(type);
	},true);
}
</script></body>`,
);

const readZoom = async (page: Page, id: string): Promise<unknown> =>
	(await frameOf(page, id)).evaluate((): unknown => Reflect.get(window, 'lastZoom'));

const sweepStage = async (page: Page): Promise<void> => {
	const stage = await stageBox(page);
	for (const offset of [20, 180, 340, 500]) {
		await page.mouse.move(stage.x + offset, stage.y + 50);
	}
};

test('screen calibration survives remount, refreshes both frames and invalidates on a mismatched reload', async ({
	page,
}) => {
	const stageView = { pageId: 'page-1', x: 400, y: 200, zoom: 0.5 };
	const frames = canvasUpdated([
		frameA({ html: observingFrame }),
		frameB({ html: observingFrame }),
	]);
	const seed = { stageView, screenRatio: 1.2, screenRatioDpr: 1 };
	await openHarness(page, { state: seed });
	await postToChrome(page, frames);
	const expected = { type: 'cd:zoom', zoom: 0.5, ratio: 1.2, calibrated: true };
	for (const id of ['a', 'b']) {
		await expect.poll(() => readZoom(page, id)).toEqual(expected);
	}
	await sweepStage(page);
	for (const id of ['a', 'b']) {
		await expect.poll(() => readZoom(page, id)).toEqual({ ...expected, ratio: 1 });
	}
	await middleDrag(page, { x: 200, y: 140 });
	expect(await savedState(page)).toMatchObject({
		screenRatio: 1,
		screenRatioDpr: 1,
		stageView: { zoom: 0.5 },
	});
	const previousFrame = await frameOf(page, 'a');
	await postToChrome(page, { ...frames, pageId: 'page-2' });
	await expect.poll(() => previousFrame.isDetached()).toBe(true);
	await expect.poll(() => readZoom(page, 'a')).toMatchObject({ ratio: 1, calibrated: true });
	await openHarness(page, { state: { stageView, screenRatio: 1, screenRatioDpr: 2 } });
	await postToChrome(page, frames);
	await expect
		.poll(() => readZoom(page, 'a'))
		.toEqual({ ...expected, ratio: 1, calibrated: false });
	await sweepStage(page);
	await expect.poll(() => readZoom(page, 'a')).toEqual({ ...expected, ratio: 1 });
});

test('page scale recalibrates the chrome to 1.25 and back to 1', async ({ page }) => {
	await openHarness(page, { savedView: { x: 200, y: 200, zoom: 0.25 } });
	await postToChrome(page, canvasUpdated([frameA({ html: observingFrame }), frameB()]));
	await untilHeightReported(page, 'a');
	const session = await page.context().newCDPSession(page);
	await session.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.25 });
	await sweepStage(page);
	await expect
		.poll(() => readZoom(page, 'a'))
		.toEqual({ type: 'cd:zoom', zoom: 0.25, ratio: 1.25, calibrated: true });
	// CDP page scale affects only the outer document. Check the drag before
	// releasing so a coalesced release cannot hide an incorrect pan.
	const before = await frameBox(page, 'a');
	await page.mouse.move(before.x + 50, before.y + 100);
	await page.mouse.down({ button: 'middle' });
	for (const offset of [10, 20, 30]) {
		// Chromium can deliver one move only to the outer iframe element while
		// it repaints. Repeating the same point must never add another delta.
		await expect
			.poll(async () => {
				await page.mouse.move(before.x + 50 - offset, before.y + 100);
				await nextAnimationFrame(page);
				return (await frameBox(page, 'a')).x;
			})
			.toBeCloseTo(before.x - offset, 0);
	}
	await page.mouse.up({ button: 'middle' });
	await nextAnimationFrame(page);
	expectBoxNear(await frameBox(page, 'a'), { ...before, x: before.x - 30 });
	await session.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
	await sweepStage(page);
	await expect
		.poll(() => readZoom(page, 'a'))
		.toEqual({ type: 'cd:zoom', zoom: 0.25, ratio: 1, calibrated: true });
});

// Exercise the cold path before any chrome calibration.
for (const zoom of [0.25, 2]) {
	test(`a middle drag over a frame at ${String(zoom * 100)} % moves the stage by the hand's move`, async ({
		page,
	}) => {
		await openHarness(page, { savedView: { x: 400, y: 200, zoom } });
		await postToChrome(page, canvasUpdated([frameA(), frameB()]));
		await untilHeightReported(page, 'a');
		const before = await frameBox(page, 'a');
		await middleDrag(page, { x: before.x + 50, y: before.y + 50 });
		await expect
			.poll(async () => (await frameBox(page, 'a')).x)
			.toBeCloseTo(before.x + MIDDLE_PAN.x, 0);
		expectBoxNear(await frameBox(page, 'a'), {
			...before,
			x: before.x + MIDDLE_PAN.x,
			y: before.y + MIDDLE_PAN.y,
		});
	});
}

for (const zoom of [0.25, 2]) {
	test(`middle pan crosses a frame edge before release at ${String(zoom * 100)} %`, async ({
		page,
	}) => {
		await openHarness(page, { savedView: { x: 200, y: zoom === 2 ? -800 : 200, zoom } });
		await postToChrome(page, canvasUpdated([frameA({ html: observingFrame }), frameB()]));
		await untilHeightReported(page, 'a');
		const before = await frameBox(page, 'a');
		const stage = await stageBox(page);
		const design = await frameOf(page, 'a');
		const start = before.x + before.width - 10;
		const target = start + 150;
		const middle = before.y + before.height / 2;
		expect(target).toBeGreaterThan(before.x + before.width);
		expect(target).toBeLessThan(stage.x + stage.width);
		expect(middle).toBeGreaterThan(stage.y);
		expect(middle).toBeLessThan(stage.y + stage.height);
		expect(
			await page.evaluate(
				({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-cd-frame-id]') === null,
				{ x: target, y: middle },
			),
		).toBe(true);
		await page.mouse.move(start, middle);
		await page.mouse.down({ button: 'middle' });
		await expect
			.poll(() => design.evaluate(() => document.documentElement.hasPointerCapture(1)))
			.toBe(true);
		await design.evaluate(() => {
			window.dispatchEvent(
				new MessageEvent('message', {
					source: parent,
					data: { type: 'cd:pan-release', screenX: 0, screenY: 0 },
				}),
			);
		});
		const pressed = { x: start, y: middle };
		const outside = { x: target, y: middle };
		await moveHeld({ page, from: pressed, to: outside, steps: 1 });
		await expect.poll(async () => (await frameBox(page, 'a')).x).toBeCloseTo(before.x + 150, 0);
		expect(await design.evaluate(() => document.documentElement.hasPointerCapture(1))).toBe(true);
		await moveHeld({ page, from: outside, to: pressed, steps: 1 });
		await moveHeld({ page, from: pressed, to: { x: start - 60, y: middle }, steps: 6 });
		await page.mouse.up({ button: 'middle' });
		await expect.poll(async () => (await frameBox(page, 'a')).x).toBeCloseTo(before.x - 60, 0);
		expectBoxNear(await frameBox(page, 'a'), { ...before, x: before.x - 60 });
		await expectNoPanOnMove(page, { x: start - 60, y: middle });
		expect(await design.evaluate((): unknown => Reflect.get(window, 'middleLog'))).toEqual([]);
	});
}

// A chorded mouse button is a pointermove, so the second press comes from another pointer (touch).
test("a second pointer pressed during a middle drag keeps that drag's middle defaults blocked", async ({
	page,
}) => {
	await openPannableStage(page);
	await page.evaluate(() => {
		const log: string[] = [];
		Object.assign(window, { middleLog: log });
		for (const type of ['mouseup', 'auxclick']) {
			window.addEventListener(type, (event) => {
				if (event instanceof MouseEvent && event.button === 1) {
					log.push(`${type} ${String(event.defaultPrevented)}`);
				}
			});
		}
	});
	const empty = (await panTargets(page)).empty;
	await page.mouse.move(empty.x, empty.y);
	await page.mouse.down({ button: 'middle' });
	const session = await page.context().newCDPSession(page);
	const touch = [{ x: empty.x, y: empty.y + 40 }];
	await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touch });
	await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await page.mouse.up({ button: 'middle' });
	// The touch ends the click sequence, so no auxclick follows; mouseup carries the paste default.
	await expect
		.poll(() => page.evaluate((): unknown => Reflect.get(window, 'middleLog')))
		.toEqual(['mouseup true']);
});

// The chrome's screen-minus-client offset, from one trusted move over the empty stage.
const screenOffset = async (page: Page): Promise<Point> => {
	await page.evaluate(() => {
		window.addEventListener(
			'pointermove',
			(event) => {
				Object.assign(window, {
					screenOffset: { x: event.screenX - event.clientX, y: event.screenY - event.clientY },
				});
			},
			{ once: true },
		);
	});
	const empty = (await panTargets(page)).empty;
	await page.mouse.move(empty.x, empty.y);
	await expect
		.poll(() => page.evaluate((): unknown => Reflect.get(window, 'screenOffset')))
		.toBeDefined();
	return (await page.evaluate((): unknown => Reflect.get(window, 'screenOffset'))) as Point;
};

// F-435, F-436: Chromium can deliver a frame-started middle drag's release to the chrome, over
// that iframe or another one. A synthetic chrome pointerup stands in for it (the frame never sees
// it); the chrome relays it as cd:pan-release to the frame that last posted cd:pan.
test('a middle release delivered to the chrome ends the frame drag at that point, over any frame', async ({
	page,
}) => {
	await openPannableStage(page);
	const offset = await screenOffset(page);
	const pans = async (): Promise<number> =>
		(await messagesOfType({ page, frameId: 'a', type: 'cd:pan' })).length;
	for (const releaseOn of ['a', 'b'] as const) {
		const before = await frameBox(page, 'a');
		const from = (await panTargets(page)).frame;
		const pansBefore = await pans();
		await page.mouse.move(from.x, from.y);
		await page.mouse.down({ button: 'middle' });
		const dragged = { x: from.x - 40, y: from.y - 30 };
		await moveHeld({ page, from, to: dragged, steps: 4 });
		await expect.poll(pans).toBeGreaterThan(pansBefore);
		await page.evaluate(
			({ id, screenX, screenY }) => {
				document.querySelector(`[data-cd-frame-id="${id}"] iframe`)?.dispatchEvent(
					new PointerEvent('pointerup', {
						bubbles: true,
						button: 1,
						pointerId: 1,
						pointerType: 'mouse',
						screenX,
						screenY,
					}),
				);
			},
			{ id: releaseOn, screenX: from.x - 50 + offset.x, screenY: from.y - 40 + offset.y },
		);
		// The whole drag lands on the release point, 10 px past the last real move.
		await expect.poll(async () => (await frameBox(page, 'a')).x).toBeCloseTo(before.x - 50, 0);
		const released = await frameBox(page, 'a');
		expectBoxNear(released, { ...before, x: before.x - 50, y: before.y - 40 });
		// The drag is over: a later held move and the real release post nothing.
		const pansAfter = await pans();
		await moveHeld({ page, from: dragged, to: { x: from.x - 60, y: from.y - 50 }, steps: 2 });
		await page.mouse.up({ button: 'middle' });
		await nextAnimationFrame(page);
		expect(await pans()).toBe(pansAfter);
		expectBoxNear(await frameBox(page, 'a'), released);
	}
});

// F-437: synthetic, so the second pointer is exact. A touch during a chrome drag (button 0 on the
// empty stage, then the middle button) neither pans nor ends it.
test("a chrome drag ignores another pointer's move and release", async ({ page }) => {
	await openPannableStage(page);
	for (const button of [0, 1] as const) {
		const before = await frameBox(page, 'a');
		const empty = (await panTargets(page)).empty;
		await page.evaluate(
			({ x, y, button }) => {
				const viewport = document.querySelector('.viewport');
				const fire = (type: string, init: PointerEventInit): void => {
					viewport?.dispatchEvent(new PointerEvent(type, { bubbles: true, ...init }));
				};
				const mouse = { pointerId: 1, pointerType: 'mouse', buttons: button === 1 ? 4 : 1 };
				const touch = { pointerId: 2, pointerType: 'touch', buttons: 1 };
				fire('pointerdown', { ...mouse, button, clientX: x, clientY: y });
				fire('pointermove', { ...mouse, button: -1, clientX: x - 20, clientY: y - 10 });
				fire('pointerdown', { ...touch, button: 0, clientX: x + 100, clientY: y + 50 });
				fire('pointermove', { ...touch, button: -1, clientX: x + 120, clientY: y + 60 });
				fire('pointerup', { ...touch, button: 0, buttons: 0, clientX: x + 120, clientY: y + 60 });
				fire('pointermove', { ...mouse, button: -1, clientX: x - 40, clientY: y - 30 });
				fire('pointerup', { ...mouse, button, buttons: 0, clientX: x - 40, clientY: y - 30 });
			},
			{ ...empty, button },
		);
		await expect.poll(async () => (await frameBox(page, 'a')).x).toBeCloseTo(before.x - 40, 0);
		expectBoxNear(await frameBox(page, 'a'), { ...before, x: before.x - 40, y: before.y - 30 });
	}
});

// F-438: a middle drag that ends without its auxclick (pointercancel) never blocks the paste of a
// later middle press that stops before startDrag, as the rename field does.
test("a middle drag ended by pointercancel leaves a later field press's middle defaults alone", async ({
	page,
}) => {
	await openPannableStage(page);
	const empty = (await panTargets(page)).empty;
	const prevented = await page.evaluate(({ x, y }) => {
		const viewport = document.querySelector('.viewport');
		if (viewport === null) {
			return undefined;
		}
		const press = { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 1, buttons: 4 };
		viewport.dispatchEvent(new PointerEvent('pointerdown', { ...press, clientX: x, clientY: y }));
		viewport.dispatchEvent(new PointerEvent('pointercancel', { ...press, button: -1, buttons: 0 }));
		const field = document.createElement('input');
		field.addEventListener('pointerdown', (event) => {
			event.stopPropagation();
		});
		viewport.append(field);
		field.dispatchEvent(new PointerEvent('pointerdown', press));
		const mouseup = new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 1 });
		field.dispatchEvent(mouseup);
		field.remove();
		return mouseup.defaultPrevented;
	}, empty);
	expect(prevented).toBe(false);
});

// Captures the pointer on press and counts what it sees of the middle button.
const CAPTURING_PAGE = `<!doctype html><html><head><style>body{margin:0}#grab{height:600px;background:#eef}</style></head><body><div id="grab">Grab</div><script>
window.middleSeen = 0;
window.leftDowns = 0;
const grab = document.getElementById('grab');
grab.addEventListener('pointerdown', (event) => {
	grab.setPointerCapture(event.pointerId);
	if (event.button === 0) window.leftDowns += 1;
});
for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'auxclick']) {
	grab.addEventListener(type, (event) => { if (event.button === 1) window.middleSeen += 1; });
}
// Everything that carries the held middle button, counted on the way down (capture), anywhere.
window.middleHeld = {};
for (const type of ['pointermove', 'mousemove', 'pointerover', 'pointerout', 'pointerenter', 'pointerleave', 'pointerrawupdate', 'mouseover', 'mouseout', 'mouseenter', 'mouseleave']) {
	document.addEventListener(type, (event) => {
		if (event.buttons & 4) window.middleHeld[type] = (window.middleHeld[type] ?? 0) + 1;
	}, true);
}
</script></body></html>`;

test('a middle-button drag pans over an element that captures the pointer, and the design never sees the press', async ({
	page,
}) => {
	await openHarness(page, { savedView: SEEDED_VIEW });
	await postToChrome(page, canvasUpdated([frameA({ html: CAPTURING_PAGE }), frameB()]));
	await untilHeightReported(page, 'a');
	const released = await expectMiddlePan(page, (await panTargets(page)).frame);
	const design = await frameOf(page, 'a');
	expect(await design.evaluate((): unknown => Reflect.get(window, 'middleSeen'))).toBe(0);
	expect(await design.evaluate((): unknown => Reflect.get(window, 'middleHeld'))).toEqual({});
	await page.mouse.click(released.x, released.y);
	await expect.poll(() => design.evaluate((): unknown => Reflect.get(window, 'leftDowns'))).toBe(1);
	expect(await design.evaluate((): unknown => Reflect.get(window, 'middleSeen'))).toBe(0);
});

// Undo for frame moves and resizes: the Undo target follows a posted frame:place in any mode.
const historySteps = (page: Page): Promise<Record<string, unknown>[]> =>
	requestsOf(page, 'artboard:history');

// Records whether the chrome prevented each Cmd/Ctrl+Z keydown: a window capture listener added
// after the chrome's, since a step stops the key before it bubbles.
const watchUndoKeys = (page: Page): Promise<void> =>
	page.evaluate(() => {
		const log: boolean[] = [];
		Object.assign(window, { undoKeyLog: log });
		window.addEventListener(
			'keydown',
			(event) => {
				if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
					log.push(event.defaultPrevented);
				}
			},
			true,
		);
	});

const undoKeyLog = (page: Page): Promise<unknown> =>
	page.evaluate((): unknown => Reflect.get(window, 'undoKeyLog'));

const placedAnswer = (request: Record<string, unknown> | undefined, canRedo: boolean) => ({
	type: 'artboard:placed' as const,
	requestId: String(request?.requestId),
	frameId: String(request?.frameId),
	canUndo: !canRedo,
	canRedo,
});

test('Interact: after a drag Cmd/Ctrl+Z undoes that frame; with nothing to step it passes on', async ({
	page,
}) => {
	await openDraggableStage(page);
	await watchUndoKeys(page);
	await page.keyboard.press('ControlOrMeta+z');
	await startLabelDrag(page, 'b');
	await page.mouse.up();
	await expect.poll(() => framePlaces(page)).toHaveLength(1);
	await postToChrome(page, canvasUpdated([frameA(), frameB({ x: 1053, y: 21, canUndo: true })]));
	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(() => historySteps(page)).toHaveLength(1);
	expect((await historySteps(page))[0]).toMatchObject({ step: 'undo', frameId: 'b' });
	expect(await undoKeyLog(page)).toEqual([false, true]);
});

test('Edit: a handle resize, then Undo posts its step; artboard:placed ends it without a reload', async ({
	page,
}) => {
	await openSeededStage(page);
	await enterEditMode(page);
	const handle = centerOf(await boxOf(page.locator('[data-cd-frame-resize="a"]')));
	await page.mouse.move(handle.x, handle.y);
	await page.mouse.down();
	await page.mouse.move(handle.x + 100, handle.y, { steps: 10 });
	await page.mouse.up();
	await expect.poll(() => framePlaces(page)).toHaveLength(1);
	await postToChrome(page, canvasUpdated([frameA({ width: 500, canUndo: true }), frameB()]));
	const undoButton = inspector(page).getByRole('button', { name: /^Undo/ });
	const redoButton = inspector(page).getByRole('button', { name: /^Redo/ });
	await expect(undoButton).toHaveAccessibleName('Undo in Frame A');
	const loads = await loadsOf(page, 'a');
	await undoButton.click();
	await expect.poll(() => historySteps(page)).toHaveLength(1);
	const [undo] = await historySteps(page);
	expect(undo).toMatchObject({ step: 'undo', frameId: 'a' });
	await postToChrome(page, placedAnswer(undo, true));
	await expect(inspector(page).locator('p.visually-hidden')).toHaveText(/^Undone in Frame A\.\s?$/);
	await expect(redoButton).toHaveAttribute('aria-disabled', 'false');
	await redoButton.click();
	await expect.poll(() => historySteps(page)).toHaveLength(2);
	expect((await historySteps(page))[1]).toMatchObject({ step: 'redo', frameId: 'a' });
	expect(await loadsOf(page, 'a')).toBe(loads);
});

test('a moved tile undoes from Cmd/Ctrl+Z', async ({ page }) => {
	await openHarness(page, { savedView: SEEDED_VIEW });
	await postToChrome(page, canvasUpdated([frameA(), frameB({ html: '', errorMessage: 'Broken' })]));
	await untilHeightReported(page, 'a');
	const stage = await stageBox(page);
	await page.mouse.move(stage.x + 700, stage.y + 300);
	await page.mouse.wheel(0, -60);
	await expect.poll(async () => (await frameBox(page, 'a')).y).toBeCloseTo(stage.y + 60, 0);
	await startLabelDrag(page, 'b');
	await page.mouse.up();
	await expect.poll(() => framePlaces(page)).toHaveLength(1);
	await postToChrome(
		page,
		canvasUpdated([frameA(), frameB({ html: '', errorMessage: 'Broken', x: 1053, canUndo: true })]),
	);
	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(() => historySteps(page)).toHaveLength(1);
	expect((await historySteps(page))[0]).toMatchObject({ step: 'undo', frameId: 'b' });
});
