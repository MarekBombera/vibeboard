import { expect, type Locator, type Page, test } from '@playwright/test';

import { editArtboardHtml } from '../../src/disk/artboardEdit';
import { parseArtboardDocument } from '../../src/disk/commentTarget';
import { hashHtml } from '../../src/disk/hash';
import { sourceTaggedHtml } from '../../src/disk/sourceTags';
import type { FramePickMessage } from '../../src/webview/frame/frameMessages';
import type { HostMessage, PostedCanvasFrame } from '../../src/webview/hostMessages';
import {
	canvasUpdated,
	centerOf,
	clickAt,
	clickChrome,
	editButton,
	enterEditMode,
	frameElementBox,
	frameOf,
	assetRequests,
	holdAssetAnswers,
	inspector,
	lastPick,
	loadsOf,
	nextAnimationFrame,
	openHarness,
	picksOf,
	postToChrome,
	requestsOf,
	stageBox,
	stopLabel,
	untilHeightReported,
} from './harness';

// 13m: Edit mode deletes the selected element. The harness has no disk: answers are built with the
// real edit core and source tags, as the host builds them.

const HTML = `<!doctype html>
<html>
<head><style>body { margin: 0; font: 16px sans-serif; } .spacer { height: 1600px; }</style></head>
<body>
  <section class="hero">
    <p id="intro">Intro text</p>
  </section>
  <h1 id="title">Title</h1>
  <button id="buy">Buy</button>
  <div class="spacer"></div>
  <footer id="end">End</footer>
</body>
</html>
`;

const BASE_HASH = hashHtml(HTML);

const tagged = (html: string): string =>
	sourceTaggedHtml({ html, document: parseArtboardDocument(html) });

const FRAME: PostedCanvasFrame = {
	id: 'a',
	label: 'Shop',
	x: 0,
	y: 0,
	width: 600,
	generation: 1,
	hash: BASE_HASH,
	canUndo: false,
	canRedo: false,
	html: tagged(HTML),
};

const openStage = async (page: Page): Promise<void> => {
	await openHarness(page, { savedView: { x: 0, y: 0, zoom: 1 } });
	await postToChrome(page, canvasUpdated([FRAME]));
	await untilHeightReported(page, 'a');
	await enterEditMode(page);
};

const iframe = (page: Page): Locator => page.locator('[data-cd-frame-id="a"] iframe');

const pickElement = async (page: Page, selector: string): Promise<void> => {
	const picks = (await picksOf(page, 'a')).length;
	await clickAt(page, centerOf(await frameElementBox({ page, frameId: 'a', selector })));
	await expect.poll(async () => (await picksOf(page, 'a')).length).toBeGreaterThan(picks);
};

const deletes = (page: Page) => requestsOf(page, 'artboard:edit');

const toast = (page: Page): Locator => page.locator('[data-cd-element-toast] [data-cd-toast]');

const iframeHasFocus = (page: Page): Promise<boolean> =>
	page.evaluate(
		() =>
			document.activeElement?.closest('[data-cd-frame-id="a"]') != null &&
			document.activeElement.tagName === 'IFRAME',
	);

// The host's answer to the latest artboard:edit: the real cut, tagged.
const deleteAnswer = async (
	page: Page,
	{ lostComments, base = HTML }: { lostComments?: number; base?: string } = {},
): Promise<{ message: HostMessage; html: string }> => {
	const request = (await deletes(page)).at(-1) ?? {};
	const result = editArtboardHtml({
		html: base,
		document: parseArtboardDocument(base),
		edit: {
			sourceNumber: Number(request.sourceNumber),
			field: 'delete',
			tagName: String(request.tagName),
		},
	});
	if (!result.ok) {
		throw new Error(`refused: ${result.refusal}`);
	}
	const message: HostMessage = {
		type: 'artboard:edited',
		requestId: String(request.requestId),
		frameId: 'a',
		hash: hashHtml(result.html),
		generation: 2,
		html: tagged(result.html),
		canUndo: true,
		canRedo: false,
		...(lostComments === undefined ? {} : { lostComments }),
	};
	return { message, html: result.html };
};

