import { expect, type Locator, type Page, test } from '@playwright/test';

import { hashHtml } from '../../src/disk/hash';
import type { FrameForwardId } from '../../src/webview/frame/forwardKeys';
import type {
	PanelCommand,
	PostedCanvasFrame,
	PostedComment,
} from '../../src/webview/hostMessages';
import { parseSavedStageView } from '../../src/webview/savedState';
import {
	ariaKeyshortcuts,
	type Platform,
	SHORTCUTS,
	type ShortcutId,
	sheetGroups,
	shortcutTitle,
} from '../../src/webview/shortcuts';
import { NUDGE_STEP } from '../../src/webview/stageGeometry';
import {
	boxOf,
	canvasUpdated,
	centerOf,
	clickAt,
	clickChrome,
	editFrame,
	enterEditMode,
	frameBox,
	frameElementBox,
	frameOf,
	inspector,
	isMessageOfType,
	nextAnimationFrame,
	openHarness,
	pageButton,
	pagesMenu,
	panel,
	panelToggle,
	picksOf,
	pinOf,
	popover,
	posted,
	postToChrome,
	savedRecord,
	stageBox,
	stopLabel,
	untilHeightReported,
	zoomSelect,
} from './harness';

// The key table, proven in the chrome (13g1). Reading order: a, b (top row), c, t (the tile).

const shortPage = (body: string): string =>
	`<!doctype html><html><head><meta charset="utf-8"><style>body { margin: 0; padding: 24px; font: 16px/1.4 sans-serif; }</style></head><body>${body}</body></html>`;

const frame = (
	overrides: Pick<PostedCanvasFrame, 'id' | 'label' | 'x' | 'y' | 'html'>,
): PostedCanvasFrame => ({
	width: 400,
	generation: 1,
	hash: hashHtml(overrides.id),
	canUndo: false,
	canRedo: false,
	...overrides,
});

// The edit fixture, with history both ways so a pick in it gives Undo and Redo something to step.
const FRAME_A: PostedCanvasFrame = {
	...editFrame({ id: 'a', label: 'Edit' }),
	canUndo: true,
	canRedo: true,
};

const FRAME_B = frame({
	id: 'b',
	label: 'Hero',
	x: 900,
	y: 0,
	html: shortPage(
		'<section id="hero"><h2 id="one">One</h2><p id="two">Two</p><p id="three">Three</p></section>',
	),
});

// Shows the last key its own listener saw.
const FRAME_C = frame({
	id: 'c',
	label: 'Keys',
	x: 0,
	y: 2000,
	html: shortPage(
		'<p id="typed">none</p><script>document.addEventListener("keydown", (event) => { document.getElementById("typed").textContent = event.key; });</script>',
	),
});

const TILE = frame({ id: 't', label: 'Empty', x: 900, y: 2000, html: '' });

const FRAMES = [FRAME_A, FRAME_B, FRAME_C, TILE];

const openStage = async (page: Page, zoom = 1): Promise<void> => {
	await openHarness(page, { savedView: { x: 0, y: 0, zoom } });
	await postToChrome(page, canvasUpdated(FRAMES));
	for (const id of ['a', 'b', 'c']) {
		await untilHeightReported(page, id);
	}
};

type Mode = 'Interact' | 'Edit' | 'Comment';

const modeButton = (page: Page, mode: Mode): Locator =>
	page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: mode, exact: true });

const expectMode = (page: Page, mode: Mode): Promise<void> =>
	expect(modeButton(page, mode)).toHaveAttribute('aria-pressed', 'true');

const labelOf = (page: Page, frameId: string): Locator =>
	page.locator(`[data-cd-frame-label="${frameId}"]`);

const iframeOf = (page: Page, frameId: string): Locator =>
	page.locator(`[data-cd-frame-id="${frameId}"] iframe`);

const focusFrame = (page: Page, frameId: string): Promise<void> => iframeOf(page, frameId).focus();

const zoomOf = async (page: Page): Promise<number | undefined> =>
	parseSavedStageView((await savedRecord(page)).stageView)?.zoom;

const viewOf = async (page: Page): Promise<string> =>
	JSON.stringify(parseSavedStageView((await savedRecord(page)).stageView));

const sheet = (page: Page): Locator =>
	page.getByRole('dialog', { name: 'Keyboard shortcuts', exact: true });

const field = (page: Page, name: string): Locator =>
	inspector(page).locator(`[data-cd-field="${name}"]`);

const ofType = async (page: Page, type: string): Promise<Record<string, unknown>[]> =>
	(await posted(page)).filter((data): data is Record<string, unknown> =>
		isMessageOfType(data, type),
	);

const platformOf = async (page: Page): Promise<Platform> =>
	(await page.evaluate(() => /Mac/.test(navigator.userAgent))) ? 'mac' : 'other';

