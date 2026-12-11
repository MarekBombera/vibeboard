import { expect, type Frame, type Page, test } from '@playwright/test';

import { editArtboardHtml } from '../../src/disk/artboardEdit';
import { parseArtboardDocument } from '../../src/disk/commentTarget';
import { hashHtml } from '../../src/disk/hash';
import { SOURCE_TAG_ATTRIBUTE } from '../../src/disk/layout';
import { sourceTaggedHtml } from '../../src/disk/sourceTags';
import type { TextRun } from '../../src/disk/textRuns';
import {
	canvasUpdated,
	clickAt,
	editFrame,
	enterEditMode,
	frameElementBox,
	frameOf,
	inspector,
	lastPick,
	loadsOf,
	openHarness,
	picksOf,
	postToChrome,
	requestsOf,
	untilHeightReported,
} from './harness';

// Typing text in place (fix/rich-text-edit): double-click or Edit text, Enter or a click away
// saves, the inline tags stay. The harness has no host: each test runs the posted edit through the
// real edit core to read the bytes the file would get.

const PHRASE = 'so for now you install it from';

const DISK = `<!doctype html>
<html>
<head><meta charset="utf-8"><style>body { font: 16px/1.5 sans-serif; margin: 16px; } p { margin: 0 0 24px; }</style></head>
<body>
<p id="faq">Cursor and VS Code. Vibeboard is not on the Marketplace yet, ${PHRASE} a <code>.vsix</code> file with <strong>Extensions: Install from VSIX…</strong>. The <a href="docs/install.html" class="guide">install guide</a> has the steps.</p>
<button id="button">Save <b>now</b></button>
<p id="mixed">Before <span>x</span><!-- note --> after</p>
<section id="block">Lead <div>block</div></section>
<p id="scripted">Made </p>
<a href="#nav" id="cardlink"><p id="card">Pro plan for teams</p></a>
<script>document.getElementById('scripted').append(Object.assign(document.createElement('b'), { textContent: 'live' }));</script>
</body>
</html>
`;

const tagged = (html: string): string =>
	sourceTaggedHtml({ html, document: parseArtboardDocument(html) });

const FRAME = { ...editFrame({ id: 'a', label: 'Inline' }), html: tagged(DISK) };

const open = async (page: Page): Promise<Frame> => {
	await openHarness(page, { savedView: { x: 0, y: 0, zoom: 1 } });
	await postToChrome(page, canvasUpdated([FRAME]));
	await untilHeightReported(page, 'a');
	await enterEditMode(page);
	return frameOf(page, 'a');
};

const edits = (page: Page) => requestsOf(page, 'artboard:edit');

// A point inside the element, as a fraction of its box.
const pointIn = async (page: Page, selector: string, at = { x: 0.1, y: 0.25 }) => {
	const box = await frameElementBox({ page, frameId: 'a', selector });
	return { x: box.x + box.width * at.x, y: box.y + box.height * at.y };
};

const doubleClick = async (page: Page, selector: string): Promise<void> => {
	const point = await pointIn(page, selector);
	await page.mouse.dblclick(point.x, point.y);
};

// Selects a phrase inside the element, as a person would by dragging over it.
const selectPhrase = (frame: Frame, selector: string, phrase: string): Promise<boolean> =>
	frame.evaluate(
		([rootSelector, wanted]) => {
			const root = document.querySelector(rootSelector);
			if (root === null) {
				return false;
			}
			const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
			for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
				const text = node as Text;
				const index = text.data.indexOf(wanted);
				if (index >= 0) {
					const range = document.createRange();
					range.setStart(text, index);
					range.setEnd(text, index + wanted.length);
					const selection = window.getSelection();
					selection?.removeAllRanges();
					selection?.addRange(range);
					return true;
				}
			}
			return false;
		},
		[selector, phrase] as const,
	);

const editable = (frame: Frame, selector: string) => frame.locator(selector);

