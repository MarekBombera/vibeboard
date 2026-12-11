import { expect, test } from '@playwright/test';

import { parseArtboardDocument } from '../../src/disk/commentTarget';
import { hashHtml } from '../../src/disk/hash';
import { sourceTaggedHtml } from '../../src/disk/sourceTags';
import { FRAME_HEIGHT_MESSAGE } from '../../src/webview/frame/frameMessages';
import type { PostedCanvasFrame } from '../../src/webview/hostMessages';
import {
	assetRequests,
	canvasUpdated,
	centerOf,
	clickAt,
	commentButton,
	enterEditMode,
	frameElementBox,
	frameOf,
	holdAssetAnswers,
	inspector,
	messagesOfType,
	openHarness,
	picksOf,
	popover,
	posted,
	postToChrome,
	requestsOf,
	serveAsset,
	untilHeightReported,
} from './harness';

// FRAME_CSP (stampArtboardHtml.ts): inline artboard code runs, but nothing leaves the frame, not
// even a <script src> that carries the stamped nonce or one artboard JS adds at runtime with the
// nonce it read. This first test runs without the chrome CSP, so FRAME_CSP is the only policy
// proven there; any request it let through would reach the harness route and count as aborted.
const REMOTE = 'https://cdn.cd-remote.test';

// The first script sits before <meta charset>: it must still run under FRAME_CSP.
const PROBE_PAGE = `<!doctype html><html><head>
<script>
	window.__violations = [];
	document.addEventListener('securitypolicyviolation', (event) => {
		window.__violations.push(event.blockedURI);
	});
	window.__inlineRan = true;
	const early = document.createElement('script');
	early.nonce = document.currentScript.nonce;
	early.src = '${REMOTE}/early.js';
	document.head.append(early);
</script>
<meta charset="utf-8">
<style>.probe { color: rgb(1, 2, 3); }</style>
<script src="${REMOTE}/static.js"></script>
</head><body><p class="probe">probe</p>
<script>
	const injected = document.createElement('script');
	injected.nonce = document.currentScript.nonce;
	injected.src = '${REMOTE}/injected.js';
	document.head.append(injected);
</script>
</body></html>`;

test('an artboard runs its inline code but cannot load remote scripts, static, injected, or from a script before meta charset', async ({
	page,
}) => {
	const harness = await openHarness(page);
	// Chromium reports a CSP-blocked load as a failed request; only a sent one hits the route.
	const remoteFailures: string[] = [];
	page.on('requestfailed', (request) => {
		if (request.url().startsWith(REMOTE)) {
			remoteFailures.push(request.failure()?.errorText ?? '');
		}
	});
	await postToChrome(
		page,
		canvasUpdated([
			{
				id: 'a',
				label: 'A',
				x: 0,
				y: 0,
				width: 400,
				generation: 1,
				hash: hashHtml('test'),
				canUndo: false,
				canRedo: false,
				html: PROBE_PAGE,
			},
		]),
	);
	await untilHeightReported(page, 'a');
	const frame = await frameOf(page, 'a');

	expect(await frame.evaluate(() => (window as { __inlineRan?: boolean }).__inlineRan)).toBe(true);
	expect(
		await frame.evaluate(() => {
			const probe = document.querySelector('.probe');
			return probe === null ? null : getComputedStyle(probe).color;
		}),
	).toBe('rgb(1, 2, 3)');
	await expect
		.poll(() => frame.evaluate(() => (window as { __violations?: string[] }).__violations ?? []))
		.toEqual([`${REMOTE}/early.js`, `${REMOTE}/static.js`, `${REMOTE}/injected.js`]);
	await expect.poll(() => remoteFailures).toEqual(['csp', 'csp', 'csp']);
	expect(harness.abortedRequests()).toBe(0);
});

// stampArtboardHtml parses untrusted HTML with innerHTML. Inside the frame FRAME_CSP stops this
// image before the route, so a request can only come from a parse in the live chrome document.
test('parsing an artboard loads nothing from the chrome document', async ({ page }) => {
	const harness = await openHarness(page);
	await postToChrome(
		page,
		canvasUpdated([
			{
				id: 'a',
				label: 'A',
				x: 0,
				y: 0,
				width: 400,
				generation: 1,
				hash: hashHtml('test'),
				canUndo: false,
				canRedo: false,
				html: `<!doctype html><body><img src="${REMOTE}/chrome.png" alt=""></body>`,
			},
		]),
	);
	await untilHeightReported(page, 'a');
	expect(harness.abortedRequests()).toBe(0);
});

