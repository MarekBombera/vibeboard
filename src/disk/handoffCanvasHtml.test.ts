import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { runInNewContext } from 'node:vm';
import { expect, test } from 'vite-plus/test';

import { type CanvasPreviewFrame, buildCanvasPreviewHtml } from './handoffCanvasHtml';
import canvasRuntimeSource from '../webview/frame/runtime.ts?iife';
import { nextFrameHeight } from '../webview/stageGeometry';
import stageGeometrySource from '../webview/stageGeometry.ts?iife';

const scrubHandoffSnapshot = ({ text, exportId }: { text: string; exportId: string }): string => {
	const prefixes = [...new Set([tmpdir(), '/var/folders/', '/tmp/'])].sort(
		(left, right) => right.length - left.length,
	);
	let scrubbed = text;
	for (const prefix of prefixes) {
		scrubbed = scrubbed.split(prefix).join('<tmp>');
	}
	return scrubbed
		.split(exportId)
		.join('<exportId>')
		.replaceAll(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g, '<exportedAt>');
};

const decodeAttribute = (value: string): string =>
	value
		.replaceAll('&#39;', "'")
		.replaceAll('&quot;', '"')
		.replaceAll('&gt;', '>')
		.replaceAll('&lt;', '<')
		.replaceAll('&amp;', '&');

const frame = (overrides: Partial<CanvasPreviewFrame> & { id: string }): CanvasPreviewFrame => ({
	label: overrides.id,
	x: 0,
	y: 0,
	width: 400,
	folder: 'ungrouped',
	html: '<p>frame</p>',
	...overrides,
});

const iframeTags = (html: string): string[] => html.match(/<iframe [^>]*>/g) ?? [];

const attributeOf = (tag: string, name: string): string | undefined =>
	new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1];

const styleNumber = (tag: string, property: string): number => {
	const match = new RegExp(`${property}:(-?[0-9.]+)px`).exec(tag);
	assert.ok(match !== null, `${property} in ${tag.slice(0, 80)}`);
	return Number(match[1]);
};

const runtimeBlock = (folder: string, id: string): string =>
	`<base href="${folder}/${id}/"><script data-cd-canvas-runtime>${canvasRuntimeSource}</script>`;

// One frame's decoded srcdoc: the preview copy buildCanvasPreviewHtml embeds.
const previewFrameHtml = ({ html, folder, id }: { html: string; folder: string; id: string }) => {
	const tag = iframeTags(
		buildCanvasPreviewHtml({ exportId: 'canvas-1', frames: [frame({ id, folder, html })] }),
	)[0];
	assert.ok(tag !== undefined);
	return decodeAttribute(attributeOf(tag, 'srcdoc') ?? '');
};

test('labels and group headings are escaped and appear only as text', () => {
	const hostile = `<img src=x onerror=alert(1)> & "q" 'a'`;
	const html = buildCanvasPreviewHtml({
		exportId: 'canvas-1',
		frames: [frame({ id: 'a', label: hostile, group: hostile, folder: 'img-src-x' })],
	});
	assert.ok(!html.includes('<img'));
	assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;q&quot; &#39;a&#39;'));
	assert.equal(
		html.match(/class="cd-heading"[^>]*>([^<]*)</)?.[1],
		'&lt;img src=x onerror=alert(1)&gt; &amp; &quot;q&quot; &#39;a&#39;',
	);
});

test('one sandboxed srcdoc iframe per frame with title and data-cd-frame', () => {
	const html = buildCanvasPreviewHtml({
		exportId: 'canvas-1',
		frames: [frame({ id: 'a' }), frame({ id: 'b.v2', x: 500 })],
	});
	const tags = iframeTags(html);
	assert.equal(tags.length, 2);
	assert.deepEqual(
		tags.map((tag) => attributeOf(tag, 'data-cd-frame')),
		['a', 'b.v2'],
	);
	for (const tag of tags) {
		assert.equal(attributeOf(tag, 'sandbox'), 'allow-scripts');
		assert.ok(attributeOf(tag, 'srcdoc') !== undefined);
		assert.ok(attributeOf(tag, 'title') !== undefined);
		assert.equal(attributeOf(tag, 'src'), undefined);
	}
});

