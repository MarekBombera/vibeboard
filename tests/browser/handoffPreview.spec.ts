import { expect, type Page, test } from '@playwright/test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runnerImport } from 'vite-plus';

import { iifeStringPlugin } from '../../scripts/iifeStringPlugin';
import type * as HandoffCanvasHtml from '../../src/disk/handoffCanvasHtml';

// 15g1: canvas.html opens from file://, where Chromium refuses a file:// image in a sandboxed
// srcdoc frame (an opaque origin). The export inlines each frame's image assets as data: URLs
// instead. The page is the export's own (F-603): `?iife` imports need Vite, so it loads the module
// through Vite's module runner.
const PNG_BASE64 =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const FRAME_HTML = '<!DOCTYPE html><html><head></head><body><img src="assets/a.png"></body></html>';
const FOLDER = 'ungrouped';

const loadBuilder = async (): Promise<typeof HandoffCanvasHtml.buildCanvasPreviewHtml> => {
	const { module } = await runnerImport<typeof HandoffCanvasHtml>(
		join(__dirname, '..', '..', 'src', 'disk', 'handoffCanvasHtml.ts'),
		{ configFile: false, plugins: [iifeStringPlugin()], logLevel: 'silent' },
	);
	return module.buildCanvasPreviewHtml;
};

// The frame image's naturalWidth once it has loaded or failed.
const settledWidth = async (page: Page, id: string): Promise<number> => {
	const image = page.frameLocator(`iframe[data-cd-frame="${id}"]`).locator('img');
	await expect
		.poll(async () => image.evaluate((element: HTMLImageElement) => element.complete))
		.toBe(true);
	return image.evaluate((element: HTMLImageElement) => element.naturalWidth);
};

test('canvas.html over file:// shows an inlined asset and refuses the plain reference', async ({
	page,
}) => {
	const buildCanvasPreviewHtml = await loadBuilder();
	const folder = await mkdtemp(join(tmpdir(), 'vibeboard-preview-'));
	try {
		const bytes = Buffer.from(PNG_BASE64, 'base64');
		const frame = { label: 'Frame', y: 0, width: 200, folder: FOLDER, html: FRAME_HTML };
		// Both frames' copies sit where their <base href> resolves assets/a.png, as in a leaf.
		for (const id of ['inlined', 'plain']) {
			await mkdir(join(folder, FOLDER, id, 'assets'), { recursive: true });
			await writeFile(join(folder, FOLDER, id, 'assets', 'a.png'), bytes);
		}
		const html = buildCanvasPreviewHtml({
			exportId: 'canvas-1',
			frames: [
				{
					...frame,
					id: 'inlined',
					x: 0,
					assets: [{ name: 'a.png', bytes, mimeType: 'image/png' }],
				},
				{ ...frame, id: 'plain', x: 300 },
			],
		});
		await writeFile(join(folder, 'canvas.html'), html);
		await page.goto(pathToFileURL(join(folder, 'canvas.html')).href);
		expect(await settledWidth(page, 'inlined')).toBe(1);
		expect(await settledWidth(page, 'plain')).toBe(0);
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
});
