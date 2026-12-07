import { expect, type Locator, type Page, test } from '@playwright/test';

import { hashHtml } from '../../src/disk/hash';
import type { CanvasUpdatedMessage, PostedCanvasFrame } from '../../src/webview/hostMessages';
import {
	boxOf,
	canvasUpdated,
	clickAt,
	clickChrome,
	editFrame,
	enterEditMode,
	frameElementBox,
	inspector,
	openHarness,
	pageButton,
	pageRow,
	picksOf,
	postToChrome,
	reload,
	requestsOf,
	savedRecord,
	stageBox,
	stopLabel,
	untilHeightReported,
} from './harness';

// 13b: Agent work awareness. The view starts at zoom 1 with the two start frames on screen; every
// added frame sits 4000 px further right, so after a reveal no neighbour is on screen.
const VIEW = { x: 0, y: 0, zoom: 1 };

const pageHtml = (id: string, version = 1): string =>
	`<!doctype html><html><head><style>body{margin:0}</style></head><body><p>${id} v${version}</p></body></html>`;

const frame = (id: string, x: number, version = 1): PostedCanvasFrame => {
	const html = pageHtml(id, version);
	return {
		id,
		label: `Frame ${id}`,
		x,
		y: 0,
		width: 400,
		generation: version,
		hash: hashHtml(html),
		canUndo: false,
		canRedo: false,
		html,
	};
};

const START = [frame('a', 0), frame('b', 424)];
const added = (count: number): PostedCanvasFrame[] =>
	Array.from({ length: count }, (_, index) => frame(`n${index + 1}`, 4000 * (index + 1)));

const post = (page: Page, frames: PostedCanvasFrame[], extra: Partial<CanvasUpdatedMessage> = {}) =>
	postToChrome(page, { ...canvasUpdated(frames), ...extra });

// Headless Chromium keeps real focus, so the seam replaces hasFocus before the event.
const blurPanel = (page: Page): Promise<void> =>
	page.evaluate(() => {
		document.hasFocus = () => false;
		window.dispatchEvent(new Event('blur'));
	});

const focusPanel = (page: Page): Promise<void> =>
	page.evaluate(() => {
		Reflect.deleteProperty(document, 'hasFocus');
		window.dispatchEvent(new Event('focus'));
	});

const label = (page: Page, id: string): Locator => page.locator(`[data-cd-frame-label="${id}"]`);
const dotOf = (page: Page, id: string): Locator => label(page, id).locator('.dot');
const toast = (page: Page): Locator => page.locator('[data-cd-toast]');
const showButton = (page: Page): Locator => toast(page).getByRole('button', { name: /^Show / });
const dismissButton = (page: Page): Locator => toast(page).getByRole('button', { name: 'Dismiss' });

const openStart = async (page: Page, state?: unknown): Promise<void> => {
	await openHarness(page, state === undefined ? { savedView: VIEW } : { state });
	await post(page, START);
	await expect(label(page, 'a')).toBeVisible();
};

// Case 1: six Agent posts while the panel is blurred.
const addSix = async (page: Page): Promise<void> => {
	for (let count = 1; count <= 6; count += 1) {
		await post(page, [...START, ...added(count)]);
	}
};

const activeIsBody = (page: Page): Promise<boolean> =>
	page.evaluate(() => document.activeElement === document.body);

const isInside = (
	inner: { x: number; y: number; width: number; height: number },
	outer: typeof inner,
) =>
	inner.x >= outer.x - 1 &&
	inner.y >= outer.y - 1 &&
	inner.x + inner.width <= outer.x + outer.width + 1 &&
	inner.y + inner.height <= outer.y + outer.height + 1;

test('six Agent writes: focus and view stay, the chip counts them, each label has a dot', async ({
	page,
}) => {
	await openStart(page);
	const view = (await savedRecord(page)).stageView;
	await blurPanel(page);
	await addSix(page);
	expect(await activeIsBody(page)).toBe(true);
	expect((await savedRecord(page)).stageView).toEqual(view);
	await expect(toast(page)).toContainText('Agent added 6 frames');
	await expect(page.getByRole('status').filter({ hasText: 'Agent added 6 frames' })).toHaveCount(1);
	for (let index = 1; index <= 6; index += 1) {
		await expect(dotOf(page, `n${index}`)).toHaveCount(1);
		await expect(label(page, `n${index}`)).toHaveAttribute('aria-label', /, added by agent$/);
	}
	await expect(dotOf(page, 'a')).toHaveCount(0);
});

