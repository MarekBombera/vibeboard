import assert from 'node:assert/strict';
import { test, vi } from 'vite-plus/test';

import { fake } from '../../testing/fake';
import { MAX_STAGE_ZOOM, MIN_STAGE_ZOOM } from '../stageGeometry';
import { installStageZoom, screenPoint, PanMotion, scaleEpoch } from './stageZoom';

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
	{
		source = host,
		isTrusted = true,
		ratio = 1,
		calibrated = true,
	}: { source?: unknown; isTrusted?: boolean; ratio?: number; calibrated?: boolean } = {},
): void => {
	for (const listener of listeners) {
		listener({ source, isTrusted, data: { type: 'cd:zoom', zoom, ratio, calibrated } });
	}
};

test('screenPoint scales only the client part by the stage zoom', () => {
	assert.deepEqual(screenPoint(event, 'corrected'), { x: 540, y: 320 });
	send(0.25);
	assert.deepEqual(screenPoint(event, 'corrected'), { x: 510, y: 305 });
	send(2);
	assert.deepEqual(screenPoint(event, 'corrected'), { x: 580, y: 340 });
});

test('an out-of-range zoom is clamped; an untrusted or foreign one is ignored', () => {
	send(1000);
	assert.deepEqual(screenPoint(event, 'corrected'), {
		x: 500 + 40 * MAX_STAGE_ZOOM,
		y: 300 + 20 * MAX_STAGE_ZOOM,
	});
	send(0.001);
	assert.deepEqual(screenPoint(event, 'corrected'), {
		x: 500 + 40 * MIN_STAGE_ZOOM,
		y: 300 + 20 * MIN_STAGE_ZOOM,
	});
	send(1, { isTrusted: false });
	send(1, { source: {} });
	assert.deepEqual(screenPoint(event, 'corrected'), {
		x: 500 + 40 * MIN_STAGE_ZOOM,
		y: 300 + 20 * MIN_STAGE_ZOOM,
	});
});