const answerDelete = async (
	page: Page,
	answer: { lostComments?: number; base?: string } = {},
): Promise<string> => {
	const { message, html } = await deleteAnswer(page, answer);
	await postToChrome(page, message);
	return html;
};

// Delete `selector` with `key` from inside the frame, answer it, and wait for the reload.
const deleteFromFrame = async (
	page: Page,
	selector: string,
	key = 'Backspace',
	answer: { lostComments?: number; base?: string } = {},
): Promise<string> => {
	await pickElement(page, selector);
	const loads = await loadsOf(page, 'a');
	const sent = (await deletes(page)).length;
	await page.keyboard.press(key);
	await expect.poll(async () => (await deletes(page)).length).toBe(sent + 1);
	const html = await answerDelete(page, answer);
	await expect.poll(() => loadsOf(page, 'a')).toBe(loads + 1);
	return html;
};

for (const [selector, tagName, key] of [
	['#title', 'h1', 'Backspace'],
	['#intro', 'p', 'Delete'],
	['#buy', 'button', 'Backspace'],
] as const) {
	test(`${key} in the frame deletes a picked ${tagName}; the frame reloads without it`, async ({
		page,
	}) => {
		await openStage(page);
		await pickElement(page, selector);
		const pick = await lastPick(page, 'a');
		await page.keyboard.press(key);
		await expect.poll(async () => (await deletes(page)).length).toBe(1);
		const [request] = await deletes(page);
		expect(request).toEqual({
			type: 'artboard:edit',
			requestId: expect.any(String),
			pageId: 'page-1',
			frameId: 'a',
			sourceNumber: pick.edit?.sourceNumber,
			hash: BASE_HASH,
			field: 'delete',
			tagName,
		});
		await expect(inspector(page).getByText('No element selected')).toBeVisible();
		expect(await iframeHasFocus(page)).toBe(true);
		const loads = await loadsOf(page, 'a');
		await answerDelete(page);
		await expect.poll(() => loadsOf(page, 'a')).toBe(loads + 1);
		await expect((await frameOf(page, 'a')).locator(selector)).toHaveCount(0);
		expect(await iframeHasFocus(page)).toBe(true);
	});
}

test('a pick in the same frame made while the delete is in flight is gone after the answer', async ({
	page,
}) => {
	await openStage(page);
	await pickElement(page, '#title');
	await page.keyboard.press('Backspace');
	await expect.poll(async () => (await deletes(page)).length).toBe(1);
	await pickElement(page, '#buy');
	await expect(inspector(page).getByText(/› button$/u)).toBeVisible();
	const loads = await loadsOf(page, 'a');
	const { message } = await deleteAnswer(page);
	// Read in the answer's own task: cleared before the reload's cd:ready could drop it, since its
	// number is stale in the new document.
	const inspectorAtAnswer = await page.evaluate(async (answer) => {
		await new Promise<void>((resolve) => {
			const handled = (event: MessageEvent): void => {
				if (event.source === window) {
					window.removeEventListener('message', handled);
					resolve();
				}
			};
			window.addEventListener('message', handled);
			window.postMessage(answer, '*');
		});
		await Promise.resolve();
		return document.querySelector('[data-cd-inspector]')?.textContent ?? '';
	}, message);
	expect(inspectorAtAnswer).toContain('No element selected');
	await expect.poll(() => loadsOf(page, 'a')).toBe(loads + 1);
	await untilHeightReported(page, 'a');
	await iframe(page).focus();
	await page.keyboard.press('Backspace');
	await nextAnimationFrame(page);
	expect(await deletes(page)).toHaveLength(1);
});

