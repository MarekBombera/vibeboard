import { expect, type Locator, type Page, test } from '@playwright/test';

import { editArtboardHtml } from '../../src/disk/artboardEdit';
import { parseArtboardDocument } from '../../src/disk/commentTarget';
import { hashHtml } from '../../src/disk/hash';
import { sourceTaggedHtml } from '../../src/disk/sourceTags';
import type { PostedCanvasFrame } from '../../src/webview/hostMessages';
import {
	boxOf,
	canvasUpdated,
	centerOf,
	clickAt,
	clickChrome,
	commentButton,
	editButton,
	enterEditMode,
	frameElementBox,
	frameOf,
	inspector,
	lastPick,
	loadsOf,
	messagesOfType,
	nextAnimationFrame,
	openHarness,
	picksOf,
	postToChrome,
	requestsOf,
	untilHeightReported,
} from './harness';

// 13n2: in Edit mode a real pointer drag of the pick moves it among its siblings. The harness has
// no disk: answers are built with the real edit core and source tags, as the host builds them.

const HTML = `<!doctype html>
<html>
<head><style>body { margin: 0; font: 16px sans-serif; } .hero { padding: 8px 0; }</style></head>
<body>
  <div class="hero">
    <h1 id="title">Title</h1>
    <p id="intro">Intro text</p>
    <button id="buy">Buy</button>
  </div>
</body>
</html>
`;

const tagged = (html: string): string =>
	sourceTaggedHtml({ html, document: parseArtboardDocument(html) });

const frameWith = (html: string): PostedCanvasFrame => ({
	id: 'a',
	label: 'Shop',
	x: 0,
	y: 0,
	width: 600,
	generation: 1,
	hash: hashHtml(html),
	canUndo: false,
	canRedo: false,
	html: tagged(html),
});

const openStage = async (page: Page, html = HTML, zoom = 1): Promise<void> => {
	await openHarness(page, { savedView: { x: 0, y: 0, zoom } });
	await postToChrome(page, canvasUpdated([frameWith(html)]));
	await untilHeightReported(page, 'a');
	await enterEditMode(page);
};

const pickElement = async (page: Page, selector: string): Promise<void> => {
	const picks = (await picksOf(page, 'a')).length;
	await clickAt(page, centerOf(await frameElementBox({ page, frameId: 'a', selector })));
	await expect.poll(async () => (await picksOf(page, 'a')).length).toBeGreaterThan(picks);
};

const edits = (page: Page) => requestsOf(page, 'artboard:edit');

const dropLine = (page: Page): Locator => page.locator('.overlay .drop');

const announcement = (page: Page): Locator => inspector(page).locator('p.visually-hidden');

const heroOrder = async (page: Page): Promise<string[]> =>
	(await frameOf(page, 'a')).evaluate(() =>
		Array.from(document.querySelectorAll('.hero > *'), (element) => element.id),
	);

const sourceNumberOf = async (page: Page, selector: string): Promise<number> =>
	Number(
		await (
			await frameOf(page, 'a')
		).evaluate((wanted) => document.querySelector(wanted)?.getAttribute('data-cd-src'), selector),
	);

// Press on `from`'s centre and move in steps to `to`, keeping the button down.
const dragTo = async (page: Page, from: string, to: { x: number; y: number }): Promise<void> => {
	const start = centerOf(await frameElementBox({ page, frameId: 'a', selector: from }));
	await page.mouse.move(start.x, start.y);
	await page.mouse.down();
	await page.mouse.move(to.x, to.y, { steps: 8 });
	await nextAnimationFrame(page);
};

// A point just inside the top edge of `selector`: before it on the y axis.
const nearTop = async (page: Page, selector: string): Promise<{ x: number; y: number }> => {
	const box = await frameElementBox({ page, frameId: 'a', selector });
	return { x: box.x + box.width / 2, y: box.y + 3 };
};

// Answer the latest artboard:edit with the real rotation; wait for the reload and the re-pick.
const answerDrop = async (page: Page): Promise<string> => {
	const request = (await edits(page)).at(-1) ?? {};
	const result = editArtboardHtml({
		html: HTML,
		document: parseArtboardDocument(HTML),
		edit: {
			sourceNumber: Number(request.sourceNumber),
			field: 'move',
			tagName: String(request.tagName),
			targetNumber: Number(request.targetNumber),
			position: request.position === 'after' ? 'after' : 'before',
		},
	});
	if (!result.ok || result.movedTo === undefined) {
		throw new Error(`refused: ${result.ok ? 'no movedTo' : result.refusal}`);
	}
	const loads = await loadsOf(page, 'a');
	await postToChrome(page, {
		type: 'artboard:edited',
		requestId: String(request.requestId),
		frameId: 'a',
		hash: hashHtml(result.html),
		generation: 2,
		html: tagged(result.html),
		canUndo: true,
		canRedo: false,
		movedTo: result.movedTo,
	});
	await expect.poll(() => loadsOf(page, 'a')).toBe(loads + 1);
	await expect
		.poll(async () => {
			const pick = (await picksOf(page, 'a')).at(-1);
			return pick?.repost === false ? pick.edit?.sourceNumber : undefined;
		})
		.toBe(result.movedTo);
	return result.html;
};

