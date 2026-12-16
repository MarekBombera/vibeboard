import assert from 'node:assert/strict';

import { test } from 'vite-plus/test';

import {
	checkEmbeddedImageValue,
	embeddedImageWarning,
	planImageExtraction,
	type SkipReason,
	spliceImageReferences,
} from './embeddedImages';
import { MAX_ASSET_MB } from './layout';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

// `size` decoded bytes: a PNG signature, then filler (`fill` varies the bytes, so the hash).
const pngBytes = (size: number, fill = 1): Buffer =>
	Buffer.concat([Buffer.from(PNG_SIGNATURE), Buffer.alloc(Math.max(0, size - 8), fill)]);

const pngUrl = (size: number, fill = 1): string =>
	`data:image/png;base64,${pngBytes(size, fill).toString('base64')}`;

const WEBP = Buffer.concat([
	Buffer.from('RIFF'),
	Buffer.from([0, 0, 0, 0]),
	Buffer.from('WEBP'),
	Buffer.alloc(20, 7),
]);

const ids = { artboardId: 'hero', pageId: 'page-1' };

const warn = (html: string, baseHtml = ''): ReturnType<typeof embeddedImageWarning> =>
	embeddedImageWarning({ html, baseHtml, ...ids });

const skips = (html: string): Record<string, number> =>
	Object.fromEntries(planImageExtraction(html).skipped);

