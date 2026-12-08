import { expect, test } from '@playwright/test';

import { hashHtml } from '../../src/disk/hash';
import type { PostedCanvasFrame } from '../../src/webview/hostMessages';
import { canvasUpdated, openHarness, postToChrome } from './harness';

// 13f2: the toolbar names the active frame by its label; id and gen move to the tooltip and the
// visually hidden text.

const frame = (id: string, label: string, x: number, generation: number): PostedCanvasFrame => ({
	id,
	label,
	x,
	y: 0,
	width: 400,
	generation,
	hash: hashHtml(id),
	canUndo: false,
	canRedo: false,
	html: `<!doctype html><html><body><p>${label}</p></body></html>`,
});

const FRAMES = [frame('pricing-v3', 'Pricing v3', 0, 4), frame('hero', 'Hero', 600, 2)];

test('the toolbar shows the active label, with id and gen in the tooltip and hidden text', async ({
	page,
}) => {
	await openHarness(page);
	const artboard = page.locator('.bar .artboard');
	await expect(artboard).toContainText('No artboard');
	await expect(artboard).not.toHaveAttribute('title');

	await postToChrome(page, canvasUpdated(FRAMES));
	await expect(artboard.locator('.artboard-label')).toHaveText('Pricing v3');
	await expect(artboard).toHaveAttribute('title', 'id pricing-v3 · gen 4');
	await expect(artboard.locator('.visually-hidden')).toHaveText(', id pricing-v3, generation 4');
	// Visible text (all but the visually hidden span): the label only, no id and no gen.
	expect(
		await artboard.evaluate((element) => {
			const copy = element.cloneNode(true) as HTMLElement;
			copy.querySelector('.visually-hidden')?.remove();
			return copy.textContent.trim();
		}),
	).toBe('Pricing v3');

	await postToChrome(page, { ...canvasUpdated(FRAMES), activeArtboardId: 'hero' });
	await expect(artboard.locator('.artboard-label')).toHaveText('Hero');
	await expect(artboard).toHaveAttribute('title', 'id hero · gen 2');
	await expect(artboard.locator('.visually-hidden')).toHaveText(', id hero, generation 2');

	// An active id with no frame in the list falls back to the id.
	await postToChrome(page, { ...canvasUpdated(FRAMES), activeArtboardId: 'ghost' });
	await expect(artboard.locator('.artboard-label')).toHaveText('ghost');
});