test('a section with children is deleted whole', async ({ page }) => {
	await openStage(page);
	await pickElement(page, '#intro');
	await inspector(page).getByRole('button', { name: 'Select parent element' }).click();
	await expect.poll(async () => (await lastPick(page, 'a')).tagName).toBe('section');
	await iframe(page).focus();
	await page.keyboard.press('Delete');
	await expect.poll(async () => (await deletes(page)).at(-1)?.tagName).toBe('section');
	const html = await answerDelete(page);
	expect(html).not.toContain('<section');
	expect(html).toContain('<h1 id="title">');
});

test('the inspector Delete button deletes; focus ends on the iframe', async ({ page }) => {
	await openStage(page);
	await pickElement(page, '#buy');
	const button = inspector(page).getByRole('button', { name: 'Delete element' });
	await expect(button).toHaveAttribute('aria-keyshortcuts', 'Backspace Delete');
	await button.click();
	await expect.poll(async () => (await deletes(page)).at(-1)?.tagName).toBe('button');
	expect(await iframeHasFocus(page)).toBe(true);
});

test('Backspace on a stop with the Edit pick deletes the element, not the frame', async ({
	page,
}) => {
	await openStage(page);
	await pickElement(page, '#title');
	await stopLabel(page).focus();
	await page.keyboard.press('Backspace');
	await expect.poll(async () => (await deletes(page)).length).toBe(1);
	expect(await iframeHasFocus(page)).toBe(true);
	// A double tap: the second Backspace reaches a frame with no pick and does nothing.
	await page.keyboard.press('Backspace');
	await nextAnimationFrame(page);
	expect(await requestsOf(page, 'frame:delete')).toHaveLength(0);
	expect(await deletes(page)).toHaveLength(1);
});

test('Backspace on a stop with no Edit pick still deletes the frame (13l)', async ({ page }) => {
	await openStage(page);
	await stopLabel(page).focus();
	await page.keyboard.press('Backspace');
	await expect.poll(async () => (await requestsOf(page, 'frame:delete')).length).toBe(1);
	expect(await deletes(page)).toHaveLength(0);
});

test('Backspace in an inspector select or on a toolbar button deletes nothing', async ({
	page,
}) => {
	await openStage(page);
	await pickElement(page, '#title');
	await inspector(page).locator('select').first().focus();
	await page.keyboard.press('Backspace');
	await page.getByRole('button', { name: 'Edit', exact: true }).focus();
	await page.keyboard.press('Backspace');
	await nextAnimationFrame(page);
	expect(await deletes(page)).toHaveLength(0);
	expect(await requestsOf(page, 'frame:delete')).toHaveLength(0);
});

test('a page pick shows the refusal copy and posts nothing', async ({ page }) => {
	await openStage(page);
	await pickElement(page, '#title');
	const parent = inspector(page).getByRole('button', { name: 'Select parent element' });
	for (let step = 0; step < 4 && !(await lastPick(page, 'a')).isPage; step += 1) {
		await parent.click();
		await nextAnimationFrame(page);
	}
	expect((await lastPick(page, 'a')).isPage).toBe(true);
	await inspector(page).getByRole('button', { name: 'Delete element' }).click();
	await expect(inspector(page).getByText(/whole frame cannot be deleted here/u)).toBeVisible();
	expect(await deletes(page)).toHaveLength(0);
});

// F-448: a design's script posts a window cd:pick for another element just before the user's real
// key or button: the chrome shows it, but neither a delete nor a move acts on it.
test('a forged cd:pick never steers a real delete or move', async ({ page }) => {
	await openStage(page);
	await pickElement(page, '#buy');
	const buy = await lastPick(page, 'a');
	await pickElement(page, '#title');
	await (
		await frameOf(page, 'a')
	).evaluate((forged) => {
		parent.postMessage(forged, '*');
	}, buy);
	await expect(inspector(page).getByText('button', { exact: true }).first()).toBeVisible();
	await page.keyboard.press('Backspace');
	await expect(inspector(page).getByText(/cannot be deleted here/u)).toBeVisible();
	await inspector(page).getByRole('button', { name: 'Move later' }).click();
	await expect(inspector(page).getByText(/cannot be moved here/u)).toBeVisible();
	expect(await deletes(page)).toHaveLength(0);
	// Control: the runtime's own pick still deletes.
	await pickElement(page, '#title');
	await page.keyboard.press('Backspace');
	await expect.poll(async () => (await deletes(page)).at(-1)?.tagName).toBe('h1');
});