// Clicks the element's centre in frame `frameId` and waits for the pick.
const pickIn = async (page: Page, frameId: string, selector: string): Promise<void> => {
	const picks = (await picksOf(page, frameId)).length;
	await clickAt(page, centerOf(await frameElementBox({ page, frameId, selector })));
	await expect.poll(async () => (await picksOf(page, frameId)).length).toBeGreaterThan(picks);
};

// undefined before the first pick, so expect.poll retries instead of failing on a late pick.
const pickedSelector = async (page: Page, frameId: string): Promise<string | null | undefined> =>
	(await picksOf(page, frameId)).at(-1)?.selector;

// One expectation per `anywhere` row. Each runs in Edit mode from the stop (chrome focus) and from
// focus inside frame a: every `anywhere` row is also forwarded from an Edit frame.
type AnywhereRow = {
	press: string;
	zoom?: number;
	before?: (page: Page) => Promise<void>;
	check: (page: Page) => Promise<void>;
};

const historyStep = (step: 'undo' | 'redo') => async (page: Page) => {
	await expect.poll(async () => (await ofType(page, 'artboard:history')).length).toBe(1);
	expect((await ofType(page, 'artboard:history'))[0]).toMatchObject({ step, frameId: 'a' });
};

const zoomBecomes = (zoom: number) => async (page: Page) => {
	await expect.poll(() => zoomOf(page)).toBeCloseTo(zoom, 5);
};

const stopMovesTo = (frameId: string) => async (page: Page) => {
	await expect(labelOf(page, frameId)).toBeFocused();
	await expect(stopLabel(page)).toHaveAttribute('data-cd-frame-label', frameId);
};

// 13g2: the host opens Go to; the chrome only posts.
const goToPosted = (count: number) => async (page: Page) => {
	await nextAnimationFrame(page);
	await expect.poll(async () => (await ofType(page, 'panel:go-to')).length).toBe(count);
	expect(await ofType(page, 'panel:go-to')).toEqual(
		Array.from({ length: count }, () => ({ type: 'panel:go-to' })),
	);
};

// element-delete and the moves are forwarded but matched on a stop: OTHER_ROWS rows.
type StopForwardId = 'element-delete' | 'element-move-earlier' | 'element-move-later';
const ANYWHERE: Record<Exclude<FrameForwardId, StopForwardId>, AnywhereRow> = {
	'mode-interact': { press: 'v', check: (page) => expectMode(page, 'Interact') },
	// E toggles Edit back off, as the Edit button does.
	'mode-edit': { press: 'e', check: (page) => expectMode(page, 'Interact') },
	'mode-comment': { press: 'c', check: (page) => expectMode(page, 'Comment') },
	'comments-panel': {
		press: 'Shift+KeyC',
		check: (page) => expect(panel(page)).toBeVisible(),
	},
	'fit-all': {
		press: 'Shift+Digit1',
		check: async (page) => {
			await expect.poll(() => zoomOf(page)).toBeLessThan(1);
		},
	},
	// From 50% on a small pick: zooms in.
	'zoom-selection': {
		press: 'Shift+Digit2',
		zoom: 0.5,
		before: (page) => pickIn(page, 'a', '#title'),
		check: async (page) => {
			await expect.poll(() => zoomOf(page)).toBeGreaterThan(0.5);
		},
	},
	'zoom-100': { press: 'Shift+Digit0', zoom: 0.5, check: zoomBecomes(1) },
	'zoom-in': { press: 'Shift+Equal', check: zoomBecomes(1.1) },
	'zoom-out': { press: 'Minus', check: zoomBecomes(0.9) },
	'next-frame': { press: 'n', check: stopMovesTo('b') },
	'prev-frame': { press: 'Shift+KeyN', check: stopMovesTo('t') },
	shortcuts: { press: 'Shift+Slash', check: (page) => expect(sheet(page)).toBeVisible() },
	undo: {
		press: 'ControlOrMeta+z',
		before: (page) => pickIn(page, 'a', '#title'),
		check: historyStep('undo'),
	},
	redo: {
		press: 'ControlOrMeta+Shift+z',
		before: (page) => pickIn(page, 'a', '#title'),
		check: historyStep('redo'),
	},
	escape: { press: 'Escape', check: (page) => expectMode(page, 'Interact') },
	'go-to': { press: 'g', check: goToPosted(1) },
};

const ENTER_TITLE = 'Enter on a stop enters the frame: Interact focuses it, Edit and Comment pick';
const NUDGE_TITLE = 'Escape mid-nudge cancels only the nudge';
const WIDTH_TITLE = 'Alt+→ on a stop in Edit widens the frame by 8 and posts one frame:place';
const SIBLINGS_TITLE = 'arrows step parent, child and siblings in a three-child hero';

