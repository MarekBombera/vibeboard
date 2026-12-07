import { expect, type Locator, type Page, test } from '@playwright/test';

import {
	canvasUpdated,
	editFrame,
	enterEditMode,
	inspector,
	lastRequest,
	nextAnimationFrame,
	openHarness,
	postToChrome,
	requestsOf,
	untilHeightReported,
} from './harness';
import type { PostedCanvasFrame } from '../../src/webview/hostMessages';

// 13l: frame rename, delete and the Undo toast, keyboard first. The harness plays the host: it
// answers each request by hand.

const DELETION_ID = 'frame-page-1-20261206T123456789Z-a';

const FRAME_A: PostedCanvasFrame = { ...editFrame({ id: 'a', label: 'Alpha' }), width: 600 };
const FRAME_B: PostedCanvasFrame = {
	...editFrame({ id: 'b', label: 'Beta' }),
	x: 640,
	width: 600,
};

const openStage = async (page: Page): Promise<void> => {
	await openHarness(page, { savedView: { x: 0, y: 40, zoom: 0.5 } });
	await postToChrome(page, canvasUpdated([FRAME_A, FRAME_B]));
	await untilHeightReported(page, 'a');
	await untilHeightReported(page, 'b');
};

const labelOf = (page: Page, frameId: string): Locator =>
	page.locator(`[data-cd-frame-label="${frameId}"]`);

const renameField = (page: Page): Locator => page.locator('[data-cd-frame-rename]');

const toast = (page: Page): Locator => page.locator('[data-cd-frame-toast] [data-cd-toast]');

const deleteA = async (page: Page): Promise<void> => {
	await labelOf(page, 'a').focus();
	await page.keyboard.press('Delete');
	const request = await lastRequest(page, 'frame:delete');
	await postToChrome(page, {
		type: 'frame:saved',
		requestId: String(request.requestId),
		deletionId: DELETION_ID,
	});
	await postToChrome(page, canvasUpdated([FRAME_B]));
};

test('F2 on a stop opens the rename field; Enter posts frame:rename', async ({ page }) => {
	await openStage(page);
	await labelOf(page, 'a').focus();
	await page.keyboard.press('F2');
	await expect(renameField(page)).toBeFocused();
	await expect(renameField(page)).toHaveValue('Alpha');
	// An unchanged name sends nothing and closes the field.
	await page.keyboard.press('Enter');
	await expect(renameField(page)).toHaveCount(0);
	await expect(labelOf(page, 'a')).toBeFocused();

	await page.keyboard.press('F2');
	await page.keyboard.type('Pricing v2');
	await page.keyboard.press('Enter');
	const request = await lastRequest(page, 'frame:rename');
	expect(request).toMatchObject({ pageId: 'page-1', id: 'a', label: 'Pricing v2' });
	await expect(renameField(page)).toHaveAttribute('readonly', '');
	await postToChrome(page, { type: 'frame:saved', requestId: String(request.requestId) });
	await expect(renameField(page)).toHaveCount(0);
	await expect(labelOf(page, 'a')).toContainText('Pricing v2');
	await expect(labelOf(page, 'a')).toBeFocused();
	expect(await requestsOf(page, 'frame:rename')).toHaveLength(1);
});

test('Escape cancels a rename; a ui:error keeps the field open with the copy', async ({ page }) => {
	await openStage(page);
	await labelOf(page, 'a').focus();
	await page.keyboard.press('F2');
	await page.keyboard.type('Draft');
	await page.keyboard.press('Escape');
	await expect(renameField(page)).toHaveCount(0);
	await expect(labelOf(page, 'a')).toBeFocused();
	expect(await requestsOf(page, 'frame:rename')).toHaveLength(0);

	await page.keyboard.press('F2');
	await page.keyboard.press('Backspace');
	await page.keyboard.press('Enter');
	const request = await lastRequest(page, 'frame:rename');
	await postToChrome(page, {
		type: 'ui:error',
		requestId: String(request.requestId),
		message: 'A frame name needs 1 to 80 characters and no control characters.',
	});
	await expect(renameField(page)).toHaveAttribute('aria-invalid', 'true');
	await expect(page.getByRole('alert')).toHaveText(
		'A frame name needs 1 to 80 characters and no control characters.',
	);
	await expect(renameField(page)).not.toHaveAttribute('readonly', '');
	// Blur on the refused draft closes the field instead of sending it again.
	await labelOf(page, 'b').focus();
	await expect(renameField(page)).toHaveCount(0);
	expect(await requestsOf(page, 'frame:rename')).toHaveLength(1);
});

test('a double-click opens the field; a snapshot without the frame closes it', async ({ page }) => {
	await openStage(page);
	await labelOf(page, 'b').dblclick();
	await expect(renameField(page)).toBeFocused();
	await postToChrome(page, canvasUpdated([FRAME_A]));
	await expect(renameField(page)).toHaveCount(0);
});

