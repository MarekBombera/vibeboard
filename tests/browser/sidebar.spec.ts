import { expect, type Page, test } from '@playwright/test';

import { creditLine, DESIGN_SKILLS } from '../../src/webview/sidebar/designSkills';
import {
	FULL_SIDEBAR_STATE,
	isMessageOfType,
	openSidebarHarness,
	postSidebarState,
	sidebarActions,
	sidebarButton,
	sidebarCard,
	sidebarCspViolations,
	sidebarLink,
	sidebarSkillsCard,
} from './harness';

// The sidebar webview view (12f) under its strict CSP and Cursor's dark theme.

const readyCount = async (page: Page): Promise<number> =>
	(await sidebarActions(page)).filter((message) => isMessageOfType(message, 'sidebar:ready'))
		.length;

const NO_CARD = {
	...FULL_SIDEBAR_STATE,
	mcp: null,
	agents: [],
	copySetup: false,
	moreAgents: [],
	agentRule: null,
};

// No test may trip the CSP (an inline style, a style attribute, an unlisted source).
test.afterEach(async ({ page }) => {
	expect(await sidebarCspViolations(page)).toEqual([]);
});

test('posts sidebar:ready once, clears the fallback line and shows no card before a state', async ({
	page,
}) => {
	await openSidebarHarness({ page });
	await expect(sidebarButton(page, 'Open Vibeboard')).toBeVisible();
	await expect(page.getByText('could not load its sidebar')).toHaveCount(0);
	await expect(sidebarCard(page)).toHaveCount(0);
	await expect(page.getByRole('banner')).toHaveText(/^\s*Vibeboard\s*Beta$/);
	expect(await readyCount(page)).toBe(1);
	// A state round-trip (and the re-render it causes) never posts a second ready.
	await postSidebarState(page, FULL_SIDEBAR_STATE);
	await postSidebarState(page, { ...FULL_SIDEBAR_STATE, mcp: 'unavailable' });
	await expect(page.getByText('v0.5.0', { exact: true })).toBeVisible();
	expect(await readyCount(page)).toBe(1);
});

test('renders every row kind and posts each action', async ({ page }) => {
	await openSidebarHarness({ page });
	await postSidebarState(page, FULL_SIDEBAR_STATE);
	await expect(page.getByRole('heading', { level: 1, name: 'Vibeboard' })).toBeVisible();
	const header = page.getByRole('banner');
	await expect(header).toHaveText(/^\s*Vibeboard\s*v0\.5\.0\s*Beta$/);
	// The logo is decorative (alt="") and actually loads under the CSP's img-src.
	const logo = header.locator('img');
	await expect(logo).toHaveAttribute('alt', '');
	await expect
		.poll(() => logo.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth))
		.toBeGreaterThan(0);
	await expect(page.getByText('Also in the Command Palette:')).toHaveText(
		'Also in the Command Palette: Vibeboard: Open',
	);
	const rows = sidebarCard(page).getByRole('listitem');
	await expect(rows).toHaveCount(8);
	await expect(rows.nth(0)).toHaveText(
		/^MCP server\s*Registered\s*If your agent does not see it, allow it in the editor's MCP settings\. Quick start$/,
	);
	await expect(rows.nth(1)).toHaveText(/^Claude Code\s*Set up\s*$/);
	await expect(rows.nth(1).getByRole('button')).toHaveCount(0);
	await expect(rows.nth(2)).toHaveText(/^Codex\s*CLI not found\s*Install\s*Connect anyway$/);
	await expect(rows.nth(3)).toHaveText(/^Gemini CLI\s*Out of date\s*Reconnect$/);
	await expect(rows.nth(4)).toHaveText(/^Copilot CLI\s*Not connected\s*Connect$/);
	await expect(rows.nth(5)).toHaveText(
		/^Also supported when installed:\s*Qwen Code,\s*OpenCode,\s*Grok Build CLI$/,
	);
	await expect(rows.nth(5).getByRole('button')).toHaveCount(0);
	await expect(rows.nth(6)).toHaveText(
		/^Agent rule\s*Not found\s*Add it to AGENTS\.md or CLAUDE\.md so agents always use Vibeboard\.\s*Copy rule$/,
	);
	await expect(rows.nth(7)).toHaveText(/^Other agents\s*Copy MCP setup$/);

	await sidebarButton(page, 'Open Vibeboard').click();
	await sidebarButton(page, 'Open in new window').click();
	await sidebarButton(page, 'Reconnect Gemini CLI').click();
	await sidebarButton(page, 'Connect Copilot CLI').click();
	await sidebarButton(page, 'Connect anyway: Codex').click();
	await sidebarButton(page, 'Copy rule for agents').click();
	await sidebarButton(page, 'Copy MCP setup').click();
	await sidebarButton(page, 'Get started').click();
	const actions = (await sidebarActions(page)).filter(
		(message) => !isMessageOfType(message, 'sidebar:ready'),
	);
	expect(actions).toEqual([
		{ type: 'sidebar:open' },
		{ type: 'sidebar:open-window' },
		{ type: 'sidebar:connect', agent: 'gemini' },
		{ type: 'sidebar:connect', agent: 'copilot' },
		{ type: 'sidebar:connect', agent: 'codex' },
		{ type: 'sidebar:copy-rule' },
		{ type: 'sidebar:copy-setup' },
		{ type: 'sidebar:get-started' },
	]);
});

