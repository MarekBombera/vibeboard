// @vitest-environment happy-dom
import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { planImageExtraction, spliceImageReferences } from '../disk/embeddedImages';
import { MAX_FRAME_ASSETS } from '../disk/layout';
import { assetName } from './assetUrls';
import { CANVAS_RUNTIME_ATTRIBUTE, FRAME_MODE_ATTRIBUTE } from './frame/frameMessages';
import runtimeSource from './frame/runtime.ts?iife';
import { stampArtboardHtml } from './stampArtboardHtml';

// Pinned values: the module keeps these private.
const FRAME_CSP =
	"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:";

const runtimeSelector = `script[${CANVAS_RUNTIME_ATTRIBUTE}]`;

const parse = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');

// Frame.svelte's loader, with a fake host: every asset gets `data:<file>`, except `missing.png`,
// which the host refuses.
const fakeLoad = async (ref: string): Promise<string | undefined> => {
	const name = assetName(ref);
	return name === undefined || name.endsWith('missing.png')
		? undefined
		: `data:${name.slice(name.lastIndexOf('/') + 1)}`;
};

const stampText = async (html: string): Promise<string> =>
	stampArtboardHtml({
		html,
		nonce: 'N',
		runtimeSource: 'window.runtime = 1;',
		mode: 'comment',
		loadAsset: fakeLoad,
	});

const stamp = async (html: string): Promise<Document> => parse(await stampText(html));

test('the artboard meta http-equiv is replaced by FRAME_CSP and every script and style carries the nonce', async () => {
	const stamped = await stamp(
		'<html><head><meta http-equiv="Content-Security-Policy" content="default-src *"><style>p{}</style></head><body><script>1</script><script nonce="old">2</script></body></html>',
	);
	const policies = stamped.querySelectorAll('meta[http-equiv]');
	assert.equal(policies.length, 1);
	assert.equal(policies[0]?.getAttribute('http-equiv'), 'Content-Security-Policy');
	assert.equal(policies[0]?.getAttribute('content'), FRAME_CSP);
	const tagged = [...stamped.querySelectorAll('script, style')];
	assert.equal(tagged.length, 4);
	for (const element of tagged) {
		assert.equal(element.getAttribute('nonce'), 'N');
	}
});

const policySelector = 'meta[http-equiv="Content-Security-Policy"]';

test('head starts with charset (when present), FRAME_CSP, then the runtime', async () => {
	const withCharset = await stamp(
		'<head><title>t</title><meta charset="utf-8"><style>x</style></head>',
	);
	const first = withCharset.head.firstElementChild;
	assert.ok(first?.matches('meta[charset]'));
	assert.ok(first?.nextElementSibling?.matches(policySelector));
	assert.ok(first?.nextElementSibling?.nextElementSibling?.matches(runtimeSelector));

	const withoutCharset = await stamp('<head><title>t</title></head><p>x</p>');
	// No stray text node (a prepended null) before the policy.
	assert.equal(withoutCharset.head.firstChild?.nodeName, 'META');
	assert.ok(withoutCharset.head.firstElementChild?.matches(policySelector));
	assert.ok(withoutCharset.head.firstElementChild?.nextElementSibling?.matches(runtimeSelector));

	const fragment = await stamp('<p>only body</p>');
	assert.ok(fragment.head.firstElementChild?.matches(policySelector));
	assert.ok(fragment.head.firstElementChild?.nextElementSibling?.matches(runtimeSelector));
});

// A script parsed before the policy would run unrestricted and could inject a nonce'd remote script.
test('FRAME_CSP precedes every artboard script, even one placed before meta charset', async () => {
	const stamped = await stamp(
		'<head><script>early()</script><meta charset="utf-8"></head><body></body>',
	);
	const policy = stamped.querySelector(policySelector);
	assert.ok(policy);
	for (const script of stamped.querySelectorAll('script')) {
		assert.ok(
			policy.compareDocumentPosition(script) & Node.DOCUMENT_POSITION_FOLLOWING,
			script.outerHTML,
		);
	}
});

