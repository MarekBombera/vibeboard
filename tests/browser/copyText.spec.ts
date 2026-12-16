import { expect, type Frame, type Page, test } from '@playwright/test';

import { parseArtboardDocument } from '../../src/disk/commentTarget';
import { sourceTaggedHtml } from '../../src/disk/sourceTags';
import {
	canvasUpdated,
	editFrame,
	enterEditMode,
	frameElementBox,
	frameOf,
	openHarness,
	postToChrome,
	requestsOf,
	setHostClipboard,
	untilHeightReported,
} from './harness';

// 15d: Cmd/Ctrl+C copies the frame's selection. Playwright's Chromium also copies natively on
// ControlOrMeta+c, so the spy on the frame's execCommand is the check that fails without the fix;
// the clipboard checks assert the bytes. Paste: Chromium also pastes natively from its own
// clipboard, so the paste tests empty it (Cursor pastes nothing in a frame) and the stub host's
// clipboard:read answer is the only text that can land.

const SENTENCE = 'Pebble keeps a single streak warm';
const DISK = `<!doctype html>
<html>
<head><meta charset="utf-8"><style>body { font: 16px/1.5 sans-serif; margin: 16px; }</style></head>
<body>
<p id="copy">${SENTENCE}</p>
<input id="field">
</body>
</html>
`;
const FRAME = {
	...editFrame({ id: 'a', label: 'Copy' }),
	html: sourceTaggedHtml({ html: DISK, document: parseArtboardDocument(DISK) }),
};
const SENTINEL = 'sentinel';

const open = async (page: Page): Promise<Frame> => {
	await openHarness(page, { savedView: { x: 0, y: 0, zoom: 1 } });
	await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
	await postToChrome(page, canvasUpdated([FRAME]));
	await untilHeightReported(page, 'a');
	const frame = await frameOf(page, 'a');
	await frame.evaluate(() => {
		const calls: string[] = [];
		const original = document.execCommand.bind(document);
		Object.assign(window, { __copyCalls: calls });
		document.execCommand = (command: string, ...rest: [boolean?, string?]) => {
			calls.push(command);
			return original(command, ...rest);
		};
	});
	await page.evaluate((value) => navigator.clipboard.writeText(value), SENTINEL);
	return frame;
};

const copyCalls = (frame: Frame): Promise<string[]> =>
	frame.evaluate(() => (window as unknown as { __copyCalls: string[] }).__copyCalls);

const clipboard = (page: Page): Promise<string> =>
	page.evaluate(() => navigator.clipboard.readText());

const dragAcross = async (page: Page): Promise<void> => {
	const box = await frameElementBox({ page, frameId: 'a', selector: '#copy' });
	const y = box.y + box.height / 2;
	await page.mouse.move(box.x + 2, y);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width * 0.6, y, { steps: 8 });
	await page.mouse.up();
};

const selectionText = (frame: Frame): Promise<string> =>
	frame.evaluate(() => document.getSelection()?.toString() ?? '');

test('in Interact, a dragged selection copies on Cmd/Ctrl+C through the frame', async ({
	page,
}) => {
	const frame = await open(page);
	await dragAcross(page);
	const selected = await selectionText(frame);
	expect(selected.length).toBeGreaterThan(0);
	expect(SENTENCE).toContain(selected);
	await page.keyboard.press('ControlOrMeta+c');
	expect(await copyCalls(frame)).toEqual(['copy']);
	expect(await clipboard(page)).toBe(selected);
});

test('a design script cannot trigger the copy with a synthetic key', async ({ page }) => {
	const frame = await open(page);
	await dragAcross(page);
	await frame.evaluate(() => {
		window.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'c', metaKey: true, ctrlKey: true, bubbles: true }),
		);
	});
	expect(await copyCalls(frame)).toEqual([]);
	expect(await clipboard(page)).toBe(SENTINEL);
});

test('with nothing selected, Cmd/Ctrl+C does not copy through the frame', async ({ page }) => {
	const frame = await open(page);
	await dragAcross(page);
	await frame.evaluate(() => {
		document.getSelection()?.removeAllRanges();
	});
	await page.keyboard.press('ControlOrMeta+c');
	expect(await copyCalls(frame)).toEqual([]);
});

test('in Edit, a word selected while typing in place copies and saves nothing', async ({
	page,
}) => {
	const frame = await open(page);
	await enterEditMode(page);
	const box = await frameElementBox({ page, frameId: 'a', selector: '#copy' });
	await page.mouse.dblclick(box.x + box.width * 0.1, box.y + box.height / 2);
	await expect
		.poll(() =>
			frame.evaluate(() => document.querySelector<HTMLElement>('#copy')?.isContentEditable),
		)
		.toBe(true);
	await frame.evaluate(() => {
		const text = document.querySelector('#copy')?.firstChild;
		if (text === null || text === undefined) {
			return;
		}
		const range = document.createRange();
		range.setStart(text, 'Pebble keeps a '.length);
		range.setEnd(text, 'Pebble keeps a single'.length);
		document.getSelection()?.removeAllRanges();
		document.getSelection()?.addRange(range);
	});
	await page.keyboard.press('ControlOrMeta+c');
	expect(await copyCalls(frame)).toEqual(['copy']);
	expect(await clipboard(page)).toBe('single');
	expect(
		await frame.evaluate(() => document.querySelector<HTMLElement>('#copy')?.isContentEditable),
	).toBe(true);
	expect(await requestsOf(page, 'artboard:edit')).toEqual([]);
});