// The file after the posted edit, by the real edit core.
const saved = (base: string, request: Record<string, unknown>) => {
	const result = editArtboardHtml({
		html: base,
		document: parseArtboardDocument(base),
		edit: {
			sourceNumber: Number(request.sourceNumber),
			field: 'inline',
			runs: request.runs as TextRun[],
			liveRuns: request.liveRuns as TextRun[],
		},
	});
	if (!result.ok) {
		throw new Error(`The edit core refused the posted edit: ${result.refusal}`);
	}
	return result;
};

const answer = ({
	request,
	html,
	generation,
	removed,
}: {
	request: Record<string, unknown>;
	html: string;
	generation: number;
	removed: number;
}) => ({
	type: 'artboard:edited' as const,
	requestId: String(request.requestId),
	frameId: 'a',
	hash: hashHtml(`v${generation}`),
	generation,
	html: tagged(html),
	canUndo: true,
	canRedo: false,
	removed,
});

test('a double-click, a retyped phrase and Enter save only those words', async ({ page }) => {
	const frame = await open(page);
	await doubleClick(page, '#faq');
	await expect(editable(frame, '#faq')).toHaveAttribute('contenteditable', 'plaintext-only');
	expect(await selectPhrase(frame, '#faq', PHRASE)).toBe(true);
	await page.keyboard.type('for now, install it from');
	await page.keyboard.press('Enter');
	await expect(editable(frame, '#faq')).not.toHaveAttribute('contenteditable');
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	const [request] = await edits(page);
	expect(request).toMatchObject({ field: 'inline', frameId: 'a' });
	expect(saved(DISK, request ?? {}).html).toBe(DISK.replace(PHRASE, 'for now, install it from'));
});

test("a double-click on the link's words edits the sentence; typing in the link saves into it", async ({
	page,
}) => {
	const frame = await open(page);
	await doubleClick(page, '#faq a');
	await expect(editable(frame, '#faq')).toHaveAttribute('contenteditable', 'plaintext-only');
	await expect(editable(frame, '#faq a')).not.toHaveAttribute('contenteditable');
	expect(await selectPhrase(frame, '#faq a', 'install')).toBe(true);
	await page.keyboard.type('setup');
	await page.keyboard.press('Enter');
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	const [request] = await edits(page);
	expect(saved(DISK, request ?? {}).html).toBe(
		DISK.replace('class="guide">install guide<', 'class="guide">setup guide<'),
	);
});

test('a second edit of the same sentence after a saved one saves too', async ({ page }) => {
	const frame = await open(page);
	const loads = await loadsOf(page, 'a');
	await doubleClick(page, '#faq');
	expect(await selectPhrase(frame, '#faq', 'has the steps.')).toBe(true);
	await page.keyboard.press('End');
	await page.keyboard.type(' Then reload ');
	await page.keyboard.press('Enter');
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	const [first] = await edits(page);
	const once = saved(DISK, first ?? {});
	expect(once.html).toContain('has the steps. Then reload');
	expect(once.html).not.toContain('&nbsp;');
	await postToChrome(
		page,
		answer({ request: first ?? {}, html: once.html, generation: 2, removed: 0 }),
	);
	await doubleClick(page, '#faq');
	expect(await selectPhrase(frame, '#faq', 'Cursor')).toBe(true);
	await page.keyboard.type('Cursor,');
	await page.keyboard.press('Enter');
	await expect.poll(async () => (await edits(page)).length).toBe(2);
	const [, second] = await edits(page);
	expect(saved(once.html, second ?? {}).html).toContain('Cursor, and VS Code.');
	// Text saves never reload the frame.
	expect(await loadsOf(page, 'a')).toBe(loads);
});

