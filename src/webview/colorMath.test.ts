import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { normalizeStyleValue } from '../disk/editValues';
import {
	canonicalHex,
	formatHex,
	hsvaToRgba,
	MAX_RECENT_COLORS,
	parseHex,
	pushRecent,
	rgbaToHsva,
	stepValue,
} from './colorMath';

const roundTrip = (hex: string): string => {
	const rgba = parseHex(hex);
	assert.ok(rgba !== undefined, hex);
	return formatHex(hsvaToRgba(rgbaToHsva(rgba)));
};

test('hex and HSV round-trip: red, grey, alpha, short forms', () => {
	assert.deepEqual(rgbaToHsva({ red: 255, green: 0, blue: 0, alpha: 1 }), {
		hue: 0,
		saturation: 1,
		value: 1,
		alpha: 1,
	});
	assert.equal(roundTrip('#ff0000'), '#ff0000');
	assert.equal(roundTrip('#808080'), '#808080');
	assert.equal(roundTrip('#3366cc'), '#3366cc');
	// Green is the largest channel: rgbaToHsva's green-max hue branch (F-489).
	assert.equal(roundTrip('#00aa55'), '#00aa55');
	assert.equal(roundTrip('#11223380'), '#11223380');
	assert.deepEqual(parseHex('#abc'), { red: 170, green: 187, blue: 204, alpha: 1 });
	assert.deepEqual(parseHex('#ABC8'), { red: 170, green: 187, blue: 204, alpha: 136 / 255 });
	assert.equal(parseHex('#abcde'), undefined);
	assert.equal(parseHex('red'), undefined);
	assert.equal(canonicalHex('#ABC'), '#aabbcc');
	assert.equal(canonicalHex('#11223380'), '#11223380');
	assert.equal(canonicalHex('#112233ff'), '#112233');
	assert.equal(canonicalHex('transparent'), undefined);
});

test('black keeps the hue it was dragged from', () => {
	const black = { hue: 200, saturation: 1, value: 0, alpha: 1 };
	assert.equal(formatHex(hsvaToRgba(black)), '#000000');
	// Back up from black: the held hue, not red.
	assert.equal(formatHex(hsvaToRgba({ ...black, value: 1 })), '#00aaff');
});

test('formatHex output always passes disk validation unchanged', () => {
	for (const rgba of [
		{ red: 255, green: 0, blue: 0, alpha: 1 },
		{ red: 1, green: 2, blue: 3, alpha: 0.5 },
		{ red: 0, green: 0, blue: 0, alpha: 0 },
	]) {
		const hex = formatHex(rgba);
		assert.equal(normalizeStyleValue('color', hex), hex);
		assert.equal(normalizeStyleValue('background-color', hex), hex);
	}
	assert.equal(formatHex({ red: 1, green: 2, blue: 3, alpha: 0.5 }), '#01020380');
	assert.equal(formatHex({ red: 1, green: 2, blue: 3, alpha: 0.999 }), '#010203');
});

test('stepValue: arrows, Shift and Page ×10, Home / End, clamp, other keys', () => {
	const step = (key: string, value = 50, shift = false) =>
		stepValue({ value, key, shift, min: 0, max: 100 });
	assert.equal(step('ArrowRight'), 51);
	assert.equal(step('ArrowUp'), 51);
	assert.equal(step('ArrowLeft'), 49);
	assert.equal(step('ArrowDown'), 49);
	assert.equal(step('ArrowRight', 50, true), 60);
	assert.equal(step('PageUp'), 60);
	assert.equal(step('PageDown', 50, true), 40);
	assert.equal(step('Home'), 0);
	assert.equal(step('End'), 100);
	assert.equal(step('ArrowRight', 100), 100);
	assert.equal(step('ArrowDown', 5, true), 0);
	assert.equal(step('ArrowRight', 49.6), 51);
	assert.equal(step('a'), undefined);
	assert.equal(step('Enter'), undefined);
});

test('pushRecent: newest first, no repeats, capped', () => {
	assert.deepEqual(pushRecent(['#111111', '#222222'], '#222222'), ['#222222', '#111111']);
	const full = Array.from({ length: MAX_RECENT_COLORS }, (_, index) => `#00000${index}`);
	const pushed = pushRecent(full, '#ffffff');
	assert.equal(pushed.length, MAX_RECENT_COLORS);
	assert.equal(pushed[0], '#ffffff');
	assert.equal(pushed.at(-1), '#000006');
});