test('decoded srcdoc is exactly the preview copy and its tail is the frame HTML', () => {
	const block = runtimeBlock('desktop', 'a');
	const inputs: [string, string][] = [
		[
			'<p class="x">a &amp; b</p><script>console.log("</script>")</script>',
			`${block}<p class="x">a &amp; b</p><script>console.log("</script>")</script>`,
		],
		['', block],
		[
			'<!DOCTYPE html><html lang="en"><head><title>t</title></head><body>"q"</body></html>',
			`<!DOCTYPE html><html lang="en"><head>${block}<title>t</title></head><body>"q"</body></html>`,
		],
	];
	for (const [input, expected] of inputs) {
		const preview = previewFrameHtml({ html: input, folder: 'desktop', id: 'a' });
		assert.equal(preview, expected);
		const blockIndex = preview.indexOf(block);
		assert.ok(blockIndex >= 0);
		assert.equal(preview.slice(0, blockIndex) + preview.slice(blockIndex + block.length), input);
	}
});

test('runtime injects after head, else after html, else at the start', () => {
	const block = runtimeBlock('g', 'a');
	const inject = (html: string): string => previewFrameHtml({ html, folder: 'g', id: 'a' });
	assert.equal(
		inject('<html><HEAD data-x="1"><title>t</title></HEAD></html>'),
		`<html><HEAD data-x="1">${block}<title>t</title></HEAD></html>`,
	);
	assert.equal(
		inject('<html lang="en"><header>h</header></html>'),
		`<html lang="en">${block}<header>h</header></html>`,
	);
	assert.equal(inject('<p>x</p>'), `${block}<p>x</p>`);
	assert.equal(inject(''), block);
});

test('negative coordinates shift every box past the padding', () => {
	const html = buildCanvasPreviewHtml({
		exportId: 'canvas-1',
		frames: [
			frame({ id: 'a', x: -300, y: -200, group: 'Desktop' }),
			frame({ id: 'b', x: 200, y: 100 }),
		],
	});
	const boxes = html.match(/<(div|iframe) class="cd-[^"]*" style="[^"]*"|<iframe [^>]*>/g) ?? [];
	assert.ok(boxes.length >= 5);
	for (const box of boxes) {
		assert.ok(styleNumber(box, 'left') >= 48);
		assert.ok(styleNumber(box, 'top') >= 48);
	}
	const heading = boxes.find((box) => box.includes('cd-heading'));
	assert.ok(heading !== undefined);
	assert.equal(styleNumber(heading, 'left'), 48);
	assert.equal(styleNumber(heading, 'top'), 48);
	const [first] = iframeTags(html);
	assert.ok(first !== undefined);
	assert.equal(styleNumber(first, 'top'), 48 + 24 + 32);
});

// Skipped under Stryker: the snapshot embeds the bundled frame runtime, which instrumentation changes.
test.skipIf(process.env.STRYKER_MUTATOR_WORKER !== undefined)(
	'one heading per distinct non-empty group, none for ungrouped frames',
	() => {
		const html = buildCanvasPreviewHtml({
			exportId: 'canvas-1',
			frames: [
				frame({ id: 'a', group: 'Desktop', folder: 'desktop' }),
				frame({ id: 'b', group: 'Desktop', folder: 'desktop', x: 500 }),
				frame({ id: 'c', group: 'Mobile', folder: 'mobile', y: 1000 }),
				frame({ id: 'd', y: 2000 }),
			],
		});
		assert.deepEqual(
			[...html.matchAll(/class="cd-heading"[^>]*>([^<]*)</g)].map((match) => match[1]),
			['Desktop', 'Mobile'],
		);
		expect(scrubHandoffSnapshot({ text: html, exportId: 'canvas-1' })).toMatchSnapshot();
	},
);

