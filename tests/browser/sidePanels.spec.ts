import { expect, type Locator, type Page, test } from '@playwright/test';

import type { PostedCanvasFrame } from '../../src/webview/hostMessages';
import {
	boxOf,
	canvasUpdated,
	centerOf,
	clickAt,
	clickChrome,
	editButton,
	editFrame,
	enterEditMode,
	frameBox,
	frameElementBox,
	inspector,
	nextAnimationFrame,
	openHarness,
	panelToggle,
	picksOf,
	postToChrome,
	reload,
	savedRecord,
	stageBox,
	untilHeightReported,
} from './harness';

// 13k: side panel headers, resize handles, the stage floor and remembered widths.

// Wide enough that a drag from the comments handle crosses it at zoom 1.
const FRAME: PostedCanvasFrame = { ...editFrame({ id: 'a', label: 'Edit' }), width: 1200 };
const SAVED_WIDE = { comments: 500, inspector: 400 };

const comments = (page: Page): Locator => page.locator('[data-cd-comments-panel]');
const handle = (page: Page, name: string): Locator => page.getByRole('separator', { name });
const commentsHandle = (page: Page): Locator => handle(page, 'Resize comments panel');
const inspectorHandle = (page: Page): Locator => handle(page, 'Resize inspector');
const widthOf = async (locator: Locator): Promise<number> => (await boxOf(locator)).width;

const expectWidth = async (locator: Locator, width: number): Promise<void> => {
	await expect.poll(() => widthOf(locator)).toBe(width);
};

// Opens the harness at `width` with the comments panel open (unless `closed`) and posts the frame.
const openPanels = async (
	page: Page,
	{
		width = 1280,
		widths,
		closed = false,
		edit = false,
	}: { width?: number; widths?: object; closed?: boolean; edit?: boolean } = {},
): Promise<void> => {
	await page.setViewportSize({ width, height: 800 });
	await openHarness(page, {
		state: {
			stageView: { x: 0, y: 0, zoom: 1, pageId: 'page-1' },
			commentsPanelOpen: !closed,
			...(widths === undefined ? {} : { panelWidths: widths }),
		},
	});
	await postToChrome(page, canvasUpdated([FRAME]));
	if (edit) {
		await enterEditMode(page);
	}
};

const focusInStage = (page: Page): Promise<boolean> =>
	page.evaluate(() => document.activeElement?.closest('.viewport') != null);

const isMac = (page: Page): Promise<boolean> =>
	page.evaluate(() => /Mac/.test(navigator.userAgent));

// A mouse drag on a handle from 2 px inside its panel's left edge; `up: false` keeps it held.
const dragHandle = async (
	page: Page,
	target: Locator,
	dx: number,
	{ up = true, atY }: { up?: boolean; atY?: number } = {},
): Promise<void> => {
	const box = await boxOf(target);
	const y = atY ?? box.y + box.height / 2;
	await page.mouse.move(box.x + 2, y);
	await page.mouse.down();
	await page.mouse.move(box.x + 2 + dx / 2, y);
	await page.mouse.move(box.x + 2 + dx, y);
	if (up) {
		await page.mouse.up();
	}
};

test('panels draw at the default widths', async ({ page }) => {
	await openPanels(page, { edit: true });
	await expectWidth(comments(page), 320);
	await expectWidth(inspector(page), 296);
});

test('saved widths draw at 1280, after a reload and after a page switch', async ({ page }) => {
	await openPanels(page, { widths: SAVED_WIDE, edit: true });
	await expectWidth(comments(page), 500);
	await expectWidth(inspector(page), 400);
	await expect.poll(async () => (await stageBox(page)).width).toBe(380);

	await reload(page);
	await postToChrome(page, canvasUpdated([FRAME]));
	await expect(editButton(page)).toHaveAttribute('aria-pressed', 'true');
	await expectWidth(comments(page), 500);
	await expectWidth(inspector(page), 400);

	await postToChrome(page, {
		...canvasUpdated([FRAME]),
		pageId: 'page-2',
		pages: [
			{ id: 'page-1', title: 'Page 1', updatedAt: null },
			{ id: 'page-2', title: 'Page 2', updatedAt: null },
		],
	});
	await expect(editButton(page)).toHaveAttribute('aria-pressed', 'true');
	await expectWidth(comments(page), 500);
	await expectWidth(inspector(page), 400);
});

test('a narrow window yields comments first, keeps the stage floor, and restores on growing', async ({
	page,
}) => {
	await openPanels(page, { widths: SAVED_WIDE, edit: true });
	await page.setViewportSize({ width: 900, height: 800 });
	await expectWidth(comments(page), 280);
	await expectWidth(inspector(page), 300);
	expect((await stageBox(page)).width).toBeGreaterThanOrEqual(320);
	await page.setViewportSize({ width: 1280, height: 800 });
	await expectWidth(comments(page), 500);
	await expectWidth(inspector(page), 400);
});