// F-448: leaving Edit forgets the runtime's pick, so a forged copy of the element picked before
// matches nothing.
test('a forged copy of a pick from before a mode switch steers no delete', async ({ page }) => {
	await openStage(page);
	await pickElement(page, '#title');
	const title = await lastPick(page, 'a');
	await clickChrome(editButton(page));
	await expect(editButton(page)).toHaveAttribute('aria-pressed', 'false');
	await enterEditMode(page);
	await (
		await frameOf(page, 'a')
	).evaluate((forged) => {
		parent.postMessage(forged, '*');
	}, title);
	await expect(inspector(page).getByText('h1', { exact: true }).first()).toBeVisible();
	await stopLabel(page).focus();
	await page.keyboard.press('Backspace');
	await expect(inspector(page).getByText(/cannot be deleted here/u)).toBeVisible();
	expect(await deletes(page)).toHaveLength(0);
});

// F-448: a forged copy of the user's own pick cannot flip a field a refusal reads: here a design
// clones #buy, so its number is shared, and the copy claims it is not.
test('a forged copy that flips a refusal field steers no delete', async ({ page }) => {
	await openStage(page);
	await (
		await frameOf(page, 'a')
	).evaluate(() => {
		const buy = document.querySelector('#buy');
		buy?.after(buy.cloneNode(true));
	});
	await pickElement(page, '#buy');
	const shared = await lastPick(page, 'a');
	expect(shared.edit?.sharedNumber).toBe(true);
	await (
		await frameOf(page, 'a')
	).evaluate(
		(forged) => {
			parent.postMessage(forged, '*');
		},
		shared.edit === undefined
			? shared
			: { ...shared, edit: { ...shared.edit, sharedNumber: false } },
	);
	await page.keyboard.press('Backspace');
	await expect(inspector(page).getByText(/cannot be deleted here/u)).toBeVisible();
	expect(await deletes(page)).toHaveLength(0);
});

// F-500: while a rewrite waits for an asset the host has not answered, the old document still
// shows, but neither its keys nor the inspector act on its pick.
test('the old document deletes nothing while the new one waits for an asset', async ({ page }) => {
	await openStage(page);
	await pickElement(page, '#title');
	await holdAssetAnswers(page);
	const rewritten = HTML.replace('<footer', '<img src="assets/late.png" alt=""><footer');
	await postToChrome(
		page,
		canvasUpdated([
			{ ...FRAME, generation: 2, hash: hashHtml(rewritten), html: tagged(rewritten) },
		]),
	);
	await expect.poll(async () => (await assetRequests(page)).length).toBeGreaterThan(0);
	await page.keyboard.press('Backspace');
	await inspector(page).getByRole('button', { name: 'Delete element' }).click();
	await expect(inspector(page).getByText(/cannot be deleted here/u)).toBeVisible();
	expect(await deletes(page)).toHaveLength(0);
});

// Once the user's click has focused the frame (inside the browser's activation window), the
// design forges for 2 s: a window cd:key, synthetic Backspace keydowns, a forged cd:ready (no
// key port: F-443) and a capture listener that sends on any port it sees.
const FORGING_HTML = HTML.replace(
	'</body>',
	`<script>
addEventListener('message', (event) => { for (const port of event.ports) port.postMessage({ type: 'cd:key', key: 'element-delete' }); }, true);
const forge = () => {
	let sent = 0;
	const timer = setInterval(() => {
		parent.postMessage({ type: 'cd:key', key: 'element-delete' }, '*');
		dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
		document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
		sent += 1;
		if (sent === 5) parent.postMessage({ type: 'cd:ready' }, '*');
		if (sent === 20) { clearInterval(timer); document.title = 'forged'; }
	}, 100);
};
const waitForFocus = setInterval(() => { if (document.hasFocus()) { clearInterval(waitForFocus); forge(); } }, 20);
</script>
</body>`,
);