// 13l's rows are proven in frameActions.spec.ts.
const RENAME_TITLE = 'F2 on a stop opens the rename field; Enter posts frame:rename';
const DELETE_TITLE = 'Delete posts frame:delete with the hash; Undo restores and focuses the label';

// 13k's handle rows are proven in sidePanels.spec.ts.
const HANDLE_KEYS_TITLE =
	'each handle: Tab reaches it; arrows, Shift+arrows, Home and End resize it';

// 13m's row is proven in deleteElement.spec.ts.
const ELEMENT_DELETE_TITLE =
	'Backspace on a stop with the Edit pick deletes the element, not the frame';

// 13n1's rows are proven in moveElement.spec.ts.
const ELEMENT_MOVE_TITLE = 'Alt+↓ on the stop with an Edit pick moves it; no pick posts nothing';

// The stop and in-frame rows: the test that proves each.
const OTHER_ROWS: Record<Exclude<ShortcutId, FrameForwardId> | StopForwardId, string> = {
	'element-delete': ELEMENT_DELETE_TITLE,
	'element-move-earlier': ELEMENT_MOVE_TITLE,
	'element-move-later': ELEMENT_MOVE_TITLE,
	'frame-enter': ENTER_TITLE,
	'frame-nudge': NUDGE_TITLE,
	'frame-width': WIDTH_TITLE,
	'frame-rename': RENAME_TITLE,
	'frame-delete': DELETE_TITLE,
	'pick-parent': SIBLINGS_TITLE,
	'pick-child': SIBLINGS_TITLE,
	'pick-prev': SIBLINGS_TITLE,
	'pick-next': SIBLINGS_TITLE,
	'panel-resize': HANDLE_KEYS_TITLE,
	'panel-resize-ends': HANDLE_KEYS_TITLE,
};

test('every keyed row of the key table has an expectation here', () => {
	const keyed = SHORTCUTS.filter((row) => row.keys.length > 0).map((row) => row.id);
	expect([...Object.keys(ANYWHERE), ...Object.keys(OTHER_ROWS)].sort()).toEqual([...keyed].sort());
	expect(
		SHORTCUTS.filter((row) => row.scope === 'anywhere')
			.map((row) => row.id)
			.sort(),
	).toEqual(Object.keys(ANYWHERE).sort());
});

for (const [id, row] of Object.entries(ANYWHERE)) {
	for (const from of ['the stop', 'an Edit frame'] as const) {
		test(`${id} (${row.press}) from ${from}`, async ({ page }) => {
			await openStage(page, row.zoom);
			await enterEditMode(page);
			await row.before?.(page);
			await (from === 'the stop' ? stopLabel(page).focus() : focusFrame(page, 'a'));
			await page.keyboard.press(row.press);
			await row.check(page);
		});
	}
}

test('an Interact frame forwards only C and Escape; other keys reach the design', async ({
	page,
}) => {
	await openStage(page);
	const typed = (await frameOf(page, 'c')).locator('#typed');
	await focusFrame(page, 'c');
	await page.keyboard.press('e');
	await expect(typed).toHaveText('e');
	await page.keyboard.press('n');
	await expect(typed).toHaveText('n');
	await expectMode(page, 'Interact');
	await expect(iframeOf(page, 'c')).toBeFocused();
	await page.keyboard.press('c');
	await expectMode(page, 'Comment');

	await clickChrome(modeButton(page, 'Interact'));
	await focusFrame(page, 'c');
	// Rung 6: Escape from an Interact frame goes to that frame's stop.
	await page.keyboard.press('Escape');
	await expect(labelOf(page, 'c')).toBeFocused();
});

test('an Edit frame keeps forwarded keys from the design', async ({ page }) => {
	await openStage(page);
	await enterEditMode(page);
	const typed = (await frameOf(page, 'c')).locator('#typed');
	await focusFrame(page, 'c');
	await page.keyboard.press('n');
	await expect(labelOf(page, 'b')).toBeFocused();
	expect(await typed.textContent()).toBe('none');
});

// What a design's own script can do: post cd:key from its window.
const forgeFrameKey = async (page: Page, frameId: string, key: string): Promise<void> => {
	await (
		await frameOf(page, frameId)
	).evaluate(
		(data) => {
			window.parent.postMessage(data, '*');
		},
		{ type: 'cd:key', key },
	);
};

test('with the add-comment popover open, even the focused frame forwards nothing', async ({
	page,
}) => {
	await openStage(page);
	await clickChrome(modeButton(page, 'Comment'));
	await pickIn(page, 'a', '#title');
	const composer = popover(page).getByRole('textbox', { name: 'Comment' });
	await expect(composer).toBeFocused();
	await page.keyboard.type('Draft');
	await focusFrame(page, 'a');
	await expect(popover(page)).toBeVisible();
	await forgeFrameKey(page, 'a', 'mode-interact');
	await nextAnimationFrame(page);
	await expectMode(page, 'Comment');
	await expect(composer).toHaveValue('Draft');
});