const STYLED_PAGE = `<!doctype html><html lang="cs"><head>
<style>.probe { color: rgb(1, 2, 3); }</style>
</head><body><p class="probe">probe</p></body></html>`;

// stampArtboardHtml's parse runs under this policy before the nonce is on the artboard's styles.
test('under the chrome CSP, a styled frame and its pin log no violation', async ({ page }) => {
	const violations: string[] = [];
	page.on('console', (message) => {
		if (message.text().includes('Content Security Policy')) {
			violations.push(message.text());
		}
	});
	await openHarness(page, { chromeCsp: true });
	await postToChrome(
		page,
		canvasUpdated([
			{
				id: 'a',
				label: 'A',
				x: 0,
				y: 0,
				width: 400,
				generation: 1,
				hash: hashHtml('test'),
				canUndo: false,
				canRedo: false,
				html: STYLED_PAGE,
			},
		]),
	);
	await untilHeightReported(page, 'a');
	await postToChrome(page, {
		type: 'comments:updated',
		pageId: 'page-1',
		comments: [
			{
				id: 'c1',
				frameId: 'a',
				selector: '.probe',
				tagName: 'p',
				text: 'probe',
				rect: { x: 0, y: 0, width: 100, height: 20 },
				pin: { x: 0.5, y: 0.5 },
				body: 'Probe',
				isPage: false,
				status: 'open',
				createdAt: '2026-11-09T10:00:00.000Z',
				replies: [],
				stale: true,
				targetMissing: false,
			},
		],
	});
	await expect(page.locator('[data-cd-pin="c1"]')).toBeVisible();
	const frame = await frameOf(page, 'a');

	expect(
		await frame.evaluate(() => {
			const probe = document.querySelector('.probe');
			return probe === null ? null : getComputedStyle(probe).color;
		}),
	).toBe('rgb(1, 2, 3)');
	expect(await frame.evaluate(() => document.documentElement.lang)).toBe('cs');
	expect(violations).toEqual([]);
});

// The chrome CSP's style-src-attr lets an artboard's style attributes render (Edit mode writes
// them), whether written in the file or set by its script, while an inline on* handler stays
// blocked by script-src and a url() inside a style attribute stays blocked by FRAME_CSP.
const STYLE_ATTRIBUTE_PAGE = `<!doctype html><html><head>
<script>
	window.__violations = [];
	document.addEventListener('securitypolicyviolation', (event) => {
		window.__violations.push(event.violatedDirective);
	});
</script>
</head><body>
<p class="a" style="color: rgb(4, 5, 6)">a</p>
<p class="b">b</p>
<div class="bg" style="background-image: url(${REMOTE}/bg.png)">bg</div>
<button onclick="window.__inline = true">button</button>
<script>
	document.querySelector('.b').setAttribute('style', 'color: rgb(7, 8, 9)');
	document.querySelector('button').addEventListener('click', () => { window.__listener = true; });
</script>
</body></html>`;

test('under the chrome CSP, style attributes render, inline handlers and style urls stay blocked', async ({
	page,
}) => {
	const styleViolations: string[] = [];
	page.on('console', (message) => {
		if (message.text().includes('style-src')) {
			styleViolations.push(message.text());
		}
	});
	const remoteFailures: string[] = [];
	page.on('requestfailed', (request) => {
		if (request.url().startsWith(REMOTE)) {
			remoteFailures.push(request.failure()?.errorText ?? '');
		}
	});
	const harness = await openHarness(page, { chromeCsp: true });
	await postToChrome(
		page,
		canvasUpdated([
			{
				id: 'a',
				label: 'A',
				x: 0,
				y: 0,
				width: 400,
				generation: 1,
				hash: hashHtml('test'),
				canUndo: false,
				canRedo: false,
				html: STYLE_ATTRIBUTE_PAGE,
			},
		]),
	);
	await untilHeightReported(page, 'a');
	const frame = await frameOf(page, 'a');

	expect(
		await frame.evaluate(() =>
			['.a', '.b'].map((selector) => {
				const element = document.querySelector(selector);
				return element === null ? null : getComputedStyle(element).color;
			}),
		),
	).toEqual(['rgb(4, 5, 6)', 'rgb(7, 8, 9)']);
	await clickAt(page, centerOf(await frameElementBox({ page, frameId: 'a', selector: 'button' })));
	await expect
		.poll(() => frame.evaluate(() => (window as { __listener?: boolean }).__listener))
		.toBe(true);
	expect(await frame.evaluate(() => (window as { __inline?: boolean }).__inline)).toBeUndefined();
	// The background url() was attempted and blocked, not merely absent.
	await expect
		.poll(() => frame.evaluate(() => (window as { __violations?: string[] }).__violations ?? []))
		.toContain('img-src');
	const violations = await frame.evaluate(
		() => (window as { __violations?: string[] }).__violations ?? [],
	);
	expect(violations.some((directive) => directive.startsWith('script-src'))).toBe(true);
	expect(violations.filter((directive) => directive.startsWith('style-src'))).toEqual([]);
	expect(harness.abortedRequests()).toBe(0);
	expect(remoteFailures.every((errorText) => errorText === 'csp')).toBe(true);
	expect(styleViolations).toEqual([]);
});