test('links point at their exact https pages', async ({ page }) => {
	await openSidebarHarness({ page });
	await postSidebarState(page, FULL_SIDEBAR_STATE);
	const hrefs = {
		'Quick start': 'https://github.com/MarekBombera/vibeboard#quick-start',
		'Install Codex': 'https://learn.chatgpt.com/docs/codex/cli',
		'Report an issue': 'https://github.com/MarekBombera/vibeboard/issues',
		Changelog: 'https://github.com/MarekBombera/vibeboard/blob/main/CHANGELOG.md',
	};
	for (const [name, href] of Object.entries(hrefs)) {
		await expect(sidebarLink(page, name)).toHaveAttribute('href', href);
		await expect(sidebarLink(page, name)).not.toHaveAttribute('target');
	}
	await postSidebarState(page, { ...FULL_SIDEBAR_STATE, mcp: 'unavailable' });
	await expect(sidebarCard(page).getByRole('listitem').first()).toHaveText(
		/^MCP server\s*Not registered\s*Check the Output panel: Vibeboard, or add it to your agent by hand\.$/,
	);
	await expect(sidebarLink(page, 'add it to your agent by hand')).toHaveAttribute(
		'href',
		'https://github.com/MarekBombera/vibeboard#use-with-any-agent',
	);
});

test('shows no card when the state has no row', async ({ page }) => {
	await openSidebarHarness({ page });
	await postSidebarState(page, FULL_SIDEBAR_STATE);
	await expect(sidebarCard(page)).toBeVisible();
	await postSidebarState(page, NO_CARD);
	await expect(sidebarCard(page)).toHaveCount(0);
	await expect(page.getByText('v0.5.0', { exact: true })).toBeVisible();
});

test('names the supported agents without a row, only when there are some (12f-D11)', async ({
	page,
}) => {
	await openSidebarHarness({ page });
	const moreLine = sidebarCard(page)
		.getByRole('paragraph')
		.filter({ hasText: 'Also supported when installed:' });
	await postSidebarState(page, FULL_SIDEBAR_STATE);
	await expect(moreLine).toHaveText(
		'Also supported when installed: Qwen Code, OpenCode, Grok Build CLI',
	);
	await postSidebarState(page, { ...FULL_SIDEBAR_STATE, moreAgents: [] });
	await expect(sidebarCard(page)).toBeVisible();
	await expect(moreLine).toHaveCount(0);
	// The line alone is enough for the card.
	await postSidebarState(page, { ...NO_CARD, moreAgents: ['Qwen Code'] });
	await expect(moreLine).toHaveText('Also supported when installed: Qwen Code');
});

test('the Agent rule row: Found has no button, none while null, the row alone shows the card (13a)', async ({
	page,
}) => {
	await openSidebarHarness({ page });
	const ruleRow = sidebarCard(page).getByRole('listitem').filter({ hasText: 'Agent rule' });
	await postSidebarState(page, { ...FULL_SIDEBAR_STATE, agentRule: 'found' });
	await expect(ruleRow).toHaveText(/^Agent rule\s*Found\s*$/);
	await expect(ruleRow.getByRole('button')).toHaveCount(0);
	await postSidebarState(page, { ...FULL_SIDEBAR_STATE, agentRule: null });
	await expect(sidebarCard(page)).toBeVisible();
	await expect(ruleRow).toHaveCount(0);
	await postSidebarState(page, { ...NO_CARD, agentRule: 'missing' });
	await expect(sidebarCard(page).getByRole('listitem')).toHaveCount(1);
	await sidebarButton(page, 'Copy rule for agents').click();
	const actions = (await sidebarActions(page)).filter(
		(message) => !isMessageOfType(message, 'sidebar:ready'),
	);
	expect(actions).toEqual([{ type: 'sidebar:copy-rule' }]);
});

test('ignores a malformed state and keeps the last one', async ({ page }) => {
	await openSidebarHarness({ page });
	await postSidebarState(page, FULL_SIDEBAR_STATE);
	const before = await page.locator('#svelte-root').innerHTML();
	await postSidebarState(page, { ...NO_CARD, unknownKey: true });
	await postSidebarState(page, { ...NO_CARD, version: '' });
	expect(await page.locator('#svelte-root').innerHTML()).toBe(before);
	await expect(sidebarCard(page)).toBeVisible();
});

for (const width of [170, 600]) {
	test(`never scrolls sideways at ${width} px`, async ({ page }) => {
		await openSidebarHarness({ page, width });
		await postSidebarState(page, FULL_SIDEBAR_STATE);
		await expect(sidebarCard(page)).toBeVisible();
		const overflow = await page.evaluate(() => ({
			page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
			rows: [...document.querySelectorAll('li')].map((row) => row.scrollWidth - row.clientWidth),
		}));
		expect(overflow.page).toBeLessThanOrEqual(0);
		expect(overflow.rows.every((extra) => extra <= 0)).toBe(true);
	});
}