const occurrenceCount = (html: string): number => html.match(/data:image\//gi)?.length ?? 0;

// Every data:image/ occurrence is extracted or counted under one reason.
const assertAccounted = (html: string): void => {
	const plan = planImageExtraction(html);
	const extracted = plan.images.reduce((sum, image) => sum + image.ranges.length, 0);
	const skipped = [...plan.skipped.values()].reduce((sum, count) => sum + count, 0);
	assert.equal(extracted + skipped, occurrenceCount(html));
};

test('warning: over 8,192 decoded bytes only, padding subtracted', () => {
	assert.equal(warn(`<img src="${pngUrl(8191)}">`), undefined);
	assert.equal(warn(`<img src="${pngUrl(8192)}">`), undefined);
	const over = warn(`<img src="${pngUrl(8193)}">`);
	assert.deepEqual(over?.images, [{ mime: 'image/png', bytes: 8193 }]);
	assert.equal(over?.count, 1);
	for (const size of [9000, 9001, 9002]) {
		const payload = pngBytes(size).toString('base64');
		assert.equal(
			warn(`<img src="data:image/png;base64,${payload}">`)?.images[0]?.bytes,
			Buffer.from(payload, 'base64').length,
		);
	}
});

test('warning: an image already in the base gets none, also wrapped differently', () => {
	const url = pngUrl(20_000);
	assert.equal(warn(`<p>new</p><img src="${url}">`, `<img src="${url}">`), undefined);
	const wrapped = url.replace(/(.{76})/g, '$1\n');
	assert.equal(warn(`<img src="${url}">`, `<img src="${wrapped}">`), undefined);
	assert.equal(warn(`<img src="${wrapped}">`)?.images[0]?.bytes, 20_000);
});

test('warning: editing the word after an existing image adds none (F-601, F-607)', () => {
	const url = pngUrl(20_000);
	for (const [before, after] of [
		[`<img srcset="${url} 1x">`, `<img srcset="${url} 2x">`],
		[`<img src=${url} alt=a>`, `<img src=${url} alt=b>`],
		[`<p>${url} old</p>`, `<p>${url} new</p>`],
		// F-607: the next word sits on the next line.
		[`<img src=${url}\nalt=a>`, `<img src=${url}\nalt=b>`],
		[`<p>${url}\nold</p>`, `<p>${url}\nnew</p>`],
		[`<img src=${url}\nalt=a>`, `<img src=${url}>`],
	] as const) {
		assert.equal(warn(after, before), undefined);
	}
});

test('warning: counts every added image, lists five in document order, names the ids', () => {
	const html = Array.from({ length: 7 }, (_, index) => `<img src="${pngUrl(9000 + index)}">`).join(
		'',
	);
	const warning = warn(html);
	assert.equal(warning?.count, 7);
	assert.deepEqual(
		warning?.images.map(({ bytes }) => bytes),
		[9000, 9001, 9002, 9003, 9004],
	);
	assert.equal(
		warning?.next,
		'Embedded images over 8 KB cost tokens on every read. Call extract_images({ artboardId: "hero", pageId: "page-1" }) to move those in src, poster or <style> url() into .vibeboard/assets/.',
	);
});

test('plan: every extractable position, in every quote form', () => {
	const url = pngUrl(100);
	const html = `<!DOCTYPE html><html><head><style>
.a { background: url("${url}") }
.b { background: url('${url}') }
.c { background: url(${url}) }
.e { background: url( " ${url} " ) }
</style></head><body>
<img src="${url}"><img src='${url}'><img src=${url}><img src = "${url}">
<video src="${url}" poster="${url}"><source src="${url}"></video>
<picture><source src="${url}"><img src="${url}"></picture>
<svg><style>.d { fill: url(${url}) }</style></svg>
</body></html>`;
	const plan = planImageExtraction(html);
	assert.equal(plan.images.length, 1);
	assert.equal(plan.images[0]?.ranges.length, occurrenceCount(html));
	assert.equal(plan.skipped.size, 0);
	const spliced = spliceImageReferences({
		html,
		ranges: (plan.images[0]?.ranges ?? []).map((range) => ({ range, name: 'x.png' })),
	});
	assert.equal(occurrenceCount(spliced), 0);
	// Every byte outside the ranges is unchanged: undoing the splice gives the original back.
	assert.equal(spliced.replaceAll('assets/x.png', url), html);
});

test('plan: a CRLF document and a wrapped payload still extract', () => {
	const url = pngUrl(200).replace(/(.{40})/g, '$1\r\n');
	const html = `<style>\r\n.a { background: url("${url}") }\r\n</style>\r\n<img src="${url}">`;
	const plan = planImageExtraction(html);
	assert.equal(plan.images[0]?.ranges.length, 2);
	assertAccounted(html);
});

test('plan: each place is counted under its reason, never extracted', () => {
	const url = pngUrl(100);
	const cases: [string, SkipReason, number][] = [
		[`<img srcset="${url} 1x, ${url} 2x">`, 'srcset', 2],
		[`<div style="background: url(${url})"></div>`, 'style-attribute', 1],
		[`<script>const a = "${url}";</script>`, 'script', 1],
		[`<!-- ${url} -->`, 'comment', 1],
		[`<template><img src="${url}"><p>${url}</p></template>`, 'template', 2],
		[`<noscript><img src="${url}"></noscript>`, 'other-place', 1],
		[`<title>${url}</title>`, 'other-place', 1],
		[`<img src="a.png" src="${url}">`, 'other-place', 1],
		[`<a href="${url}">x</a>`, 'other-place', 1],
		[`<style>/* ${url} */</style>`, 'other-place', 1],
		[`<svg><style><![CDATA[.a { fill: url(${url}) }]]></style></svg>`, 'encoded', 1],
		[`<img src="${url.replace('base64,', 'base64,&#65;')}">`, 'encoded', 1],
	];
	for (const [html, reason, count] of cases) {
		const plan = planImageExtraction(html);
		assert.equal(plan.images.length, 0, html.slice(0, 60));
		assert.deepEqual(skips(html), { [reason]: count }, html.slice(0, 60));
	}
});

test('plan: each bad value is counted under its reason while the good ones extract', () => {
	const good = `<img src="${pngUrl(100, 3)}">`;
	const payload = pngBytes(100).toString('base64');
	const cases: [string, SkipReason][] = [
		['data:image/svg+xml;utf8,<svg></svg>', 'not-base64'],
		[`data:image/png,${payload}`, 'not-base64'],
		[`data:image/png;base64,${payload.slice(0, 10)}!${payload.slice(10)}`, 'bad-base64'],
		[`data:image/png;base64,${payload.slice(0, 12)}%2B${payload.slice(12)}`, 'bad-base64'],
		[`data:image/png;base64,${payload}=`, 'bad-base64'],
		[`data:image/jpeg;base64,${payload}`, 'type-mismatch'],
		[`data:image/jpg;base64,${payload}`, 'unlisted-type'],
		[`data:image/tiff;base64,${payload}`, 'unlisted-type'],
	];
	for (const [value, reason] of cases) {
		const html = `${good}<img src="${value}">`;
		const plan = planImageExtraction(html);
		assert.equal(plan.images.length, 1, reason);
		assert.deepEqual(skips(html), { [reason]: 1 }, value.slice(0, 40));
	}
});

test('plan: an image over MAX_ASSET_MB is too-large from its length alone', () => {
	const over = 'A'.repeat(Math.ceil((MAX_ASSET_MB * 1024 * 1024 * 4) / 3) + 8);
	assert.deepEqual(checkEmbeddedImageValue(`data:image/png;base64,${over}`), { skip: 'too-large' });
	assert.deepEqual(checkEmbeddedImageValue(`data:image/png;base64,${'A'.repeat(64)}`), {
		skip: 'type-mismatch',
	});
});

test('plan: one entry per image, named by its hash and type', () => {
	const webp = `data:image/webp;base64,${WEBP.toString('base64')}`;
	const html = `<img src="${webp}"><p>x</p><img src="${webp}"><img src="${pngUrl(64)}">`;
	const plan = planImageExtraction(html);
	assert.equal(plan.images.length, 2);
	assert.match(plan.images[0]?.name ?? '', /^[0-9a-f]{16}\.webp$/);
	assert.equal(plan.images[0]?.ranges.length, 2);
	assert.match(plan.images[1]?.name ?? '', /^[0-9a-f]{16}\.png$/);
	assert.deepEqual(Buffer.from(plan.images[0]?.bytes ?? []), WEBP);
});

test('plan: existing asset names come from the stamper positions', () => {
	const plan = planImageExtraction(
		`<img src="assets/a.png" srcset="assets/b.png 2x"><div style="background:url(assets/c.png)"></div><style>.x{background:url(assets/d.png)}</style>`,
	);
	assert.deepEqual([...plan.existingAssetNames], ['a.png', 'b.png', 'd.png']);
});

test('plan: every occurrence is accounted for in a mixed document', () => {
	const url = pngUrl(100);
	assertAccounted(
		`<html data-x="${url}"><body><img src="${url}"><img srcset="${url}"><script>"${url}"</script><!--${url}--><img src="${url.toUpperCase()}"><template><style>url(${url})</style></template></body></html><p x="${url}"`,
	);
});