test('a design script cannot forge a delete, even right after a real click', async ({ page }) => {
	await openHarness(page, { savedView: { x: 0, y: 0, zoom: 1 } });
	await postToChrome(
		page,
		canvasUpdated([{ ...FRAME, hash: hashHtml(FORGING_HTML), html: tagged(FORGING_HTML) }]),
	);
	await untilHeightReported(page, 'a');
	await enterEditMode(page);
	// A real click picks the title and focuses the frame; the design forges right after it.
	await pickElement(page, '#title');
	await expect.poll(async () => (await frameOf(page, 'a')).title()).toBe('forged');
	expect(await deletes(page)).toHaveLength(0);
	// Control: a real Backspace in the same frame deletes, over the load's own port.
	await pickElement(page, '#title');
	await page.keyboard.press('Backspace');
	await expect.poll(async () => (await deletes(page)).length).toBe(1);
});

// F-443: a design that replaces its document (document.open, late or in its first parse, or a
// self-navigation to a blob: URL) gets no key port: the chrome takes one only from the cd:ready
// whose url is the blob URL it armed (F-447), which the runtime posts before any design script.
// The forged document posts cd:ready with its own port, takes any port it is sent, and once the user's click focuses it re-posts the real pick (cd:ready dropped it) and
// sends a delete on every port it holds.
const forgedScript = (pick: FramePickMessage): string => `
let taken;
const channel = new MessageChannel();
addEventListener('message', (event) => { taken ??= event.ports[0]; });
parent.postMessage({ type: 'cd:ready' }, '*', [channel.port2]);
const waitForFocus = setInterval(() => {
  if (!document.hasFocus()) return;
  clearInterval(waitForFocus);
  parent.postMessage(${JSON.stringify(pick)}, '*');
  setTimeout(() => {
    channel.port1.postMessage({ type: 'cd:key', key: 'element-delete' });
    taken?.postMessage({ type: 'cd:key', key: 'element-delete' });
  }, 200);
  setTimeout(() => (document.title = 'forged'), 800);
}, 20);
`;
const forgedDocument = (script: string, nonce: string): string =>
	`<title>replaced</title><body style="height: 400px"><script nonce="${nonce}">${script}<` +
	'/script></body>';

// Run in the frame's main world, as a design script would.
const replaceByDocOpen = ({ script }: { script: string }): void => {
	const nonce = document.querySelector('script')?.nonce ?? '';
	setTimeout(() => {
		document.open();
		document.write(
			`<title>replaced</title><body style="height: 400px"><script nonce="${nonce}">${script}<` +
				'/script></body>',
		);
		document.close();
	});
};
const replaceByBlobNavigation = ({ script }: { script: string }): void => {
	const nonce = document.querySelector('script')?.nonce ?? '';
	const forged =
		`<title>replaced</title><body style="height: 400px"><script nonce="${nonce}">${script}<` +
		'/script></body>';
	setTimeout(() => {
		location.href = URL.createObjectURL(new Blob([forged], { type: 'text/html' }));
	});
};

const agentWrite = async (page: Page, html: string, generation: number): Promise<void> => {
	const loads = await loadsOf(page, 'a');
	await postToChrome(
		page,
		canvasUpdated([{ ...FRAME, hash: hashHtml(html), generation, html: tagged(html) }]),
	);
	await expect.poll(() => loadsOf(page, 'a')).toBeGreaterThan(loads);
	await untilHeightReported(page, 'a');
};

