import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';
import {
	nextScreenRatio,
	resetRatioAnchor,
	shouldPublishRatio,
	type RatioState,
} from './screenRatio';

const sample = (clientX: number, screenX: number) => ({ clientX, screenX, clientY: 0, screenY: 0 });
const initial: RatioState = { anchor: sample(0, 0), lastSample: undefined, ratio: undefined };

test('a short move keeps the anchor and two agreeing sweeps adopt the mean', () => {
	assert.equal(nextScreenRatio(initial, sample(127, 200)), initial);
	const first = nextScreenRatio(initial, sample(128, 154));
	assert.equal(first.ratio, undefined);
	const second = nextScreenRatio(first, sample(256, 307));
	assert.equal(second.ratio, 307 / 256);
	assert.ok(Math.abs(second.ratio / 1.2 - 1) < 0.01);
	assert.deepEqual(resetRatioAnchor(second), {
		anchor: undefined,
		lastSample: undefined,
		ratio: second.ratio,
	});
});

test('one disagreeing or invalid sample breaks agreement', () => {
	for (const outlier of [0, -1, 0.1, 6, Number.NaN, Number.POSITIVE_INFINITY, 2]) {
		const first = nextScreenRatio(initial, sample(128, 128));
		const next = nextScreenRatio(first, sample(256, 128 + 128 * outlier));
		assert.equal(next.lastSample, outlier === 2 ? 2 : undefined);
		assert.equal(next.ratio, undefined);
		assert.equal(nextScreenRatio(next, sample(384, 256 + 128 * outlier)).ratio, undefined);
	}
	assert.equal(
		nextScreenRatio(nextScreenRatio(initial, sample(128, 0)), sample(256, 0)).ratio,
		undefined,
	);
});

test('the dominant axis can change and a disagreeing pair slides', () => {
	const first = nextScreenRatio(initial, sample(128, 256));
	const next = nextScreenRatio(first, { ...sample(128, 256), clientY: -150, screenY: -150 });
	assert.equal(next.ratio, undefined);
	assert.equal(
		nextScreenRatio(next, { ...sample(128, 256), clientY: -300, screenY: -300 }).ratio,
		1,
	);
});

test('publish relative to the last sent ratio even at low zoom', () => {
	assert.ok(shouldPublishRatio(0.205, 0.2));
	for (const ratio of [0.2, 1, 5]) {
		assert.equal(shouldPublishRatio(ratio * 0.9995, ratio), false);
		assert.equal(shouldPublishRatio(ratio * 0.998, ratio), true);
	}
});