// The parse is a fragment parse, which drops the <html> tag; only the DOMParser step keeps these.
test('the html element keeps its attributes, including a value containing >', async () => {
	const stamped = await stamp(
		'<!doctype html><html lang="cs" data-x="a>b"><head><style>p{}</style></head><body class="b">x</body></html>',
	);
	assert.equal(stamped.documentElement.getAttribute('lang'), 'cs');
	assert.equal(stamped.documentElement.getAttribute('data-x'), 'a>b');
	assert.equal(stamped.body.getAttribute('class'), 'b');
});

test('a pre-existing runtime script is replaced, not duplicated', async () => {
	const stamped = await stamp(
		`<head><meta charset="utf-8"></head><body><script ${CANVAS_RUNTIME_ATTRIBUTE}>evil()</script></body>`,
	);
	const runtimes = stamped.querySelectorAll(runtimeSelector);
	assert.equal(runtimes.length, 1);
	assert.equal(runtimes[0]?.textContent, 'window.runtime = 1;');
	assert.equal(runtimes[0]?.getAttribute('nonce'), 'N');
});

test('the runtime script carries the mode the new document starts in (F-383)', async () => {
	const runtime = (await stamp('<p>x</p>')).querySelector(runtimeSelector);
	assert.equal(runtime?.getAttribute(FRAME_MODE_ATTRIBUTE), 'comment');
});

test('output starts with a doctype and re-parses with the real runtime exactly once', async () => {
	const output = await stampArtboardHtml({
		html: '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><p>a</p></body></html>',
		nonce: 'N',
		runtimeSource,
		mode: 'interact',
		loadAsset: fakeLoad,
	});
	assert.ok(output.startsWith('<!DOCTYPE html><html'));
	const runtimes = parse(output).querySelectorAll(runtimeSelector);
	assert.equal(runtimes.length, 1);
	assert.equal(runtimes[0]?.textContent, runtimeSource);
});

test('static asset references in src, srcset and poster become data: URLs', async () => {
	const stamped = await stamp(`<body>
		<img id="a" src="assets/a.png">
		<img id="b" srcset=" assets/b.png 1x ,./assets/b2.png  2x, https://x.test/c.png 3x">
		<picture><source id="c" src="assets/c.webp" srcset="assets/c.webp 480w"></picture>
		<video id="d" src="assets/d.webm" poster="assets/d.png"><source id="e" src="./assets/e.webm"></video>
	</body>`);
	const attribute = (id: string, name: string): string | null =>
		stamped.getElementById(id)?.getAttribute(name) ?? null;
	assert.equal(attribute('a', 'src'), 'data:a.png');
	assert.equal(attribute('b', 'srcset'), 'data:b.png 1x, data:b2.png 2x, https://x.test/c.png 3x');
	assert.equal(attribute('c', 'src'), 'data:c.webp');
	assert.equal(attribute('c', 'srcset'), 'data:c.webp 480w');
	assert.equal(attribute('d', 'src'), 'data:d.webm');
	assert.equal(attribute('d', 'poster'), 'data:d.png');
	assert.equal(attribute('e', 'src'), 'data:e.webm');
});

test('<style> url() in every quote form becomes a quoted data: URL', async () => {
	const stamped = await stamp(
		`<style>a{background:url(assets/a.png)} b{background:url( "assets/b.png" )} i{background:URL('./assets/c.png')} s{background:url(assets/missing.png)}</style>`,
	);
	assert.equal(
		stamped.querySelector('style')?.textContent,
		`a{background:url("data:a.png")} b{background:url("data:b.png")} i{background:url("data:c.png")} s{background:url(assets/missing.png)}`,
	);
});

test('everything else stays as written', async () => {
	const untouched = [
		'<div id="x" style="background:url(assets/a.png)"></div>',
		'<a id="x" href="assets/a.png">a</a>',
		'<audio id="x" src="assets/a.png"></audio>',
		'<audio id="x"><source src="assets/a.png"></audio>',
		'<img id="x" src="/assets/a.png">',
		'<img id="x" src="Assets/a.png">',
		'<img id="x" src="https://x.test/assets/a.png">',
		'<img id="x" src="data:image/png;base64,AAAA">',
		'<img id="x" src="assets/../pages/x.html">',
		'<img id="x" src="assets/missing.png">',
		'<img id="x" srcset="https://x.test/a.png 1x,  /b.png 2x">',
	];
	for (const html of untouched) {
		const original = (await stamp(`<body>${html}</body>`)).getElementById('x')?.outerHTML;
		assert.equal(original, parse(html).getElementById('x')?.outerHTML, html);
	}
});