test('a reload at 900 paints fitted widths, and Fit all keeps every frame in view', async ({
	page,
}) => {
	await openPanels(page, { width: 900, widths: SAVED_WIDE, edit: true });
	await reload(page);
	await postToChrome(page, canvasUpdated([FRAME]));
	await expect(inspector(page)).toBeVisible();
	// No poll: the first paint is already fitted.
	expect(await widthOf(comments(page))).toBe(280);
	expect(await widthOf(inspector(page))).toBe(300);
	await clickChrome(page.getByRole('button', { name: 'Fit all' }));
	await expect
		.poll(async () => {
			const stage = await stageBox(page);
			const frame = await frameBox(page, 'a');
			return (
				frame.x >= stage.x - 0.5 &&
				frame.x + frame.width <= stage.x + stage.width + 0.5 &&
				frame.y >= stage.y - 0.5
			);
		})
		.toBe(true);
});

const HANDLE_KEYS_TITLE =
	'each handle: Tab reaches it; arrows, Shift+arrows, Home and End resize it';

test(HANDLE_KEYS_TITLE, async ({ page }) => {
	await openPanels(page);
	for (const [target, aside, edit] of [
		[commentsHandle(page), comments(page), false],
		[inspectorHandle(page), inspector(page), true],
	] as const) {
		if (edit) {
			await enterEditMode(page);
		}
		// The handle is first in its panel; the inspector comes before the comments panel.
		await panelToggle(page).focus();
		await page.keyboard.press('Tab');
		await expect(target).toBeFocused();
		const start = Number(await target.getAttribute('aria-valuenow'));
		const steps: [string, number][] = [
			['ArrowLeft', 8],
			['Shift+ArrowLeft', 64],
			['ArrowRight', -8],
		];
		let expected = start;
		for (const [key, delta] of steps) {
			await page.keyboard.press(key);
			expected += delta;
			await expect(target).toHaveAttribute('aria-valuenow', String(expected));
			await expectWidth(aside, expected);
		}
		await page.keyboard.press('Home');
		await expect(target).toHaveAttribute(
			'aria-valuenow',
			(await target.getAttribute('aria-valuemin')) ?? '',
		);
		await page.keyboard.press('End');
		const max = (await target.getAttribute('aria-valuemax')) ?? '';
		await expect(target).toHaveAttribute('aria-valuenow', max);
		await expectWidth(aside, Number(max));
	}
});

// A taken handle key is prevented, so the page dispatcher ignores it and nothing scrolls or steps
// (plain arrows step the pick inside a frame). Watched at the window, after the handle's own
// handler, because the dispatcher only checks `defaultPrevented`.
test('an arrow on the inspector handle resizes it, is prevented and leaves the pick alone', async ({
	page,
}) => {
	await openPanels(page, { edit: true });
	await untilHeightReported(page, 'a');
	const title = await frameElementBox({ page, frameId: 'a', selector: '#title' });
	await clickAt(page, centerOf(title));
	await expect.poll(async () => (await picksOf(page, 'a')).length).toBeGreaterThan(0);
	const target = inspector(page).getByText('Edit › h1');
	await expect(target).toBeVisible();
	const picks = (await picksOf(page, 'a')).length;
	const start = Number(await inspectorHandle(page).getAttribute('aria-valuenow'));
	await page.evaluate(() => {
		const seen: boolean[] = [];
		(window as unknown as { seen: boolean[] }).seen = seen;
		window.addEventListener('keydown', (event) => seen.push(event.defaultPrevented));
	});
	await inspectorHandle(page).focus();
	await page.keyboard.press('ArrowLeft');
	await expect(inspectorHandle(page)).toHaveAttribute('aria-valuenow', String(start + 8));
	await expectWidth(inspector(page), start + 8);
	expect(await page.evaluate(() => (window as unknown as { seen: boolean[] }).seen)).toEqual([
		true,
	]);
	await nextAnimationFrame(page);
	await expect(target).toBeVisible();
	expect(await picksOf(page, 'a')).toHaveLength(picks);
});

test('a double-click resets a handle to the default width', async ({ page }) => {
	await openPanels(page, { widths: SAVED_WIDE, edit: true });
	await commentsHandle(page).dblclick();
	await expectWidth(comments(page), 320);
	await inspectorHandle(page).dblclick();
	await expectWidth(inspector(page), 296);
	await expect
		.poll(async () => (await savedRecord(page)).panelWidths)
		.toEqual({ comments: 320, inspector: 296 });
});