const near = (actual: number, expected: number): void =>
	assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} vs ${expected}`);

test('15e: Cursor F5 release tracks the hand even when the frame raced away', () => {
	send(0.4644721088274823, { ratio: 5 / 6 });
	const press = screenPoint(
		{ screenX: 1542, screenY: 503, clientX: 1482.056274, clientY: 580.650024 },
		'direct',
	);
	const late = screenPoint(
		{ screenX: 1539.11, screenY: 484.02, clientX: -52.07, clientY: -1115.56 },
		'direct',
	);
	const up = screenPoint(
		{ screenX: 1539, screenY: 484, clientX: -289.39, clientY: -1382.27 },
		'direct',
	);
	near(press.x - up.x, 3.6);
	near(press.y - up.y, 22.8);
	near(late.x - up.x, 0.132);
	send(1);
});

for (const calibrated of [true, false]) {
	for (const direct of [true, false]) {
		test(`held pan tracks both axes without feedback (calibrated=${calibrated}, direct=${direct})`, () => {
			for (const zoom of [0.05, 0.25, 0.4, 0.9, 1, 1.2, 2, 10]) {
				for (const ratio of [0.8, 1, 1.2, 1.25]) {
					send(zoom, { ratio: calibrated ? ratio : zoom === 0.4 ? 0.5 : 1, calibrated });
					let left = 100;
					let top = 200;
					const at = (distance: number) => {
						const clientX = (150 + distance - left) / zoom;
						const clientY = (250 - 2 * distance - top) / zoom;
						const factor = direct ? zoom : 1;
						return {
							clientX,
							clientY,
							screenX: 900 + ratio * (left + clientX * factor),
							screenY: 350 + ratio * (top + clientY * factor),
						};
					};
					const pan = new PanMotion(at(0));
					const move = (distance: number) => {
						const delta = pan.move(at(distance));
						left -= delta?.x ?? 0;
						top -= delta?.y ?? 0;
					};
					move(0.001);
					move(3);
					for (let count = 0; count < 10; count++) {
						move(3);
					}
					const speed = zoom === 1 && !calibrated ? ratio : 1;
					const travel = 0.001 + 2.999 * speed;
					near(left, 100 + travel);
					near(top, 200 - 2 * travel);
					move(-5);
					near(left, 100 + travel - 8 * speed);
					near(top, 200 - 2 * travel + 16 * speed);
					near(pan.move(at(-5), true)?.x ?? 0, 0);
				}
			}
			send(1);
		});
	}
}
test('a relay never mixes bare frame and chrome positions, including on re-base', () => {
	send(0.25);
	const start = { screenX: 462, screenY: 545, clientX: 40, clientY: 200 };
	const pan = new PanMotion(start);
	assert.equal(pan.release({ screenX: 432, screenY: 395 }), undefined);
	assert.deepEqual(pan.move({ ...start, clientX: 80, screenX: 502 }), { x: -10, y: 0 });
	assert.deepEqual(pan.release({ screenX: 442, screenY: 395 }), { x: 0, y: 0 });
	const previous = scaleEpoch();
	send(0.25);
	assert.equal(scaleEpoch(), previous);
	send(0.25, { ratio: 1.2 });
	assert.equal(pan.move(start), undefined);
	assert.equal(pan.move({ ...start, clientX: 40.1 }), undefined);
	assert.deepEqual(pan.move({ ...start, clientX: 80, screenX: 510 }), { x: -10, y: 0 });
	send(1);
});
test('early release settles once, without waiting for the first pan to render', () => {
	send(0.25, { calibrated: false });
	const pan = new PanMotion(event);
	assert.equal(pan.move({ ...event, clientX: 42, screenX: 542 }), undefined);
	assert.deepEqual(pan.move({ ...event, clientX: 80, screenX: 580 }), { x: -10, y: 0 });
	assert.deepEqual(pan.move({ ...event, clientX: 84, screenX: 584 }, true), { x: -1, y: 0 });
	send(1);
});

test('frame and chrome with different screen scales never produce a release jump', () => {
	send(0.25, { ratio: 1.25 });
	const start = { screenX: 422, screenY: 745, clientX: 200, clientY: 400 };
	const pan = new PanMotion(start, start);
	assert.deepEqual(pan.move({ screenX: 382, screenY: 745, clientX: 160, clientY: 400 }), {
		x: 10,
		y: 0,
	});
	assert.deepEqual(pan.move({ screenX: 332, screenY: 745, clientX: 120, clientY: 400 }), {
		x: 20,
		y: 0,
	});
	assert.equal(pan.release({ screenX: 297, screenY: 529 }), undefined);
	send(1);
});

test('a change in local resolution re-bases even before the next chrome message', () => {
	send(0.25);
	const pan = new PanMotion(event);
	try {
		for (const dpr of [1.2, 1.44]) {
			vi.stubGlobal('devicePixelRatio', dpr);
			assert.equal(pan.move(event), undefined);
			assert.equal(pan.release(event), undefined);
		}
	} finally {
		vi.stubGlobal('devicePixelRatio', undefined);
		send(1);
	}
});

test('rounded press and fractional F5 moves do not amplify during recalibration', () => {
	const zoom = 0.4644721088274823;
	const ratio = 5 / 6;
	for (const calibrated of [false, true]) {
		send(zoom, { ratio: calibrated ? ratio : 1, calibrated });
		let left = 386.0368957519531;
		let top = 227.9261016845703;
		const pan = new PanMotion({
			screenX: 1542,
			screenY: 503,
			clientX: 1482.056274,
			clientY: 580.650024,
		});
		// Replay physical screen points, recomputing local coordinates after each applied pan.
		const step = (screenX: number, screenY: number) => {
			const delta = pan.move({
				screenX,
				screenY,
				clientX: (screenX / ratio - 776 - left) / zoom,
				clientY: (screenY / ratio - 106 - top) / zoom,
			});
			left -= delta?.x ?? 0;
			top -= delta?.y ?? 0;
		};
		step(1542.234375, 503.42578125);
		step(1542.234375, 502.96484375);
		step(1540.625, 496.96875);
		step(1539.11, 484.02);
		for (let count = 0; count < 10; count++) {
			step(1539.11, 484.02);
		}
		assert.ok(Math.abs(left - 382.57) < 1);
		assert.ok(Math.abs(top - 205.15) < 1);
	}
	send(1);
});

test('a rounded press followed by a fast move cannot lock in runaway feedback', () => {
	send(0.25, { calibrated: false });
	const pan = new PanMotion({ screenX: 1000, screenY: 0, clientX: 400, clientY: 0 });
	let origin = 0;
	const move = (distance: number) => {
		const delta = pan.move({
			screenX: 999.5 - (distance * 5) / 6,
			screenY: 0,
			clientX: 400 - (distance + origin) / 0.25,
			clientY: 0,
		});
		origin -= delta?.x ?? 0;
	};
	move(4);
	move(24.5);
	for (let count = 0; count < 10; count++) {
		move(24.5);
	}
	near(origin, -24.5);
	send(1);
});

test('a scale change over the gap skips one move then continues tracking', () => {
	send(0.25);
	const pan = new PanMotion(event);
	send(0.5);
	const gap = { x: 100, y: 50, screenX: 850, screenY: 400 };
	assert.equal(pan.cross(gap), undefined);
	assert.deepEqual(pan.cross({ ...gap, screenX: 870 }), { x: -20, y: 0 });
	send(1);
});

test('a cold corrected pan never converts a relay with a guessed screen scale', () => {
	send(0.25, { calibrated: false });
	const pan = new PanMotion({ screenX: 1001, screenY: 0, clientX: 1000, clientY: 0 });
	pan.move({ screenX: 998.5, screenY: 0, clientX: 998, clientY: 0 });
	assert.deepEqual(pan.move({ screenX: 984.5, screenY: 0, clientX: 984, clientY: 0 }), {
		x: 4,
		y: 0,
	});
	assert.deepEqual(pan.move({ screenX: 996.5, screenY: 0, clientX: 1000, clientY: 0 }), {
		x: 0,
		y: 0,
	});
	assert.equal(pan.release({ screenX: 246.5, screenY: 0 }), undefined);
	send(1);
});