test('no row fires from an inspector text field, the comment composer or the Pages menu', async ({
	page,
}) => {
	await openStage(page);
	await enterEditMode(page);
	await pickIn(page, 'a', '#title');
	await field(page, 'text').focus();
	await page.keyboard.press('v');
	await page.keyboard.press('Shift+Digit1');
	await expectMode(page, 'Edit');
	await expect(field(page, 'text')).toHaveValue(/v/);
	expect(await zoomOf(page)).toBe(1);
	await page.keyboard.press('Escape');

	await clickChrome(modeButton(page, 'Comment'));
	await pickIn(page, 'a', '#title');
	const composer = popover(page).getByRole('textbox', { name: 'Comment' });
	await expect(composer).toBeFocused();
	await page.keyboard.press('e');
	await expectMode(page, 'Comment');
	await expect(composer).toHaveValue('e');
	await clickChrome(modeButton(page, 'Interact'));
	await expect(popover(page)).toBeHidden();

	await clickChrome(pageButton(page));
	await expect(pagesMenu(page)).toBeVisible();
	await page.keyboard.press('e');
	await page.keyboard.press('Shift+Slash');
	await expectMode(page, 'Interact');
	await expect(sheet(page)).toBeHidden();
});

test('with the add-comment popover open, the stop takes Escape as cancel and ignores V', async ({
	page,
}) => {
	await openStage(page);
	await clickChrome(modeButton(page, 'Comment'));
	await pickIn(page, 'a', '#title');
	await expect(popover(page)).toBeVisible();
	await labelOf(page, 'a').focus();
	await page.keyboard.press('v');
	await nextAnimationFrame(page);
	await expectMode(page, 'Comment');
	await expect(popover(page)).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(popover(page)).toBeHidden();
	await expectMode(page, 'Comment');
});

test('the Escape ladder from an Edit pick in the frame: deselect, Interact, then the stop', async ({
	page,
}) => {
	await openStage(page);
	await enterEditMode(page);
	await pickIn(page, 'a', '#title');
	await expect(iframeOf(page, 'a')).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(inspector(page).getByText('No element selected')).toBeVisible();
	await expectMode(page, 'Edit');
	await expect(iframeOf(page, 'a')).toBeFocused();
	await page.keyboard.press('Escape');
	await expectMode(page, 'Interact');
	await expect(iframeOf(page, 'a')).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(labelOf(page, 'a')).toBeFocused();
});

test(NUDGE_TITLE, async ({ page }) => {
	await openStage(page);
	await enterEditMode(page);
	await labelOf(page, 'a').focus();
	await nextAnimationFrame(page);
	const start = await frameBox(page, 'a');
	await page.keyboard.down('ArrowRight');
	await expect.poll(async () => (await frameBox(page, 'a')).x).toBeCloseTo(start.x + NUDGE_STEP, 0);
	await page.keyboard.press('Escape');
	await expect.poll(() => frameBox(page, 'a')).toEqual(start);
	await page.keyboard.up('ArrowRight');
	await nextAnimationFrame(page);
	expect(await ofType(page, 'frame:place')).toHaveLength(0);
	await expectMode(page, 'Edit');
});

test('Escape in a drafted inspector field reverts it, keeps the pick and focuses the frame', async ({
	page,
}) => {
	await openStage(page);
	await enterEditMode(page);
	await pickIn(page, 'a', '#title');
	const title = (await frameOf(page, 'a')).locator('#title');
	await field(page, 'text').fill('Draft');
	await expect(title).toHaveText('Draft');
	await page.keyboard.press('Escape');
	await expect(title).toHaveText('Title');
	await expect(field(page, 'text')).toHaveValue('Title');
	await expect(iframeOf(page, 'a')).toBeFocused();
	await expect(inspector(page).getByText('Edit › h1')).toBeVisible();
	await nextAnimationFrame(page);
	expect(await ofType(page, 'artboard:edit')).toHaveLength(0);
});

const COMMENT_BASE: PostedComment = {
	frameId: 'a',
	id: 'c-title',
	selector: '#title',
	tagName: 'h1',
	text: 'Title',
	rect: { x: 24, y: 24, width: 752, height: 45 },
	pin: { x: 0.25, y: 0.5 },
	body: 'Title',
	isPage: false,
	status: 'open',
	createdAt: '2026-10-27T10:00:00.000Z',
	replies: [],
	stale: false,
	targetMissing: false,
};