test('emptying the bold removes it; the frame reloads with the sentence picked; Undo is sent', async ({
	page,
}) => {
	const frame = await open(page);
	const loads = await loadsOf(page, 'a');
	await doubleClick(page, '#faq');
	expect(await selectPhrase(frame, '#faq strong', 'Extensions: Install from VSIX…')).toBe(true);
	await page.keyboard.press('Backspace');
	await page.keyboard.press('Enter');
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	const [request] = await edits(page);
	const result = saved(DISK, request ?? {});
	expect(result.removed).toBe(1);
	expect(result.html).not.toContain('<strong>');
	const faqNumber = Number(await editable(frame, '#faq').getAttribute(SOURCE_TAG_ATTRIBUTE));
	await postToChrome(
		page,
		answer({ request: request ?? {}, html: result.html, generation: 2, removed: 1 }),
	);
	await expect.poll(() => loadsOf(page, 'a')).toBe(loads + 1);
	await expect.poll(async () => (await lastPick(page, 'a')).edit?.sourceNumber).toBe(faqNumber);
	await inspector(page).getByRole('button', { name: 'Undo', exact: false }).first().click();
	await expect.poll(async () => (await requestsOf(page, 'artboard:history')).length).toBe(1);
	expect((await requestsOf(page, 'artboard:history'))[0]).toMatchObject({
		frameId: 'a',
		step: 'undo',
	});
});

test('pasted HTML lands as plain text', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const frame = await open(page);
	await page.evaluate(async () => {
		const html = new Blob(['<b>bold</b> <i>paste</i>'], { type: 'text/html' });
		const text = new Blob(['bold paste'], { type: 'text/plain' });
		await navigator.clipboard.write([new ClipboardItem({ 'text/html': html, 'text/plain': text })]);
	});
	await doubleClick(page, '#faq');
	expect(await selectPhrase(frame, '#faq', 'Cursor')).toBe(true);
	await page.keyboard.press('ControlOrMeta+V');
	await expect(editable(frame, '#faq')).toContainText('bold paste and VS Code');
	expect(await editable(frame, '#faq').locator('b, i').count()).toBe(0);
	await page.keyboard.press('Enter');
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	const [request] = await edits(page);
	expect(saved(DISK, request ?? {}).html).toContain('<p id="faq">bold paste and VS Code.');
});

test('Esc restores the sentence and saves nothing; Backspace never deletes the element', async ({
	page,
}) => {
	const frame = await open(page);
	await doubleClick(page, '#faq');
	expect(await selectPhrase(frame, '#faq', 'Cursor')).toBe(true);
	for (let index = 0; index < 3; index += 1) {
		await page.keyboard.press('Backspace');
	}
	await page.keyboard.type('Zed');
	await expect(editable(frame, '#faq')).toContainText('Zed and VS Code');
	await page.keyboard.press('Escape');
	await expect(editable(frame, '#faq')).not.toHaveAttribute('contenteditable');
	await expect(editable(frame, '#faq')).toContainText('Cursor and VS Code');
	await expect(editable(frame, '#faq strong')).toHaveCount(1);
	// The click away that would commit has nothing to commit now.
	await clickAt(page, await pointIn(page, '#block'));
	await expect.poll(async () => (await picksOf(page, 'a')).length).toBeGreaterThan(0);
	expect(await edits(page)).toHaveLength(0);
});

test('a drag inside the text being typed selects it and never moves the element', async ({
	page,
}) => {
	const frame = await open(page);
	await doubleClick(page, '#faq');
	// Headless Chromium selects nothing on a drag from some points of a line (a bare editable
	// paragraph does the same); this one selects.
	const from = await pointIn(page, '#faq', { x: 0.02, y: 0.25 });
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(from.x + 120, from.y + 2, { steps: 8 });
	await page.mouse.up();
	const selected = await frame.evaluate(() => window.getSelection()?.toString() ?? '');
	expect(selected.length).toBeGreaterThan(3);
	await expect(editable(frame, '#faq')).toHaveAttribute('contenteditable', 'plaintext-only');
	await page.keyboard.press('Escape');
	expect(await edits(page)).toHaveLength(0);
});