test('at 170 px both open buttons fit, Open in new window under Open Vibeboard', async ({
	page,
}) => {
	await openSidebarHarness({ page, width: 170 });
	await postSidebarState(page, FULL_SIDEBAR_STATE);
	const open = sidebarButton(page, 'Open Vibeboard');
	const newWindow = sidebarButton(page, 'Open in new window');
	for (const button of [open, newWindow]) {
		expect(await button.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
	}
	const [openBox, newWindowBox] = [await open.boundingBox(), await newWindow.boundingBox()];
	expect(newWindowBox?.y).toBeGreaterThanOrEqual((openBox?.y ?? 0) + (openBox?.height ?? 0));
	expect(newWindowBox?.width).toBe(openBox?.width);
});

test('a short view scrolls to the last row, and Tab brings its action into view', async ({
	page,
}) => {
	await openSidebarHarness({ page, width: 170, height: 200 });
	await postSidebarState(page, FULL_SIDEBAR_STATE);
	const scrolls = await page.evaluate(
		() => document.documentElement.scrollHeight > document.documentElement.clientHeight,
	);
	expect(scrolls).toBe(true);
	const last = sidebarButton(page, 'Copy MCP setup');
	for (let presses = 0; presses < 10; presses += 1) {
		await page.keyboard.press('Tab');
		if (await last.evaluate((element) => element === document.activeElement)) {
			break;
		}
	}
	await expect(last).toBeFocused();
	await expect(last).toBeInViewport();
});

test('Tab order is Open, Get started, the cards top to bottom, then the footer', async ({
	page,
}) => {
	await openSidebarHarness({ page });
	await postSidebarState(page, FULL_SIDEBAR_STATE);
	const names: string[] = [];
	for (let presses = 0; presses < 12 + 2 * DESIGN_SKILLS.length; presses += 1) {
		await page.keyboard.press('Tab');
		names.push(
			await page.evaluate(
				() =>
					document.activeElement?.getAttribute('aria-label') ??
					document.activeElement?.textContent?.trim() ??
					'',
			),
		);
	}
	expect(names).toEqual([
		'Open Vibeboard',
		'Open in new window',
		'Get started',
		'Quick start',
		'Install Codex',
		'Connect anyway: Codex',
		'Reconnect Gemini CLI',
		'Connect Copilot CLI',
		'Copy rule for agents',
		'Copy MCP setup',
		...DESIGN_SKILLS.flatMap(({ name }) => [`${name} on GitHub`, `Install ${name}`]),
		'Report an issue',
		'Changelog',
	]);
});

test('the Design skills card shows each skill with full credit before any state, and Install posts its id (13q)', async ({
	page,
}) => {
	await openSidebarHarness({ page });
	const card = sidebarSkillsCard(page);
	await expect(card).toBeVisible();
	const rows = card.getByRole('listitem');
	await expect(rows).toHaveCount(DESIGN_SKILLS.length);
	for (const [index, skill] of DESIGN_SKILLS.entries()) {
		const row = rows.nth(index);
		await expect(row.getByText(skill.name, { exact: true })).toBeVisible();
		await expect(row.getByText(skill.license, { exact: true })).toBeVisible();
		await expect(row.getByText(creditLine(skill), { exact: true })).toBeVisible();
		await expect(
			row.getByRole('link', { name: `${skill.name} on GitHub`, exact: true }),
		).toHaveAttribute('href', skill.githubUrl);
	}
	await card.getByRole('button', { name: 'Install Impeccable', exact: true }).click();
	const actions = (await sidebarActions(page)).filter(
		(message) => !isMessageOfType(message, 'sidebar:ready'),
	);
	expect(actions).toEqual([{ type: 'sidebar:install-skill', skill: 'impeccable' }]);
});

test('an installed skill shows Installed and Install again, the other rows Install', async ({
	page,
}) => {
	await openSidebarHarness({ page });
	const card = sidebarSkillsCard(page);
	await expect(card.getByText('Installed', { exact: true })).toHaveCount(0);
	await card.getByRole('button', { name: 'Install Impeccable', exact: true }).focus();
	await postSidebarState(page, { ...FULL_SIDEBAR_STATE, installedSkills: ['impeccable', 'nope'] });
	const again = card.getByRole('button', { name: 'Install again: Impeccable', exact: true });
	await expect(again).toBeFocused();
	const row = card.getByRole('listitem').first();
	await expect(row.getByText('Installed', { exact: true })).toBeVisible();
	await expect(row.getByText('Apache-2.0', { exact: true })).toBeVisible();
	await expect(card.getByText('Installed', { exact: true })).toHaveCount(1);
	await expect(card.getByRole('button', { name: /^Install (?!again)/ })).toHaveCount(
		DESIGN_SKILLS.length - 1,
	);
	await again.click();
	const actions = (await sidebarActions(page)).filter(
		(message) => !isMessageOfType(message, 'sidebar:ready'),
	);
	expect(actions).toEqual([{ type: 'sidebar:install-skill', skill: 'impeccable' }]);
});