test('dragging the button above the h1 shows the line on its top edge and moves it there', async ({
	page,
}) => {
	await openStage(page);
	await pickElement(page, '#buy');
	const button = await sourceNumberOf(page, '#buy');
	const h1 = await sourceNumberOf(page, '#title');
	const label = (await lastPick(page, 'a')).selector;
	expect(label).not.toBeNull();
	await dragTo(page, '#buy', await nearTop(page, '#title'));
	await expect(dropLine(page)).toBeAttached();
	const line = await boxOf(dropLine(page));
	const title = await frameElementBox({ page, frameId: 'a', selector: '#title' });
	// A 2 px line (1 px outline each side of a zero-height box) on the h1's top edge.
	expect(Math.abs(line.y + line.height / 2 - title.y)).toBeLessThanOrEqual(1.5);
	expect(Math.abs(line.x - title.x)).toBeLessThanOrEqual(1.5);
	expect(Math.abs(line.width - title.width)).toBeLessThanOrEqual(3);
	const picks = (await picksOf(page, 'a')).length;
	await page.mouse.up();
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	expect((await edits(page))[0]).toEqual({
		type: 'artboard:edit',
		requestId: expect.any(String),
		pageId: 'page-1',
		frameId: 'a',
		sourceNumber: button,
		hash: hashHtml(HTML),
		field: 'move',
		tagName: 'button',
		targetNumber: h1,
		position: 'before',
	});
	await expect(dropLine(page)).toHaveCount(0);
	// The release's click did not pick the h1 under the pointer.
	await nextAnimationFrame(page);
	expect(await picksOf(page, 'a')).toHaveLength(picks);
	await answerDrop(page);
	expect(await heroOrder(page)).toEqual(['buy', 'title', 'intro']);
	await expect(inspector(page).getByText(/› button$/u)).toBeVisible();
	await expect(announcement(page)).toHaveText(/^Moved button#buy\.\s?$/u);

	// Cmd/Ctrl+Z restores the order and re-picks the button.
	await page.locator('[data-cd-frame-id="a"] iframe').focus();
	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(async () => (await requestsOf(page, 'artboard:history')).length).toBe(1);
	const undo = (await requestsOf(page, 'artboard:history'))[0] ?? {};
	const loads = await loadsOf(page, 'a');
	await postToChrome(page, {
		type: 'artboard:edited',
		requestId: String(undo.requestId),
		frameId: 'a',
		hash: hashHtml(HTML),
		generation: 3,
		html: tagged(HTML),
		canUndo: false,
		canRedo: true,
	});
	await expect.poll(() => loadsOf(page, 'a')).toBe(loads + 1);
	await expect.poll(async () => (await lastPick(page, 'a')).edit?.sourceNumber).toBe(button);
	expect(await heroOrder(page)).toEqual(['title', 'intro', 'buy']);
	await expect(inspector(page).getByText(/› button$/u)).toBeVisible();
});

test('at 25 % zoom dragging the button above the h1 saves the new order', async ({ page }) => {
	await openStage(page, HTML, 0.25);
	await pickElement(page, '#buy');
	const sourceNumber = await sourceNumberOf(page, '#buy');
	const targetNumber = await sourceNumberOf(page, '#title');
	await dragTo(page, '#buy', await nearTop(page, '#title'));
	await expect(dropLine(page)).toBeAttached();
	await page.mouse.up();
	await expect
		.poll(() => edits(page))
		.toMatchObject([{ field: 'move', sourceNumber, targetNumber, position: 'before' }]);
	await answerDrop(page);
	expect(await heroOrder(page)).toEqual(['buy', 'title', 'intro']);
});

test('at 25 % zoom a press moving 2 screen px picks as a click: no indicator, no request', async ({
	page,
}) => {
	await openStage(page, HTML, 0.25);
	await pickElement(page, '#buy');
	const start = centerOf(await frameElementBox({ page, frameId: 'a', selector: '#buy' }));
	const picks = (await picksOf(page, 'a')).length;
	await page.mouse.move(start.x, start.y);
	await page.mouse.down();
	await page.mouse.move(start.x, start.y + 2, { steps: 2 });
	await page.mouse.up();
	// Not swallowed as a drop: the click picks again.
	await expect.poll(async () => (await picksOf(page, 'a')).length).toBeGreaterThan(picks);
	await nextAnimationFrame(page);
	expect(await messagesOfType({ page, frameId: 'a', type: 'cd:drop-indicator' })).toHaveLength(0);
	expect(await edits(page)).toHaveLength(0);
});

test('at 25 % zoom a 10 screen px drag still shows the indicator', async ({ page }) => {
	await openStage(page, HTML, 0.25);
	await pickElement(page, '#buy');
	const start = centerOf(await frameElementBox({ page, frameId: 'a', selector: '#buy' }));
	await page.mouse.move(start.x, start.y);
	await page.mouse.down();
	await page.mouse.move(start.x, start.y - 10, { steps: 4 });
	await nextAnimationFrame(page);
	await expect(dropLine(page)).toBeAttached();
	await page.keyboard.press('Escape');
	await page.mouse.up();
});

test('Escape mid-drag hides the line and posts nothing; ↓ mid-drag does not step the pick', async ({
	page,
}) => {
	await openStage(page);
	await pickElement(page, '#buy');
	await dragTo(page, '#buy', await nearTop(page, '#title'));
	await expect(dropLine(page)).toBeAttached();
	const picks = (await picksOf(page, 'a')).length;
	await page.keyboard.press('ArrowDown');
	await nextAnimationFrame(page);
	expect(await picksOf(page, 'a')).toHaveLength(picks);
	await expect(dropLine(page)).toBeAttached();
	await page.keyboard.press('Escape');
	await expect(dropLine(page)).toHaveCount(0);
	await page.mouse.up();
	await nextAnimationFrame(page);
	expect(await edits(page)).toHaveLength(0);
	await expect(inspector(page).getByText(/› button$/u)).toBeVisible();
});

// F-480: a release over the chrome never reaches the frame; the chrome's cd:drop-release ends the
// drag there (its last cd:drop-indicator clears the line) and nothing drops.
const releaseOverChrome = async (page: Page): Promise<void> => {
	const { x, y } = centerOf(await boxOf(editButton(page)));
	await page.mouse.move(x, y, { steps: 8 });
	await page.mouse.up();
};

const lastIndicator = async (page: Page): Promise<Record<string, unknown> | undefined> =>
	(await messagesOfType({ page, frameId: 'a', type: 'cd:drop-indicator' })).at(-1);

test('a drag released over the chrome ends in the frame and posts nothing', async ({ page }) => {
	await openStage(page);
	await pickElement(page, '#buy');
	await dragTo(page, '#buy', await nearTop(page, '#title'));
	await expect(dropLine(page)).toBeAttached();
	expect((await lastIndicator(page))?.rect).not.toBeNull();
	await releaseOverChrome(page);
	await expect.poll(async () => (await lastIndicator(page))?.rect).toBeNull();
	await expect(dropLine(page)).toHaveCount(0);
	expect(await edits(page)).toHaveLength(0);
});

// F-481: a release over another frame reaches only that frame. The other frame's hover makes the
// chrome end the drag (line gone), so a later press there dragged back into the first frame and
// released drops nothing.
const otherFrame = (html: string): PostedCanvasFrame => ({
	...frameWith(html),
	id: 'b',
	label: 'Other',
	x: 480,
	width: 400,
});

// Frames `a` and `b` side by side, Edit mode, `#buy` in `a` picked.
const openTwoFrames = async (page: Page, otherHtml = HTML): Promise<void> => {
	await openHarness(page, { savedView: { x: 0, y: 0, zoom: 1 } });
	await postToChrome(
		page,
		canvasUpdated([{ ...frameWith(HTML), width: 400 }, otherFrame(otherHtml)]),
	);
	await untilHeightReported(page, 'a');
	await untilHeightReported(page, 'b');
	await enterEditMode(page);
	await pickElement(page, '#buy');
};

const otherCenter = async (page: Page, selector: string): Promise<{ x: number; y: number }> =>
	centerOf(await frameElementBox({ page, frameId: 'b', selector }));

test('a drag released over another frame ends, and a gesture begun there drops nothing', async ({
	page,
}) => {
	await openTwoFrames(page);
	await dragTo(page, '#buy', await nearTop(page, '#title'));
	await expect(dropLine(page)).toBeAttached();
	const other = centerOf(await frameElementBox({ page, frameId: 'b', selector: '#intro' }));
	await page.mouse.move(other.x, other.y, { steps: 12 });
	await page.mouse.up();
	await expect.poll(async () => (await lastIndicator(page))?.rect).toBeNull();
	await expect(dropLine(page)).toHaveCount(0);
	await page.mouse.down();
	await page.mouse.move((await nearTop(page, '#intro')).x, (await nearTop(page, '#intro')).y, {
		steps: 12,
	});
	await nextAnimationFrame(page);
	await page.mouse.up();
	await nextAnimationFrame(page);
	await nextAnimationFrame(page);
	expect(await edits(page)).toHaveLength(0);
});

// F-488: `b`'s own press left it with the button down, so `b` still remembers that hover. A drag
// from `a` entering `b` over the same element must still make `b` post, which ends the drag.
test('a drag entering a frame its own gesture left with the button down still ends', async ({
	page,
}) => {
	await openTwoFrames(page);
	const other = await otherCenter(page, '#intro');
	await page.mouse.move(other.x, other.y, { steps: 4 });
	await page.mouse.down();
	// One step each way: `b`'s last hover and the drag's entry are the same element.
	const away = await nearTop(page, '#title');
	await page.mouse.move(away.x, away.y, { steps: 1 });
	await page.mouse.up();
	await dragTo(page, '#buy', await nearTop(page, '#title'));
	await expect(dropLine(page)).toBeAttached();
	await page.mouse.move(other.x, other.y, { steps: 1 });
	await nextAnimationFrame(page);
	await expect(dropLine(page)).toHaveCount(0);
	await page.mouse.up();
});

// F-489: after the F-481 gesture `b` keeps a stale hover; its own scroll during a later drag in
// `a` must not re-post it (the chrome would end that drag).
test('a frame scrolling itself does not end a drag in another frame', async ({ page }) => {
	await openTwoFrames(
		page,
		HTML.replace(
			'<p id="intro">Intro text</p>',
			'<div id="scroller" style="height: 60px; overflow: auto"><p id="intro">Intro text</p><div style="height: 400px"></div></div>',
		),
	);
	await dragTo(page, '#buy', await nearTop(page, '#title'));
	const other = await otherCenter(page, '#intro');
	await page.mouse.move(other.x, other.y, { steps: 12 });
	await page.mouse.up();
	await page.mouse.down();
	// One step: `b`'s stale hover is the scrolled `#intro`.
	const away = await nearTop(page, '#title');
	await page.mouse.move(away.x, away.y, { steps: 1 });
	await page.mouse.up();
	await dragTo(page, '#buy', await nearTop(page, '#title'));
	await expect(dropLine(page)).toBeAttached();
	// Two of `b`'s frames: the scroll event, then the batched re-post.
	await (
		await frameOf(page, 'b')
	).evaluate(async () => {
		document.querySelector('#scroller')?.scrollBy(0, 40);
		await new Promise((resolve) => {
			requestAnimationFrame(() => requestAnimationFrame(resolve));
		});
	});
	await nextAnimationFrame(page);
	await nextAnimationFrame(page);
	await expect(dropLine(page)).toBeAttached();
	await page.mouse.up();
});

// F-469: a drag that ended without a click leaves no swallow for a later keyboard click.
test('after a drag ended by Escape, Interact lets a keyboard click reach the design', async ({
	page,
}) => {
	await openStage(
		page,
		HTML.replace(
			'</body>',
			"<script>document.querySelector('#buy').addEventListener('click', () => { document.title = 'bought'; });</script>\n</body>",
		),
	);
	await pickElement(page, '#buy');
	await dragTo(page, '#buy', await nearTop(page, '#title'));
	await page.keyboard.press('Escape');
	await releaseOverChrome(page);
	await clickChrome(page.getByRole('button', { name: 'Interact', exact: true }));
	const frame = await frameOf(page, 'a');
	await frame.focus('#buy');
	await page.keyboard.press('Enter');
	await expect.poll(() => frame.title()).toBe('bought');
});

// F-479, F-415: the drop acts on the pick it started from. No real input changes the pick mid-drag
// (the frame swallows every key), and a design's forged window pick changes nothing, so the drop
// still moves the dragged element.
test('a forged pick during a drag is ignored and the drop moves the dragged element', async ({
	page,
}) => {
	await openStage(page);
	await pickElement(page, '#buy');
	const button = await sourceNumberOf(page, '#buy');
	const forged = {
		...(await lastPick(page, 'a')),
		selector: '#title',
		tagName: 'h1',
		edit: {
			...(await lastPick(page, 'a')).edit,
			sourceNumber: await sourceNumberOf(page, '#title'),
		},
	};
	await dragTo(page, '#buy', await nearTop(page, '#intro'));
	await expect(dropLine(page)).toBeAttached();
	const picks = (await picksOf(page, 'a')).length;
	await (await frameOf(page, 'a')).evaluate((pick) => parent.postMessage(pick, '*'), forged);
	await expect.poll(async () => (await picksOf(page, 'a')).length).toBe(picks + 1);
	await nextAnimationFrame(page);
	await expect(inspector(page).getByText(/› button$/u)).toBeVisible();
	await page.mouse.up();
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	expect((await edits(page))[0]?.sourceNumber).toBe(button);
});

test('a drag released over its own slot posts nothing', async ({ page }) => {
	await openStage(page);
	await pickElement(page, '#intro');
	const box = await frameElementBox({ page, frameId: 'a', selector: '#intro' });
	await dragTo(page, '#intro', { x: box.x + box.width / 2 + 30, y: box.y + box.height / 2 + 2 });
	await expect(dropLine(page)).toHaveCount(0);
	await page.mouse.up();
	await nextAnimationFrame(page);
	expect(await edits(page)).toHaveLength(0);
});

test('a row-reverse hero refuses the drag with the copy and posts nothing', async ({ page }) => {
	const reversed = HTML.replace(
		'.hero { padding: 8px 0; }',
		'.hero { display: flex; flex-direction: row-reverse; gap: 16px; }',
	);
	await openStage(page, reversed);
	await pickElement(page, '#buy');
	await dragTo(
		page,
		'#buy',
		centerOf(await frameElementBox({ page, frameId: 'a', selector: '#title' })),
	);
	await expect(
		inspector(page).getByText(
			"This element's place is set by its CSS, so it cannot be dragged. Use Move earlier or Move later.",
		),
	).toBeVisible();
	await expect(dropLine(page)).toHaveCount(0);
	await page.mouse.up();
	await nextAnimationFrame(page);
	expect(await edits(page)).toHaveLength(0);
});

test('a sibling past visible text is never offered', async ({ page }) => {
	const split = HTML.replace(
		'<h1 id="title">Title</h1>',
		'<h1 id="title">Title</h1>\n    Loose text',
	);
	await openStage(page, split);
	await pickElement(page, '#buy');
	await dragTo(page, '#buy', await nearTop(page, '#title'));
	await expect(dropLine(page)).toBeAttached();
	const line = await boxOf(dropLine(page));
	const intro = await frameElementBox({ page, frameId: 'a', selector: '#intro' });
	// The line sits on the p (the nearest offered sibling), never at the h1.
	expect(Math.abs(line.y + line.height / 2 - intro.y)).toBeLessThanOrEqual(1.5);
	await page.mouse.up();
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	expect((await edits(page))[0]).toMatchObject({
		targetNumber: await sourceNumberOf(page, '#intro'),
		position: 'before',
	});
});

// Once the user's click has focused the frame, the design forges window cd:drop messages for the
// button onto the h1, and a line.
const FORGING_HTML = HTML.replace(
	'</body>',
	`<script>
const forge = () => {
	const number = (selector) => Number(document.querySelector(selector).getAttribute('data-cd-src'));
	let sent = 0;
	const timer = setInterval(() => {
		parent.postMessage({ type: 'cd:drop', sourceNumber: number('#buy'), targetNumber: number('#title'), position: 'before' }, '*');
		sent += 1;
		if (sent === 20) { clearInterval(timer); document.title = 'forged'; }
	}, 50);
};
const waitForFocus = setInterval(() => { if (document.hasFocus()) { clearInterval(waitForFocus); forge(); } }, 20);
</script>
</body>`,
);

test('a design script that posts a window cd:drop posts no artboard:edit', async ({ page }) => {
	await openStage(page, FORGING_HTML);
	await pickElement(page, '#buy');
	await expect.poll(async () => (await frameOf(page, 'a')).title()).toBe('forged');
	expect(await edits(page)).toHaveLength(0);
});

test('a drag in Comment mode posts nothing', async ({ page }) => {
	await openStage(page);
	await clickChrome(commentButton(page));
	await expect(commentButton(page)).toHaveAttribute('aria-pressed', 'true');
	await pickElement(page, '#buy');
	await page.keyboard.press('Escape');
	await dragTo(page, '#buy', await nearTop(page, '#title'));
	await page.mouse.up();
	await nextAnimationFrame(page);
	expect(await messagesOfType({ page, frameId: 'a', type: 'cd:drop-indicator' })).toHaveLength(0);
	await expect(dropLine(page)).toHaveCount(0);
	expect(await edits(page)).toHaveLength(0);
});
