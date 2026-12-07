import { expect, type Locator, type Page } from '@playwright/test';
import { boxOf, inspector, panel, panelToggle } from '../../harness';
import { openPanelUi, toolbar, unionOf } from '../interact';
import { type Session, settle, SHORT, type StateDefinition, withComments } from '../scene';
import { openEditMode, pickToEdit } from './inspector';

// 13k: the labelled toggle, the shared panel header, resize handles and the panels' limits.

export const sidePanelsStates: StateDefinition[] = [];

const sidePanelsState = (
	state: string,
	setup: string,
	run: (session: Session) => Promise<void>,
): void => {
	sidePanelsStates.push({ surface: 'side-panels', state, setup, run });
};

const handle = (page: Page, name: string): Locator => page.getByRole('separator', { name });

const bothPanels = async (page: Page): Promise<ReturnType<typeof unionOf>> =>
	unionOf([await boxOf(inspector(page)), await boxOf(panel(page))]);

// Edit mode on the edit fixture with the h1 picked, then the comments panel opened (no comments).
const openBoth = async (session: Session): Promise<void> => {
	await openEditMode(session);
	await pickToEdit(session.page, '#title');
	await openPanelUi(session.page);
};

sidePanelsState(
	'toggle-count-0',
	'No comments: the toolbar toggle reads Comments with no badge.',
	async ({ open, shoot, page }) => {
		await open({ definitions: [] });
		await expect(panelToggle(page)).toHaveAccessibleName('Comments');
		await settle(page);
		await shoot({ closeup: await boxOf(toolbar(page)) });
	},
);
sidePanelsState(
	'toggle-count-3',
	'Three unresolved comments: the toggle reads Comments with a 3 badge.',
	async ({ open, shoot, page }) => {
		await open({ definitions: SHORT.filter((item) => item.status !== 'resolved').slice(0, 3) });
		await expect(panelToggle(page)).toHaveAccessibleName('Comments, 3 unresolved');
		await settle(page);
		await shoot({ closeup: await boxOf(toolbar(page)) });
	},
);
sidePanelsState(
	'headers',
	'Edit mode with the h1 picked and the comments panel open: both panel headers (title, context, close).',
	async (session) => {
		const { page } = session;
		await openBoth(session);
		await settle(page);
		await session.shoot({ closeup: await bothPanels(page) });
	},
);
sidePanelsState(
	'inspector-min',
	'Edit mode, h1 picked, inspector handle focused and Home: the inspector at its 240px min (header ellipsis, one field column).',
	async (session) => {
		const { page } = session;
		await openEditMode(session);
		await pickToEdit(page, '#title');
		await handle(page, 'Resize inspector').focus();
		await page.keyboard.press('Home');
		await expect.poll(async () => (await boxOf(inspector(page))).width).toBe(240);
		await settle(page);
		await session.shoot({ closeup: await boxOf(inspector(page)) });
	},
);
sidePanelsState(
	'handle-focused',
	'Comments panel open, its resize handle focused by keyboard (Tab from the toggle).',
	async ({ open, shoot, page }) => {
		await open(withComments({ panel: true }));
		await panelToggle(page).focus();
		await page.keyboard.press('Tab');
		await expect(handle(page, 'Resize comments panel')).toBeFocused();
		await settle(page);
		await shoot({ closeup: await boxOf(panel(page)) });
	},
);
for (const [end, key] of [
	['min', 'Home'],
	['max', 'End'],
] as const) {
	sidePanelsState(
		`both-${end}`,
		`Edit mode with the comments panel open; ${key} on each handle: both panels at their ${end}.`,
		async (session) => {
			const { page } = session;
			await openBoth(session);
			for (const name of ['Resize inspector', 'Resize comments panel']) {
				await handle(page, name).focus();
				await page.keyboard.press(key);
			}
			await page.mouse.move(10, 400);
			await settle(page);
			await session.shoot();
		},
	);
}
sidePanelsState(
	'narrow-900',
	'A 900px-wide window, Edit mode with the comments panel open: comments at its 280 min, inspector 300, stage 320.',
	async (session) => {
		const { page } = session;
		await page.setViewportSize({ width: 900, height: 800 });
		await openBoth(session);
		await settle(page);
		await session.shoot();
	},
);
sidePanelsState(
	'toolbar-600',
	'Opened at 1280 with comments, then the window narrowed to 600px: the toolbar wraps.',
	async ({ open, shoot, page }) => {
		// Opened wide first: the scene waits for the comments' anchors, which need frames in view.
		await open(withComments());
		await page.setViewportSize({ width: 600, height: 800 });
		await settle(page);
		await shoot({ closeup: await boxOf(toolbar(page)) });
	},
);