const typeInPlace = async (page: Page, frame: Frame): Promise<void> => {
	await enterEditMode(page);
	const box = await frameElementBox({ page, frameId: 'a', selector: '#copy' });
	await page.mouse.dblclick(box.x + box.width * 0.1, box.y + box.height / 2);
	await expect
		.poll(() =>
			frame.evaluate(() => document.querySelector<HTMLElement>('#copy')?.isContentEditable),
		)
		.toBe(true);
	// Caret at the end, nothing selected.
	await frame.evaluate(() => {
		const element = document.querySelector('#copy');
		if (element !== null) {
			document.getSelection()?.collapse(element, element.childNodes.length);
		}
	});
};

const focusField = async (page: Page): Promise<void> => {
	const box = await frameElementBox({ page, frameId: 'a', selector: '#field' });
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};

const fieldValue = (frame: Frame): Promise<string | undefined> =>
	frame.evaluate(() => document.querySelector<HTMLInputElement>('#field')?.value);

test('in Edit, Cmd/Ctrl+V while typing in place pastes the host clipboard and saves it', async ({
	page,
}) => {
	const frame = await open(page);
	await page.evaluate(() => navigator.clipboard.writeText(''));
	await setHostClipboard(page, ' now');
	await typeInPlace(page, frame);
	await page.keyboard.press('ControlOrMeta+v');
	await expect
		.poll(() => frame.evaluate(() => document.querySelector('#copy')?.textContent))
		.toBe(`${SENTENCE} now`);
	expect(await requestsOf(page, 'clipboard:read')).toHaveLength(1);
	await page.keyboard.press('Enter');
	await expect
		.poll(async () => JSON.stringify(await requestsOf(page, 'artboard:edit')))
		.toContain(`${SENTENCE} now`);
});

test('in Interact, Cmd/Ctrl+V in a design field pastes the host clipboard', async ({ page }) => {
	const frame = await open(page);
	await page.evaluate(() => navigator.clipboard.writeText(''));
	await setHostClipboard(page, 'hello');
	await focusField(page);
	await page.keyboard.press('ControlOrMeta+v');
	await expect.poll(() => fieldValue(frame)).toBe('hello');
});

test('a native paste with text is not pasted twice', async ({ page }) => {
	const frame = await open(page);
	await page.evaluate(() => navigator.clipboard.writeText('native'));
	await setHostClipboard(page, 'host');
	await focusField(page);
	await page.keyboard.press('ControlOrMeta+v');
	await expect.poll(() => requestsOf(page, 'clipboard:read')).toHaveLength(1);
	// The answer is a round trip: give it time to land if it were going to.
	await page.waitForTimeout(200);
	expect(await fieldValue(frame)).toBe('native');
});

test('a design script cannot ask for the clipboard', async ({ page }) => {
	const frame = await open(page);
	await setHostClipboard(page, 'secret');
	await focusField(page);
	await frame.evaluate(() => {
		document
			.querySelector('#field')
			?.dispatchEvent(
				new KeyboardEvent('keydown', { key: 'v', metaKey: true, ctrlKey: true, bubbles: true }),
			);
		window.parent.postMessage({ type: 'cd:paste-request' }, '*');
	});
	await page.waitForTimeout(200);
	expect(await requestsOf(page, 'clipboard:read')).toEqual([]);
	expect(await fieldValue(frame)).toBe('');
});

test('two quick Cmd/Ctrl+V presses paste twice', async ({ page }) => {
	const frame = await open(page);
	await page.evaluate(() => navigator.clipboard.writeText(''));
	// Both presses land before either answer.
	await setHostClipboard(page, 'ab', 300);
	await focusField(page);
	await page.keyboard.press('ControlOrMeta+v');
	await page.keyboard.press('ControlOrMeta+v');
	await expect.poll(() => fieldValue(frame)).toBe('abab');
});

test('Cmd/Ctrl+V on a checkbox does not read the clipboard', async ({ page }) => {
	const frame = await open(page);
	await frame.evaluate(() => {
		const box = document.createElement('input');
		box.type = 'checkbox';
		box.id = 'box';
		document.body.append(box);
	});
	const box = await frameElementBox({ page, frameId: 'a', selector: '#box' });
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
	await page.keyboard.press('ControlOrMeta+v');
	await page.waitForTimeout(200);
	expect(await requestsOf(page, 'clipboard:read')).toEqual([]);
});
