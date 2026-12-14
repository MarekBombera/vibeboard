import { expect, type Locator, type Page, test } from '@playwright/test';

import { editArtboardHtml } from '../../src/disk/artboardEdit';
import { parseArtboardDocument } from '../../src/disk/commentTarget';
import { hashHtml } from '../../src/disk/hash';
import { sourceTaggedHtml } from '../../src/disk/sourceTags';
import type { HostMessage, PostedCanvasFrame } from '../../src/webview/hostMessages';
import { shortcutTitle } from '../../src/webview/shortcuts';
import {
	canvasUpdated,
	centerOf,
	clickAt,
	enterEditMode,
	frameElementBox,
	frameOf,
	inspector,
	lastPick,
	loadsOf,
	nextAnimationFrame,
	openHarness,
	picksOf,
	postToChrome,
	requestsOf,
	stopLabel,
	untilHeightReported,
} from './harness';

// 13n1: Edit mode moves the selected element past its adjacent element sibling. The harness has
// no disk: answers are built with the real edit core and source tags, as the host builds them.

const HTML = `<!doctype html>
<html>
<head><style>body { margin: 0; font: 16px sans-serif; } #scroller { height: 300px; overflow: auto; } .spacer { height: 1200px; }</style></head>
<body>
  <div id="scroller">
    <div class="hero">
      <h1 id="title">Title</h1>
      <p id="intro">Intro text</p>
      <button id="buy">Buy</button>
    </div>
    <div class="spacer"></div>
  </div>
</body>
</html>
`;

const BASE_HASH = hashHtml(HTML);

const tagged = (html: string): string =>
	sourceTaggedHtml({ html, document: parseArtboardDocument(html) });

const FRAME: PostedCanvasFrame = {
	id: 'a',
	label: 'Shop',
	x: 0,
	y: 0,
	width: 600,
	generation: 1,
	hash: BASE_HASH,
	canUndo: false,
	canRedo: false,
	html: tagged(HTML),
};

const openStage = async (page: Page, frames: PostedCanvasFrame[] = [FRAME]): Promise<void> => {
	await openHarness(page, { savedView: { x: 0, y: 0, zoom: 1 } });
	await postToChrome(page, canvasUpdated(frames));
	for (const frame of frames) {
		await untilHeightReported(page, frame.id);
	}
	await enterEditMode(page);
};

const iframe = (page: Page): Locator => page.locator('[data-cd-frame-id="a"] iframe');

const pickElement = async (page: Page, selector: string, frameId = 'a'): Promise<void> => {
	const picks = (await picksOf(page, frameId)).length;
	await clickAt(page, centerOf(await frameElementBox({ page, frameId, selector })));
	await expect.poll(async () => (await picksOf(page, frameId)).length).toBeGreaterThan(picks);
};

const edits = (page: Page) => requestsOf(page, 'artboard:edit');

const announcement = (page: Page): Locator => inspector(page).locator('p.visually-hidden');

const iframeHasFocus = (page: Page): Promise<boolean> =>
	page.evaluate(
		() =>
			document.activeElement?.closest('[data-cd-frame-id="a"]') != null &&
			document.activeElement.tagName === 'IFRAME',
	);

// The ids of the hero's children, in document order.
const heroOrder = async (page: Page): Promise<string[]> =>
	(await frameOf(page, 'a')).evaluate(() =>
		Array.from(document.querySelectorAll('.hero > *'), (element) => element.id),
	);

// The host's answer to the latest artboard:edit: the real swap, tagged, with movedTo.
const moveAnswer = async (
	page: Page,
	{ base = HTML, generation = 2 }: { base?: string; generation?: number } = {},
): Promise<{ message: HostMessage; html: string; movedTo: number }> => {
	const request = (await edits(page)).at(-1) ?? {};
	const result = editArtboardHtml({
		html: base,
		document: parseArtboardDocument(base),
		edit: {
			sourceNumber: Number(request.sourceNumber),
			field: 'move',
			tagName: String(request.tagName),
			direction: request.direction === 'earlier' ? 'earlier' : 'later',
		},
	});
	if (!result.ok || result.movedTo === undefined) {
		throw new Error(`refused: ${result.ok ? 'no movedTo' : result.refusal}`);
	}
	const message: HostMessage = {
		type: 'artboard:edited',
		requestId: String(request.requestId),
		frameId: 'a',
		hash: hashHtml(result.html),
		generation,
		html: tagged(result.html),
		canUndo: true,
		canRedo: false,
		movedTo: result.movedTo,
	};
	return { message, html: result.html, movedTo: result.movedTo };
};

