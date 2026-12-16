import assert from 'node:assert/strict';

import { test } from 'vite-plus/test';

import { assetReferences, inlineAssetReferences } from './assetReferences';
import { MAX_FRAME_ASSETS } from './layout';

const names = (html: string): string[] => assetReferences(html).map(({ name }) => name);

test('assetReferences: the stamper order, srcset candidates and url() values, ranges exact', () => {
	const html = `<style>.a { background: url('assets/style.png') }</style>
<img srcset="assets/one.png 1x, assets/two.png 2x" src="assets/img.png">
<video poster="./assets/poster.png"><source src="assets/clip.mp4"></video>`;
	assert.deepEqual(names(html), [
		'img.png',
		'clip.mp4',
		'poster.png',
		'one.png',
		'two.png',
		'style.png',
	]);
	for (const { range } of assetReferences(html)) {
		assert.match(html.slice(range.start, range.end), /^(?:\.\/)?assets\/[a-z]+\.(?:png|mp4)$/);
	}
});

test('assetReferences: never style="", script, template, noscript or an encoded value', () => {
	assert.deepEqual(
		names(`<div style="background:url(assets/a.png)"></div>
<script>img.src = "assets/b.png"</script>
<template><img src="assets/c.png"></template>
<noscript><img src="assets/d.png"></noscript>
<img src="assets/e&amp;f.png">
<audio src="assets/g.mp3"></audio>`),
		[],
	);
});

test('assetReferences: only the first MAX_FRAME_ASSETS distinct names', () => {
	const html = Array.from(
		{ length: MAX_FRAME_ASSETS + 2 },
		(_, index) => `<img src="assets/${index}.png">`,
	).join('');
	const listed = names(`${html}<img src="assets/0.png">`);
	assert.equal(new Set(listed).size, MAX_FRAME_ASSETS);
	assert.equal(listed.at(-1), '0.png');
});

test('inlineAssetReferences: replaces only the named references, every other byte stays', () => {
	const html = `<img src="assets/a.png"><img src='assets/missing.png'><p>assets/a.png</p><style>i{background:url(assets/a.png)}</style>`;
	const inlined = inlineAssetReferences({
		html,
		dataUrls: new Map([['a.png', 'data:image/png;base64,AAAA']]),
	});
	assert.equal(
		inlined,
		`<img src="data:image/png;base64,AAAA"><img src='assets/missing.png'><p>assets/a.png</p><style>i{background:url(data:image/png;base64,AAAA)}</style>`,
	);
});