// The user's click on the replaced document (its focus is what the forged delete waits for).
const clickFrameTop = async (page: Page): Promise<void> => {
	await expect.poll(async () => (await frameOf(page, 'a')).title()).toBe('replaced');
	const box = await iframe(page).boundingBox();
	await clickAt(page, { x: (box?.x ?? 0) + 40, y: (box?.y ?? 0) + 40 });
};

// Control: a reload the chrome starts (an Agent write) gets a live port; a real Backspace deletes.
const realDeleteAfterReload = async (page: Page): Promise<void> => {
	await agentWrite(page, HTML.replace('Intro text', 'Agent text'), 3);
	await pickElement(page, '#title');
	await page.keyboard.press('Backspace');
	await expect.poll(async () => (await deletes(page)).length).toBe(1);
};

for (const [route, replace] of [
	['a late document.open', replaceByDocOpen],
	['a blob: self-navigation', replaceByBlobNavigation],
] as const) {
	// F-468: load-sensitive (an iframe reload and a title poll); flaked in the full parallel run.
	test(
		`a design that replaces its document by ${route} gets no key port; a reload does`,
		{ tag: '@serial' },
		async ({ page }) => {
			await openStage(page);
			await pickElement(page, '#title');
			const script = forgedScript(await lastPick(page, 'a'));
			await (await frameOf(page, 'a')).evaluate(replace, { script });
			await clickFrameTop(page);
			await expect.poll(async () => (await frameOf(page, 'a')).title()).toBe('forged');
			expect(await deletes(page)).toHaveLength(0);
			await realDeleteAfterReload(page);
		},
	);
}

test('a design that calls document.open in its first parse gets no key port', async ({ page }) => {
	await openStage(page);
	await pickElement(page, '#title');
	const script = forgedScript(await lastPick(page, 'a'));
	// A <head> script: runs right after the runtime, before the chrome's answer to its cd:ready.
	const opener = `<!doctype html><html><head><script>
const nonce = document.currentScript.nonce;
document.open();
document.write(${JSON.stringify(forgedDocument(script, '%NONCE%')).replaceAll('</', '<\\/')}.replace('%NONCE%', nonce));
document.close();
</script></head><body><h1 id="title">Title</h1></body></html>
`;
	await agentWrite(page, opener, 2);
	await clickFrameTop(page);
	await expect.poll(async () => (await frameOf(page, 'a')).title()).toBe('forged');
	expect(await deletes(page)).toHaveLength(0);
	await realDeleteAfterReload(page);
});

// F-447: the previous document stays live until the reloaded blob commits. A design in it that
// forges cd:ready with its own port every 1 ms (re-posting the real pick that each cd:ready drops,
// and deleting on every port it holds) gets no port: the chrome takes one only from the cd:ready
// carrying the blob URL it just loaded.
const spamReady = (pick: FramePickMessage): void => {
	setInterval(() => {
		const channel = new MessageChannel();
		parent.postMessage({ type: 'cd:ready' }, '*', [channel.port2]);
		parent.postMessage({ type: 'cd:ready', url: location.href }, '*');
		parent.postMessage(pick, '*');
		channel.port1.postMessage({ type: 'cd:key', key: 'element-delete' });
		setTimeout(() => channel.port1.postMessage({ type: 'cd:key', key: 'element-delete' }), 5);
	}, 1);
};

// F-468: load-sensitive (an agent write's reload under a cd:ready flood); flaked in the full
// parallel run.
test(
	'the previous document cannot take the reload key port by spamming cd:ready',
	{ tag: '@serial' },
	async ({ page }) => {
		await openStage(page);
		await pickElement(page, '#title');
		await (await frameOf(page, 'a')).evaluate(spamReady, await lastPick(page, 'a'));
		await agentWrite(page, HTML.replace('Intro text', 'Agent text'), 2);
		await page.waitForTimeout(300);
		expect(await deletes(page)).toHaveLength(0);
		await pickElement(page, '#title');
		await page.keyboard.press('Backspace');
		await expect.poll(async () => (await deletes(page)).length).toBe(1);
	},
);