test('Tab goes to the one stop, then each pin, then out; never into a design', async ({ page }) => {
	await openStage(page);
	await postToChrome(page, {
		type: 'comments:updated',
		pageId: 'page-1',
		comments: [
			COMMENT_BASE,
			{ ...COMMENT_BASE, id: 'c-padded', selector: '#padded', tagName: 'div', body: 'Padded' },
		],
	});
	await expect(pinOf(page, 'c-title')).toBeVisible();
	await expect(pinOf(page, 'c-padded')).toBeVisible();
	await expect(page.locator('[data-cd-frame-label][tabindex="0"]')).toHaveCount(1);
	await expect(page.locator('[data-cd-frame-id] iframe:not([tabindex="-1"])')).toHaveCount(0);

	await stopLabel(page).focus();
	const pins: string[] = [];
	for (let press = 0; press < 2; press += 1) {
		await page.keyboard.press('Tab');
		pins.push(await page.evaluate(() => document.activeElement?.getAttribute('data-cd-pin') ?? ''));
	}
	expect(pins.sort()).toEqual(['c-padded', 'c-title']);
	await page.keyboard.press('Tab');
	const after = await page.evaluate(() => ({
		tag: document.activeElement?.tagName,
		inStage: document.activeElement?.closest('.viewport') != null,
	}));
	expect(after.tag).not.toBe('IFRAME');
	expect(after.inStage).toBe(false);
});

test('N and Shift+N visit every frame in reading order, tile included, one pan each', async ({
	page,
}) => {
	await openStage(page);
	await labelOf(page, 'a').focus();
	const visit = async (key: string, order: string[]): Promise<void> => {
		for (const id of order) {
			const before = await viewOf(page);
			await page.keyboard.press(key);
			await expect(labelOf(page, id)).toBeFocused();
			await expect.poll(() => viewOf(page)).not.toBe(before);
			// The frame and its label band above it are centred.
			const stage = centerOf(await stageBox(page));
			const frameShown = await frameBox(page, id);
			const label = await boxOf(labelOf(page, id));
			expect(Math.abs(frameShown.x + frameShown.width / 2 - stage.x)).toBeLessThanOrEqual(2);
			expect(
				Math.abs((label.y + frameShown.y + frameShown.height) / 2 - stage.y),
			).toBeLessThanOrEqual(2);
		}
	};
	await visit('n', ['b', 'c', 't', 'a']);
	await visit('Shift+KeyN', ['t', 'c', 'b', 'a']);
});

test(ENTER_TITLE, async ({ page }) => {
	await openStage(page);
	const typed = (await frameOf(page, 'c')).locator('#typed');
	await labelOf(page, 'c').focus();
	await page.keyboard.press('Enter');
	await expect(iframeOf(page, 'c')).toBeFocused();
	await page.keyboard.press('x');
	await expect(typed).toHaveText('x');

	// A tile has no document: Enter does nothing.
	await labelOf(page, 't').focus();
	await page.keyboard.press('Enter');
	await nextAnimationFrame(page);
	await expect(labelOf(page, 't')).toBeFocused();

	await enterEditMode(page);
	await labelOf(page, 'b').focus();
	await page.keyboard.press('Enter');
	await expect(iframeOf(page, 'b')).toBeFocused();
	await expect(inspector(page).getByText('Hero › section')).toBeVisible();
	expect(await pickedSelector(page, 'b')).toBe('#hero');

	await clickChrome(modeButton(page, 'Comment'));
	await labelOf(page, 'b').focus();
	await page.keyboard.press('Enter');
	await expect(popover(page)).toBeVisible();
});

test(WIDTH_TITLE, async ({ page }) => {
	await openStage(page);
	await enterEditMode(page);
	await labelOf(page, 'a').focus();
	await page.keyboard.press('Alt+ArrowRight');
	await expect.poll(async () => (await ofType(page, 'frame:place')).length).toBe(1);
	expect((await ofType(page, 'frame:place'))[0]).toMatchObject({
		id: 'a',
		x: 0,
		y: 0,
		width: FRAME_A.width + NUDGE_STEP,
	});
});

test(SIBLINGS_TITLE, async ({ page }) => {
	await openStage(page);
	await enterEditMode(page);
	const hint = page.locator('.mode-hint');
	await expect(hint).toContainText('Click an element to edit');
	await labelOf(page, 'b').focus();
	await page.keyboard.press('Enter');
	await expect.poll(() => pickedSelector(page, 'b')).toBe('#hero');
	await expect(hint).toHaveText(
		'↑↓ parent / child · ←→ sibling · Esc deselect · ⌫ delete · Alt+↑↓ move',
	);

	const step = async (key: string, selector: string): Promise<void> => {
		await page.keyboard.press(key);
		await expect.poll(() => pickedSelector(page, 'b')).toBe(selector);
	};
	await step('ArrowDown', '#one');
	await step('ArrowRight', '#two');
	await step('ArrowRight', '#three');
	// No wrap at the end.
	const picks = (await picksOf(page, 'b')).length;
	await page.keyboard.press('ArrowRight');
	await nextAnimationFrame(page);
	expect((await picksOf(page, 'b')).slice(picks).map((pick) => pick.selector)).not.toContain(
		'#one',
	);
	expect(await pickedSelector(page, 'b')).toBe('#three');
	await step('ArrowLeft', '#two');
	await step('ArrowUp', '#hero');
	await page.keyboard.press('Escape');
	await expect(hint).toContainText('Click an element to edit');
});