test('Show centres and flashes the newest frame; the last Show leaves focus on its label', async ({
	page,
}) => {
	await openStart(page);
	await blurPanel(page);
	await addSix(page);
	await expect(showButton(page)).toHaveAccessibleName('Show Frame n6');
	await clickChrome(showButton(page));
	await expect(page.locator('[data-cd-flash]')).toHaveCount(1);
	await expect
		.poll(async () => isInside(await boxOf(label(page, 'n6')), await stageBox(page)))
		.toBe(true);
	await expect(dotOf(page, 'n6')).toHaveCount(0);
	await expect(toast(page)).toContainText('Agent added 5 frames');
	for (let left = 5; left >= 1; left -= 1) {
		await clickChrome(showButton(page));
		if (left > 2) {
			await expect(toast(page)).toContainText(`Agent added ${left - 1} frames`);
		} else if (left === 2) {
			await expect(toast(page)).toContainText('Agent added Frame n1');
		}
	}
	await expect(toast(page)).toHaveCount(0);
	await expect(label(page, 'n1')).toBeFocused();
	await expect(stopLabel(page)).toHaveAttribute('data-cd-frame-label', 'n1');
});

test('a hidden panel (reload) restores the chip and the dots from saved state', async ({
	page,
}) => {
	await openStart(page);
	await blurPanel(page);
	await addSix(page);
	await reload(page);
	await blurPanel(page);
	await post(page, [...START, ...added(6)]);
	await expect(toast(page)).toContainText('Agent added 6 frames');
	await expect(dotOf(page, 'n3')).toHaveCount(1);
});

