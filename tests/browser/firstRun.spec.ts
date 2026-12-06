import { expect, type Locator, type Page, test } from '@playwright/test';

import type { PanelAgentStatus } from '../../src/webview/hostMessages';
import { canvasUpdated, editFrame, openHarness, postToChrome, requestsOf } from './harness';

// The panel's empty state as the tutorial's first screen (13p).

const emptyState = (page: Page): Locator =>
	page.locator('.empty-state').filter({ hasText: 'No artboard yet' });

const status = (page: Page): Locator => emptyState(page).getByRole('status');

const button = (page: Page, name: string): Locator =>
	emptyState(page).getByRole('button', { name, exact: true });

const postStatus = (page: Page, agentStatus: PanelAgentStatus): Promise<void> =>
	postToChrome(page, { type: 'ui:status', mcpAvailable: true, handoffStale: false, agentStatus });

// Button.svelte marks its variant as a class.
const isPrimary = (locator: Locator): Promise<boolean> =>
	locator.evaluate((element) => element.classList.contains('variant-primary'));

test('the status line and the primary button follow the agent status', async ({ page }) => {
	await openHarness(page);
	await expect(emptyState(page)).toBeVisible();
	await expect(emptyState(page)).toContainText(
		'“Use Vibeboard to design a pricing page with three plans.”',
	);
	const connect = button(page, 'Connect an agent');
	const copy = button(page, 'Copy prompt');
	// Before the host reports: an empty status element, no primary button.
	await expect(status(page)).toHaveText('');
	// The empty line takes no grid row: Connect sits at the top of its stack.
	const stackTop = (await status(page).locator('..').boundingBox())?.y;
	expect((await connect.boundingBox())?.y).toBe(stackTop);
	expect([await isPrimary(connect), await isPrimary(copy)]).toEqual([false, false]);

	await postStatus(page, { editor: null, connected: [] });
	await expect(status(page)).toHaveText('No agent connected yet.');
	expect([await isPrimary(connect), await isPrimary(copy)]).toEqual([true, false]);

	await postStatus(page, { editor: 'Cursor', connected: [] });
	await expect(status(page)).toHaveText(
		"Registered in Cursor. If its agent does not see Vibeboard, allow vibeboard in Cursor's MCP settings.",
	);
	expect([await isPrimary(connect), await isPrimary(copy)]).toEqual([false, true]);

	await postStatus(page, { editor: 'Cursor', connected: ['Claude Code'] });
	await expect(status(page)).toHaveText('Connected: Claude Code. Also registered in Cursor.');
	expect([await isPrimary(connect), await isPrimary(copy)]).toEqual([false, true]);
});

test('each button posts exactly one start:action; a frame hides the empty state', async ({
	page,
}) => {
	await openHarness(page);
	await button(page, 'Connect an agent').click();
	await button(page, 'Copy prompt').click();
	await button(page, 'Take the tour').click();
	expect(await requestsOf(page, 'start:action')).toEqual([
		{ type: 'start:action', action: 'connect' },
		{ type: 'start:action', action: 'copy-prompt' },
		{ type: 'start:action', action: 'tour' },
	]);
	await postToChrome(page, canvasUpdated([editFrame({ id: 'a', label: 'Frame A' })]));
	await expect(emptyState(page)).toBeHidden();
});

test('? with focus on Copy prompt opens the shortcut sheet', async ({ page }) => {
	await openHarness(page);
	await button(page, 'Copy prompt').focus();
	await page.keyboard.press('Shift+Slash');
	await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts', exact: true })).toBeVisible();
});