test('? opens the sheet with every keyed row; closing it returns focus', async ({ page }) => {
	await openStage(page);
	const platform = await platformOf(page);
	await stopLabel(page).focus();
	await page.keyboard.press('Shift+Slash');
	await expect(sheet(page)).toBeVisible();
	const rendered = await sheet(page).evaluate((dialog) =>
		[...dialog.querySelectorAll('section')].map((section) => ({
			group: section.querySelector('h3')?.textContent?.trim(),
			rows: [...section.querySelectorAll('dt')].map((term) => ({
				keys: [...term.querySelectorAll('kbd')].map((key) => key.textContent),
				label: term.nextElementSibling?.textContent?.trim(),
			})),
		})),
	);
	expect(rendered).toEqual(
		sheetGroups(platform).map((group) => ({
			group: group.group,
			rows: group.rows.map((row) => ({ keys: row.keys, label: row.label })),
		})),
	);
	// Already open: ? again changes nothing.
	await page.keyboard.press('Shift+Slash');
	await page.keyboard.press('Escape');
	await expect(sheet(page)).toBeHidden();
	await expect(labelOf(page, 'a')).toBeFocused();
});

test('every mapped control has the title and aria-keyshortcuts of the table (the zoom select the title only)', async ({
	page,
}) => {
	await openStage(page);
	const platform = await platformOf(page);
	await enterEditMode(page);
	await pickIn(page, 'a', '#title');
	const controls: [Locator, string, ShortcutId | ShortcutId[]][] = [
		[modeButton(page, 'Interact'), 'Interact', 'mode-interact'],
		[modeButton(page, 'Edit'), 'Edit', 'mode-edit'],
		[modeButton(page, 'Comment'), 'Comment', 'mode-comment'],
		[page.getByRole('button', { name: 'Fit all' }), 'Fit all', 'fit-all'],
		[zoomSelect(page), 'Zoom', ['zoom-in', 'zoom-out', 'zoom-100']],
		[panelToggle(page), 'Comments', 'comments-panel'],
		[inspector(page).getByRole('button', { name: /^Undo/ }), 'Undo in Edit', 'undo'],
		[inspector(page).getByRole('button', { name: /^Redo/ }), 'Redo in Edit', 'redo'],
		[
			inspector(page).getByRole('button', { name: 'Move earlier' }),
			'Move earlier',
			'element-move-earlier',
		],
		[
			inspector(page).getByRole('button', { name: 'Move later' }),
			'Move later',
			'element-move-later',
		],
	];
	for (const [control, name, ids] of controls) {
		const text = shortcutTitle(name, ids, platform);
		// 15a: the move buttons draw their own tooltip instead of the native title.
		if (name === 'Move earlier' || name === 'Move later') {
			await expect(control).not.toHaveAttribute('title');
			await expect(inspector(page).locator('[data-cd-tooltip]').getByText(text)).toHaveCount(1);
		} else {
			await expect(control).toHaveAttribute('title', text);
		}
		// F-254: a focused select never takes the zoom keys, so it does not announce them.
		if (name === 'Zoom') {
			await expect(control).not.toHaveAttribute('aria-keyshortcuts');
		} else {
			await expect(control).toHaveAttribute('aria-keyshortcuts', ariaKeyshortcuts(ids, platform));
		}
	}
	await expect(labelOf(page, 'a')).toHaveAttribute(
		'aria-keyshortcuts',
		ariaKeyshortcuts(
			[
				'frame-enter',
				'frame-nudge',
				'frame-width',
				'frame-rename',
				'frame-delete',
				'element-move-earlier',
				'element-move-later',
			],
			platform,
		),
	);
	await expect(labelOf(page, 'a')).toHaveAccessibleName('Frame Edit, 800 px wide');
});

test('Cmd/Ctrl+Z undoes from the stop after switching to Interact; with nothing to undo it passes on', async ({
	page,
}) => {
	await openStage(page);
	await page.evaluate(() => {
		// Capture, after the chrome's own: its undo stops propagation, which ends the bubble phase.
		window.addEventListener(
			'keydown',
			(event) => {
				document.body.dataset.prevented = String(event.defaultPrevented);
			},
			true,
		);
	});
	const prevented = () => page.evaluate(() => document.body.dataset.prevented);

	// No history target in Interact: not prevented, nothing posted.
	await stopLabel(page).focus();
	await page.keyboard.press('ControlOrMeta+z');
	expect(await prevented()).toBe('false');
	await nextAnimationFrame(page);
	expect(await ofType(page, 'artboard:history')).toHaveLength(0);

	await enterEditMode(page);
	await pickIn(page, 'a', '#title');
	await clickChrome(modeButton(page, 'Interact'));
	await stopLabel(page).focus();
	await page.keyboard.press('ControlOrMeta+z');
	await historyStep('undo')(page);
	expect(await prevented()).toBe('true');
});