test('the user’s own edit, its echo and a stale pre-write post show no dot', async ({ page }) => {
	const edited = editFrame({ id: 'a', label: 'Edit' });
	await openHarness(page, { savedView: VIEW });
	await post(page, [edited]);
	await untilHeightReported(page, 'a');
	await enterEditMode(page);
	const picks = (await picksOf(page, 'a')).length;
	const box = await frameElementBox({ page, frameId: 'a', selector: '#title' });
	await clickAt(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
	await expect.poll(async () => (await picksOf(page, 'a')).length).toBeGreaterThan(picks);
	const text = inspector(page).locator('[data-cd-field="text"]');
	await text.fill('New');
	await text.blur();
	await expect.poll(async () => (await requestsOf(page, 'artboard:edit')).length).toBe(1);
	const [request] = await requestsOf(page, 'artboard:edit');
	const newHtml = edited.html.replace('>Title</h1>', '>New</h1>');
	const newHash = hashHtml(newHtml);
	await postToChrome(page, {
		type: 'artboard:edited',
		requestId: String(request?.requestId),
		frameId: 'a',
		hash: newHash,
		generation: 2,
		html: newHtml,
		canUndo: true,
		canRedo: false,
	});
	// The adopted save reaches the saved known hashes before any canvas:updated.
	await expect
		.poll(async () => JSON.stringify((await savedRecord(page)).agentWork ?? {}))
		.toContain(newHash);
	// Blurred, so a dot, once set, would stay. A refresh that read disk before the save.
	await blurPanel(page);
	await post(page, [edited]);
	await expect(dotOf(page, 'a')).toHaveCount(0);
	// A tab switch before the echo: the echo the reload's refresh posts is not a change either.
	await reload(page);
	await blurPanel(page);
	await post(page, [{ ...edited, hash: newHash, generation: 2, html: newHtml }]);
	await expect(dotOf(page, 'a')).toHaveCount(0);
	await expect(toast(page)).toHaveCount(0);
});

test('seen: on screen while focused clears a dot; off screen keeps it until panned into view', async ({
	page,
}) => {
	await openStart(page);
	await blurPanel(page);
	await post(page, [frame('a', 0, 2), START[1], ...added(1)]);
	await expect(dotOf(page, 'a')).toHaveCount(1);
	await expect(label(page, 'a')).toHaveAttribute('aria-label', /, updated by agent$/);
	await focusPanel(page);
	await expect(dotOf(page, 'a')).toHaveCount(0);
	await expect(dotOf(page, 'n1')).toHaveCount(1);
	const stage = await stageBox(page);
	await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
	await expect
		.poll(async () => {
			await page.mouse.wheel(600, 0);
			return dotOf(page, 'n1').count();
		})
		.toBe(0);
});

test('Dismiss hides the chip, keeps the dots and focus; a new change brings it back; Tab reaches it', async ({
	page,
}) => {
	await openStart(page);
	await untilHeightReported(page, 'a');
	await postToChrome(page, {
		type: 'comments:updated',
		pageId: 'page-1',
		comments: [
			{
				id: 'c-pin',
				frameId: 'a',
				selector: 'p',
				tagName: 'p',
				text: 'a v1',
				rect: { x: 0, y: 0, width: 100, height: 20 },
				pin: { x: 0.5, y: 0.5 },
				body: 'Pin',
				isPage: false,
				status: 'open',
				createdAt: '2026-12-06T10:00:00.000Z',
				replies: [],
				stale: false,
				targetMissing: false,
			},
		],
	});
	await expect(page.locator('[data-cd-pin="c-pin"]')).toBeVisible();
	await blurPanel(page);
	await post(page, [...START, ...added(1)]);
	await expect(toast(page)).toContainText('Agent added Frame n1');
	// Tab from the stop passes the pin, then reaches Show, then Dismiss.
	await stopLabel(page).focus();
	await page.keyboard.press('Tab');
	await expect(page.locator('[data-cd-pin="c-pin"]')).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(showButton(page)).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(dismissButton(page)).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(toast(page)).toHaveCount(0);
	await expect(dotOf(page, 'n1')).toHaveCount(1);
	expect(await activeIsBody(page)).toBe(false);
	await post(page, [...START, ...added(2)]);
	await expect(toast(page)).toContainText('Agent added Frame n2');
});

test('an updated frame off screen reads as updated', async ({ page }) => {
	const far = frame('far', 4000);
	await openHarness(page, { savedView: VIEW });
	await post(page, [...START, far]);
	await expect(label(page, 'a')).toBeVisible();
	await blurPanel(page);
	await post(page, [...START, frame('far', 4000, 2)]);
	await expect(toast(page)).toContainText('Agent updated Frame far');
	await expect(showButton(page)).toHaveAccessibleName('Show Frame far');
});

const T1 = '2026-12-06T10:00:00.000Z';
const T2 = '2026-12-06T10:05:00.000Z';
const T3 = '2026-12-06T10:10:00.000Z';

const withPages = (pageId: string, pages: CanvasUpdatedMessage['pages']) => ({ pageId, pages });

const pageDot = (page: Page): Locator => pageButton(page).locator('.dot');

test('page dot: another page’s change marks the button and its row until that page is staged', async ({
	page,
}) => {
	await openHarness(page, { savedView: VIEW });
	const two = (one: string, second: string) => [
		{ id: 'page-1', title: 'Page 1', updatedAt: one },
		{ id: 'page-2', title: 'Page 2', updatedAt: second },
	];
	await post(page, START, withPages('page-1', two(T1, T1)));
	await expect(pageDot(page)).toHaveCount(0);
	// The open page's own change never marks.
	await post(page, START, withPages('page-1', two(T2, T1)));
	await expect(pageDot(page)).toHaveCount(0);
	// An empty list changes nothing.
	await post(page, START, withPages('page-1', []));
	await post(page, START, withPages('page-1', two(T2, T2)));
	await expect(pageDot(page)).toHaveCount(1);
	await expect(pageButton(page)).toContainText('changes on other pages');
	await clickChrome(pageButton(page));
	await expect(pageRow(page, 'page-2').locator('.dot')).toHaveCount(1);
	await expect(pageRow(page, 'page-2')).toContainText('changed');
	await expect(pageRow(page, 'page-1').locator('.dot')).toHaveCount(0);
	await page.keyboard.press('Escape');
	// Staging page-2 clears it.
	await post(page, START, withPages('page-2', two(T2, T2)));
	await expect(pageDot(page)).toHaveCount(0);
	// A new page-3 is unseen.
	await post(
		page,
		START,
		withPages('page-2', [...two(T2, T2), { id: 'page-3', title: 'Page 3', updatedAt: T3 }]),
	);
	await expect(pageDot(page)).toHaveCount(1);
	// It survives a reload (saved seenPages).
	await reload(page);
	await post(
		page,
		START,
		withPages('page-2', [...two(T2, T2), { id: 'page-3', title: 'Page 3', updatedAt: T3 }]),
	);
	await expect(pageDot(page)).toHaveCount(1);
});

test('the chip going while Show holds focus moves focus to the stage, never body', async ({
	page,
}) => {
	await openStart(page);
	await post(page, [...START, ...added(1)]);
	await showButton(page).focus();
	// The Agent removes the frame: the chip goes with no Show or Dismiss.
	await post(page, START);
	await expect(toast(page)).toHaveCount(0);
	// focusViewport: the stop's label when in view, else the stage viewport.
	expect(
		await page.evaluate(
			() => document.activeElement?.matches('.viewport, [data-cd-frame-label]') === true,
		),
	).toBe(true);
});

test('the chip going while the panel is blurred moves no focus', async ({ page }) => {
	await openStart(page);
	await post(page, [...START, ...added(1)]);
	await showButton(page).focus();
	await blurPanel(page);
	await post(page, START);
	await expect(toast(page)).toHaveCount(0);
	// The removed button leaves focus on body; nothing in the chrome took it.
	expect(await activeIsBody(page)).toBe(true);
});