test('parent document has exactly one script and it is free of closing-tag sequences', () => {
	const html = buildCanvasPreviewHtml({
		exportId: 'canvas-1',
		frames: [frame({ id: 'a', html: '<script>alert(1)</script>' })],
	});
	assert.equal(html.match(/<script/gi)?.length, 1);
	const scriptBody = /<script>([\s\S]*)<\/script>/.exec(html)?.[1];
	assert.ok(scriptBody !== undefined);
	assert.ok(!scriptBody.includes('</'));
	assert.ok(scriptBody.includes('nextFrameHeight'));
	// F-430: a middle release delivered to the viewer goes back to its frame as cd:pan-release.
	assert.ok(scriptBody.includes(`const panReleaseType = "cd:pan-release";`));
	assert.ok(scriptBody.includes(`addEventListener('pointerup'`));
	assert.ok(scriptBody.includes('panRecord = record;'));
	assert.ok(
		scriptBody.includes(
			'panRecord.iframe.contentWindow?.postMessage({ type: panReleaseType, screenX: event.screenX, screenY: event.screenY }',
		),
	);
});

test('the embedded geometry IIFE defines stageGeometry.nextFrameHeight like the direct import', () => {
	const sandbox: { stageGeometry?: { nextFrameHeight?: unknown } } = {};
	runInNewContext(stageGeometrySource, sandbox);
	const embedded = sandbox.stageGeometry?.nextFrameHeight;
	assert.equal(typeof embedded, 'function');
	const input = { current: 800, reported: 1200, state: { lastGrowth: 0, frozen: false } };
	// The vm result comes from another realm, so compare as JSON.
	assert.equal(
		JSON.stringify((embedded as typeof nextFrameHeight)(input)),
		JSON.stringify(nextFrameHeight(input)),
	);
});

// F-592: inlined images share one budget across frames, each reference counted; the rest stay
// assets/ references.
test('inlined images stop at the budget, counted per reference, and the rest stay references', () => {
	// b.png is 31 bytes, so its base64 is padded: 44 units, not 41.33.
	const sizes = new Map([
		[1, 30],
		[2, 31],
	]);
	const bytesOf = (fill: number): Uint8Array => new Uint8Array(sizes.get(fill) ?? 0).fill(fill);
	const image = (name: string, fill: number) => ({
		name,
		bytes: bytesOf(fill),
		mimeType: 'image/png',
	});
	const urlOf = (fill: number): string =>
		`data:image/png;base64,${Buffer.from(bytesOf(fill)).toString('base64')}`;
	// 22 header units plus the base64 units, per reference.
	assert.deepEqual([urlOf(1).length, urlOf(2).length], [62, 66]);
	const assets = [image('a.png', 1), image('b.png', 2)];
	const html = '<img src="assets/a.png"><img src="assets/a.png"><img src="assets/b.png">';
	const frames = [frame({ id: 'one', html, assets }), frame({ id: 'two', html, assets })];
	const count = (text: string, part: string): number => text.split(part).length - 1;

	const exact = buildCanvasPreviewHtml({
		exportId: 'canvas-1',
		frames,
		imageBudgetUnits: 62 * 2 + 66,
	});
	assert.deepEqual([count(exact, urlOf(1)), count(exact, urlOf(2))], [2, 1]);
	assert.equal(count(exact, 'assets/a.png'), 2);
	assert.equal(count(exact, 'assets/b.png'), 1);

	const short = buildCanvasPreviewHtml({
		exportId: 'canvas-1',
		frames,
		imageBudgetUnits: 62 * 2 + 66 - 1,
	});
	assert.deepEqual([count(short, urlOf(1)), count(short, urlOf(2))], [2, 0]);
	assert.equal(count(short, 'assets/b.png'), 2);
});
