import { readFileSync } from 'node:fs';

import { expect, type Locator, type Page, test } from '@playwright/test';

import { type ArtboardEdit, editArtboardHtml } from '../../src/disk/artboardEdit';
import { parseArtboardDocument } from '../../src/disk/commentTarget';
import { hashHtml } from '../../src/disk/hash';
import { PICK_OUTDATED_MESSAGE } from '../../src/disk/layout';
import { sourceTaggedHtml } from '../../src/disk/sourceTags';
import type { PostedCanvasFrame, PostedComment } from '../../src/webview/hostMessages';
import {
	FULL_SIDEBAR_STATE,
	boxOf,
	canvasUpdated,
	editFrame,
	frameBox,
	frameOf,
	inspector,
	lastRequest,
	openHarness,
	openSidebarHarness,
	pageButton,
	pageRow,
	pagesMenu,
	panel,
	panelButton,
	pinOf,
	popover,
	postSidebarState,
	postToChrome,
	readEditFixture,
	readPickingFixture,
	requestsOf,
	sidebarActions,
	sidebarButton,
	sidebarCard,
	sidebarSkillsCard,
	stageBox,
	stopLabel,
	thread,
	untilHeightReported,
	zoomReadout,
	zoomSelect,
} from './harness';

// 13o: every panel and sidebar flow with the keyboard alone. Every user input is a key press; the
// harness only plays the host (postToChrome, postSidebarState). The guard test below holds the
// rule.

// guard:start
const ALLOWED_HARNESS = new Set([
	'openHarness',
	'postToChrome',
	'requestsOf',
	'lastRequest',
	'posted',
	'isMessageOfType',
	'canvasUpdated',
	'editFrame',
	'readPickingFixture',
	'readEditFixture',
	'frameOf',
	'untilHeightReported',
	'nextAnimationFrame',
	'boxOf',
	'frameBox',
	'stageBox',
	'stopLabel',
	'inspector',
	'pinOf',
	'pageButton',
	'pagesMenu',
	'pageRow',
	'thread',
	'threadButton',
	'popover',
	'commentButton',
	'editButton',
	'openSidebarHarness',
	'postSidebarState',
	'FULL_SIDEBAR_STATE',
	'sidebarButton',
	'sidebarCard',
	'sidebarSkillsCard',
	// Read-only locators and readers the spec list missed (recorded in the spec's Notes).
	'sidebarActions',
	'zoomSelect',
	'zoomReadout',
	'panel',
	'panelButton',
]);