test('a 100 px drag left widens by 100, also across a frame, and survives a reload', async ({
	page,
}) => {
	await openPanels(page, { edit: true });
	// A concealed frame is not hit-testable: wait for its first height report.
	await untilHeightReported(page, 'a');
	const aside = await boxOf(comments(page));
	const frame = await frameBox(page, 'a');
	const atY = frame.y + Math.min(frame.height, 200) / 2;
	// The drag path crosses the frame's iframe.
	const under = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, {
		x: aside.x - 60,
		y: atY,
	});
	expect(under).toBe('IFRAME');
	await dragHandle(page, commentsHandle(page), -100, { atY });
	await expectWidth(comments(page), 420);
	await dragHandle(page, inspectorHandle(page), -100);
	await expectWidth(inspector(page), 396);
	await reload(page);
	await postToChrome(page, canvasUpdated([FRAME]));
	await expectWidth(comments(page), 420);
	await expectWidth(inspector(page), 396);
});

test('dragging the comments handle wider in a narrow window stops at the stage floor', async ({
	page,
}) => {
	await openPanels(page, { width: 900 });
	await dragHandle(page, commentsHandle(page), -500);
	await expectWidth(comments(page), 580);
	expect((await stageBox(page)).width).toBe(320);
});

test('mid-drag, the inspector at its max leaves the stage its floor', async ({ page }) => {
	await openPanels(page, { width: 1000, edit: true });
	await dragHandle(page, inspectorHandle(page), -500, { up: false });
	await expectWidth(inspector(page), 400);
	await expectWidth(comments(page), 280);
	expect((await stageBox(page)).width).toBeGreaterThanOrEqual(320);
	await page.mouse.up();
});

test('E on a focused inspector handle leaves Edit', async ({ page }) => {
	await openPanels(page, { edit: true });
	await inspectorHandle(page).focus();
	await page.keyboard.press('e');
	await expect(editButton(page)).toHaveAttribute('aria-pressed', 'false');
	await expect(inspector(page)).toHaveCount(0);
});

test('E mid-drag cancels the drag; the inspector returns at its saved width', async ({ page }) => {
	await openPanels(page, { widths: SAVED_WIDE, edit: true });
	await dragHandle(page, inspectorHandle(page), -40, { up: false });
	await expectWidth(inspector(page), 440);
	await page.keyboard.press('e');
	await expect(inspector(page)).toHaveCount(0);
	await page.mouse.up();
	await enterEditMode(page);
	await expectWidth(inspector(page), 400);
	await dragHandle(page, inspectorHandle(page), 40);
	await expectWidth(inspector(page), 360);
});

test('a click on a yielded handle writes nothing, so growing the window restores the width', async ({
	page,
}) => {
	await openPanels(page, { width: 900, widths: SAVED_WIDE, edit: true });
	await expectWidth(comments(page), 280);
	await commentsHandle(page).click();
	await page.setViewportSize({ width: 1280, height: 800 });
	await expectWidth(comments(page), 500);
});

test('the toolbar toggle reads Comments with its count', async ({ page }) => {
	await openPanels(page, { closed: true });
	await expect(panelToggle(page)).toHaveText('Comments');
	await expect(panelToggle(page)).toHaveAccessibleName('Comments');
	await expect(panelToggle(page)).toHaveAttribute('aria-expanded', 'false');
	await clickChrome(panelToggle(page));
	await expect(panelToggle(page)).toHaveAttribute('aria-expanded', 'true');
});

test('the comments close button names its key, closes the panel and focuses the stage', async ({
	page,
}) => {
	await openPanels(page);
	const close = comments(page).getByRole('button', { name: 'Close comments' });
	await expect(close).toHaveAttribute(
		'title',
		(await isMac(page)) ? 'Close comments (⇧C)' : 'Close comments (Shift+C)',
	);
	await expect(comments(page).locator('[data-cd-panel-header]')).toHaveCount(1);
	await close.click();
	await expect(comments(page)).toBeHidden();
	await expect(panelToggle(page)).toHaveAttribute('aria-expanded', 'false');
	await expect.poll(() => focusInStage(page)).toBe(true);
});

test('the inspector close button leaves Edit and focuses the stage', async ({ page }) => {
	await openPanels(page, { closed: true, edit: true });
	await expect(inspector(page).locator('[data-cd-panel-header]')).toHaveCount(1);
	const close = inspector(page).getByRole('button', { name: 'Close inspector' });
	await expect(close).toHaveAttribute('title', 'Close inspector (E)');
	await close.click();
	await expect(page.getByRole('button', { name: 'Interact' })).toHaveAttribute(
		'aria-pressed',
		'true',
	);
	await expect(inspector(page)).toHaveCount(0);
	await expect.poll(() => focusInStage(page)).toBe(true);
});