test('Escape from an off-screen Interact frame pans its stop into view', async ({ page }) => {
	await openStage(page);
	await focusFrame(page, 'c');
	await page.keyboard.press('Escape');
	await expect(labelOf(page, 'c')).toBeFocused();
	await expect
		.poll(async () => {
			const stage = await stageBox(page);
			const label = await boxOf(labelOf(page, 'c'));
			return label.y >= stage.y && label.y + label.height <= stage.y + stage.height;
		})
		.toBe(true);
});

test('Shift+C from inside the comments panel closes it and focus goes to the stop', async ({
	page,
}) => {
	await openStage(page);
	await postToChrome(page, {
		type: 'comments:updated',
		pageId: 'page-1',
		comments: [COMMENT_BASE],
	});
	await stopLabel(page).focus();
	await page.keyboard.press('Shift+KeyC');
	await expect(panel(page)).toBeVisible();
	await panel(page).getByRole('button').first().focus();
	await page.keyboard.press('Shift+KeyC');
	await expect(panel(page)).toBeHidden();
	await expect(labelOf(page, 'a')).toBeFocused();
});

test('Enter and ↓ reach the children of a display: contents wrapper', async ({ page }) => {
	await openHarness(page, { savedView: { x: 0, y: 0, zoom: 1 } });
	await postToChrome(
		page,
		canvasUpdated([
			frame({
				id: 'w',
				label: 'Wrapped',
				x: 0,
				y: 0,
				html: shortPage('<div id="wrap" style="display: contents"><p id="inner">Inner</p></div>'),
			}),
		]),
	);
	await untilHeightReported(page, 'w');
	await enterEditMode(page);
	await labelOf(page, 'w').focus();
	await page.keyboard.press('Enter');
	await expect.poll(() => pickedSelector(page, 'w')).toBe('#wrap');
	await page.keyboard.press('ArrowDown');
	await expect.poll(() => pickedSelector(page, 'w')).toBe('#inner');
});

test('a held width key on a removed frame does not carry over to the next stop', async ({
	page,
}) => {
	await openStage(page);
	// Edit: outside it Alt+→ starts no hold, and this would pass without one (15c).
	await enterEditMode(page);
	await labelOf(page, 'a').focus();
	await page.keyboard.down('Alt');
	await page.keyboard.down('ArrowRight');
	await postToChrome(page, canvasUpdated([FRAME_B, FRAME_C, TILE]));
	await expect(labelOf(page, 'a')).toHaveCount(0);
	await page.keyboard.up('ArrowRight');
	await page.keyboard.up('Alt');
	await labelOf(page, 'b').focus();
	await page.keyboard.press('ArrowRight');
	await expect.poll(async () => (await ofType(page, 'frame:place')).length).toBe(1);
	expect((await ofType(page, 'frame:place'))[0]).toMatchObject({
		id: 'b',
		x: FRAME_B.x + NUDGE_STEP,
		width: FRAME_B.width,
	});
});

// 13g2: Go to's panel:reveal-frame.
const flashOf = (page: Page): Locator => page.locator('[data-cd-flash]');

const onPage = (pageId: string, frames: PostedCanvasFrame[]) => ({
	...canvasUpdated(frames),
	pageId,
	pages: [
		{ id: 'page-1', title: 'Page 1', updatedAt: null },
		{ id: 'page-2', title: 'Page 2', updatedAt: null },
	],
});

const expectShown = async (page: Page, frameId: string): Promise<void> => {
	await expect(flashOf(page)).toHaveCount(1);
	await expect(stopLabel(page)).toHaveAttribute('data-cd-frame-label', frameId);
	// Centred by a committed view (revealFrame), not by the browser scrolling focus into view.
	await expect
		.poll(async () => {
			const stage = centerOf(await stageBox(page));
			const shown = await frameBox(page, frameId);
			return Math.abs(shown.x + shown.width / 2 - stage.x) <= 2;
		})
		.toBe(true);
	expect(JSON.parse(await viewOf(page))).not.toEqual({ x: 0, y: 0, zoom: 1 });
};

test('a reveal on the staged page centres, flashes and stops on its frame', async ({ page }) => {
	await openStage(page);
	await postToChrome(page, { type: 'panel:reveal-frame', pageId: 'page-1', frameId: 'c' });
	await expectShown(page, 'c');
});