// Only page.keyboard may press or type: a key per character, never a locator action.
const FORBIDDEN = [
	/\.click\(/,
	/\.dblclick\(/,
	/\.hover\(/,
	/\.focus\(/,
	/\.tap\(/,
	/(?<!page\.keyboard)\.press\(/,
	/\.fill\(/,
	/(?<!page\.keyboard)\.type\(/,
	/\.pressSequentially\(/,
	/\.selectOption\(/,
	/\.selectText\(/,
	/\.check\(/,
	/\.uncheck\(/,
	/\.setChecked\(/,
	/\.dragTo\(/,
	/\.dragAndDrop\(/,
	/\.setInputFiles\(/,
	/\.scrollIntoViewIfNeeded\(/,
	/\[\s*['"`](?:click|dblclick|hover|focus|tap|press|fill|type|check|dragTo)['"`]\s*\]/,
	/page\.mouse/,
	/page\.touchscreen/,
	/dispatchEvent\(/,
	// The allow-list reads only the brace form below: any other way in is refused.
	/import\(\s*['"`][^'"`]*harness/,
];

// The line-anchored markers: a quoted marker (as in this guard) never matches.
const GUARD_START = /^\/\/ guard:start$/m;
const GUARD_END = /^\/\/ guard:end$/m;
const HARNESS_FROM = /from\s*['"`][^'"`]*harness[^'"`]*['"`]/g;
const HARNESS_IMPORT = /import\s*\{([^}]*)\}\s*from\s*'\.\/harness'/g;

test('no pointer or direct-focus call outside the guard', () => {
	const source = readFileSync(__filename, 'utf8');
	const start = source.search(GUARD_START);
	const end = source.search(GUARD_END);
	expect(start).toBeGreaterThan(-1);
	expect(end).toBeGreaterThan(start);
	const rest = source.slice(0, start) + source.slice(end);
	expect(FORBIDDEN.filter((pattern) => pattern.test(rest)).map(String)).toEqual([]);
	const braceImports = [...rest.matchAll(HARNESS_IMPORT)];
	expect(braceImports.length).toBe([...rest.matchAll(HARNESS_FROM)].length);
	const imports = braceImports
		.flatMap((match) => (match[1] ?? '').split(','))
		.map((name) => name.trim().replace(/^type\s+/, ''))
		.filter((name) => name !== '');
	expect(imports.length).toBeGreaterThan(0);
	expect(imports.filter((name) => !ALLOWED_HARNESS.has(name))).toEqual([]);
});
// guard:end

const isFocused = (target: Locator): Promise<boolean> =>
	target.evaluate((element) => element === document.activeElement).catch(() => false);

// Tab (or Shift+Tab) until `target` has focus; landing on body or `max` presses is a gap.
const tabUntil = async (
	page: Page,
	target: Locator,
	{ shift = false, max = 40 }: { shift?: boolean; max?: number } = {},
): Promise<void> => {
	for (let count = 0; count < max; count += 1) {
		await page.keyboard.press(shift ? 'Shift+Tab' : 'Tab');
		if (await isFocused(target)) {
			return;
		}
		if (await page.evaluate(() => document.activeElement === document.body)) {
			throw new Error(`Focus fell to body before reaching ${String(target)}.`);
		}
	}
	throw new Error(`${String(target)} was not reached in ${max} presses.`);
};

const expectFocusNotBody = async (page: Page): Promise<void> => {
	await expect.poll(() => page.evaluate(() => document.activeElement !== document.body)).toBe(true);
};

const focusInStage = (page: Page): Promise<boolean> =>
	page.evaluate(() => document.activeElement?.closest('.viewport') != null);

const FRAME_A: PostedCanvasFrame = { ...editFrame({ id: 'a', label: 'Alpha' }), width: 600 };
const FRAME_B: PostedCanvasFrame = {
	...editFrame({ id: 'b', label: 'Beta' }),
	x: 640,
	width: 600,
};

const openStage = async (
	page: Page,
	frames: PostedCanvasFrame[] = [FRAME_A, FRAME_B],
	zoom = 0.5,
): Promise<void> => {
	await openHarness(page, { savedView: { x: 0, y: 40, zoom } });
	await postToChrome(page, canvasUpdated(frames));
	for (const frame of frames) {
		await untilHeightReported(page, frame.id);
	}
	await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true);
};

const labelOf = (page: Page, frameId: string): Locator =>
	page.locator(`[data-cd-frame-label="${frameId}"]`);

const modeButton = (page: Page, mode: 'Interact' | 'Edit' | 'Comment'): Locator =>
	page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: mode, exact: true });

const expectMode = (page: Page, mode: 'Interact' | 'Edit' | 'Comment'): Promise<void> =>
	expect(modeButton(page, mode)).toHaveAttribute('aria-pressed', 'true');

const frameToast = (page: Page): Locator => page.locator('[data-cd-frame-toast] [data-cd-toast]');

const elementToast = (page: Page): Locator =>
	page.locator('[data-cd-element-toast] [data-cd-toast]');

const shortcutSheet = (page: Page): Locator =>
	page.getByRole('dialog', { name: 'Keyboard shortcuts', exact: true });

const readout = (page: Page): Promise<string> => zoomReadout(page).innerText();

const countOf = async (page: Page, type: string): Promise<number> =>
	(await requestsOf(page, type)).length;

test('J1 stage and frames', async ({ page }) => {
	await openStage(page);
	await tabUntil(page, stopLabel(page));
	await expect(labelOf(page, 'a')).toBeFocused();

	await page.keyboard.press('n');
	await expect(labelOf(page, 'b')).toBeFocused();
	await page.keyboard.press('Shift+KeyN');
	await expect(labelOf(page, 'a')).toBeFocused();

	for (const key of ['Shift+Digit1', 'Shift+Equal', 'Minus', 'Shift+Digit0']) {
		const before = await readout(page);
		await page.keyboard.press(key);
		await expect.poll(() => readout(page)).not.toBe(before);
		await expectFocusNotBody(page);
	}
	await expect(zoomReadout(page)).toHaveText('100%');

	await page.keyboard.press('ArrowRight');
	await expect.poll(() => countOf(page, 'frame:place')).toBe(1);
	expect((await requestsOf(page, 'frame:place'))[0]).toMatchObject({ id: 'a', x: 8, width: 600 });
	// The host's echo settles the nudge, as the watcher's canvas:updated does.
	await postToChrome(page, canvasUpdated([{ ...FRAME_A, x: 8 }, FRAME_B]));
	// 15c: the width keys work only in Edit.
	await page.keyboard.press('e');
	await expectMode(page, 'Edit');
	await expect(labelOf(page, 'a')).toBeFocused();
	await page.keyboard.press('Alt+ArrowRight');
	await expect.poll(() => countOf(page, 'frame:place')).toBe(2);
	expect((await requestsOf(page, 'frame:place'))[1]).toMatchObject({ id: 'a', width: 608 });
	await expectFocusNotBody(page);
	await page.keyboard.press('v');
	await expectMode(page, 'Interact');

	await page.keyboard.press('F2');
	await page.keyboard.type('Pricing');
	await page.keyboard.press('Enter');
	const rename = await lastRequest(page, 'frame:rename');
	expect(rename).toMatchObject({ id: 'a', label: 'Pricing' });
	await postToChrome(page, { type: 'frame:saved', requestId: String(rename.requestId) });
	await expect(labelOf(page, 'a')).toBeFocused();

	await page.keyboard.press('Delete');
	const deletion = await lastRequest(page, 'frame:delete');
	await postToChrome(page, {
		type: 'frame:saved',
		requestId: String(deletion.requestId),
		deletionId: 'frame-page-1-20261209T120000000Z-a',
	});
	await postToChrome(page, canvasUpdated([FRAME_B]));
	await expectFocusNotBody(page);
	const undo = frameToast(page).getByRole('button', { name: /^Undo delete of / });
	await tabUntil(page, undo);
	await page.keyboard.press('Enter');
	const restore = await lastRequest(page, 'frame:restore');
	await postToChrome(page, { type: 'frame:saved', requestId: String(restore.requestId) });
	await postToChrome(page, canvasUpdated([FRAME_A, FRAME_B]));
	await expect(labelOf(page, 'a')).toBeFocused();

	await page.keyboard.press('Shift+Slash');
	await expect(shortcutSheet(page)).toBeVisible();
	await expectFocusNotBody(page);
	await page.keyboard.press('Escape');
	await expect(shortcutSheet(page)).toHaveCount(0);
	await expect(stopLabel(page)).toBeFocused();
});

test('J2 toolbar', async ({ page }) => {
	await openStage(page, [FRAME_A, FRAME_B], 1);
	await tabUntil(page, stopLabel(page));
	const fitAll = page.getByRole('button', { name: 'Fit all' });
	const commentsToggle = page.getByRole('button', { name: /^Comments/ });
	// Toolbar order, last to first: walked back from the stop.
	for (const target of [
		commentsToggle,
		fitAll,
		zoomSelect(page),
		modeButton(page, 'Comment'),
		modeButton(page, 'Edit'),
		modeButton(page, 'Interact'),
	]) {
		await tabUntil(page, target, { shift: true });
	}
	await tabUntil(page, modeButton(page, 'Edit'));
	await page.keyboard.press('Space');
	await expectMode(page, 'Edit');
	await expectFocusNotBody(page);
	await tabUntil(page, modeButton(page, 'Interact'), { shift: true });
	await page.keyboard.press('Enter');
	await expectMode(page, 'Interact');

	await tabUntil(page, fitAll);
	const before = await readout(page);
	await page.keyboard.press('Enter');
	await expect.poll(() => readout(page)).not.toBe(before);
	await expectFocusNotBody(page);

	await tabUntil(page, commentsToggle);
	await page.keyboard.press('Enter');
	await expect(panel(page)).toBeVisible();
	await expectFocusNotBody(page);
});

const EDIT_HTML = readEditFixture();

const tagged = (html: string): string =>
	sourceTaggedHtml({ html, document: parseArtboardDocument(html) });

const editsOf = (page: Page): Promise<Record<string, unknown>[]> =>
	requestsOf(page, 'artboard:edit');

const breadcrumbEndsWith = (page: Page, tagName: string): Promise<void> =>
	expect(inspector(page).getByText(new RegExp(`› ${tagName}$`, 'u'))).toBeVisible();

// The edit the host would apply for an artboard:edit request, as the panel's toArtboardEdit maps it.
const editOf = (request: Record<string, unknown>): ArtboardEdit => {
	const sourceNumber = Number(request.sourceNumber);
	const tagName = String(request.tagName);
	if (request.field === 'text') {
		return {
			sourceNumber,
			field: 'text',
			value: String(request.value),
			liveText: String(request.liveText),
		};
	}
	if (request.field === 'move') {
		return {
			sourceNumber,
			field: 'move',
			tagName,
			direction: request.direction === 'earlier' ? 'earlier' : 'later',
		};
	}
	return { sourceNumber, field: 'delete', tagName };
};

// Answers the latest artboard:edit with the real edit core, tagged, as the host does. Returns the
// new disk HTML.
const answerEdit = async ({
	page,
	base,
	generation,
}: {
	page: Page;
	base: string;
	generation: number;
}): Promise<string> => {
	const request = (await editsOf(page)).at(-1) ?? {};
	const result = editArtboardHtml({
		html: base,
		document: parseArtboardDocument(base),
		edit: editOf(request),
	});
	if (!result.ok) {
		throw new Error(`refused: ${result.refusal}`);
	}
	await postToChrome(page, {
		type: 'artboard:edited',
		requestId: String(request.requestId),
		frameId: 'a',
		hash: hashHtml(result.html),
		generation,
		html: tagged(result.html),
		canUndo: true,
		canRedo: false,
		...(result.movedTo === undefined ? {} : { movedTo: result.movedTo }),
	});
	return result.html;
};

// A key pressed while the focused frame's document is being replaced can hang the press (the frame
// is out of process): wait for the answer's reload, as deleteElement.spec.ts does. The reload is
// done when frame a's document has `count` #spaced elements.
const untilReloaded = async (page: Page, count: number): Promise<void> => {
	await expect.poll(async () => (await frameOf(page, 'a')).locator('#spaced').count()).toBe(count);
	await untilHeightReported(page, 'a');
};

// Serial: the longest journey (Tab walks the whole inspector twice) flaked once in 30 runs under
// --repeat-each=3 in the parallel project.
test('J3 Edit and inspector', { tag: '@serial' }, async ({ page }) => {
	test.slow();
	await openStage(page, [{ ...FRAME_A, canUndo: true }, FRAME_B], 1);
	await tabUntil(page, stopLabel(page));
	await page.keyboard.press('e');
	await expectMode(page, 'Edit');
	await page.keyboard.press('Enter');
	await breadcrumbEndsWith(page, 'h1');
	await expectFocusNotBody(page);

	for (const [key, tagName] of [
		['ArrowRight', 'p'],
		['ArrowRight', 'button'],
		['ArrowDown', 'span'],
		['ArrowUp', 'button'],
		['ArrowLeft', 'p'],
	] as const) {
		await page.keyboard.press(key);
		await breadcrumbEndsWith(page, tagName);
	}

	const textField = inspector(page).locator('[data-cd-field="text"]');
	await tabUntil(page, textField, { shift: true });
	await page.keyboard.press('ControlOrMeta+a');
	await page.keyboard.type('Spaced');
	await page.keyboard.press('Enter');
	await expect.poll(async () => (await editsOf(page)).length).toBe(1);
	expect((await editsOf(page))[0]).toMatchObject({ field: 'text', value: 'Spaced' });
	await page.keyboard.press('Escape');
	await expect.poll(() => focusInStage(page)).toBe(true);
	await breadcrumbEndsWith(page, 'p');
	let html = await answerEdit({ page, base: EDIT_HTML, generation: 2 });
	await breadcrumbEndsWith(page, 'p');

	await page.keyboard.press('Alt+ArrowDown');
	await expect.poll(async () => (await editsOf(page)).length).toBe(2);
	expect((await editsOf(page))[1]).toMatchObject({ field: 'move', direction: 'later' });
	html = await answerEdit({ page, base: html, generation: 3 });
	await breadcrumbEndsWith(page, 'p');

	const moveLater = inspector(page).getByRole('button', { name: 'Move later' });
	await tabUntil(page, moveLater, { shift: true });
	await page.keyboard.press('Enter');
	await expect.poll(async () => (await editsOf(page)).length).toBe(3);
	expect((await editsOf(page))[2]).toMatchObject({ field: 'move', direction: 'later' });
	html = await answerEdit({ page, base: html, generation: 4 });
	await expect(moveLater).toBeFocused();
	await breadcrumbEndsWith(page, 'p');

	await tabUntil(page, stopLabel(page));
	await page.keyboard.press('Backspace');
	await expect.poll(async () => (await editsOf(page)).length).toBe(4);
	expect((await editsOf(page))[3]).toMatchObject({ field: 'delete', tagName: 'p' });
	await answerEdit({ page, base: html, generation: 5 });
	await untilReloaded(page, 0);
	await expectFocusNotBody(page);
	await tabUntil(page, elementToast(page).getByRole('button', { name: 'Undo delete' }));
	await page.keyboard.press('Enter');
	await expect.poll(() => countOf(page, 'artboard:history')).toBe(1);
	expect((await requestsOf(page, 'artboard:history'))[0]).toMatchObject({
		frameId: 'a',
		step: 'undo',
	});
	await expectFocusNotBody(page);

	await postToChrome(page, {
		type: 'artboard:edited',
		requestId: String((await requestsOf(page, 'artboard:history'))[0]?.requestId),
		frameId: 'a',
		hash: hashHtml(html),
		generation: 6,
		html: tagged(html),
		canUndo: true,
		canRedo: true,
	});
	await untilReloaded(page, 1);
	// The frame labels sit after the frames: forward from inside the frame.
	await tabUntil(page, stopLabel(page));
	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(() => countOf(page, 'artboard:history')).toBe(2);
	expect((await requestsOf(page, 'artboard:history'))[1]).toMatchObject({
		frameId: 'a',
		step: 'undo',
	});

	await page.keyboard.press('Escape');
	await page.keyboard.press('Escape');
	await expectMode(page, 'Interact');
	await expect(stopLabel(page)).toBeFocused();
});

const commentOn = (overrides: Partial<PostedComment> & { id: string }): PostedComment => ({
	frameId: 'a',
	selector: '#title',
	tagName: 'h1',
	text: 'Title',
	rect: { x: 24, y: 24, width: 552, height: 40 },
	pin: { x: 0.25, y: 0.5 },
	body: 'Make it bolder',
	isPage: false,
	status: 'open',
	createdAt: '2026-12-09T10:00:00.000Z',
	replies: [],
	stale: false,
	targetMissing: false,
	...overrides,
});

test('J4 comments', async ({ page }) => {
	await openStage(page, [FRAME_A, FRAME_B], 1);
	await tabUntil(page, stopLabel(page));
	await page.keyboard.press('c');
	await expectMode(page, 'Comment');
	await page.keyboard.press('Enter');
	const box = popover(page).getByRole('textbox');
	await expect(box).toBeFocused();
	await page.keyboard.type('Make it bolder');
	await page.keyboard.press('Enter');
	const create = await lastRequest(page, 'comment:create');
	expect(create).toMatchObject({ frameId: 'a', body: 'Make it bolder' });
	await postToChrome(page, { type: 'comment:added', requestId: String(create.requestId) });
	await postToChrome(page, {
		type: 'comments:updated',
		pageId: 'page-1',
		comments: [commentOn({ id: 'c-one' })],
	});
	await expectFocusNotBody(page);

	await tabUntil(page, pinOf(page, 'c-one'));
	await page.keyboard.press('Enter');
	await expect(thread(page)).toBeVisible();
	await tabUntil(page, thread(page).getByRole('button', { name: 'Reply', exact: true }));
	await page.keyboard.press('Enter');
	await expect(thread(page).getByRole('textbox', { name: 'Reply' })).toBeFocused();
	await page.keyboard.type('Done');
	await page.keyboard.press('Enter');
	const reply = await lastRequest(page, 'comment:reply');
	expect(reply).toMatchObject({ id: 'c-one', body: 'Done' });
	await postToChrome(page, { type: 'comment:saved', requestId: String(reply.requestId) });
	await page.keyboard.press('Escape');
	await page.keyboard.press('Escape');
	await expect(thread(page)).toHaveCount(0);
	await expect(pinOf(page, 'c-one')).toBeFocused();

	await page.keyboard.press('Shift+KeyC');
	await expect(panel(page)).toBeVisible();
	await expectFocusNotBody(page);
	const show = panel(page).getByRole('button', { name: /^Show on canvas: / });
	// The panel sits before the stage in Tab order.
	await tabUntil(page, show, { shift: true });
	// The pin is already on the stage: only its move proves the pan.
	const pinBefore = await boxOf(pinOf(page, 'c-one'));
	await page.keyboard.press('Enter');
	await expectFocusNotBody(page);
	await expect
		.poll(async () => JSON.stringify(await boxOf(pinOf(page, 'c-one'))))
		.not.toBe(JSON.stringify(pinBefore));
	const pin = await boxOf(pinOf(page, 'c-one'));
	const stage = await stageBox(page);
	expect(pin.x).toBeGreaterThanOrEqual(stage.x);
	expect(pin.x + pin.width).toBeLessThanOrEqual(stage.x + stage.width);

	await tabUntil(page, panelButton(page, 'c-one', 'Resolve'));
	await page.keyboard.press('Enter');
	const resolve = await lastRequest(page, 'comment:set-status');
	expect(resolve).toMatchObject({ id: 'c-one', status: 'resolved' });
	// Saved, with no new list yet: the card stays open, so Copy open still has a comment.
	await postToChrome(page, { type: 'comment:saved', requestId: String(resolve.requestId) });
	await expectFocusNotBody(page);
	await tabUntil(page, panelButton(page, 'c-one', 'Copy for Agent'));
	await page.keyboard.press('Enter');
	const copy = await lastRequest(page, 'comment:copy');
	expect(copy).toMatchObject({ id: 'c-one' });
	await postToChrome(page, { type: 'ui:copied', requestId: String(copy.requestId), count: 1 });
	await tabUntil(page, panel(page).locator('[data-cd-copy-open]'), { shift: true });
	await page.keyboard.press('Enter');
	await lastRequest(page, 'comment:copy-open');
	await page.keyboard.press('Shift+KeyC');
	await expect(panel(page)).toBeHidden();
	await expect(stopLabel(page)).toBeFocused();

	// A draft whose pick went stale: Reload from disk from the keyboard.
	await page.keyboard.press('Enter');
	await expect(popover(page).getByRole('textbox')).toBeFocused();
	await page.keyboard.type('Again');
	await page.keyboard.press('Enter');
	await expect.poll(() => countOf(page, 'comment:create')).toBe(2);
	const second = (await requestsOf(page, 'comment:create'))[1] ?? {};
	await postToChrome(page, {
		type: 'ui:error',
		requestId: String(second.requestId),
		message: PICK_OUTDATED_MESSAGE,
		action: 'reload',
	});
	await tabUntil(page, popover(page).getByRole('button', { name: 'Reload from disk' }));
	await page.keyboard.press('Enter');
	await lastRequest(page, 'panel:reload');
});

test('J5 Pages menu', async ({ page }) => {
	const pages = [
		{ id: 'page-1', title: 'Home', updatedAt: null },
		{ id: 'page-2', title: 'Pricing', updatedAt: null },
		{ id: 'page-3', title: 'Checkout', updatedAt: null },
	];
	const stageOf = (pageId: string) => ({ ...canvasUpdated([]), pageId, pages });
	await openHarness(page);
	await postToChrome(page, stageOf('page-1'));
	await expect(pageButton(page)).toBeEnabled();
	await tabUntil(page, pageButton(page));
	await page.keyboard.press('Enter');
	await expect(pagesMenu(page)).toBeVisible();
	await expectFocusNotBody(page);
	// Rows are one roving stop: arrows move between them (13g1), Tab walks a row's controls.
	await page.keyboard.press('ArrowDown');
	await expect(pageRow(page, 'page-2')).toBeFocused();
	await page.keyboard.press('Enter');
	const open = await lastRequest(page, 'page:open');
	expect(open).toMatchObject({ pageId: 'page-2' });
	await postToChrome(page, { type: 'page:saved', requestId: String(open.requestId) });
	await postToChrome(page, stageOf('page-2'));
	await expect(pageButton(page)).toBeFocused();

	await page.keyboard.press('Enter');
	await expect(pagesMenu(page)).toBeVisible();
	await tabUntil(page, pagesMenu(page).locator('[data-cd-page-rename="page-2"]'));
	await page.keyboard.press('Enter');
	await page.keyboard.type('Plans');
	await page.keyboard.press('Enter');
	const rename = await lastRequest(page, 'page:rename');
	expect(rename).toMatchObject({ pageId: 'page-2', title: 'Plans' });
	await postToChrome(page, { type: 'page:saved', requestId: String(rename.requestId) });
	await expectFocusNotBody(page);
	await tabUntil(page, pagesMenu(page).locator('[data-cd-page-new]'));
	await page.keyboard.press('Enter');
	const create = await lastRequest(page, 'page:create');
	await postToChrome(page, { type: 'page:saved', requestId: String(create.requestId) });
	await expectFocusNotBody(page);

	await page.keyboard.press('Escape');
	await expect(pagesMenu(page)).toBeHidden();
	await expect(pageButton(page)).toBeFocused();
});

const agentFrame = (id: string, x: number): PostedCanvasFrame => {
	const html = `<!doctype html><html><head><style>body{margin:0}</style></head><body><p>${id}</p></body></html>`;
	return {
		id,
		label: `Frame ${id}`,
		x,
		y: 0,
		width: 400,
		generation: 1,
		hash: hashHtml(html),
		canUndo: false,
		canRedo: false,
		html,
	};
};

test('J6 panel extras: Agent chip, side panels, first run', async ({ page }) => {
	const start = [agentFrame('a', 0), agentFrame('b', 424)];
	await openHarness(page, { savedView: { x: 0, y: 0, zoom: 1 } });
	await postToChrome(page, canvasUpdated(start));
	await expect(labelOf(page, 'a')).toBeVisible();
	await postToChrome(page, canvasUpdated([...start, agentFrame('far', 6000)]));
	const chip = page.locator('[data-cd-toast]');
	await expect(chip).toContainText('Agent added Frame far');
	await tabUntil(page, chip.getByRole('button', { name: 'Dismiss' }));
	await tabUntil(page, chip.getByRole('button', { name: /^Show / }), { shift: true });
	await page.keyboard.press('Enter');
	await expectFocusNotBody(page);
	const far = await frameBox(page, 'far');
	const stage = await stageBox(page);
	expect(far.x).toBeGreaterThanOrEqual(stage.x - 1);
	expect(far.x + far.width).toBeLessThanOrEqual(stage.x + stage.width + 1);

	await page.keyboard.press('Shift+KeyC');
	await expect(panel(page)).toBeVisible();
	const handle = page.getByRole('separator', { name: 'Resize comments panel' });
	await tabUntil(page, handle, { shift: true });
	const width = (await boxOf(panel(page))).width;
	await page.keyboard.press('ArrowLeft');
	await expect.poll(async () => (await boxOf(panel(page))).width).not.toBe(width);
	await tabUntil(page, panel(page).getByRole('button', { name: 'Close comments' }));
	await page.keyboard.press('Enter');
	await expect(panel(page)).toBeHidden();
	await expect.poll(() => focusInStage(page)).toBe(true);
});

test('J6 first run buttons', async ({ page }) => {
	await openHarness(page);
	const emptyState = page.locator('.empty-state').filter({ hasText: 'No frames yet' });
	await expect(emptyState).toBeVisible();
	for (const name of ['Connect an agent', 'Copy prompt', 'Take the tour']) {
		await tabUntil(page, emptyState.getByRole('button', { name, exact: true }));
		await page.keyboard.press('Enter');
		await expectFocusNotBody(page);
	}
	expect(await requestsOf(page, 'start:action')).toEqual([
		{ type: 'start:action', action: 'connect' },
		{ type: 'start:action', action: 'copy-prompt' },
		{ type: 'start:action', action: 'tour' },
	]);
});

test('J7 sidebar', async ({ page }) => {
	await openSidebarHarness({ page });
	await postSidebarState(page, FULL_SIDEBAR_STATE);
	await expect(sidebarCard(page)).toBeVisible();
	const steps: [Locator, Record<string, unknown>][] = [
		[sidebarButton(page, 'Open Vibeboard'), { type: 'sidebar:open' }],
		[sidebarButton(page, 'Open in new window'), { type: 'sidebar:open-window' }],
		[sidebarButton(page, 'Get started'), { type: 'sidebar:get-started' }],
		[sidebarButton(page, 'Connect Copilot CLI'), { type: 'sidebar:connect', agent: 'copilot' }],
		[sidebarButton(page, 'Copy rule for agents'), { type: 'sidebar:copy-rule' }],
		[sidebarButton(page, 'Copy MCP setup'), { type: 'sidebar:copy-setup' }],
		[
			sidebarSkillsCard(page)
				.getByRole('button', { name: /^Install / })
				.first(),
			{ type: 'sidebar:install-skill' },
		],
	];
	for (const [target, message] of steps) {
		const before = (await sidebarActions(page)).length;
		await tabUntil(page, target, { shift: await isBefore(target) });
		await page.keyboard.press('Enter');
		await expect.poll(async () => (await sidebarActions(page)).length).toBe(before + 1);
		expect((await sidebarActions(page)).at(-1)).toMatchObject(message);
	}
});

// Whether `target` sits before the focused element in document order.
const isBefore = (target: Locator): Promise<boolean> =>
	target.evaluate(
		(element) =>
			document.activeElement !== null &&
			document.activeElement !== document.body &&
			(element.compareDocumentPosition(document.activeElement) &
				Node.DOCUMENT_POSITION_FOLLOWING) !==
				0,
	);

test('J8 Interact frame', async ({ page }) => {
	const html = readPickingFixture();
	const frame: PostedCanvasFrame = {
		id: 'p',
		label: 'Picking',
		x: 0,
		y: 0,
		width: 800,
		generation: 1,
		hash: hashHtml(html),
		canUndo: false,
		canRedo: false,
		html,
	};
	await openStage(page, [frame], 1);
	await tabUntil(page, stopLabel(page));
	await page.keyboard.press('Enter');
	const design = await frameOf(page, 'p');
	await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('IFRAME');
	// Enter itself put focus in the design's own document.
	await expect.poll(() => design.evaluate(() => document.hasFocus())).toBe(true);
	const designFocus = (): Promise<string> =>
		design.evaluate(() => document.activeElement?.id ?? '');
	for (let count = 0; count < 20 && (await designFocus()) !== 'link'; count += 1) {
		await page.keyboard.press('Tab');
	}
	await expect.poll(designFocus).toBe('link');
	await page.keyboard.press('Tab');
	await expect.poll(designFocus).toBe('change-button');
	await page.keyboard.press('Shift+Tab');
	await expect.poll(designFocus).toBe('link');
	await page.keyboard.press('Escape');
	await expect(stopLabel(page)).toBeFocused();
});