const answerMove = async (
	page: Page,
	answer: { base?: string; generation?: number } = {},
): Promise<{ html: string; movedTo: number }> => {
	const { message, html, movedTo } = await moveAnswer(page, answer);
	await postToChrome(page, message);
	return { html, movedTo };
};

// Answer the latest move, then wait for the reload and the re-pick at its new number.
const answerAndRepick = async (
	page: Page,
	answer: { base?: string; generation?: number } = {},
): Promise<string> => {
	const loads = await loadsOf(page, 'a');
	const { html, movedTo } = await answerMove(page, answer);
	await expect.poll(() => loadsOf(page, 'a')).toBe(loads + 1);
	await expect
		.poll(async () => {
			const pick = (await picksOf(page, 'a')).at(-1);
			return pick?.repost === false ? pick.edit?.sourceNumber : undefined;
		})
		.toBe(movedTo);
	return html;
};

test('Alt+↑ in the frame moves the picked p earlier; it stays picked and the frame keeps focus', async ({
	page,
}) => {
	await openStage(page);
	await pickElement(page, '#intro');
	const pick = await lastPick(page, 'a');
	// Plain ↓ still steps the pick (no child here: it stays), and posts no edit.
	await page.keyboard.press('ArrowDown');
	await nextAnimationFrame(page);
	expect(await edits(page)).toHaveLength(0);
	await page.keyboard.press('Alt+ArrowUp');
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	expect((await edits(page))[0]).toEqual({
		type: 'artboard:edit',
		requestId: expect.any(String),
		pageId: 'page-1',
		frameId: 'a',
		sourceNumber: pick.edit?.sourceNumber,
		hash: BASE_HASH,
		field: 'move',
		tagName: 'p',
		direction: 'earlier',
	});
	await answerAndRepick(page);
	expect(await heroOrder(page)).toEqual(['intro', 'title', 'buy']);
	await expect(inspector(page).getByText(/› p$/u)).toBeVisible();
	await expect(announcement(page)).toHaveText(/^Moved p#intro earlier\.\s?$/u);
	expect(await iframeHasFocus(page)).toBe(true);
});

test('two Alt+↓ presses with no mouse move the h1 to the end; a third still posts a move', async ({
	page,
}) => {
	await openStage(page);
	await pickElement(page, '#title');
	await page.keyboard.press('Alt+ArrowDown');
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	const once = await answerAndRepick(page);
	await page.keyboard.press('Alt+ArrowDown');
	await expect.poll(async () => (await edits(page)).length).toBe(2);
	await answerAndRepick(page, { base: once, generation: 3 });
	expect(await heroOrder(page)).toEqual(['intro', 'buy', 'title']);
	await page.keyboard.press('Alt+ArrowDown');
	await expect.poll(async () => (await edits(page)).length).toBe(3);
	expect((await edits(page)).at(-1)).toMatchObject({ field: 'move', direction: 'later' });
});

test('an Alt+↓ while a move is in flight posts nothing more', async ({ page }) => {
	await openStage(page);
	await pickElement(page, '#title');
	await page.keyboard.press('Alt+ArrowDown');
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	await page.keyboard.press('Alt+ArrowDown');
	await page.keyboard.press('Alt+ArrowUp');
	await nextAnimationFrame(page);
	expect(await edits(page)).toHaveLength(1);
});

test('Alt+↑ on the first child shows the no-sibling copy and keeps the pick', async ({ page }) => {
	await openStage(page);
	await pickElement(page, '#title');
	await page.keyboard.press('Alt+ArrowUp');
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	const request = (await edits(page))[0] ?? {};
	const loads = await loadsOf(page, 'a');
	await postToChrome(page, {
		type: 'ui:error',
		requestId: String(request.requestId),
		message: 'There is no element to move past in that direction.',
	});
	await expect(
		inspector(page).getByText('There is no element to move past in that direction.'),
	).toBeVisible();
	await expect(inspector(page).getByText(/› h1$/u)).toBeVisible();
	await nextAnimationFrame(page);
	expect(await loadsOf(page, 'a')).toBe(loads);
});

// Identical siblings: moving the first twin later writes the same bytes.
const TWINS = HTML.replace(
	'<h1 id="title">Title</h1>',
	'<p class="twin">Same</p>\n      <p class="twin">Same</p>',
);

test('a same-bytes answer reloads nothing and moves the pick to the twin; a later undo re-picks nothing', async ({
	page,
}) => {
	await openStage(page, [{ ...FRAME, hash: hashHtml(TWINS), html: tagged(TWINS) }]);
	await pickElement(page, '.twin');
	const first = (await lastPick(page, 'a')).edit?.sourceNumber;
	await page.keyboard.press('Alt+ArrowDown');
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	const loads = await loadsOf(page, 'a');
	const { html, movedTo } = await answerMove(page, { base: TWINS, generation: 1 });
	expect(html).toBe(TWINS);
	expect(movedTo).toBe(Number(first) + 1);
	await expect(announcement(page)).toHaveText(/^Moved p later\.\s?$/u);
	// The pick follows to the second twin, so the next press moves on past it.
	await expect
		.poll(async () => {
			const pick = (await picksOf(page, 'a')).at(-1);
			return pick?.repost === false ? pick.edit?.sourceNumber : undefined;
		})
		.toBe(movedTo);
	await expect(inspector(page).getByText(/› p$/u)).toBeVisible();
	expect(await loadsOf(page, 'a')).toBe(loads);

	// Undo (of an earlier edit): reloads, and no move re-pick follows.
	await iframe(page).focus();
	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(async () => (await requestsOf(page, 'artboard:history')).length).toBe(1);
	const undo = (await requestsOf(page, 'artboard:history'))[0] ?? {};
	const older = TWINS.replace('Intro text', 'Older text');
	await postToChrome(page, {
		type: 'artboard:edited',
		requestId: String(undo.requestId),
		frameId: 'a',
		hash: hashHtml(older),
		generation: 2,
		html: tagged(older),
		canUndo: false,
		canRedo: true,
	});
	await expect.poll(() => loadsOf(page, 'a')).toBe(loads + 1);
	await untilHeightReported(page, 'a');
	const picks = (await picksOf(page, 'a')).length;
	await nextAnimationFrame(page);
	await nextAnimationFrame(page);
	expect(await picksOf(page, 'a')).toHaveLength(picks);
	await expect(inspector(page).getByText('No element selected')).toBeVisible();
});

test('a pick in the same frame made while the move is in flight is gone after the answer', async ({
	page,
}) => {
	await openStage(page);
	await pickElement(page, '#title');
	await page.keyboard.press('Alt+ArrowDown');
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	await pickElement(page, '#buy');
	await expect(inspector(page).getByText(/› button$/u)).toBeVisible();
	const loads = await loadsOf(page, 'a');
	const { message } = await moveAnswer(page);
	// Read in the answer's own task: cleared before the reload's cd:ready could drop it, since its
	// number is stale in the new document.
	const inspectorAtAnswer = await page.evaluate(async (answer) => {
		await new Promise<void>((resolve) => {
			const handled = (event: MessageEvent): void => {
				if (event.source === window) {
					window.removeEventListener('message', handled);
					resolve();
				}
			};
			window.addEventListener('message', handled);
			window.postMessage(answer, '*');
		});
		await Promise.resolve();
		return document.querySelector('[data-cd-inspector]')?.textContent ?? '';
	}, message);
	expect(inspectorAtAnswer).toContain('No element selected');
	await expect.poll(() => loadsOf(page, 'a')).toBe(loads + 1);
	await untilHeightReported(page, 'a');
	await iframe(page).focus();
	await page.keyboard.press('Alt+ArrowDown');
	await nextAnimationFrame(page);
	expect(await edits(page)).toHaveLength(1);
	await expect(inspector(page).getByText('No element selected')).toBeVisible();
});

test('a pick in another frame made while the move is in flight is still the pick after it', async ({
	page,
}) => {
	await openStage(page, [FRAME, { ...FRAME, id: 'b', label: 'Other', x: 700 }]);
	await pickElement(page, '#title');
	await page.keyboard.press('Alt+ArrowDown');
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	await pickElement(page, '#buy', 'b');
	const loads = await loadsOf(page, 'a');
	await answerMove(page);
	await expect.poll(() => loadsOf(page, 'a')).toBe(loads + 1);
	await untilHeightReported(page, 'a');
	await nextAnimationFrame(page);
	await expect(inspector(page).getByText(/^Other › button$/u)).toBeVisible();
	expect((await lastPick(page, 'b')).tagName).toBe('button');
});

test('the inspector Move later button moves the pick; focus stays on the button', async ({
	page,
}) => {
	await openStage(page);
	await pickElement(page, '#intro');
	const button = inspector(page).getByRole('button', { name: 'Move later' });
	await expect(button).toHaveAttribute('aria-keyshortcuts', 'Alt+ArrowDown');
	await clickAt(
		page,
		centerOf((await button.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }),
	);
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	expect((await edits(page))[0]).toMatchObject({ field: 'move', tagName: 'p', direction: 'later' });
	await answerAndRepick(page);
	expect(await heroOrder(page)).toEqual(['title', 'buy', 'intro']);
	await expect(button).toBeFocused();
});

test('Alt+↓ on the stop with an Edit pick moves it; no pick posts nothing', async ({ page }) => {
	await openStage(page);
	await stopLabel(page).focus();
	await page.keyboard.press('Alt+ArrowDown');
	await nextAnimationFrame(page);
	expect(await edits(page)).toHaveLength(0);
	await pickElement(page, '#title');
	await stopLabel(page).focus();
	await page.keyboard.press('Alt+ArrowDown');
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	expect((await edits(page))[0]).toMatchObject({
		field: 'move',
		tagName: 'h1',
		direction: 'later',
	});
	await answerAndRepick(page);
	await expect(stopLabel(page)).toBeFocused();
});

test('Alt+↓ with focus in an inspector field posts nothing', async ({ page }) => {
	await openStage(page);
	await pickElement(page, '#title');
	await inspector(page).locator('[data-cd-field="text"]').focus();
	await page.keyboard.press('Alt+ArrowDown');
	await nextAnimationFrame(page);
	expect(await edits(page)).toHaveLength(0);
});

test('Cmd/Ctrl+Z after a move restores the order and re-picks the element', async ({ page }) => {
	await openStage(page);
	await pickElement(page, '#intro');
	const before = (await lastPick(page, 'a')).edit?.sourceNumber;
	await page.keyboard.press('Alt+ArrowDown');
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	const moved = await answerAndRepick(page);
	await iframe(page).focus();
	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(async () => (await requestsOf(page, 'artboard:history')).length).toBe(1);
	const undo = (await requestsOf(page, 'artboard:history'))[0] ?? {};
	const loads = await loadsOf(page, 'a');
	await postToChrome(page, {
		type: 'artboard:edited',
		requestId: String(undo.requestId),
		frameId: 'a',
		hash: BASE_HASH,
		generation: 3,
		html: FRAME.html,
		canUndo: false,
		canRedo: true,
	});
	expect(hashHtml(moved)).not.toBe(BASE_HASH);
	await expect.poll(() => loadsOf(page, 'a')).toBe(loads + 1);
	await expect.poll(async () => (await lastPick(page, 'a')).edit?.sourceNumber).toBe(before);
	expect(await heroOrder(page)).toEqual(['title', 'intro', 'buy']);
	await expect(inspector(page).getByText(/› p$/u)).toBeVisible();
});

test('a held Alt+↓ sends one move and never scrolls the frame', async ({ page }) => {
	await openStage(page);
	await pickElement(page, '#title');
	const scrollTop = () =>
		frameOf(page, 'a').then((frame) =>
			frame.evaluate(() => document.querySelector('#scroller')?.scrollTop ?? -1),
		);
	expect(await scrollTop()).toBe(0);
	await page.keyboard.down('Alt');
	for (let press = 0; press < 5; press += 1) {
		await page.keyboard.down('ArrowDown');
	}
	await page.keyboard.up('ArrowDown');
	await page.keyboard.up('Alt');
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	await nextAnimationFrame(page);
	expect(await edits(page)).toHaveLength(1);
	expect(await scrollTop()).toBe(0);
});

// Once the user's click has focused the frame, the design forges for 2 s: a window cd:key move
// and synthetic Alt+↓ keydowns.
const FORGING_HTML = HTML.replace(
	'</body>',
	`<script>
const forge = () => {
	let sent = 0;
	const timer = setInterval(() => {
		parent.postMessage({ type: 'cd:key', key: 'element-move-later' }, '*');
		parent.postMessage({ type: 'cd:key', key: 'element-move-earlier' }, '*');
		dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
		sent += 1;
		if (sent === 20) { clearInterval(timer); document.title = 'forged'; }
	}, 100);
};
const waitForFocus = setInterval(() => { if (document.hasFocus()) { clearInterval(waitForFocus); forge(); } }, 20);
</script>
</body>`,
);

test('a design script cannot forge a move, even right after a real click', async ({ page }) => {
	await openStage(page, [{ ...FRAME, hash: hashHtml(FORGING_HTML), html: tagged(FORGING_HTML) }]);
	await pickElement(page, '#title');
	await expect.poll(async () => (await frameOf(page, 'a')).title()).toBe('forged');
	expect(await edits(page)).toHaveLength(0);
	// Control: a real Alt+↓ in the same frame moves, over the load's own port.
	await pickElement(page, '#title');
	await page.keyboard.press('Alt+ArrowDown');
	await expect.poll(async () => (await edits(page)).length).toBe(1);
});

// 15a: the move buttons' delayed tooltip. The clock is paused only once the page is set up, so the
// 500 ms is exact and the frames load on real time.
const moveButton = (page: Page, name: 'Move earlier' | 'Move later'): Locator =>
	inspector(page).getByRole('button', { name });

const shownTooltip = (page: Page): Locator => page.locator('[data-cd-tooltip]:popover-open');

const openWithPick = async (page: Page): Promise<void> => {
	await page.clock.install();
	await openStage(page);
	await pickElement(page, '#intro');
};

const pauseClock = async (page: Page): Promise<void> => {
	await page.clock.pauseAt(Date.now() + 60_000);
};

const pointAt = async (page: Page, name: 'Move earlier' | 'Move later'): Promise<void> => {
	const box = await moveButton(page, name).boundingBox();
	if (box === null) {
		throw new Error(`no box for ${name}`);
	}
	const { x, y } = centerOf(box);
	await page.mouse.move(x, y);
};

const tooltipText = async (page: Page): Promise<string> => {
	const mac = await page.evaluate(() => /Mac/.test(navigator.userAgent));
	return shortcutTitle('Move earlier', 'element-move-earlier', mac ? 'mac' : 'other');
};

test('a move button shows its tooltip after 500 ms of hover and hides it on leave', async ({
	page,
}) => {
	await openWithPick(page);
	const text = await tooltipText(page);
	await expect(moveButton(page, 'Move earlier')).not.toHaveAttribute('title');
	await expect(moveButton(page, 'Move later')).not.toHaveAttribute('title');
	await expect(moveButton(page, 'Move earlier')).toHaveAttribute(
		'aria-keyshortcuts',
		'Alt+ArrowUp',
	);
	await pauseClock(page);
	await pointAt(page, 'Move earlier');
	await page.clock.runFor(499);
	await expect(shownTooltip(page)).toHaveCount(0);
	await page.clock.runFor(1);
	await expect(shownTooltip(page)).toHaveText(text);
	await page.mouse.move(0, 0);
	await expect(shownTooltip(page)).toHaveCount(0);
});

test('a pointer that only passes over a move button shows no tooltip', async ({ page }) => {
	await openWithPick(page);
	await pauseClock(page);
	await pointAt(page, 'Move earlier');
	await page.clock.runFor(300);
	await pointAt(page, 'Move later');
	await page.clock.runFor(300);
	await page.mouse.move(0, 0);
	await page.clock.runFor(1000);
	await expect(shownTooltip(page)).toHaveCount(0);
});

test('pointerdown hides the tooltip until the pointer comes back', async ({ page }) => {
	await openWithPick(page);
	await pauseClock(page);
	await pointAt(page, 'Move earlier');
	await page.clock.runFor(500);
	await expect(shownTooltip(page)).toHaveCount(1);
	await page.mouse.down();
	await expect(shownTooltip(page)).toHaveCount(0);
	await page.clock.runFor(1000);
	await expect(shownTooltip(page)).toHaveCount(0);
	await page.mouse.up();
});

test('keyboard focus shows the tooltip after 500 ms; blur hides it', async ({ page }) => {
	await openWithPick(page);
	await stopLabel(page).focus();
	await pauseClock(page);
	// A key press first, so the programmatic focus counts as keyboard focus.
	await page.keyboard.press('Shift');
	await moveButton(page, 'Move later').focus();
	await page.clock.runFor(500);
	await expect(shownTooltip(page)).toHaveCount(1);
	await moveButton(page, 'Move later').blur();
	await expect(shownTooltip(page)).toHaveCount(0);
});

test('a disabled move button still shows its tooltip', async ({ page }) => {
	await page.clock.install();
	await openStage(page);
	await expect(moveButton(page, 'Move earlier')).toHaveAttribute('aria-disabled', 'true');
	await pauseClock(page);
	await pointAt(page, 'Move earlier');
	await page.clock.runFor(500);
	await expect(shownTooltip(page)).toHaveText(await tooltipText(page));
});

test('focus moving into a frame hides a hovered tooltip', async ({ page }) => {
	await openWithPick(page);
	await stopLabel(page).focus();
	await pauseClock(page);
	await pointAt(page, 'Move earlier');
	await page.clock.runFor(500);
	await expect(shownTooltip(page)).toHaveCount(1);
	await iframe(page).focus();
	await expect(shownTooltip(page)).toHaveCount(0);
});

test('one Escape hides a hovered tooltip and still deselects', async ({ page }) => {
	await openWithPick(page);
	await stopLabel(page).focus();
	await pauseClock(page);
	await pointAt(page, 'Move earlier');
	await page.clock.runFor(500);
	await expect(shownTooltip(page)).toHaveCount(1);
	await page.keyboard.press('Escape');
	await expect(shownTooltip(page)).toHaveCount(0);
	await expect(moveButton(page, 'Move earlier')).toHaveAttribute('aria-disabled', 'true');
});

test('Escape cancels a tooltip that is still waiting', async ({ page }) => {
	await openWithPick(page);
	await stopLabel(page).focus();
	await pauseClock(page);
	await pointAt(page, 'Move earlier');
	await page.clock.runFor(300);
	await page.keyboard.press('Escape');
	await page.clock.runFor(500);
	await expect(shownTooltip(page)).toHaveCount(0);
});

test('an Escape forwarded from the frame hides a hovered tooltip', async ({ page }) => {
	await openWithPick(page);
	await expect.poll(() => iframeHasFocus(page)).toBe(true);
	await pauseClock(page);
	await pointAt(page, 'Move earlier');
	await page.clock.runFor(500);
	await expect(shownTooltip(page)).toHaveCount(1);
	await page.clock.resume();
	await page.keyboard.press('Escape');
	await expect(shownTooltip(page)).toHaveCount(0);
});