// The outbox sends the page's view first; the reveal follows before any view commits.
test('a reveal right after its page stages waits for the first committed view', async ({
	page,
}) => {
	await openHarness(page, { savedView: { x: 0, y: 0, zoom: 1 } });
	await page.evaluate(
		(messages) => {
			for (const message of messages) {
				window.postMessage(message, '*');
			}
		},
		[onPage('page-2', FRAMES), { type: 'panel:reveal-frame', pageId: 'page-2', frameId: 'c' }],
	);
	await expectShown(page, 'c');
});

test('a reveal for a page that is not staged is dropped, even when that page stages next', async ({
	page,
}) => {
	await openHarness(page, { savedView: { x: 0, y: 0, zoom: 1 } });
	await postToChrome(page, { type: 'panel:reveal-frame', pageId: 'page-2', frameId: 'c' });
	await postToChrome(page, onPage('page-1', FRAMES));
	await untilHeightReported(page, 'a');
	await postToChrome(page, { type: 'panel:reveal-frame', pageId: 'page-2', frameId: 'c' });
	await postToChrome(page, onPage('page-2', FRAMES));
	await untilHeightReported(page, 'a');
	await nextAnimationFrame(page);
	await expect(flashOf(page)).toHaveCount(0);
	await expect(stopLabel(page)).not.toHaveAttribute('data-cd-frame-label', 'c');
});

test('13g2: the Go to chord posts once from an Edit frame, never from the chrome', async ({
	page,
}) => {
	await openStage(page);
	await enterEditMode(page);
	await stopLabel(page).focus();
	await page.keyboard.press('ControlOrMeta+Shift+KeyO');
	await goToPosted(0)(page);
	await focusFrame(page, 'a');
	await page.keyboard.press('ControlOrMeta+Shift+KeyO');
	await goToPosted(1)(page);
});

test('13g2: G from an Interact frame reaches the design, not Go to', async ({ page }) => {
	await openStage(page);
	const typed = (await frameOf(page, 'c')).locator('#typed');
	await focusFrame(page, 'c');
	await page.keyboard.press('g');
	await expect(typed).toHaveText('g');
	await goToPosted(0)(page);
});

// 13g2: each palette panel:command has its key's effect.
const runCommand = (page: Page, command: PanelCommand): Promise<void> =>
	postToChrome(page, { type: 'panel:command', command });

const COMMANDS: Record<
	Exclude<PanelCommand, 'copy-open-comments'>,
	Pick<AnywhereRow, 'before' | 'check'>
> = {
	'fit-all': { check: ANYWHERE['fit-all'].check },
	'mode-interact': { before: enterEditMode, check: (page) => expectMode(page, 'Interact') },
	'mode-edit': { check: (page) => expectMode(page, 'Edit') },
	'mode-comment': { check: (page) => expectMode(page, 'Comment') },
	'comments-panel': { check: ANYWHERE['comments-panel'].check },
	shortcuts: { check: ANYWHERE.shortcuts.check },
};

for (const [command, row] of Object.entries(COMMANDS)) {
	test(`13g2: panel:command ${command} runs its key's action`, async ({ page }) => {
		await openStage(page);
		await row.before?.(page);
		await runCommand(page, command as PanelCommand);
		await row.check(page);
	});
}

test('13g2: panel:command copy-open-comments opens the panel and copies', async ({ page }) => {
	await openStage(page);
	await postToChrome(page, {
		type: 'comments:updated',
		pageId: 'page-1',
		comments: [COMMENT_BASE],
	});
	await expect(panel(page)).toBeHidden();
	await runCommand(page, 'copy-open-comments');
	await expect(panel(page)).toBeVisible();
	await expect.poll(async () => (await ofType(page, 'comment:copy-open')).length).toBe(1);
	const [request] = await ofType(page, 'comment:copy-open');
	await postToChrome(page, { type: 'ui:copied', requestId: String(request?.requestId), count: 1 });
	await expect(panel(page)).toContainText('Copied');
});

test('13g2: a panel:command whose key rule fails does nothing', async ({ page }) => {
	await openHarness(page, { savedView: { x: 0, y: 0, zoom: 1 } });
	await postToChrome(page, canvasUpdated([]));
	await runCommand(page, 'fit-all');
	await nextAnimationFrame(page);
	expect(await zoomOf(page)).toBe(1);

	await openStage(page);
	await clickChrome(modeButton(page, 'Comment'));
	await pickIn(page, 'a', '#title');
	await expect(popover(page)).toBeVisible();
	await runCommand(page, 'mode-edit');
	await nextAnimationFrame(page);
	await expectMode(page, 'Comment');
	await expect(popover(page)).toBeVisible();
});

test('13g2: a palette mode command sets its mode; run twice it stays', async ({ page }) => {
	await openStage(page);
	await runCommand(page, 'mode-edit');
	await expectMode(page, 'Edit');
	await runCommand(page, 'mode-edit');
	await nextAnimationFrame(page);
	await expectMode(page, 'Edit');
});