test('Delete posts frame:delete with the hash; Undo restores and focuses the label', async ({
	page,
}) => {
	await openStage(page);
	await labelOf(page, 'a').focus();
	await page.keyboard.press('Delete');
	// One request in flight: a second Delete posts nothing.
	await page.keyboard.press('Backspace');
	const request = await lastRequest(page, 'frame:delete');
	expect(request).toMatchObject({ pageId: 'page-1', id: 'a', hash: FRAME_A.hash });
	expect(await requestsOf(page, 'frame:delete')).toHaveLength(1);
	await postToChrome(page, {
		type: 'frame:saved',
		requestId: String(request.requestId),
		deletionId: DELETION_ID,
	});
	await postToChrome(page, canvasUpdated([FRAME_B]));
	await expect(toast(page)).toContainText('Deleted "Alpha"');
	await expect(labelOf(page, 'b')).toBeFocused();

	await page.keyboard.press('Tab');
	const undo = toast(page).getByRole('button', { name: 'Undo delete of Alpha' });
	await expect(undo).toBeFocused();
	await page.keyboard.press('Enter');
	const restore = await lastRequest(page, 'frame:restore');
	expect(restore).toMatchObject({ pageId: 'page-1', deletionId: DELETION_ID });
	const restoring = toast(page).getByRole('button', { name: 'Restoring…' });
	await expect(restoring).toHaveText('Restoring…');
	await expect(restoring).toBeFocused();
	await postToChrome(page, { type: 'frame:saved', requestId: String(restore.requestId) });
	await expect(toast(page)).toHaveCount(0);
	await postToChrome(page, canvasUpdated([FRAME_A, FRAME_B]));
	await expect(labelOf(page, 'a')).toBeFocused();
});

test('Escape in the toast closes it and the mode stays; a restore error drops Undo', async ({
	page,
}) => {
	await openStage(page);
	await enterEditMode(page);
	await deleteA(page);
	await toast(page).getByRole('button', { name: 'Undo delete of Alpha' }).focus();
	await page.keyboard.press('Escape');
	await expect(toast(page)).toHaveCount(0);
	await expect(inspector(page)).toBeVisible();

	await postToChrome(page, canvasUpdated([FRAME_A, FRAME_B]));
	await deleteA(page);
	await toast(page).getByRole('button', { name: 'Undo delete of Alpha' }).click();
	const restore = await lastRequest(page, 'frame:restore');
	await postToChrome(page, {
		type: 'ui:error',
		requestId: String(restore.requestId),
		message: 'A frame with this id exists again. The deleted copy stays in .vibeboard/deleted/.',
	});
	await expect(toast(page)).toContainText('exists again');
	await expect(toast(page).getByRole('button', { name: /Undo/ })).toHaveCount(0);
	// The focused Undo button is gone: focus lands on Dismiss, not body.
	await expect(toast(page).getByRole('button', { name: 'Dismiss' })).toBeFocused();
});

test('Backspace on a stop in Edit with a pick posts nothing', async ({ page }) => {
	await openStage(page);
	await enterEditMode(page);
	await labelOf(page, 'b').focus();
	await page.keyboard.press('Enter');
	await expect(inspector(page).getByText(/›/)).toBeVisible();
	await labelOf(page, 'a').focus();
	await page.keyboard.press('Backspace');
	await page.keyboard.press('Delete');
	await nextAnimationFrame(page);
	expect(await requestsOf(page, 'frame:delete')).toHaveLength(0);
});

test('the title menu’s frame:action starts each flow on this page only', async ({ page }) => {
	await openStage(page);
	await postToChrome(page, {
		type: 'frame:action',
		pageId: 'page-2',
		frameId: 'a',
		action: 'rename',
	});
	await postToChrome(page, {
		type: 'frame:action',
		pageId: 'page-1',
		frameId: 'gone',
		action: 'delete',
	});
	await nextAnimationFrame(page);
	await expect(renameField(page)).toHaveCount(0);
	expect(await requestsOf(page, 'frame:delete')).toHaveLength(0);

	await expect(labelOf(page, 'a')).toHaveAttribute(
		'data-vscode-context',
		JSON.stringify({
			webviewSection: 'frameTitle',
			frameId: 'a',
			pageId: 'page-1',
			preventDefaultContextMenuItems: true,
		}),
	);
	await postToChrome(page, {
		type: 'frame:action',
		pageId: 'page-1',
		frameId: 'a',
		action: 'rename',
	});
	await expect(renameField(page)).toBeFocused();
	await page.keyboard.press('Escape');
	await postToChrome(page, {
		type: 'frame:action',
		pageId: 'page-1',
		frameId: 'b',
		action: 'delete',
	});
	expect(await lastRequest(page, 'frame:delete')).toMatchObject({ id: 'b' });
});

test('deleting the last frame keeps the empty stage and its Undo toast up', async ({ page }) => {
	await openHarness(page, { savedView: { x: 0, y: 40, zoom: 0.5 } });
	await postToChrome(page, canvasUpdated([FRAME_A]));
	await untilHeightReported(page, 'a');
	await labelOf(page, 'a').focus();
	await page.keyboard.press('Delete');
	const request = await lastRequest(page, 'frame:delete');
	await postToChrome(page, {
		type: 'frame:saved',
		requestId: String(request.requestId),
		deletionId: DELETION_ID,
	});
	await postToChrome(page, canvasUpdated([]));
	await expect(toast(page)).toBeVisible();
	await toast(page).getByRole('button', { name: 'Dismiss' }).click();
	await expect(page.locator('.viewport')).toBeHidden();
});
