import assert from 'node:assert/strict';
import { test, vi } from 'vite-plus/test';

import { fake } from '../../testing/fake';
import { MAX_STAGE_ZOOM, MIN_STAGE_ZOOM } from '../stageGeometry';
import { installStageZoom, screenPoint } from './stageZoom';

// The iframe's screen origin is (500, 300); the pointer is at frame px (40, 20).
const event = { screenX: 540, screenY: 320, clientX: 40, clientY: 20 };

type Listener = (message: { source: unknown; isTrusted: boolean; data: unknown }) => void;

const listeners: Listener[] = [];
vi.stubGlobal('window', {
	addEventListener: (_type: string, listener: Listener) => listeners.push(listener),
});
const host = fake<Window>({});
installStageZoom(host);

const send = (
	zoom: number,
	{ source = host, isTrusted = true }: { source?: unknown; isTrusted?: boolean } = {},
): void => {
	for (const listener of listeners) {
		listener({ source, isTrusted, data: { type: 'cd:zoom', zoom } });
	}
};

test('screenPoint scales only the client part by the stage zoom', () => {
	assert.deepEqual(screenPoint(event), { x: 540, y: 320 });
	send(0.25);
	assert.deepEqual(screenPoint(event), { x: 510, y: 305 });
	send(2);
	assert.deepEqual(screenPoint(event), { x: 580, y: 340 });
});

test('an out-of-range zoom is clamped; an untrusted or foreign one is ignored', () => {
	send(1000);
	assert.deepEqual(screenPoint(event), {
		x: 500 + 40 * MAX_STAGE_ZOOM,
		y: 300 + 20 * MAX_STAGE_ZOOM,
	});
	send(0.001);
	assert.deepEqual(screenPoint(event), {
		x: 500 + 40 * MIN_STAGE_ZOOM,
		y: 300 + 20 * MIN_STAGE_ZOOM,
	});
	send(1, { isTrusted: false });
	send(1, { source: {} });
	assert.deepEqual(screenPoint(event), {
		x: 500 + 40 * MIN_STAGE_ZOOM,
		y: 300 + 20 * MIN_STAGE_ZOOM,
	});
});