// Images and videos: the chrome asks the host for .vibeboard/assets/ files (asset:read) and the frame
// gets data: copies; data: works; a remote URL never leaves the frame.
const TALL_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="1000"/>';
const DATA_SVG = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>')}`;

const ASSET_PAGE = `<!doctype html><html><head>
<style>body { margin: 0; } .bg { width: 10px; height: 10px; background-image: url(assets/tall.svg); }</style>
</head><body>
<img id="tall" src="assets/tall.svg" alt="">
<img id="data" src="${DATA_SVG}" alt="">
<img id="remote" src="${REMOTE}/x.png" alt="">
<video id="clip" src="assets/clip.webm"></video>
<div class="bg"></div>
<p id="text">Caption</p>
</body></html>`;

const assetFrame = (id: string, x = 0): PostedCanvasFrame => ({
	id,
	label: id,
	x,
	y: 0,
	width: 400,
	generation: 1,
	hash: hashHtml('test'),
	canUndo: false,
	canRedo: false,
	// Tagged as the host does, so Edit can pick and save.
	html: sourceTaggedHtml({ html: ASSET_PAGE, document: parseArtboardDocument(ASSET_PAGE) }),
});

const serveTestAssets = async (page: Parameters<typeof serveAsset>[0]['page']): Promise<void> => {
	await serveAsset({ page, name: 'tall.svg', contentType: 'image/svg+xml', body: TALL_SVG });
	await serveAsset({
		page,
		name: 'clip.webm',
		contentType: 'video/webm',
		body: '\u001aE\u00df\u00a3',
	});
};