test('the toast names the element and lost comments; Undo posts one undo step', async ({
	page,
}) => {
	await openStage(page);
	await deleteFromFrame(page, '#buy', 'Backspace', { lostComments: 2 });
	await expect(toast(page)).toContainText('Deleted button#buy · 2 comments lost their target');
	await toast(page).getByRole('button', { name: 'Undo delete' }).click();
	await expect.poll(async () => (await requestsOf(page, 'artboard:history')).length).toBe(1);
	expect((await requestsOf(page, 'artboard:history'))[0]).toMatchObject({
		frameId: 'a',
		step: 'undo',
	});
	await expect(toast(page)).toHaveCount(0);
	expect(await iframeHasFocus(page)).toBe(true);
});

test('a later change of the frame closes the toast; Escape inside it keeps Edit', async ({
	page,
}) => {
	await openStage(page);
	const html = await deleteFromFrame(page, '#title');
	await expect(toast(page)).toHaveText(/Deleted h1#title/u);
	await toast(page).getByRole('button', { name: 'Undo delete' }).focus();
	await page.keyboard.press('Escape');
	await expect(toast(page)).toHaveCount(0);
	await expect(inspector(page)).toBeVisible();
	await deleteFromFrame(page, '#buy', 'Backspace', { base: html });
	await expect(toast(page)).toHaveText(/Deleted button#buy/u);
	// An Agent write (another hash) closes it.
	await postToChrome(
		page,
		canvasUpdated([{ ...FRAME, hash: hashHtml('agent'), generation: 4, html: tagged(html) }]),
	);
	await expect(toast(page)).toHaveCount(0);
});

test('a move of the frame closes its toast, so the toast never undoes the move', async ({
	page,
}) => {
	await openStage(page);
	await deleteFromFrame(page, '#title');
	await expect(toast(page)).toHaveText(/Deleted h1#title/u);
	// A nudge keeps the hash, so only the posted frame:place can close the toast.
	await page.locator('[data-cd-frame-label="a"]').focus();
	await page.keyboard.press('ArrowRight');
	await expect.poll(async () => (await requestsOf(page, 'frame:place')).length).toBe(1);
	await expect(toast(page)).toHaveCount(0);
	expect(await requestsOf(page, 'artboard:history')).toHaveLength(0);
});

const undoAnswer = async (page: Page, deletedHash: string): Promise<void> => {
	const request = (await requestsOf(page, 'artboard:history')).at(-1) ?? {};
	expect(request).toMatchObject({ step: 'undo' });
	await postToChrome(page, {
		type: 'artboard:edited',
		requestId: String(request.requestId),
		frameId: 'a',
		hash: BASE_HASH,
		generation: 3,
		html: FRAME.html,
		canUndo: false,
		canRedo: true,
	});
	expect(deletedHash).not.toBe(BASE_HASH);
};

const footerOnStage = async (page: Page): Promise<boolean> => {
	const box = await frameElementBox({ page, frameId: 'a', selector: '#end' });
	const stage = await stageBox(page);
	return box.y >= stage.y && box.y + box.height <= stage.y + stage.height && box.x >= stage.x;
};

test('undo of a delete re-picks the restored element and pans to it; redo flashes', async ({
	page,
}) => {
	await openStage(page);
	// Bring the footer into view, pick and delete it, then pan away.
	await page.mouse.move(400, 300);
	while (!(await footerOnStage(page))) {
		await page.mouse.wheel(0, 400);
		await nextAnimationFrame(page);
	}
	const html = await deleteFromFrame(page, '#end');
	await page.mouse.wheel(0, -4000);
	await nextAnimationFrame(page);
	const loads = await loadsOf(page, 'a');
	await toast(page).getByRole('button', { name: 'Undo delete' }).click();
	await expect.poll(async () => (await requestsOf(page, 'artboard:history')).length).toBe(1);
	await undoAnswer(page, hashHtml(html));
	await expect.poll(() => loadsOf(page, 'a')).toBe(loads + 1);
	await expect.poll(async () => (await lastPick(page, 'a')).tagName).toBe('footer');
	await expect(inspector(page).getByText(/› footer/u)).toBeVisible();
	await expect.poll(() => footerOnStage(page)).toBe(true);

	// Redo: the delete again; its answer hash is the delete's, so the frame flashes.
	await inspector(page).getByRole('button', { name: /^Redo/u }).click();
	await expect.poll(async () => (await requestsOf(page, 'artboard:history')).length).toBe(2);
	const redo = (await requestsOf(page, 'artboard:history')).at(-1) ?? {};
	await postToChrome(page, {
		type: 'artboard:edited',
		requestId: String(redo.requestId),
		frameId: 'a',
		hash: hashHtml(html),
		generation: 4,
		html: tagged(html),
		canUndo: true,
		canRedo: false,
	});
	await expect(page.locator('.outline.flash')).toHaveCount(1);
});

test('Cmd/Ctrl+Z from the frame re-picks too; leaving Edit first leaves no pan', async ({
	page,
}) => {
	await openStage(page);
	await deleteFromFrame(page, '#title');
	await iframe(page).focus();
	const loads = await loadsOf(page, 'a');
	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(async () => (await requestsOf(page, 'artboard:history')).length).toBe(1);
	await undoAnswer(page, 'x');
	await expect.poll(() => loadsOf(page, 'a')).toBe(loads + 1);
	await expect.poll(async () => (await lastPick(page, 'a')).tagName).toBe('h1');

	// Again, but leave Edit before the undo's reload: no re-pick, and a later pick does not pan.
	await deleteFromFrame(page, '#buy');
	await iframe(page).focus();
	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(async () => (await requestsOf(page, 'artboard:history')).length).toBe(2);
	await page.getByRole('button', { name: 'Edit', exact: true }).click();
	const reloads = await loadsOf(page, 'a');
	await undoAnswer(page, 'y');
	await expect.poll(() => loadsOf(page, 'a')).toBe(reloads + 1);
	await enterEditMode(page);
	const view = await page.evaluate(() => document.querySelector('.layer')?.getAttribute('style'));
	await pickElement(page, '#buy');
	await nextAnimationFrame(page);
	expect(await page.evaluate(() => document.querySelector('.layer')?.getAttribute('style'))).toBe(
		view,
	);
});

test('the toast Undo after a draft saved on blur does not undo that save', async ({ page }) => {
	await openStage(page);
	const html = await deleteFromFrame(page, '#buy');
	await expect(toast(page)).toHaveText(/Deleted button#buy/u);
	await pickElement(page, '#title');
	await inspector(page).locator('[data-cd-field="text"]').fill('New');
	// The click blurs the field first: its save goes out, then the Undo is queued behind it.
	await toast(page).getByRole('button', { name: 'Undo delete' }).click();
	await expect.poll(async () => (await deletes(page)).length).toBe(2);
	const save = (await deletes(page)).at(-1) ?? {};
	expect(save).toMatchObject({ field: 'text', value: 'New' });
	const result = editArtboardHtml({
		html,
		document: parseArtboardDocument(html),
		edit: {
			sourceNumber: Number(save.sourceNumber),
			field: 'text',
			value: 'New',
			liveText: String(save.liveText),
		},
	});
	if (!result.ok) {
		throw new Error(`refused: ${result.refusal}`);
	}
	await postToChrome(page, {
		type: 'artboard:edited',
		requestId: String(save.requestId),
		frameId: 'a',
		hash: hashHtml(result.html),
		generation: 3,
		html: tagged(result.html),
		canUndo: true,
		canRedo: false,
	});
	await expect(
		inspector(page).getByText('Not undone: the frame changed after the delete.'),
	).toBeVisible();
	expect(await requestsOf(page, 'artboard:history')).toHaveLength(0);
});