test('stamping the same html twice gives the same document', async () => {
	const html = '<img src="assets/a.png"><style>p{background:url(assets/a.png)}</style>';
	assert.equal(await stampText(html), await stampText(html));
});

test(`a frame loads at most ${MAX_FRAME_ASSETS} asset files; other references and repeats take no slot`, async () => {
	const requested: string[] = [];
	const others = Array.from(
		{ length: MAX_FRAME_ASSETS },
		(_, index) =>
			`<img src="https://example.com/${index}.png"><img src="data:image/png;base64,${index}">`,
	);
	const images = Array.from(
		{ length: MAX_FRAME_ASSETS + 2 },
		(_, index) => `<img src="assets/${index}.png"><img src="./assets/${index}.png?v=2">`,
	);
	const output = await stampArtboardHtml({
		html: `<body>${others.join('')}${images.join('')}</body>`,
		nonce: 'N',
		runtimeSource: 'window.runtime = 1;',
		mode: 'comment',
		loadAsset: async (ref) => {
			requested.push(ref);
			return fakeLoad(ref);
		},
	});
	// Every repeat of a file still gets its copy; the chrome's cache reads each file once.
	assert.equal(new Set(requested.map(assetName)).size, MAX_FRAME_ASSETS);
	assert.ok(requested.every((ref) => assetName(ref) !== undefined));
	assert.ok(output.includes(`src="assets/${MAX_FRAME_ASSETS}.png"`));
	// Both references to a capped-in file are rewritten, not only the first.
	assert.equal(output.split('src="data:0.png"').length - 1, 2);
});

// 15g1: an extracted frame renders the same as the embedded one once the panel loads its assets.
test('an extracted document resolves every position back to the original data: URL', async () => {
	const png = (fill: number): string =>
		`data:image/png;base64,${Buffer.concat([
			Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
			Buffer.alloc(40, fill),
		]).toString('base64')}`;
	const html = `<style>i{background:url("${png(6)}")}</style><body>
		<img id="a" src="${png(1)}">
		<video id="b" src="${png(2)}" poster="${png(3)}"><source id="c" src="${png(4)}"></video>
		<picture><source id="d" src="${png(5)}"></picture>
	</body>`;
	const plan = planImageExtraction(html);
	assert.equal(plan.images.length, 6);
	const original = new Map(
		plan.images.map(({ name, bytes, mime }) => [
			name,
			`data:${mime};base64,${Buffer.from(bytes).toString('base64')}`,
		]),
	);
	const extracted = spliceImageReferences({
		html,
		ranges: plan.images.flatMap(({ name, ranges }) => ranges.map((range) => ({ range, name }))),
	});
	assert.equal(extracted.includes('data:image/'), false);
	const stamped = parse(
		await stampArtboardHtml({
			html: extracted,
			nonce: 'N',
			runtimeSource: 'window.runtime = 1;',
			mode: 'comment',
			loadAsset: async (ref) => original.get(assetName(ref) ?? ''),
		}),
	);
	const attribute = (id: string, name: string): string | null =>
		stamped.getElementById(id)?.getAttribute(name) ?? null;
	assert.deepEqual(
		[
			attribute('a', 'src'),
			attribute('b', 'src'),
			attribute('b', 'poster'),
			attribute('c', 'src'),
			attribute('d', 'src'),
		],
		[png(1), png(2), png(3), png(4), png(5)],
	);
	assert.equal(
		stamped.querySelector('style:not([data-cd-runtime])')?.textContent,
		`i{background:url("${png(6)}")}`,
	);
	assert.equal(stamped.documentElement.outerHTML.includes('assets/'), false);
});
