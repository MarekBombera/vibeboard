import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { MAX_STAGE_ZOOM, MIN_STAGE_ZOOM } from './stageGeometry';
import { stepZoom, zoomChoices } from './zoomChoices';

test('zoomChoices selects a preset, slots a non-preset zoom in sorted place, and rounds onto a preset', () => {
	const presetValues = ['0.5', '0.75', '0.9', '1', '1.1', '1.25', '1.5', '1.75', '2'];
	const exact = zoomChoices(1.5);
	assert.deepEqual(
		exact.options.map((option) => option.value),
		presetValues,
	);
	assert.equal(exact.selected, '1.5');
	assert.equal(exact.options.find((option) => option.value === '1.5')?.label, '150%');

	// Between 0.5 and 0.75, so arrow keys from it step to a neighbouring preset.
	const between = zoomChoices(0.63);
	assert.deepEqual(
		between.options.map((option) => option.value),
		['0.5', '0.63', ...presetValues.slice(1)],
	);
	assert.deepEqual(between.options[1], { value: '0.63', label: '63%' });
	assert.equal(between.selected, '0.63');
	// Below and above every preset: first and last.
	assert.equal(zoomChoices(0.25).options[0]?.value, '0.25');
	assert.equal(zoomChoices(3).options.at(-1)?.value, '3');

	const rounded = zoomChoices(0.996);
	assert.equal(rounded.options.length, presetValues.length);
	assert.equal(rounded.selected, '1');
});

test('stepZoom steps presets by rounded percent, scales beyond them and stops at the clamps', () => {
	assert.equal(stepZoom({ zoom: 1, direction: 'in' }), 1.1);
	assert.equal(stepZoom({ zoom: 0.996, direction: 'in' }), 1.1);
	assert.equal(stepZoom({ zoom: 0.996, direction: 'out' }), 0.9);
	assert.equal(stepZoom({ zoom: 0.63, direction: 'in' }), 0.75);
	assert.equal(stepZoom({ zoom: 0.63, direction: 'out' }), 0.5);
	// At or beyond the presets: x1.25 up, x0.8 down.
	assert.equal(stepZoom({ zoom: 2, direction: 'in' }), 2.5);
	assert.equal(stepZoom({ zoom: 0.5, direction: 'out' }), 0.4);
	assert.equal(stepZoom({ zoom: 0.3, direction: 'in' }), 0.5);
	assert.equal(stepZoom({ zoom: 3, direction: 'out' }), 2);
	// The clamps: no change at them, never past them.
	assert.equal(stepZoom({ zoom: MAX_STAGE_ZOOM, direction: 'in' }), MAX_STAGE_ZOOM);
	assert.equal(stepZoom({ zoom: MAX_STAGE_ZOOM * 0.9, direction: 'in' }), MAX_STAGE_ZOOM);
	assert.equal(stepZoom({ zoom: MIN_STAGE_ZOOM, direction: 'out' }), MIN_STAGE_ZOOM);
	assert.equal(stepZoom({ zoom: MIN_STAGE_ZOOM * 1.1, direction: 'out' }), MIN_STAGE_ZOOM);
});