test('under the chrome CSP, assets/ images and videos load as data: copies, data: loads, remote stays blocked', async ({
	page,
}) => {
	const harness = await openHarness(page, { chromeCsp: true });
	await serveTestAssets(page);
	await postToChrome(page, canvasUpdated([assetFrame('a'), assetFrame('b', 600)]));
	await untilHeightReported(page, 'a');
	await untilHeightReported(page, 'b');
	const frame = await frameOf(page, 'a');

	await expect
		.poll(() =>
			frame.evaluate(() => {
				const image = document.querySelector<HTMLImageElement>('#tall');
				return image?.complete === true ? image.naturalHeight : 0;
			}),
		)
		.toBe(1000);
	const sources = await frame.evaluate(() => ({
		tall: document.querySelector<HTMLImageElement>('#tall')?.getAttribute('src') ?? '',
		clip: document.querySelector<HTMLVideoElement>('#clip')?.getAttribute('src') ?? '',
		data: document.querySelector<HTMLImageElement>('#data')?.naturalWidth ?? 0,
	}));
	expect(sources.tall).toMatch(/^data:image\/svg\+xml;base64,/);
	expect(sources.clip).toMatch(/^data:video\/webm;base64,/);
	expect(sources.data).toBe(4);
	await expect
		.poll(() =>
			frame.evaluate(() => {
				const background = document.querySelector('.bg');
				return background === null ? '' : getComputedStyle(background).backgroundImage;
			}),
		)
		.toMatch(/^url\("data:image\/svg\+xml;base64,/);
	// The img, the <style> url() and the second frame share one host read.
	expect((await assetRequests(page)).filter((name) => name === 'tall.svg')).toEqual(['tall.svg']);
	expect(harness.abortedRequests()).toBe(0);
	// The height report follows the image's load past 1000 px.
	await expect
		.poll(async () =>
			Math.max(
				...(await messagesOfType({ page, frameId: 'a', type: FRAME_HEIGHT_MESSAGE })).map(
					(message) => Number(message.height),
				),
			),
		)
		.toBeGreaterThan(1000);
});

test('edit and comment posts from a page with an assets/ image carry no data: copy', async ({
	page,
}) => {
	await openHarness(page, { savedView: { x: 0, y: 0, zoom: 0.5 }, chromeCsp: true });
	await serveTestAssets(page);
	await postToChrome(page, canvasUpdated([assetFrame('a')]));
	await untilHeightReported(page, 'a');
	const frame = await frameOf(page, 'a');
	await expect
		.poll(() => frame.evaluate(() => document.querySelector('#tall')?.getAttribute('src') ?? ''))
		.toMatch(/^data:/);

	const pick = async (selector: string): Promise<void> => {
		const before = (await picksOf(page, 'a')).length;
		await clickAt(page, centerOf(await frameElementBox({ page, frameId: 'a', selector })));
		await expect.poll(async () => (await picksOf(page, 'a')).length).toBeGreaterThan(before);
	};

	await enterEditMode(page);
	await pick('#tall');
	await pick('#text');
	const text = inspector(page).locator('[data-cd-field="text"]');
	await text.fill('New caption');
	await text.blur();
	await expect.poll(async () => (await requestsOf(page, 'artboard:edit')).length).toBe(1);

	await commentButton(page).click();
	await pick('#tall');
	await popover(page).getByRole('textbox', { name: 'Comment' }).fill('Swap this photo');
	await page.keyboard.press('Enter');
	await expect.poll(async () => (await requestsOf(page, 'comment:create')).length).toBe(1);

	const hostPosts = JSON.stringify(await posted(page));
	expect(hostPosts).not.toContain(';base64,');
});

// Reload from disk shows a replaced asset: the reload post clears the chrome's copies.
test('a reload post asks the host for every asset again', async ({ page }) => {
	await openHarness(page, { chromeCsp: true });
	await serveTestAssets(page);
	await postToChrome(page, canvasUpdated([assetFrame('a')]));
	await expect
		.poll(async () => (await assetRequests(page)).filter((name) => name === 'tall.svg'))
		.toHaveLength(1);
	await postToChrome(page, canvasUpdated([assetFrame('a')]));
	await postToChrome(page, { ...canvasUpdated([assetFrame('a')]), reload: true });
	await expect
		.poll(async () => (await assetRequests(page)).filter((name) => name === 'tall.svg'))
		.toHaveLength(2);
});

// A refused asset (a symlink, an unknown type, a missing file): the host answers null, the image
// stays broken, and the rest of the frame renders.
test('an asset the host refuses leaves a broken image and the frame renders', async ({ page }) => {
	await openHarness(page, { chromeCsp: true });
	await postToChrome(page, canvasUpdated([assetFrame('a')]));
	await untilHeightReported(page, 'a');
	await expect
		.poll(async () => (await assetRequests(page)).filter((name) => name === 'tall.svg'))
		.toHaveLength(1);
	const frame = await frameOf(page, 'a');
	await expect
		.poll(() =>
			frame.evaluate(() => {
				const image = document.querySelector<HTMLImageElement>('#tall');
				return image?.complete === true;
			}),
		)
		.toBe(true);
	const state = await frame.evaluate(() => ({
		src: document.querySelector('#tall')?.getAttribute('src') ?? '',
		width: document.querySelector<HTMLImageElement>('#tall')?.naturalWidth ?? -1,
		text: document.querySelector('#text')?.textContent ?? '',
	}));
	expect(state).toEqual({ src: 'assets/tall.svg', width: 0, text: 'Caption' });
});

// A host that never answers: the bridge gives up after 30 s, the frame renders with a broken image,
// and a late or unmatched asset:loaded is consumed without effect.
test('an unanswered asset request gives up after 30 s, and a late answer is ignored', async ({
	page,
}) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await openHarness(page, { chromeCsp: true });
	await holdAssetAnswers(page);
	await page.clock.install();
	await postToChrome(page, canvasUpdated([assetFrame('a')]));
	await expect.poll(async () => (await requestsOf(page, 'asset:read')).length).toBeGreaterThan(0);
	const iframe = page.locator('[data-cd-frame-id="a"] iframe');
	await expect(iframe).not.toHaveAttribute('src', /^blob:/);
	await page.clock.runFor(30_000);
	await expect(iframe).toHaveAttribute('src', /^blob:/);
	for (const request of await requestsOf(page, 'asset:read')) {
		await postToChrome(page, {
			type: 'asset:loaded',
			requestId: String(request.requestId),
			dataUrl: 'data:image/png;base64,eA==',
		});
	}
	await postToChrome(page, { type: 'asset:loaded', requestId: 'unknown', dataUrl: null });
	const frame = await frameOf(page, 'a');
	expect(
		await frame.evaluate(() => document.querySelector('#tall')?.getAttribute('src') ?? ''),
	).toBe('assets/tall.svg');
	expect(errors).toEqual([]);
});