test('Edit text in the Inspector starts typing from the keyboard', async ({ page }) => {
	const frame = await open(page);
	await clickAt(page, await pointIn(page, '#faq', { x: 0.9, y: 0.75 }));
	await expect.poll(async () => (await lastPick(page, 'a')).edit?.textState).toBe('inline');
	const button = inspector(page).getByRole('button', { name: 'Edit text', exact: true });
	await button.focus();
	await page.keyboard.press('Enter');
	await expect(editable(frame, '#faq')).toHaveAttribute('contenteditable', 'plaintext-only');
	// The caret starts at the end: typing at once appends, and the link before it stays.
	await page.keyboard.type(' Done.');
	await page.keyboard.press('Enter');
	await expect.poll(async () => (await edits(page)).length).toBe(1);
	const [request] = await edits(page);
	expect(saved(DISK, request ?? {}).html).toContain(
		'class="guide">install guide</a> has the steps. Done.</p>',
	);
});

test("a double-click on a button's text only picks; mixed content keeps the hint", async ({
	page,
}) => {
	const frame = await open(page);
	await doubleClick(page, '#button');
	// Its text cannot be typed in place, so the Inspector shows the hint, never Edit text.
	await expect.poll(async () => (await lastPick(page, 'a')).edit?.textState).toBe('mixed');
	await expect(editable(frame, '#button')).not.toHaveAttribute('contenteditable');
	await expect(editable(frame, '#button b')).not.toHaveAttribute('contenteditable');
	for (const selector of ['#mixed', '#block', '#scripted']) {
		// The first line: #block's second line is its <div>.
		await clickAt(page, await pointIn(page, selector, { x: 0.02, y: 0.2 }));
		await expect.poll(async () => (await lastPick(page, 'a')).edit?.textState).toBe('mixed');
		await expect(inspector(page)).toContainText('To change these words, ask the Agent.');
		await doubleClick(page, selector);
		await expect(editable(frame, selector)).not.toHaveAttribute('contenteditable');
	}
});

test('a click inside text typed in a link card never follows the link', async ({ page }) => {
	const frame = await open(page);
	await doubleClick(page, '#card');
	await expect(editable(frame, '#card')).toHaveAttribute('contenteditable', 'plaintext-only');
	await clickAt(page, await pointIn(page, '#card', { x: 0.02, y: 0.5 }));
	expect(await frame.evaluate(() => location.hash)).toBe('');
	await expect(editable(frame, '#card')).toHaveAttribute('contenteditable', 'plaintext-only');
	await page.keyboard.press('Escape');
});

test("a design script's forged Edit text and blur start nothing and save nothing", async ({
	page,
}) => {
	const frame = await open(page);
	const faqNumber = Number(await editable(frame, '#faq').getAttribute(SOURCE_TAG_ATTRIBUTE));
	await frame.evaluate((sourceNumber) => {
		window.dispatchEvent(
			new MessageEvent('message', {
				source: window.parent,
				data: { type: 'cd:edit-text', sourceNumber },
			}),
		);
		const faq = document.querySelector('#faq');
		if (faq !== null) {
			faq.textContent = 'Forged';
		}
		window.dispatchEvent(new FocusEvent('blur'));
	}, faqNumber);
	await expect(editable(frame, '#faq')).not.toHaveAttribute('contenteditable');
	// A real start, then a forged blur: still typing, nothing saved.
	await doubleClick(page, '#card');
	await expect(editable(frame, '#card')).toHaveAttribute('contenteditable', 'plaintext-only');
	await frame.evaluate(() => {
		window.dispatchEvent(new FocusEvent('blur'));
		document.querySelector('#card')?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
	});
	await expect(editable(frame, '#card')).toHaveAttribute('contenteditable', 'plaintext-only');
	expect(await edits(page)).toHaveLength(0);
});
